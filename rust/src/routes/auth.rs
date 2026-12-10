use axum::{
    extract::{Multipart, Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

use crate::auth::{
    build_clear_session_cookie, build_session_cookie, extract_device_metadata,
    extract_request_token, is_same_origin_safe_for_cookie_mutation, is_user_account_locked,
    record_compliance_audit, serialize_user, user_row_to_auth_user, AuthContext,
    MaybeConnectInfo,
};
use crate::biometrics::{
    delete_face_file, delete_id_doc_files, extract_front_id_details, parse_base64_image_data_url,
    store_encrypted_id_doc_pair, store_face_snapshot_data_url, validate_and_analyze_face_buffer,
    verify_id_card_against_selfie, verify_live_face_against_reference,
};
use crate::config::{APP_VERSION, CONSENT_POLICY_VERSION, SESSION_TTL_SECONDS};
use crate::crypto::{
    encrypt_text, hash_password, random_b64url, random_six_digit_code, sha256_hex, verify_password,
};
use crate::db::{
    helpers::{
        build_in_clause_i64, cleanup_user_face_files, cleanup_user_id_doc_files,
        clear_login_failures_and_locks, complete_login_with_single_device_check,
        delete_old_avatar_file, delete_old_logo_file, find_duplicate_user,
        find_user_by_identifier, future_iso_millis, get_branding_payload,
        get_department_signup_policy, get_dept_room_type, get_face_auth_enabled,
        get_face_verification_mode, get_message_media_limit_mb, get_theme_payload,
        is_accepted_terms, now_iso, pick_avatar_color, record_failed_login_attempt,
        row_to_national_id_verification, serialize_channel, serialize_face_verification,
        serialize_national_id_verification, row_to_face_verification, unlink_media_for_message,
        build_account_locked_error,
    },
    row_to_department, row_to_user, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::notifications::{
    is_email_configured, is_web_push_configured, send_email_notification, send_push_to_users,
};
use crate::rate_limit::extract_client_ip;
use crate::routes::multipart_util::{parse_multipart, validate_and_store_image};
use crate::state::AppState;
use crate::storage::StorageCategory;
use crate::validation::{
    derive_department_short_code, escape_html, evaluate_password_strength,
    is_valid_hex_color, mask_pii_value, parse_permissions, strip_biometric_percentage_text,
    validate_kenyan_national_id, validate_kenyan_phone, validate_kenyan_support_phone,
};

fn get_dummy_hash() -> &'static str {
    static DUMMY: once_cell::sync::OnceCell<String> = once_cell::sync::OnceCell::new();
    DUMMY.get_or_init(|| {
        hash_password("Huduma-Dummy-Timing-Guard#2026!").unwrap_or_default()
    })
}

fn client_ip_from(headers: &HeaderMap, remote: MaybeConnectInfo) -> String {
    let r = remote.0.map(|c| c.0.ip().to_string());
    extract_client_ip(headers, r.as_deref())
}

fn json_with_session_cookie(headers: &HeaderMap, token: &str, body: Value) -> Response {
    let mut resp = (StatusCode::OK, Json(body)).into_response();
    let cookie = build_session_cookie(headers, token, SESSION_TTL_SECONDS);
    resp.headers_mut().insert(header::SET_COOKIE, cookie);
    resp
}

fn json_created_with_session_cookie(headers: &HeaderMap, token: &str, body: Value) -> Response {
    let mut resp = (StatusCode::CREATED, Json(body)).into_response();
    let cookie = build_session_cookie(headers, token, SESSION_TTL_SECONDS);
    resp.headers_mut().insert(header::SET_COOKIE, cookie);
    resp
}

pub async fn bootstrap_status(State(state): State<AppState>) -> AppResult<Json<Value>> {
    let admin_row = state
        .db
        .query_one_opt(
            "SELECT count(*) AS cnt FROM users WHERE role = 'admin'",
            &[],
        )
        .await?;
    let has_admin = admin_row.map(|r| r.get_i64("cnt") > 0).unwrap_or(false);

    let all_active_rows = state
        .db
        .query("SELECT * FROM departments ORDER BY name ASC", &[])
        .await?
        .into_iter()
        .map(|r| row_to_department(&r))
        .collect::<Vec<_>>();

    let dept_rows: Vec<&_> = all_active_rows
        .iter()
        .filter(|d| {
            if d.is_blocked {
                return false;
            }
            let rt = get_dept_room_type(d);
            if rt == "general" {
                d.is_public
            } else if rt == "department" {
                d.is_approved && d.is_public
            } else {
                false
            }
        })
        .collect();

    let public_rooms: Vec<&_> = all_active_rows
        .iter()
        .filter(|d| {
            if d.is_blocked {
                return false;
            }
            let rt = get_dept_room_type(d);
            (rt == "general" || rt == "custom") && d.is_public
        })
        .collect();

    let public_room_ids: Vec<i64> = public_rooms.iter().map(|r| r.id).collect();
    let mut public_msg_map: HashMap<i64, i64> = HashMap::new();
    let mut public_member_map: HashMap<i64, i64> = HashMap::new();

    if !public_room_ids.is_empty() {
        let (ph, vals) = build_in_clause_i64(&public_room_ids, 1);
        let msg_sql = format!(
            "SELECT channel_id, count(*) AS cnt FROM messages WHERE channel_id IN ({}) GROUP BY channel_id",
            ph
        );
        let mem_sql = format!(
            "SELECT channel_id, count(*) AS cnt FROM room_members WHERE channel_id IN ({}) GROUP BY channel_id",
            ph
        );
        let (msg_res, mem_res) = tokio::join!(
            state.db.query(&msg_sql, &vals),
            state.db.query(&mem_sql, &vals),
        );
        if let Ok(rows) = msg_res {
            for r in rows {
                public_msg_map.insert(r.get_i64("channel_id"), r.get_i64("cnt"));
            }
        }
        if let Ok(rows) = mem_res {
            for r in rows {
                public_member_map.insert(r.get_i64("channel_id"), r.get_i64("cnt"));
            }
        }
    }

    let public_chatrooms: Vec<Value> = public_rooms
        .iter()
        .map(|room| {
            let mut obj = serialize_channel(room);
            obj["roomType"] = json!(get_dept_room_type(room));
            obj["isPublic"] = json!(true);
            obj["messageCount"] = json!(public_msg_map.get(&room.id).copied().unwrap_or(0));
            obj["openInquiries"] = json!(0);
            obj["memberCount"] = json!(public_member_map.get(&room.id).copied().unwrap_or(0));
            obj
        })
        .collect();

    let citizen_params = [DbVal::Bool(false)];
    let (
        citizen_row_res,
        message_row_res,
        branding,
        theme,
        dept_policy,
        face_mode,
        face_auth,
        max_media_mb,
        email_supported,
        webpush_supported,
        cached_updates,
    ) = tokio::join!(
        state.db.query_one_opt(
            "SELECT count(*) AS cnt FROM users WHERE role = 'citizen' AND is_blocked = $1",
            &citizen_params
        ),
        state.db.query_one_opt("SELECT count(*) AS cnt FROM messages", &[]),
        get_branding_payload(&state.db),
        get_theme_payload(&state.db),
        get_department_signup_policy(&state.db),
        get_face_verification_mode(&state.db),
        get_face_auth_enabled(&state.db),
        get_message_media_limit_mb(&state.db, &state.config),
        is_email_configured(&state.db),
        is_web_push_configured(&state.db),
        state.updater.get_public_payload(&state.db, false),
    );

    let citizen_count = citizen_row_res
        .ok()
        .flatten()
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);
    let message_count = message_row_res
        .ok()
        .flatten()
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);
    let admin_passcode_required = !std::env::var("ADMIN_PASSCODE")
        .unwrap_or_default()
        .trim()
        .is_empty();
    let department_count = dept_rows.iter().filter(|d| !d.is_general).count();
    let public_chatroom_count = public_chatrooms.len();
    let serialized_departments: Vec<Value> =
        dept_rows.into_iter().map(serialize_channel).collect();

    Ok(Json(json!({
        "appVersion": cached_updates.current_version,
        "hasAdmin": has_admin,
        "adminPasscodeRequired": admin_passcode_required,
        "departmentSignupMode": dept_policy.mode,
        "departmentSignupRestricted": dept_policy.mode == "restricted",
        "branding": branding,
        "departments": serialized_departments,
        "publicChatrooms": public_chatrooms,
        "capabilities": {
            "emailSupported": email_supported,
            "webpushSupported": webpush_supported,
            "maxMessageMediaMb": max_media_mb,
            "faceVerificationMode": face_mode,
            "faceVerificationAutoSupported": true,
            "faceAuthEnabled": face_auth,
        },
        "updates": {
            "currentVersion": cached_updates.current_version,
            "currentTag": cached_updates.current_tag,
            "repository": cached_updates.repository,
            "updatesPaused": cached_updates.updates_paused,
            "hasUpdateAvailable": cached_updates.latest_release.is_some(),
            "latestAvailableVersion": cached_updates.latest_release.as_ref().map(|r| r.version.as_str()),
            "latestUpdateKind": cached_updates.latest_release.as_ref().map(|r| r.update_kind.as_str()),
        },
        "theme": theme,
        "stats": {
            "departmentCount": department_count,
            "publicChatroomCount": public_chatroom_count,
            "citizenCount": citizen_count,
            "messageCount": message_count,
        },
    })))
}

pub async fn claim_admin(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    multipart: Multipart,
) -> AppResult<Response> {
    let existing_admin = state
        .db
        .query_one_opt("SELECT count(*) AS cnt FROM users WHERE role = 'admin'", &[])
        .await?;
    if existing_admin.map(|r| r.get_i64("cnt") > 0).unwrap_or(false) {
        return Err(AppError::conflict(
            "Primary administrator is already claimed. Sign in as administrator.",
        ));
    }

    let mp = parse_multipart(multipart, 10 * 1024 * 1024, 2).await?;
    let cleanup_logo = |logo_url: Option<String>| {
        let storage = state.storage.clone();
        async move {
            delete_old_logo_file(&storage, logo_url.as_deref()).await;
        }
    };

    let accepted_terms = mp
        .field("acceptedTerms")
        .map(|s| is_accepted_terms(&json!(s)))
        .unwrap_or(false);
    if !accepted_terms {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions to set up the centre.",
        ));
    }

    let name = mp.field_trimmed("name");
    let email = mp.field_trimmed("email").to_lowercase();
    let recovery_email = {
        let rec = mp.field_trimmed("recoveryEmail").to_lowercase();
        if rec.is_empty() { email.clone() } else { rec }
    };
    let raw_phone = mp.field_trimmed("phone");
    let national_id = mp.field_trimmed("nationalId");
    let password = mp.field("password").unwrap_or("");
    let passcode = mp.field_trimmed("passcode");
    let location = mp.field_trimmed("location");

    let app_name = {
        let s = mp.field_trimmed("appName");
        if s.is_empty() { "Huduma Hub".into() } else { s }
    };
    let center_name = mp.field_trimmed("centerName");
    let center_location = {
        let s = mp.field_trimmed("centerLocation");
        if s.is_empty() { location.clone() } else { s }
    };
    let center_motto = mp.field_trimmed("centerMotto");
    let center_description = mp.field_trimmed("centerDescription");
    let hero_subtitle = mp.field_trimmed("heroSubtitle");
    let service_hours = mp.field_trimmed("serviceHours");
    let support_email = mp.field_trimmed("supportEmail").to_lowercase();
    let raw_support_phone = mp.field_trimmed("supportPhone");

    if name.is_empty()
        || !email.contains('@')
        || !recovery_email.contains('@')
        || raw_phone.is_empty()
        || national_id.is_empty()
        || password.is_empty()
        || center_name.is_empty()
        || center_location.is_empty()
    {
        return Err(AppError::bad_request(
            "All required centre and administrator fields must be provided.",
        ));
    }

    let phone_check = validate_kenyan_phone(&raw_phone)
        .map_err(AppError::bad_request)?;
    let id_check = validate_kenyan_national_id(&national_id)
        .map_err(AppError::bad_request)?;
    if let Err(err) = evaluate_password_strength(password) {
        return Err(AppError::bad_request(err));
    }
    if !passcode.is_empty() && (passcode.len() < 4 || passcode.len() > 12) {
        return Err(AppError::bad_request(
            "Quick-login passcode must be between 4 and 12 characters or digits.",
        ));
    }
    let support_phone = if !raw_support_phone.is_empty() {
        validate_kenyan_support_phone(&raw_support_phone).map_err(AppError::bad_request)?
    } else {
        phone_check.clone()
    };

    if let Some(dup) = find_duplicate_user(&state.db, &email, &phone_check, &id_check.normalized, None).await {
        return Err(AppError::conflict(format!(
            "An account with this {} already exists.",
            dup
        )));
    }

    let mut logo_url: Option<String> = None;
    if let Some(file) = mp.first_file(&["logo"]) {
        logo_url = Some(
            validate_and_store_image(
                &state.storage,
                StorageCategory::Logos,
                "/api/logos",
                file,
                10 * 1024 * 1024,
            )
            .await?,
        );
    }

    let password_hash = hash_password(password).map_err(|e| AppError::internal(e.to_string()))?;
    let passcode_hash = if !passcode.is_empty() {
        Some(hash_password(&passcode).map_err(|e| AppError::internal(e.to_string()))?)
    } else {
        None
    };

    let now = now_iso();
    let res = state.db.query_one_opt(
        "INSERT INTO users (
            name, email, phone, national_id, national_id_kind, location, recovery_email,
            password_hash, passcode_hash, role, department_id, avatar_color,
            email_notifications, push_notifications, is_blocked,
            terms_accepted_at, privacy_accepted_at, consent_version, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'admin',NULL,'#DC2626',$10,$11,$12,$13,$14,$15,$16)
         RETURNING *",
        &[
            DbVal::Text(name),
            DbVal::Text(email.clone()),
            DbVal::Text(phone_check),
            DbVal::Text(id_check.normalized),
            DbVal::Text(id_check.kind.into()),
            DbVal::Text(encrypt_text(&if location.is_empty() { center_location.clone() } else { location })),
            DbVal::Text(recovery_email),
            DbVal::Text(password_hash),
            DbVal::OptText(passcode_hash),
            DbVal::Bool(true),
            DbVal::Bool(true),
            DbVal::Bool(false),
            DbVal::OptText(Some(now.clone())),
            DbVal::OptText(Some(now.clone())),
            DbVal::Text(CONSENT_POLICY_VERSION.into()),
            DbVal::Text(now.clone()),
        ],
    ).await;

    let admin_row = match res {
        Ok(Some(r)) => row_to_user(&r),
        Ok(None) => {
            cleanup_logo(logo_url).await;
            return Err(AppError::internal("Failed to create administrator account."));
        }
        Err(err) => {
            cleanup_logo(logo_url).await;
            return Err(AppError::internal(err.to_string()));
        }
    };

    let pairs = [
        ("app_name", app_name.as_str()),
        ("center_name", center_name.as_str()),
        ("center_location", center_location.as_str()),
        ("center_motto", center_motto.as_str()),
        ("center_description", center_description.as_str()),
        ("hero_subtitle", hero_subtitle.as_str()),
        ("service_hours", service_hours.as_str()),
        ("support_email", if support_email.is_empty() { email.as_str() } else { support_email.as_str() }),
        ("support_phone", support_phone.as_str()),
    ];
    for (k, v) in pairs {
        let _ = state.db.set_app_config_value(k, v).await;
    }
    if let Some(ref l) = logo_url {
        let _ = state.db.set_app_config_value("logo_url", l).await;
    }

    // Only sync existing #general room if one exists (never force-seed #general on fresh setup)
    if let Ok(Some(gen_dept)) = state.db.get_department_by_slug("general").await {
        let eff_email = if support_email.is_empty() { &email } else { &support_email };
        let _ = state
            .db
            .execute(
                "UPDATE departments SET company_email = $1, company_phone = $2, office_location = $3, logo_url = COALESCE($4, logo_url) WHERE id = $5",
                &[
                    DbVal::OptText(Some(encrypt_text(eff_email))),
                    DbVal::OptText(Some(encrypt_text(&support_phone))),
                    DbVal::OptText(Some(encrypt_text(&center_location))),
                    DbVal::OptText(logo_url.clone()),
                    DbVal::Int(gen_dept.id),
                ],
            )
            .await;
    }

    state.auth.invalidate_primary_admin_cache();
    let _ = state.db.set_app_config_value("primary_admin_id", &admin_row.id.to_string()).await;

    let recovery_codes = state.auth.generate_recovery_codes(&state.db, admin_row.id, 6).await.unwrap_or_default();
    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), mp.field("deviceId"));
    let (token, _, _) = state
        .auth
        .issue_single_device_session(&state.db, admin_row.id, &device, "initial_login")
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(admin_row.id),
        Some(admin_row.id),
        "consent",
        "admin_bootstrap_claimed",
        &format!(
            "Primary administrator claimed centre {} with policy {}.",
            center_name, CONSENT_POLICY_VERSION
        ),
        &ip,
    )
    .await;

    let auth_u = user_row_to_auth_user(&admin_row, Some(admin_row.id));
    let body = json!({
        "token": token,
        "user": serialize_user(&auth_u),
        "branding": get_branding_payload(&state.db).await,
        "recoveryCodes": recovery_codes,
    });
    Ok(json_created_with_session_cookie(&headers, &token, body))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterBody {
    pub name: Option<String>,
    pub email: Option<String>,
    pub recovery_email: Option<String>,
    pub phone: Option<String>,
    pub national_id: Option<String>,
    pub location: Option<String>,
    pub password: Option<String>,
    pub passcode: Option<String>,
    pub face_capture_data_url: Option<String>,
    pub source: Option<String>,
    pub accepted_terms: Option<Value>,
    pub device_id: Option<String>,
}

pub async fn register_citizen(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<RegisterBody>,
) -> AppResult<Response> {
    if !body.accepted_terms.as_ref().is_some_and(is_accepted_terms) {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions and Privacy Policy to register.",
        ));
    }

    let name = body.name.as_deref().unwrap_or("").trim().chars().take(80).collect::<String>();
    let email = body.email.as_deref().unwrap_or("").trim().to_lowercase();
    let recovery_email = body
        .recovery_email
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| email.clone());
    let raw_phone = body.phone.as_deref().unwrap_or("").trim().to_string();
    let raw_nid = body.national_id.as_deref().unwrap_or("").trim().to_string();
    let location = body.location.as_deref().unwrap_or("").trim().chars().take(80).collect::<String>();
    let password = body.password.as_deref().unwrap_or("");
    let passcode = body.passcode.as_deref().unwrap_or("").trim().to_string();

    if name.is_empty()
        || !email.contains('@')
        || !recovery_email.contains('@')
        || raw_phone.is_empty()
        || raw_nid.is_empty()
        || password.is_empty()
    {
        return Err(AppError::bad_request(
            "Full name, email, valid recovery email, phone, National ID, and strong password are required.",
        ));
    }

    let phone = validate_kenyan_phone(&raw_phone).map_err(AppError::bad_request)?;
    let id_check = validate_kenyan_national_id(&raw_nid).map_err(AppError::bad_request)?;
    if let Err(err) = evaluate_password_strength(password) {
        return Err(AppError::bad_request(err));
    }
    if !passcode.is_empty() && (passcode.len() < 4 || passcode.len() > 12) {
        return Err(AppError::bad_request(
            "Quick-login passcode must be between 4 and 12 characters or digits.",
        ));
    }

    if let Some(dup) = find_duplicate_user(&state.db, &email, &phone, &id_check.normalized, None).await {
        return Err(AppError::conflict(format!(
            "An account with this {} already exists.",
            dup
        )));
    }

    let mut face_ref_url: Option<String> = None;
    if let Some(raw_face) = body.face_capture_data_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if body.source.as_deref() == Some("upload") {
            return Err(AppError::bad_request(
                "Live camera capture is required. Uploaded portrait photos are not accepted.",
            ));
        }
        let saved = store_face_snapshot_data_url(&state.storage, raw_face, "camera").await?;
        face_ref_url = Some(saved.1);
    }

    let password_hash = hash_password(password).map_err(|e| AppError::internal(e.to_string()))?;
    let passcode_hash = if !passcode.is_empty() {
        Some(hash_password(&passcode).map_err(|e| AppError::internal(e.to_string()))?)
    } else {
        None
    };

    let now = now_iso();
    let row_res = state.db.query_one_opt(
        "INSERT INTO users (
            name, email, phone, national_id, national_id_kind, location, recovery_email,
            password_hash, passcode_hash, role, department_id, avatar_color,
            face_reference_url, face_captured_at, email_notifications, push_notifications, is_blocked,
            terms_accepted_at, privacy_accepted_at, biometric_consent_at, consent_version, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'citizen',NULL,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         RETURNING *",
        &[
            DbVal::Text(name.clone()),
            DbVal::Text(email.clone()),
            DbVal::Text(phone),
            DbVal::Text(id_check.normalized),
            DbVal::Text(id_check.kind.into()),
            DbVal::Text(encrypt_text(&location)),
            DbVal::Text(recovery_email),
            DbVal::Text(password_hash),
            DbVal::OptText(passcode_hash),
            DbVal::Text(pick_avatar_color(&email).into()),
            DbVal::OptText(face_ref_url.clone()),
            DbVal::OptText(face_ref_url.as_ref().map(|_| now.clone())),
            DbVal::Bool(true),
            DbVal::Bool(true),
            DbVal::Bool(false),
            DbVal::OptText(Some(now.clone())),
            DbVal::OptText(Some(now.clone())),
            DbVal::OptText(face_ref_url.as_ref().map(|_| now.clone())),
            DbVal::Text(CONSENT_POLICY_VERSION.into()),
            DbVal::Text(now.clone()),
        ],
    ).await;

    let created = match row_res {
        Ok(Some(r)) => row_to_user(&r),
        Ok(None) => {
            delete_face_file(&state.storage, face_ref_url.as_deref()).await;
            return Err(AppError::internal("Failed to create citizen account."));
        }
        Err(e) => {
            delete_face_file(&state.storage, face_ref_url.as_deref()).await;
            let msg = e.to_string();
            if msg.contains("UNIQUE") || msg.contains("duplicate key") {
                return Err(AppError::conflict(
                    "An account with this email, phone, or National ID already exists.",
                ));
            }
            return Err(AppError::internal(msg));
        }
    };

    let recovery_codes = state
        .auth
        .generate_recovery_codes(&state.db, created.id, 6)
        .await
        .unwrap_or_default();

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), body.device_id.as_deref());
    let verified_via = if face_ref_url.is_some() { "face_verification" } else { "initial_login" };
    let (token, _, _) = state
        .auth
        .issue_single_device_session(&state.db, created.id, &device, verified_via)
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(created.id),
        Some(created.id),
        "consent",
        "citizen_registered",
        &format!(
            "Citizen registered account with Terms & Privacy consent ({}{}).",
            CONSENT_POLICY_VERSION,
            if face_ref_url.is_some() { ", plus biometric Face ID consent" } else { "" }
        ),
        &ip,
    )
    .await;

    let db_clone = state.db.clone();
    let email_to = created.email.clone();
    let email_name = created.name.clone();
    tokio::spawn(async move {
        let branding = get_branding_payload(&db_clone).await;
        send_email_notification(
            &db_clone,
            &email_to,
            &format!("Welcome to {}", branding.app_name),
            &format!(
                "Hello {}, your citizen account on {} ({}) is active.",
                email_name, branding.app_name, branding.center_name
            ),
            &format!(
                "<p>Hello <strong>{}</strong>,</p><p>Your citizen account on <strong>{}</strong> ({}) is now active.</p>",
                escape_html(&email_name),
                escape_html(&branding.app_name),
                escape_html(&branding.center_name)
            ),
        )
        .await;
    });

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&created, primary_admin_id);
    let resp_body = json!({
        "token": token,
        "user": serialize_user(&auth_u),
        "recoveryCodes": recovery_codes,
        "currentDeviceId": device.device_id,
    });
    Ok(json_created_with_session_cookie(&headers, &token, resp_body))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyDeptAccountBody {
    pub identifier: Option<String>,
    pub password: Option<String>,
    pub passcode: Option<String>,
}

pub async fn verify_department_account(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<VerifyDeptAccountBody>,
) -> AppResult<Json<Value>> {
    let policy = get_department_signup_policy(&state.db).await;
    if policy.mode == "disabled" {
        return Err(AppError::forbidden(
            "Department self-registration is currently disabled by the centre administrator.",
        ));
    }

    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    let pass = body.password.as_deref().unwrap_or("");
    let raw_passcode = body.passcode.as_deref().unwrap_or("").trim().to_string();
    if ident.is_empty() || (pass.is_empty() && raw_passcode.is_empty()) {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID and password or passcode.",
        ));
    }

    let ip = client_ip_from(&headers, remote);
    let throttle_ident = format!("dept-verify:{}", ident.to_lowercase());
    if !raw_passcode.is_empty() {
        if let Some(wait_secs) = state.auth.check_passcode_throttle(&throttle_ident, &ip) {
            let mins = ((wait_secs + 59) / 60).max(1);
            return Err(AppError::TooManyRequests(format!(
                "Too many failed passcode attempts. Try again in {} minute{} or use your password.",
                mins,
                if mins == 1 { "" } else { "s" }
            )));
        }
    }

    let matched = find_user_by_identifier(&state.db, &ident).await;
    let hash_target = if !raw_passcode.is_empty() {
        matched
            .as_ref()
            .and_then(|u| u.passcode_hash.as_deref())
            .unwrap_or_else(|| get_dummy_hash())
    } else {
        matched
            .as_ref()
            .map(|u| u.password_hash.as_str())
            .unwrap_or_else(|| get_dummy_hash())
    };
    let secret_in = if !raw_passcode.is_empty() {
        raw_passcode.as_str()
    } else {
        pass
    };
    let hash_ok = verify_password(secret_in, hash_target);
    let valid = matched.is_some()
        && (raw_passcode.is_empty() || matched.as_ref().is_some_and(|u| u.passcode_hash.is_some()))
        && hash_ok;

    if !valid {
        if !raw_passcode.is_empty() {
            state.auth.record_passcode_failure(&throttle_ident, &ip);
        }
        if let Some(ref u) = matched {
            if !u.is_blocked {
                let _ = record_failed_login_attempt(&state.db, u).await;
            }
        }
        return Err(AppError::unauthorized("Invalid account credentials."));
    }

    let u = matched.unwrap();
    if u.is_blocked {
        return Err(AppError::forbidden(
            "Your account has been blocked by the centre administrator.",
        ));
    }
    if is_user_account_locked(u.locked_until.as_deref()) {
        return Err(build_account_locked_error(&u));
    }
    if u.role == "admin" {
        return Err(AppError::forbidden(
            "Primary administrator accounts cannot be converted to a department desk account.",
        ));
    }
    if u.role == "department" && u.department_id.is_some() {
        return Err(AppError::conflict(
            "This user account already manages an existing department desk.",
        ));
    }

    if !raw_passcode.is_empty() {
        state.auth.clear_passcode_failures(&throttle_ident, &ip);
    }

    let link_token = state.auth.create_department_link_token(u.id, 1800);
    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&u, primary_admin_id);
    Ok(Json(json!({
        "linkToken": link_token,
        "user": {
            "id": auth_u.id,
            "name": auth_u.name,
            "email": auth_u.email,
            "role": auth_u.role,
            "avatarColor": auth_u.avatar_color,
            "avatarUrl": auth_u.avatar_url,
            "nationalId": mask_pii_value(&auth_u.national_id, 2),
        }
    })))
}

pub async fn register_department(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    multipart: Multipart,
) -> AppResult<(StatusCode, Json<Value>)> {
    let policy = get_department_signup_policy(&state.db).await;
    if policy.mode == "disabled" {
        return Err(AppError::forbidden(
            "Department self-registration is currently disabled by the centre administrator.",
        ));
    }

    let mp = parse_multipart(multipart, 10 * 1024 * 1024, 2).await?;

    if policy.mode == "restricted" {
        let code = mp.field_trimmed("signupCode");
        if policy.code.is_empty() || code != policy.code {
            return Err(AppError::forbidden(
                "Department desk sign-up is restricted. Enter a valid department authorization code.",
            ));
        }
    }

    if !mp.field("acceptedTerms").map(|s| is_accepted_terms(&json!(s))).unwrap_or(false) {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions to sign up.",
        ));
    }

    let branding = get_branding_payload(&state.db).await;
    let dept_name = mp.field_trimmed("departmentName");
    let raw_code = mp
        .field_trimmed("shortCode")
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(6)
        .collect::<String>();
    let short_code = if raw_code.is_empty() {
        derive_department_short_code(&dept_name)
    } else {
        raw_code
    };
    let description = mp.field_trimmed("description");
    let company_email = mp.field_trimmed("companyEmail").to_lowercase();
    let raw_company_phone = mp.field_trimmed("companyPhone");
    let office_location = if !branding.center_location.trim().is_empty() {
        branding.center_location.trim().to_string()
    } else if !branding.center_name.trim().is_empty() {
        branding.center_name.trim().to_string()
    } else {
        mp.field_trimmed("officeLocation")
    };
    let counter_number = mp.field_trimmed("counterNumber");
    let floor_wing = mp.field_trimmed("floorWing");
    let service_hours = mp.field_trimmed("serviceHours");
    let services_offered = mp.field_trimmed("servicesOffered");
    let accent_color = mp
        .field("accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or("#059669")
        .to_string();
    let requires_face = matches!(
        mp.field("requiresFaceVerification"),
        Some("true") | Some("1")
    );
    let user_mode = if mp.field("userMode") == Some("existing") {
        "existing"
    } else {
        "new"
    };

    let Some(logo_file) = mp.first_file(&["logo"]) else {
        return Err(AppError::bad_request("Department / company logo image is required."));
    };

    if dept_name.is_empty()
        || short_code.is_empty()
        || description.is_empty()
        || !company_email.contains('@')
        || raw_company_phone.is_empty()
        || office_location.is_empty()
    {
        return Err(AppError::bad_request(
            "All department details (name, short code, description, official email, phone, and office location) are required.",
        ));
    }

    if short_code == "GEN" {
        return Err(AppError::bad_request(
            "Short code GEN is reserved for the #general lobby.",
        ));
    }

    let company_phone = validate_kenyan_support_phone(&raw_company_phone)
        .map_err(|e| AppError::bad_request(format!("Department phone: {}", e)))?;

    let base_slug: String = dept_name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");

    if base_slug.is_empty() || base_slug == "general" {
        return Err(AppError::bad_request("Choose a valid, unique department name."));
    }

    if state.db.get_department_by_slug(&base_slug).await?.is_some() {
        return Err(AppError::conflict(
            "A department with this name already exists. Contact an administrator.",
        ));
    }

    let uploaded_logo_url = validate_and_store_image(
        &state.storage,
        StorageCategory::Logos,
        "/api/logos",
        logo_file,
        10 * 1024 * 1024,
    )
    .await?;

    let cleanup_uploaded_logo = || {
        let storage = state.storage.clone();
        let u = uploaded_logo_url.clone();
        async move {
            delete_old_logo_file(&storage, Some(&u)).await;
        }
    };

    let current_req_token = extract_request_token(&headers).map(|(t, _)| t);
    let current_session_uid = match current_req_token.as_deref() {
        Some(t) => state.auth.verify_access_token(&state.db, t).await.map(|(uid, _)| uid),
        None => None,
    };

    let mut existing_user = None;
    let mut used_current_session = false;

    if user_mode == "existing" {
        let link_token = mp.field_trimmed("existingLinkToken");
        let explicit_current = matches!(mp.field("useCurrentSession"), Some("true") | Some("1"));
        let wants_current = explicit_current
            || (link_token.is_empty()
                && mp.field("existingIdentifier").unwrap_or("").is_empty()
                && mp.field("existingPassword").unwrap_or("").is_empty()
                && mp.field("existingPasscode").unwrap_or("").is_empty());

        if !link_token.is_empty() {
            let Some(linked_uid) = state.auth.verify_department_link_token(&link_token) else {
                cleanup_uploaded_logo().await;
                return Err(AppError::unauthorized(
                    "Your account verification expired. Re-verify your account to continue.",
                ));
            };
            let matched = state
                .db
                .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(linked_uid)])
                .await?
                .map(|r| row_to_user(&r));
            let Some(u) = matched else {
                cleanup_uploaded_logo().await;
                return Err(AppError::unauthorized("No active user account matches that verification."));
            };
            if u.is_blocked {
                cleanup_uploaded_logo().await;
                return Err(AppError::unauthorized("No active user account matches that verification."));
            }
            if u.role == "admin" {
                cleanup_uploaded_logo().await;
                return Err(AppError::forbidden(
                    "Primary administrator accounts cannot be converted to a department desk account.",
                ));
            }
            if u.role == "department" && u.department_id.is_some() {
                cleanup_uploaded_logo().await;
                return Err(AppError::conflict(
                    "This user account already manages an existing department desk.",
                ));
            }
            if current_session_uid == Some(u.id) {
                used_current_session = true;
            }
            existing_user = Some(u);
        } else if explicit_current && current_session_uid.is_none() {
            cleanup_uploaded_logo().await;
            return Err(AppError::unauthorized(
                "Your signed-in session expired. Sign in again or verify your credentials below.",
            ));
        } else if wants_current {
            if let Some(uid) = current_session_uid {
                let matched = state
                    .db
                    .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(uid)])
                    .await?
                    .map(|r| row_to_user(&r));
                let Some(u) = matched else {
                    cleanup_uploaded_logo().await;
                    return Err(AppError::unauthorized("Your signed-in session is no longer active."));
                };
                if u.is_blocked {
                    cleanup_uploaded_logo().await;
                    return Err(AppError::unauthorized("Your signed-in session is no longer active."));
                }
                if u.role == "admin" {
                    cleanup_uploaded_logo().await;
                    return Err(AppError::forbidden(
                        "Primary administrator accounts cannot be converted to a department desk account.",
                    ));
                }
                if u.role == "department" && u.department_id.is_some() {
                    cleanup_uploaded_logo().await;
                    return Err(AppError::conflict(
                        "Your account already manages an existing department desk.",
                    ));
                }
                used_current_session = true;
                existing_user = Some(u);
            }
        }

        if existing_user.is_none() {
            let ident = mp.field_trimmed("existingIdentifier");
            let pass = mp.field("existingPassword").unwrap_or("");
            let raw_pc = mp.field_trimmed("existingPasscode");
            if ident.is_empty() || (pass.is_empty() && raw_pc.is_empty()) {
                cleanup_uploaded_logo().await;
                return Err(AppError::bad_request(
                    "Sign in or enter your existing email, phone, or National ID and password or passcode.",
                ));
            }
            let ip = client_ip_from(&headers, remote.clone());
            let tk = format!("dept-verify:{}", ident.to_lowercase());
            if !raw_pc.is_empty() {
                if let Some(wait_s) = state.auth.check_passcode_throttle(&tk, &ip) {
                    cleanup_uploaded_logo().await;
                    let mins = ((wait_s + 59) / 60).max(1);
                    return Err(AppError::TooManyRequests(format!(
                        "Too many failed passcode attempts. Try again in {} minute{}.",
                        mins,
                        if mins == 1 { "" } else { "s" }
                    )));
                }
            }
            let matched = find_user_by_identifier(&state.db, &ident).await;
            let hash_target = if !raw_pc.is_empty() {
                matched
                    .as_ref()
                    .and_then(|u| u.passcode_hash.as_deref())
                    .unwrap_or_else(|| get_dummy_hash())
            } else {
                matched
                    .as_ref()
                    .map(|u| u.password_hash.as_str())
                    .unwrap_or_else(|| get_dummy_hash())
            };
            let ok = verify_password(if raw_pc.is_empty() { pass } else { &raw_pc }, hash_target)
                && matched.is_some()
                && (raw_pc.is_empty() || matched.as_ref().is_some_and(|u| u.passcode_hash.is_some()));
            if !ok {
                if !raw_pc.is_empty() {
                    state.auth.record_passcode_failure(&tk, &ip);
                }
                if let Some(ref u) = matched {
                    if !u.is_blocked {
                        let _ = record_failed_login_attempt(&state.db, u).await;
                    }
                }
                cleanup_uploaded_logo().await;
                return Err(AppError::unauthorized("Invalid account credentials."));
            }
            let u = matched.unwrap();
            if u.is_blocked {
                cleanup_uploaded_logo().await;
                return Err(AppError::forbidden(
                    "Your account has been blocked by the centre administrator.",
                ));
            }
            if is_user_account_locked(u.locked_until.as_deref()) {
                cleanup_uploaded_logo().await;
                return Err(build_account_locked_error(&u));
            }
            if u.role == "admin" {
                cleanup_uploaded_logo().await;
                return Err(AppError::forbidden(
                    "Primary administrator accounts cannot be converted to a department desk account.",
                ));
            }
            if u.role == "department" && u.department_id.is_some() {
                cleanup_uploaded_logo().await;
                return Err(AppError::conflict(
                    "This user account already manages an existing department desk.",
                ));
            }
            if !raw_pc.is_empty() {
                state.auth.clear_passcode_failures(&tk, &ip);
            }
            if current_session_uid == Some(u.id) {
                used_current_session = true;
            }
            existing_user = Some(u);
        }
    }

    struct NewOfficer {
        name: String,
        email: String,
        recovery_email: String,
        phone: String,
        national_id: String,
        national_id_kind: String,
        password_hash: String,
        passcode_hash: Option<String>,
        face_ref_url: Option<String>,
    }
    let mut new_officer: Option<NewOfficer> = None;

    if existing_user.is_none() {
        let oname = mp.field_trimmed("name");
        let oemail = mp.field_trimmed("email").to_lowercase();
        let orec = {
            let s = mp.field_trimmed("recoveryEmail").to_lowercase();
            if s.is_empty() { oemail.clone() } else { s }
        };
        let raw_ophone = mp.field_trimmed("phone");
        let onid = mp.field_trimmed("nationalId");
        let opass = mp.field("password").unwrap_or("");
        let opasscode = mp.field_trimmed("passcode");

        if oname.is_empty()
            || !oemail.contains('@')
            || !orec.contains('@')
            || raw_ophone.is_empty()
            || onid.is_empty()
            || opass.is_empty()
        {
            cleanup_uploaded_logo().await;
            return Err(AppError::bad_request(
                "Officer full name, login email, valid recovery email, phone, National ID, and password are required.",
            ));
        }

        let ophone = match validate_kenyan_phone(&raw_ophone) {
            Ok(p) => p,
            Err(e) => {
                cleanup_uploaded_logo().await;
                return Err(AppError::bad_request(format!("Officer phone: {}", e)));
            }
        };
        let oid = match validate_kenyan_national_id(&onid) {
            Ok(i) => i,
            Err(e) => {
                cleanup_uploaded_logo().await;
                return Err(AppError::bad_request(format!("Officer National ID: {}", e)));
            }
        };
        if let Err(err) = evaluate_password_strength(opass) {
            cleanup_uploaded_logo().await;
            return Err(AppError::bad_request(err));
        }
        if !opasscode.is_empty() && (opasscode.len() < 4 || opasscode.len() > 12) {
            cleanup_uploaded_logo().await;
            return Err(AppError::bad_request(
                "Quick-login passcode must be between 4 and 12 characters or digits.",
            ));
        }
        if let Some(dup) = find_duplicate_user(&state.db, &oemail, &ophone, &oid.normalized, None).await {
            cleanup_uploaded_logo().await;
            return Err(AppError::conflict(format!(
                "An account with this {} already exists.",
                dup
            )));
        }

        let mut officer_face: Option<String> = None;
        if let Some(raw_face) = mp.field("faceCaptureDataUrl").map(str::trim).filter(|s| !s.is_empty()) {
            if mp.field("source") == Some("upload") {
                cleanup_uploaded_logo().await;
                return Err(AppError::bad_request(
                    "Live camera capture is required. Uploaded portrait photos are not accepted.",
                ));
            }
            match store_face_snapshot_data_url(&state.storage, raw_face, "camera").await {
                Ok((_, url, _, _, _)) => officer_face = Some(url),
                Err(e) => {
                    cleanup_uploaded_logo().await;
                    return Err(e);
                }
            }
        }

        let password_hash = hash_password(opass).map_err(|e| AppError::internal(e.to_string()))?;
        let passcode_hash = if !opasscode.is_empty() {
            Some(hash_password(&opasscode).map_err(|e| AppError::internal(e.to_string()))?)
        } else {
            None
        };
        new_officer = Some(NewOfficer {
            name: oname,
            email: oemail,
            recovery_email: orec,
            phone: ophone,
            national_id: oid.normalized,
            national_id_kind: oid.kind.into(),
            password_hash,
            passcode_hash,
            face_ref_url: officer_face,
        });
    }

    let now = now_iso();
    let dept_insert = state.db.query_one_opt(
        "INSERT INTO departments (
            slug, name, short_code, description, rules, company_email, company_phone,
            registration_number, office_location, counter_number, floor_wing, service_hours,
            services_offered, logo_url, icon_name, accent_color, room_type,
            is_general, is_public, is_approved, is_blocked, requires_face_verification, created_at
         ) VALUES ($1,$2,$3,$4,'',$5,$6,NULL,$7,$8,$9,$10,$11,$12,'building',$13,'department',$14,$15,$16,$17,$18,$19)
         RETURNING *",
        &[
            DbVal::Text(base_slug),
            DbVal::Text(dept_name),
            DbVal::Text(short_code),
            DbVal::Text(encrypt_text(&description)),
            DbVal::OptText(Some(encrypt_text(&company_email))),
            DbVal::OptText(Some(encrypt_text(&company_phone))),
            DbVal::OptText(Some(encrypt_text(&office_location))),
            DbVal::Text(counter_number),
            DbVal::Text(floor_wing),
            DbVal::Text(service_hours),
            DbVal::Text(encrypt_text(&services_offered)),
            DbVal::OptText(Some(uploaded_logo_url.clone())),
            DbVal::Text(accent_color.clone()),
            DbVal::Bool(false),
            DbVal::Bool(true),
            DbVal::Bool(false),
            DbVal::Bool(false),
            DbVal::Bool(requires_face),
            DbVal::Text(now.clone()),
        ],
    ).await;

    let created_dept = match dept_insert {
        Ok(Some(r)) => row_to_department(&r),
        Ok(None) | Err(_) => {
            cleanup_uploaded_logo().await;
            if let Some(ref no) = new_officer {
                delete_face_file(&state.storage, no.face_ref_url.as_deref()).await;
            }
            return Err(AppError::internal("Failed to create department registration."));
        }
    };

    let attached_officer = if let Some(ref ex) = existing_user {
        let updated = state.db.query_one_opt(
            "UPDATE users SET
                role = 'department',
                department_id = $1,
                pending_restore_role = $2,
                avatar_color = $3,
                terms_accepted_at = COALESCE(terms_accepted_at, $4),
                privacy_accepted_at = COALESCE(privacy_accepted_at, $5),
                consent_version = $6,
                biometric_consent_at = CASE WHEN face_reference_url IS NOT NULL AND biometric_consent_at IS NULL THEN $7 ELSE biometric_consent_at END
             WHERE id = $8 RETURNING *",
            &[
                DbVal::Int(created_dept.id),
                DbVal::OptText(Some(ex.role.clone())),
                DbVal::Text(accent_color.clone()),
                DbVal::Text(now.clone()),
                DbVal::Text(now.clone()),
                DbVal::Text(CONSENT_POLICY_VERSION.into()),
                DbVal::Text(now.clone()),
                DbVal::Int(ex.id),
            ],
        ).await?;
        match updated {
            Some(r) => row_to_user(&r),
            None => {
                let _ = state.db.execute("DELETE FROM departments WHERE id = $1", &[DbVal::Int(created_dept.id)]).await;
                cleanup_uploaded_logo().await;
                return Err(AppError::internal("Failed to link officer account."));
            }
        }
    } else {
        let no = new_officer.unwrap();
        let inserted = state.db.query_one_opt(
            "INSERT INTO users (
                name, email, phone, national_id, national_id_kind, location, recovery_email,
                password_hash, passcode_hash, face_reference_url, face_captured_at,
                role, department_id, avatar_color, email_notifications, push_notifications, is_blocked,
                terms_accepted_at, privacy_accepted_at, biometric_consent_at, consent_version, created_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'department',$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
             RETURNING *",
            &[
                DbVal::Text(no.name),
                DbVal::Text(no.email),
                DbVal::Text(no.phone),
                DbVal::Text(no.national_id),
                DbVal::Text(no.national_id_kind),
                DbVal::Text(encrypt_text(&office_location)),
                DbVal::Text(no.recovery_email),
                DbVal::Text(no.password_hash),
                DbVal::OptText(no.passcode_hash),
                DbVal::OptText(no.face_ref_url.clone()),
                DbVal::OptText(no.face_ref_url.as_ref().map(|_| now.clone())),
                DbVal::Int(created_dept.id),
                DbVal::Text(accent_color.clone()),
                DbVal::Bool(true),
                DbVal::Bool(true),
                DbVal::Bool(false),
                DbVal::OptText(Some(now.clone())),
                DbVal::OptText(Some(now.clone())),
                DbVal::OptText(no.face_ref_url.as_ref().map(|_| now.clone())),
                DbVal::Text(CONSENT_POLICY_VERSION.into()),
                DbVal::Text(now.clone()),
            ],
        ).await;
        match inserted {
            Ok(Some(r)) => row_to_user(&r),
            _ => {
                let _ = state.db.execute("DELETE FROM departments WHERE id = $1", &[DbVal::Int(created_dept.id)]).await;
                cleanup_uploaded_logo().await;
                delete_face_file(&state.storage, no.face_ref_url.as_deref()).await;
                return Err(AppError::internal("Failed to create officer account."));
            }
        }
    };

    let recovery_codes = if existing_user.is_none() {
        Some(
            state
                .auth
                .generate_recovery_codes(&state.db, attached_officer.id, 6)
                .await
                .unwrap_or_default(),
        )
    } else {
        None
    };

    state.ws.broadcast_department_updated(created_dept.id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(attached_officer.id),
        Some(attached_officer.id),
        "consent",
        "department_registered",
        &format!(
            "Department desk \"{}\" registered with Terms & Privacy consent ({}).",
            created_dept.name, CONSENT_POLICY_VERSION
        ),
        &ip,
    )
    .await;

    if used_current_session {
        if let Some(tok) = current_req_token {
            state.auth.revoke_access_token(&state.db, &tok, "dept_pending_approval").await;
        }
    }

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&attached_officer, primary_admin_id);
    let mut payload = json!({
        "pendingApproval": true,
        "message": format!("{} registration submitted. It will go live once approved by the centre Administrator or Manager.", created_dept.name),
        "user": serialize_user(&auth_u),
        "department": serialize_channel(&created_dept),
    });
    if let Some(codes) = recovery_codes {
        payload["recoveryCodes"] = json!(codes);
    }
    Ok((StatusCode::CREATED, Json(payload)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginBody {
    pub email: Option<String>,
    pub password: Option<String>,
    pub accepted_terms: Option<Value>,
    pub device_id: Option<String>,
}

pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<LoginBody>,
) -> AppResult<Response> {
    if !body.accepted_terms.as_ref().is_some_and(is_accepted_terms) {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions to sign in.",
        ));
    }
    let clean_email = body.email.as_deref().unwrap_or("").trim().to_lowercase();
    let password = body.password.as_deref().unwrap_or("");
    if clean_email.is_empty() || password.is_empty() {
        return Err(AppError::bad_request("Email and password are required."));
    }

    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE email = $1 LIMIT 1", &[DbVal::Text(clean_email)])
        .await?
        .map(|r| row_to_user(&r));

    let hash_target = user_row
        .as_ref()
        .map(|u| u.password_hash.as_str())
        .unwrap_or_else(|| get_dummy_hash());
    let valid = verify_password(password, hash_target);

    let u = if valid {
        user_row.unwrap()
    } else {
        if let Some(ref existing) = user_row {
            if !existing.is_blocked {
                let _ = record_failed_login_attempt(&state.db, existing).await;
            }
        }
        return Err(AppError::unauthorized("Invalid email or password."));
    };

    if u.is_blocked {
        return Err(AppError::forbidden(
            "Your account has been blocked by the centre administrator.",
        ));
    }
    if is_user_account_locked(u.locked_until.as_deref()) {
        return Err(build_account_locked_error(&u));
    }

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&u, primary_admin_id);
    if !state.auth.is_department_approved_for_user(&state.db, &auth_u).await {
        return Err(AppError::forbidden(
            "Your department desk registration is pending approval by the centre administrator or manager.",
        ));
    }

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), body.device_id.as_deref());
    let (token, user_json, current_device_id) = complete_login_with_single_device_check(
        &state.db,
        &state.auth,
        &state.ws,
        &u,
        device,
        "password",
        false,
    )
    .await?;

    Ok(json_with_session_cookie(
        &headers,
        &token,
        json!({
            "token": token,
            "user": user_json,
            "currentDeviceId": current_device_id,
        }),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginPasscodeBody {
    pub identifier: Option<String>,
    pub passcode: Option<String>,
    pub accepted_terms: Option<Value>,
    pub device_id: Option<String>,
}

pub async fn login_passcode(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<LoginPasscodeBody>,
) -> AppResult<Response> {
    if !body.accepted_terms.as_ref().is_some_and(is_accepted_terms) {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions to sign in.",
        ));
    }
    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    let raw_pc = body.passcode.as_deref().unwrap_or("").trim().to_string();
    if ident.is_empty() || raw_pc.is_empty() {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID along with your passcode.",
        ));
    }

    let ip = client_ip_from(&headers, remote.clone());
    if let Some(wait_s) = state.auth.check_passcode_throttle(&ident.to_lowercase(), &ip) {
        let mins = ((wait_s + 59) / 60).max(1);
        return Err(AppError::TooManyRequests(format!(
            "Too many failed passcode attempts. Try again in {} minute{} or sign in with your password.",
            mins,
            if mins == 1 { "" } else { "s" }
        )));
    }

    let user_row = find_user_by_identifier(&state.db, &ident).await;
    let hash_target = user_row
        .as_ref()
        .and_then(|u| u.passcode_hash.as_deref())
        .unwrap_or_else(|| get_dummy_hash());
    let matched = verify_password(&raw_pc, hash_target);
    let valid = user_row
        .as_ref()
        .is_some_and(|u| u.passcode_hash.is_some() && matched);

    let u = if valid {
        user_row.unwrap()
    } else {
        state.auth.record_passcode_failure(&ident.to_lowercase(), &ip);
        if let Some(ref existing) = user_row {
            if !existing.is_blocked {
                let _ = record_failed_login_attempt(&state.db, existing).await;
            }
        }
        return Err(AppError::unauthorized("Invalid account credentials."));
    };

    if u.is_blocked {
        return Err(AppError::forbidden(
            "Your account has been blocked by the centre administrator.",
        ));
    }
    if is_user_account_locked(u.locked_until.as_deref()) {
        return Err(build_account_locked_error(&u));
    }
    state.auth.clear_passcode_failures(&ident.to_lowercase(), &ip);

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&u, primary_admin_id);
    if !state.auth.is_department_approved_for_user(&state.db, &auth_u).await {
        return Err(AppError::forbidden(
            "Your department desk registration is pending approval by the centre administrator or manager.",
        ));
    }

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), body.device_id.as_deref());
    let (token, user_json, current_device_id) = complete_login_with_single_device_check(
        &state.db,
        &state.auth,
        &state.ws,
        &u,
        device,
        "passcode",
        false,
    )
    .await?;

    Ok(json_with_session_cookie(
        &headers,
        &token,
        json!({
            "token": token,
            "user": user_json,
            "currentDeviceId": current_device_id,
        }),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceCheckBody {
    pub identifier: Option<String>,
    pub purpose: Option<String>,
}

pub async fn face_check(
    State(state): State<AppState>,
    Json(body): Json<FaceCheckBody>,
) -> AppResult<Json<Value>> {
    let purpose = body.purpose.as_deref().unwrap_or("login");
    if !get_face_auth_enabled(&state.db).await {
        let msg = match purpose {
            "unlock" => "Face verification unlocking is currently disabled by the centre administrator.",
            "recovery" => "Face account recovery is currently disabled by the centre administrator.",
            _ => "Face verification login is currently disabled by the centre administrator.",
        };
        return Err(AppError::forbidden(msg));
    }
    if body.identifier.as_deref().unwrap_or("").trim().is_empty() {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID first.",
        ));
    }
    Ok(Json(json!({ "eligible": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginFaceBody {
    pub identifier: Option<String>,
    pub image_data_url: Option<String>,
    pub accepted_terms: Option<Value>,
    pub source: Option<String>,
    pub device_id: Option<String>,
}

pub async fn login_face(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<LoginFaceBody>,
) -> AppResult<Response> {
    if !get_face_auth_enabled(&state.db).await {
        return Err(AppError::forbidden(
            "Face verification login is currently disabled by the centre administrator.",
        ));
    }
    if !body.accepted_terms.as_ref().is_some_and(is_accepted_terms) {
        return Err(AppError::bad_request(
            "You must accept the Terms & Conditions to sign in.",
        ));
    }
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required. Uploaded portrait photos are not accepted.",
        ));
    }
    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    let img_url = body.image_data_url.as_deref().unwrap_or("");
    if ident.is_empty() || img_url.is_empty() {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID and capture your face.",
        ));
    }

    let (_fname, saved_url, saved_buf, _mime, analyzed) =
        store_face_snapshot_data_url(&state.storage, img_url, "camera").await?;

    let Some(user_row) = find_user_by_identifier(&state.db, &ident).await.filter(|u| u.face_reference_url.is_some()) else {
        delete_face_file(&state.storage, Some(&saved_url)).await;
        return Err(AppError::unauthorized(
            "Face verification could not be matched to an active enrolled account.",
        ));
    };

    let assessment = match verify_live_face_against_reference(
        &state.storage,
        user_row.face_reference_url.as_deref(),
        &saved_buf,
        "auto",
        Some(analyzed),
    )
    .await
    {
        Ok(a) => a,
        Err(e) => {
            delete_face_file(&state.storage, Some(&saved_url)).await;
            return Err(e);
        }
    };

    let now = now_iso();
    let rev_at = if assessment.status == "verified" { Some(now.clone()) } else { None };
    let rev_note = if assessment.status == "verified" {
        "Verified for face sign-in"
    } else {
        "Denied on face sign-in"
    };
    let _ = state.db.execute(
        "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
         VALUES ($1,'face_login',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        &[
            DbVal::Int(user_row.id),
            DbVal::OptText(Some(saved_url)),
            DbVal::Text(assessment.status.clone()),
            DbVal::OptInt(assessment.confidence),
            DbVal::Text(assessment.method),
            DbVal::Text(encrypt_text(&assessment.summary)),
            DbVal::OptText(rev_at),
            DbVal::Text(encrypt_text(rev_note)),
            DbVal::OptText(Some(now.clone())),
            DbVal::Text(now),
        ],
    ).await;

    if assessment.status != "verified" {
        if !user_row.is_blocked {
            let _ = record_failed_login_attempt(&state.db, &user_row).await;
        }
        let cleaned = strip_biometric_percentage_text(&assessment.summary);
        return Err(AppError::unauthorized(if cleaned.is_empty() {
            "Face verification did not match your enrolled reference.".into()
        } else {
            cleaned
        }));
    }

    if user_row.is_blocked {
        return Err(AppError::forbidden(
            "Your account has been blocked by the centre administrator.",
        ));
    }
    if is_user_account_locked(user_row.locked_until.as_deref()) {
        return Err(build_account_locked_error(&user_row));
    }
    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&user_row, primary_admin_id);
    if !state.auth.is_department_approved_for_user(&state.db, &auth_u).await {
        return Err(AppError::forbidden(
            "Your department desk registration is pending approval by the centre administrator or manager.",
        ));
    }

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), body.device_id.as_deref());
    let (token, user_json, current_device_id) = complete_login_with_single_device_check(
        &state.db,
        &state.auth,
        &state.ws,
        &user_row,
        device,
        "face",
        true,
    )
    .await?;

    Ok(json_with_session_cookie(
        &headers,
        &token,
        json!({
            "token": token,
            "user": user_json,
            "currentDeviceId": current_device_id,
        }),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceEmailCodeBody {
    pub challenge_token: Option<String>,
}

pub async fn verify_device_email_code(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<DeviceEmailCodeBody>,
) -> AppResult<Json<Value>> {
    let challenge = state
        .auth
        .verify_device_challenge_token(body.challenge_token.as_deref().unwrap_or(""))
        .ok_or_else(|| {
            AppError::unauthorized("Device verification challenge expired. Please sign in again.")
        })?;

    if !is_email_configured(&state.db).await {
        return Err(AppError::CustomJson(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({ "error": "Email delivery is not configured on this server." }),
        ));
    }

    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(challenge.uid)])
        .await?
        .map(|r| row_to_user(&r))
        .filter(|u| !u.is_blocked && !is_user_account_locked(u.locked_until.as_deref()))
        .ok_or_else(|| AppError::forbidden("Account cannot verify a new device right now."))?;

    let now = now_iso();
    let expires_at = future_iso_millis(10 * 60 * 1000);
    let verify_code = random_six_digit_code();
    let digest = sha256_hex(format!("dvc:{}:{}", challenge.device_id, verify_code).as_bytes());
    state.db.execute(
        "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at) VALUES ($1,$2,$3,NULL,$4)",
        &[
            DbVal::Int(user_row.id),
            DbVal::Text(digest),
            DbVal::Text(expires_at),
            DbVal::Text(now),
        ],
    ).await?;

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), Some(&challenge.device_id));
    let db_c = state.db.clone();
    let target_to = if user_row.recovery_email.is_empty() {
        user_row.email.clone()
    } else {
        user_row.recovery_email.clone()
    };
    let u_name = user_row.name.clone();
    let dev_name = device.device_name.clone();
    tokio::spawn(async move {
        let branding = get_branding_payload(&db_c).await;
        send_email_notification(
            &db_c,
            &target_to,
            &format!("{}: Verify New Device Sign-In", branding.app_name),
            &format!(
                "Hello {}, your 6-digit device verification code for {} is {}. It expires in 10 minutes.",
                u_name, dev_name, verify_code
            ),
            &format!(
                "<p>Hello <strong>{}</strong>,</p><p>Use this 6-digit code to verify signing in on <strong>{}</strong>:</p><p style=\"font-size:22px;font-weight:bold;letter-spacing:4px;\">{}</p><p>Expires in 10 minutes.</p>",
                escape_html(&u_name),
                escape_html(&dev_name),
                verify_code
            ),
        )
        .await;
    });

    Ok(Json(json!({
        "ok": true,
        "message": "A 6-digit device verification code has been sent to your recovery email."
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyDeviceBody {
    pub challenge_token: Option<String>,
    pub method: Option<String>,
    pub image_data_url: Option<String>,
    pub source: Option<String>,
    pub password: Option<String>,
    pub passcode: Option<String>,
    pub recovery_code: Option<String>,
    pub email_code: Option<String>,
    pub device_id: Option<String>,
}

pub async fn verify_device(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<VerifyDeviceBody>,
) -> AppResult<Response> {
    let raw_challenge = body.challenge_token.as_deref().unwrap_or("");
    let challenge = state
        .auth
        .verify_device_challenge_token(raw_challenge)
        .ok_or_else(|| AppError::unauthorized("Device verification challenge expired. Sign in again."))?;

    if state.auth.is_device_challenge_blocked(raw_challenge) {
        return Err(AppError::TooManyRequests(
            "Too many failed device verification attempts. Start a fresh sign-in to try again."
                .into(),
        ));
    }

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(
        &headers,
        remote_ip.as_deref(),
        Some(body.device_id.as_deref().unwrap_or(&challenge.device_id)),
    );
    if device.device_id != challenge.device_id {
        return Err(AppError::forbidden(
            "Device verification must be completed on the same browser where sign-in started.",
        ));
    }

    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(challenge.uid)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::forbidden("Account unavailable or blocked."))?;

    if user_row.is_blocked {
        return Err(AppError::forbidden("Account unavailable or blocked."));
    }
    if is_user_account_locked(user_row.locked_until.as_deref()) {
        return Err(build_account_locked_error(&user_row));
    }
    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&user_row, primary_admin_id);
    if !state.auth.is_department_approved_for_user(&state.db, &auth_u).await {
        return Err(AppError::forbidden(
            "Your department desk registration is pending approval by the administrator.",
        ));
    }

    let method = body.method.as_deref().unwrap_or("");
    let verified_via: &str;

    match method {
        "face_confirm" => {
            if !challenge.face_verified || challenge.auth_method != "face" {
                return Err(AppError::bad_request(
                    "Choose a live verification factor for this device.",
                ));
            }
            if !get_face_auth_enabled(&state.db).await || user_row.face_reference_url.is_none() {
                return Err(AppError::forbidden(
                    "Face verification is disabled or not enrolled.",
                ));
            }
            verified_via = "face_verification";
        }
        "face" => {
            if body.source.as_deref() == Some("upload") {
                return Err(AppError::bad_request(
                    "Live camera capture is required. Uploaded portrait photos are not accepted.",
                ));
            }
            if !get_face_auth_enabled(&state.db).await {
                return Err(AppError::forbidden(
                    "Face verification is disabled by the administrator.",
                ));
            }
            if user_row.face_reference_url.is_none() {
                return Err(AppError::bad_request(
                    "No face reference is enrolled on this account.",
                ));
            }
            let img = body.image_data_url.as_deref().unwrap_or("");
            let (_, saved_url, saved_buf, _, analyzed) =
                store_face_snapshot_data_url(&state.storage, img, "camera").await?;
            let assessment = match verify_live_face_against_reference(
                &state.storage,
                user_row.face_reference_url.as_deref(),
                &saved_buf,
                "auto",
                Some(analyzed),
            )
            .await
            {
                Ok(a) => a,
                Err(e) => {
                    delete_face_file(&state.storage, Some(&saved_url)).await;
                    return Err(e);
                }
            };
            let now = now_iso();
            let rev_at = if assessment.status == "verified" { Some(now.clone()) } else { None };
            let rev_note = if assessment.status == "verified" {
                "Verified for device linking"
            } else {
                "Rejected for device linking"
            };
            let _ = state.db.execute(
                "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
                 VALUES ($1,'device_link',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
                &[
                    DbVal::Int(user_row.id),
                    DbVal::OptText(Some(saved_url)),
                    DbVal::Text(assessment.status.clone()),
                    DbVal::OptInt(assessment.confidence),
                    DbVal::Text(assessment.method),
                    DbVal::Text(encrypt_text(&assessment.summary)),
                    DbVal::OptText(rev_at),
                    DbVal::Text(encrypt_text(rev_note)),
                    DbVal::OptText(Some(now.clone())),
                    DbVal::Text(now),
                ],
            ).await;
            if assessment.status != "verified" {
                state.auth.record_device_challenge_failure(raw_challenge);
                let cleaned = strip_biometric_percentage_text(&assessment.summary);
                return Err(AppError::unauthorized(if cleaned.is_empty() {
                    "Face verification failed. Retake a clear live portrait.".into()
                } else {
                    cleaned
                }));
            }
            verified_via = "face_verification";
        }
        "password" => {
            if challenge.auth_method == "password" {
                return Err(AppError::bad_request(
                    "Verify with Face Verification, Passcode, Email Code, or a Recovery Code.",
                ));
            }
            let pw = body.password.as_deref().unwrap_or("");
            if pw.is_empty() || !verify_password(pw, &user_row.password_hash) {
                state.auth.record_device_challenge_failure(raw_challenge);
                return Err(AppError::unauthorized("Account password verification failed."));
            }
            verified_via = "credential_confirm";
        }
        "passcode" => {
            if challenge.auth_method == "passcode" {
                return Err(AppError::bad_request(
                    "Verify with Face Verification, Password, Email Code, or a Recovery Code.",
                ));
            }
            let pc = body.passcode.as_deref().unwrap_or("").trim();
            let ok = user_row
                .passcode_hash
                .as_deref()
                .is_some_and(|h| !pc.is_empty() && verify_password(pc, h));
            if !ok {
                state.auth.record_device_challenge_failure(raw_challenge);
                return Err(AppError::unauthorized("Invalid quick-login passcode."));
            }
            verified_via = "credential_confirm";
        }
        "recovery_code" => {
            let rc = body.recovery_code.as_deref().unwrap_or("").trim().to_uppercase();
            if rc.is_empty() || !state.auth.verify_and_consume_recovery_code(&state.db, user_row.id, &rc).await {
                state.auth.record_device_challenge_failure(raw_challenge);
                return Err(AppError::unauthorized("Invalid or already used recovery code."));
            }
            verified_via = "recovery_code";
        }
        "email_code" => {
            if !is_email_configured(&state.db).await {
                return Err(AppError::CustomJson(
                    StatusCode::SERVICE_UNAVAILABLE,
                    json!({ "error": "Email delivery is not configured." }),
                ));
            }
            let ec = body.email_code.as_deref().unwrap_or("").trim();
            if ec.is_empty() {
                return Err(AppError::bad_request(
                    "Enter the 6-digit verification code from your email.",
                ));
            }
            let digest = sha256_hex(format!("dvc:{}:{}", challenge.device_id, ec).as_bytes());
            let row = state.db.query_one_opt(
                "SELECT id, expires_at FROM password_reset_tokens WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL LIMIT 1",
                &[DbVal::Int(user_row.id), DbVal::Text(digest)],
            ).await?;
            let Some(tr) = row else {
                state.auth.record_device_challenge_failure(raw_challenge);
                return Err(AppError::unauthorized("Invalid or expired device verification code."));
            };
            let exp_ms = chrono::DateTime::parse_from_rfc3339(&tr.get_string("expires_at"))
                .map(|d| d.timestamp_millis())
                .unwrap_or(0);
            if exp_ms < Utc::now().timestamp_millis() {
                state.auth.record_device_challenge_failure(raw_challenge);
                return Err(AppError::unauthorized("Invalid or expired device verification code."));
            }
            let _ = state.db.execute(
                "UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2",
                &[DbVal::Text(now_iso()), DbVal::Int(tr.get_i64("id"))],
            ).await;
            verified_via = "email_code";
        }
        _ => {
            return Err(AppError::bad_request("Choose a supported verification method."));
        }
    }

    state.auth.clear_device_challenge_failures(raw_challenge);

    let (token, token_hash, revoked_other) = state
        .auth
        .issue_single_device_session(&state.db, user_row.id, &device, verified_via)
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;

    state.ws.disconnect_user_sockets(
        user_row.id,
        "Signed in on another verified device",
        Some(&token_hash),
        None,
    );

    let fresh_auth = state
        .auth
        .load_user_by_id(&state.db, user_row.id)
        .await
        .unwrap_or(auth_u);

    Ok(json_with_session_cookie(
        &headers,
        &token,
        json!({
            "token": token,
            "user": serialize_user(&fresh_auth),
            "revokedOtherDevice": revoked_other,
            "currentDeviceId": device.device_id,
        }),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlockBody {
    pub identifier: Option<String>,
    pub method: Option<String>,
    pub image_data_url: Option<String>,
    pub recovery_code: Option<String>,
    pub source: Option<String>,
}

pub async fn unlock_account(
    State(state): State<AppState>,
    Json(body): Json<UnlockBody>,
) -> AppResult<Json<Value>> {
    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    if ident.is_empty() {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID.",
        ));
    }
    let user_opt = find_user_by_identifier(&state.db, &ident).await;
    let method = body.method.as_deref().unwrap_or("");

    let user_row = match method {
        "face" => {
            if body.source.as_deref() == Some("upload") {
                return Err(AppError::bad_request(
                    "Live camera capture is required. Uploaded portrait photos are not accepted.",
                ));
            }
            if !get_face_auth_enabled(&state.db).await {
                return Err(AppError::forbidden(
                    "Face verification unlocking is disabled by the centre administrator.",
                ));
            }
            let img = body.image_data_url.as_deref().unwrap_or("");
            let (_, saved_url, saved_buf, _, analyzed) =
                store_face_snapshot_data_url(&state.storage, img, "camera").await?;
            let Some(u) = user_opt.filter(|u| u.face_reference_url.is_some()) else {
                delete_face_file(&state.storage, Some(&saved_url)).await;
                return Err(AppError::unauthorized(
                    "Verification did not match an active enrolled account.",
                ));
            };
            let assessment = match verify_live_face_against_reference(
                &state.storage,
                u.face_reference_url.as_deref(),
                &saved_buf,
                "auto",
                Some(analyzed),
            )
            .await
            {
                Ok(a) => a,
                Err(e) => {
                    delete_face_file(&state.storage, Some(&saved_url)).await;
                    return Err(e);
                }
            };
            let now = now_iso();
            let rev_at = if assessment.status == "verified" { Some(now.clone()) } else { None };
            let rev_note = if assessment.status == "verified" {
                "Account unlocked via face verification"
            } else {
                "Unlock rejected"
            };
            let _ = state.db.execute(
                "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
                 VALUES ($1,'account_unlock',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
                &[
                    DbVal::Int(u.id),
                    DbVal::OptText(Some(saved_url)),
                    DbVal::Text(assessment.status.clone()),
                    DbVal::OptInt(assessment.confidence),
                    DbVal::Text(assessment.method),
                    DbVal::Text(encrypt_text(&assessment.summary)),
                    DbVal::OptText(rev_at),
                    DbVal::Text(encrypt_text(rev_note)),
                    DbVal::OptText(Some(now.clone())),
                    DbVal::Text(now),
                ],
            ).await;
            if assessment.status != "verified" {
                let cleaned = strip_biometric_percentage_text(&assessment.summary);
                return Err(AppError::unauthorized(if cleaned.is_empty() {
                    "Face verification did not match. Account remains locked.".into()
                } else {
                    cleaned
                }));
            }
            if u.is_blocked {
                return Err(AppError::forbidden(
                    "Your account is blocked by the centre administrator and cannot self-unlock.",
                ));
            }
            u
        }
        "recovery_code" => {
            let rc = body.recovery_code.as_deref().unwrap_or("").trim().to_uppercase();
            let Some(u) = user_opt.filter(|u| !u.is_blocked) else {
                return Err(AppError::unauthorized("Invalid identifier or recovery code."));
            };
            if rc.is_empty() || !state.auth.verify_and_consume_recovery_code(&state.db, u.id, &rc).await {
                return Err(AppError::unauthorized("Invalid identifier or recovery code."));
            }
            u
        }
        _ => {
            return Err(AppError::bad_request(
                "Select Face Verification or Recovery Code to unlock.",
            ));
        }
    };

    if !is_user_account_locked(user_row.locked_until.as_deref()) {
        return Ok(Json(json!({
            "ok": true,
            "message": "This account is already unlocked. You can sign in normally."
        })));
    }
    let _ = clear_login_failures_and_locks(&state.db, user_row.id).await;
    state.auth.invalidate_auth_user_cache(Some(user_row.id));

    Ok(Json(json!({
        "ok": true,
        "message": "Account unlocked. You can now sign in."
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForgotPasswordFaceBody {
    pub identifier: Option<String>,
    pub image_data_url: Option<String>,
    pub source: Option<String>,
}

pub async fn forgot_password_face(
    State(state): State<AppState>,
    Json(body): Json<ForgotPasswordFaceBody>,
) -> AppResult<Json<Value>> {
    if !get_face_auth_enabled(&state.db).await {
        return Err(AppError::forbidden(
            "Face account recovery is currently disabled by the centre administrator.",
        ));
    }
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required. Uploaded portrait photos are not accepted.",
        ));
    }
    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    let img = body.image_data_url.as_deref().unwrap_or("");
    if ident.is_empty() || img.is_empty() {
        return Err(AppError::bad_request(
            "Enter your email, phone number, or National ID and capture your face.",
        ));
    }

    let (_, saved_url, saved_buf, _, analyzed) =
        store_face_snapshot_data_url(&state.storage, img, "camera").await?;

    let Some(user_row) = find_user_by_identifier(&state.db, &ident)
        .await
        .filter(|u| !u.is_blocked && u.face_reference_url.is_some())
    else {
        delete_face_file(&state.storage, Some(&saved_url)).await;
        return Err(AppError::unauthorized(
            "Face verification could not be matched to an active enrolled account.",
        ));
    };

    let assessment = match verify_live_face_against_reference(
        &state.storage,
        user_row.face_reference_url.as_deref(),
        &saved_buf,
        "auto",
        Some(analyzed),
    )
    .await
    {
        Ok(a) => a,
        Err(e) => {
            delete_face_file(&state.storage, Some(&saved_url)).await;
            return Err(e);
        }
    };

    let now = now_iso();
    let rev_at = if assessment.status == "verified" { Some(now.clone()) } else { None };
    let rev_note = if assessment.status == "verified" {
        "Verified for face account recovery"
    } else {
        "Denied on face account recovery"
    };
    let _ = state.db.execute(
        "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
         VALUES ($1,'account_recovery',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        &[
            DbVal::Int(user_row.id),
            DbVal::OptText(Some(saved_url)),
            DbVal::Text(assessment.status.clone()),
            DbVal::OptInt(assessment.confidence),
            DbVal::Text(assessment.method),
            DbVal::Text(encrypt_text(&assessment.summary)),
            DbVal::OptText(rev_at),
            DbVal::Text(encrypt_text(rev_note)),
            DbVal::OptText(Some(now.clone())),
            DbVal::Text(now.clone()),
        ],
    ).await;

    if assessment.status != "verified" {
        let cleaned = strip_biometric_percentage_text(&assessment.summary);
        return Err(AppError::unauthorized(if cleaned.is_empty() {
            "Face verification did not match your enrolled reference.".into()
        } else {
            cleaned
        }));
    }

    let reset_token = format!("frec_{}", random_b64url(24));
    let digest = sha256_hex(reset_token.as_bytes());
    state.db.execute(
        "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at) VALUES ($1,$2,$3,NULL,$4)",
        &[
            DbVal::Int(user_row.id),
            DbVal::Text(digest),
            DbVal::Text(future_iso_millis(15 * 60 * 1000)),
            DbVal::Text(now),
        ],
    ).await?;

    Ok(Json(json!({
        "ok": true,
        "resetToken": reset_token,
        "email": user_row.email,
        "message": "Identity verified via face match. Set your new password below."
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetPasswordFaceBody {
    pub identifier: Option<String>,
    pub reset_token: Option<String>,
    pub new_password: Option<String>,
}

pub async fn reset_password_face(
    State(state): State<AppState>,
    Json(body): Json<ResetPasswordFaceBody>,
) -> AppResult<Json<Value>> {
    if !get_face_auth_enabled(&state.db).await {
        return Err(AppError::forbidden(
            "Face account recovery is currently disabled by the centre administrator.",
        ));
    }
    let ident = body.identifier.as_deref().unwrap_or("").trim().to_string();
    let raw_token = body.reset_token.as_deref().unwrap_or("").trim().to_string();
    let new_pw = body.new_password.as_deref().unwrap_or("");
    if ident.is_empty() || !raw_token.starts_with("frec_") || new_pw.is_empty() {
        return Err(AppError::bad_request(
            "Account identifier, verified face recovery token, and a new password are required.",
        ));
    }
    if let Err(err) = evaluate_password_strength(new_pw) {
        return Err(AppError::bad_request(err));
    }

    let Some(user_row) = find_user_by_identifier(&state.db, &ident).await.filter(|u| !u.is_blocked) else {
        return Err(AppError::bad_request("Invalid or expired face recovery session."));
    };

    let digest = sha256_hex(raw_token.as_bytes());
    let Some(tr) = state.db.query_one_opt(
        "SELECT id, expires_at FROM password_reset_tokens WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL LIMIT 1",
        &[DbVal::Int(user_row.id), DbVal::Text(digest)],
    ).await? else {
        return Err(AppError::bad_request("Face recovery verification expired. Verify your face again."));
    };

    let exp_ms = chrono::DateTime::parse_from_rfc3339(&tr.get_string("expires_at"))
        .map(|d| d.timestamp_millis())
        .unwrap_or(0);
    if exp_ms < Utc::now().timestamp_millis() {
        return Err(AppError::bad_request("Face recovery verification expired. Verify your face again."));
    }

    let next_hash = hash_password(new_pw).map_err(|e| AppError::internal(e.to_string()))?;
    let now = now_iso();
    state.db.execute(
        "UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, lock_reason = '' WHERE id = $2",
        &[DbVal::Text(next_hash), DbVal::Int(user_row.id)],
    ).await?;
    state.db.execute(
        "UPDATE password_reset_tokens SET used_at = $1 WHERE user_id = $2 AND used_at IS NULL",
        &[DbVal::Text(now), DbVal::Int(user_row.id)],
    ).await?;

    state.auth.revoke_all_user_sessions(&state.db, user_row.id, "password_reset").await;
    state.ws.disconnect_user_sockets(user_row.id, "Password reset via face verification", None, None);

    Ok(Json(json!({
        "ok": true,
        "message": "Password updated and any account locks cleared. You can now sign in."
    })))
}

#[derive(Deserialize)]
pub struct ForgotEmailBody {
    pub email: Option<String>,
}

pub async fn forgot_password_email(
    State(state): State<AppState>,
    Json(body): Json<ForgotEmailBody>,
) -> AppResult<Json<Value>> {
    if !is_email_configured(&state.db).await {
        return Err(AppError::CustomJson(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({ "error": "Email delivery is not configured on this server. Use a recovery code instead." }),
        ));
    }
    let clean_email = body.email.as_deref().unwrap_or("").trim().to_lowercase();
    if clean_email.is_empty() || !clean_email.contains('@') {
        return Err(AppError::bad_request(
            "Enter a valid account or recovery email address.",
        ));
    }

    if let Some(r) = state.db.query_one_opt(
        "SELECT * FROM users WHERE email = $1 OR recovery_email = $2 LIMIT 1",
        &[DbVal::Text(clean_email.clone()), DbVal::Text(clean_email)],
    ).await? {
        let u = row_to_user(&r);
        if !u.is_blocked {
            let now = now_iso();
            let code = random_six_digit_code();
            let _ = state.db.execute(
                "UPDATE password_reset_tokens SET used_at = $1 WHERE user_id = $2 AND used_at IS NULL",
                &[DbVal::Text(now.clone()), DbVal::Int(u.id)],
            ).await;
            let _ = state.db.execute(
                "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at) VALUES ($1,$2,$3,NULL,$4)",
                &[
                    DbVal::Int(u.id),
                    DbVal::Text(sha256_hex(code.as_bytes())),
                    DbVal::Text(future_iso_millis(15 * 60 * 1000)),
                    DbVal::Text(now),
                ],
            ).await;
            let db_c = state.db.clone();
            let to = if u.recovery_email.is_empty() { u.email.clone() } else { u.recovery_email.clone() };
            let name = u.name.clone();
            tokio::spawn(async move {
                let branding = get_branding_payload(&db_c).await;
                send_email_notification(
                    &db_c,
                    &to,
                    &format!("{}: Password Reset Code", branding.app_name),
                    &format!("Hello {}, your password reset code is {}. It expires in 15 minutes.", name, code),
                    &format!("<p>Hello <strong>{}</strong>,</p><p>Your 6-digit password reset code:</p><p style=\"font-size:22px;font-weight:bold;letter-spacing:4px;\">{}</p>", escape_html(&name), code),
                ).await;
            });
        }
    }

    Ok(Json(json!({
        "ok": true,
        "message": "If a matching account exists, a 6-digit reset code has been dispatched to its recovery email."
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetEmailBody {
    pub email: Option<String>,
    pub reset_code: Option<String>,
    pub new_password: Option<String>,
}

pub async fn reset_password_email(
    State(state): State<AppState>,
    Json(body): Json<ResetEmailBody>,
) -> AppResult<Json<Value>> {
    if !is_email_configured(&state.db).await {
        return Err(AppError::CustomJson(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({ "error": "Email delivery is not configured on this server. Use a recovery code instead." }),
        ));
    }
    let clean_email = body.email.as_deref().unwrap_or("").trim().to_lowercase();
    let clean_code = body.reset_code.as_deref().unwrap_or("").trim().to_string();
    let new_pw = body.new_password.as_deref().unwrap_or("");
    if clean_email.is_empty() || clean_code.is_empty() || new_pw.is_empty() {
        return Err(AppError::bad_request(
            "Account email, 6-digit reset code, and a new password are required.",
        ));
    }
    if let Err(err) = evaluate_password_strength(new_pw) {
        return Err(AppError::bad_request(err));
    }
    let Some(r) = state.db.query_one_opt(
        "SELECT * FROM users WHERE email = $1 OR recovery_email = $2 LIMIT 1",
        &[DbVal::Text(clean_email.clone()), DbVal::Text(clean_email)],
    ).await? else {
        return Err(AppError::bad_request("Invalid or expired password reset code."));
    };
    let u = row_to_user(&r);
    if u.is_blocked {
        return Err(AppError::bad_request("Invalid or expired password reset code."));
    }

    let Some(tr) = state.db.query_one_opt(
        "SELECT id, expires_at FROM password_reset_tokens WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL LIMIT 1",
        &[DbVal::Int(u.id), DbVal::Text(sha256_hex(clean_code.as_bytes()))],
    ).await? else {
        return Err(AppError::bad_request("Invalid or expired password reset code."));
    };

    let exp_ms = chrono::DateTime::parse_from_rfc3339(&tr.get_string("expires_at"))
        .map(|d| d.timestamp_millis())
        .unwrap_or(0);
    if exp_ms < Utc::now().timestamp_millis() {
        return Err(AppError::bad_request("Invalid or expired password reset code."));
    }

    let next_hash = hash_password(new_pw).map_err(|e| AppError::internal(e.to_string()))?;
    let now = now_iso();
    state.db.execute(
        "UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, lock_reason = '' WHERE id = $2",
        &[DbVal::Text(next_hash), DbVal::Int(u.id)],
    ).await?;
    state.db.execute(
        "UPDATE password_reset_tokens SET used_at = $1 WHERE user_id = $2 AND used_at IS NULL",
        &[DbVal::Text(now), DbVal::Int(u.id)],
    ).await?;
    state.auth.revoke_all_user_sessions(&state.db, u.id, "password_reset").await;
    state.ws.disconnect_user_sockets(u.id, "Password reset", None, None);

    Ok(Json(json!({
        "ok": true,
        "message": "Password updated. You can now sign in with your new password."
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResetRecoveryBody {
    pub email: Option<String>,
    pub recovery_code: Option<String>,
    pub new_password: Option<String>,
}

pub async fn reset_password_recovery_code(
    State(state): State<AppState>,
    Json(body): Json<ResetRecoveryBody>,
) -> AppResult<Json<Value>> {
    let clean_email = body.email.as_deref().unwrap_or("").trim().to_lowercase();
    let code = body.recovery_code.as_deref().unwrap_or("").trim().to_uppercase();
    let new_pw = body.new_password.as_deref().unwrap_or("");
    if clean_email.is_empty() || code.is_empty() || new_pw.is_empty() {
        return Err(AppError::bad_request(
            "Account email, recovery code, and a new password are required.",
        ));
    }
    if let Err(err) = evaluate_password_strength(new_pw) {
        return Err(AppError::bad_request(err));
    }
    let Some(r) = state.db.query_one_opt(
        "SELECT * FROM users WHERE email = $1 OR recovery_email = $2 LIMIT 1",
        &[DbVal::Text(clean_email.clone()), DbVal::Text(clean_email)],
    ).await? else {
        return Err(AppError::unauthorized("Invalid email or recovery code."));
    };
    let u = row_to_user(&r);
    if u.is_blocked || !state.auth.verify_and_consume_recovery_code(&state.db, u.id, &code).await {
        return Err(AppError::unauthorized("Invalid or already used recovery code."));
    }

    let next_hash = hash_password(new_pw).map_err(|e| AppError::internal(e.to_string()))?;
    let now = now_iso();
    state.db.execute(
        "UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, lock_reason = '' WHERE id = $2",
        &[DbVal::Text(next_hash), DbVal::Int(u.id)],
    ).await?;
    state.db.execute(
        "UPDATE password_reset_tokens SET used_at = $1 WHERE user_id = $2 AND used_at IS NULL",
        &[DbVal::Text(now), DbVal::Int(u.id)],
    ).await?;
    state.auth.revoke_all_user_sessions(&state.db, u.id, "password_reset").await;
    state.ws.disconnect_user_sockets(u.id, "Password reset via recovery code", None, None);

    Ok(Json(json!({
        "ok": true,
        "message": "Recovery code verified and password reset. You can now sign in."
    })))
}

pub async fn get_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
) -> Response {
    let Some((token, source)) = extract_request_token(&headers) else {
        return (StatusCode::OK, Json(json!({ "authenticated": false, "user": null }))).into_response();
    };
    let Some((uid, _exp)) = state.auth.verify_access_token(&state.db, &token).await else {
        let mut resp = (StatusCode::OK, Json(json!({ "authenticated": false, "user": null }))).into_response();
        if source == "cookie" {
            resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
        }
        return resp;
    };

    let row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(uid)])
        .await
        .ok()
        .flatten()
        .map(|r| row_to_user(&r));

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = row.as_ref().map(|u| user_row_to_auth_user(u, primary_admin_id));
    let locked = row
        .as_ref()
        .is_some_and(|u| is_user_account_locked(u.locked_until.as_deref()));

    let valid = match (&row, &auth_u) {
        (Some(u), Some(au)) if !u.is_blocked && !locked => {
            state.auth.is_department_approved_for_user(&state.db, au).await
        }
        _ => false,
    };

    if !valid {
        state.auth.revoke_access_token(&state.db, &token, "session_invalid").await;
        let mut resp = (
            StatusCode::OK,
            Json(json!({
                "authenticated": false,
                "user": null,
                "accountLocked": locked,
            })),
        )
            .into_response();
        if source == "cookie" {
            resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
        }
        return resp;
    }

    let au = auth_u.unwrap();
    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let dev = extract_device_metadata(&headers, remote_ip.as_deref(), None);
    (
        StatusCode::OK,
        Json(json!({
            "authenticated": true,
            "token": token,
            "user": serialize_user(&au),
            "currentDeviceId": dev.device_id,
        })),
    )
        .into_response()
}

pub async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some((token, source)) = extract_request_token(&headers) {
        if source == "cookie"
            && !is_same_origin_safe_for_cookie_mutation(&headers, &state.config.cors_origins)
        {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({ "error": "Cross-site request blocked." })),
            )
                .into_response();
        }
        state.auth.revoke_access_token(&state.db, &token, "user_logout").await;
    }
    let mut resp = (StatusCode::OK, Json(json!({ "ok": true }))).into_response();
    resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
    resp
}

pub async fn get_me(auth: AuthContext) -> Json<Value> {
    Json(json!({ "user": serialize_user(&auth.user) }))
}

#[derive(Deserialize)]
pub struct LinkPreviewQuery {
    pub url: Option<String>,
}

pub async fn link_preview(
    State(state): State<AppState>,
    _auth: AuthContext,
    headers: HeaderMap,
    Query(query): Query<LinkPreviewQuery>,
) -> AppResult<Json<Value>> {
    let raw_url = query.url.as_deref().unwrap_or("").trim();
    if raw_url.is_empty() {
        return Err(AppError::bad_request("Missing URL"));
    }

    let parsed = url::Url::parse(raw_url)
        .map_err(|_| AppError::bad_request("Invalid URL"))?;

    let req_host = headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    let fwd_host = headers
        .get("x-forwarded-host")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_lowercase())
        .unwrap_or_default();

    let target_host = match parsed.port() {
        Some(p) => format!("{}:{}", parsed.host_str().unwrap_or(""), p).to_lowercase(),
        None => parsed.host_str().unwrap_or("").to_lowercase(),
    };

    if !target_host.is_empty() && (target_host == req_host || target_host == fwd_host) {
        let branding = get_branding_payload(&state.db).await;
        let p = parsed.path();
        if let Some(slug_raw) = p
            .strip_prefix("/departments/")
            .or_else(|| p.strip_prefix("/channels/"))
            .map(|s| s.trim_end_matches('/'))
        {
            if !slug_raw.is_empty() && !slug_raw.contains('/') {
                if let Ok(Some(dept)) = state.db.get_department_by_slug(slug_raw).await {
                    let rt = get_dept_room_type(&dept);
                    let public_ok = !dept.is_blocked
                        && ((rt == "department" && dept.is_approved && dept.is_public)
                            || ((rt == "general" || rt == "custom") && dept.is_public));
                    if public_ok {
                        return Ok(Json(json!({
                            "preview": {
                                "url": parsed.as_str(),
                                "title": if dept.is_general {
                                    format!("#general — {}", branding.center_name)
                                } else {
                                    format!("{} ({})", dept.name, dept.short_code)
                                },
                                "description": if dept.description.is_empty() { branding.center_description } else { dept.description },
                                "siteName": branding.center_name,
                                "imageUrl": dept.logo_url.or(branding.logo_url),
                            }
                        })));
                    }
                }
            }
        }
        if p == "/" || p.starts_with("/centre") || p.starts_with("/info") {
            return Ok(Json(json!({
                "preview": {
                    "url": parsed.as_str(),
                    "title": branding.center_name,
                    "description": if branding.center_description.is_empty() { branding.center_location } else { branding.center_description },
                    "siteName": "Huduma Hub",
                    "imageUrl": branding.hero_image_url.or(branding.logo_url),
                }
            })));
        }
    }

    let preview = state.link_preview.fetch_preview(raw_url).await;
    Ok(Json(json!({ "preview": preview })))
}

pub async fn upload_avatar(
    State(state): State<AppState>,
    auth: AuthContext,
    multipart: Multipart,
) -> AppResult<Json<Value>> {
    let mp = parse_multipart(multipart, 5 * 1024 * 1024, 1).await?;
    let Some(file) = mp.first_file(&["avatar"]) else {
        return Err(AppError::bad_request(
            "Please select an image file (PNG, JPG, WEBP, GIF, or ICO).",
        ));
    };
    let existing = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;

    let next_url = validate_and_store_image(
        &state.storage,
        StorageCategory::Avatars,
        "/api/avatars",
        file,
        5 * 1024 * 1024,
    )
    .await?;

    state
        .db
        .execute(
            "UPDATE users SET avatar_url = $1 WHERE id = $2",
            &[DbVal::OptText(Some(next_url.clone())), DbVal::Int(auth.user.id)],
        )
        .await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    delete_old_avatar_file(&state.storage, existing.avatar_url.as_deref()).await;

    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({
        "user": serialize_user(&updated),
        "avatarUrl": next_url,
    })))
}

pub async fn delete_avatar(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let existing = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;

    delete_old_avatar_file(&state.storage, existing.avatar_url.as_deref()).await;
    state
        .db
        .execute(
            "UPDATE users SET avatar_url = NULL WHERE id = $1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));

    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FacePayloadBody {
    pub image_data_url: Option<String>,
    pub source: Option<String>,
    pub purpose: Option<String>,
}

pub async fn check_face_quality(Json(body): Json<FacePayloadBody>) -> AppResult<Json<Value>> {
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required. Uploaded portrait photos are not accepted.",
        ));
    }
    let parsed = parse_base64_image_data_url(body.image_data_url.as_deref().unwrap_or(""))?;
    let analyzed = validate_and_analyze_face_buffer(&parsed.buffer, "camera").await?;
    Ok(Json(json!({ "quality": analyzed.quality })))
}

pub async fn set_face_reference(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<FacePayloadBody>,
) -> AppResult<Json<Value>> {
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required. Uploaded portrait photos are not accepted.",
        ));
    }
    let (_, saved_url, _, _, _) = store_face_snapshot_data_url(
        &state.storage,
        body.image_data_url.as_deref().unwrap_or(""),
        "camera",
    )
    .await?;

    let existing = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r));
    let Some(ex) = existing else {
        delete_face_file(&state.storage, Some(&saved_url)).await;
        return Err(AppError::not_found("Account not found"));
    };

    let now = now_iso();
    let consent_ver = if ex.consent_version.is_empty() {
        CONSENT_POLICY_VERSION.to_string()
    } else {
        ex.consent_version.clone()
    };
    state.db.execute(
        "UPDATE users SET face_reference_url = $1, face_captured_at = $2, biometric_consent_at = $3, consent_version = $4 WHERE id = $5",
        &[
            DbVal::OptText(Some(saved_url.clone())),
            DbVal::OptText(Some(now.clone())),
            DbVal::OptText(Some(now)),
            DbVal::Text(consent_ver),
            DbVal::Int(auth.user.id),
        ],
    ).await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    if ex.face_reference_url.as_deref() != Some(saved_url.as_str()) {
        delete_face_file(&state.storage, ex.face_reference_url.as_deref()).await;
    }

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "consent",
        "biometric_face_enrolled",
        &format!(
            "{} encrypted Face ID photo with user consent.",
            if ex.face_reference_url.is_some() { "Updated" } else { "Saved" }
        ),
        &ip,
    )
    .await;

    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteFaceRefBody {
    pub current_password: Option<String>,
}

pub async fn delete_face_reference(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    body: Option<Json<DeleteFaceRefBody>>,
) -> AppResult<Json<Value>> {
    let pw = body
        .and_then(|b| b.0.current_password)
        .unwrap_or_default();
    if pw.is_empty() {
        return Err(AppError::bad_request(
            "Enter your current password to remove your enrolled face reference.",
        ));
    }
    let existing = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    if !verify_password(&pw, &existing.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }

    delete_face_file(&state.storage, existing.face_reference_url.as_deref()).await;
    state
        .db
        .execute(
            "UPDATE users SET face_reference_url = NULL, face_captured_at = NULL, biometric_consent_at = NULL WHERE id = $1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "erasure",
        "biometric_face_removed",
        "Account holder withdrew Face ID consent and deleted their saved photo.",
        &ip,
    )
    .await;

    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

pub async fn list_face_verifications(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let rows = state
        .db
        .query(
            "SELECT * FROM face_verifications WHERE user_id = $1 ORDER BY id DESC LIMIT 20",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    let mut verifs = Vec::with_capacity(rows.len());
    let mut user_ids = HashSet::new();
    for r in rows {
        let fv = row_to_face_verification(&r);
        if let Some(id) = fv.requested_by_id {
            user_ids.insert(id);
        }
        if let Some(id) = fv.reviewed_by_id {
            user_ids.insert(id);
        }
        verifs.push(fv);
    }

    let mut name_map = HashMap::new();
    if !user_ids.is_empty() {
        let uids: Vec<i64> = user_ids.into_iter().collect();
        let (ph, vals) = build_in_clause_i64(&uids, 1);
        let sql = format!("SELECT id, name FROM users WHERE id IN ({})", ph);
        if let Ok(urows) = state.db.query(&sql, &vals).await {
            for ur in urows {
                name_map.insert(ur.get_i64("id"), ur.get_string("name"));
            }
        }
    }

    let latest_self = verifs
        .iter()
        .find(|v| v.purpose == "self_check" && v.status == "verified");

    let mut has_matched_face_test = false;
    if auth.user.face_reference_url.is_some() {
        if let Some(latest) = latest_self {
            if let Some(ref cap_str) = auth.user.face_captured_at {
                let cap_ms = chrono::DateTime::parse_from_rfc3339(cap_str)
                    .map(|d| d.timestamp_millis())
                    .unwrap_or(0);
                let chk_str = latest.completed_at.as_deref().unwrap_or(&latest.created_at);
                let chk_ms = chrono::DateTime::parse_from_rfc3339(chk_str)
                    .map(|d| d.timestamp_millis())
                    .unwrap_or(0);
                has_matched_face_test = cap_ms == 0 || chk_ms == 0 || chk_ms >= cap_ms - 2000;
            } else {
                has_matched_face_test = true;
            }
        }
    }

    let redact = auth.user.role == "citizen";
    let serialized: Vec<Value> = verifs
        .iter()
        .map(|v| {
            serialize_face_verification(
                v,
                redact,
                v.requested_by_id.and_then(|id| name_map.get(&id).map(String::as_str)),
                v.reviewed_by_id.and_then(|id| name_map.get(&id).map(String::as_str)),
            )
        })
        .collect();

    Ok(Json(json!({
        "verifications": serialized,
        "hasMatchedFaceTest": has_matched_face_test,
    })))
}

pub async fn verify_face(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<FacePayloadBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required. Uploaded portrait photos are not accepted.",
        ));
    }
    let purpose = match body.purpose.as_deref() {
        Some("phone_change") | Some("passcode_setup") | Some("inquiry_check") | Some("self_check") => {
            body.purpose.as_deref().unwrap()
        }
        _ => "self_check",
    };

    let (_, saved_url, saved_buf, _, analyzed) = store_face_snapshot_data_url(
        &state.storage,
        body.image_data_url.as_deref().unwrap_or(""),
        "camera",
    )
    .await?;

    let row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r));
    let Some(u) = row else {
        delete_face_file(&state.storage, Some(&saved_url)).await;
        return Err(AppError::not_found("Account not found"));
    };

    if purpose == "self_check" && u.face_reference_url.is_some() {
        if let Some(existing_match) = state.db.query_one_opt(
            "SELECT created_at, reviewed_at, completed_at FROM face_verifications WHERE user_id = $1 AND purpose = 'self_check' AND status = 'verified' ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        ).await? {
            let cap_ms = u
                .face_captured_at
                .as_deref()
                .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                .map(|d| d.timestamp_millis());
            let chk_str = existing_match
                .get_opt_string("completed_at")
                .or_else(|| existing_match.get_opt_string("reviewed_at"))
                .unwrap_or_else(|| existing_match.get_string("created_at"));
            let chk_ms = chrono::DateTime::parse_from_rfc3339(&chk_str)
                .ok()
                .map(|d| d.timestamp_millis());
            let is_current = match (cap_ms, chk_ms) {
                (Some(cap), Some(chk)) => chk >= cap - 2000,
                _ => true,
            };
            if is_current {
                delete_face_file(&state.storage, Some(&saved_url)).await;
                return Err(AppError::conflict(
                    "Your enrolled face photo is already matched and locked.",
                ));
            }
        }
    }

    let mode = get_face_verification_mode(&state.db).await;
    let assessment = match verify_live_face_against_reference(
        &state.storage,
        u.face_reference_url.as_deref(),
        &saved_buf,
        &mode,
        Some(analyzed),
    )
    .await
    {
        Ok(a) => a,
        Err(e) => {
            delete_face_file(&state.storage, Some(&saved_url)).await;
            return Err(e);
        }
    };

    let now = now_iso();
    let is_auto = mode == "auto" && assessment.status == "verified";
    let inserted_row = state.db.query_one_opt(
        "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
         VALUES ($1,$2,NULL,NULL,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
        &[
            DbVal::Int(auth.user.id),
            DbVal::Text(purpose.into()),
            DbVal::OptText(Some(saved_url)),
            DbVal::Text(assessment.status),
            DbVal::OptInt(assessment.confidence),
            DbVal::Text(assessment.method),
            DbVal::Text(encrypt_text(&assessment.summary)),
            DbVal::OptText(if is_auto { Some(now.clone()) } else { None }),
            DbVal::Text(encrypt_text(if is_auto { "Automatically verified via face match" } else { "" })),
            DbVal::OptText(if is_auto { Some(now.clone()) } else { None }),
            DbVal::Text(now),
        ],
    ).await?.ok_or_else(|| AppError::internal("Failed to store verification"))?;

    let fv = row_to_face_verification(&inserted_row);
    state
        .ws
        .broadcast_face_verification_updated(auth.user.id, None, Some(fv.id));

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "verification": serialize_face_verification(&fv, auth.user.role == "citizen", None, None),
            "mode": mode,
        })),
    ))
}

pub async fn get_security_status(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let row = state
        .db
        .query_one_opt(
            "SELECT count(*) AS cnt FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    let count = row.map(|r| r.get_i64("cnt")).unwrap_or(0);
    Ok(Json(json!({
        "recoveryEmail": auth.user.recovery_email,
        "remainingRecoveryCodes": count,
        "hasPasscode": auth.user.has_passcode,
    })))
}

pub async fn list_sessions(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
) -> AppResult<Json<Value>> {
    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let current_device = extract_device_metadata(&headers, remote_ip.as_deref(), None);
    let current_hash = auth.token_hash.as_deref().unwrap_or("");
    let now_sec = Utc::now().timestamp();

    let uid_params = [DbVal::Int(auth.user.id)];
    let (sessions_res, devices_res) = tokio::join!(
        state.db.query(
            "SELECT * FROM user_sessions WHERE user_id = $1 ORDER BY id DESC LIMIT 25",
            &uid_params
        ),
        state.db.query(
            "SELECT * FROM user_devices WHERE user_id = $1 ORDER BY last_seen_at DESC LIMIT 25",
            &uid_params
        ),
    );

    let session_rows = sessions_res?;
    let device_rows = devices_res?;

    let sessions: Vec<Value> = session_rows
        .into_iter()
        .map(|s| {
            let th = s.get_string("token_hash");
            let exp = s.get_i64("expires_at");
            let revoked = s.get_opt_string("revoked_at");
            json!({
                "id": s.get_i64("id"),
                "deviceId": s.get_string("device_id"),
                "deviceName": s.get_string("device_name"),
                "browser": s.get_string("browser"),
                "os": s.get_string("os"),
                "ipAddress": s.get_string("ip_address"),
                "lastActiveAt": s.get_opt_string("last_active_at"),
                "createdAt": s.get_string("created_at"),
                "expiresAt": exp,
                "revokedAt": revoked,
                "revokedReason": s.get_string("revoked_reason"),
                "isCurrent": !current_hash.is_empty() && th == current_hash,
                "isActive": revoked.is_none() && exp > now_sec,
            })
        })
        .collect();

    let devices: Vec<Value> = device_rows
        .into_iter()
        .map(|d| {
            let did = d.get_string("device_id");
            let rev = d.get_opt_string("revoked_at");
            json!({
                "id": d.get_i64("id"),
                "deviceId": did,
                "deviceName": d.get_string("device_name"),
                "browser": d.get_string("browser"),
                "os": d.get_string("os"),
                "ipAddress": d.get_string("ip_address"),
                "verifiedVia": d.get_string("verified_via"),
                "firstSeenAt": d.get_string("first_seen_at"),
                "lastSeenAt": d.get_string("last_seen_at"),
                "lastVerifiedAt": d.get_opt_string("last_verified_at"),
                "revokedAt": rev,
                "isCurrent": did == current_device.device_id,
                "isLinked": rev.is_none(),
            })
        })
        .collect();

    Ok(Json(json!({
        "currentDeviceId": current_device.device_id,
        "sessions": sessions,
        "devices": devices,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkDeviceBody {
    pub method: Option<String>,
    pub image_data_url: Option<String>,
    pub current_password: Option<String>,
    pub source: Option<String>,
}

pub async fn link_current_device(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<LinkDeviceBody>,
) -> AppResult<Json<Value>> {
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;

    let verified_via = match body.method.as_deref() {
        Some("face") => {
            if body.source.as_deref() == Some("upload") {
                return Err(AppError::bad_request(
                    "Live camera capture is required. Uploaded portrait photos are not accepted.",
                ));
            }
            if !get_face_auth_enabled(&state.db).await {
                return Err(AppError::forbidden(
                    "Face verification device linking is disabled by the centre administrator.",
                ));
            }
            if user_row.face_reference_url.is_none() {
                return Err(AppError::bad_request(
                    "Enroll a face reference photo first before linking with face.",
                ));
            }
            let img = body.image_data_url.as_deref().unwrap_or("");
            let (_, saved_url, saved_buf, _, analyzed) =
                store_face_snapshot_data_url(&state.storage, img, "camera").await?;
            let assessment = match verify_live_face_against_reference(
                &state.storage,
                user_row.face_reference_url.as_deref(),
                &saved_buf,
                "auto",
                Some(analyzed),
            )
            .await
            {
                Ok(a) => a,
                Err(e) => {
                    delete_face_file(&state.storage, Some(&saved_url)).await;
                    return Err(e);
                }
            };
            let now = now_iso();
            let _ = state.db.execute(
                "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
                 VALUES ($1,'device_link',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
                &[
                    DbVal::Int(auth.user.id),
                    DbVal::OptText(Some(saved_url)),
                    DbVal::Text(assessment.status.clone()),
                    DbVal::OptInt(assessment.confidence),
                    DbVal::Text(assessment.method),
                    DbVal::Text(encrypt_text(&assessment.summary)),
                    DbVal::OptText(if assessment.status == "verified" { Some(now.clone()) } else { None }),
                    DbVal::Text(encrypt_text(if assessment.status == "verified" { "Linked current device via face" } else { "Device link failed" })),
                    DbVal::OptText(Some(now.clone())),
                    DbVal::Text(now),
                ],
            ).await;
            if assessment.status != "verified" {
                let cleaned = strip_biometric_percentage_text(&assessment.summary);
                return Err(AppError::unauthorized(if cleaned.is_empty() {
                    "Face verification failed. Retake a clear live portrait.".into()
                } else {
                    cleaned
                }));
            }
            "face_verification"
        }
        Some("password") => {
            let pw = body.current_password.as_deref().unwrap_or("");
            if pw.is_empty() || !verify_password(pw, &user_row.password_hash) {
                return Err(AppError::unauthorized("Current password is incorrect."));
            }
            "credential_confirm"
        }
        _ => {
            return Err(AppError::bad_request(
                "Select Face Verification or password to verify this device.",
            ));
        }
    };

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let device = extract_device_metadata(&headers, remote_ip.as_deref(), None);
    state
        .auth
        .upsert_user_device(&state.db, auth.user.id, &device, verified_via)
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;

    if let Some(ref th) = auth.token_hash {
        let _ = state.db.execute(
            "UPDATE user_sessions SET device_id=$1, device_name=$2, browser=$3, os=$4, ip_address=$5, last_active_at=$6 WHERE token_hash=$7",
            &[
                DbVal::Text(device.device_id.clone()),
                DbVal::Text(device.device_name.clone()),
                DbVal::Text(device.browser.clone()),
                DbVal::Text(device.os.clone()),
                DbVal::Text(device.ip_address.clone()),
                DbVal::Text(now_iso()),
                DbVal::Text(th.clone()),
            ],
        ).await;
    }

    Ok(Json(json!({
        "ok": true,
        "currentDeviceId": device.device_id,
        "message": format!("{} is now verified and linked to your account.", device.device_name),
    })))
}

pub async fn revoke_session(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    if id <= 0 {
        return Err(AppError::bad_request("Invalid session ID"));
    }
    let Some(row) = state
        .db
        .query_one_opt(
            "SELECT id, token_hash, revoked_at FROM user_sessions WHERE id = $1 AND user_id = $2 LIMIT 1",
            &[DbVal::Int(id), DbVal::Int(auth.user.id)],
        )
        .await?
    else {
        return Err(AppError::not_found("Session not found"));
    };

    if row.get_opt_string("revoked_at").is_none() {
        let _ = state
            .db
            .execute(
                "UPDATE user_sessions SET revoked_at = $1, revoked_reason = 'user_revoked' WHERE id = $2",
                &[DbVal::Text(now_iso()), DbVal::Int(id)],
            )
            .await;
    }
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    let th = row.get_string("token_hash");
    state
        .ws
        .disconnect_user_sockets(auth.user.id, "Session signed out", None, Some(&th));

    let revoked_current = auth.token_hash.as_deref() == Some(th.as_str());
    let mut resp = (StatusCode::OK, Json(json!({ "ok": true, "revokedCurrent": revoked_current }))).into_response();
    if revoked_current {
        resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
    }
    Ok(resp)
}

pub async fn revoke_other_sessions(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let now = now_iso();
    if let Some(ref th) = auth.token_hash {
        state.db.execute(
            "UPDATE user_sessions SET revoked_at = $1, revoked_reason = 'user_revoked_others' WHERE user_id = $2 AND revoked_at IS NULL AND token_hash != $3",
            &[DbVal::Text(now), DbVal::Int(auth.user.id), DbVal::Text(th.clone())],
        ).await?;
    } else {
        state.db.execute(
            "UPDATE user_sessions SET revoked_at = $1, revoked_reason = 'user_revoked_others' WHERE user_id = $2 AND revoked_at IS NULL",
            &[DbVal::Text(now), DbVal::Int(auth.user.id)],
        ).await?;
    }
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    state.ws.disconnect_user_sockets(
        auth.user.id,
        "Signed out from another device",
        auth.token_hash.as_deref(),
        None,
    );
    Ok(Json(json!({ "ok": true })))
}

pub async fn unlink_device(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    if id <= 0 {
        return Err(AppError::bad_request("Invalid device ID"));
    }
    let Some(dev_row) = state
        .db
        .query_one_opt(
            "SELECT id, device_id FROM user_devices WHERE id = $1 AND user_id = $2 LIMIT 1",
            &[DbVal::Int(id), DbVal::Int(auth.user.id)],
        )
        .await?
    else {
        return Err(AppError::not_found("Linked device not found"));
    };

    let dev_id = dev_row.get_string("device_id");
    let now = now_iso();
    state
        .db
        .execute(
            "UPDATE user_devices SET revoked_at = $1 WHERE id = $2",
            &[DbVal::Text(now.clone()), DbVal::Int(id)],
        )
        .await?;

    let sessions = state.db.query(
        "SELECT id, token_hash FROM user_sessions WHERE user_id = $1 AND device_id = $2 AND revoked_at IS NULL",
        &[DbVal::Int(auth.user.id), DbVal::Text(dev_id.clone())],
    ).await?;
    if !sessions.is_empty() {
        let _ = state.db.execute(
            "UPDATE user_sessions SET revoked_at = $1, revoked_reason = 'device_unlinked' WHERE user_id = $2 AND device_id = $3 AND revoked_at IS NULL",
            &[DbVal::Text(now), DbVal::Int(auth.user.id), DbVal::Text(dev_id.clone())],
        ).await;
    }

    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    let mut unlinked_current = false;
    for ms in &sessions {
        let th = ms.get_string("token_hash");
        if auth.token_hash.as_deref() == Some(th.as_str()) {
            unlinked_current = true;
        }
        state.ws.disconnect_user_sockets(auth.user.id, "Device unlinked", None, Some(&th));
    }

    let remote_ip = remote.as_ref().map(|c| c.0.ip().to_string());
    let cur_dev = extract_device_metadata(&headers, remote_ip.as_deref(), None);
    let mut resp = (StatusCode::OK, Json(json!({ "ok": true, "unlinkedCurrent": unlinked_current }))).into_response();
    if unlinked_current || dev_id == cur_dev.device_id {
        resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
    }
    Ok(resp)
}

#[derive(Deserialize)]
pub struct LockAccountBody {
    pub reason: Option<String>,
}

pub async fn panic_lock_account(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    body: Option<Json<LockAccountBody>>,
) -> AppResult<Response> {
    let lock_until = future_iso_millis(24 * 60 * 60 * 1000);
    let clean_reason = body
        .and_then(|b| b.0.reason)
        .map(|s| s.trim().chars().take(120).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Locked manually by account owner".into());

    state.db.execute(
        "UPDATE users SET locked_until = $1, lock_reason = $2 WHERE id = $3",
        &[DbVal::OptText(Some(lock_until.clone())), DbVal::Text(clean_reason.clone()), DbVal::Int(auth.user.id)],
    ).await?;
    state.auth.revoke_all_user_sessions(&state.db, auth.user.id, "account_locked").await;
    state.ws.disconnect_user_sockets(auth.user.id, "Account locked by user", None, None);

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "security",
        "account_locked",
        &format!("Account holder triggered emergency security lock ({}).", clean_reason),
        &ip,
    )
    .await;

    let mut resp = (StatusCode::OK, Json(json!({ "ok": true, "lockedUntil": lock_until }))).into_response();
    resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
    Ok(resp)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryEmailBody {
    pub recovery_email: Option<String>,
    pub current_password: Option<String>,
}

pub async fn update_recovery_email(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<RecoveryEmailBody>,
) -> AppResult<Json<Value>> {
    let rec = body.recovery_email.as_deref().unwrap_or("").trim().to_lowercase();
    let pw = body.current_password.as_deref().unwrap_or("");
    if !rec.contains('@') || rec.len() > 160 {
        return Err(AppError::bad_request("Enter a valid recovery email address."));
    }
    if pw.is_empty() {
        return Err(AppError::bad_request(
            "Enter your current password to update your recovery email.",
        ));
    }
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    if !verify_password(pw, &user_row.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }

    state
        .db
        .execute(
            "UPDATE users SET recovery_email = $1 WHERE id = $2",
            &[DbVal::Text(rec), DbVal::Int(auth.user.id)],
        )
        .await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasscodeSetupBody {
    pub passcode: Option<String>,
    pub current_password: Option<String>,
}

pub async fn update_passcode(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<PasscodeSetupBody>,
) -> AppResult<Json<Value>> {
    let pc = body.passcode.as_deref().unwrap_or("").trim();
    let pw = body.current_password.as_deref().unwrap_or("");
    if pw.is_empty() {
        return Err(AppError::bad_request(
            "Enter your current password to set or change your passcode.",
        ));
    }
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    if !verify_password(pw, &user_row.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }

    if pc.is_empty() {
        state
            .db
            .execute(
                "UPDATE users SET passcode_hash = NULL WHERE id = $1",
                &[DbVal::Int(auth.user.id)],
            )
            .await?;
    } else {
        if pc.len() < 4 || pc.len() > 12 {
            return Err(AppError::bad_request(
                "Quick-login passcode must be between 4 and 12 characters or digits.",
            ));
        }
        let ph = hash_password(pc).map_err(|e| AppError::internal(e.to_string()))?;
        state
            .db
            .execute(
                "UPDATE users SET passcode_hash = $1 WHERE id = $2",
                &[DbVal::OptText(Some(ph)), DbVal::Int(auth.user.id)],
            )
            .await?;
    }
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotateRecoveryCodesBody {
    pub current_password: Option<String>,
}

pub async fn rotate_recovery_codes(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<RotateRecoveryCodesBody>,
) -> AppResult<Json<Value>> {
    let pw = body.current_password.as_deref().unwrap_or("");
    if pw.is_empty() {
        return Err(AppError::bad_request(
            "Enter your current password to regenerate backup recovery codes.",
        ));
    }
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    if !verify_password(pw, &user_row.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }
    let codes = state
        .auth
        .generate_recovery_codes(&state.db, auth.user.id, 6)
        .await
        .map_err(|e| AppError::internal(e.to_string()))?;
    Ok(Json(json!({ "recoveryCodes": codes })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreferencesBody {
    pub email_notifications: Option<bool>,
    pub push_notifications: Option<bool>,
}

pub async fn update_preferences(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<PreferencesBody>,
) -> AppResult<Json<Value>> {
    let email_n = body.email_notifications.unwrap_or(auth.user.email_notifications);
    let push_n = body.push_notifications.unwrap_or(auth.user.push_notifications);
    state
        .db
        .execute(
            "UPDATE users SET email_notifications = $1, push_notifications = $2 WHERE id = $3",
            &[DbVal::Bool(email_n), DbVal::Bool(push_n), DbVal::Int(auth.user.id)],
        )
        .await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    let updated = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .ok_or_else(|| AppError::not_found("Account not found"))?;
    Ok(Json(json!({ "user": serialize_user(&updated) })))
}

pub async fn list_phone_change_requests(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let rows = state
        .db
        .query(
            "SELECT * FROM phone_change_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 20",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    let requests: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get_i64("id"),
                "userId": r.get_i64("user_id"),
                "currentPhone": r.get_string("current_phone"),
                "newPhone": r.get_string("new_phone"),
                "reason": r.get_dec_string("reason"),
                "status": r.get_string("status"),
                "reviewedById": r.get_opt_i64("reviewed_by_id"),
                "reviewNote": r.get_dec_string("review_note"),
                "faceVerificationId": r.get_opt_i64("face_verification_id"),
                "createdAt": r.get_string("created_at"),
                "reviewedAt": r.get_opt_string("reviewed_at"),
            })
        })
        .collect();
    Ok(Json(json!({ "requests": requests })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneChangeBody {
    pub new_phone: Option<String>,
    pub reason: Option<String>,
    pub face_capture_data_url: Option<String>,
    pub source: Option<String>,
}

pub async fn create_phone_change_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<PhoneChangeBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let raw_phone = body.new_phone.as_deref().unwrap_or("").trim();
    if raw_phone.is_empty() {
        return Err(AppError::bad_request("Enter the new Kenyan mobile phone number."));
    }
    let normalized_phone = validate_kenyan_phone(raw_phone).map_err(AppError::bad_request)?;
    if normalized_phone == auth.user.phone {
        return Err(AppError::bad_request(
            "New phone number must be different from your current phone number.",
        ));
    }

    if let Some(dup) = find_duplicate_user(&state.db, "", &normalized_phone, "", Some(auth.user.id)).await {
        return Err(AppError::conflict(format!(
            "An account with this {} already exists.",
            dup
        )));
    }

    let pending = state
        .db
        .query_one_opt(
            "SELECT id FROM phone_change_requests WHERE user_id = $1 AND status = 'pending' LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    if pending.is_some() {
        return Err(AppError::conflict(
            "You already have a pending phone change request awaiting admin approval.",
        ));
    }

    let mut face_verif_id: Option<i64> = None;
    if let Some(raw_face) = body.face_capture_data_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if body.source.as_deref() == Some("upload") {
            return Err(AppError::bad_request(
                "Live camera capture is required. Uploaded portrait photos are not accepted.",
            ));
        }
        let (_, saved_url, saved_buf, _, analyzed) =
            store_face_snapshot_data_url(&state.storage, raw_face, "camera").await?;
        let mode = get_face_verification_mode(&state.db).await;
        let assessment = verify_live_face_against_reference(
            &state.storage,
            auth.user.face_reference_url.as_deref(),
            &saved_buf,
            &mode,
            Some(analyzed),
        )
        .await?;
        let now = now_iso();
        let is_auto = mode == "auto" && assessment.status == "verified";
        if let Ok(Some(fv_row)) = state.db.query_one_opt(
            "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_at, review_note, completed_at, created_at)
             VALUES ($1,'phone_change',NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
            &[
                DbVal::Int(auth.user.id),
                DbVal::OptText(Some(saved_url)),
                DbVal::Text(assessment.status),
                DbVal::OptInt(assessment.confidence),
                DbVal::Text(assessment.method),
                DbVal::Text(encrypt_text(&assessment.summary)),
                DbVal::OptText(if is_auto { Some(now.clone()) } else { None }),
                DbVal::Text(encrypt_text("")),
                DbVal::OptText(if is_auto { Some(now.clone()) } else { None }),
                DbVal::Text(now),
            ],
        ).await {
            face_verif_id = Some(fv_row.get_i64("id"));
        }
    }

    let clean_reason: String = body
        .reason
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(300)
        .collect();
    let now = now_iso();
    let inserted = state.db.query_one_opt(
        "INSERT INTO phone_change_requests (user_id, current_phone, new_phone, reason, status, review_note, face_verification_id, created_at)
         VALUES ($1,$2,$3,$4,'pending','',$5,$6) RETURNING *",
        &[
            DbVal::Int(auth.user.id),
            DbVal::Text(auth.user.phone.clone()),
            DbVal::Text(normalized_phone),
            DbVal::Text(encrypt_text(&clean_reason)),
            DbVal::OptInt(face_verif_id),
            DbVal::Text(now),
        ],
    ).await?.ok_or_else(|| AppError::internal("Failed to submit phone change request"))?;

    state.ws.broadcast_phone_change_updated(auth.user.id);

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "request": {
                "id": inserted.get_i64("id"),
                "userId": inserted.get_i64("user_id"),
                "currentPhone": inserted.get_string("current_phone"),
                "newPhone": inserted.get_string("new_phone"),
                "reason": inserted.get_dec_string("reason"),
                "status": inserted.get_string("status"),
                "reviewedById": inserted.get_opt_i64("reviewed_by_id"),
                "reviewNote": inserted.get_dec_string("review_note"),
                "faceVerificationId": inserted.get_opt_i64("face_verification_id"),
                "createdAt": inserted.get_string("created_at"),
                "reviewedAt": inserted.get_opt_string("reviewed_at"),
            }
        })),
    ))
}

pub async fn get_national_id_status(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let rows = state
        .db
        .query(
            "SELECT * FROM national_id_verifications WHERE user_id = $1 ORDER BY id DESC LIMIT 10",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    let mut list = Vec::with_capacity(rows.len());
    let mut rev_ids = HashSet::new();
    for r in rows {
        let v = row_to_national_id_verification(&r);
        if let Some(rid) = v.reviewed_by_id {
            rev_ids.insert(rid);
        }
        list.push(v);
    }
    let mut rev_map = HashMap::new();
    if !rev_ids.is_empty() {
        let ids: Vec<i64> = rev_ids.into_iter().collect();
        let (ph, vals) = build_in_clause_i64(&ids, 1);
        let sql = format!("SELECT id, name FROM users WHERE id IN ({})", ph);
        if let Ok(urows) = state.db.query(&sql, &vals).await {
            for ur in urows {
                rev_map.insert(ur.get_i64("id"), ur.get_string("name"));
            }
        }
    }

    let redact = auth.user.role == "citizen";
    let serialized: Vec<Value> = list
        .iter()
        .map(|v| {
            serialize_national_id_verification(
                v,
                redact,
                v.reviewed_by_id.and_then(|id| rev_map.get(&id).map(String::as_str)),
            )
        })
        .collect();

    Ok(Json(json!({
        "verifications": serialized,
        "status": auth.user.national_id_status,
        "verifiedAt": auth.user.national_id_verified_at,
        "verifiedMethod": auth.user.national_id_verified_method,
        "idKind": auth.user.national_id_kind,
        "cardUrl": auth.user.national_id_card_url,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalIdExtractBody {
    pub id_card_data_url: Option<String>,
}

pub async fn extract_national_id_details(
    _auth: AuthContext,
    Json(body): Json<NationalIdExtractBody>,
) -> AppResult<Json<Value>> {
    let raw = body.id_card_data_url.as_deref().unwrap_or("");
    let res = extract_front_id_details(raw).await?;
    Ok(Json(json!(res)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalIdVerifyBody {
    pub id_card_data_url: Option<String>,
    pub selfie_data_url: Option<String>,
    pub source: Option<String>,
    pub consent_accepted: Option<Value>,
    pub declared_id_number: Option<String>,
}

pub async fn verify_national_id(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<NationalIdVerifyBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live camera capture is required for selfie verification.",
        ));
    }
    if !body.consent_accepted.as_ref().is_some_and(is_accepted_terms) {
        return Err(AppError::bad_request(
            "Please accept the biometric and National ID verification notice before continuing.",
        ));
    }

    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found"))?;

    if user_row.national_id_status == "verified" {
        return Err(AppError::conflict(
            "Your National ID / Maisha Namba is already verified.",
        ));
    }

    let existing_pending = state.db.query_one_opt(
        "SELECT id FROM national_id_verifications WHERE user_id = $1 AND status = 'pending_review' LIMIT 1",
        &[DbVal::Int(auth.user.id)],
    ).await?;
    if existing_pending.is_some() {
        return Err(AppError::conflict(
            "You already have a National ID verification queued for administrator review.",
        ));
    }

    let target_id = if let Some(decl) = body.declared_id_number.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let chk = validate_kenyan_national_id(decl).map_err(AppError::bad_request)?;
        chk
    } else {
        if user_row.national_id.is_empty() {
            return Err(AppError::bad_request("Enter your Kenyan National ID or Maisha Namba."));
        }
        validate_kenyan_national_id(&user_row.national_id).map_err(AppError::bad_request)?
    };

    if target_id.normalized != user_row.national_id {
        if let Some(dup) = find_duplicate_user(&state.db, "", "", &target_id.normalized, Some(auth.user.id)).await {
            return Err(AppError::conflict(format!(
                "An account with this {} already exists.",
                dup
            )));
        }
    }

    let id_card_raw = body.id_card_data_url.as_deref().unwrap_or("");
    let selfie_raw = body.selfie_data_url.as_deref().unwrap_or("");
    let mode = get_face_verification_mode(&state.db).await;

    let result = verify_id_card_against_selfie(id_card_raw, selfie_raw, &mode).await?;

    // Check OCR extraction against target_id if high-confidence extracted number disagrees
    let mut final_status = result.status.clone();
    let mut final_decision = result.decision_mode.clone();
    let mut final_summary = result.summary.clone();
    if let Some(ref ext_num) = result.ocr_extraction.extracted_id_number {
        if ext_num != &target_id.normalized && result.ocr_extraction.confidence == "high" {
            final_status = "rejected".into();
            final_decision = "auto_rejected".into();
            final_summary = "The National ID number printed on the card image does not match the ID number on your account.".into();
        }
    }

    let (id_card_url, selfie_url) =
        store_encrypted_id_doc_pair(&state.storage, &result.id_card_parsed, &result.selfie_parsed).await?;

    let now = now_iso();
    let expires_at = future_iso_millis(365 * 24 * 60 * 60 * 1000);
    let completed_at = if final_status == "pending_review" {
        None
    } else {
        Some(now.clone())
    };

    let inserted = state.db.query_one_opt(
        "INSERT INTO national_id_verifications (
            user_id, national_id_number, id_kind, id_card_image_url, selfie_snapshot_url,
            status, decision_mode, match_confidence, id_face_detected, liveness_passed,
            summary, consent_accepted_at, review_note, expires_at, created_at, completed_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'',$13,$14,$15) RETURNING *",
        &[
            DbVal::Int(auth.user.id),
            DbVal::Text(target_id.normalized.clone()),
            DbVal::Text(target_id.kind.into()),
            DbVal::OptText(Some(id_card_url.clone())),
            DbVal::OptText(Some(selfie_url.clone())),
            DbVal::Text(final_status.clone()),
            DbVal::Text(final_decision),
            DbVal::OptInt(result.confidence),
            DbVal::Bool(result.id_face_detected),
            DbVal::Bool(result.liveness_passed),
            DbVal::Text(encrypt_text(&final_summary)),
            DbVal::Text(now.clone()),
            DbVal::Text(expires_at),
            DbVal::Text(now.clone()),
            DbVal::OptText(completed_at),
        ],
    ).await?.ok_or_else(|| AppError::internal("Failed to store ID verification"))?;

    if final_status == "verified" {
        state.db.execute(
            "UPDATE users SET national_id = $1, national_id_kind = $2, national_id_status = 'verified', national_id_verified_at = $3, national_id_verified_method = 'auto_match', national_id_card_url = $4 WHERE id = $5",
            &[
                DbVal::Text(target_id.normalized),
                DbVal::Text(target_id.kind.into()),
                DbVal::OptText(Some(now)),
                DbVal::OptText(Some(id_card_url)),
                DbVal::Int(auth.user.id),
            ],
        ).await?;
    } else if final_status == "pending_review" {
        state.db.execute(
            "UPDATE users SET national_id = $1, national_id_kind = $2, national_id_status = 'pending_review', national_id_card_url = $3 WHERE id = $4",
            &[
                DbVal::Text(target_id.normalized),
                DbVal::Text(target_id.kind.into()),
                DbVal::OptText(Some(id_card_url)),
                DbVal::Int(auth.user.id),
            ],
        ).await?;
    } else {
        state.db.execute(
            "UPDATE users SET national_id_status = 'rejected' WHERE id = $1",
            &[DbVal::Int(auth.user.id)],
        ).await?;
    }

    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    state.ws.broadcast_national_id_updated(auth.user.id);

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "identity_access",
        "national_id_submitted",
        &format!("National ID verification completed with status: {}.", final_status),
        &ip,
    )
    .await;

    let nid_row = row_to_national_id_verification(&inserted);
    let updated_user = state
        .auth
        .load_user_by_id(&state.db, auth.user.id)
        .await
        .unwrap_or(auth.user);

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "verification": serialize_national_id_verification(&nid_row, updated_user.role == "citizen", None),
            "user": serialize_user(&updated_user),
            "ocrExtraction": result.ocr_extraction,
        })),
    ))
}

#[derive(Deserialize)]
pub struct TransferCandidatesQuery {
    pub identifier: Option<String>,
}

pub async fn get_transfer_candidates(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(q): Query<TransferCandidatesQuery>,
) -> AppResult<Json<Value>> {
    if auth.user.role != "admin" && auth.user.role != "department" {
        return Err(AppError::forbidden(
            "Only administrators or department officers can view role handover candidates.",
        ));
    }
    let ident = q.identifier.as_deref().unwrap_or("").trim();
    if !ident.is_empty() {
        let Some(target) = find_user_by_identifier(&state.db, ident).await else {
            return Err(AppError::not_found(
                "No active other user account matches that identifier.",
            ));
        };
        if target.is_blocked || target.id == auth.user.id {
            return Err(AppError::not_found(
                "No active other user account matches that identifier.",
            ));
        }
        if auth.user.role == "department" && target.role == "admin" {
            return Err(AppError::forbidden(
                "Cannot transfer department role to the primary administrator.",
            ));
        }
        return Ok(Json(json!({
            "candidate": {
                "id": target.id,
                "name": target.name,
                "email": target.email,
                "phone": mask_pii_value(&target.phone, 3),
                "nationalId": mask_pii_value(&target.national_id, 2),
                "role": target.role,
                "departmentId": target.department_id,
            }
        })));
    }

    if auth.user.role == "admin" {
        let rows = state.db.query(
            "SELECT id, name, email, phone, national_id, role, department_id FROM users WHERE id != $1 AND is_blocked = $2",
            &[DbVal::Int(auth.user.id), DbVal::Bool(false)],
        ).await?;
        let mut other_admins = 0usize;
        let candidates: Vec<Value> = rows
            .into_iter()
            .map(|r| {
                let role = r.get_string("role");
                if role == "admin" {
                    other_admins += 1;
                }
                json!({
                    "id": r.get_i64("id"),
                    "name": r.get_string("name"),
                    "email": r.get_string("email"),
                    "phone": mask_pii_value(&r.get_string("phone"), 3),
                    "nationalId": mask_pii_value(&r.get_string("national_id"), 2),
                    "role": role,
                    "departmentId": r.get_opt_i64("department_id"),
                })
            })
            .collect();
        return Ok(Json(json!({
            "candidates": candidates,
            "otherManagersCount": other_admins,
        })));
    }

    if auth.user.role == "department" {
        if let Some(dept_id) = auth.user.department_id {
            let rows = state.db.query(
                "SELECT id, name, email, phone, national_id, role, department_id FROM users WHERE id != $1 AND is_blocked = $2 AND role = 'department' AND department_id = $3",
                &[DbVal::Int(auth.user.id), DbVal::Bool(false), DbVal::Int(dept_id)],
            ).await?;
            let count = rows.len();
            let candidates: Vec<Value> = rows
                .into_iter()
                .map(|r| {
                    json!({
                        "id": r.get_i64("id"),
                        "name": r.get_string("name"),
                        "email": r.get_string("email"),
                        "phone": mask_pii_value(&r.get_string("phone"), 3),
                        "nationalId": mask_pii_value(&r.get_string("national_id"), 2),
                        "role": r.get_string("role"),
                        "departmentId": r.get_opt_i64("department_id"),
                    })
                })
                .collect();
            return Ok(Json(json!({
                "candidates": candidates,
                "otherManagersCount": count,
            })));
        }
    }

    Ok(Json(json!({ "candidates": [], "otherManagersCount": 0 })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteAccountBody {
    pub current_password: Option<String>,
    pub transfer_to_user_id: Option<i64>,
    pub transfer_to_identifier: Option<String>,
}

pub async fn delete_own_account(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Json(body): Json<DeleteAccountBody>,
) -> AppResult<Response> {
    let pw = body.current_password.as_deref().unwrap_or("");
    if pw.is_empty() {
        return Err(AppError::bad_request(
            "Enter your current password to delete your account.",
        ));
    }
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found."))?;
    if !verify_password(pw, &user_row.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }

    let mut resolved_target = None;
    if let Some(tid) = body.transfer_to_user_id {
        resolved_target = state
            .db
            .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(tid)])
            .await?
            .map(|r| row_to_user(&r));
    } else if let Some(ref ident) = body.transfer_to_identifier.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        resolved_target = find_user_by_identifier(&state.db, ident).await;
    }

    if body.transfer_to_user_id.is_some()
        || body.transfer_to_identifier.as_deref().is_some_and(|s| !s.trim().is_empty())
    {
        if resolved_target
            .as_ref()
            .is_none_or(|t| t.is_blocked || t.id == auth.user.id)
        {
            return Err(AppError::bad_request(
                "Selected transfer user is invalid, blocked, or matches your own account.",
            ));
        }
    }

    if auth.user.role == "admin" {
        let other = state.db.query_one_opt(
            "SELECT count(*) AS cnt FROM users WHERE role = 'admin' AND id != $1 AND is_blocked = $2",
            &[DbVal::Int(auth.user.id), DbVal::Bool(false)],
        ).await?;
        let count = other.map(|r| r.get_i64("cnt")).unwrap_or(0);
        if count == 0 && resolved_target.is_none() {
            return Err(AppError::bad_request(
                "No other administrator exists. Transfer the administrator role to another active user before deleting this account.",
            ));
        }
    }

    if auth.user.role == "department" {
        let Some(dept_id) = auth.user.department_id else {
            return Err(AppError::bad_request("No assigned department found on this account."));
        };
        if resolved_target.as_ref().is_some_and(|t| t.role == "admin") {
            return Err(AppError::bad_request(
                "Cannot transfer department role to the primary administrator.",
            ));
        }
        let other = state.db.query_one_opt(
            "SELECT count(*) AS cnt FROM users WHERE role = 'department' AND department_id = $1 AND id != $2 AND is_blocked = $3",
            &[DbVal::Int(dept_id), DbVal::Int(auth.user.id), DbVal::Bool(false)],
        ).await?;
        let count = other.map(|r| r.get_i64("cnt")).unwrap_or(0);
        if count == 0 && resolved_target.is_none() {
            return Err(AppError::bad_request(
                "No other officer manages this desk. Transfer your department role to another active user before deleting this account.",
            ));
        }
    }

    let user_msgs = state
        .db
        .query(
            "SELECT id FROM messages WHERE sender_id = $1 OR citizen_id = $1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;
    for m in user_msgs {
        unlink_media_for_message(&state.db, &state.storage, m.get_i64("id")).await;
    }

    delete_old_avatar_file(&state.storage, user_row.avatar_url.as_deref()).await;
    cleanup_user_face_files(&state.db, &state.storage, auth.user.id).await;
    cleanup_user_id_doc_files(&state.db, &state.storage, auth.user.id).await;

    if let Some(ref target) = resolved_target {
        if auth.user.role == "admin" {
            let _ = state.db.execute(
                "UPDATE users SET role = 'admin', department_id = NULL WHERE id = $1",
                &[DbVal::Int(target.id)],
            ).await;
        } else if auth.user.role == "department" {
            if let Some(did) = auth.user.department_id {
                let _ = state.db.execute(
                    "UPDATE users SET role = 'department', department_id = $1 WHERE id = $2",
                    &[DbVal::Int(did), DbVal::Int(target.id)],
                ).await;
            }
        }
        state.auth.invalidate_auth_user_cache(Some(target.id));
    }

    state.db.execute("DELETE FROM users WHERE id = $1", &[DbVal::Int(auth.user.id)]).await?;
    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    state.auth.invalidate_primary_admin_cache();
    state.ws.disconnect_user_sockets(auth.user.id, "Account deleted", None, None);

    if let Some(did) = auth.user.department_id {
        state.ws.broadcast_department_updated(did);
    }

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        None,
        None,
        "erasure",
        "self_account_deleted",
        &format!(
            "Account holder completed permanent self-service erasure for {} account #{}{}.",
            auth.user.role,
            auth.user.id,
            resolved_target
                .as_ref()
                .map(|t| format!(" (transferred role to #{})", t.id))
                .unwrap_or_default()
        ),
        &ip,
    )
    .await;

    let mut resp = (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "transferredTo": resolved_target.map(|t| t.name),
        })),
    )
        .into_response();
    resp.headers_mut().insert(header::SET_COOKIE, build_clear_session_cookie(&headers));
    Ok(resp)
}

pub async fn list_data_export_requests(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let rows = state.db.query(
        "SELECT * FROM data_export_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 20",
        &[DbVal::Int(auth.user.id)],
    ).await?;
    let mut rev_ids = HashSet::new();
    for r in &rows {
        if let Some(rid) = r.get_opt_i64("reviewed_by_id") {
            rev_ids.insert(rid);
        }
    }
    let mut rev_map = HashMap::new();
    if !rev_ids.is_empty() {
        let ids: Vec<i64> = rev_ids.into_iter().collect();
        let (ph, vals) = build_in_clause_i64(&ids, 1);
        let sql = format!("SELECT id, name FROM users WHERE id IN ({})", ph);
        if let Ok(urows) = state.db.query(&sql, &vals).await {
            for ur in urows {
                rev_map.insert(ur.get_i64("id"), ur.get_string("name"));
            }
        }
    }
    let requests: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let rid = r.get_opt_i64("reviewed_by_id");
            json!({
                "id": r.get_i64("id"),
                "userId": r.get_i64("user_id"),
                "reason": r.get_dec_string("reason"),
                "status": r.get_string("status"),
                "reviewedById": rid,
                "reviewerName": rid.and_then(|id| rev_map.get(&id).cloned()),
                "reviewNote": r.get_dec_string("review_note"),
                "createdAt": r.get_string("created_at"),
                "reviewedAt": r.get_opt_string("reviewed_at"),
                "downloadedAt": r.get_opt_string("downloaded_at"),
                "downloadCount": r.get_i64("download_count"),
            })
        })
        .collect();
    Ok(Json(json!({ "requests": requests })))
}

#[derive(Deserialize)]
pub struct CreateDataExportBody {
    pub reason: Option<String>,
}

pub async fn create_data_export_request(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    body: Option<Json<CreateDataExportBody>>,
) -> AppResult<(StatusCode, Json<Value>)> {
    if let Some(existing) = state.db.query_one_opt(
        "SELECT id, status FROM data_export_requests WHERE user_id = $1 AND status IN ('pending', 'approved') ORDER BY id DESC LIMIT 1",
        &[DbVal::Int(auth.user.id)],
    ).await? {
        let status = existing.get_string("status");
        if status == "pending" {
            return Err(AppError::conflict(
                "You already have a pending request to download your data awaiting admin or manager approval.",
            ));
        }
        return Err(AppError::conflict(
            "Your data download request is already approved. Use your one-time download button below.",
        ));
    }

    let reason: String = body
        .and_then(|b| b.0.reason)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();
    let now = now_iso();
    let inserted = state.db.query_one_opt(
        "INSERT INTO data_export_requests (user_id, reason, status, review_note, created_at, download_count)
         VALUES ($1,$2,'pending','',$3,0) RETURNING *",
        &[DbVal::Int(auth.user.id), DbVal::Text(encrypt_text(&reason)), DbVal::Text(now)],
    ).await?.ok_or_else(|| AppError::internal("Failed to create export request"))?;

    let req_id = inserted.get_i64("id");
    state.ws.broadcast_data_export_updated(auth.user.id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "data_export",
        "personal_data_export_requested",
        &format!(
            "Account holder submitted personal data download request #{} for admin/manager approval.",
            req_id
        ),
        &ip,
    )
    .await;

    let db_c = state.db.clone();
    let http_c = state.http.clone();
    let requester_id = auth.user.id;
    let requester_name = auth.user.name.clone();
    let reason_c = reason.clone();
    tokio::spawn(async move {
        let branding = get_branding_payload(&db_c).await;
        if let Ok(revs) = db_c.query(
            "SELECT id, name, email, role, permissions, email_notifications FROM users WHERE is_blocked = $1 AND role IN ('admin','manager')",
            &[DbVal::Bool(false)],
        ).await {
            let mut push_ids = Vec::new();
            for r in revs {
                let uid = r.get_i64("id");
                if uid == requester_id {
                    continue;
                }
                let role = r.get_string("role");
                let perms = parse_permissions(&r.get_string("permissions"));
                if role != "admin" && !perms.can_manage_users {
                    continue;
                }
                push_ids.push(uid);
                if r.get_bool("email_notifications") {
                    let to = r.get_string("email");
                    let rname = r.get_string("name");
                    send_email_notification(
                        &db_c,
                        &to,
                        &format!("[{}] Personal Data Download Request from {}", branding.app_name, requester_name),
                        &format!(
                            "Hello {}, {} requested approval to download their personal data once.{}",
                            rname,
                            requester_name,
                            if reason_c.is_empty() { String::new() } else { format!(" Note: {}", reason_c) }
                        ),
                        &format!(
                            "<p>Hello <strong>{}</strong>,</p><p><strong>{}</strong> submitted a request to download their personal data once.</p>",
                            escape_html(&rname),
                            escape_html(&requester_name)
                        ),
                    ).await;
                }
            }
            if !push_ids.is_empty() {
                send_push_to_users(
                    &db_c,
                    &http_c,
                    &push_ids,
                    &format!("{}: Data Download Request", branding.app_name),
                    &format!("{} requested to download their personal data.", requester_name),
                    "/admin?tab=users",
                    None,
                ).await;
            }
        }
    });

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "request": {
                "id": req_id,
                "userId": inserted.get_i64("user_id"),
                "reason": inserted.get_dec_string("reason"),
                "status": inserted.get_string("status"),
                "reviewNote": inserted.get_dec_string("review_note"),
                "createdAt": inserted.get_string("created_at"),
                "downloadCount": inserted.get_i64("download_count"),
            }
        })),
    ))
}

pub async fn cancel_data_export_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    if id <= 0 {
        return Err(AppError::bad_request("Invalid request ID."));
    }
    let Some(existing) = state
        .db
        .query_one_opt(
            "SELECT id, user_id, status FROM data_export_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
    else {
        return Err(AppError::not_found("Data export request not found."));
    };
    if existing.get_i64("user_id") != auth.user.id {
        return Err(AppError::not_found("Data export request not found."));
    }
    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request("Only pending requests can be cancelled."));
    }
    state
        .db
        .execute("DELETE FROM data_export_requests WHERE id = $1", &[DbVal::Int(id)])
        .await?;
    state.ws.broadcast_data_export_updated(auth.user.id);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MyDataExportQuery {
    pub request_id: Option<i64>,
}

pub async fn download_my_data_export(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Query(q): Query<MyDataExportQuery>,
) -> AppResult<Response> {
    let user_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(auth.user.id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found."))?;

    let target_req = if let Some(rid) = q.request_id.filter(|&id| id > 0) {
        state.db.query_one_opt(
            "SELECT * FROM data_export_requests WHERE id = $1 AND user_id = $2 LIMIT 1",
            &[DbVal::Int(rid), DbVal::Int(auth.user.id)],
        ).await?
    } else {
        state.db.query_one_opt(
            "SELECT * FROM data_export_requests WHERE user_id = $1 AND status = 'approved' ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        ).await?
    };

    let Some(treq) = target_req else {
        let latest = state.db.query_one_opt(
            "SELECT status FROM data_export_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        ).await?;
        if latest.as_ref().is_some_and(|r| r.get_string("status") == "downloaded") {
            return Err(AppError::forbidden(
                "Your approved personal data download can only be used once. Submit a new request if you need another copy.",
            ));
        }
        return Err(AppError::forbidden(
            "Your data export must be approved by an administrator or centre manager before downloading.",
        ));
    };

    let status = treq.get_string("status");
    let dl_count = treq.get_i64("download_count");
    let dl_at = treq.get_opt_string("downloaded_at");
    if status == "downloaded" || dl_count > 0 || dl_at.is_some() {
        return Err(AppError::forbidden(
            "Your approved personal data download can only be used once. Submit a new request if you need another copy.",
        ));
    }
    if status != "approved" {
        return Err(AppError::forbidden(
            "Your data export must be approved by an administrator or centre manager before downloading.",
        ));
    }

    let req_id = treq.get_i64("id");
    let now = now_iso();
    let Some(claimed) = state.db.query_one_opt(
        "UPDATE data_export_requests
         SET status = 'downloaded', downloaded_at = $1, download_count = download_count + 1
         WHERE id = $2 AND user_id = $3 AND status = 'approved' AND download_count = 0
         RETURNING id",
        &[DbVal::Text(now.clone()), DbVal::Int(req_id), DbVal::Int(auth.user.id)],
    ).await? else {
        return Err(AppError::forbidden(
            "Your approved personal data download can only be used once. Submit a new request if you need another copy.",
        ));
    };
    let claimed_id = claimed.get_i64("id");

    let uid_params = [DbVal::Int(auth.user.id)];
    let (
        joined_depts,
        devices,
        sessions,
        phone_reqs,
        nid_verifs,
        face_verifs,
        rsvps,
        user_msgs,
        user_media,
        export_history,
        dept_access,
        branding,
    ) = tokio::join!(
        state.db.query(
            "SELECT ud.department_id, ud.created_at AS joined_at, d.name AS department_name, d.slug AS department_slug, d.short_code
             FROM user_departments ud INNER JOIN departments d ON ud.department_id = d.id WHERE ud.user_id = $1",
            &uid_params
        ),
        state.db.query(
            "SELECT id, device_name, browser, os, verified_via, first_seen_at, last_seen_at, last_verified_at, revoked_at FROM user_devices WHERE user_id = $1 ORDER BY last_seen_at DESC",
            &uid_params
        ),
        state.db.query(
            "SELECT id, device_name, browser, os, ip_address, last_active_at, revoked_at, revoked_reason, created_at FROM user_sessions WHERE user_id = $1 ORDER BY id DESC",
            &uid_params
        ),
        state.db.query(
            "SELECT * FROM phone_change_requests WHERE user_id = $1 ORDER BY id DESC",
            &uid_params
        ),
        state.db.query(
            "SELECT * FROM national_id_verifications WHERE user_id = $1 ORDER BY id DESC",
            &uid_params
        ),
        state.db.query(
            "SELECT * FROM face_verifications WHERE user_id = $1 ORDER BY id DESC",
            &uid_params
        ),
        state.db.query(
            "SELECT r.event_id, r.created_at AS rsvp_at, e.title, e.event_date, e.location
             FROM event_rsvps r INNER JOIN centre_events e ON r.event_id = e.id WHERE r.user_id = $1",
            &uid_params
        ),
        state.db.query(
            "SELECT m.id, m.channel_id, d.name AS channel_name, d.slug AS channel_slug, m.sender_id, m.citizen_id,
                    m.content, m.attachment_type, m.attachment_name, m.attachment_size, m.status, m.created_at, m.edited_at
             FROM messages m INNER JOIN departments d ON m.channel_id = d.id
             WHERE m.sender_id = $1 OR m.citizen_id = $1 ORDER BY m.id DESC LIMIT 1000",
            &uid_params
        ),
        state.db.query(
            "SELECT id, message_id, media_kind, original_name, mime_type, size_bytes, created_at
             FROM media_assets WHERE sender_id = $1 OR citizen_id = $1 ORDER BY id DESC LIMIT 500",
            &uid_params
        ),
        state.db.query(
            "SELECT * FROM data_export_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 20",
            &uid_params
        ),
        state.db.query(
            "SELECT a.*, d.name AS department_name, d.short_code AS department_short_code
             FROM department_data_access_requests a INNER JOIN departments d ON a.channel_id = d.id
             WHERE a.citizen_id = $1 ORDER BY a.id DESC LIMIT 50",
            &uid_params
        ),
        get_branding_payload(&state.db),
    );

    let msg_rows = user_msgs.unwrap_or_default();
    let nid_rows = nid_verifs.unwrap_or_default();

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let profile_auth = user_row_to_auth_user(&user_row, primary_admin_id);
    let profile_json = serialize_user(&profile_auth);

    state.ws.broadcast_data_export_updated(auth.user.id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "data_export",
        "personal_data_exported",
        &format!(
            "Account holder completed one-time personal data export for approved request #{} ({} messages, {} ID records).",
            claimed_id,
            msg_rows.len(),
            nid_rows.len()
        ),
        &ip,
    )
    .await;

    let payload = json!({
        "exportedAt": now,
        "exportRequestId": claimed_id,
        "appVersion": APP_VERSION,
        "legalBasis": "Kenya Data Protection Act, 2019 — Section 26 (Right of Access) & Section 38 (Data Portability)",
        "centre": {
            "name": branding.center_name,
            "location": branding.center_location,
            "dpoName": branding.dpo_name,
            "dpoEmail": branding.dpo_email,
            "dpoPhone": branding.dpo_phone,
            "odpcRegistrationNumber": branding.odpc_registration_number,
        },
        "profile": profile_json,
        "consents": {
            "consentVersion": if profile_auth.consent_version.is_empty() { Value::Null } else { json!(profile_auth.consent_version) },
            "termsAcceptedAt": profile_auth.terms_accepted_at,
            "privacyAcceptedAt": profile_auth.privacy_accepted_at,
            "biometricConsentAt": profile_auth.biometric_consent_at,
        },
        "joinedDepartments": joined_depts.unwrap_or_default().into_iter().map(|r| json!({
            "departmentId": r.get_i64("department_id"),
            "departmentName": r.get_string("department_name"),
            "departmentSlug": r.get_string("department_slug"),
            "shortCode": r.get_string("short_code"),
            "joinedAt": r.get_string("joined_at"),
        })).collect::<Vec<_>>(),
        "linkedDevices": devices.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "deviceName": r.get_string("device_name"),
            "browser": r.get_string("browser"),
            "os": r.get_string("os"),
            "verifiedVia": r.get_string("verified_via"),
            "firstSeenAt": r.get_string("first_seen_at"),
            "lastSeenAt": r.get_string("last_seen_at"),
            "lastVerifiedAt": r.get_opt_string("last_verified_at"),
            "revokedAt": r.get_opt_string("revoked_at"),
        })).collect::<Vec<_>>(),
        "sessions": sessions.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "deviceName": r.get_string("device_name"),
            "browser": r.get_string("browser"),
            "os": r.get_string("os"),
            "ipAddress": r.get_string("ip_address"),
            "lastActiveAt": r.get_opt_string("last_active_at"),
            "revokedAt": r.get_opt_string("revoked_at"),
            "revokedReason": r.get_string("revoked_reason"),
            "createdAt": r.get_string("created_at"),
        })).collect::<Vec<_>>(),
        "phoneChangeRequests": phone_reqs.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "currentPhone": r.get_string("current_phone"),
            "newPhone": r.get_string("new_phone"),
            "reason": r.get_dec_string("reason"),
            "status": r.get_string("status"),
            "reviewNote": r.get_dec_string("review_note"),
            "createdAt": r.get_string("created_at"),
            "reviewedAt": r.get_opt_string("reviewed_at"),
        })).collect::<Vec<_>>(),
        "nationalIdVerifications": nid_rows.into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "nationalIdNumber": r.get_string("national_id_number"),
            "idKind": r.get_string("id_kind"),
            "status": r.get_string("status"),
            "decisionMode": r.get_string("decision_mode"),
            "summary": strip_biometric_percentage_text(&r.get_dec_string("summary")),
            "consentAcceptedAt": r.get_string("consent_accepted_at"),
            "photoDeletedAt": r.get_opt_string("photo_deleted_at"),
            "photoDeletionReason": r.get_opt_string("photo_deletion_reason"),
            "reviewNote": r.get_dec_string("review_note"),
            "createdAt": r.get_string("created_at"),
            "reviewedAt": r.get_opt_string("reviewed_at"),
            "completedAt": r.get_opt_string("completed_at"),
        })).collect::<Vec<_>>(),
        "faceVerifications": face_verifs.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "purpose": r.get_string("purpose"),
            "status": r.get_string("status"),
            "method": r.get_string("method"),
            "summary": strip_biometric_percentage_text(&r.get_dec_string("summary")),
            "reviewNote": r.get_dec_string("review_note"),
            "createdAt": r.get_string("created_at"),
            "reviewedAt": r.get_opt_string("reviewed_at"),
            "completedAt": r.get_opt_string("completed_at"),
        })).collect::<Vec<_>>(),
        "dataExportRequests": export_history.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "status": r.get_string("status"),
            "reason": r.get_dec_string("reason"),
            "reviewNote": r.get_dec_string("review_note"),
            "createdAt": r.get_string("created_at"),
            "reviewedAt": r.get_opt_string("reviewed_at"),
            "downloadedAt": r.get_opt_string("downloaded_at"),
            "downloadCount": r.get_i64("download_count"),
        })).collect::<Vec<_>>(),
        "departmentDataAccessLogs": dept_access.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "departmentName": r.get_string("department_name"),
            "departmentShortCode": r.get_string("department_short_code"),
            "scope": r.get_string("scope"),
            "purpose": r.get_string("purpose"),
            "reason": r.get_dec_string("reason"),
            "status": r.get_string("status"),
            "decisionMode": r.get_string("decision_mode"),
            "createdAt": r.get_string("created_at"),
            "expiresAt": r.get_string("expires_at"),
            "revokedAt": r.get_opt_string("revoked_at"),
            "accessCount": r.get_i64("access_count"),
        })).collect::<Vec<_>>(),
        "eventRsvps": rsvps.unwrap_or_default().into_iter().map(|r| json!({
            "eventId": r.get_i64("event_id"),
            "title": r.get_dec_string("title"),
            "eventDate": r.get_string("event_date"),
            "location": r.get_dec_string("location"),
            "rsvpAt": r.get_string("rsvp_at"),
        })).collect::<Vec<_>>(),
        "messages": msg_rows.into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "channelId": r.get_i64("channel_id"),
            "channelName": r.get_string("channel_name"),
            "channelSlug": r.get_string("channel_slug"),
            "senderId": r.get_i64("sender_id"),
            "citizenId": r.get_opt_i64("citizen_id"),
            "content": r.get_dec_string("content"),
            "attachmentType": r.get_opt_string("attachment_type"),
            "attachmentName": r.get_dec_opt_string("attachment_name"),
            "attachmentSize": r.get_opt_i64("attachment_size"),
            "status": r.get_string("status"),
            "createdAt": r.get_string("created_at"),
            "editedAt": r.get_opt_string("edited_at"),
        })).collect::<Vec<_>>(),
        "uploadedAttachmentsMetadata": user_media.unwrap_or_default().into_iter().map(|r| json!({
            "id": r.get_i64("id"),
            "messageId": r.get_i64("message_id"),
            "mediaKind": r.get_string("media_kind"),
            "originalName": r.get_dec_string("original_name"),
            "mimeType": r.get_string("mime_type"),
            "sizeBytes": r.get_i64("size_bytes"),
            "createdAt": r.get_string("created_at"),
        })).collect::<Vec<_>>(),
    });

    let mut resp = (StatusCode::OK, Json(payload)).into_response();
    resp.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    resp.headers_mut().insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"huduma-hub-personal-data.json\""),
    );
    Ok(resp)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePasswordBody {
    pub current_password: Option<String>,
    pub new_password: Option<String>,
}

pub async fn change_password(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<ChangePasswordBody>,
) -> AppResult<Json<Value>> {
    if auth.user.role == "manager" {
        let p = &auth.user.permissions;
        let has_any = p.can_participate_in_chat
            || p.can_moderate_messages
            || p.can_manage_departments
            || p.can_manage_chatrooms
            || p.can_manage_events
            || p.can_send_broadcasts
            || p.can_manage_users
            || p.can_manage_settings;
        if !has_any {
            return Err(AppError::forbidden(
                "Read-only monitor accounts cannot modify security settings.",
            ));
        }
    }

    let current_pw = body.current_password.as_deref().unwrap_or("");
    let new_pw = body.new_password.as_deref().unwrap_or("");
    if current_pw.is_empty() || new_pw.is_empty() {
        return Err(AppError::bad_request(
            "Current password and a new password are required.",
        ));
    }
    if let Err(err) = evaluate_password_strength(new_pw) {
        return Err(AppError::bad_request(err));
    }

    let row = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found."))?;

    if !verify_password(current_pw, &row.password_hash) {
        return Err(AppError::unauthorized("Current password is incorrect."));
    }

    let next_hash = hash_password(new_pw).map_err(|e| AppError::internal(e.to_string()))?;
    state
        .db
        .execute(
            "UPDATE users SET password_hash = $1 WHERE id = $2",
            &[DbVal::Text(next_hash), DbVal::Int(auth.user.id)],
        )
        .await?;

    Ok(Json(json!({
        "ok": true,
        "message": "Password updated successfully."
    })))
}

pub async fn cancel_phone_change_request(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    if id <= 0 {
        return Err(AppError::bad_request("Invalid request ID"));
    }
    let Some(existing) = state
        .db
        .query_one_opt(
            "SELECT id, user_id, status FROM phone_change_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
    else {
        return Err(AppError::not_found("Phone change request not found."));
    };
    if existing.get_i64("user_id") != auth.user.id {
        return Err(AppError::not_found("Phone change request not found."));
    }
    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request(
            "Only pending requests can be cancelled.",
        ));
    }
    state
        .db
        .execute(
            "DELETE FROM phone_change_requests WHERE id = $1",
            &[DbVal::Int(id)],
        )
        .await?;
    state.ws.broadcast_phone_change_updated(auth.user.id);
    Ok(Json(json!({ "ok": true })))
}

pub async fn cancel_national_id_request(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: MaybeConnectInfo,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    if id <= 0 {
        return Err(AppError::bad_request("Invalid verification request ID"));
    }
    let Some(existing) = state
        .db
        .query_one_opt(
            "SELECT * FROM national_id_verifications WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
    else {
        return Err(AppError::not_found(
            "National ID verification request not found.",
        ));
    };
    if existing.get_i64("user_id") != auth.user.id {
        return Err(AppError::not_found(
            "National ID verification request not found.",
        ));
    }
    if existing.get_string("status") != "pending_review" {
        return Err(AppError::bad_request(
            "Only pending review requests can be cancelled.",
        ));
    }

    let id_card_url = existing.get_opt_string("id_card_image_url");
    let selfie_url = existing.get_opt_string("selfie_snapshot_url");
    delete_id_doc_files(
        &state.storage,
        &[id_card_url.as_deref(), selfie_url.as_deref()],
    )
    .await;

    let now = now_iso();
    let photo_deleted_at = existing
        .get_opt_string("photo_deleted_at")
        .unwrap_or_else(|| now.clone());

    state
        .db
        .execute(
            "UPDATE national_id_verifications
             SET status = 'cancelled',
                 decision_mode = 'cancelled',
                 id_card_image_url = NULL,
                 selfie_snapshot_url = NULL,
                 photo_deleted_at = $1,
                 photo_deletion_reason = 'cancelled',
                 completed_at = $2
             WHERE id = $3",
            &[DbVal::Text(photo_deleted_at), DbVal::Text(now), DbVal::Int(id)],
        )
        .await?;

    state
        .db
        .execute(
            "UPDATE users SET national_id_status = 'unverified' WHERE id = $1 AND national_id_status = 'pending_review'",
            &[DbVal::Int(auth.user.id)],
        )
        .await?;

    state.auth.invalidate_auth_user_cache(Some(auth.user.id));
    state.ws.broadcast_national_id_updated(auth.user.id);

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(auth.user.id),
        "erasure",
        "national_id_request_cancelled",
        &format!(
            "Cancelled pending National ID submission #{} and erased its encrypted photos.",
            id
        ),
        &ip,
    )
    .await;

    let updated = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(auth.user.id)],
        )
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Account not found."))?;
    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_u = user_row_to_auth_user(&updated, primary_admin_id);

    Ok(Json(json!({
        "ok": true,
        "user": serialize_user(&auth_u)
    })))
}
