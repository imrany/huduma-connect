use std::path::{Path, PathBuf};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const CONSENT_POLICY_VERSION: &str = "2026-12-05";
pub const SESSION_COOKIE_NAME: &str = "huduma_session";
pub const SESSION_TTL_SECONDS: i64 = 60 * 60 * 24 * 7;

pub const DEFAULT_CENTRE_NAME: &str = "Huduma Centre";
pub const DEFAULT_CENTRE_LOCATION: &str = "Nairobi GPO";
pub const DEFAULT_CENTRE_DESCRIPTION: &str =
    "One-stop citizen service centre for government inquiries, desk support, and official updates.";
pub const DEFAULT_CENTRE_MOTTO: &str = "Efficient, Transparent Citizen Services";
pub const DEFAULT_HERO_SUBTITLE: &str =
    "Connect directly with Huduma Centre service desks, track inquiries, and get verified public updates.";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DbDriver {
    Sqlite,
    Postgres,
}

#[derive(Clone, Debug)]
pub struct S3Config {
    pub bucket: String,
    pub region: String,
    pub endpoint: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub force_path_style: bool,
    pub prefix: String,
}

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub port: u16,
    pub is_production: bool,
    pub data_dir: PathBuf,
    pub sqlite_db_path: PathBuf,
    pub db_driver: DbDriver,
    pub uploads_dir: PathBuf,
    pub logos_dir: PathBuf,
    pub avatars_dir: PathBuf,
    pub faces_dir: PathBuf,
    pub id_docs_dir: PathBuf,
    pub s3: Option<S3Config>,
    pub trust_proxy: bool,
    pub cors_origins: Vec<String>,
    pub max_ws_connections: usize,
    pub default_upload_limit_mb: i64,
    pub max_upload_limit_mb: i64,
    pub github_update_token: Option<String>,
    pub github_updates_repo: Option<String>,
    pub biometric_sidecar_url: Option<String>,
}

fn env_trimmed(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn resolve_path(cwd: &Path, raw: Option<String>, default_rel: &str) -> PathBuf {
    match raw {
        Some(p) => {
            let candidate = PathBuf::from(p);
            if candidate.is_absolute() {
                candidate
            } else {
                cwd.join(candidate)
            }
        }
        None => cwd.join(default_rel),
    }
}

fn resolve_s3_config() -> anyhow::Result<Option<S3Config>> {
    let explicit_driver = env_trimmed("STORAGE_DRIVER")
        .unwrap_or_else(|| "auto".to_string())
        .to_lowercase();
    if explicit_driver == "local" {
        return Ok(None);
    }

    let bucket = env_trimmed("S3_BUCKET").unwrap_or_default();
    let access_key_id = env_trimmed("S3_ACCESS_KEY_ID").unwrap_or_default();
    let secret_access_key = env_trimmed("S3_SECRET_ACCESS_KEY").unwrap_or_default();

    if bucket.is_empty() || access_key_id.is_empty() || secret_access_key.is_empty() {
        if explicit_driver == "s3" {
            anyhow::bail!(
                "STORAGE_DRIVER=s3 selected, but S3_BUCKET, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY is missing."
            );
        }
        return Ok(None);
    }

    let region = env_trimmed("S3_REGION").unwrap_or_else(|| "us-east-1".to_string());
    let has_custom_endpoint = env_trimmed("S3_ENDPOINT").is_some();
    let endpoint = env_trimmed("S3_ENDPOINT")
        .unwrap_or_else(|| format!("https://s3.{}.amazonaws.com", region))
        .trim_end_matches('/')
        .to_string();

    let force_path_raw = env_trimmed("S3_FORCE_PATH_STYLE").map(|v| v.to_lowercase());
    let force_path_style = match force_path_raw.as_deref() {
        Some("true") | Some("1") => true,
        Some("false") | Some("0") => false,
        _ => has_custom_endpoint,
    };

    let prefix = env_trimmed("S3_KEY_PREFIX")
        .unwrap_or_else(|| "huduma".to_string())
        .trim_matches('/')
        .to_string();

    Ok(Some(S3Config {
        bucket,
        region,
        endpoint,
        access_key_id,
        secret_access_key,
        force_path_style,
        prefix,
    }))
}

fn resolve_db_driver() -> anyhow::Result<DbDriver> {
    let explicit = env_trimmed("DB_DRIVER")
        .unwrap_or_else(|| "auto".to_string())
        .to_lowercase();
    if explicit == "sqlite" {
        return Ok(DbDriver::Sqlite);
    }
    let has_pg = env_trimmed("DATABASE_URL")
        .map(|u| {
            let lower = u.to_lowercase();
            lower.starts_with("postgres://") || lower.starts_with("postgresql://")
        })
        .unwrap_or(false)
        || (env_trimmed("PGHOST").or_else(|| env_trimmed("SQL_HOST")).is_some()
            && env_trimmed("PGDATABASE")
                .or_else(|| env_trimmed("SQL_DB_NAME"))
                .is_some()
            && env_trimmed("PGUSER").or_else(|| env_trimmed("SQL_USER")).is_some());

    if explicit == "postgres" || explicit == "postgresql" || explicit == "pg" {
        if !has_pg {
            anyhow::bail!("DB_DRIVER=postgres selected, but PostgreSQL connection settings are missing.");
        }
        return Ok(DbDriver::Postgres);
    }
    if has_pg {
        Ok(DbDriver::Postgres)
    } else {
        Ok(DbDriver::Sqlite)
    }
}

impl AppConfig {
    pub fn from_env() -> anyhow::Result<Self> {
        let cwd = std::env::current_dir()?;
        let port = env_trimmed("PORT")
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(3000);
        let is_production = env_trimmed("NODE_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false);

        let data_dir = match env_trimmed("DATA_DIR") {
            Some(d) => {
                let p = PathBuf::from(d);
                if p.is_absolute() {
                    p
                } else {
                    cwd.join(p)
                }
            }
            None => cwd.clone(),
        };

        let sqlite_db_path = match env_trimmed("DB_PATH") {
            Some(p) => resolve_path(&cwd, Some(p), "huduma.db"),
            None => data_dir.join("huduma.db"),
        };

        let uploads_dir = match env_trimmed("UPLOADS_DIR") {
            Some(p) => resolve_path(&cwd, Some(p), "uploads"),
            None => data_dir.join("uploads"),
        };

        let logos_dir = uploads_dir.join("logos");
        let avatars_dir = uploads_dir.join("avatars");
        let faces_dir = uploads_dir.join("faces");
        let id_docs_dir = uploads_dir.join("id_docs");

        let db_driver = resolve_db_driver()?;
        let s3 = resolve_s3_config()?;

        let trust_proxy = env_trimmed("TRUST_PROXY")
            .map(|v| matches!(v.to_lowercase().as_str(), "1" | "true" | "yes"))
            .unwrap_or(true);

        let cors_origins = env_trimmed("CORS_ORIGINS")
            .map(|raw| {
                raw.split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default();

        let max_ws_connections = env_trimmed("MAX_WS_CONNECTIONS")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(5000)
            .max(100);

        let default_upload_limit_mb = env_trimmed("DEFAULT_UPLOAD_LIMIT_MB")
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(20)
            .clamp(1, 100);
        let max_upload_limit_mb = env_trimmed("MAX_UPLOAD_LIMIT_MB")
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(100)
            .clamp(5, 250);

        Ok(Self {
            port,
            is_production,
            data_dir,
            sqlite_db_path,
            db_driver,
            uploads_dir,
            logos_dir,
            avatars_dir,
            faces_dir,
            id_docs_dir,
            s3,
            trust_proxy,
            cors_origins,
            max_ws_connections,
            default_upload_limit_mb,
            max_upload_limit_mb,
            github_update_token: env_trimmed("GITHUB_UPDATE_TOKEN"),
            github_updates_repo: env_trimmed("GITHUB_UPDATES_REPO"),
            biometric_sidecar_url: env_trimmed("HUDUMA_BIOMETRIC_URL"),
        })
    }
}
