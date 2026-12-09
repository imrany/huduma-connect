use chrono::Utc;
use flate2::read::GzDecoder;
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tar::Archive;
use tokio::sync::{watch, RwLock};
use url::Url;

use crate::config::APP_VERSION;
use crate::db::Database;
use crate::ws::WsHub;

pub const HUDUMA_RESTART_EXIT_CODE: i32 = 75;
const RELEASE_CACHE_TTL_MS: i64 = 15 * 60 * 1000;
const MAX_TARBALL_BYTES: usize = 180 * 1024 * 1024;
const MAX_EXTRACTED_BYTES: usize = 350 * 1024 * 1024;

static ALLOWED_GITHUB_HOSTS: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "api.github.com",
        "github.com",
        "codeload.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
    ]
    .into_iter()
    .collect()
});

static GITHUB_REPO_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$").unwrap());
static TAG_NAME_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^[A-Za-z0-9._+-]{1,80}$").unwrap());

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ParsedReleaseNotes {
    pub major_changes: Vec<String>,
    pub features: Vec<String>,
    pub improvements: Vec<String>,
    pub fixes: Vec<String>,
    pub other_notes: Vec<String>,
    pub summary: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseEntry {
    pub tag_name: String,
    pub version: String,
    pub name: String,
    pub body: String,
    pub published_at: Option<String>,
    pub html_url: String,
    pub prerelease: bool,
    pub author_login: Option<String>,
    pub has_prebuilt_dist_asset: bool,
    pub update_kind: String,
    pub is_newer: bool,
    pub is_current: bool,
    pub parsed_notes: ParsedReleaseNotes,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateHistoryItem {
    pub id: String,
    pub from_version: String,
    pub to_version: String,
    pub tag_name: String,
    pub update_kind: String,
    pub status: String,
    pub backup_file_name: Option<String>,
    pub actor_name: String,
    pub timestamp: String,
    pub note: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterJobState {
    pub status: String,
    pub stage: String,
    pub target_tag: Option<String>,
    pub target_version: Option<String>,
    pub progress_percent: u8,
    pub message: String,
    pub error: Option<String>,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub can_stop: bool,
    pub restart_required: bool,
    #[serde(skip_serializing)]
    pub backup_file_name: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeUpdateCapabilities {
    pub writable_workspace: bool,
    pub running_in_docker: bool,
    pub has_supervisor: bool,
    pub restart_mode: &'static str,
    pub db_driver: String,
    pub node_version: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicReleasesPayload {
    pub current_version: String,
    pub current_tag: String,
    pub repository: Option<String>,
    pub updates_paused: bool,
    pub auto_check_enabled: bool,
    pub include_prereleases: bool,
    pub last_checked_at: Option<String>,
    pub last_check_error: Option<String>,
    pub latest_release: Option<ReleaseEntry>,
    pub latest_major_release: Option<ReleaseEntry>,
    pub latest_minor_release: Option<ReleaseEntry>,
    pub latest_patch_release: Option<ReleaseEntry>,
    pub releases: Vec<ReleaseEntry>,
    pub job: UpdaterJobState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminReleasesPayload {
    #[serde(flatten)]
    pub public: PublicReleasesPayload,
    pub has_env_token: bool,
    pub runtime: RuntimeUpdateCapabilities,
    pub history: Vec<UpdateHistoryItem>,
    pub backup_file_name: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
struct GithubAsset {
    name: Option<String>,
    browser_download_url: Option<String>,
    content_type: Option<String>,
    size: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
struct GithubAuthor {
    login: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
struct GithubReleaseApiItem {
    tag_name: Option<String>,
    name: Option<String>,
    body: Option<String>,
    draft: Option<bool>,
    prerelease: Option<bool>,
    published_at: Option<String>,
    html_url: Option<String>,
    tarball_url: Option<String>,
    author: Option<GithubAuthor>,
    assets: Option<Vec<GithubAsset>>,
}

#[derive(Clone)]
pub struct UpdaterService {
    job: Arc<RwLock<UpdaterJobState>>,
    abort_flag: Arc<AtomicBool>,
    data_dir: PathBuf,
    http: Client,
    github_token: Option<String>,
    env_repo: Option<String>,
    shutdown_tx: watch::Sender<Option<i32>>,
}

impl UpdaterService {
    pub fn new(
        data_dir: PathBuf,
        http: Client,
        github_token: Option<String>,
        env_repo: Option<String>,
        shutdown_tx: watch::Sender<Option<i32>>,
    ) -> Self {
        Self {
            job: Arc::new(RwLock::new(UpdaterJobState {
                status: "idle".into(),
                stage: "Ready".into(),
                target_tag: None,
                target_version: None,
                progress_percent: 0,
                message: "Ready to check or apply GitHub releases.".into(),
                error: None,
                started_at: None,
                finished_at: None,
                can_stop: false,
                restart_required: false,
                backup_file_name: None,
            })),
            abort_flag: Arc::new(AtomicBool::new(false)),
            data_dir,
            http,
            github_token,
            env_repo,
            shutdown_tx,
        }
    }

    pub fn normalize_repo_input(raw: &str) -> Result<String, &'static str> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Ok(String::new());
        }
        let candidate = if trimmed.to_ascii_lowercase().starts_with("http") {
            let Ok(u) = Url::parse(trimmed) else {
                return Err("Enter a valid GitHub repository as owner/repo.");
            };
            if u.host_str().map(|h| h.eq_ignore_ascii_case("github.com")) != Some(true) {
                return Err("Only github.com repositories are supported for releases.");
            }
            let parts: Vec<&str> = u.path().trim_matches('/').split('/').collect();
            if parts.len() < 2 {
                return Err("Enter a GitHub repository in owner/repo format.");
            }
            format!("{}/{}", parts[0], parts[1])
                .trim_end_matches(".git")
                .to_string()
        } else {
            trimmed
                .trim_matches('/')
                .trim_end_matches(".git")
                .to_string()
        };

        if !GITHUB_REPO_RE.is_match(&candidate)
            || candidate.contains("..")
            || candidate.split('/').count() != 2
        {
            return Err("GitHub repository must be formatted as owner/repo (letters, numbers, '.', '_', '-').");
        }
        Ok(candidate)
    }

    fn resolve_settings(&self, cfg: &HashMap<String, String>) -> (Option<String>, bool, bool, bool, Option<String>, Option<String>) {
        let raw_repo = cfg
            .get("github_updates_repo")
            .cloned()
            .or_else(|| self.env_repo.clone())
            .unwrap_or_default();
        let repo = Self::normalize_repo_input(&raw_repo)
            .ok()
            .filter(|s| !s.is_empty());
        let paused = cfg.get("updates_paused").is_some_and(|v| v == "true");
        let auto_check = cfg.get("updates_auto_check").is_none_or(|v| v != "false");
        let include_pre = cfg
            .get("updates_include_prereleases")
            .is_some_and(|v| v == "true");
        let last_checked = cfg.get("updates_last_checked_at").cloned().filter(|s| !s.is_empty());
        let last_err = cfg.get("updates_last_error").cloned().filter(|s| !s.is_empty());
        (repo, paused, auto_check, include_pre, last_checked, last_err)
    }

    pub fn runtime_capabilities(&self, db: &Database) -> RuntimeUpdateCapabilities {
        let has_supervisor = std::env::var("HUDUMA_SUPERVISED").is_ok_and(|v| v == "1")
            || std::env::var("INVOCATION_ID").is_ok_and(|v| !v.is_empty())
            || std::env::var("PM2_HOME").is_ok_and(|v| !v.is_empty());
        let running_in_docker = std::path::Path::new("/.dockerenv").exists();
        let writable = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .or_else(|| std::env::current_dir().ok())
            .map(|dir| {
                let probe = dir.join(format!(".huduma-write-probe-{}", std::process::id()));
                if std::fs::write(&probe, b"ok").is_ok() {
                    let _ = std::fs::remove_file(&probe);
                    true
                } else {
                    false
                }
            })
            .unwrap_or(false);

        RuntimeUpdateCapabilities {
            writable_workspace: writable,
            running_in_docker,
            has_supervisor,
            restart_mode: if has_supervisor { "automatic" } else { "manual" },
            db_driver: db.driver_name().to_string(),
            node_version: format!("rust-bin/{}", APP_VERSION),
        }
    }

    async fn fetch_github(&self, initial_url: &str, accept: &str) -> anyhow::Result<reqwest::Response> {
        let mut current = validate_github_url(initial_url)?;
        for _ in 0..=6 {
            let mut req = self
                .http
                .get(current.as_str())
                .header("User-Agent", format!("Huduma-Hub/{}", APP_VERSION))
                .header("Accept", accept)
                .header("X-GitHub-Api-Version", "2022-11-28");
            if let Some(token) = &self.github_token {
                let h = current.host_str().unwrap_or_default().to_ascii_lowercase();
                if h == "api.github.com" || h == "github.com" {
                    req = req.header("Authorization", format!("Bearer {}", token));
                }
            }
            let resp = req.send().await?;
            if resp.status().is_redirection() {
                let loc = resp
                    .headers()
                    .get("location")
                    .and_then(|v| v.to_str().ok())
                    .ok_or_else(|| anyhow::anyhow!("GitHub redirect missing Location"))?;
                let next = current.join(loc)?;
                current = validate_github_url(next.as_str())?;
                continue;
            }
            return Ok(resp);
        }
        anyhow::bail!("Too many redirects contacting GitHub Releases")
    }

    pub async fn refresh_releases(
        &self,
        db: &Database,
        repo_override: Option<&str>,
        force: bool,
    ) -> anyhow::Result<(Vec<ReleaseEntry>, Option<String>)> {
        let cfg = db.get_app_config_map().await?;
        let (cfg_repo, _paused, _auto, include_pre, last_checked, last_err) =
            self.resolve_settings(&cfg);

        let target_repo = match repo_override {
            Some(ov) => Some(Self::normalize_repo_input(ov).map_err(|e| anyhow::anyhow!(e))?),
            None => cfg_repo,
        };
        let Some(repo) = target_repo.filter(|s| !s.is_empty()) else {
            return Ok((Vec::new(), None));
        };

        let last_ms = last_checked
            .as_deref()
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);
        let cache_fresh = !force
            && (Utc::now().timestamp_millis() - last_ms) < RELEASE_CACHE_TTL_MS
            && cfg.contains_key("updates_cache_json");

        if cache_fresh {
            return Ok((
                read_cached_releases(&cfg, APP_VERSION, include_pre),
                last_err,
            ));
        }

        let (owner, name) = repo.split_once('/').unwrap();
        let api_url = format!(
            "https://api.github.com/repos/{}/{}/releases?per_page=20",
            urlencoding(owner),
            urlencoding(name)
        );
        match self.fetch_github(&api_url, "application/vnd.github+json").await {
            Ok(resp) if resp.status().is_success() => {
                let raw_list: Vec<GithubReleaseApiItem> = resp.json().await.unwrap_or_default();
                let pruned: Vec<GithubReleaseApiItem> = raw_list
                    .into_iter()
                    .filter(|r| !r.draft.unwrap_or(false) && r.tag_name.is_some())
                    .take(20)
                    .collect();
                let cache_json = serde_json::to_string(&pruned).unwrap_or_else(|_| "[]".into());
                let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                let _ = db.set_app_config_value("updates_cache_json", &cache_json).await;
                let _ = db.set_app_config_value("updates_last_checked_at", &now_iso).await;
                let _ = db.set_app_config_value("updates_last_error", "").await;

                let mapped: Vec<ReleaseEntry> = pruned
                    .into_iter()
                    .filter_map(|item| map_github_release(&item, APP_VERSION))
                    .filter(|r| include_pre || !r.prerelease)
                    .collect();
                Ok((mapped, None))
            }
            Ok(resp) => {
                let msg = format!("GitHub API returned HTTP {}.", resp.status().as_u16());
                let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                let _ = db.set_app_config_value("updates_last_checked_at", &now_iso).await;
                let _ = db.set_app_config_value("updates_last_error", &msg).await;
                Ok((read_cached_releases(&cfg, APP_VERSION, include_pre), Some(msg)))
            }
            Err(err) => {
                let msg = err.to_string();
                let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                let _ = db.set_app_config_value("updates_last_checked_at", &now_iso).await;
                let _ = db.set_app_config_value("updates_last_error", &msg).await;
                Ok((read_cached_releases(&cfg, APP_VERSION, include_pre), Some(msg)))
            }
        }
    }

    pub async fn get_public_payload(
        &self,
        db: &Database,
        refresh_if_stale: bool,
    ) -> PublicReleasesPayload {
        let cfg = db.get_app_config_map().await.unwrap_or_default();
        let (repo, paused, _auto_check, include_pre, last_checked, last_err) =
            self.resolve_settings(&cfg);
        let mut releases = read_cached_releases(&cfg, APP_VERSION, include_pre);
        let mut err = last_err;

        if refresh_if_stale && repo.is_some() && !paused {
            let last_ms = last_checked
                .as_deref()
                .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp_millis())
                .unwrap_or(0);
            if Utc::now().timestamp_millis() - last_ms >= RELEASE_CACHE_TTL_MS {
                if let Ok((r, e)) = self.refresh_releases(db, None, false).await {
                    releases = r;
                    err = e;
                }
            }
        }

        let re_cfg = db.get_app_config_map().await.unwrap_or_default();
        let (re_repo, re_paused, re_auto, re_pre, re_last_checked, _) =
            self.resolve_settings(&re_cfg);
        let newer: Vec<&ReleaseEntry> = releases.iter().filter(|r| r.is_newer).collect();
        let latest = newer.first().copied().cloned();
        let latest_major = newer.iter().find(|r| r.update_kind == "major").copied().cloned();
        let latest_minor = newer.iter().find(|r| r.update_kind == "minor").copied().cloned();
        let latest_patch = newer.iter().find(|r| r.update_kind == "patch").copied().cloned();
        let job = self.job.read().await.clone();

        PublicReleasesPayload {
            current_version: APP_VERSION.to_string(),
            current_tag: format!("v{}", APP_VERSION),
            repository: re_repo,
            updates_paused: re_paused,
            auto_check_enabled: re_auto,
            include_prereleases: re_pre,
            last_checked_at: re_last_checked,
            last_check_error: err,
            latest_release: latest,
            latest_major_release: latest_major,
            latest_minor_release: latest_minor,
            latest_patch_release: latest_patch,
            releases,
            job,
        }
    }

    pub async fn get_admin_payload(
        &self,
        db: &Database,
        refresh_if_stale: bool,
    ) -> AdminReleasesPayload {
        let public = self.get_public_payload(db, refresh_if_stale).await;
        let cfg = db.get_app_config_map().await.unwrap_or_default();
        let backup_file_name = self.job.read().await.backup_file_name.clone();
        AdminReleasesPayload {
            public,
            has_env_token: self.github_token.is_some(),
            runtime: self.runtime_capabilities(db),
            history: read_update_history(&cfg),
            backup_file_name,
        }
    }

    pub async fn stop_updates(&self, db: &Database, ws: &WsHub, actor_name: &str) -> AdminReleasesPayload {
        let _ = db.set_app_config_value("updates_paused", "true").await;
        self.abort_flag.store(true, Ordering::SeqCst);

        let mut job = self.job.write().await;
        let was_busy = matches!(
            job.status.as_str(),
            "backing_up" | "downloading" | "extracting" | "verifying" | "building" | "swapping" | "restarting"
        );
        let target_tag = job.target_tag.clone();
        let target_version = job.target_version.clone();
        let backup_name = job.backup_file_name.clone();
        job.status = "stopped".into();
        job.stage = "Updates stopped".into();
        job.can_stop = false;
        job.restart_required = false;
        job.finished_at = Some(Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
        job.error = None;
        job.message = if was_busy {
            format!(
                "Update to v{} was stopped before touching live services.",
                target_version.as_deref().or(target_tag.as_deref()).unwrap_or("release")
            )
        } else {
            "Automatic update checks and release pulls are paused by the administrator.".into()
        };
        let snapshot = job.clone();
        drop(job);

        if was_busy {
            if let Some(tag) = target_tag {
                append_update_history(
                    db,
                    UpdateHistoryItem {
                        id: format!("upd-{}", Utc::now().timestamp_millis()),
                        from_version: APP_VERSION.into(),
                        to_version: target_version.unwrap_or_else(|| tag.clone()),
                        tag_name: tag,
                        update_kind: "minor".into(),
                        status: "stopped".into(),
                        backup_file_name: backup_name,
                        actor_name: actor_name.into(),
                        timestamp: Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                        note: "Stopped mid-flight by administrator before modifying live service.".into(),
                    },
                )
                .await;
            }
        }

        ws.broadcast_system_update(json!({
            "type": "system:update",
            "status": snapshot.status,
            "stage": snapshot.stage,
            "targetVersion": snapshot.target_version,
            "currentVersion": APP_VERSION,
            "progressPercent": snapshot.progress_percent,
            "message": snapshot.message,
            "paused": true,
            "restarting": false,
        }));
        self.get_admin_payload(db, false).await
    }

    pub async fn resume_updates(&self, db: &Database, ws: &WsHub) -> AdminReleasesPayload {
        let _ = db.set_app_config_value("updates_paused", "false").await;
        self.abort_flag.store(false, Ordering::SeqCst);
        {
            let mut job = self.job.write().await;
            if job.status == "stopped" {
                job.status = "idle".into();
                job.stage = "Ready".into();
                job.progress_percent = 0;
                job.message = "Updates resumed and ready.".into();
                job.error = None;
            }
        }
        let snapshot = self.job.read().await.clone();
        ws.broadcast_system_update(json!({
            "type": "system:update",
            "status": snapshot.status,
            "stage": snapshot.stage,
            "currentVersion": APP_VERSION,
            "message": "Updates resumed by administrator.",
            "paused": false,
            "restarting": false,
        }));
        self.get_admin_payload(db, false).await
    }

    pub async fn start_pull_and_apply(
        &self,
        db: &Database,
        ws: &WsHub,
        tag_name: &str,
        confirm_major: bool,
        actor_name: &str,
    ) -> anyhow::Result<AdminReleasesPayload> {
        let clean_tag = tag_name.trim().to_string();
        if !TAG_NAME_RE.is_match(&clean_tag) {
            anyhow::bail!("Invalid release tag format.");
        }
        let cfg = db.get_app_config_map().await?;
        let (repo_opt, paused, _, _, _, _) = self.resolve_settings(&cfg);
        if paused {
            anyhow::bail!("Updates are currently stopped. Resume updates before pulling a release.");
        }
        let repo = repo_opt
            .ok_or_else(|| anyhow::anyhow!("Configure a GitHub repository (owner/repo) before pulling updates."))?;

        {
            let job = self.job.read().await;
            if matches!(
                job.status.as_str(),
                "backing_up" | "downloading" | "extracting" | "verifying" | "building" | "swapping" | "restarting"
            ) {
                anyhow::bail!("Another update is already in progress. Wait for it to finish or stop updates first.");
            }
        }

        let caps = self.runtime_capabilities(db);
        if !caps.writable_workspace {
            anyhow::bail!("Application directory is read-only (immutable container). Pull the new container image release and redeploy with your persistent data volume intact.");
        }

        let (owner, name) = repo.split_once('/').unwrap();
        let release_url = format!(
            "https://api.github.com/repos/{}/{}/releases/tags/{}",
            urlencoding(owner),
            urlencoding(name),
            urlencoding(&clean_tag)
        );
        let resp = self
            .fetch_github(&release_url, "application/vnd.github+json")
            .await?;
        if !resp.status().is_success() {
            anyhow::bail!(
                "Could not load GitHub release {} (HTTP {}).",
                clean_tag,
                resp.status().as_u16()
            );
        }
        let rel_json: GithubReleaseApiItem = resp.json().await?;
        let mapped = map_github_release(&rel_json, APP_VERSION)
            .ok_or_else(|| anyhow::anyhow!("Release {} is unavailable or is marked as a draft.", clean_tag))?;
        if mapped.update_kind == "major" && !confirm_major {
            anyhow::bail!(
                "Release v{} is a Major update. Review the major changes and confirm before installing.",
                mapped.version
            );
        }

        let download_url = rel_json
            .assets
            .as_ref()
            .and_then(|assets| {
                assets.iter().find(|a| {
                    a.name.as_deref().is_some_and(|n| {
                        let lower = n.to_lowercase();
                        (lower.starts_with("huduma") || lower.starts_with("dist"))
                            && lower.ends_with(".tar.gz")
                    })
                })
            })
            .and_then(|a| a.browser_download_url.clone())
            .or(rel_json.tarball_url.clone())
            .ok_or_else(|| anyhow::anyhow!("GitHub release {} does not expose a downloadable .tar.gz archive.", clean_tag))?;
        validate_github_url(&download_url)?;

        self.abort_flag.store(false, Ordering::SeqCst);
        {
            let mut job = self.job.write().await;
            job.status = "backing_up".into();
            job.stage = "Creating online database backup".into();
            job.target_tag = Some(mapped.tag_name.clone());
            job.target_version = Some(mapped.version.clone());
            job.progress_percent = 10;
            job.message = "Safeguarding database before downloading update...".into();
            job.error = None;
            job.started_at = Some(Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
            job.finished_at = None;
            job.can_stop = true;
            job.restart_required = false;
            job.backup_file_name = None;
        }
        broadcast_job(ws, &self.job).await;

        let svc = self.clone();
        let db_clone = db.clone();
        let ws_clone = ws.clone();
        let actor = actor_name.to_string();
        tokio::spawn(async move {
            svc.run_update_pipeline(&db_clone, &ws_clone, mapped, download_url, actor)
                .await;
        });

        Ok(self.get_admin_payload(db, false).await)
    }

    async fn run_update_pipeline(
        &self,
        db: &Database,
        ws: &WsHub,
        mapped: ReleaseEntry,
        download_url: String,
        actor_name: String,
    ) {
        let updates_dir = self.data_dir.join(".updates");
        let backups_dir = updates_dir.join("backups");
        let staging_dir = updates_dir.join("staging").join(&mapped.tag_name);
        let stamp = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
        let backup_path = backups_dir.join(format!(
            "huduma-pre-v{}-to-v{}-{}.db",
            APP_VERSION, mapped.version, stamp
        ));

        let mut backup_file_name: Option<String> = None;
        let result: anyhow::Result<()> = async {
            if db.create_online_backup(&backup_path).await?.is_some() {
                backup_file_name = backup_path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string());
            }
            if self.abort_flag.load(Ordering::SeqCst) {
                anyhow::bail!("Update stopped by administrator.");
            }

            {
                let mut job = self.job.write().await;
                job.status = "downloading".into();
                job.stage = format!("Downloading v{}", mapped.version);
                job.progress_percent = 30;
                job.backup_file_name = backup_file_name.clone();
                job.message = "Downloading release bundle from GitHub while services stay online...".into();
            }
            broadcast_job(ws, &self.job).await;

            let resp = self
                .fetch_github(&download_url, "application/octet-stream")
                .await?;
            if !resp.status().is_success() {
                anyhow::bail!("Failed to download release archive (HTTP {}).", resp.status().as_u16());
            }
            let bytes = resp.bytes().await?;
            if bytes.len() > MAX_TARBALL_BYTES {
                anyhow::bail!("Release archive exceeded maximum permitted size (180 MB).");
            }
            if self.abort_flag.load(Ordering::SeqCst) {
                anyhow::bail!("Update stopped by administrator.");
            }

            {
                let mut job = self.job.write().await;
                job.status = "extracting".into();
                job.stage = "Extracting release files".into();
                job.progress_percent = 55;
                job.message = "Extracting and path-verifying release archive into staging...".into();
            }
            broadcast_job(ws, &self.job).await;

            let stg = staging_dir.clone();
            let raw_bytes = bytes.to_vec();
            tokio::task::spawn_blocking(move || extract_tar_gz_safe(&raw_bytes, &stg)).await??;

            if self.abort_flag.load(Ordering::SeqCst) {
                anyhow::bail!("Update stopped by administrator.");
            }

            {
                let mut job = self.job.write().await;
                job.status = "swapping".into();
                job.stage = "Applying verified release".into();
                job.progress_percent = 85;
                job.can_stop = false;
                job.message = "Swapping verified release binary cleanly while preserving database & uploads...".into();
            }
            broadcast_job(ws, &self.job).await;

            // If staging contains a prebuilt huduma-hub binary, swap current_exe atomically
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(staged_bin) = find_staged_binary(&staging_dir) {
                    let backup_bin = exe_path.with_extension("prev");
                    let tmp_new = exe_path.with_extension("new");
                    tokio::fs::copy(&staged_bin, &tmp_new).await?;
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        let _ = tokio::fs::set_permissions(&tmp_new, std::fs::Permissions::from_mode(0o755)).await;
                    }
                    if exe_path.exists() {
                        let _ = tokio::fs::rename(&exe_path, &backup_bin).await;
                    }
                    tokio::fs::rename(&tmp_new, &exe_path).await?;
                }
            }
            let _ = tokio::fs::remove_dir_all(&staging_dir).await;
            Ok(())
        }
        .await;

        match result {
            Ok(()) => {
                let caps = self.runtime_capabilities(db);
                let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                if caps.has_supervisor {
                    append_update_history(
                        db,
                        UpdateHistoryItem {
                            id: format!("upd-{}", Utc::now().timestamp_millis()),
                            from_version: APP_VERSION.into(),
                            to_version: mapped.version.clone(),
                            tag_name: mapped.tag_name.clone(),
                            update_kind: mapped.update_kind.clone(),
                            status: "applied".into(),
                            backup_file_name: backup_file_name.clone(),
                            actor_name,
                            timestamp: now_iso.clone(),
                            note: format!("Updated cleanly from v{} to v{} with automatic service restart.", APP_VERSION, mapped.version),
                        },
                    )
                    .await;
                    {
                        let mut job = self.job.write().await;
                        job.status = "restarting".into();
                        job.stage = "Restarting Huduma Hub service".into();
                        job.progress_percent = 100;
                        job.can_stop = false;
                        job.restart_required = true;
                        job.finished_at = Some(now_iso);
                        job.message = format!("v{} applied cleanly. Restarting service automatically...", mapped.version);
                    }
                    broadcast_job(ws, &self.job).await;
                    let tx = self.shutdown_tx.clone();
                    tokio::spawn(async move {
                        tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
                        let _ = tx.send(Some(HUDUMA_RESTART_EXIT_CODE));
                    });
                } else {
                    append_update_history(
                        db,
                        UpdateHistoryItem {
                            id: format!("upd-{}", Utc::now().timestamp_millis()),
                            from_version: APP_VERSION.into(),
                            to_version: mapped.version.clone(),
                            tag_name: mapped.tag_name.clone(),
                            update_kind: mapped.update_kind.clone(),
                            status: "staged_restart_required".into(),
                            backup_file_name: backup_file_name.clone(),
                            actor_name,
                            timestamp: now_iso.clone(),
                            note: format!("Release v{} staged; restart process manager to activate.", mapped.version),
                        },
                    )
                    .await;
                    {
                        let mut job = self.job.write().await;
                        job.status = "completed".into();
                        job.stage = "Update applied — restart to activate".into();
                        job.progress_percent = 100;
                        job.can_stop = false;
                        job.restart_required = true;
                        job.finished_at = Some(now_iso);
                        job.message = format!("v{} files and database backup are ready. Restart your process manager to activate.", mapped.version);
                    }
                    broadcast_job(ws, &self.job).await;
                }
            }
            Err(err) => {
                if !self.abort_flag.load(Ordering::SeqCst) {
                    let msg = err.to_string();
                    let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                    append_update_history(
                        db,
                        UpdateHistoryItem {
                            id: format!("upd-{}", Utc::now().timestamp_millis()),
                            from_version: APP_VERSION.into(),
                            to_version: mapped.version,
                            tag_name: mapped.tag_name,
                            update_kind: mapped.update_kind,
                            status: "failed".into(),
                            backup_file_name,
                            actor_name,
                            timestamp: now_iso.clone(),
                            note: msg.chars().take(260).collect(),
                        },
                    )
                    .await;
                    {
                        let mut job = self.job.write().await;
                        job.status = "failed".into();
                        job.stage = "Update failed".into();
                        job.can_stop = false;
                        job.finished_at = Some(now_iso);
                        job.error = Some(msg.clone());
                        job.message = format!("Live services remained untouched. Reason: {}", msg);
                    }
                    broadcast_job(ws, &self.job).await;
                }
                let _ = tokio::fs::remove_dir_all(&staging_dir).await;
            }
        }
    }

    pub async fn trigger_background_check(&self, db: &Database) {
        let cfg = db.get_app_config_map().await.unwrap_or_default();
        let (repo, paused, auto_check, _, _, _) = self.resolve_settings(&cfg);
        if repo.is_some() && !paused && auto_check {
            let _ = self.refresh_releases(db, None, false).await;
        }
    }
}

async fn broadcast_job(ws: &WsHub, job_lock: &RwLock<UpdaterJobState>) {
    let job = job_lock.read().await.clone();
    ws.broadcast_system_update(json!({
        "type": "system:update",
        "status": job.status,
        "stage": job.stage,
        "targetVersion": job.target_version,
        "currentVersion": APP_VERSION,
        "progressPercent": job.progress_percent,
        "message": job.message,
        "restarting": job.status == "restarting",
    }));
}

fn validate_github_url(raw: &str) -> anyhow::Result<Url> {
    let parsed = Url::parse(raw)?;
    if parsed.scheme() != "https" {
        anyhow::bail!("Blocked non-HTTPS release download URL.");
    }
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if !ALLOWED_GITHUB_HOSTS.contains(host.as_str()) {
        anyhow::bail!("Blocked untrusted release host: {}", host);
    }
    Ok(parsed)
}

fn urlencoding(s: &str) -> String {
    crate::validation::encode_uri_component(s)
}

fn classify_release(tag_name: &str, current_version: &str) -> (String, String, bool, bool) {
    let cur = Version::parse(current_version.trim().trim_start_matches(['v', 'V'])).ok();
    let clean = tag_name.trim().trim_start_matches(['v', 'V']);
    let cand = Version::parse(clean).ok();

    match (cur, cand) {
        (Some(c), Some(k)) => {
            if k == c {
                (k.to_string(), "current".into(), false, true)
            } else if k < c {
                (k.to_string(), "older".into(), false, false)
            } else {
                let kind = if k.major > c.major {
                    "major"
                } else if k.minor > c.minor {
                    "minor"
                } else {
                    "patch"
                };
                (k.to_string(), kind.into(), true, false)
            }
        }
        _ => {
            let same = clean.eq_ignore_ascii_case(current_version.trim());
            (
                clean.to_string(),
                if same { "current" } else { "minor" }.into(),
                !same,
                same,
            )
        }
    }
}

fn parse_release_notes(raw_body: &str, update_kind: &str) -> ParsedReleaseNotes {
    let mut major_changes = Vec::new();
    let mut features = Vec::new();
    let mut improvements = Vec::new();
    let mut fixes = Vec::new();
    let mut other_notes = Vec::new();

    let mut active = if update_kind == "major" {
        "major"
    } else {
        "features"
    };

    for raw_line in raw_body.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(rest) = line.strip_prefix('#') {
            let h = rest.trim_start_matches('#').trim().to_lowercase();
            active = if h.contains("breaking")
                || h.contains("major")
                || h.contains("migration")
                || h.contains("important")
                || h.contains("deprecated")
            {
                "major"
            } else if h.contains("feature")
                || h.contains("what's new")
                || h.contains("added")
                || h.contains("highlight")
            {
                "features"
            } else if h.contains("fix") || h.contains("bug") || h.contains("security") || h.contains("patch") {
                "fixes"
            } else if h.contains("improve") || h.contains("enhance") || h.contains("perf") || h.contains("polish") {
                "improvements"
            } else {
                "other"
            };
            continue;
        }

        let cleaned = line
            .trim_start_matches(['-', '*', '+', '•'])
            .trim()
            .replace("**", "")
            .replace('`', "");
        if cleaned.is_empty() || cleaned.starts_with("<!--") {
            continue;
        }
        let lower = cleaned.to_lowercase();
        let bucket = if lower.starts_with("breaking:") || lower.starts_with("major:") {
            "major"
        } else if lower.starts_with("feat:") || lower.starts_with("feature:") {
            "features"
        } else if lower.starts_with("fix:") || lower.starts_with("security:") {
            "fixes"
        } else if lower.starts_with("chore:") || lower.starts_with("perf:") || lower.starts_with("improve:") {
            "improvements"
        } else {
            active
        };

        let target = match bucket {
            "major" => &mut major_changes,
            "features" => &mut features,
            "fixes" => &mut fixes,
            "improvements" => &mut improvements,
            _ => &mut other_notes,
        };
        if target.len() < 30 {
            target.push(cleaned);
        }
    }

    let summary = major_changes
        .first()
        .or_else(|| features.first())
        .or_else(|| improvements.first())
        .or_else(|| fixes.first())
        .or_else(|| other_notes.first())
        .cloned()
        .unwrap_or_else(|| "Maintenance release with platform updates.".into());

    ParsedReleaseNotes {
        major_changes,
        features,
        improvements,
        fixes,
        other_notes,
        summary: summary.chars().take(220).collect(),
    }
}

fn map_github_release(item: &GithubReleaseApiItem, current_version: &str) -> Option<ReleaseEntry> {
    let tag_name = item.tag_name.as_deref()?.trim().to_string();
    if tag_name.is_empty() || !TAG_NAME_RE.is_match(&tag_name) || item.draft.unwrap_or(false) {
        return None;
    }
    let (version, update_kind, is_newer, is_current) = classify_release(&tag_name, current_version);
    let body = item.body.clone().unwrap_or_default();
    let has_prebuilt = item.assets.as_ref().is_some_and(|a| {
        a.iter().any(|asset| {
            asset.name.as_deref().is_some_and(|n| {
                let l = n.to_lowercase();
                (l.starts_with("huduma") || l.starts_with("dist")) && l.ends_with(".tar.gz")
            })
        })
    });
    let parsed_notes = parse_release_notes(&body, &update_kind);
    let html_url = item
        .html_url
        .as_deref()
        .filter(|u| u.starts_with("https://github.com/"))
        .unwrap_or("")
        .to_string();

    Some(ReleaseEntry {
        name: item
            .name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&tag_name)
            .to_string(),
        tag_name,
        version,
        body,
        published_at: item.published_at.clone(),
        html_url,
        prerelease: item.prerelease.unwrap_or(false),
        author_login: item.author.as_ref().and_then(|a| a.login.clone()),
        has_prebuilt_dist_asset: has_prebuilt,
        update_kind,
        is_newer,
        is_current,
        parsed_notes,
    })
}

fn read_cached_releases(
    cfg: &HashMap<String, String>,
    current_version: &str,
    include_pre: bool,
) -> Vec<ReleaseEntry> {
    let Some(raw) = cfg.get("updates_cache_json") else {
        return Vec::new();
    };
    let Ok(list) = serde_json::from_str::<Vec<GithubReleaseApiItem>>(raw) else {
        return Vec::new();
    };
    list.into_iter()
        .filter_map(|item| map_github_release(&item, current_version))
        .filter(|r| include_pre || !r.prerelease)
        .collect()
}

fn read_update_history(cfg: &HashMap<String, String>) -> Vec<UpdateHistoryItem> {
    let Some(raw) = cfg.get("updates_history_json") else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<UpdateHistoryItem>>(raw)
        .unwrap_or_default()
        .into_iter()
        .take(30)
        .collect()
}

async fn append_update_history(db: &Database, entry: UpdateHistoryItem) {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let mut history = read_update_history(&cfg);
    history.insert(0, entry);
    history.truncate(30);
    if let Ok(json_str) = serde_json::to_string(&history) {
        let _ = db.set_app_config_value("updates_history_json", &json_str).await;
    }
}

fn extract_tar_gz_safe(tar_gz_bytes: &[u8], dest_dir: &std::path::Path) -> anyhow::Result<()> {
    if dest_dir.exists() {
        std::fs::remove_dir_all(dest_dir)?;
    }
    std::fs::create_dir_all(dest_dir)?;
    let gz = GzDecoder::new(tar_gz_bytes);
    let mut archive = Archive::new(gz);
    let mut total_bytes = 0usize;
    let mut file_count = 0usize;

    for entry_res in archive.entries()? {
        let mut entry = entry_res?;
        let etype = entry.header().entry_type();
        if !etype.is_file() && !etype.is_dir() {
            continue; // block symlinks, hardlinks, device nodes
        }
        let path = entry.path()?.into_owned();
        if path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir | std::path::Component::RootDir | std::path::Component::Prefix(_)))
        {
            anyhow::bail!("Unsafe path inside release archive rejected: {:?}", path);
        }
        if etype.is_dir() {
            let dest = dest_dir.join(&path);
            std::fs::create_dir_all(&dest)?;
        } else {
            file_count += 1;
            if file_count > 15_000 {
                anyhow::bail!("Release archive exceeds file count limit");
            }
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            total_bytes += buf.len();
            if total_bytes > MAX_EXTRACTED_BYTES {
                anyhow::bail!("Release archive exceeds uncompressed size limit");
            }
            let dest = dest_dir.join(&path);
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::write(&dest, &buf)?;
        }
    }
    Ok(())
}

fn find_staged_binary(staging_dir: &std::path::Path) -> Option<PathBuf> {
    let direct = staging_dir.join("huduma-hub");
    if direct.is_file() {
        return Some(direct);
    }
    if let Ok(rd) = std::fs::read_dir(staging_dir) {
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let candidate = p.join("huduma-hub");
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}
