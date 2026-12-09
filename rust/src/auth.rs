use axum::{
    extract::{ConnectInfo, FromRef, FromRequestParts},
    http::{header, request::Parts, HeaderMap, HeaderValue},
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::Utc;
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use crate::config::{SESSION_COOKIE_NAME, SESSION_TTL_SECONDS};
use crate::crypto::{
    constant_time_eq_str, hash_password, hmac_sha256_b64url, random_b64url, random_hex,
    sha256_hex, verify_password,
};
use crate::db::{
    models::{AuthUser, UserRow},
    row_to_user, Database, DbVal,
};
use crate::error::AppError;
use crate::rate_limit::extract_client_ip;
use crate::state::AppState;
use crate::validation::ManagerPermissions;

const AUTH_CACHE_TTL: Duration = Duration::from_secs(10);
const DEPT_APPROVAL_TTL: Duration = Duration::from_secs(15);

#[derive(Clone, Debug)]
pub struct DeviceMetadata {
    pub device_id: String,
    pub device_name: String,
    pub browser: String,
    pub os: String,
    pub ip_address: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceChallengePayload {
    pub purpose: String,
    pub uid: i64,
    pub device_id: String,
    pub reason: String,
    pub auth_method: String,
    pub face_verified: bool,
    pub exp: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSessionDevice {
    pub device_name: String,
    pub browser: String,
    pub os: String,
    pub ip_address: String,
    pub last_active_at: Option<String>,
    pub created_at: String,
}

#[derive(Clone)]
struct CachedSession {
    uid: i64,
    exp: i64,
    until: Instant,
}

#[derive(Clone)]
struct CachedUser {
    user: AuthUser,
    until: Instant,
}

#[derive(Clone)]
struct CachedDeptApproval {
    approved: bool,
    until: Instant,
}

#[derive(Clone)]
pub struct AuthService {
    signing_secret: Arc<RwLock<String>>,
    primary_admin_id: Arc<RwLock<Option<Option<i64>>>>,
    session_cache: Arc<DashMap<String, CachedSession>>,
    user_cache: Arc<DashMap<i64, CachedUser>>,
    dept_approval_cache: Arc<DashMap<i64, CachedDeptApproval>>,
    session_touch_map: Arc<DashMap<String, Instant>>,
    device_challenge_failures: Arc<DashMap<String, (u32, Instant)>>,
    passcode_failures: Arc<DashMap<String, (u32, Instant)>>,
}

impl AuthService {
    pub fn new() -> Self {
        let initial = std::env::var("SESSION_SECRET")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| random_hex(32));
        Self {
            signing_secret: Arc::new(RwLock::new(initial)),
            primary_admin_id: Arc::new(RwLock::new(None)),
            session_cache: Arc::new(DashMap::new()),
            user_cache: Arc::new(DashMap::new()),
            dept_approval_cache: Arc::new(DashMap::new()),
            session_touch_map: Arc::new(DashMap::new()),
            device_challenge_failures: Arc::new(DashMap::new()),
            passcode_failures: Arc::new(DashMap::new()),
        }
    }

    pub async fn init_secret(&self, db: &Database) {
        if let Ok(env_secret) = std::env::var("SESSION_SECRET") {
            let trimmed = env_secret.trim();
            if !trimmed.is_empty() {
                if let Ok(mut w) = self.signing_secret.write() {
                    *w = trimmed.to_string();
                }
                return;
            }
        }
        if let Ok(Some(row)) = db
            .query_one_opt(
                "SELECT value FROM app_config WHERE key = 'system_signing_secret' LIMIT 1",
                &[],
            )
            .await
        {
            let v = row.get_string("value");
            if !v.trim().is_empty() {
                if let Ok(mut w) = self.signing_secret.write() {
                    *w = v;
                }
                return;
            }
        }
        let generated = random_hex(32);
        let _ = db
            .execute(
                "INSERT INTO app_config (key, value) VALUES ('system_signing_secret', $1) ON CONFLICT (key) DO NOTHING",
                &[DbVal::Text(generated.clone())],
            )
            .await;
        if let Ok(Some(row)) = db
            .query_one_opt(
                "SELECT value FROM app_config WHERE key = 'system_signing_secret' LIMIT 1",
                &[],
            )
            .await
        {
            let v = row.get_string("value");
            if !v.trim().is_empty() {
                if let Ok(mut w) = self.signing_secret.write() {
                    *w = v;
                }
                return;
            }
        }
        if let Ok(mut w) = self.signing_secret.write() {
            *w = generated;
        }
    }

    pub fn secret(&self) -> String {
        self.signing_secret.read().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn invalidate_primary_admin_cache(&self) {
        if let Ok(mut w) = self.primary_admin_id.write() {
            *w = None;
        }
    }

    pub fn invalidate_auth_user_cache(&self, user_id: Option<i64>) {
        match user_id {
            Some(uid) => {
                self.user_cache.remove(&uid);
                self.session_cache.retain(|_, v| v.uid != uid);
            }
            None => {
                self.user_cache.clear();
                self.session_cache.clear();
            }
        }
    }

    pub fn invalidate_dept_approval_cache(&self, dept_id: Option<i64>) {
        match dept_id {
            Some(id) => {
                self.dept_approval_cache.remove(&id);
            }
            None => self.dept_approval_cache.clear(),
        }
    }

    pub async fn get_primary_admin_id(&self, db: &Database) -> Option<i64> {
        if let Ok(r) = self.primary_admin_id.read() {
            if let Some(val) = *r {
                return val;
            }
        }

        if let Ok(Some(cfg)) = db
            .query_one_opt(
                "SELECT value FROM app_config WHERE key = 'primary_admin_id' LIMIT 1",
                &[],
            )
            .await
        {
            if let Ok(parsed_id) = cfg.get_string("value").parse::<i64>() {
                if parsed_id > 0 {
                    if let Ok(Some(u)) = db
                        .query_one_opt("SELECT id, role FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(parsed_id)])
                        .await
                    {
                        if u.get_string("role") == "admin" {
                            if let Ok(mut w) = self.primary_admin_id.write() {
                                *w = Some(Some(parsed_id));
                            }
                            return Some(parsed_id);
                        }
                    }
                }
            }
        }

        let first = db
            .query_one_opt("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1", &[])
            .await
            .ok()
            .flatten()
            .map(|r| r.get_i64("id"));

        if let Some(fid) = first {
            let _ = db
                .set_app_config_value("primary_admin_id", &fid.to_string())
                .await;
        }
        if let Ok(mut w) = self.primary_admin_id.write() {
            *w = Some(first);
        }
        first
    }

    pub async fn load_user_by_id(&self, db: &Database, user_id: i64) -> Option<AuthUser> {
        let now = Instant::now();
        if let Some(cached) = self.user_cache.get(&user_id) {
            if cached.until > now {
                return Some(cached.user.clone());
            }
        }
        let row = db
            .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(user_id)])
            .await
            .ok()
            .flatten()?;
        let u = row_to_user(&row);
        let primary_admin_id = self.get_primary_admin_id(db).await;
        let auth_user = user_row_to_auth_user(&u, primary_admin_id);
        if self.user_cache.len() > 5000 {
            self.user_cache.clear();
        }
        self.user_cache.insert(
            user_id,
            CachedUser {
                user: auth_user.clone(),
                until: now + AUTH_CACHE_TTL,
            },
        );
        Some(auth_user)
    }

    pub async fn is_department_approved_for_user(&self, db: &Database, user: &AuthUser) -> bool {
        if user.role != "department" {
            return true;
        }
        let Some(dept_id) = user.department_id else {
            return false;
        };
        let now = Instant::now();
        if let Some(cached) = self.dept_approval_cache.get(&dept_id) {
            if cached.until > now {
                return cached.approved;
            }
        }
        let approved = db
            .query_one_opt(
                "SELECT is_approved, is_general FROM departments WHERE id = $1 LIMIT 1",
                &[DbVal::Int(dept_id)],
            )
            .await
            .ok()
            .flatten()
            .map(|r| r.get_bool("is_general") || r.get_bool("is_approved"))
            .unwrap_or(false);
        self.dept_approval_cache.insert(
            dept_id,
            CachedDeptApproval {
                approved,
                until: now + DEPT_APPROVAL_TTL,
            },
        );
        approved
    }

    pub async fn verify_access_token(&self, db: &Database, token: &str) -> Option<(i64, i64)> {
        if token.is_empty() {
            return None;
        }
        let now_sec = Utc::now().timestamp();
        let now_inst = Instant::now();

        if token.starts_with("hs_") {
            let token_hash = sha256_hex(token.as_bytes());
            if let Some(cached) = self.session_cache.get(&token_hash) {
                if cached.exp <= now_sec {
                    drop(cached);
                    self.session_cache.remove(&token_hash);
                } else if cached.until > now_inst {
                    return Some((cached.uid, cached.exp));
                }
            }
            let row = db
                .query_one_opt(
                    "SELECT id, user_id, device_id, expires_at FROM user_sessions WHERE token_hash = $1 AND revoked_at IS NULL LIMIT 1",
                    &[DbVal::Text(token_hash.clone())],
                )
                .await
                .ok()
                .flatten()?;
            let id = row.get_i64("id");
            let uid = row.get_i64("user_id");
            let exp = row.get_i64("expires_at");
            let device_id = row.get_string("device_id");
            if exp <= now_sec {
                let _ = db
                    .execute("DELETE FROM user_sessions WHERE id = $1", &[DbVal::Int(id)])
                    .await;
                return None;
            }
            if self.session_cache.len() > 5000 {
                self.session_cache.clear();
            }
            self.session_cache.insert(
                token_hash.clone(),
                CachedSession {
                    uid,
                    exp,
                    until: now_inst + AUTH_CACHE_TTL,
                },
            );
            // Throttle lastActiveAt updates to once per 60 seconds
            let should_touch = self
                .session_touch_map
                .get(&token_hash)
                .map(|t| now_inst.saturating_duration_since(*t) >= Duration::from_secs(60))
                .unwrap_or(true);
            if should_touch {
                if self.session_touch_map.len() > 5000 {
                    self.session_touch_map.clear();
                }
                self.session_touch_map.insert(token_hash.clone(), now_inst);
                let db_clone = db.clone();
                tokio::spawn(async move {
                    let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                    let _ = db_clone
                        .execute(
                            "UPDATE user_sessions SET last_active_at = $1 WHERE token_hash = $2",
                            &[DbVal::Text(now_iso.clone()), DbVal::Text(token_hash)],
                        )
                        .await;
                    if !device_id.is_empty() {
                        let _ = db_clone
                            .execute(
                                "UPDATE user_devices SET last_seen_at = $1 WHERE user_id = $2 AND device_id = $3 AND revoked_at IS NULL",
                                &[DbVal::Text(now_iso), DbVal::Int(uid), DbVal::Text(device_id)],
                            )
                            .await;
                    }
                });
            }
            return Some((uid, exp));
        }

        // Legacy HMAC-signed stateless fallback tokens
        let (encoded, sig) = token.split_once('.')?;
        let secret = self.secret();
        let expected_sig = hmac_sha256_b64url(secret.as_bytes(), encoded.as_bytes());
        if !constant_time_eq_str(sig, &expected_sig) {
            return None;
        }
        let raw_bytes = URL_SAFE_NO_PAD.decode(encoded.trim_end_matches('=')).ok()?;
        let parsed: Value = serde_json::from_slice(&raw_bytes).ok()?;
        let uid = parsed.get("uid")?.as_i64()?;
        let exp = parsed.get("exp")?.as_i64()?;
        if exp < now_sec {
            return None;
        }
        Some((uid, exp))
    }

    pub async fn create_access_token(
        &self,
        db: &Database,
        user_id: i64,
        ttl_seconds: i64,
        device: Option<&DeviceMetadata>,
    ) -> anyhow::Result<String> {
        let raw_token = format!("hs_{}", random_b64url(32));
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let expires_at = Utc::now().timestamp() + ttl_seconds;
        db.execute(
            "INSERT INTO user_sessions (token_hash, user_id, device_id, device_name, browser, os, ip_address, last_active_at, revoked_reason, expires_at, revoked_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'',$9,NULL,$10)",
            &[
                DbVal::Text(sha256_hex(raw_token.as_bytes())),
                DbVal::Int(user_id),
                DbVal::Text(device.map(|d| d.device_id.clone()).unwrap_or_default()),
                DbVal::Text(device.map(|d| d.device_name.clone()).unwrap_or_else(|| "Web browser".into())),
                DbVal::Text(device.map(|d| d.browser.clone()).unwrap_or_default()),
                DbVal::Text(device.map(|d| d.os.clone()).unwrap_or_default()),
                DbVal::Text(device.map(|d| d.ip_address.clone()).unwrap_or_default()),
                DbVal::Text(now_iso.clone()),
                DbVal::BigInt(expires_at),
                DbVal::Text(now_iso),
            ],
        )
        .await?;
        Ok(raw_token)
    }

    pub async fn upsert_user_device(
        &self,
        db: &Database,
        user_id: i64,
        device: &DeviceMetadata,
        verified_via: &str,
    ) -> anyhow::Result<()> {
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        db.execute(
            "INSERT INTO user_devices (user_id, device_id, device_name, browser, os, ip_address, verified_via, first_seen_at, last_seen_at, last_verified_at, revoked_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL)
             ON CONFLICT (user_id, device_id) DO UPDATE SET
               device_name = EXCLUDED.device_name,
               browser = EXCLUDED.browser,
               os = EXCLUDED.os,
               ip_address = EXCLUDED.ip_address,
               verified_via = EXCLUDED.verified_via,
               last_seen_at = EXCLUDED.last_seen_at,
               last_verified_at = EXCLUDED.last_verified_at,
               revoked_at = NULL",
            &[
                DbVal::Int(user_id),
                DbVal::Text(device.device_id.clone()),
                DbVal::Text(device.device_name.clone()),
                DbVal::Text(device.browser.clone()),
                DbVal::Text(device.os.clone()),
                DbVal::Text(device.ip_address.clone()),
                DbVal::Text(verified_via.to_string()),
                DbVal::Text(now_iso.clone()),
                DbVal::Text(now_iso.clone()),
                DbVal::Text(now_iso),
            ],
        )
        .await?;
        Ok(())
    }

    pub async fn issue_single_device_session(
        &self,
        db: &Database,
        user_id: i64,
        device: &DeviceMetadata,
        verified_via: &str,
    ) -> anyhow::Result<(String, String, bool)> {
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let now_sec = Utc::now().timestamp();
        let active = db
            .query(
                "SELECT id, device_id FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $2",
                &[DbVal::Int(user_id), DbVal::BigInt(now_sec)],
            )
            .await?;

        let had_other = active
            .iter()
            .any(|r| r.get_string("device_id") != device.device_id);

        if !active.is_empty() {
            let reason = if had_other { "switched_device" } else { "replaced" };
            db.execute(
                "UPDATE user_sessions SET revoked_at = $1, revoked_reason = $2 WHERE user_id = $3 AND revoked_at IS NULL",
                &[DbVal::Text(now_iso), DbVal::Text(reason.into()), DbVal::Int(user_id)],
            )
            .await?;
        }
        self.invalidate_auth_user_cache(Some(user_id));
        self.upsert_user_device(db, user_id, device, verified_via)
            .await?;
        let token = self
            .create_access_token(db, user_id, SESSION_TTL_SECONDS, Some(device))
            .await?;
        let token_hash = sha256_hex(token.as_bytes());
        Ok((token, token_hash, had_other))
    }

    pub async fn evaluate_single_device_login(
        &self,
        db: &Database,
        user_id: i64,
        device: &DeviceMetadata,
    ) -> anyhow::Result<(bool, Option<&'static str>, Option<ActiveSessionDevice>)> {
        let now_sec = Utc::now().timestamp();
        let active_other = db
            .query_one_opt(
                "SELECT device_name, browser, os, ip_address, last_active_at, created_at FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $2 AND device_id != $3 ORDER BY id DESC LIMIT 1",
                &[DbVal::Int(user_id), DbVal::BigInt(now_sec), DbVal::Text(device.device_id.clone())],
            )
            .await?;

        if let Some(s) = active_other {
            let dn = s.get_string("device_name");
            return Ok((
                false,
                Some("active_other_device"),
                Some(ActiveSessionDevice {
                    device_name: if dn.is_empty() { "Another device".into() } else { dn },
                    browser: s.get_string("browser"),
                    os: s.get_string("os"),
                    ip_address: s.get_string("ip_address"),
                    last_active_at: s.get_opt_string("last_active_at"),
                    created_at: s.get_string("created_at"),
                }),
            ));
        }

        let known_devices = db
            .query(
                "SELECT * FROM user_devices WHERE user_id = $1 AND revoked_at IS NULL",
                &[DbVal::Int(user_id)],
            )
            .await?;

        if known_devices.is_empty() {
            return Ok((true, None, None));
        }

        if known_devices
            .iter()
            .any(|d| d.get_string("device_id") == device.device_id)
        {
            return Ok((true, None, None));
        }

        let latest = known_devices
            .iter()
            .max_by(|a, b| a.get_string("last_seen_at").cmp(&b.get_string("last_seen_at")));

        Ok((
            false,
            Some("unrecognized_device"),
            latest.map(|d| ActiveSessionDevice {
                device_name: d.get_string("device_name"),
                browser: d.get_string("browser"),
                os: d.get_string("os"),
                ip_address: d.get_string("ip_address"),
                last_active_at: Some(d.get_string("last_seen_at")),
                created_at: d.get_string("first_seen_at"),
            }),
        ))
    }

    pub async fn revoke_access_token(&self, db: &Database, token: &str, reason: &str) {
        if !token.starts_with("hs_") {
            return;
        }
        let hash = sha256_hex(token.as_bytes());
        self.session_cache.remove(&hash);
        self.session_touch_map.remove(&hash);
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let _ = db
            .execute(
                "UPDATE user_sessions SET revoked_at = $1, revoked_reason = $2 WHERE token_hash = $3 AND revoked_at IS NULL",
                &[DbVal::Text(now_iso), DbVal::Text(reason.into()), DbVal::Text(hash)],
            )
            .await;
    }

    pub async fn revoke_all_user_sessions(&self, db: &Database, user_id: i64, reason: &str) {
        self.invalidate_auth_user_cache(Some(user_id));
        let now_iso = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let _ = db
            .execute(
                "UPDATE user_sessions SET revoked_at = $1, revoked_reason = $2 WHERE user_id = $3 AND revoked_at IS NULL",
                &[DbVal::Text(now_iso), DbVal::Text(reason.into()), DbVal::Int(user_id)],
            )
            .await;
    }

    pub fn create_department_link_token(&self, user_id: i64, ttl_seconds: i64) -> String {
        let payload = json!({
            "purpose": "dept_link",
            "uid": user_id,
            "exp": Utc::now().timestamp() + ttl_seconds,
        });
        let encoded = URL_SAFE_NO_PAD.encode(payload.to_string().as_bytes());
        let sig = hmac_sha256_b64url(
            self.secret().as_bytes(),
            format!("dept_link:{}", encoded).as_bytes(),
        );
        format!("dlt_{}.{}", encoded, sig)
    }

    pub fn verify_department_link_token(&self, token: &str) -> Option<i64> {
        let raw = token.strip_prefix("dlt_")?;
        let (encoded, sig) = raw.split_once('.')?;
        let expected = hmac_sha256_b64url(
            self.secret().as_bytes(),
            format!("dept_link:{}", encoded).as_bytes(),
        );
        if !constant_time_eq_str(sig, &expected) {
            return None;
        }
        let decoded = URL_SAFE_NO_PAD.decode(encoded.trim_end_matches('=')).ok()?;
        let val: Value = serde_json::from_slice(&decoded).ok()?;
        if val.get("purpose")?.as_str()? != "dept_link" {
            return None;
        }
        let uid = val.get("uid")?.as_i64()?;
        let exp = val.get("exp")?.as_i64()?;
        if exp < Utc::now().timestamp() {
            return None;
        }
        Some(uid)
    }

    pub fn create_device_challenge_token(
        &self,
        uid: i64,
        device_id: &str,
        reason: &str,
        auth_method: &str,
        face_verified: bool,
    ) -> String {
        let payload = DeviceChallengePayload {
            purpose: "device_verify".to_string(),
            uid,
            device_id: device_id.to_string(),
            reason: reason.to_string(),
            auth_method: auth_method.to_string(),
            face_verified,
            exp: Utc::now().timestamp() + 600,
        };
        let encoded = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&payload).unwrap_or_default());
        let sig = hmac_sha256_b64url(
            self.secret().as_bytes(),
            format!("device_verify:{}", encoded).as_bytes(),
        );
        format!("dvc_{}.{}", encoded, sig)
    }

    pub fn verify_device_challenge_token(&self, token: &str) -> Option<DeviceChallengePayload> {
        let raw = token.strip_prefix("dvc_")?;
        let (encoded, sig) = raw.split_once('.')?;
        let expected = hmac_sha256_b64url(
            self.secret().as_bytes(),
            format!("device_verify:{}", encoded).as_bytes(),
        );
        if !constant_time_eq_str(sig, &expected) {
            return None;
        }
        let decoded = URL_SAFE_NO_PAD.decode(encoded.trim_end_matches('=')).ok()?;
        let parsed: DeviceChallengePayload = serde_json::from_slice(&decoded).ok()?;
        if parsed.purpose != "device_verify"
            || parsed.device_id.is_empty()
            || !matches!(
                parsed.reason.as_str(),
                "active_other_device" | "unrecognized_device"
            )
            || !matches!(parsed.auth_method.as_str(), "password" | "passcode" | "face")
            || parsed.exp < Utc::now().timestamp()
        {
            return None;
        }
        Some(parsed)
    }

    pub fn is_device_challenge_blocked(&self, challenge_token: &str) -> bool {
        let key = sha256_hex(challenge_token.as_bytes());
        if let Some(entry) = self.device_challenge_failures.get(&key) {
            if Instant::now() < entry.1 && entry.0 >= 5 {
                return true;
            }
        }
        false
    }

    pub fn record_device_challenge_failure(&self, challenge_token: &str) -> u32 {
        let key = sha256_hex(challenge_token.as_bytes());
        let now = Instant::now();
        let mut entry = self
            .device_challenge_failures
            .entry(key)
            .or_insert((0, now + Duration::from_secs(600)));
        if now >= entry.1 {
            *entry = (1, now + Duration::from_secs(600));
        } else {
            entry.0 += 1;
        }
        entry.0
    }

    pub fn clear_device_challenge_failures(&self, challenge_token: &str) {
        self.device_challenge_failures
            .remove(&sha256_hex(challenge_token.as_bytes()));
    }

    pub fn check_passcode_throttle(&self, email: &str, ip: &str) -> Option<u64> {
        let key = format!("{}|{}", email.to_lowercase(), ip);
        let now = Instant::now();
        if let Some(entry) = self.passcode_failures.get(&key) {
            if now < entry.1 && entry.0 >= 5 {
                return Some(entry.1.saturating_duration_since(now).as_secs().max(1));
            }
        }
        None
    }

    pub fn record_passcode_failure(&self, email: &str, ip: &str) {
        let key = format!("{}|{}", email.to_lowercase(), ip);
        let now = Instant::now();
        let mut entry = self
            .passcode_failures
            .entry(key)
            .or_insert((0, now + Duration::from_secs(900)));
        if now >= entry.1 {
            *entry = (1, now + Duration::from_secs(900));
        } else {
            entry.0 += 1;
        }
    }

    pub fn clear_passcode_failures(&self, email: &str, ip: &str) {
        let key = format!("{}|{}", email.to_lowercase(), ip);
        self.passcode_failures.remove(&key);
    }

    pub fn sign_upload_filename(&self, filename: &str) -> String {
        let exp = Utc::now().timestamp() + 60 * 60 * 24 * 30;
        let data = format!("{}:{}", filename, exp);
        let sig = hmac_sha256_b64url(self.secret().as_bytes(), data.as_bytes());
        let encoded = crate::validation::encode_uri_component(filename);
        format!("/api/uploads/{}?exp={}&sig={}", encoded, exp, sig)
    }

    pub fn verify_upload_signature(&self, filename: &str, exp_str: &str, sig: &str) -> bool {
        let Ok(exp) = exp_str.parse::<i64>() else {
            return false;
        };
        if exp < Utc::now().timestamp() {
            return false;
        }
        let expected = hmac_sha256_b64url(
            self.secret().as_bytes(),
            format!("{}:{}", filename, exp).as_bytes(),
        );
        constant_time_eq_str(sig, &expected)
    }

    pub async fn generate_recovery_codes(&self, db: &Database, user_id: i64, count: usize) -> anyhow::Result<Vec<String>> {
        db.execute("DELETE FROM recovery_codes WHERE user_id = $1", &[DbVal::Int(user_id)])
            .await?;
        const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let mut codes = Vec::with_capacity(count);
        let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        for _ in 0..count {
            let b1 = random_bytes::<4>();
            let b2 = random_bytes::<4>();
            let chunk = |bs: &[u8; 4]| -> String {
                bs.iter()
                    .map(|b| ALPHABET[(*b as usize) % ALPHABET.len()] as char)
                    .collect()
            };
            let code = format!("HC-{}-{}", chunk(&b1), chunk(&b2));
            let hash = hash_password(&code)?;
            db.execute(
                "INSERT INTO recovery_codes (user_id, code_hash, used_at, created_at) VALUES ($1,$2,NULL,$3)",
                &[DbVal::Int(user_id), DbVal::Text(hash), DbVal::Text(now.clone())],
            )
            .await?;
            codes.push(code);
        }
        Ok(codes)
    }

    pub async fn verify_and_consume_recovery_code(&self, db: &Database, user_id: i64, raw_code: &str) -> bool {
        let normalized = raw_code.trim().to_uppercase();
        if normalized.is_empty() {
            return false;
        }
        let Ok(rows) = db
            .query(
                "SELECT id, code_hash FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL",
                &[DbVal::Int(user_id)],
            )
            .await
        else {
            return false;
        };
        for r in rows {
            let hash = r.get_string("code_hash");
            if verify_password(&normalized, &hash) {
                let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
                let _ = db
                    .execute(
                        "UPDATE recovery_codes SET used_at = $1 WHERE id = $2",
                        &[DbVal::Text(now), DbVal::Int(r.get_i64("id"))],
                    )
                    .await;
                return true;
            }
        }
        false
    }
}

fn random_bytes<const N: usize>() -> [u8; N] {
    use rand::RngCore;
    let mut b = [0u8; N];
    rand::thread_rng().fill_bytes(&mut b);
    b
}

pub fn is_user_account_locked(locked_until: Option<&str>) -> bool {
    let Some(raw) = locked_until else {
        return false;
    };
    chrono::DateTime::parse_from_rfc3339(raw)
        .map(|dt| dt.timestamp_millis() > Utc::now().timestamp_millis())
        .unwrap_or(false)
}

pub fn user_row_to_auth_user(u: &UserRow, primary_admin_id: Option<i64>) -> AuthUser {
    AuthUser {
        id: u.id,
        name: u.name.clone(),
        email: u.email.clone(),
        recovery_email: u.recovery_email.clone(),
        has_passcode: u.passcode_hash.as_ref().is_some_and(|s| !s.is_empty()),
        phone: u.phone.clone(),
        national_id: u.national_id.clone(),
        national_id_status: u.national_id_status.clone(),
        national_id_kind: u.national_id_kind.clone(),
        national_id_verified_at: u.national_id_verified_at.clone(),
        national_id_verified_method: u.national_id_verified_method.clone(),
        national_id_card_url: u.national_id_card_url.clone(),
        location: u.location.clone(),
        role: u.role.clone(),
        department_id: u.department_id,
        permissions: ManagerPermissions::parse_json(&u.permissions),
        is_primary_admin: primary_admin_id.is_some_and(|pid| pid == u.id),
        avatar_color: u.avatar_color.clone(),
        avatar_url: u.avatar_url.clone(),
        face_reference_url: u.face_reference_url.clone(),
        face_captured_at: u.face_captured_at.clone(),
        has_face_reference: u.face_reference_url.as_ref().is_some_and(|s| !s.is_empty()),
        email_notifications: u.email_notifications,
        push_notifications: u.push_notifications,
        is_blocked: u.is_blocked,
        is_locked: is_user_account_locked(u.locked_until.as_deref()),
        locked_until: u.locked_until.clone(),
        terms_accepted_at: u.terms_accepted_at.clone(),
        privacy_accepted_at: u.privacy_accepted_at.clone(),
        biometric_consent_at: u.biometric_consent_at.clone(),
        consent_version: u.consent_version.clone(),
    }
}

pub fn serialize_user(user: &AuthUser) -> Value {
    json!({
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "recoveryEmail": user.recovery_email,
        "hasPasscode": user.has_passcode,
        "phone": user.phone,
        "nationalId": user.national_id,
        "nationalIdStatus": user.national_id_status,
        "nationalIdKind": user.national_id_kind,
        "nationalIdVerifiedAt": user.national_id_verified_at,
        "nationalIdVerifiedMethod": user.national_id_verified_method,
        "nationalIdCardUrl": user.national_id_card_url,
        "location": user.location,
        "role": user.role,
        "departmentId": user.department_id,
        "permissions": user.permissions,
        "isPrimaryAdmin": user.is_primary_admin,
        "avatarColor": user.avatar_color,
        "avatarUrl": user.avatar_url,
        "faceReferenceUrl": user.face_reference_url,
        "faceCapturedAt": user.face_captured_at,
        "hasFaceReference": user.has_face_reference,
        "emailNotifications": user.email_notifications,
        "pushNotifications": user.push_notifications,
        "isBlocked": user.is_blocked,
        "isLocked": user.is_locked,
        "lockedUntil": user.locked_until,
        "termsAcceptedAt": user.terms_accepted_at,
        "privacyAcceptedAt": user.privacy_accepted_at,
        "biometricConsentAt": user.biometric_consent_at,
        "consentVersion": user.consent_version,
    })
}

pub fn parse_cookies(headers: &HeaderMap) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Some(raw) = headers.get(header::COOKIE).and_then(|v| v.to_str().ok()) else {
        return out;
    };
    for part in raw.split(';') {
        if let Some((k, v)) = part.split_once('=') {
            let key = k.trim();
            if key.is_empty() {
                continue;
            }
            let val = crate::db::helpers::percent_decode_path_segment(v.trim());
            out.insert(key.to_string(), val);
        }
    }
    out
}

pub fn extract_request_token(headers: &HeaderMap) -> Option<(String, &'static str)> {
    if let Some(auth) = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()) {
        if let Some(bearer) = auth.strip_prefix("Bearer ") {
            let trimmed = bearer.trim();
            if !trimmed.is_empty() {
                return Some((trimmed.to_string(), "bearer"));
            }
        }
    }
    let cookies = parse_cookies(headers);
    if let Some(tok) = cookies.get(SESSION_COOKIE_NAME) {
        if !tok.is_empty() {
            return Some((tok.clone(), "cookie"));
        }
    }
    None
}

pub fn is_same_origin_safe_for_cookie_mutation(
    headers: &HeaderMap,
    allowed_cors_origins: &[String],
) -> bool {
    let target_host = headers
        .get("x-forwarded-host")
        .and_then(|v| v.to_str().ok())
        .or_else(|| headers.get(header::HOST).and_then(|v| v.to_str().ok()))
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .unwrap_or("");

    let is_allowed_origin = |candidate_url: &str| -> bool {
        let trimmed = candidate_url.trim().trim_end_matches('/');
        if allowed_cors_origins
            .iter()
            .any(|o| o.trim().trim_end_matches('/').eq_ignore_ascii_case(trimmed))
        {
            return true;
        }
        if target_host.is_empty() {
            return false;
        }
        if let Ok(u) = url::Url::parse(candidate_url) {
            let h = match u.port() {
                Some(p) => format!("{}:{}", u.host_str().unwrap_or(""), p),
                None => u.host_str().unwrap_or("").to_string(),
            };
            return h == target_host;
        }
        false
    };

    if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !origin.is_empty() {
            return is_allowed_origin(origin);
        }
    }
    if let Some(referer) = headers.get(header::REFERER).and_then(|v| v.to_str().ok()) {
        if !referer.is_empty() {
            if let Ok(u) = url::Url::parse(referer) {
                let ref_origin = u.origin().ascii_serialization();
                return is_allowed_origin(&ref_origin);
            }
            return false;
        }
    }
    headers
        .get("x-requested-with")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| !v.trim().is_empty())
}

pub fn is_https_request(headers: &HeaderMap) -> bool {
    headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .is_some_and(|p| p.trim().eq_ignore_ascii_case("https"))
}

pub fn build_session_cookie(headers: &HeaderMap, token: &str, ttl: i64) -> HeaderValue {
    let encoded = crate::validation::encode_uri_component(token);
    let attrs = if is_https_request(headers) {
        "HttpOnly; Secure; SameSite=None; Partitioned"
    } else {
        "HttpOnly; SameSite=Lax"
    };
    let raw = format!(
        "{}={}; Path=/; Max-Age={}; {}",
        SESSION_COOKIE_NAME, encoded, ttl, attrs
    );
    HeaderValue::from_str(&raw).unwrap_or_else(|_| HeaderValue::from_static(""))
}

pub fn build_clear_session_cookie(headers: &HeaderMap) -> HeaderValue {
    let attrs = if is_https_request(headers) {
        "HttpOnly; Secure; SameSite=None; Partitioned"
    } else {
        "HttpOnly; SameSite=Lax"
    };
    let raw = format!("{}=; Path=/; Max-Age=0; {}", SESSION_COOKIE_NAME, attrs);
    HeaderValue::from_str(&raw).unwrap_or_else(|_| HeaderValue::from_static(""))
}

pub fn extract_device_metadata(headers: &HeaderMap, remote_ip: Option<&str>, explicit_device_id: Option<&str>) -> DeviceMetadata {
    let ua = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let ua_slice: String = ua.chars().take(400).collect();

    let header_id = headers.get("x-device-id").and_then(|v| v.to_str().ok());
    let candidate = explicit_device_id.or(header_id).unwrap_or("").trim();
    let valid_explicit = candidate.len() >= 8
        && candidate.len() <= 100
        && candidate
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');

    let ip_address = extract_client_ip(headers, remote_ip);
    let device_id = if valid_explicit {
        candidate.to_string()
    } else {
        let digest = sha256_hex(format!("{}:{}", ua, ip_address).as_bytes());
        format!("fp-{}", &digest[..24])
    };

    let lower = ua_slice.to_lowercase();
    let browser = if lower.contains("edg/") {
        "Microsoft Edge"
    } else if lower.contains("opr/") || lower.contains("opera") {
        "Opera"
    } else if lower.contains("firefox/") {
        "Firefox"
    } else if lower.contains("samsungbrowser/") {
        "Samsung Internet"
    } else if lower.contains("chrome/") && !lower.contains("chromium/") {
        "Chrome"
    } else if lower.contains("safari/") && !lower.contains("chrome/") {
        "Safari"
    } else {
        "Web browser"
    };

    let os = if lower.contains("iphone") || lower.contains("ipad") || lower.contains("ipod") {
        if lower.contains("ipad") { "iPadOS" } else { "iOS" }
    } else if lower.contains("android") {
        "Android"
    } else if lower.contains("windows nt") {
        "Windows"
    } else if lower.contains("cros") {
        "ChromeOS"
    } else if lower.contains("mac os x") || lower.contains("macintosh") {
        "macOS"
    } else if lower.contains("linux") {
        "Linux"
    } else {
        "Unknown OS"
    };

    let device_name = if os == "Unknown OS" {
        browser.to_string()
    } else {
        format!("{} on {}", browser, os)
    };

    DeviceMetadata {
        device_id,
        device_name,
        browser: browser.to_string(),
        os: os.to_string(),
        ip_address,
    }
}

pub async fn record_compliance_audit(
    db: &Database,
    actor_user_id: Option<i64>,
    target_user_id: Option<i64>,
    category: &str,
    action: &str,
    summary: &str,
    ip_address: &str,
) {
    let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let _ = db
        .execute(
            "INSERT INTO compliance_audit_logs (actor_user_id, target_user_id, category, action, summary, ip_address, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            &[
                DbVal::OptInt(actor_user_id),
                DbVal::OptInt(target_user_id),
                DbVal::Text(category.to_string()),
                DbVal::Text(action.to_string()),
                DbVal::Text(crate::crypto::encrypt_text(summary)),
                DbVal::Text(ip_address.chars().take(64).collect()),
                DbVal::Text(now),
            ],
        )
        .await;
}

pub struct AuthContext {
    pub user: AuthUser,
    pub token: String,
    pub token_hash: Option<String>,
    pub client_ip: String,
    pub headers: HeaderMap,
}

impl<S> FromRequestParts<S> for AuthContext
where
    AppState: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = AppState::from_ref(state);
        let remote_ip = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0.ip().to_string());
        let client_ip = extract_client_ip(&parts.headers, remote_ip.as_deref());

        let Some((token, source)) = extract_request_token(&parts.headers) else {
            return Err(AppError::unauthorized("Authentication required"));
        };

        if source == "cookie"
            && matches!(
                parts.method.as_str(),
                "POST" | "PUT" | "PATCH" | "DELETE"
            )
            && !is_same_origin_safe_for_cookie_mutation(
                &parts.headers,
                &app_state.config.cors_origins,
            )
        {
            return Err(AppError::forbidden("Cross-site request validation failed"));
        }

        let Some((uid, _exp)) = app_state
            .auth
            .verify_access_token(&app_state.db, &token)
            .await
        else {
            return Err(AppError::unauthorized("Invalid or expired session token"));
        };

        let Some(user) = app_state.auth.load_user_by_id(&app_state.db, uid).await else {
            return Err(AppError::unauthorized("Account not found"));
        };

        if user.is_blocked {
            return Err(AppError::forbidden(
                "Your account has been blocked by the centre administrator.",
            ));
        }
        if user.is_locked {
            return Err(AppError::Locked(
                "Your account has been locked. Verify your identity to unlock access."
                    .to_string(),
            ));
        }
        if !app_state
            .auth
            .is_department_approved_for_user(&app_state.db, &user)
            .await
        {
            return Err(AppError::forbidden(
                "Your department desk registration is pending approval by the centre administrator or manager.",
            ));
        }

        let token_hash = if token.starts_with("hs_") {
            Some(sha256_hex(token.as_bytes()))
        } else {
            None
        };

        Ok(AuthContext {
            user,
            token,
            token_hash,
            client_ip,
            headers: parts.headers.clone(),
        })
    }
}

pub struct OptionalAuthContext {
    pub user: Option<AuthUser>,
    pub client_ip: String,
    pub headers: HeaderMap,
}

impl<S> FromRequestParts<S> for OptionalAuthContext
where
    AppState: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = AppState::from_ref(state);
        let remote_ip = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0.ip().to_string());
        let client_ip = extract_client_ip(&parts.headers, remote_ip.as_deref());

        let user = if let Some((token, _)) = extract_request_token(&parts.headers) {
            if let Some((uid, _)) = app_state
                .auth
                .verify_access_token(&app_state.db, &token)
                .await
            {
                app_state.auth.load_user_by_id(&app_state.db, uid).await
            } else {
                None
            }
        } else {
            None
        };

        Ok(OptionalAuthContext {
            user,
            client_ip,
            headers: parts.headers.clone(),
        })
    }
}

#[derive(Clone, Debug)]
pub struct MaybeConnectInfo(pub Option<ConnectInfo<SocketAddr>>);

impl std::ops::Deref for MaybeConnectInfo {
    type Target = Option<ConnectInfo<SocketAddr>>;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl<S> FromRequestParts<S> for MaybeConnectInfo
where
    S: Send + Sync,
{
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        _state: &S,
    ) -> Result<Self, Self::Rejection> {
        Ok(MaybeConnectInfo(
            parts.extensions.get::<ConnectInfo<SocketAddr>>().cloned(),
        ))
    }
}

