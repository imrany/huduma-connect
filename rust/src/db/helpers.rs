use axum::http::StatusCode;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

use crate::auth::{serialize_user, user_row_to_auth_user, AuthService, DeviceMetadata};
use crate::config::{
    AppConfig, CONSENT_POLICY_VERSION, DEFAULT_CENTRE_DESCRIPTION, DEFAULT_CENTRE_LOCATION,
    DEFAULT_CENTRE_MOTTO, DEFAULT_CENTRE_NAME, DEFAULT_HERO_SUBTITLE,
};
use crate::db::{
    models::{
        AuthUser, DepartmentDataAccessRequestRow, DepartmentRow, FaceVerificationRow,
        HydratedMessage, MessageAttachment, MessageReactionSummary, MessageRow,
        NationalIdVerificationRow, ReplyPreview, UserRow,
    },
    row_to_department, row_to_event, row_to_media_asset, row_to_message, row_to_user, Database,
    DbRow, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::notifications::is_email_configured;
use crate::storage::{StorageCategory, StorageService};
use crate::validation::{
    has_admin_right, strip_biometric_percentage_text, validate_kenyan_phone,
};
use crate::ws::WsHub;

const AVATAR_PALETTE: &[&str] = &[
    "#059669", "#0284c7", "#7c3aed", "#db2777", "#ea580c", "#0d9488", "#4f46e5", "#b45309",
];

pub const MAX_LOGIN_FAILURES: i64 = 5;
pub const ACCOUNT_LOCK_DURATION_MS: i64 = 30 * 60 * 1000;
pub const DEPARTMENT_DATA_ACCESS_TTL_MS: i64 = 4 * 60 * 60 * 1000;

pub const VALID_EVENT_CATEGORIES: &[&str] = &[
    "Service Clinic",
    "Outreach",
    "Town Hall",
    "Mobile Desk",
    "Announcement",
];

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn future_iso_millis(millis: i64) -> String {
    (Utc::now() + Duration::milliseconds(millis))
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn is_accepted_terms(val: &Value) -> bool {
    match val {
        Value::Bool(b) => *b,
        Value::String(s) => {
            let t = s.trim().to_lowercase();
            matches!(t.as_str(), "true" | "1" | "yes" | "on")
        }
        Value::Number(n) => n.as_i64() == Some(1),
        _ => false,
    }
}

pub fn pick_avatar_color(seed: &str) -> &'static str {
    let mut hash: u32 = 2166136261;
    for b in seed.as_bytes() {
        hash ^= *b as u32;
        hash = hash.wrapping_mul(16777619);
    }
    AVATAR_PALETTE[(hash as usize) % AVATAR_PALETTE.len()]
}

pub fn build_in_clause_i64(ids: &[i64], start_idx: usize) -> (String, Vec<DbVal>) {
    if ids.is_empty() {
        return ("NULL".to_string(), Vec::new());
    }
    let mut placeholders = Vec::with_capacity(ids.len());
    let mut vals = Vec::with_capacity(ids.len());
    for (i, id) in ids.iter().enumerate() {
        placeholders.push(format!("${}", start_idx + i));
        vals.push(DbVal::Int(*id));
    }
    (placeholders.join(", "), vals)
}

pub fn percent_decode_path_segment(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((h << 4) | l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn extract_filename_from_route(url: Option<&str>, prefix: &str) -> Option<String> {
    let raw = url?.trim();
    let without_query = raw.split('?').next().unwrap_or(raw);
    let tail = without_query.strip_prefix(prefix)?;
    let decoded = percent_decode_path_segment(tail);
    let clean = std::path::Path::new(&decoded)
        .file_name()
        .and_then(|s| s.to_str())?
        .to_string();
    if crate::validation::is_safe_storage_filename(&clean) {
        Some(clean)
    } else {
        None
    }
}

pub async fn delete_old_avatar_file(storage: &StorageService, avatar_url: Option<&str>) {
    if let Some(name) = extract_filename_from_route(avatar_url, "/api/avatars/") {
        let _ = storage.delete_stored_file(StorageCategory::Avatars, &name).await;
    }
}

pub async fn delete_old_logo_file(storage: &StorageService, logo_url: Option<&str>) {
    if let Some(name) = extract_filename_from_route(logo_url, "/api/logos/") {
        let _ = storage.delete_stored_file(StorageCategory::Logos, &name).await;
    }
}

pub async fn cleanup_user_face_files(db: &Database, storage: &StorageService, user_id: i64) {
    if let Ok(Some(u)) = db
        .query_one_opt(
            "SELECT face_reference_url FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(user_id)],
        )
        .await
    {
        if let Some(name) =
            extract_filename_from_route(u.get_opt_string("face_reference_url").as_deref(), "/api/faces/")
        {
            let _ = storage.delete_stored_file(StorageCategory::Faces, &name).await;
        }
    }
    if let Ok(rows) = db
        .query(
            "SELECT snapshot_url FROM face_verifications WHERE user_id = $1",
            &[DbVal::Int(user_id)],
        )
        .await
    {
        for r in rows {
            if let Some(name) =
                extract_filename_from_route(r.get_opt_string("snapshot_url").as_deref(), "/api/faces/")
            {
                let _ = storage.delete_stored_file(StorageCategory::Faces, &name).await;
            }
        }
    }
}

pub async fn cleanup_user_id_doc_files(db: &Database, storage: &StorageService, user_id: i64) {
    if let Ok(Some(u)) = db
        .query_one_opt(
            "SELECT national_id_card_url FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(user_id)],
        )
        .await
    {
        if let Some(name) = extract_filename_from_route(
            u.get_opt_string("national_id_card_url").as_deref(),
            "/api/id-docs/",
        ) {
            let _ = storage.delete_stored_file(StorageCategory::IdDocs, &name).await;
        }
    }
    if let Ok(rows) = db
        .query(
            "SELECT id_card_image_url, selfie_snapshot_url FROM national_id_verifications WHERE user_id = $1",
            &[DbVal::Int(user_id)],
        )
        .await
    {
        for r in rows {
            for col in ["id_card_image_url", "selfie_snapshot_url"] {
                if let Some(name) =
                    extract_filename_from_route(r.get_opt_string(col).as_deref(), "/api/id-docs/")
                {
                    let _ = storage.delete_stored_file(StorageCategory::IdDocs, &name).await;
                }
            }
        }
    }
}

pub async fn unlink_media_for_message(
    db: &Database,
    storage: &StorageService,
    message_id: i64,
) -> usize {
    let Ok(rows) = db
        .query(
            "SELECT * FROM media_assets WHERE message_id = $1",
            &[DbVal::Int(message_id)],
        )
        .await
    else {
        return 0;
    };

    let mut unlinked = 0usize;
    for r in rows {
        let asset = row_to_media_asset(&r);
        let safe_name = std::path::Path::new(&asset.storage_filename)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        if !safe_name.is_empty()
            && storage
                .delete_stored_file(StorageCategory::Uploads, safe_name)
                .await
        {
            unlinked += 1;
        }
    }
    let _ = db
        .execute(
            "DELETE FROM media_assets WHERE message_id = $1",
            &[DbVal::Int(message_id)],
        )
        .await;
    unlinked
}

pub async fn find_user_by_identifier(db: &Database, identifier: &str) -> Option<UserRow> {
    let raw = identifier.trim();
    if raw.is_empty() {
        return None;
    }
    let lower = raw.to_lowercase();
    let phone_norm = validate_kenyan_phone(raw).ok();

    let row = if let Some(ref pn) = phone_norm {
        db.query_one_opt(
            "SELECT * FROM users WHERE email = $1 OR phone = $2 OR phone = $3 OR national_id = $4 OR lower(trim(national_id)) = $1 LIMIT 1",
            &[
                DbVal::Text(lower),
                DbVal::Text(raw.to_string()),
                DbVal::Text(pn.clone()),
                DbVal::Text(raw.to_string()),
            ],
        )
        .await
        .ok()
        .flatten()
    } else {
        db.query_one_opt(
            "SELECT * FROM users WHERE email = $1 OR phone = $2 OR national_id = $3 OR lower(trim(national_id)) = $1 LIMIT 1",
            &[
                DbVal::Text(lower),
                DbVal::Text(raw.to_string()),
                DbVal::Text(raw.to_string()),
            ],
        )
        .await
        .ok()
        .flatten()
    };

    row.map(|r| row_to_user(&r))
}

pub async fn find_duplicate_user(
    db: &Database,
    email: &str,
    phone: &str,
    national_id: &str,
    exclude_user_id: Option<i64>,
) -> Option<&'static str> {
    if !email.trim().is_empty() {
        if let Ok(Some(r)) = db
            .query_one_opt(
                "SELECT id FROM users WHERE email = $1 LIMIT 1",
                &[DbVal::Text(email.trim().to_lowercase())],
            )
            .await
        {
            if Some(r.get_i64("id")) != exclude_user_id {
                return Some("email");
            }
        }
    }
    if !phone.trim().is_empty() {
        if let Ok(Some(r)) = db
            .query_one_opt(
                "SELECT id FROM users WHERE phone = $1 LIMIT 1",
                &[DbVal::Text(phone.trim().to_string())],
            )
            .await
        {
            if Some(r.get_i64("id")) != exclude_user_id {
                return Some("phone");
            }
        }
    }
    if !national_id.trim().is_empty() {
        if let Ok(Some(r)) = db
            .query_one_opt(
                "SELECT id FROM users WHERE national_id = $1 LIMIT 1",
                &[DbVal::Text(national_id.trim().to_string())],
            )
            .await
        {
            if Some(r.get_i64("id")) != exclude_user_id {
                return Some("national ID");
            }
        }
    }
    None
}

pub async fn clear_login_failures_and_locks(db: &Database, user_id: i64) -> anyhow::Result<()> {
    db.execute(
        "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, lock_reason = '' WHERE id = $1",
        &[DbVal::Int(user_id)],
    )
    .await?;
    Ok(())
}

pub async fn record_failed_login_attempt(db: &Database, u: &UserRow) -> anyhow::Result<()> {
    let next_attempts = u.failed_login_attempts + 1;
    if next_attempts >= MAX_LOGIN_FAILURES {
        let locked_until = future_iso_millis(ACCOUNT_LOCK_DURATION_MS);
        db.execute(
            "UPDATE users SET failed_login_attempts = $1, locked_until = $2, lock_reason = $3 WHERE id = $4",
            &[
                DbVal::Int(next_attempts),
                DbVal::OptText(Some(locked_until)),
                DbVal::Text("Too many failed sign-in attempts".to_string()),
                DbVal::Int(u.id),
            ],
        )
        .await?;
        let now = now_iso();
        let _ = db
            .execute(
                "UPDATE user_sessions SET revoked_at = $1, revoked_reason = 'account_locked' WHERE user_id = $2 AND revoked_at IS NULL",
                &[DbVal::Text(now), DbVal::Int(u.id)],
            )
            .await;
    } else {
        db.execute(
            "UPDATE users SET failed_login_attempts = $1 WHERE id = $2",
            &[DbVal::Int(next_attempts), DbVal::Int(u.id)],
        )
        .await?;
    }
    Ok(())
}

pub fn build_account_locked_error(u: &UserRow) -> AppError {
    AppError::CustomJson(
        StatusCode::LOCKED,
        json!({
            "error": "Your account is locked for security. Verify your face or use a backup recovery code to unlock access.",
            "accountLocked": true,
            "lockedUntil": u.locked_until,
            "lockReason": u.lock_reason,
            "canUnlockWithFace": u.face_reference_url.is_some(),
        }),
    )
}

pub async fn complete_login_with_single_device_check(
    db: &Database,
    auth: &AuthService,
    ws: &WsHub,
    u: &UserRow,
    device: DeviceMetadata,
    auth_method: &str,
    face_verified: bool,
) -> AppResult<(String, Value, String)> {
    if u.failed_login_attempts > 0 || u.locked_until.is_some() {
        let _ = clear_login_failures_and_locks(db, u.id).await;
        auth.invalidate_auth_user_cache(Some(u.id));
    }

    let (allowed, reason_opt, active_device) = auth
        .evaluate_single_device_login(db, u.id, &device)
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;

    if allowed {
        if u.terms_accepted_at.is_none()
            || u.privacy_accepted_at.is_none()
            || u.consent_version != CONSENT_POLICY_VERSION
        {
            let now = now_iso();
            let t_acc = u.terms_accepted_at.clone().unwrap_or_else(|| now.clone());
            let p_acc = u.privacy_accepted_at.clone().unwrap_or(now);
            let _ = db
                .execute(
                    "UPDATE users SET terms_accepted_at = $1, privacy_accepted_at = $2, consent_version = $3 WHERE id = $4",
                    &[
                        DbVal::OptText(Some(t_acc)),
                        DbVal::OptText(Some(p_acc)),
                        DbVal::Text(CONSENT_POLICY_VERSION.to_string()),
                        DbVal::Int(u.id),
                    ],
                )
                .await;
            auth.invalidate_auth_user_cache(Some(u.id));
        }

        let verified_via = if auth_method == "face" {
            "face_verification"
        } else {
            "initial_login"
        };
        let (token, token_hash, _) = auth
            .issue_single_device_session(db, u.id, &device, verified_via)
            .await
            .map_err(|e| AppError::internal(e.to_string()))?;

        ws.disconnect_user_sockets(
            u.id,
            "Signed in on a new session",
            Some(&token_hash),
            None,
        );

        let auth_u = match auth.load_user_by_id(db, u.id).await {
            Some(fresh) => fresh,
            None => {
                let primary = auth.get_primary_admin_id(db).await;
                user_row_to_auth_user(u, primary)
            }
        };

        return Ok((token, serialize_user(&auth_u), device.device_id));
    }

    let face_auth_enabled = get_face_auth_enabled(db).await;
    let email_supported = is_email_configured(db).await;
    let can_use_face = face_auth_enabled && u.face_reference_url.is_some();

    let mut available_methods = Vec::new();
    if face_verified && can_use_face {
        available_methods.push("face_confirm");
    }
    if can_use_face {
        available_methods.push("face");
    }
    if auth_method != "password" {
        available_methods.push("password");
    }
    if auth_method != "passcode" && u.passcode_hash.is_some() {
        available_methods.push("passcode");
    }
    if email_supported {
        available_methods.push("email_code");
    }
    available_methods.push("recovery_code");

    let reason = reason_opt.unwrap_or("unrecognized_device");
    let challenge_token = auth.create_device_challenge_token(
        u.id,
        &device.device_id,
        reason,
        auth_method,
        face_verified,
    );

    let active_name = active_device
        .as_ref()
        .map(|d| d.device_name.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("another device");
    let message = if reason == "active_other_device" {
        format!(
            "Your account is active on {}. Verify your identity to sign out that device and link this one.",
            active_name
        )
    } else {
        "Unrecognized device detected. Verify your identity to link this device and continue."
            .to_string()
    };

    Err(AppError::CustomJson(
        StatusCode::CONFLICT,
        json!({
            "error": message,
            "requiresDeviceVerification": true,
            "challengeToken": challenge_token,
            "reason": reason,
            "activeDevice": active_device,
            "currentDevice": {
                "deviceName": device.device_name,
                "browser": device.browser,
                "os": device.os,
            },
            "canUseFaceVerification": can_use_face,
            "availableMethods": available_methods,
            "hasPasscode": u.passcode_hash.is_some(),
            "emailSupported": email_supported,
        }),
    ))
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrandingPayload {
    pub app_name: String,
    pub center_name: String,
    pub center_location: String,
    pub center_motto: String,
    pub support_email: String,
    pub support_phone: String,
    pub center_description: String,
    pub hero_subtitle: String,
    pub service_hours: String,
    pub dpo_name: String,
    pub dpo_email: String,
    pub dpo_phone: String,
    pub odpc_registration_number: String,
    pub logo_url: Option<String>,
    pub hero_image_url: Option<String>,
}

pub async fn get_branding_payload(db: &Database) -> BrandingPayload {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let val = |k: &str| cfg.get(k).map(|s| s.trim().to_string()).unwrap_or_default();
    let app_name = {
        let s = val("app_name");
        if s.is_empty() { "Huduma Hub".into() } else { s }
    };
    let configured_center = val("center_name");
    let center_name = if !configured_center.is_empty() {
        configured_center
    } else if app_name != "Huduma Hub" {
        app_name.clone()
    } else {
        DEFAULT_CENTRE_NAME.into()
    };
    let center_location = {
        let s = val("center_location");
        if s.is_empty() { DEFAULT_CENTRE_LOCATION.into() } else { s }
    };
    let center_motto = {
        let s = val("center_motto");
        if s.is_empty() { DEFAULT_CENTRE_MOTTO.into() } else { s }
    };
    let center_description = {
        let s = val("center_description");
        if s.is_empty() { DEFAULT_CENTRE_DESCRIPTION.into() } else { s }
    };
    let hero_subtitle = {
        let s = val("hero_subtitle");
        if s.is_empty() { DEFAULT_HERO_SUBTITLE.into() } else { s }
    };
    let service_hours = {
        let s = val("center_service_hours");
        if s.is_empty() { val("service_hours") } else { s }
    };
    let service_hours = if service_hours.is_empty() {
        "Monday – Friday, 8:00 AM – 5:00 PM".into()
    } else {
        service_hours
    };
    let logo_url = {
        let a = val("app_logo_url");
        if !a.is_empty() {
            Some(a)
        } else {
            let b = val("logo_url");
            if b.is_empty() { None } else { Some(b) }
        }
    };
    let hero_image_url = {
        let h = val("center_hero_image_url");
        if h.is_empty() { None } else { Some(h) }
    };

    BrandingPayload {
        app_name,
        center_name,
        center_location,
        center_motto,
        support_email: val("support_email"),
        support_phone: val("support_phone"),
        center_description,
        hero_subtitle,
        service_hours,
        dpo_name: val("dpo_name"),
        dpo_email: val("dpo_email"),
        dpo_phone: val("dpo_phone"),
        odpc_registration_number: val("odpc_registration_number"),
        logo_url,
        hero_image_url,
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemePayload {
    pub mode: String,
    pub forced: bool,
}

pub async fn get_theme_payload(db: &Database) -> ThemePayload {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let raw = cfg.get("theme_mode").map(|s| s.trim()).unwrap_or("system");
    let mode = if raw == "light" || raw == "dark" {
        raw.to_string()
    } else {
        "system".to_string()
    };
    let forced = cfg.get("theme_forced").map(|s| s.as_str()) == Some("true");
    ThemePayload { mode, forced }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepartmentSignupPolicy {
    pub mode: String,
    pub code: String,
}

pub async fn get_department_signup_policy(db: &Database) -> DepartmentSignupPolicy {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let raw = cfg
        .get("department_signup_mode")
        .map(|s| s.trim())
        .unwrap_or("open");
    let mode = if raw == "restricted" || raw == "disabled" {
        raw.to_string()
    } else {
        "open".to_string()
    };
    let code = cfg
        .get("department_signup_code")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    DepartmentSignupPolicy { mode, code }
}

pub async fn get_face_verification_mode(db: &Database) -> String {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    if cfg.get("face_verification_mode").map(|s| s.trim()) == Some("manual") {
        "manual".to_string()
    } else {
        "auto".to_string()
    }
}

pub async fn get_face_auth_enabled(db: &Database) -> bool {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    match cfg.get("face_auth_enabled") {
        Some(v) => v == "true",
        None => true,
    }
}

pub async fn get_message_media_limit_mb(db: &Database, cfg_defaults: &AppConfig) -> i64 {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    if let Some(raw) = cfg.get("max_message_media_mb") {
        if let Ok(n) = raw.trim().parse::<i64>() {
            if (2..=cfg_defaults.max_upload_limit_mb).contains(&n) {
                return n;
            }
        }
    }
    cfg_defaults.default_upload_limit_mb
}

pub async fn get_message_media_limit_bytes(db: &Database, cfg_defaults: &AppConfig) -> usize {
    (get_message_media_limit_mb(db, cfg_defaults).await as usize) * 1024 * 1024
}

pub fn get_dept_room_type(dept: &DepartmentRow) -> &'static str {
    if dept.is_general || dept.room_type == "general" {
        "general"
    } else if dept.room_type == "custom" {
        "custom"
    } else {
        "department"
    }
}

pub fn serialize_channel(dept: &DepartmentRow) -> Value {
    let room_type = get_dept_room_type(dept);
    let has_desk_identity = room_type == "department";
    json!({
        "id": dept.id,
        "slug": dept.slug,
        "name": dept.name,
        "shortCode": dept.short_code,
        "description": dept.description,
        "rules": dept.rules,
        "companyEmail": if has_desk_identity { dept.company_email.clone() } else { None },
        "companyPhone": if has_desk_identity { dept.company_phone.clone() } else { None },
        "registrationNumber": if has_desk_identity { dept.registration_number.clone() } else { None },
        "officeLocation": dept.office_location,
        "counterNumber": dept.counter_number,
        "floorWing": dept.floor_wing,
        "serviceHours": dept.service_hours,
        "servicesOffered": dept.services_offered,
        "logoUrl": dept.logo_url,
        "iconName": dept.icon_name,
        "accentColor": dept.accent_color,
        "roomType": room_type,
        "createdById": dept.created_by_id,
        "isGeneral": dept.is_general,
        "isPublic": dept.is_public,
        "isApproved": dept.is_approved,
        "isBlocked": dept.is_blocked,
        "requiresFaceVerification": dept.requires_face_verification,
        "createdAt": dept.created_at,
    })
}

pub fn row_to_face_verification(r: &DbRow) -> FaceVerificationRow {
    FaceVerificationRow {
        id: r.get_i64("id"),
        user_id: r.get_i64("user_id"),
        channel_id: r.get_opt_i64("channel_id"),
        requested_by_id: r.get_opt_i64("requested_by_id"),
        purpose: r.get_string("purpose"),
        snapshot_url: r.get_opt_string("snapshot_url"),
        status: r.get_string("status"),
        confidence: r.get_opt_i64("confidence"),
        summary: r.get_dec_string("summary"),
        method: r.get_string("method"),
        reviewed_by_id: r.get_opt_i64("reviewed_by_id"),
        reviewed_at: r.get_opt_string("reviewed_at"),
        review_note: r.get_dec_string("review_note"),
        created_at: r.get_string("created_at"),
        completed_at: r.get_opt_string("completed_at"),
    }
}

pub fn serialize_face_verification(
    v: &FaceVerificationRow,
    redact_for_citizen: bool,
    requested_by_name: Option<&str>,
    reviewed_by_name: Option<&str>,
) -> Value {
    let mut obj = json!({
        "id": v.id,
        "userId": v.user_id,
        "channelId": v.channel_id,
        "requestedById": v.requested_by_id,
        "purpose": v.purpose,
        "snapshotUrl": v.snapshot_url,
        "status": v.status,
        "confidence": if redact_for_citizen { Value::Null } else { json!(v.confidence) },
        "summary": if redact_for_citizen { strip_biometric_percentage_text(&v.summary) } else { v.summary.clone() },
        "method": v.method,
        "reviewedById": v.reviewed_by_id,
        "reviewedAt": v.reviewed_at,
        "reviewNote": v.review_note,
        "createdAt": v.created_at,
        "completedAt": v.completed_at,
    });
    if let Some(req_n) = requested_by_name {
        obj["requestedByName"] = json!(req_n);
    }
    if let Some(rev_n) = reviewed_by_name {
        obj["reviewedByName"] = json!(rev_n);
    }
    obj
}

pub fn row_to_national_id_verification(r: &DbRow) -> NationalIdVerificationRow {
    NationalIdVerificationRow {
        id: r.get_i64("id"),
        user_id: r.get_i64("user_id"),
        national_id_number: r.get_string("national_id_number"),
        id_kind: r.get_string("id_kind"),
        id_card_image_url: r.get_opt_string("id_card_image_url"),
        selfie_snapshot_url: r.get_opt_string("selfie_snapshot_url"),
        status: r.get_string("status"),
        decision_mode: r.get_string("decision_mode"),
        match_confidence: r.get_opt_i64("match_confidence"),
        id_face_detected: r.get_bool("id_face_detected"),
        liveness_passed: r.get_bool("liveness_passed"),
        summary: r.get_dec_string("summary"),
        consent_accepted_at: r.get_string("consent_accepted_at"),
        photo_deleted_at: r.get_opt_string("photo_deleted_at"),
        photo_deletion_reason: r.get_opt_string("photo_deletion_reason"),
        reviewed_by_id: r.get_opt_i64("reviewed_by_id"),
        review_note: r.get_dec_string("review_note"),
        reviewed_at: r.get_opt_string("reviewed_at"),
        expires_at: r.get_string("expires_at"),
        created_at: r.get_string("created_at"),
        completed_at: r.get_opt_string("completed_at"),
    }
}

pub fn serialize_national_id_verification(
    v: &NationalIdVerificationRow,
    redact: bool,
    reviewer_name: Option<&str>,
) -> Value {
    json!({
        "id": v.id,
        "userId": v.user_id,
        "nationalIdNumber": v.national_id_number,
        "idKind": v.id_kind,
        "idCardImageUrl": v.id_card_image_url,
        "selfieSnapshotUrl": v.selfie_snapshot_url,
        "status": v.status,
        "decisionMode": v.decision_mode,
        "matchConfidence": if redact { Value::Null } else { json!(v.match_confidence) },
        "idFaceDetected": v.id_face_detected,
        "livenessPassed": v.liveness_passed,
        "summary": if redact { strip_biometric_percentage_text(&v.summary) } else { v.summary.clone() },
        "consentAcceptedAt": v.consent_accepted_at,
        "photoDeletedAt": v.photo_deleted_at,
        "photoDeletionReason": v.photo_deletion_reason,
        "reviewedById": v.reviewed_by_id,
        "reviewerName": reviewer_name,
        "reviewNote": v.review_note,
        "reviewedAt": v.reviewed_at,
        "expiresAt": v.expires_at,
        "createdAt": v.created_at,
        "completedAt": v.completed_at,
    })
}

pub fn row_to_department_data_access_request(r: &DbRow) -> DepartmentDataAccessRequestRow {
    DepartmentDataAccessRequestRow {
        id: r.get_i64("id"),
        channel_id: r.get_i64("channel_id"),
        requested_by_id: r.get_i64("requested_by_id"),
        citizen_id: r.get_i64("citizen_id"),
        scope: r.get_string("scope"),
        purpose: r.get_string("purpose"),
        reason: r.get_dec_string("reason"),
        status: r.get_string("status"),
        decision_mode: r.get_string("decision_mode"),
        decision_note: r.get_dec_string("decision_note"),
        expires_at: r.get_string("expires_at"),
        revoked_at: r.get_opt_string("revoked_at"),
        revoked_by_id: r.get_opt_i64("revoked_by_id"),
        access_count: r.get_i64("access_count"),
        last_accessed_at: r.get_opt_string("last_accessed_at"),
        created_at: r.get_string("created_at"),
    }
}

pub fn has_full_citizen_data_access(user: &AuthUser) -> bool {
    user.role == "admin" || has_admin_right(&user.role, &user.permissions, "canManageUsers")
}

pub async fn find_active_department_data_access_grant(
    db: &Database,
    channel_id: i64,
    citizen_id: i64,
    scope: &str,
) -> Option<DepartmentDataAccessRequestRow> {
    let rows = db
        .query(
            "SELECT * FROM department_data_access_requests
             WHERE channel_id = $1 AND citizen_id = $2 AND status = 'approved' AND revoked_at IS NULL
             ORDER BY id DESC LIMIT 20",
            &[DbVal::Int(channel_id), DbVal::Int(citizen_id)],
        )
        .await
        .ok()?;
    let now_ms = Utc::now().timestamp_millis();
    for r in rows {
        let req = row_to_department_data_access_request(&r);
        let exp_ms = chrono::DateTime::parse_from_rfc3339(&req.expires_at)
            .map(|d| d.timestamp_millis())
            .unwrap_or(0);
        if exp_ms <= now_ms {
            continue;
        }
        if req.scope == "all" || req.scope == "full_profile" || req.scope == scope {
            return Some(req);
        }
    }
    None
}

pub async fn touch_department_data_access_grant(db: &Database, grant_id: i64) {
    let now = now_iso();
    let _ = db
        .execute(
            "UPDATE department_data_access_requests SET access_count = access_count + 1, last_accessed_at = $1 WHERE id = $2",
            &[DbVal::Text(now), DbVal::Int(grant_id)],
        )
        .await;
}

pub async fn get_active_department_data_access_map(
    db: &Database,
    channel_id: i64,
    citizen_ids: &[i64],
) -> HashMap<i64, DepartmentDataAccessRequestRow> {
    let mut map = HashMap::new();
    if citizen_ids.is_empty() {
        return map;
    }
    let (ph, mut vals) = build_in_clause_i64(citizen_ids, 2);
    vals.insert(0, DbVal::Int(channel_id));
    let sql = format!(
        "SELECT * FROM department_data_access_requests
         WHERE channel_id = $1 AND citizen_id IN ({}) AND status = 'approved' AND revoked_at IS NULL
         ORDER BY id DESC",
        ph
    );
    let Ok(rows) = db.query(&sql, &vals).await else {
        return map;
    };
    let now_ms = Utc::now().timestamp_millis();
    for r in rows {
        let item = row_to_department_data_access_request(&r);
        let exp_ms = chrono::DateTime::parse_from_rfc3339(&item.expires_at)
            .map(|d| d.timestamp_millis())
            .unwrap_or(0);
        if exp_ms <= now_ms {
            continue;
        }
        let cid = item.citizen_id;
        map.entry(cid).or_insert(item);
    }
    map
}

pub async fn is_citizen_associated_with_department(
    db: &Database,
    department_id: i64,
    citizen_id: i64,
) -> bool {
    if let Ok(Some(_)) = db
        .query_one_opt(
            "SELECT id FROM user_departments WHERE department_id = $1 AND user_id = $2 LIMIT 1",
            &[DbVal::Int(department_id), DbVal::Int(citizen_id)],
        )
        .await
    {
        return true;
    }
    if let Ok(Some(_)) = db
        .query_one_opt(
            "SELECT id FROM inquiry_tickets WHERE channel_id = $1 AND citizen_id = $2 LIMIT 1",
            &[DbVal::Int(department_id), DbVal::Int(citizen_id)],
        )
        .await
    {
        return true;
    }
    if let Ok(Some(_)) = db
        .query_one_opt(
            "SELECT id FROM messages WHERE channel_id = $1 AND (citizen_id = $2 OR sender_id = $2) LIMIT 1",
            &[DbVal::Int(department_id), DbVal::Int(citizen_id)],
        )
        .await
    {
        return true;
    }
    false
}

pub async fn can_user_access_centre_room(
    db: &Database,
    ws: &WsHub,
    room: &DepartmentRow,
    user: &AuthUser,
) -> bool {
    if user.role == "admin" || user.has_right("canManageChatrooms") {
        return true;
    }
    if room.is_blocked {
        return false;
    }
    if room.is_public {
        return true;
    }
    ws.is_user_custom_room_member(db, room.id, user.id).await
}

pub async fn hydrate_messages(
    db: &Database,
    auth: &AuthService,
    rows: &[MessageRow],
    channel_slug: Option<&str>,
) -> AppResult<Vec<HydratedMessage>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }

    let mut user_ids = HashSet::new();
    let mut message_ids = Vec::with_capacity(rows.len());
    let mut reply_ids = HashSet::new();

    for r in rows {
        user_ids.insert(r.sender_id);
        if let Some(cid) = r.citizen_id {
            user_ids.insert(cid);
        }
        if let Some(rid) = r.recipient_id {
            user_ids.insert(rid);
        }
        if let Some(pid) = r.pinned_by_id {
            user_ids.insert(pid);
        }
        if let Some(rep) = r.reply_to_message_id {
            reply_ids.insert(rep);
        }
        message_ids.push(r.id);
    }

    let mut parent_map: HashMap<i64, MessageRow> = HashMap::new();
    if !reply_ids.is_empty() {
        let rids: Vec<i64> = reply_ids.iter().copied().collect();
        let (ph, vals) = build_in_clause_i64(&rids, 1);
        let sql = format!("SELECT * FROM messages WHERE id IN ({})", ph);
        if let Ok(prows) = db.query(&sql, &vals).await {
            for pr in prows {
                let m = row_to_message(&pr);
                user_ids.insert(m.sender_id);
                parent_map.insert(m.id, m);
            }
        }
    }

    #[derive(Clone)]
    struct UserSnippet {
        name: String,
        role: String,
        department_id: Option<i64>,
        avatar_color: String,
        avatar_url: Option<String>,
    }

    let mut user_map: HashMap<i64, UserSnippet> = HashMap::new();
    if !user_ids.is_empty() {
        let uids: Vec<i64> = user_ids.into_iter().collect();
        let (ph, vals) = build_in_clause_i64(&uids, 1);
        let sql = format!(
            "SELECT id, name, role, department_id, avatar_color, avatar_url FROM users WHERE id IN ({})",
            ph
        );
        if let Ok(urows) = db.query(&sql, &vals).await {
            for ur in urows {
                user_map.insert(
                    ur.get_i64("id"),
                    UserSnippet {
                        name: ur.get_string("name"),
                        role: ur.get_string("role"),
                        department_id: ur.get_opt_i64("department_id"),
                        avatar_color: ur.get_string("avatar_color"),
                        avatar_url: ur.get_opt_string("avatar_url"),
                    },
                );
            }
        }
    }

    let mut dept_map: HashMap<i64, DepartmentRow> = HashMap::new();
    if let Ok(drows) = db
        .query(
            "SELECT * FROM departments WHERE is_general = $1",
            &[DbVal::Bool(false)],
        )
        .await
    {
        for dr in drows {
            let d = row_to_department(&dr);
            dept_map.insert(d.id, d);
        }
    }

    let mut reaction_map: HashMap<i64, Vec<MessageReactionSummary>> = HashMap::new();
    {
        let (ph, vals) = build_in_clause_i64(&message_ids, 1);
        let sql = format!("SELECT * FROM reactions WHERE message_id IN ({})", ph);
        if let Ok(rrows) = db.query(&sql, &vals).await {
            for rr in rrows {
                let mid = rr.get_i64("message_id");
                let uid = rr.get_i64("user_id");
                let emoji = rr.get_string("emoji");
                let list = reaction_map.entry(mid).or_default();
                if let Some(entry) = list.iter_mut().find(|e| e.emoji == emoji) {
                    entry.count += 1;
                    entry.user_ids.push(uid);
                } else {
                    list.push(MessageReactionSummary {
                        emoji,
                        count: 1,
                        user_ids: vec![uid],
                    });
                }
            }
        }
    }

    let mut all_asset_msg_ids: Vec<i64> = message_ids.clone();
    for rid in reply_ids {
        if !all_asset_msg_ids.contains(&rid) {
            all_asset_msg_ids.push(rid);
        }
    }
    let mut asset_map: HashMap<i64, Vec<MessageAttachment>> = HashMap::new();
    if !all_asset_msg_ids.is_empty() {
        let (ph, vals) = build_in_clause_i64(&all_asset_msg_ids, 1);
        let sql = format!(
            "SELECT * FROM media_assets WHERE message_id IN ({}) ORDER BY id ASC",
            ph
        );
        if let Ok(arows) = db.query(&sql, &vals).await {
            for ar in arows {
                let asset = row_to_media_asset(&ar);
                asset_map.entry(asset.message_id).or_default().push(MessageAttachment {
                    id: Some(asset.id),
                    url: auth.sign_upload_filename(&asset.storage_filename),
                    name: asset.original_name,
                    kind: asset.media_kind,
                    size: Some(asset.size_bytes),
                    mime_type: Some(asset.mime_type),
                });
            }
        }
    }

    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        let sender = user_map.get(&r.sender_id);
        let sender_dept = sender
            .filter(|s| s.role == "department")
            .and_then(|s| s.department_id)
            .and_then(|did| dept_map.get(&did));
        let is_dept_identity = r.send_as_department && sender_dept.is_some();
        let citizen = r.citizen_id.and_then(|cid| user_map.get(&cid));

        let parent = r.reply_to_message_id.and_then(|pid| parent_map.get(&pid));
        let reply_to = parent.map(|p| {
            let ps = user_map.get(&p.sender_id);
            let pdept = ps
                .filter(|s| s.role == "department")
                .and_then(|s| s.department_id)
                .and_then(|did| dept_map.get(&did));
            let pas_dept = p.send_as_department && pdept.is_some();
            let passets_count = asset_map
                .get(&p.id)
                .map(|v| v.len())
                .filter(|&c| c > 0)
                .unwrap_or_else(|| if p.attachment_url.is_some() { 1 } else { 0 });

            ReplyPreview {
                id: p.id,
                sender_id: p.sender_id,
                sender_name: if pas_dept {
                    let d = pdept.unwrap();
                    format!("{} ({})", d.name, d.short_code)
                } else {
                    ps.map(|s| s.name.clone())
                        .unwrap_or_else(|| "Unknown User".into())
                },
                sender_role: ps
                    .map(|s| s.role.clone())
                    .unwrap_or_else(|| "citizen".into()),
                send_as_department: Some(pas_dept),
                sender_department_name: pdept.map(|d| d.name.clone()),
                sender_department_short_code: pdept.map(|d| d.short_code.clone()),
                content: p.content.clone(),
                attachment_name: p.attachment_name.clone(),
                attachment_type: p.attachment_type.clone(),
                attachment_count: Some(passets_count),
            }
        });

        let msg_assets = asset_map.remove(&r.id).unwrap_or_default();
        let attachments = if !msg_assets.is_empty() {
            msg_assets
        } else if let Some(ref url) = r.attachment_url {
            vec![MessageAttachment {
                id: None,
                url: url.clone(),
                name: r
                    .attachment_name
                    .clone()
                    .unwrap_or_else(|| "attachment".into()),
                kind: r
                    .attachment_type
                    .clone()
                    .unwrap_or_else(|| "document".into()),
                size: r.attachment_size,
                mime_type: None,
            }]
        } else {
            Vec::new()
        };

        let first = attachments.first();
        out.push(HydratedMessage {
            id: r.id,
            channel_id: r.channel_id,
            channel_slug: channel_slug.map(|s| s.to_string()),
            sender_id: r.sender_id,
            sender_name: sender
                .map(|s| s.name.clone())
                .unwrap_or_else(|| "Unknown User".into()),
            sender_role: sender
                .map(|s| s.role.clone())
                .unwrap_or_else(|| "citizen".into()),
            sender_avatar_color: sender
                .map(|s| s.avatar_color.clone())
                .unwrap_or_else(|| "#059669".into()),
            sender_avatar_url: sender.and_then(|s| s.avatar_url.clone()),
            send_as_department: is_dept_identity,
            sender_department_id: sender_dept.map(|d| d.id),
            sender_department_name: sender_dept.map(|d| d.name.clone()),
            sender_department_short_code: sender_dept.map(|d| d.short_code.clone()),
            sender_department_logo_url: sender_dept.and_then(|d| d.logo_url.clone()),
            sender_department_accent_color: sender_dept.map(|d| d.accent_color.clone()),
            recipient_id: r.recipient_id,
            citizen_id: r.citizen_id,
            citizen_name: citizen.map(|c| c.name.clone()),
            reply_to_message_id: r.reply_to_message_id,
            reply_to,
            content: r.content.clone(),
            attachment_url: first
                .map(|a| a.url.clone())
                .or_else(|| r.attachment_url.clone()),
            attachment_name: first
                .map(|a| a.name.clone())
                .or_else(|| r.attachment_name.clone()),
            attachment_type: first
                .map(|a| a.kind.clone())
                .or_else(|| r.attachment_type.clone()),
            attachment_size: first.and_then(|a| a.size).or(r.attachment_size),
            attachments,
            client_temp_id: r.client_temp_id.clone(),
            status: r.status.clone(),
            is_pinned: r.is_pinned,
            pinned_at: r.pinned_at.clone(),
            pinned_by_id: r.pinned_by_id,
            pinned_by_name: r
                .pinned_by_id
                .and_then(|pid| user_map.get(&pid).map(|u| u.name.clone())),
            created_at: r.created_at.clone(),
            edited_at: r.edited_at.clone(),
            reactions: reaction_map.remove(&r.id).unwrap_or_default(),
        });
    }
    Ok(out)
}

pub async fn get_reactions_for_message(
    db: &Database,
    message_id: i64,
) -> Vec<MessageReactionSummary> {
    let Ok(rows) = db
        .query(
            "SELECT * FROM reactions WHERE message_id = $1 ORDER BY id ASC",
            &[DbVal::Int(message_id)],
        )
        .await
    else {
        return Vec::new();
    };
    let mut list: Vec<MessageReactionSummary> = Vec::new();
    for r in rows {
        let emoji = r.get_string("emoji");
        let uid = r.get_i64("user_id");
        if let Some(entry) = list.iter_mut().find(|e| e.emoji == emoji) {
            entry.count += 1;
            entry.user_ids.push(uid);
        } else {
            list.push(MessageReactionSummary {
                emoji,
                count: 1,
                user_ids: vec![uid],
            });
        }
    }
    list
}

pub fn normalize_event_category(raw: Option<&str>) -> String {
    if let Some(s) = raw {
        let t = s.trim().to_lowercase();
        if let Some(found) = VALID_EVENT_CATEGORIES
            .iter()
            .find(|c| c.to_lowercase() == t)
        {
            return (*found).to_string();
        }
    }
    "Service Clinic".to_string()
}

pub async fn serialize_events_list(
    db: &Database,
    viewer_id: Option<i64>,
    include_unpublished: bool,
) -> AppResult<Vec<Value>> {
    let sql = if include_unpublished {
        "SELECT * FROM centre_events ORDER BY event_date ASC, start_time ASC, id DESC"
    } else {
        "SELECT * FROM centre_events WHERE is_published = $1 ORDER BY event_date ASC, start_time ASC, id DESC"
    };
    let rows = if include_unpublished {
        db.query(sql, &[]).await?
    } else {
        db.query(sql, &[DbVal::Bool(true)]).await?
    };

    if rows.is_empty() {
        return Ok(Vec::new());
    }

    let events: Vec<_> = rows.iter().map(row_to_event).collect();
    let event_ids: Vec<i64> = events.iter().map(|e| e.id).collect();
    let mut rsvp_counts: HashMap<i64, i64> = HashMap::new();
    let mut user_rsvps: HashSet<i64> = HashSet::new();

    let (ph, vals) = build_in_clause_i64(&event_ids, 1);
    let rsvp_sql = format!("SELECT event_id, user_id FROM event_rsvps WHERE event_id IN ({})", ph);
    if let Ok(rrows) = db.query(&rsvp_sql, &vals).await {
        for r in rrows {
            let eid = r.get_i64("event_id");
            let uid = r.get_i64("user_id");
            *rsvp_counts.entry(eid).or_insert(0) += 1;
            if viewer_id == Some(uid) {
                user_rsvps.insert(eid);
            }
        }
    }

    let mut dept_map: HashMap<i64, (String, String, String)> = HashMap::new();
    if let Ok(drows) = db
        .query("SELECT id, name, slug, short_code FROM departments", &[])
        .await
    {
        for d in drows {
            dept_map.insert(
                d.get_i64("id"),
                (
                    d.get_string("name"),
                    d.get_string("slug"),
                    d.get_string("short_code"),
                ),
            );
        }
    }

    Ok(events
        .into_iter()
        .map(|ev| {
            let count = rsvp_counts.get(&ev.id).copied().unwrap_or(0);
            let linked = ev.linked_channel_id.and_then(|cid| dept_map.get(&cid));
            json!({
                "id": ev.id,
                "title": ev.title,
                "summary": ev.summary,
                "category": ev.category,
                "location": ev.location,
                "eventDate": ev.event_date,
                "startTime": ev.start_time,
                "endTime": ev.end_time,
                "isAllDay": ev.is_all_day,
                "requirements": ev.requirements,
                "coverImageUrl": ev.cover_image_url,
                "accentColor": ev.accent_color,
                "capacity": ev.capacity,
                "linkedChannelId": ev.linked_channel_id,
                "linkedChannelName": linked.map(|l| l.0.clone()),
                "linkedChannelSlug": linked.map(|l| l.1.clone()),
                "linkedChannelShortCode": linked.map(|l| l.2.clone()),
                "isCancelled": ev.is_cancelled,
                "isPublished": ev.is_published,
                "createdById": ev.created_by_id,
                "createdAt": ev.created_at,
                "updatedAt": ev.updated_at,
                "rsvpCount": count,
                "isRsvped": user_rsvps.contains(&ev.id),
            })
        })
        .collect())
}
