use axum::{
    extract::{ConnectInfo, Multipart, Path, Query, Request, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::net::SocketAddr;

use crate::auth::{
    is_user_account_locked, record_compliance_audit, serialize_user, user_row_to_auth_user,
    AuthContext,
};
use crate::config::APP_VERSION;
use crate::crypto::{decrypt_text, encrypt_text, hash_password, random_hex};
use crate::db::{
    helpers::{
        build_in_clause_i64, cleanup_user_face_files, cleanup_user_id_doc_files,
        delete_old_avatar_file, delete_old_logo_file, find_duplicate_user,
        find_user_by_identifier, get_branding_payload, get_department_signup_policy,
        get_dept_room_type, get_face_auth_enabled, get_face_verification_mode,
        get_message_media_limit_mb, get_theme_payload, has_full_citizen_data_access,
        hydrate_messages, now_iso, pick_avatar_color, row_to_department_data_access_request,
        row_to_face_verification, row_to_national_id_verification, serialize_channel,
        serialize_national_id_verification, unlink_media_for_message,
    },
    models::UserRow,
    row_to_department, row_to_message, row_to_user, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::notifications::{
    get_web_push_admin_status, init_web_push, is_email_configured, is_valid_vapid_subject,
    is_web_push_configured, reset_notification_transporter, send_email_notification,
    send_push_to_users,
};
use crate::rate_limit::extract_client_ip;
use crate::routes::multipart_util::{
    json_bool, json_i64, json_str, parse_multipart, parse_multipart_or_json,
    validate_and_store_image,
};
use crate::state::AppState;
use crate::storage::StorageCategory;
use crate::updater::UpdaterService;
use crate::validation::{
    derive_department_short_code, escape_html, evaluate_password_strength,
    format_kenyan_id_kind, is_valid_email, is_valid_hex_color, mask_pii_value, parse_permissions,
    permission_label, serialize_permissions, slugify, strip_biometric_percentage_text,
    validate_kenyan_national_id, validate_kenyan_phone, validate_kenyan_support_phone,
    ManagerPermissions,
};

fn client_ip_from(headers: &HeaderMap, remote: Option<ConnectInfo<SocketAddr>>) -> String {
    let r = remote.map(|c| c.0.ip().to_string());
    extract_client_ip(headers, r.as_deref())
}

fn require_monitor_access(auth: &AuthContext) -> AppResult<()> {
    if !auth.user.is_admin_or_manager() {
        return Err(AppError::forbidden(
            "Administrator or Centre Manager access required.",
        ));
    }
    Ok(())
}

fn require_right(auth: &AuthContext, key: &str) -> AppResult<()> {
    require_monitor_access(auth)?;
    if !auth.user.has_right(key) {
        return Err(AppError::forbidden(format!(
            "Your manager account does not have \"{}\" permission.",
            permission_label(key)
        )));
    }
    Ok(())
}

fn apply_permissions_patch(mut base: ManagerPermissions, patch: &Value) -> ManagerPermissions {
    if let Some(obj) = patch.as_object() {
        if let Some(v) = obj.get("canParticipateInChat").and_then(|x| x.as_bool()) {
            base.can_participate_in_chat = v;
        }
        if let Some(v) = obj.get("canModerateMessages").and_then(|x| x.as_bool()) {
            base.can_moderate_messages = v;
        }
        if let Some(v) = obj.get("canManageDepartments").and_then(|x| x.as_bool()) {
            base.can_manage_departments = v;
        }
        if let Some(v) = obj.get("canManageChatrooms").and_then(|x| x.as_bool()) {
            base.can_manage_chatrooms = v;
        }
        if let Some(v) = obj.get("canManageEvents").and_then(|x| x.as_bool()) {
            base.can_manage_events = v;
        }
        if let Some(v) = obj.get("canSendBroadcasts").and_then(|x| x.as_bool()) {
            base.can_send_broadcasts = v;
        }
        if let Some(v) = obj.get("canManageUsers").and_then(|x| x.as_bool()) {
            base.can_manage_users = v;
        }
        if let Some(v) = obj.get("canManageSettings").and_then(|x| x.as_bool()) {
            base.can_manage_settings = v;
        }
    }
    base
}

fn parse_member_ids_val(val: Option<&Value>) -> Vec<i64> {
    let mut out = Vec::new();
    let Some(v) = val else {
        return out;
    };
    if let Some(arr) = v.as_array() {
        for item in arr {
            if let Some(n) = item.as_i64() {
                if n > 0 {
                    out.push(n);
                }
            } else if let Some(s) = item.as_str() {
                if let Ok(n) = s.trim().parse::<i64>() {
                    if n > 0 {
                        out.push(n);
                    }
                }
            }
        }
    } else if let Some(s) = v.as_str() {
        let t = s.trim();
        if !t.is_empty() {
            if let Ok(parsed) = serde_json::from_str::<Vec<Value>>(t) {
                for item in parsed {
                    if let Some(n) = item.as_i64().or_else(|| {
                        item.as_str().and_then(|x| x.trim().parse::<i64>().ok())
                    }) {
                        if n > 0 {
                            out.push(n);
                        }
                    }
                }
            } else {
                for part in t.split(',') {
                    if let Ok(n) = part.trim().parse::<i64>() {
                        if n > 0 {
                            out.push(n);
                        }
                    }
                }
            }
        }
    }
    out
}

fn serialize_admin_user_row(
    u: &UserRow,
    primary_admin_id: Option<i64>,
    can_see_users: bool,
) -> Value {
    let phone = if can_see_users {
        u.phone.clone()
    } else {
        mask_pii_value(&u.phone, 2)
    };
    let national_id = if can_see_users {
        u.national_id.clone()
    } else {
        mask_pii_value(&u.national_id, 2)
    };
    json!({
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "phone": phone,
        "nationalId": national_id,
        "nationalIdStatus": u.national_id_status,
        "nationalIdKind": u.national_id_kind,
        "nationalIdVerifiedAt": u.national_id_verified_at,
        "nationalIdVerifiedMethod": u.national_id_verified_method,
        "location": u.location,
        "role": u.role,
        "departmentId": u.department_id,
        "permissions": parse_permissions(&u.permissions),
        "avatarColor": u.avatar_color,
        "avatarUrl": u.avatar_url,
        "faceReferenceUrl": u.face_reference_url,
        "emailNotifications": u.email_notifications,
        "pushNotifications": u.push_notifications,
        "isPrimaryAdmin": primary_admin_id.is_some_and(|pid| pid == u.id),
        "isBlocked": u.is_blocked,
        "isLocked": is_user_account_locked(u.locked_until.as_deref()),
        "lockedUntil": u.locked_until,
        "lockReason": u.lock_reason,
        "createdAt": u.created_at,
    })
}

pub async fn overview(State(state): State<AppState>, auth: AuthContext) -> AppResult<Json<Value>> {
    require_monitor_access(&auth)?;
    let caller = &auth.user;

    let dept_rows = state.db.query("SELECT * FROM departments", &[]).await?;
    let mut all_depts = Vec::with_capacity(dept_rows.len());
    let mut dept_map = HashMap::new();
    for r in dept_rows {
        let d = row_to_department(&r);
        dept_map.insert(d.id, d.clone());
        all_depts.push(d);
    }

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let user_rows = state
        .db
        .query("SELECT * FROM users ORDER BY id DESC", &[])
        .await?;
    let mut all_users = Vec::with_capacity(user_rows.len());
    let mut user_map = HashMap::new();
    for r in user_rows {
        let u = row_to_user(&r);
        user_map.insert(u.id, u.clone());
        all_users.push(u);
    }

    let room_member_rows = state.db.query("SELECT * FROM room_members", &[]).await?;
    let mut members_by_channel: HashMap<i64, Vec<Value>> = HashMap::new();
    let mut caller_custom_ids: HashSet<i64> = HashSet::new();
    for rm in room_member_rows {
        let cid = rm.get_i64("channel_id");
        let uid = rm.get_i64("user_id");
        let added_at = rm.get_string("created_at");
        if uid == caller.id {
            caller_custom_ids.insert(cid);
        }
        if let Some(mu) = user_map.get(&uid) {
            members_by_channel.entry(cid).or_default().push(json!({
                "id": mu.id,
                "name": mu.name,
                "email": mu.email,
                "phone": mu.phone,
                "role": mu.role,
                "avatarColor": mu.avatar_color,
                "avatarUrl": mu.avatar_url,
                "addedAt": added_at,
            }));
        }
    }

    let recent_msg_rows = state
        .db
        .query("SELECT * FROM messages ORDER BY id DESC LIMIT 250", &[])
        .await?;
    let all_msg_counts = state
        .db
        .query("SELECT channel_id, citizen_id, status FROM messages", &[])
        .await?;
    let all_joins = state
        .db
        .query("SELECT department_id, user_id FROM user_departments", &[])
        .await?;

    struct DeptStats {
        message_count: i64,
        client_ids: HashSet<i64>,
        open_clients: HashSet<i64>,
    }

    let mut dept_stats: HashMap<i64, DeptStats> = HashMap::new();
    for d in &all_depts {
        dept_stats.insert(
            d.id,
            DeptStats {
                message_count: 0,
                client_ids: HashSet::new(),
                open_clients: HashSet::new(),
            },
        );
    }
    for j in all_joins {
        let did = j.get_i64("department_id");
        let uid = j.get_i64("user_id");
        if let Some(ds) = dept_stats.get_mut(&did) {
            ds.client_ids.insert(uid);
        }
    }

    let total_messages_count = all_msg_counts.len() as i64;
    let mut open_inquiries_set: HashSet<String> = HashSet::new();
    let mut resolved_inquiries_set: HashSet<String> = HashSet::new();
    for m in &all_msg_counts {
        let ch_id = m.get_i64("channel_id");
        let cit_id = m.get_opt_i64("citizen_id");
        let status = m.get_string("status");
        if let Some(ds) = dept_stats.get_mut(&ch_id) {
            ds.message_count += 1;
            if let Some(cid) = cit_id {
                ds.client_ids.insert(cid);
            }
        }
        if let Some(cid) = cit_id {
            let key = format!("{}:{}", ch_id, cid);
            if status == "resolved" {
                resolved_inquiries_set.insert(key);
            } else {
                open_inquiries_set.insert(key);
                if let Some(ds) = dept_stats.get_mut(&ch_id) {
                    ds.open_clients.insert(cid);
                }
            }
        }
    }

    let can_see_users = caller.role == "admin" || caller.has_right("canManageUsers");
    let can_see_settings = caller.role == "admin" || caller.has_right("canManageSettings");
    let can_see_email_logs = can_see_settings || can_see_users;

    let enriched_departments: Vec<Value> = all_depts
        .iter()
        .filter(|d| get_dept_room_type(d) == "department")
        .map(|d| {
            let ds = dept_stats.get(&d.id);
            let mut val = serialize_channel(d);
            val["messageCount"] = json!(ds.map(|s| s.message_count).unwrap_or(0));
            val["clientCount"] = json!(ds.map(|s| s.client_ids.len()).unwrap_or(0));
            val["openInquiries"] = json!(ds.map(|s| s.open_clients.len()).unwrap_or(0));
            val
        })
        .collect();

    let mut custom_room_list: Vec<_> = all_depts
        .iter()
        .filter(|d| {
            let rt = get_dept_room_type(d);
            rt == "general" || rt == "custom"
        })
        .filter(|d| {
            caller.role == "admin"
                || caller.has_right("canManageChatrooms")
                || d.is_public
                || caller_custom_ids.contains(&d.id)
        })
        .collect();
    custom_room_list.sort_by(|a, b| match (a.is_general, b.is_general) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => b.id.cmp(&a.id),
    });

    let custom_chatrooms: Vec<Value> = custom_room_list
        .iter()
        .map(|d| {
            let ds = dept_stats.get(&d.id);
            let raw_members = members_by_channel.get(&d.id).cloned().unwrap_or_default();
            let members: Vec<Value> = raw_members
                .into_iter()
                .map(|mut m| {
                    if !can_see_users {
                        let p = m.get("phone").and_then(|v| v.as_str()).unwrap_or("");
                        m["phone"] = json!(mask_pii_value(p, 2));
                    }
                    m
                })
                .collect();
            let mut val = serialize_channel(d);
            val["messageCount"] = json!(ds.map(|s| s.message_count).unwrap_or(0));
            val["clientCount"] = json!(members.len());
            val["openInquiries"] = json!(0);
            val["memberCount"] = json!(members.len());
            val["members"] = json!(members);
            val
        })
        .collect();

    let push_subs_count = state
        .db
        .query_one_opt("SELECT count(*) AS cnt FROM push_subscriptions", &[])
        .await?
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);

    let recent_email_rows = state
        .db
        .query("SELECT * FROM email_logs ORDER BY id DESC LIMIT 50", &[])
        .await?;
    let recent_emails: Vec<Value> = recent_email_rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get_i64("id"),
                "recipientEmail": r.get_string("recipient_email"),
                "subject": r.get_string("subject"),
                "bodyPreview": r.get_string("body_preview"),
                "status": r.get_string("status"),
                "previewUrl": r.get_opt_string("preview_url"),
                "createdAt": r.get_string("created_at"),
            })
        })
        .collect();

    let emails_sent_count = state
        .db
        .query_one_opt("SELECT count(*) AS cnt FROM email_logs", &[])
        .await?
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);

    let communications: Vec<Value> = recent_msg_rows
        .iter()
        .map(row_to_message)
        .filter(|m| {
            let Some(dept) = dept_map.get(&m.channel_id) else {
                return false;
            };
            let rt = get_dept_room_type(dept);
            if rt == "custom" || (rt == "general" && !dept.is_public) {
                return caller.role == "admin"
                    || caller.has_right("canManageChatrooms")
                    || caller_custom_ids.contains(&dept.id);
            }
            true
        })
        .map(|m| {
            let dept = dept_map.get(&m.channel_id);
            let sender = user_map.get(&m.sender_id);
            let sender_dept = sender
                .filter(|s| s.role == "department")
                .and_then(|s| s.department_id)
                .and_then(|did| dept_map.get(&did));
            let citizen = m.citizen_id.and_then(|cid| user_map.get(&cid));
            let citizen_phone = citizen.map(|c| {
                if can_see_users {
                    c.phone.clone()
                } else {
                    mask_pii_value(&c.phone, 2)
                }
            });
            json!({
                "id": m.id,
                "channelId": m.channel_id,
                "channelSlug": dept.map(|d| d.slug.as_str()).unwrap_or("general"),
                "channelName": dept.map(|d| d.name.as_str()).unwrap_or("Unknown"),
                "channelCode": dept.map(|d| d.short_code.as_str()).unwrap_or("GEN"),
                "isGeneral": dept.map(|d| d.is_general).unwrap_or(false),
                "senderId": m.sender_id,
                "senderName": sender.map(|s| s.name.as_str()).unwrap_or("Unknown"),
                "senderRole": sender.map(|s| s.role.as_str()).unwrap_or("citizen"),
                "sendAsDepartment": m.send_as_department && sender_dept.is_some(),
                "senderDepartmentName": sender_dept.map(|d| d.name.clone()),
                "senderDepartmentShortCode": sender_dept.map(|d| d.short_code.clone()),
                "citizenId": m.citizen_id,
                "citizenName": citizen.map(|c| c.name.clone()),
                "citizenPhone": citizen_phone,
                "content": m.content,
                "attachmentName": m.attachment_name,
                "attachmentType": m.attachment_type,
                "attachmentUrl": m.attachment_url,
                "status": m.status,
                "createdAt": m.created_at,
            })
        })
        .collect();

    let raw_phone_reqs = state
        .db
        .query("SELECT * FROM phone_change_requests ORDER BY id DESC LIMIT 100", &[])
        .await?;
    let mut fv_ids: Vec<i64> = raw_phone_reqs
        .iter()
        .filter_map(|r| r.get_opt_i64("face_verification_id"))
        .collect();
    fv_ids.sort_unstable();
    fv_ids.dedup();
    let mut fv_map = HashMap::new();
    if !fv_ids.is_empty() {
        let (ph, vals) = build_in_clause_i64(&fv_ids, 1);
        let sql = format!("SELECT * FROM face_verifications WHERE id IN ({})", ph);
        if let Ok(fv_rows) = state.db.query(&sql, &vals).await {
            for r in fv_rows {
                let fv = row_to_face_verification(&r);
                fv_map.insert(fv.id, fv);
            }
        }
    }

    let pending_phone_changes = raw_phone_reqs
        .iter()
        .filter(|r| r.get_string("status") == "pending")
        .count();
    let enriched_phone_reqs: Vec<Value> = if can_see_users {
        raw_phone_reqs
            .into_iter()
            .map(|r| {
                let uid = r.get_i64("user_id");
                let rev_id = r.get_opt_i64("reviewed_by_id");
                let fv_id = r.get_opt_i64("face_verification_id");
                let requester = user_map.get(&uid);
                let reviewer = rev_id.and_then(|id| user_map.get(&id));
                let fv = fv_id.and_then(|id| fv_map.get(&id));
                json!({
                    "id": r.get_i64("id"),
                    "userId": uid,
                    "currentPhone": r.get_string("current_phone"),
                    "newPhone": r.get_string("new_phone"),
                    "reason": r.get_dec_string("reason"),
                    "status": r.get_string("status"),
                    "reviewedById": rev_id,
                    "reviewNote": r.get_dec_string("review_note"),
                    "faceVerificationId": fv_id,
                    "createdAt": r.get_string("created_at"),
                    "reviewedAt": r.get_opt_string("reviewed_at"),
                    "userName": requester.map(|u| u.name.as_str()).unwrap_or("Citizen"),
                    "userEmail": requester.map(|u| u.email.as_str()).unwrap_or(""),
                    "userNationalId": requester.map(|u| u.national_id.as_str()).unwrap_or(""),
                    "userAvatarColor": requester.map(|u| u.avatar_color.as_str()).unwrap_or("#059669"),
                    "userAvatarUrl": requester.and_then(|u| u.avatar_url.clone()),
                    "userHasFaceReference": requester.and_then(|u| u.face_reference_url.as_ref()).is_some(),
                    "userFaceReferenceUrl": requester.and_then(|u| u.face_reference_url.clone()),
                    "faceVerificationStatus": fv.map(|f| f.status.clone()),
                    "faceVerificationConfidence": fv.and_then(|f| f.confidence),
                    "faceVerificationSnapshotUrl": fv.and_then(|f| f.snapshot_url.clone()),
                    "faceVerificationSummary": fv.map(|f| f.summary.clone()),
                    "reviewerName": reviewer.map(|u| u.name.clone()),
                })
            })
            .collect()
    } else {
        Vec::new()
    };

    let raw_nid_rows = state
        .db
        .query(
            "SELECT * FROM national_id_verifications ORDER BY id DESC LIMIT 100",
            &[],
        )
        .await?;
    let nid_items: Vec<_> = raw_nid_rows
        .iter()
        .map(row_to_national_id_verification)
        .collect();
    let pending_nid_count = nid_items
        .iter()
        .filter(|r| r.status == "pending_review")
        .count();
    let enriched_nids: Vec<Value> = if can_see_users {
        nid_items
            .iter()
            .map(|r| {
                let owner = user_map.get(&r.user_id);
                let reviewer = r.reviewed_by_id.and_then(|id| user_map.get(&id));
                let mut obj = serialize_national_id_verification(
                    r,
                    true,
                    reviewer.map(|u| u.name.as_str()),
                );
                obj["userName"] = json!(owner.map(|u| u.name.as_str()).unwrap_or("Citizen"));
                obj["userEmail"] = json!(owner.map(|u| u.email.as_str()).unwrap_or(""));
                obj["userPhone"] = json!(owner.map(|u| u.phone.as_str()).unwrap_or(""));
                obj["userRole"] = json!(owner.map(|u| u.role.as_str()).unwrap_or("citizen"));
                obj["userAvatarColor"] =
                    json!(owner.map(|u| u.avatar_color.as_str()).unwrap_or("#059669"));
                obj["userAvatarUrl"] = json!(owner.and_then(|u| u.avatar_url.clone()));
                obj
            })
            .collect()
    } else {
        Vec::new()
    };

    let raw_export_rows = state
        .db
        .query(
            "SELECT * FROM data_export_requests ORDER BY id DESC LIMIT 100",
            &[],
        )
        .await?;
    let pending_data_exports = raw_export_rows
        .iter()
        .filter(|r| r.get_string("status") == "pending")
        .count();
    let enriched_exports: Vec<Value> = if can_see_users {
        raw_export_rows
            .into_iter()
            .map(|r| {
                let uid = r.get_i64("user_id");
                let rev_id = r.get_opt_i64("reviewed_by_id");
                let requester = user_map.get(&uid);
                let reviewer = rev_id.and_then(|id| user_map.get(&id));
                json!({
                    "id": r.get_i64("id"),
                    "userId": uid,
                    "reason": r.get_dec_string("reason"),
                    "status": r.get_string("status"),
                    "reviewedById": rev_id,
                    "reviewNote": r.get_dec_string("review_note"),
                    "createdAt": r.get_string("created_at"),
                    "reviewedAt": r.get_opt_string("reviewed_at"),
                    "downloadedAt": r.get_opt_string("downloaded_at"),
                    "downloadCount": r.get_i64("download_count"),
                    "userName": requester.map(|u| u.name.as_str()).unwrap_or("User"),
                    "userEmail": requester.map(|u| u.email.as_str()).unwrap_or(""),
                    "userRole": requester.map(|u| u.role.as_str()).unwrap_or("citizen"),
                    "userAvatarColor": requester.map(|u| u.avatar_color.as_str()).unwrap_or("#059669"),
                    "userAvatarUrl": requester.and_then(|u| u.avatar_url.clone()),
                    "reviewerName": reviewer.map(|u| u.name.clone()),
                })
            })
            .collect()
    } else {
        Vec::new()
    };

    let raw_dept_access = state
        .db
        .query(
            "SELECT * FROM department_data_access_requests ORDER BY id DESC LIMIT 120",
            &[],
        )
        .await?;
    let overview_now_iso = now_iso();
    let enriched_dept_access: Vec<Value> = if can_see_users {
        raw_dept_access
            .iter()
            .map(|row| {
                let r = row_to_department_data_access_request(row);
                let dept_row = dept_map.get(&r.channel_id);
                let officer = user_map.get(&r.requested_by_id);
                let citizen = user_map.get(&r.citizen_id);
                let revoker = r.revoked_by_id.and_then(|id| user_map.get(&id));
                let is_active =
                    r.status == "approved" && r.revoked_at.is_none() && r.expires_at > overview_now_iso;
                json!({
                    "id": r.id,
                    "channelId": r.channel_id,
                    "requestedById": r.requested_by_id,
                    "citizenId": r.citizen_id,
                    "scope": r.scope,
                    "purpose": r.purpose,
                    "reason": r.reason,
                    "status": r.status,
                    "decisionMode": r.decision_mode,
                    "decisionNote": r.decision_note,
                    "expiresAt": r.expires_at,
                    "revokedAt": r.revoked_at,
                    "revokedById": r.revoked_by_id,
                    "accessCount": r.access_count,
                    "lastAccessedAt": r.last_accessed_at,
                    "createdAt": r.created_at,
                    "channelSlug": dept_row.map(|d| d.slug.as_str()).unwrap_or(""),
                    "channelName": dept_row.map(|d| d.name.as_str()).unwrap_or("Department"),
                    "channelShortCode": dept_row.map(|d| d.short_code.as_str()).unwrap_or("DEPT"),
                    "requestedByName": officer.map(|u| u.name.clone()).unwrap_or_else(|| format!("Officer #{}", r.requested_by_id)),
                    "citizenName": citizen.map(|u| u.name.clone()).unwrap_or_else(|| format!("Citizen #{}", r.citizen_id)),
                    "citizenAvatarColor": citizen.map(|u| u.avatar_color.as_str()).unwrap_or("#0284C7"),
                    "citizenAvatarUrl": citizen.and_then(|u| u.avatar_url.clone()),
                    "revokedByName": revoker.map(|u| u.name.clone()),
                    "isActive": is_active,
                })
            })
            .collect()
    } else {
        Vec::new()
    };

    let (branding, signup_policy, max_media_mb) = tokio::join!(
        get_branding_payload(&state.db),
        get_department_signup_policy(&state.db),
        get_message_media_limit_mb(&state.db, &state.config),
    );
    let total_events = state
        .db
        .query_one_opt("SELECT count(*) AS cnt FROM centre_events", &[])
        .await?
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);

    let total_departments = all_depts
        .iter()
        .filter(|d| !d.is_general && get_dept_room_type(d) == "department" && d.is_approved)
        .count();
    let pending_departments = all_depts
        .iter()
        .filter(|d| !d.is_general && get_dept_room_type(d) == "department" && !d.is_approved)
        .count();

    let users_json: Vec<Value> = all_users
        .iter()
        .map(|u| serialize_admin_user_row(u, primary_admin_id, can_see_users))
        .collect();

    Ok(Json(json!({
        "branding": branding,
        "departmentSignupMode": signup_policy.mode,
        "departmentSignupCode": if can_see_settings { signup_policy.code } else { String::new() },
        "maxMessageMediaMb": max_media_mb,
        "kpis": {
            "totalMessages": total_messages_count,
            "openInquiries": open_inquiries_set.len(),
            "resolvedInquiries": resolved_inquiries_set.len(),
            "totalUsers": all_users.len(),
            "totalDepartments": total_departments,
            "totalCustomChatrooms": custom_chatrooms.len(),
            "totalEvents": total_events,
            "pendingDepartments": pending_departments,
            "pendingPhoneChanges": pending_phone_changes,
            "pendingNationalIdVerifications": pending_nid_count,
            "pendingDataExports": pending_data_exports,
            "emailsSent": emails_sent_count,
            "pushSubscribers": push_subs_count,
            "onlineNow": state.ws.get_online_user_ids().len(),
        },
        "communications": communications,
        "users": users_json,
        "departments": enriched_departments,
        "customChatrooms": custom_chatrooms,
        "phoneChangeRequests": enriched_phone_reqs,
        "nationalIdVerifications": enriched_nids,
        "dataExportRequests": enriched_exports,
        "departmentDataAccessRequests": enriched_dept_access,
        "emailLogs": if can_see_email_logs { recent_emails } else { Vec::new() },
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeptSignupBody {
    pub mode: Option<String>,
    pub signup_code: Option<String>,
}

pub async fn update_department_signup(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<DeptSignupBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let raw_mode = body.mode.unwrap_or_default().trim().to_string();
    if !matches!(raw_mode.as_str(), "open" | "restricted" | "disabled") {
        return Err(AppError::bad_request(
            "Department signup mode must be open, restricted, or disabled.",
        ));
    }

    let mut next_code = body.signup_code.as_deref().unwrap_or("").trim().to_string();
    if raw_mode == "restricted" {
        if next_code.is_empty() {
            let existing = get_department_signup_policy(&state.db).await;
            next_code = if existing.code.is_empty() {
                format!("HUDUMA-{}", random_hex(3).to_uppercase())
            } else {
                existing.code
            };
        }
        if next_code.len() < 4 || next_code.len() > 40 {
            return Err(AppError::bad_request(
                "Authorization code must be between 4 and 40 characters.",
            ));
        }
        state
            .db
            .set_app_config_value("department_signup_code", &next_code)
            .await?;
    } else if body.signup_code.is_some() {
        state
            .db
            .set_app_config_value("department_signup_code", &next_code)
            .await?;
    }

    state
        .db
        .set_app_config_value("department_signup_mode", &raw_mode)
        .await?;
    let updated = get_department_signup_policy(&state.db).await;
    Ok(Json(json!({
        "departmentSignupMode": updated.mode,
        "departmentSignupCode": updated.code,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaLimitBody {
    pub max_message_media_mb: Option<Value>,
}

pub async fn update_media_limit(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<MediaLimitBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let max_limit = state.config.max_upload_limit_mb;
    let parsed = match body.max_message_media_mb {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(s)) => s.trim().parse::<i64>().ok(),
        _ => None,
    };
    let Some(val) = parsed.filter(|n| (2..=max_limit).contains(n)) else {
        return Err(AppError::bad_request(format!(
            "Media upload limit must be a whole number between 2 and {} MB.",
            max_limit
        )));
    };
    state
        .db
        .set_app_config_value("max_message_media_mb", &val.to_string())
        .await?;
    state.ws.broadcast_config_updated();
    Ok(Json(json!({ "maxMessageMediaMb": val })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCentreBody {
    pub center_name: Option<String>,
    pub center_location: Option<String>,
    pub support_email: Option<String>,
    pub support_phone: Option<String>,
    pub center_description: Option<String>,
    pub service_hours: Option<String>,
}

pub async fn update_centre(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<UpdateCentreBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let existing_location = cfg
        .get("center_location")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();

    if let Some(ref loc) = body.center_location {
        let next_loc: String = loc.trim().chars().take(160).collect();
        if !existing_location.is_empty() && next_loc != existing_location {
            return Err(AppError::forbidden(
                "Huduma Centre location is locked once set and cannot be changed.",
            ));
        }
        if existing_location.is_empty() && !next_loc.is_empty() {
            state
                .db
                .set_app_config_value("center_location", &next_loc)
                .await?;
        }
    }
    if let Some(ref name) = body.center_name {
        let clean: String = name.trim().chars().take(120).collect();
        if !clean.is_empty() {
            state.db.set_app_config_value("center_name", &clean).await?;
        }
    }
    if let Some(ref email) = body.support_email {
        let clean = email.trim().to_lowercase();
        if !clean.is_empty() && !clean.contains('@') {
            return Err(AppError::bad_request(
                "Enter a valid official support email.",
            ));
        }
        state
            .db
            .set_app_config_value("support_email", &clean)
            .await?;
    }
    if let Some(ref phone) = body.support_phone {
        let raw_phone = phone.trim();
        if raw_phone.is_empty() {
            state.db.set_app_config_value("support_phone", "").await?;
        } else {
            let norm = validate_kenyan_support_phone(raw_phone).map_err(AppError::bad_request)?;
            state
                .db
                .set_app_config_value("support_phone", &norm)
                .await?;
        }
    }
    if let Some(ref desc) = body.center_description {
        let clean: String = desc.trim().chars().take(400).collect();
        state
            .db
            .set_app_config_value("center_description", &clean)
            .await?;
    }
    if let Some(ref hours) = body.service_hours {
        let clean: String = hours.trim().chars().take(120).collect();
        state
            .db
            .set_app_config_value("center_service_hours", &clean)
            .await?;
    }

    state.ws.broadcast_config_updated();
    Ok(Json(json!({
        "branding": get_branding_payload(&state.db).await
    })))
}

pub async fn upload_centre_logo(
    State(state): State<AppState>,
    auth: AuthContext,
    mp: Multipart,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let parsed = parse_multipart(mp, 5 * 1024 * 1024, 1).await?;
    let file = parsed
        .first_file(&["logo"])
        .or_else(|| parsed.files.first())
        .ok_or_else(|| AppError::bad_request("Please provide a logo image file to upload."))?;

    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let prev = cfg.get("app_logo_url").cloned().filter(|s| !s.is_empty());

    let new_logo_url = validate_and_store_image(
        &state.storage,
        StorageCategory::Logos,
        "/api/logos",
        file,
        5 * 1024 * 1024,
    )
    .await?;

    if let Some(ref p) = prev {
        if p != &new_logo_url {
            delete_old_logo_file(&state.storage, Some(p.as_str())).await;
        }
    }
    state
        .db
        .set_app_config_value("app_logo_url", &new_logo_url)
        .await?;

    if let Some(general) = state.db.get_department_by_slug("general").await? {
        state
            .db
            .execute(
                "UPDATE departments SET logo_url = $1 WHERE id = $2",
                &[DbVal::OptText(Some(new_logo_url.clone())), DbVal::Int(general.id)],
            )
            .await?;
        state.ws.broadcast_department_updated(general.id);
    }

    state.ws.broadcast_config_updated();
    Ok(Json(json!({
        "branding": get_branding_payload(&state.db).await,
        "logoUrl": new_logo_url,
    })))
}

pub async fn delete_centre_logo(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    if let Some(prev) = cfg.get("app_logo_url").filter(|s| !s.is_empty()) {
        delete_old_logo_file(&state.storage, Some(prev.as_str())).await;
        state.db.set_app_config_value("app_logo_url", "").await?;
    }
    if let Some(general) = state.db.get_department_by_slug("general").await? {
        state
            .db
            .execute(
                "UPDATE departments SET logo_url = NULL WHERE id = $1",
                &[DbVal::Int(general.id)],
            )
            .await?;
        state.ws.broadcast_department_updated(general.id);
    }
    state.ws.broadcast_config_updated();
    Ok(Json(json!({
        "branding": get_branding_payload(&state.db).await,
        "logoUrl": Value::Null,
    })))
}

pub async fn upload_hero_image(
    State(state): State<AppState>,
    auth: AuthContext,
    mp: Multipart,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let parsed = parse_multipart(mp, 5 * 1024 * 1024, 1).await?;
    let file = parsed
        .first_file(&["hero"])
        .or_else(|| parsed.files.first())
        .ok_or_else(|| AppError::bad_request("Please provide an image file to upload."))?;

    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let prev = cfg
        .get("center_hero_image_url")
        .cloned()
        .filter(|s| !s.is_empty());

    let new_hero_url = validate_and_store_image(
        &state.storage,
        StorageCategory::Logos,
        "/api/logos",
        file,
        5 * 1024 * 1024,
    )
    .await?;

    if let Some(ref p) = prev {
        if p != &new_hero_url {
            delete_old_logo_file(&state.storage, Some(p.as_str())).await;
        }
    }
    state
        .db
        .set_app_config_value("center_hero_image_url", &new_hero_url)
        .await?;

    Ok(Json(json!({
        "branding": get_branding_payload(&state.db).await,
        "heroImageUrl": new_hero_url,
    })))
}

pub async fn delete_hero_image(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    if let Some(prev) = cfg.get("center_hero_image_url").filter(|s| !s.is_empty()) {
        delete_old_logo_file(&state.storage, Some(prev.as_str())).await;
        state
            .db
            .set_app_config_value("center_hero_image_url", "")
            .await?;
    }
    Ok(Json(json!({
        "branding": get_branding_payload(&state.db).await,
        "heroImageUrl": Value::Null,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewNoteBody {
    pub review_note: Option<String>,
}

pub async fn approve_phone_change(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid request ID"));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM phone_change_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Phone change request not found."))?;

    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request(
            "This phone change request has already been reviewed.",
        ));
    }

    let user_id = existing.get_i64("user_id");
    let new_phone = existing.get_string("new_phone");
    let target_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(user_id)])
        .await?
        .ok_or_else(|| AppError::not_found("Citizen account no longer exists."))?;
    let target_user = row_to_user(&target_row);

    if let Some(dup) = find_duplicate_user(&state.db, "", &new_phone, "", Some(user_id)).await {
        return Err(AppError::conflict(format!(
            "Cannot approve: an account with this {} already exists.",
            dup
        )));
    }

    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();

    state
        .db
        .execute(
            "UPDATE users SET phone = $1 WHERE id = $2",
            &[DbVal::Text(new_phone.clone()), DbVal::Int(user_id)],
        )
        .await?;

    let updated = state
        .db
        .query_one_opt(
            "UPDATE phone_change_requests SET status = 'approved', reviewed_by_id = $1, review_note = $2, reviewed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update phone change request"))?;

    state.auth.invalidate_auth_user_cache(Some(user_id));
    state.ws.broadcast_phone_change_updated(user_id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(user_id),
        "governance",
        "phone_change_approved",
        &format!(
            "Approved locked phone update request #{} for account #{}.",
            id, user_id
        ),
        &ip,
    )
    .await;

    let branding = get_branding_payload(&state.db).await;
    if target_user.email_notifications {
        let db_c = state.db.clone();
        let to = target_user.email.clone();
        let name = target_user.name.clone();
        let app_name = branding.app_name;
        let np = new_phone.clone();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] Phone number change approved", app_name),
                &format!(
                    "Hello {}, your request to update your phone number to {} has been approved by the Huduma Centre Administrator.",
                    name, np
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>Your request to change your phone number to <code>{}</code> has been approved by your Huduma Centre Administrator.</p>",
                    escape_html(&name),
                    escape_html(&np)
                ),
            )
            .await;
        });
    }

    Ok(Json(json!({
        "ok": true,
        "request": {
            "id": updated.get_i64("id"),
            "userId": updated.get_i64("user_id"),
            "currentPhone": updated.get_string("current_phone"),
            "newPhone": updated.get_string("new_phone"),
            "reason": updated.get_dec_string("reason"),
            "status": updated.get_string("status"),
            "reviewedById": updated.get_opt_i64("reviewed_by_id"),
            "reviewNote": updated.get_dec_string("review_note"),
            "faceVerificationId": updated.get_opt_i64("face_verification_id"),
            "createdAt": updated.get_string("created_at"),
            "reviewedAt": updated.get_opt_string("reviewed_at"),
        }
    })))
}

pub async fn deny_phone_change(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid request ID"));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM phone_change_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Phone change request not found."))?;

    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request(
            "This phone change request has already been reviewed.",
        ));
    }

    let user_id = existing.get_i64("user_id");
    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();

    let updated = state
        .db
        .query_one_opt(
            "UPDATE phone_change_requests SET status = 'rejected', reviewed_by_id = $1, review_note = $2, reviewed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update phone change request"))?;

    state.ws.broadcast_phone_change_updated(user_id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(user_id),
        "governance",
        "phone_change_denied",
        &format!(
            "Denied phone update request #{} for account #{}.",
            id, user_id
        ),
        &ip,
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "request": {
            "id": updated.get_i64("id"),
            "userId": updated.get_i64("user_id"),
            "currentPhone": updated.get_string("current_phone"),
            "newPhone": updated.get_string("new_phone"),
            "reason": updated.get_dec_string("reason"),
            "status": updated.get_string("status"),
            "reviewedById": updated.get_opt_i64("reviewed_by_id"),
            "reviewNote": updated.get_dec_string("review_note"),
            "faceVerificationId": updated.get_opt_i64("face_verification_id"),
            "createdAt": updated.get_string("created_at"),
            "reviewedAt": updated.get_opt_string("reviewed_at"),
        }
    })))
}

pub async fn approve_national_id(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid verification ID"));
    }

    let existing_row = state
        .db
        .query_one_opt(
            "SELECT * FROM national_id_verifications WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("National ID verification request not found."))?;
    let existing = row_to_national_id_verification(&existing_row);

    if existing.status != "pending_review" {
        return Err(AppError::bad_request(
            "Only pending National ID submissions can be approved.",
        ));
    }

    let target_row = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(existing.user_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("User account no longer exists."))?;
    let target_user = row_to_user(&target_row);

    if let Some(dup) = find_duplicate_user(
        &state.db,
        "",
        "",
        &existing.national_id_number,
        Some(existing.user_id),
    )
    .await
    {
        return Err(AppError::conflict(format!(
            "Cannot approve: an account with this {} already exists.",
            dup
        )));
    }

    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();
    let card_url = existing
        .id_card_image_url
        .clone()
        .or_else(|| target_user.national_id_card_url.clone());

    state
        .db
        .execute(
            "UPDATE users SET national_id = $1, national_id_kind = $2, national_id_status = 'verified', national_id_verified_at = $3, national_id_verified_method = 'admin_review', national_id_card_url = $4 WHERE id = $5",
            &[
                DbVal::Text(existing.national_id_number.clone()),
                DbVal::Text(existing.id_kind.clone()),
                DbVal::OptText(Some(now.clone())),
                DbVal::OptText(card_url),
                DbVal::Int(existing.user_id),
            ],
        )
        .await?;

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE national_id_verifications SET status = 'verified', decision_mode = 'admin_approved', reviewed_by_id = $1, review_note = $2, reviewed_at = $3, completed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update National ID verification"))?;
    let updated = row_to_national_id_verification(&updated_row);

    state.auth.invalidate_auth_user_cache(Some(existing.user_id));
    state.ws.broadcast_national_id_updated(existing.user_id);

    let kind_label = format_kenyan_id_kind(&existing.id_kind);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(existing.user_id),
        "identity_access",
        "national_id_approved",
        &format!(
            "Approved {} verification #{} for account #{}.",
            kind_label, id, existing.user_id
        ),
        &ip,
    )
    .await;

    let branding = get_branding_payload(&state.db).await;
    if target_user.email_notifications {
        let db_c = state.db.clone();
        let to = target_user.email.clone();
        let name = target_user.name.clone();
        let app_name = branding.app_name;
        let kl = kind_label.to_string();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] {} Verified", app_name, kl),
                &format!(
                    "Hello {}, your {} has been approved and verified. Your encrypted ID photos remain securely stored on your profile for future service activities and requests.",
                    name, kl
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>Your <strong>{}</strong> verification has been approved.</p><p>Your encrypted ID photos remain securely stored on your verified profile for future centre activities and requests.</p>",
                    escape_html(&name),
                    escape_html(&kl)
                ),
            )
            .await;
        });
    }

    Ok(Json(json!({
        "ok": true,
        "verification": serialize_national_id_verification(&updated, true, Some(&auth.user.name)),
    })))
}

pub async fn reject_national_id(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid verification ID"));
    }

    let existing_row = state
        .db
        .query_one_opt(
            "SELECT * FROM national_id_verifications WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("National ID verification request not found."))?;
    let existing = row_to_national_id_verification(&existing_row);

    if existing.status != "pending_review" {
        return Err(AppError::bad_request(
            "Only pending National ID submissions can be rejected.",
        ));
    }

    let target_user = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(existing.user_id)],
        )
        .await?
        .map(|r| row_to_user(&r));

    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();

    if let Some(ref tu) = target_user {
        if tu.national_id_status != "verified" {
            state
                .db
                .execute(
                    "UPDATE users SET national_id_status = 'rejected', national_id_verified_at = NULL, national_id_verified_method = NULL WHERE id = $1",
                    &[DbVal::Int(existing.user_id)],
                )
                .await?;
        }
    }

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE national_id_verifications SET status = 'rejected', decision_mode = 'admin_rejected', reviewed_by_id = $1, review_note = $2, reviewed_at = $3, completed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update National ID verification"))?;
    let updated = row_to_national_id_verification(&updated_row);

    state.auth.invalidate_auth_user_cache(Some(existing.user_id));
    state.ws.broadcast_national_id_updated(existing.user_id);

    let kind_label = format_kenyan_id_kind(&existing.id_kind);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(existing.user_id),
        "identity_access",
        "national_id_rejected",
        &format!(
            "Rejected {} verification #{} for account #{}.",
            kind_label, id, existing.user_id
        ),
        &ip,
    )
    .await;

    let branding = get_branding_payload(&state.db).await;
    if let Some(tu) = target_user {
        if tu.email_notifications {
            let db_c = state.db.clone();
            let to = tu.email.clone();
            let name = tu.name.clone();
            let app_name = branding.app_name;
            let kl = kind_label.to_string();
            let cn = clean_note.clone();
            tokio::spawn(async move {
                let text_note = if cn.is_empty() {
                    String::new()
                } else {
                    format!(" Note: {}", cn)
                };
                let html_note = if cn.is_empty() {
                    String::new()
                } else {
                    format!(" Note: <em>{}</em>", escape_html(&cn))
                };
                send_email_notification(
                    &db_c,
                    &to,
                    &format!("[{}] National ID Verification Update", app_name),
                    &format!(
                        "Hello {}, your {} verification could not be approved.{} You can submit a clearer front ID photo and live selfie in Settings.",
                        name, kl, text_note
                    ),
                    &format!(
                        "<p>Hello <strong>{}</strong>,</p><p>Your <strong>{}</strong> verification could not be approved.{}</p><p>You may retake a clearer front ID photo and live selfie in Settings.</p>",
                        escape_html(&name),
                        escape_html(&kl),
                        html_note
                    ),
                )
                .await;
            });
        }
    }

    Ok(Json(json!({
        "ok": true,
        "verification": serialize_national_id_verification(&updated, true, Some(&auth.user.name)),
    })))
}

pub async fn approve_data_export(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid data export request ID."));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM data_export_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Data export request not found."))?;
    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request(
            "This data export request has already been reviewed.",
        ));
    }

    let user_id = existing.get_i64("user_id");
    let target_row = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(user_id)])
        .await?
        .ok_or_else(|| AppError::not_found("Requester account no longer exists."))?;
    let target_user = row_to_user(&target_row);

    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();

    let updated = state
        .db
        .query_one_opt(
            "UPDATE data_export_requests SET status = 'approved', reviewed_by_id = $1, review_note = $2, reviewed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update data export request"))?;

    state.ws.broadcast_data_export_updated(user_id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(user_id),
        "data_export",
        "personal_data_export_approved",
        &format!(
            "Approved one-time personal data download request #{} for account #{}.",
            id, user_id
        ),
        &ip,
    )
    .await;

    let branding = get_branding_payload(&state.db).await;
    {
        let db_c = state.db.clone();
        let http_c = state.http.clone();
        let app_name = branding.app_name.clone();
        tokio::spawn(async move {
            send_push_to_users(
                &db_c,
                &http_c,
                &[user_id],
                &format!("{}: Data Download Approved", app_name),
                "Your request to download your personal data has been approved for a single download in Settings.",
                "/settings#privacy",
                None,
            )
            .await;
        });
    }
    if target_user.email_notifications {
        let db_c = state.db.clone();
        let to = target_user.email.clone();
        let name = target_user.name.clone();
        let app_name = branding.app_name;
        let cn = clean_note.clone();
        tokio::spawn(async move {
            let tn = if cn.is_empty() { String::new() } else { format!(" Note: {}", cn) };
            let hn = if cn.is_empty() { String::new() } else { format!(" Note: <em>{}</em>", escape_html(&cn)) };
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] Personal Data Download Approved", app_name),
                &format!(
                    "Hello {}, your request to download your personal data has been approved.{} Open Account Settings -> Data protection & privacy rights to download your copy once.",
                    name, tn
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>Your request to download your personal data has been <strong>approved</strong>.{}</p><p>Open <strong>Account Settings &rarr; Data protection &amp; privacy rights</strong> to download your archive once.</p>",
                    escape_html(&name),
                    hn
                ),
            )
            .await;
        });
    }

    Ok(Json(json!({
        "ok": true,
        "request": {
            "id": updated.get_i64("id"),
            "userId": updated.get_i64("user_id"),
            "reason": updated.get_dec_string("reason"),
            "status": updated.get_string("status"),
            "reviewedById": updated.get_opt_i64("reviewed_by_id"),
            "reviewNote": updated.get_dec_string("review_note"),
            "createdAt": updated.get_string("created_at"),
            "reviewedAt": updated.get_opt_string("reviewed_at"),
            "downloadedAt": updated.get_opt_string("downloaded_at"),
            "downloadCount": updated.get_i64("download_count"),
        }
    })))
}

pub async fn reject_data_export(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
    body: Option<Json<ReviewNoteBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid data export request ID."));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM data_export_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Data export request not found."))?;
    if existing.get_string("status") != "pending" {
        return Err(AppError::bad_request(
            "This data export request has already been reviewed.",
        ));
    }

    let user_id = existing.get_i64("user_id");
    let target_user = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(user_id)])
        .await?
        .map(|r| row_to_user(&r));

    let now = now_iso();
    let clean_note: String = body
        .and_then(|b| b.0.review_note)
        .unwrap_or_default()
        .trim()
        .chars()
        .take(240)
        .collect();

    let updated = state
        .db
        .query_one_opt(
            "UPDATE data_export_requests SET status = 'rejected', reviewed_by_id = $1, review_note = $2, reviewed_at = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(now),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update data export request"))?;

    state.ws.broadcast_data_export_updated(user_id);
    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(user_id),
        "data_export",
        "personal_data_export_rejected",
        &format!(
            "Declined personal data download request #{} for account #{}.",
            id, user_id
        ),
        &ip,
    )
    .await;

    let branding = get_branding_payload(&state.db).await;
    if let Some(tu) = target_user {
        let db_c = state.db.clone();
        let http_c = state.http.clone();
        let app_name = branding.app_name.clone();
        let cn = clean_note.clone();
        tokio::spawn(async move {
            let push_body = if cn.is_empty() {
                "Your personal data download request was declined by centre administration.".to_string()
            } else {
                format!("Your data download request was declined: {}", cn)
            };
            send_push_to_users(
                &db_c,
                &http_c,
                &[user_id],
                &format!("{}: Data Download Request Update", app_name),
                &push_body,
                "/settings#privacy",
                None,
            )
            .await;
        });
        if tu.email_notifications {
            let db_e = state.db.clone();
            let to = tu.email.clone();
            let name = tu.name.clone();
            let app_name = branding.app_name;
            tokio::spawn(async move {
                let tn = if clean_note.is_empty() { String::new() } else { format!(" Note: {}", clean_note) };
                let hn = if clean_note.is_empty() { String::new() } else { format!(" Note: <em>{}</em>", escape_html(&clean_note)) };
                send_email_notification(
                    &db_e,
                    &to,
                    &format!("[{}] Personal Data Download Request Update", app_name),
                    &format!("Hello {}, your personal data download request was declined.{}", name, tn),
                    &format!(
                        "<p>Hello <strong>{}</strong>,</p><p>Your personal data download request was declined by centre administration.{}</p>",
                        escape_html(&name),
                        hn
                    ),
                )
                .await;
            });
        }
    }

    Ok(Json(json!({
        "ok": true,
        "request": {
            "id": updated.get_i64("id"),
            "userId": updated.get_i64("user_id"),
            "reason": updated.get_dec_string("reason"),
            "status": updated.get_string("status"),
            "reviewedById": updated.get_opt_i64("reviewed_by_id"),
            "reviewNote": updated.get_dec_string("review_note"),
            "createdAt": updated.get_string("created_at"),
            "reviewedAt": updated.get_opt_string("reviewed_at"),
            "downloadedAt": updated.get_opt_string("downloaded_at"),
            "downloadCount": updated.get_i64("download_count"),
        }
    })))
}

pub async fn revoke_department_data_access(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    if id <= 0 {
        return Err(AppError::bad_request(
            "Invalid department access request ID.",
        ));
    }

    let row = state
        .db
        .query_one_opt(
            "SELECT * FROM department_data_access_requests WHERE id = $1 LIMIT 1",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Department data access record not found."))?;
    let existing = row_to_department_data_access_request(&row);

    if existing.status != "approved" || existing.revoked_at.is_some() {
        return Ok(Json(json!({ "ok": true, "request": existing })));
    }

    let now_iso_s = now_iso();
    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE department_data_access_requests SET status = 'revoked', revoked_at = $1, revoked_by_id = $2 WHERE id = $3 RETURNING *",
            &[
                DbVal::OptText(Some(now_iso_s)),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to revoke access grant"))?;
    let updated = row_to_department_data_access_request(&updated_row);

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(existing.citizen_id),
        "identity_access",
        "department_data_access_revoked",
        &format!(
            "Admin/Manager {} revoked department data access grant #{} ({}) on account #{}.",
            auth.user.name, id, existing.scope, existing.citizen_id
        ),
        &ip,
    )
    .await;

    state
        .ws
        .broadcast_dept_data_access_updated(existing.channel_id, existing.citizen_id, Some(id));

    Ok(Json(json!({ "ok": true, "request": updated })))
}

#[derive(Deserialize)]
pub struct LookupUserQuery {
    pub identifier: Option<String>,
}

pub async fn lookup_user(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(query): Query<LookupUserQuery>,
) -> AppResult<Json<Value>> {
    let user = &auth.user;
    if user.role != "admin"
        && user.role != "department"
        && !user.has_right("canManageDepartments")
        && !user.has_right("canManageUsers")
    {
        return Err(AppError::forbidden(
            "Only administrators, authorized managers, or department officers can look up accounts.",
        ));
    }

    let ident = query.identifier.as_deref().unwrap_or("").trim();
    if ident.is_empty() {
        return Err(AppError::bad_request(
            "Enter an email, phone number, or National ID.",
        ));
    }

    let target = find_user_by_identifier(&state.db, ident)
        .await
        .filter(|u| !u.is_blocked)
        .ok_or_else(|| {
            AppError::not_found("No active account found with that email, phone, or ID.")
        })?;

    if target.role == "admin" && user.role != "admin" {
        return Err(AppError::forbidden(
            "Primary administrator accounts cannot be assigned to a desk.",
        ));
    }

    let dept_name = if let Some(did) = target.department_id {
        state
            .db
            .query_one_opt(
                "SELECT name FROM departments WHERE id = $1 LIMIT 1",
                &[DbVal::Int(did)],
            )
            .await?
            .map(|r| r.get_string("name"))
    } else {
        None
    };

    let show_email = has_full_citizen_data_access(user);
    Ok(Json(json!({
        "user": {
            "id": target.id,
            "name": target.name,
            "email": if show_email { target.email } else { mask_pii_value(&target.email, 4) },
            "phone": mask_pii_value(&target.phone, 2),
            "nationalId": mask_pii_value(&target.national_id, 2),
            "role": target.role,
            "departmentId": target.department_id,
            "departmentName": dept_name,
        }
    })))
}

pub async fn create_department(
    State(state): State<AppState>,
    auth: AuthContext,
    req: Request,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canManageDepartments")?;
    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;

    let clean_name: String = json_str(&body, "name")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(120)
        .collect();
    let raw_code: String = json_str(&body, "shortCode")
        .unwrap_or_default()
        .trim()
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(6)
        .collect();
    let clean_code = if raw_code.is_empty() {
        derive_department_short_code(&clean_name)
    } else {
        raw_code
    };
    let clean_desc: String = json_str(&body, "description")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(600)
        .collect();
    let clean_rules: String = json_str(&body, "rules")
        .unwrap_or_default()
        .replace("\r\n", "\n")
        .trim()
        .chars()
        .take(6000)
        .collect();

    if clean_name.is_empty() || clean_code.is_empty() || clean_desc.is_empty() {
        return Err(AppError::bad_request(
            "Department name, short code, and description are required.",
        ));
    }
    if clean_code == "GEN" {
        return Err(AppError::bad_request(
            "Short code GEN is reserved for the #general lobby.",
        ));
    }

    let slug = slugify(&clean_name);
    if slug.is_empty() || slug == "general" {
        return Err(AppError::bad_request(
            "Choose a valid, unique department name.",
        ));
    }

    if let Some(existing) = state.db.get_department_by_slug(&slug).await? {
        return Err(AppError::conflict(format!(
            "A department room named \"{}\" already uses \"{}\". Choose a different name.",
            existing.name, slug
        )));
    }

    let clean_company_email = json_str(&body, "companyEmail")
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    if !clean_company_email.is_empty()
        && (!clean_company_email.contains('@') || clean_company_email.len() > 160)
    {
        return Err(AppError::bad_request(
            "Enter a valid official department email address.",
        ));
    }

    let raw_company_phone = json_str(&body, "companyPhone")
        .unwrap_or_default()
        .trim()
        .to_string();
    let norm_company_phone = if raw_company_phone.is_empty() {
        None
    } else {
        Some(validate_kenyan_support_phone(&raw_company_phone).map_err(AppError::bad_request)?)
    };

    let accent_color = json_str(&body, "accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or_else(|| "#059669".to_string());

    let manager_mode = json_str(&body, "managerMode").unwrap_or_default();
    if manager_mode != "existing" && manager_mode != "new" {
        return Err(AppError::bad_request(
            "Every department desk must be linked to a registered manager account (existing user or new officer).",
        ));
    }

    let mut existing_manager: Option<UserRow> = None;
    struct NewManagerData {
        name: String,
        email: String,
        phone: String,
        national_id: String,
        password_hash: String,
    }
    let mut new_manager: Option<NewManagerData> = None;

    if manager_mode == "existing" {
        let raw_uid = json_i64(&body, "managerUserId").unwrap_or(0);
        let ident = json_str(&body, "managerIdentifier")
            .unwrap_or_default()
            .trim()
            .to_string();
        let mut matched: Option<UserRow> = None;
        if raw_uid > 0 {
            matched = state
                .db
                .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(raw_uid)])
                .await?
                .map(|r| row_to_user(&r));
        }
        if matched.is_none() && !ident.is_empty() {
            matched = find_user_by_identifier(&state.db, &ident).await;
        }
        if matched.is_none() && ident.is_empty() && raw_uid <= 0 {
            return Err(AppError::bad_request(
                "Select an existing user or enter their email, phone, or ID.",
            ));
        }
        let m = matched
            .filter(|u| !u.is_blocked)
            .ok_or_else(|| AppError::not_found("No active user account matches that selection."))?;
        if m.role == "admin" {
            return Err(AppError::bad_request(
                "Primary administrator accounts cannot be reassigned as desk officers.",
            ));
        }
        existing_manager = Some(m);
    } else {
        let m_name: String = json_str(&body, "managerName")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(80)
            .collect();
        let m_email = json_str(&body, "managerEmail")
            .unwrap_or_default()
            .trim()
            .to_lowercase();
        let raw_m_phone = json_str(&body, "managerPhone")
            .unwrap_or_default()
            .trim()
            .to_string();
        let m_id: String = json_str(&body, "managerNationalId")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(40)
            .collect();
        let m_pass = json_str(&body, "managerPassword").unwrap_or_default();

        if m_name.is_empty()
            || !m_email.contains('@')
            || raw_m_phone.is_empty()
            || m_id.is_empty()
            || m_pass.is_empty()
        {
            return Err(AppError::bad_request(
                "Desk manager name, email, phone, National ID, and password are required.",
            ));
        }
        let m_phone = validate_kenyan_phone(&raw_m_phone)
            .map_err(|e| AppError::bad_request(format!("Manager phone: {}", e)))?;
        evaluate_password_strength(&m_pass).map_err(AppError::bad_request)?;
        if let Some(dup) = find_duplicate_user(&state.db, &m_email, &m_phone, &m_id, None).await {
            return Err(AppError::conflict(format!(
                "An account with this {} already exists.",
                dup
            )));
        }
        let p_hash = hash_password(&m_pass)
            .map_err(|e| AppError::internal(format!("Password hash failed: {}", e)))?;
        new_manager = Some(NewManagerData {
            name: m_name,
            email: m_email,
            phone: m_phone,
            national_id: m_id,
            password_hash: p_hash,
        });
    }

    let logo_file = files
        .iter()
        .find(|f| f.field_name == "logo")
        .or_else(|| files.first());
    let logo_url = if let Some(file) = logo_file {
        Some(
            validate_and_store_image(
                &state.storage,
                StorageCategory::Logos,
                "/api/logos",
                file,
                5 * 1024 * 1024,
            )
            .await?,
        )
    } else {
        None
    };

    let branding = get_branding_payload(&state.db).await;
    let resolved_loc: Option<String> = {
        let cl = branding.center_location.trim().to_string();
        if !cl.is_empty() {
            Some(cl)
        } else {
            let ol: String = json_str(&body, "officeLocation")
                .unwrap_or_default()
                .trim()
                .chars()
                .take(160)
                .collect();
            if ol.is_empty() { None } else { Some(ol) }
        }
    };
    let resolved_hours: String = {
        let sh: String = json_str(&body, "serviceHours")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(120)
            .collect();
        if sh.is_empty() {
            branding.service_hours.clone()
        } else {
            sh
        }
    };
    let counter_num: String = json_str(&body, "counterNumber")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(80)
        .collect();
    let floor_wing: String = json_str(&body, "floorWing")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(80)
        .collect();
    let services_off: String = json_str(&body, "servicesOffered")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(1000)
        .collect();
    let req_face = json_bool(&body, "requiresFaceVerification").unwrap_or(false);
    let now = now_iso();

    let created_dept_row = match state
        .db
        .query_one_opt(
            "INSERT INTO departments (
                slug, name, short_code, description, rules, company_email, company_phone,
                registration_number, office_location, counter_number, floor_wing, service_hours,
                services_offered, logo_url, icon_name, accent_color, room_type, created_by_id,
                is_general, is_public, is_approved, is_blocked, requires_face_verification, created_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8,$9,$10,$11,$12,$13,'building',$14,'department',$15,false,true,true,false,$16,$17) RETURNING *",
            &[
                DbVal::Text(slug),
                DbVal::Text(clean_name),
                DbVal::Text(clean_code),
                DbVal::Text(encrypt_text(&clean_desc)),
                DbVal::Text(encrypt_text(&clean_rules)),
                DbVal::OptText(if clean_company_email.is_empty() {
                    None
                } else {
                    Some(encrypt_text(&clean_company_email))
                }),
                DbVal::OptText(norm_company_phone.map(|p| encrypt_text(&p))),
                DbVal::OptText(resolved_loc.as_deref().map(encrypt_text)),
                DbVal::Text(counter_num),
                DbVal::Text(floor_wing),
                DbVal::Text(resolved_hours),
                DbVal::Text(encrypt_text(&services_off)),
                DbVal::OptText(logo_url.clone()),
                DbVal::Text(accent_color.clone()),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Bool(req_face),
                DbVal::Text(now.clone()),
            ],
        )
        .await
    {
        Ok(Some(row)) => row,
        Ok(None) => {
            delete_old_logo_file(&state.storage, logo_url.as_deref()).await;
            return Err(AppError::internal("Failed to create department"));
        }
        Err(e) => {
            delete_old_logo_file(&state.storage, logo_url.as_deref()).await;
            let msg = e.to_string();
            if msg.contains("UNIQUE") || msg.contains("duplicate key") {
                return Err(AppError::conflict(
                    "A department or officer account with those unique details already exists.",
                ));
            }
            return Err(AppError::internal(format!("Failed to create department: {}", msg)));
        }
    };
    let created_dept = row_to_department(&created_dept_row);

    let mut recovery_codes: Option<Vec<String>> = None;
    if let Some(em) = existing_manager {
        state
            .db
            .execute(
                "UPDATE users SET role = 'department', department_id = $1, avatar_color = $2 WHERE id = $3",
                &[
                    DbVal::OptInt(Some(created_dept.id)),
                    DbVal::Text(accent_color.clone()),
                    DbVal::Int(em.id),
                ],
            )
            .await?;
        state.auth.invalidate_auth_user_cache(Some(em.id));

        let db_c = state.db.clone();
        let to = em.email.clone();
        let mname = em.name.clone();
        let app_name = branding.app_name;
        let dname = created_dept.name.clone();
        let dcode = created_dept.short_code.clone();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] Assigned to Department Desk: {}", app_name, dname),
                &format!(
                    "Hello {}, an administrator assigned your account to manage {} ({}) on {}.",
                    mname, dname, dcode, app_name
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>An administrator assigned your account as desk officer for <strong>{} ({})</strong> on <strong>{}</strong>.</p>",
                    escape_html(&mname),
                    escape_html(&dname),
                    escape_html(&dcode),
                    escape_html(&app_name)
                ),
            )
            .await;
        });
    } else if let Some(nm) = new_manager {
        let inserted_row = state
            .db
            .query_one_opt(
                "INSERT INTO users (name, email, recovery_email, phone, national_id, location, password_hash, role, department_id, avatar_color, email_notifications, push_notifications, created_at)
                 VALUES ($1,$2,$2,$3,$4,$5,$6,'department',$7,$8,true,true,$9) RETURNING *",
                &[
                    DbVal::Text(nm.name.clone()),
                    DbVal::Text(nm.email.clone()),
                    DbVal::Text(nm.phone),
                    DbVal::Text(nm.national_id),
                    DbVal::Text(encrypt_text(resolved_loc.as_deref().unwrap_or(""))),
                    DbVal::Text(nm.password_hash),
                    DbVal::OptInt(Some(created_dept.id)),
                    DbVal::Text(accent_color),
                    DbVal::Text(now),
                ],
            )
            .await?
            .ok_or_else(|| AppError::internal("Failed to create officer user"))?;
        let created_uid = inserted_row.get_i64("id");
        if let Ok(codes) = state.auth.generate_recovery_codes(&state.db, created_uid, 6).await {
            recovery_codes = Some(codes);
        }

        let db_c = state.db.clone();
        let to = nm.email;
        let mname = nm.name;
        let app_name = branding.app_name;
        let dname = created_dept.name.clone();
        let dcode = created_dept.short_code.clone();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] Assigned as Desk Officer: {}", app_name, dname),
                &format!(
                    "Hello {}, an administrator created the {} ({}) desk and assigned you as its officer on {}.",
                    mname, dname, dcode, app_name
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>An administrator created the <strong>{} ({})</strong> desk and assigned you as its department officer on <strong>{}</strong>.</p>",
                    escape_html(&mname),
                    escape_html(&dname),
                    escape_html(&dcode),
                    escape_html(&app_name)
                ),
            )
            .await;
        });
    }

    state.ws.broadcast_department_updated(created_dept.id);
    let mut payload = json!({ "department": serialize_channel(&created_dept) });
    if let Some(codes) = recovery_codes {
        payload["recoveryCodes"] = json!(codes);
    }
    Ok((StatusCode::CREATED, Json(payload)))
}

pub async fn approve_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageDepartments")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid department ID"));
    }

    let dept = state
        .db
        .get_department_by_id(id)
        .await?
        .filter(|d| !d.is_general)
        .ok_or_else(|| AppError::not_found("Department not found"))?;

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE departments SET is_approved = true WHERE id = $1 RETURNING *",
            &[DbVal::Int(id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Department not found"))?;
    let updated = row_to_department(&updated_row);

    state
        .db
        .execute(
            "UPDATE users SET pending_restore_role = NULL WHERE department_id = $1 AND role = 'department'",
            &[DbVal::OptInt(Some(id))],
        )
        .await?;

    let officer_rows = state
        .db
        .query(
            "SELECT * FROM users WHERE department_id = $1 AND role = 'department'",
            &[DbVal::OptInt(Some(id))],
        )
        .await?;

    let branding = get_branding_payload(&state.db).await;
    let mut notified = HashSet::new();
    for r in &officer_rows {
        let u = row_to_user(r);
        notified.insert(u.email.clone());
        state.auth.invalidate_auth_user_cache(Some(u.id));
        let db_c = state.db.clone();
        let to = u.email.clone();
        let uname = u.name.clone();
        let app_name = branding.app_name.clone();
        let dname = dept.name.clone();
        let dcode = dept.short_code.clone();
        let actor_name = auth.user.name.clone();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("[{}] Department Desk Approved: {}", app_name, dname),
                &format!(
                    "Hello {}, your department desk {} ({}) has been approved by {} and is now active on {}. You may now sign in.",
                    uname, dname, dcode, actor_name, app_name
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>Your department desk <strong>{} ({})</strong> has been approved and is now active on <strong>{}</strong>. You can now sign in to your desk workspace.</p>",
                    escape_html(&uname),
                    escape_html(&dname),
                    escape_html(&dcode),
                    escape_html(&app_name)
                ),
            )
            .await;
        });
    }
    if let Some(ref cemail) = dept.company_email {
        if !cemail.is_empty() && !notified.contains(cemail) {
            let db_c = state.db.clone();
            let to = cemail.clone();
            let app_name = branding.app_name;
            let dname = dept.name.clone();
            let dcode = dept.short_code.clone();
            tokio::spawn(async move {
                send_email_notification(
                    &db_c,
                    &to,
                    &format!("[{}] Department Desk Approved: {}", app_name, dname),
                    &format!(
                        "Your department desk {} ({}) has been approved and is now active on {}.",
                        dname, dcode, app_name
                    ),
                    &format!(
                        "<p>Your department desk <strong>{} ({})</strong> has been approved and is now active on <strong>{}</strong>.</p>",
                        escape_html(&dname),
                        escape_html(&dcode),
                        escape_html(&app_name)
                    ),
                )
                .await;
            });
        }
    }

    state.auth.invalidate_dept_approval_cache(Some(id));
    state.ws.broadcast_department_updated(id);
    Ok(Json(json!({
        "ok": true,
        "department": serialize_channel(&updated),
    })))
}

pub async fn deny_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageDepartments")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid department ID"));
    }

    let dept = state
        .db
        .get_department_by_id(id)
        .await?
        .filter(|d| !d.is_general)
        .ok_or_else(|| AppError::not_found("Department not found"))?;
    if dept.is_approved {
        return Err(AppError::bad_request(
            "Active approved departments cannot be denied here. Use Remove as primary administrator instead.",
        ));
    }

    state
        .ws
        .disconnect_department_sockets(id, "Department registration denied");

    let officer_rows = state
        .db
        .query(
            "SELECT * FROM users WHERE department_id = $1 AND role = 'department'",
            &[DbVal::OptInt(Some(id))],
        )
        .await?;

    let branding = get_branding_payload(&state.db).await;
    for r in officer_rows {
        let officer = row_to_user(&r);
        let restore = officer.pending_restore_role.clone().unwrap_or_default();
        if restore == "citizen" || restore == "manager" {
            state
                .db
                .execute(
                    "UPDATE users SET role = $1, department_id = NULL, pending_restore_role = NULL WHERE id = $2",
                    &[DbVal::Text(restore.clone()), DbVal::Int(officer.id)],
                )
                .await?;
            state.auth.invalidate_auth_user_cache(Some(officer.id));
            let db_c = state.db.clone();
            let to = officer.email.clone();
            let oname = officer.name.clone();
            let app_name = branding.app_name.clone();
            let dname = dept.name.clone();
            let dcode = dept.short_code.clone();
            tokio::spawn(async move {
                send_email_notification(
                    &db_c,
                    &to,
                    &format!("[{}] Department Desk Registration Declined: {}", app_name, dname),
                    &format!(
                        "Hello {}, your registration for {} ({}) was declined by centre administration. Your previous {} account remains active.",
                        oname, dname, dcode, restore
                    ),
                    &format!(
                        "<p>Hello <strong>{}</strong>,</p><p>Your registration for <strong>{} ({})</strong> was not approved by centre administration. Your previous account access remains active.</p>",
                        escape_html(&oname),
                        escape_html(&dname),
                        escape_html(&dcode)
                    ),
                )
                .await;
            });
        } else {
            let db_c = state.db.clone();
            let to = officer.email.clone();
            let oname = officer.name.clone();
            let app_name = branding.app_name.clone();
            let dname = dept.name.clone();
            let dcode = dept.short_code.clone();
            tokio::spawn(async move {
                send_email_notification(
                    &db_c,
                    &to,
                    &format!("[{}] Department Desk Registration Declined: {}", app_name, dname),
                    &format!(
                        "Hello {}, your registration for {} ({}) was declined by centre administration and the pending desk has been removed.",
                        oname, dname, dcode
                    ),
                    &format!(
                        "<p>Hello <strong>{}</strong>,</p><p>Your registration for <strong>{} ({})</strong> was not approved by centre administration and the pending desk record has been removed.</p>",
                        escape_html(&oname),
                        escape_html(&dname),
                        escape_html(&dcode)
                    ),
                )
                .await;
            });
            delete_old_avatar_file(&state.storage, officer.avatar_url.as_deref()).await;
            cleanup_user_face_files(&state.db, &state.storage, officer.id).await;
            cleanup_user_id_doc_files(&state.db, &state.storage, officer.id).await;
            let _ = state
                .db
                .execute("DELETE FROM users WHERE id = $1", &[DbVal::Int(officer.id)])
                .await;
        }
    }

    delete_old_logo_file(&state.storage, dept.logo_url.as_deref()).await;
    state
        .db
        .execute("DELETE FROM departments WHERE id = $1", &[DbVal::Int(id)])
        .await?;
    state.ws.broadcast_department_updated(id);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchDepartmentBody {
    pub is_blocked: Option<bool>,
    pub requires_face_verification: Option<bool>,
}

pub async fn update_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
    Json(body): Json<PatchDepartmentBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageDepartments")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid department ID"));
    }

    let dept = state
        .db
        .get_department_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Department not found"))?;
    if dept.is_general {
        return Err(AppError::bad_request(
            "The #general public reception room cannot be blocked.",
        ));
    }

    if body.is_blocked.is_none() && body.requires_face_verification.is_none() {
        return Err(AppError::bad_request(
            "Specify a valid department setting update.",
        ));
    }

    let next_blocked = body.is_blocked.unwrap_or(dept.is_blocked);
    let next_face = body
        .requires_face_verification
        .unwrap_or(dept.requires_face_verification);

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE departments SET is_blocked = $1, requires_face_verification = $2 WHERE id = $3 RETURNING *",
            &[
                DbVal::Bool(next_blocked),
                DbVal::Bool(next_face),
                DbVal::Int(id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Department not found"))?;
    let updated = row_to_department(&updated_row);

    state.ws.broadcast_department_updated(id);
    Ok(Json(json!({
        "department": serialize_channel(&updated)
    })))
}

pub async fn delete_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageDepartments")?;
    if id <= 0 {
        return Err(AppError::bad_request("Invalid department ID"));
    }

    let dept = state
        .db
        .get_department_by_id(id)
        .await?
        .ok_or_else(|| AppError::not_found("Department not found"))?;
    if dept.is_general {
        return Err(AppError::bad_request(
            "Cannot remove the #general public reception room.",
        ));
    }

    state
        .ws
        .disconnect_department_sockets(id, "Department removed by administrator");
    state.auth.invalidate_dept_approval_cache(Some(id));

    let msg_rows = state
        .db
        .query(
            "SELECT id FROM messages WHERE channel_id = $1",
            &[DbVal::Int(id)],
        )
        .await?;
    for mr in msg_rows {
        unlink_media_for_message(&state.db, &state.storage, mr.get_i64("id")).await;
    }

    delete_old_logo_file(&state.storage, dept.logo_url.as_deref()).await;
    state
        .db
        .execute("DELETE FROM departments WHERE id = $1", &[DbVal::Int(id)])
        .await?;
    state.ws.broadcast_department_updated(id);
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateUserBody {
    pub name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub national_id: Option<String>,
    pub location: Option<String>,
    pub password: Option<String>,
    pub passcode: Option<String>,
    pub role: Option<String>,
    pub department_id: Option<Value>,
    pub permissions: Option<Value>,
}

pub async fn create_user(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<CreateUserBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canManageUsers")?;
    let actor = &auth.user;

    let clean_name: String = body
        .name
        .unwrap_or_default()
        .trim()
        .chars()
        .take(80)
        .collect();
    let clean_email = body.email.unwrap_or_default().trim().to_lowercase();
    let raw_phone = body.phone.unwrap_or_default().trim().to_string();
    let clean_nid: String = body
        .national_id
        .unwrap_or_default()
        .trim()
        .chars()
        .take(40)
        .collect();
    let clean_location: String = body
        .location
        .unwrap_or_default()
        .trim()
        .chars()
        .take(80)
        .collect();
    let clean_passcode = body.passcode.unwrap_or_default().trim().to_string();

    if !clean_passcode.is_empty() && (clean_passcode.len() < 4 || clean_passcode.len() > 12) {
        return Err(AppError::bad_request(
            "Quick-login passcode must be between 4 and 12 characters or digits.",
        ));
    }

    let clean_phone = if raw_phone.is_empty() {
        String::new()
    } else {
        validate_kenyan_phone(&raw_phone).map_err(AppError::bad_request)?
    };

    let valid_role = match body.role.as_deref() {
        Some("admin") => "admin",
        Some("manager") => "manager",
        Some("department") => "department",
        _ => "citizen",
    };

    if (valid_role == "admin" || valid_role == "manager" || body.permissions.is_some())
        && actor.role != "admin"
    {
        return Err(AppError::forbidden(
            "Only administrators can create administrator or centre manager accounts.",
        ));
    }

    let password = body.password.unwrap_or_default();
    if clean_name.is_empty()
        || !clean_email.contains('@')
        || clean_nid.is_empty()
        || password.is_empty()
    {
        return Err(AppError::bad_request(
            "Valid name, email, National ID, and strong password are required.",
        ));
    }

    let id_check = validate_kenyan_national_id(&clean_nid).map_err(AppError::bad_request)?;
    evaluate_password_strength(&password).map_err(AppError::bad_request)?;

    let resolved_dept_id: Option<i64> = if valid_role == "department" {
        let parsed = match body.department_id {
            Some(Value::Number(n)) => n.as_i64(),
            Some(Value::String(s)) => s.trim().parse::<i64>().ok(),
            _ => None,
        };
        let Some(did) = parsed.filter(|&x| x > 0) else {
            return Err(AppError::bad_request(
                "Department officers must be assigned to a department.",
            ));
        };
        let dept = state
            .db
            .get_department_by_id(did)
            .await?
            .filter(|d| !d.is_general && get_dept_room_type(d) == "department")
            .ok_or_else(|| {
                AppError::bad_request("Select a valid service department for this officer.")
            })?;
        Some(dept.id)
    } else {
        None
    };

    if let Some(dup) = find_duplicate_user(
        &state.db,
        &clean_email,
        &clean_phone,
        &id_check.normalized,
        None,
    )
    .await
    {
        return Err(AppError::conflict(format!(
            "An account with this {} already exists.",
            dup
        )));
    }

    let branding = get_branding_payload(&state.db).await;
    let resolved_user_location = if !clean_location.is_empty() {
        clean_location
    } else if valid_role != "citizen" {
        branding.center_location.trim().to_string()
    } else {
        String::new()
    };

    let serialized_perms = if valid_role == "manager" {
        let perms = match body.permissions.as_ref() {
            Some(p) => apply_permissions_patch(ManagerPermissions::default(), p),
            None => ManagerPermissions::default(),
        };
        serialize_permissions(&perms)
    } else {
        "{}".to_string()
    };

    let pass_hash = hash_password(&password)
        .map_err(|e| AppError::internal(format!("Failed to hash password: {}", e)))?;
    let passcode_hash = if clean_passcode.is_empty() {
        None
    } else {
        Some(
            hash_password(&clean_passcode)
                .map_err(|e| AppError::internal(format!("Failed to hash passcode: {}", e)))?,
        )
    };
    let avatar_color = pick_avatar_color(&clean_email).to_string();
    let now = now_iso();

    let created_row = state
        .db
        .query_one_opt(
            "INSERT INTO users (
                name, email, recovery_email, phone, national_id, national_id_kind, location,
                password_hash, passcode_hash, role, department_id, permissions, avatar_color,
                email_notifications, push_notifications, is_blocked, created_at
            ) VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,true,false,$13) RETURNING *",
            &[
                DbVal::Text(clean_name),
                DbVal::Text(clean_email.clone()),
                DbVal::Text(clean_phone),
                DbVal::Text(id_check.normalized),
                DbVal::Text(id_check.kind.to_string()),
                DbVal::Text(encrypt_text(&resolved_user_location)),
                DbVal::Text(pass_hash),
                DbVal::OptText(passcode_hash),
                DbVal::Text(valid_role.to_string()),
                DbVal::OptInt(resolved_dept_id),
                DbVal::Text(serialized_perms),
                DbVal::Text(avatar_color),
                DbVal::Text(now),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to create user"))?;

    let created = row_to_user(&created_row);
    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    let auth_user = user_row_to_auth_user(&created, primary_admin_id);

    let role_desc = match valid_role {
        "admin" => "administrator",
        "manager" => "centre manager",
        "department" => "department officer",
        _ => "citizen",
    };
    {
        let db_c = state.db.clone();
        let to = created.email.clone();
        let cname = created.name.clone();
        let app_name = branding.app_name;
        let rd = role_desc.to_string();
        tokio::spawn(async move {
            send_email_notification(
                &db_c,
                &to,
                &format!("Your {} Account Credentials", app_name),
                &format!(
                    "Hello {}, an administrator created your {} account on {}.",
                    cname, rd, app_name
                ),
                &format!(
                    "<p>Hello <strong>{}</strong>,</p><p>An administrator created your <strong>{}</strong> account on {}.</p>",
                    escape_html(&cname),
                    escape_html(&rd),
                    escape_html(&app_name)
                ),
            )
            .await;
        });
    }

    Ok((StatusCode::CREATED, Json(json!({ "user": serialize_user(&auth_user) }))))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateUserBody {
    pub name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub national_id: Option<String>,
    pub location: Option<String>,
    pub role: Option<String>,
    pub department_id: Option<Value>,
    pub permissions: Option<Value>,
    pub is_blocked: Option<bool>,
    pub password: Option<String>,
    pub passcode: Option<String>,
    pub clear_passcode: Option<bool>,
    pub revoke_sessions: Option<bool>,
    pub unlock_account: Option<bool>,
}

pub async fn update_user(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(target_id): Path<i64>,
    Json(body): Json<UpdateUserBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    let actor = &auth.user;
    if target_id <= 0 {
        return Err(AppError::bad_request("Invalid user ID"));
    }

    let target_row = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(target_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("User not found"))?;
    let target = row_to_user(&target_row);

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    if primary_admin_id == Some(target.id) {
        return Err(AppError::forbidden(
            "The primary centre administrator account cannot be modified or blocked.",
        ));
    }

    if actor.role != "admin" {
        if target.role == "admin" || target.role == "manager" {
            return Err(AppError::forbidden(
                "Only administrators can modify administrator or centre manager accounts.",
            ));
        }
        if matches!(body.role.as_deref(), Some("admin") | Some("manager"))
            || body.permissions.is_some()
        {
            return Err(AppError::forbidden(
                "Only administrators can assign manager/administrator roles or configure manager rights.",
            ));
        }
    }

    let next_role = match body.role.as_deref() {
        Some("admin") => "admin".to_string(),
        Some("manager") => "manager".to_string(),
        Some("department") => "department".to_string(),
        Some("citizen") => "citizen".to_string(),
        _ => target.role.clone(),
    };

    if target.id == actor.id && (next_role != "admin" || body.is_blocked == Some(true)) {
        return Err(AppError::bad_request(
            "You cannot demote or block your own administrator account.",
        ));
    }

    let next_name = if let Some(ref n) = body.name {
        let clean: String = n.trim().chars().take(80).collect();
        if clean.is_empty() {
            return Err(AppError::bad_request("Full name cannot be empty."));
        }
        clean
    } else {
        target.name.clone()
    };

    let mut check_email = String::new();
    let next_email = if let Some(ref e) = body.email {
        let clean = e.trim().to_lowercase();
        if clean.is_empty() || !clean.contains('@') || clean.len() > 160 {
            return Err(AppError::bad_request("Enter a valid email address."));
        }
        if clean != target.email {
            check_email = clean.clone();
        }
        clean
    } else {
        target.email.clone()
    };

    let mut check_phone = String::new();
    let next_phone = if let Some(ref p) = body.phone {
        let raw_p = p.trim();
        if raw_p.is_empty() {
            String::new()
        } else {
            let norm = validate_kenyan_phone(raw_p).map_err(AppError::bad_request)?;
            if norm != target.phone {
                check_phone = norm.clone();
            }
            norm
        }
    } else {
        target.phone.clone()
    };

    let mut check_nid = String::new();
    let mut nid_changed = false;
    let mut next_nid = target.national_id.clone();
    let mut next_nid_kind = target.national_id_kind.clone();
    let mut next_nid_status = target.national_id_status.clone();
    let mut next_nid_verified_at = target.national_id_verified_at.clone();
    let mut next_nid_verified_method = target.national_id_verified_method.clone();
    let mut next_nid_card_url = target.national_id_card_url.clone();

    if let Some(ref nid) = body.national_id {
        let raw_next: String = nid.trim().chars().take(40).collect();
        if raw_next.is_empty() {
            if !target.national_id.is_empty() {
                next_nid.clear();
                next_nid_kind.clear();
                next_nid_status = "unverified".to_string();
                next_nid_verified_at = None;
                next_nid_verified_method = None;
                next_nid_card_url = None;
                nid_changed = true;
            }
        } else {
            let id_check = validate_kenyan_national_id(&raw_next).map_err(AppError::bad_request)?;
            if id_check.normalized != target.national_id {
                check_nid = id_check.normalized.clone();
                next_nid = id_check.normalized;
                next_nid_kind = id_check.kind.to_string();
                next_nid_status = "unverified".to_string();
                next_nid_verified_at = None;
                next_nid_verified_method = None;
                next_nid_card_url = None;
                nid_changed = true;
            }
        }
    }

    if !check_email.is_empty() || !check_phone.is_empty() || !check_nid.is_empty() {
        if let Some(dup) = find_duplicate_user(
            &state.db,
            &check_email,
            &check_phone,
            &check_nid,
            Some(target_id),
        )
        .await
        {
            return Err(AppError::conflict(format!(
                "An account with this {} already exists.",
                dup
            )));
        }
    }

    let next_location = if let Some(ref loc) = body.location {
        loc.trim().chars().take(80).collect()
    } else {
        target.location.clone()
    };

    let resolved_dept_id: Option<i64> = if next_role == "department" {
        let parsed = match body.department_id {
            Some(Value::Number(n)) => n.as_i64(),
            Some(Value::String(s)) => s.trim().parse::<i64>().ok(),
            Some(Value::Null) => None,
            _ => target.department_id,
        };
        let Some(did) = parsed.filter(|&x| x > 0) else {
            return Err(AppError::bad_request(
                "Select a department when assigning Department Officer role.",
            ));
        };
        let dept = state
            .db
            .get_department_by_id(did)
            .await?
            .filter(|d| !d.is_general && get_dept_room_type(d) == "department")
            .ok_or_else(|| {
                AppError::bad_request("Select a valid service department for this officer.")
            })?;
        Some(dept.id)
    } else {
        None
    };

    let next_permissions = if next_role == "manager" {
        let base = parse_permissions(&target.permissions);
        let perms = match body.permissions.as_ref() {
            Some(p) => apply_permissions_patch(base, p),
            None => base,
        };
        serialize_permissions(&perms)
    } else {
        "{}".to_string()
    };

    let next_blocked = body.is_blocked.unwrap_or(target.is_blocked);
    let mut should_force_reset = body.revoke_sessions.unwrap_or(false) || next_blocked;

    let next_password_hash = if let Some(ref pw) = body.password {
        if !pw.is_empty() {
            evaluate_password_strength(pw).map_err(AppError::bad_request)?;
            should_force_reset = true;
            hash_password(pw)
                .map_err(|e| AppError::internal(format!("Failed to hash password: {}", e)))?
        } else {
            target.password_hash.clone()
        }
    } else {
        target.password_hash.clone()
    };

    let next_passcode_hash = if body.clear_passcode == Some(true) {
        None
    } else if let Some(ref pc) = body.passcode {
        let clean_pc = pc.trim();
        if !clean_pc.is_empty() {
            if clean_pc.len() < 4 || clean_pc.len() > 12 {
                return Err(AppError::bad_request(
                    "Quick-login passcode must be between 4 and 12 characters or digits.",
                ));
            }
            Some(
                hash_password(clean_pc)
                    .map_err(|e| AppError::internal(format!("Failed to hash passcode: {}", e)))?,
            )
        } else {
            target.passcode_hash.clone()
        }
    } else {
        target.passcode_hash.clone()
    };

    let (next_failed, next_locked_until, next_lock_reason) = if body.unlock_account == Some(true) {
        (0, None, String::new())
    } else {
        (
            target.failed_login_attempts,
            target.locked_until.clone(),
            target.lock_reason.clone(),
        )
    };

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE users SET
                name = $1, email = $2, phone = $3,
                national_id = $4, national_id_kind = $5, national_id_status = $6,
                national_id_verified_at = $7, national_id_verified_method = $8, national_id_card_url = $9,
                location = $10, role = $11, department_id = $12, permissions = $13,
                is_blocked = $14, password_hash = $15, passcode_hash = $16,
                failed_login_attempts = $17, locked_until = $18, lock_reason = $19
             WHERE id = $20 RETURNING *",
            &[
                DbVal::Text(next_name),
                DbVal::Text(next_email),
                DbVal::Text(next_phone),
                DbVal::Text(next_nid),
                DbVal::Text(next_nid_kind),
                DbVal::Text(next_nid_status),
                DbVal::OptText(next_nid_verified_at),
                DbVal::OptText(next_nid_verified_method),
                DbVal::OptText(next_nid_card_url),
                DbVal::Text(encrypt_text(&next_location)),
                DbVal::Text(next_role.clone()),
                DbVal::OptInt(resolved_dept_id),
                DbVal::Text(next_permissions),
                DbVal::Bool(next_blocked),
                DbVal::Text(next_password_hash),
                DbVal::OptText(next_passcode_hash),
                DbVal::Int(next_failed),
                DbVal::OptText(next_locked_until),
                DbVal::Text(next_lock_reason),
                DbVal::Int(target_id),
            ],
        )
        .await
        .map_err(|e| {
            let msg = e.to_string();
            if msg.contains("UNIQUE") || msg.contains("duplicate key") {
                AppError::conflict(
                    "An account with those unique contact/ID details already exists.",
                )
            } else {
                AppError::internal(format!("Failed to update user account: {}", msg))
            }
        })?
        .ok_or_else(|| AppError::not_found("User not found"))?;

    let updated = row_to_user(&updated_row);
    state.auth.invalidate_auth_user_cache(Some(target_id));

    if should_force_reset && target_id != actor.id {
        state
            .auth
            .revoke_all_user_sessions(&state.db, target_id, "admin_reset")
            .await;
        let reason = if next_blocked {
            "Account blocked by administrator"
        } else {
            "Your account sessions were reset by an administrator"
        };
        state
            .ws
            .disconnect_user_sockets(target_id, reason, None, None);
    } else if next_role != target.role {
        state.ws.disconnect_user_sockets(
            target_id,
            "Account role updated by administrator",
            None,
            None,
        );
    }

    if nid_changed {
        cleanup_user_id_doc_files(&state.db, &state.storage, target_id).await;
        let now = now_iso();
        state
            .db
            .execute(
                "UPDATE national_id_verifications SET status = 'cancelled', decision_mode = 'cancelled', id_card_image_url = NULL, selfie_snapshot_url = NULL, photo_deleted_at = $1, photo_deletion_reason = 'cancelled', completed_at = $1 WHERE user_id = $2 AND status = 'pending_review'",
                &[DbVal::OptText(Some(now)), DbVal::Int(target_id)],
            )
            .await?;
        state.ws.broadcast_national_id_updated(target_id);
    }

    if target.department_id != resolved_dept_id {
        if let Some(old_did) = target.department_id {
            state.ws.broadcast_department_updated(old_did);
        }
        if let Some(new_did) = resolved_dept_id {
            state.ws.broadcast_department_updated(new_did);
        }
    }

    let mut summary_parts = Vec::new();
    if next_role != target.role {
        summary_parts.push(format!("role {} -> {}", target.role, next_role));
    }
    if body.permissions.is_some() {
        summary_parts.push("rights updated".to_string());
    }
    if let Some(b) = body.is_blocked {
        if b != target.is_blocked {
            summary_parts.push(if b {
                "account blocked".to_string()
            } else {
                "account unblocked".to_string()
            });
        }
    }
    if body.unlock_account == Some(true) {
        summary_parts.push("account unlocked".to_string());
    }
    if nid_changed {
        summary_parts.push("National ID reset".to_string());
    }
    if body.revoke_sessions == Some(true) {
        summary_parts.push("sessions revoked".to_string());
    }
    if summary_parts.is_empty() {
        summary_parts.push("profile details updated".to_string());
    }

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(actor.id),
        Some(target_id),
        "governance",
        "admin_user_updated",
        &format!(
            "Updated account #{} ({}).",
            target_id,
            summary_parts.join(", ")
        ),
        &ip,
    )
    .await;

    let auth_u = user_row_to_auth_user(&updated, primary_admin_id);
    Ok(Json(json!({ "ok": true, "user": serialize_user(&auth_u) })))
}

pub async fn delete_user(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Path(target_id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageUsers")?;
    let actor = &auth.user;
    if target_id <= 0 {
        return Err(AppError::bad_request("Invalid user ID"));
    }

    let target_row = state
        .db
        .query_one_opt(
            "SELECT * FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(target_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("User not found"))?;
    let target = row_to_user(&target_row);

    let primary_admin_id = state.auth.get_primary_admin_id(&state.db).await;
    if target_id == actor.id || primary_admin_id == Some(target.id) {
        return Err(AppError::forbidden(
            "The primary centre administrator or your currently signed-in account cannot be deleted here.",
        ));
    }
    if actor.role != "admin" && (target.role == "admin" || target.role == "manager") {
        return Err(AppError::forbidden(
            "Only administrators can delete administrator or centre manager accounts.",
        ));
    }

    let user_msgs = state
        .db
        .query(
            "SELECT id FROM messages WHERE sender_id = $1 OR citizen_id = $1",
            &[DbVal::Int(target_id)],
        )
        .await?;
    for mr in user_msgs {
        unlink_media_for_message(&state.db, &state.storage, mr.get_i64("id")).await;
    }

    state
        .auth
        .revoke_all_user_sessions(&state.db, target_id, "admin_deleted")
        .await;
    state
        .ws
        .disconnect_user_sockets(target_id, "Account removed by administrator", None, None);
    delete_old_avatar_file(&state.storage, target.avatar_url.as_deref()).await;
    cleanup_user_face_files(&state.db, &state.storage, target_id).await;
    cleanup_user_id_doc_files(&state.db, &state.storage, target_id).await;

    state
        .db
        .execute("DELETE FROM users WHERE id = $1", &[DbVal::Int(target_id)])
        .await?;

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(actor.id),
        None,
        "erasure",
        "admin_user_deleted",
        &format!(
            "Permanently erased {} account #{} and its saved face and ID photos.",
            target.role, target_id
        ),
        &ip,
    )
    .await;

    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_admin_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(msg_id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canModerateMessages")?;
    if msg_id <= 0 {
        return Err(AppError::bad_request("Invalid message ID"));
    }

    let msg_row = state
        .db
        .query_one_opt(
            "SELECT * FROM messages WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Message not found"))?;
    let msg = row_to_message(&msg_row);

    let linked_media = state
        .db
        .query_one_opt(
            "SELECT id FROM media_assets WHERE message_id = $1 LIMIT 1",
            &[DbVal::Int(msg.id)],
        )
        .await?;

    if (linked_media.is_some() || msg.attachment_url.is_some()) && msg.sender_id != auth.user.id {
        return Err(AppError::forbidden(
            "Uploaded multimedia can only be deleted by the original sender.",
        ));
    }

    let dept = state.db.get_department_by_id(msg.channel_id).await?;
    unlink_media_for_message(&state.db, &state.storage, msg.id).await;
    state
        .db
        .execute("DELETE FROM messages WHERE id = $1", &[DbVal::Int(msg_id)])
        .await?;

    if let Some(d) = dept {
        state
            .ws
            .broadcast_message_deleted(&state.db, msg.id, d.id, d.is_general, msg.citizen_id)
            .await;
    }

    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BroadcastBody {
    pub title: Option<String>,
    pub content: Option<String>,
    pub send_email: Option<bool>,
}

pub async fn broadcast_announcement(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<BroadcastBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canSendBroadcasts")?;
    let branding = get_branding_payload(&state.db).await;
    let raw_title = body.title.as_deref().unwrap_or("").trim();
    let clean_title = if raw_title.is_empty() {
        format!("{} Announcement", branding.app_name)
    } else {
        raw_title.to_string()
    };
    let clean_content = body.content.as_deref().unwrap_or("").trim().to_string();
    if clean_content.is_empty() {
        return Err(AppError::bad_request("Announcement message is required."));
    }

    let send_email = body.send_email.unwrap_or(false);
    let general = state.db.get_department_by_slug("general").await?;
    if general.is_none()
        && !is_web_push_configured(&state.db).await
        && !(send_email && is_email_configured(&state.db).await)
    {
        return Err(AppError::bad_request(
            "No #general chatroom exists yet. Create #general under Centre Chatrooms first, or enable Web Push / SMTP.",
        ));
    }

    let mut hydrated_msg = None;
    if let Some(ref gen_dept) = general {
        let now = now_iso();
        let full_content = format!("{}\n{}", clean_title, clean_content);
        if let Some(inserted_row) = state
            .db
            .query_one_opt(
                "INSERT INTO messages (channel_id, sender_id, citizen_id, content, status, created_at) VALUES ($1,$2,NULL,$3,'open',$4) RETURNING *",
                &[
                    DbVal::Int(gen_dept.id),
                    DbVal::Int(auth.user.id),
                    DbVal::Text(encrypt_text(&full_content)),
                    DbVal::Text(now),
                ],
            )
            .await?
        {
            let m = row_to_message(&inserted_row);
            let mut list = hydrate_messages(&state.db, &state.auth, &[m], Some(&gen_dept.slug)).await?;
            if let Some(h) = list.pop() {
                state.ws.broadcast_new_message(&state.db, &h, true).await;
                hydrated_msg = Some(h);
            }
        }
    }

    let user_rows = state
        .db
        .query("SELECT * FROM users WHERE is_blocked = false", &[])
        .await?;
    let all_users: Vec<UserRow> = user_rows.iter().map(row_to_user).collect();

    let push_target_ids: Vec<i64> = if let Some(ref gen_dept) = general {
        if !gen_dept.is_public {
            let member_rows = state
                .db
                .query(
                    "SELECT user_id FROM room_members WHERE channel_id = $1",
                    &[DbVal::Int(gen_dept.id)],
                )
                .await?;
            let mut set: HashSet<i64> =
                member_rows.into_iter().map(|r| r.get_i64("user_id")).collect();
            for u in &all_users {
                if u.role == "admin" {
                    set.insert(u.id);
                }
            }
            set.into_iter().collect()
        } else {
            all_users.iter().map(|u| u.id).collect()
        }
    } else {
        all_users.iter().map(|u| u.id).collect()
    };

    let push_body: String = clean_content.chars().take(120).collect();
    let push_url = if general.is_some() {
        "/channels/general"
    } else {
        "/centre"
    };
    let push_slug = general.as_ref().map(|_| "general");
    let push_sent = send_push_to_users(
        &state.db,
        &state.http,
        &push_target_ids,
        &clean_title,
        &push_body,
        push_url,
        push_slug,
    )
    .await;

    let mut emails_queued = 0usize;
    if send_email {
        for u in all_users {
            if u.email_notifications {
                emails_queued += 1;
                let db_c = state.db.clone();
                let to = u.email;
                let subj = format!("[{}] {}", branding.app_name, clean_title);
                let text = clean_content.clone();
                let html = format!(
                    "<h3>{}</h3><p>{}</p>",
                    escape_html(&clean_title),
                    escape_html(&clean_content)
                );
                tokio::spawn(async move {
                    send_email_notification(&db_c, &to, &subj, &text, &html).await;
                });
            }
        }
    }

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "message": hydrated_msg,
            "pushSent": push_sent,
            "emailsQueued": emails_queued,
        })),
    ))
}

#[derive(Deserialize)]
pub struct AuditQuery {
    pub limit: Option<i64>,
}

pub async fn get_compliance_audit(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(query): Query<AuditQuery>,
) -> AppResult<Json<Value>> {
    require_monitor_access(&auth)?;
    if !auth.user.has_right("canManageUsers") && !auth.user.has_right("canManageSettings") {
        return Err(AppError::forbidden(
            "You do not have permission to view the compliance audit log.",
        ));
    }

    let limit = query.limit.unwrap_or(80).clamp(10, 200);
    let rows = state
        .db
        .query(
            "SELECT * FROM compliance_audit_logs ORDER BY id DESC LIMIT $1",
            &[DbVal::BigInt(limit)],
        )
        .await?;

    let mut uids = HashSet::new();
    for r in &rows {
        if let Some(aid) = r.get_opt_i64("actor_user_id").filter(|&x| x > 0) {
            uids.insert(aid);
        }
        if let Some(tid) = r.get_opt_i64("target_user_id").filter(|&x| x > 0) {
            uids.insert(tid);
        }
    }

    let mut user_map: HashMap<i64, (String, String)> = HashMap::new();
    if !uids.is_empty() {
        let ids: Vec<i64> = uids.into_iter().collect();
        let (ph, vals) = build_in_clause_i64(&ids, 1);
        let sql = format!("SELECT id, name, role FROM users WHERE id IN ({})", ph);
        if let Ok(urows) = state.db.query(&sql, &vals).await {
            for ur in urows {
                user_map.insert(
                    ur.get_i64("id"),
                    (ur.get_string("name"), ur.get_string("role")),
                );
            }
        }
    }

    let logs: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let actor_id = r.get_opt_i64("actor_user_id");
            let target_id = r.get_opt_i64("target_user_id");
            let actor_info = actor_id.and_then(|id| user_map.get(&id));
            let target_info = target_id.and_then(|id| user_map.get(&id));
            let actor_name = match (actor_info, actor_id) {
                (Some((n, _)), _) => n.clone(),
                (None, Some(id)) => format!("Deleted user #{}", id),
                (None, None) => "System".to_string(),
            };
            let target_name = match (target_info, target_id) {
                (Some((n, _)), _) => Some(n.clone()),
                (None, Some(id)) => Some(format!("User #{}", id)),
                (None, None) => None,
            };
            json!({
                "id": r.get_i64("id"),
                "category": r.get_string("category"),
                "action": r.get_string("action"),
                "summary": r.get_dec_string("summary"),
                "ipAddress": r.get_string("ip_address"),
                "createdAt": r.get_string("created_at"),
                "actorUserId": actor_id,
                "actorName": actor_name,
                "actorRole": actor_info.map(|(_, role)| role.clone()),
                "targetUserId": target_id,
                "targetName": target_name,
            })
        })
        .collect();

    Ok(Json(json!({ "logs": logs })))
}

async fn build_admin_config_response(state: &AppState) -> Value {
    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let (theme, face_mode, face_auth, webpush_status, email_sup, webpush_sup) = tokio::join!(
        get_theme_payload(&state.db),
        get_face_verification_mode(&state.db),
        get_face_auth_enabled(&state.db),
        get_web_push_admin_status(&state.db),
        is_email_configured(&state.db),
        is_web_push_configured(&state.db),
    );
    let admin_payload = state.updater.get_admin_payload(&state.db, false).await;

    let env_smtp_host = std::env::var("SMTP_HOST").unwrap_or_default().trim().to_string();
    let env_smtp_pass = std::env::var("SMTP_PASS").unwrap_or_default().trim().to_string();
    let env_vapid_pub = std::env::var("VAPID_PUBLIC_KEY").unwrap_or_default().trim().to_string();
    let env_vapid_priv = std::env::var("VAPID_PRIVATE_KEY").unwrap_or_default().trim().to_string();
    let env_vapid_subj = std::env::var("VAPID_SUBJECT").unwrap_or_default().trim().to_string();
    let has_env_vapid = !env_vapid_pub.is_empty() && !env_vapid_priv.is_empty();

    let dec_smtp = decrypt_text(cfg.get("smtp_pass").map(|s| s.as_str()).unwrap_or(""));
    let has_smtp_pass = !dec_smtp.trim().is_empty() || !env_smtp_pass.is_empty();

    let email_enabled = match cfg.get("email_enabled") {
        Some(v) => v == "true",
        None => !env_smtp_host.is_empty(),
    };
    let webpush_enabled = match cfg.get("webpush_enabled") {
        Some(v) => v == "true",
        None => has_env_vapid,
    };

    json!({
        "appVersion": APP_VERSION,
        "smtpHost": cfg.get("smtp_host").cloned().unwrap_or_default(),
        "smtpPort": cfg.get("smtp_port").cloned().unwrap_or_else(|| "587".to_string()),
        "smtpUser": cfg.get("smtp_user").cloned().unwrap_or_default(),
        "hasSmtpPassword": has_smtp_pass,
        "smtpFrom": cfg.get("smtp_from").cloned().unwrap_or_default(),
        "smtpSecure": cfg.get("smtp_secure").map(|s| s == "true").unwrap_or(false),
        "emailEnabled": email_enabled,
        "webpushEnabled": webpush_enabled,
        "vapidSubject": cfg.get("vapid_subject").cloned().filter(|s| !s.is_empty()).unwrap_or(env_vapid_subj),
        "themeMode": theme.mode,
        "themeForced": theme.forced,
        "faceVerificationMode": face_mode,
        "faceAuthEnabled": face_auth,
        "faceVerificationAutoSupported": true,
        "emailSupported": email_sup,
        "webpushSupported": webpush_sup,
        "dpoName": cfg.get("dpo_name").cloned().unwrap_or_default(),
        "dpoEmail": cfg.get("dpo_email").cloned().unwrap_or_default(),
        "dpoPhone": cfg.get("dpo_phone").cloned().unwrap_or_default(),
        "odpcRegistrationNumber": cfg.get("odpc_registration_number").cloned().unwrap_or_default(),
        "githubUpdatesRepo": admin_payload.public.repository.unwrap_or_default(),
        "updatesAutoCheck": admin_payload.public.auto_check_enabled,
        "updatesIncludePrereleases": admin_payload.public.include_prereleases,
        "updatesPaused": admin_payload.public.updates_paused,
        "updatesHasEnvToken": admin_payload.has_env_token,
        "vapidKeysConfigured": webpush_status.vapid_keys_configured,
        "vapidKeySource": webpush_status.vapid_key_source,
        "vapidPublicKeyPreview": webpush_status.vapid_public_key_preview,
    })
}

pub async fn get_config(State(state): State<AppState>, auth: AuthContext) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    if is_web_push_configured(&state.db).await {
        let _ = init_web_push(&state.db).await;
    }
    Ok(Json(build_admin_config_response(&state).await))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchConfigBody {
    pub smtp_host: Option<String>,
    pub smtp_port: Option<Value>,
    pub smtp_user: Option<String>,
    pub smtp_pass: Option<String>,
    pub clear_smtp_pass: Option<bool>,
    pub smtp_from: Option<String>,
    pub smtp_secure: Option<bool>,
    pub email_enabled: Option<bool>,
    pub webpush_enabled: Option<bool>,
    pub vapid_subject: Option<String>,
    pub theme_mode: Option<String>,
    pub theme_forced: Option<bool>,
    pub face_verification_mode: Option<String>,
    pub face_auth_enabled: Option<bool>,
    pub dpo_name: Option<String>,
    pub dpo_email: Option<String>,
    pub dpo_phone: Option<String>,
    pub odpc_registration_number: Option<String>,
    pub github_updates_repo: Option<String>,
    pub updates_auto_check: Option<bool>,
    pub updates_include_prereleases: Option<bool>,
}

pub async fn patch_config(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Json(body): Json<PatchConfigBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let existing_cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let has_env_vapid = !std::env::var("VAPID_PUBLIC_KEY")
        .unwrap_or_default()
        .trim()
        .is_empty()
        && !std::env::var("VAPID_PRIVATE_KEY")
            .unwrap_or_default()
            .trim()
            .is_empty();

    let smtp_port_num: Option<i64> = match body.smtp_port {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(ref s)) if !s.trim().is_empty() => s.trim().parse::<i64>().ok(),
        Some(Value::String(_)) | None => None,
        _ => Some(-1),
    };
    if let Some(p) = smtp_port_num {
        if !(1..=65535).contains(&p) {
            return Err(AppError::bad_request(
                "SMTP port must be a number between 1 and 65535.",
            ));
        }
    } else if matches!(body.smtp_port, Some(Value::String(ref s)) if !s.trim().is_empty()) {
        return Err(AppError::bad_request(
            "SMTP port must be a number between 1 and 65535.",
        ));
    }

    if let Some(ref dpo_email) = body.dpo_email {
        let clean = dpo_email.trim().to_lowercase();
        if !clean.is_empty() && !is_valid_email(&clean) {
            return Err(AppError::bad_request(
                "Enter a valid Data Protection Officer (DPO) email address.",
            ));
        }
    }

    let norm_dpo_phone: Option<String> = match body.dpo_phone {
        Some(ref raw) => {
            let t = raw.trim();
            if t.is_empty() {
                Some(String::new())
            } else {
                Some(
                    validate_kenyan_support_phone(t)
                        .map_err(|e| AppError::bad_request(format!("DPO phone: {}", e)))?,
                )
            }
        }
        None => None,
    };

    let norm_github_repo: Option<String> = match body.github_updates_repo {
        Some(ref raw) => {
            let repo = UpdaterService::normalize_repo_input(raw).map_err(AppError::bad_request)?;
            Some(repo)
        }
        None => None,
    };

    let env_vapid_subj = std::env::var("VAPID_SUBJECT")
        .unwrap_or_default()
        .trim()
        .to_string();
    let next_subject = match body.vapid_subject {
        Some(ref s) => s.trim().to_string(),
        None => existing_cfg
            .get("vapid_subject")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or(env_vapid_subj),
    };
    let next_webpush_enabled = match body.webpush_enabled {
        Some(b) => b,
        None => existing_cfg
            .get("webpush_enabled")
            .map(|s| s == "true")
            .unwrap_or(has_env_vapid),
    };

    if !next_subject.is_empty() && !is_valid_vapid_subject(&next_subject) {
        return Err(AppError::bad_request(
            "Notification contact must be a valid mailto:email@domain or https:// link.",
        ));
    }
    if body.webpush_enabled == Some(true) && next_subject.is_empty() && !has_env_vapid {
        return Err(AppError::bad_request(
            "Enter a notification contact (mailto: or https://) before turning on browser alerts.",
        ));
    }

    if let Some(p) = smtp_port_num {
        state
            .db
            .set_app_config_value("smtp_port", &p.to_string())
            .await?;
    }
    if let Some(ref h) = body.smtp_host {
        state.db.set_app_config_value("smtp_host", h.trim()).await?;
    }
    if let Some(ref u) = body.smtp_user {
        state.db.set_app_config_value("smtp_user", u.trim()).await?;
    }
    if body.clear_smtp_pass == Some(true) {
        state.db.set_app_config_value("smtp_pass", "").await?;
    } else if let Some(ref pass) = body.smtp_pass {
        if !pass.is_empty() {
            state
                .db
                .set_app_config_value("smtp_pass", &encrypt_text(pass))
                .await?;
        }
    }
    if let Some(ref f) = body.smtp_from {
        state.db.set_app_config_value("smtp_from", f.trim()).await?;
    }
    if let Some(b) = body.smtp_secure {
        state
            .db
            .set_app_config_value("smtp_secure", if b { "true" } else { "false" })
            .await?;
    }
    if let Some(b) = body.email_enabled {
        state
            .db
            .set_app_config_value("email_enabled", if b { "true" } else { "false" })
            .await?;
    }
    if body.vapid_subject.is_some() {
        state
            .db
            .set_app_config_value("vapid_subject", &next_subject)
            .await?;
    }
    if let Some(b) = body.webpush_enabled {
        state
            .db
            .set_app_config_value("webpush_enabled", if b { "true" } else { "false" })
            .await?;
    }
    if let Some(ref tm) = body.theme_mode {
        if matches!(tm.as_str(), "light" | "dark" | "system") {
            state.db.set_app_config_value("theme_mode", tm).await?;
        }
    }
    if let Some(b) = body.theme_forced {
        state
            .db
            .set_app_config_value("theme_forced", if b { "true" } else { "false" })
            .await?;
    }
    if let Some(ref fm) = body.face_verification_mode {
        if fm == "auto" || fm == "manual" {
            state
                .db
                .set_app_config_value("face_verification_mode", fm)
                .await?;
        }
    }
    if let Some(b) = body.face_auth_enabled {
        state
            .db
            .set_app_config_value("face_auth_enabled", if b { "true" } else { "false" })
            .await?;
    }
    if let Some(ref dn) = body.dpo_name {
        let clean: String = dn.trim().chars().take(120).collect();
        state.db.set_app_config_value("dpo_name", &clean).await?;
    }
    if let Some(ref de) = body.dpo_email {
        let clean: String = de.trim().to_lowercase().chars().take(160).collect();
        state.db.set_app_config_value("dpo_email", &clean).await?;
    }
    if let Some(dp) = norm_dpo_phone {
        state.db.set_app_config_value("dpo_phone", &dp).await?;
    }
    if let Some(ref reg) = body.odpc_registration_number {
        let clean: String = reg.trim().chars().take(80).collect();
        state
            .db
            .set_app_config_value("odpc_registration_number", &clean)
            .await?;
    }

    let mut clear_release_cache = false;
    if let Some(ref repo) = norm_github_repo {
        if existing_cfg
            .get("github_updates_repo")
            .map(|s| s.as_str())
            .unwrap_or("")
            != repo.as_str()
        {
            clear_release_cache = true;
        }
        state
            .db
            .set_app_config_value("github_updates_repo", repo)
            .await?;
    }
    if let Some(b) = body.updates_auto_check {
        state
            .db
            .set_app_config_value("updates_auto_check", if b { "true" } else { "false" })
            .await?;
    }
    if let Some(b) = body.updates_include_prereleases {
        state
            .db
            .set_app_config_value(
                "updates_include_prereleases",
                if b { "true" } else { "false" },
            )
            .await?;
    }
    if clear_release_cache {
        state.db.set_app_config_value("updates_cache_json", "").await?;
        state
            .db
            .set_app_config_value("updates_last_checked_at", "")
            .await?;
        state.db.set_app_config_value("updates_last_error", "").await?;
        if norm_github_repo.as_deref().is_some_and(|r| !r.is_empty()) {
            let upd = state.updater.clone();
            let db_c = state.db.clone();
            tokio::spawn(async move {
                let _ = upd.refresh_releases(&db_c, None, true).await;
            });
        }
    }

    reset_notification_transporter();
    if next_webpush_enabled && (is_valid_vapid_subject(&next_subject) || has_env_vapid) {
        let _ = init_web_push(&state.db).await;
    }

    state.ws.broadcast_config_updated();
    state.ws.broadcast_system_update(json!({
        "status": "config_updated",
        "currentVersion": APP_VERSION,
    }));

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        None,
        "governance",
        "platform_config_updated",
        "Updated platform configuration, self-hosted update source, and Kenya Data Protection governance settings.",
        &ip,
    )
    .await;

    Ok(Json(build_admin_config_response(&state).await))
}

pub async fn create_chatroom(
    State(state): State<AppState>,
    auth: AuthContext,
    req: Request,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canManageChatrooms")?;
    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;

    let create_as_general = json_bool(&body, "isGeneral").unwrap_or(false);
    let is_public = json_bool(&body, "isPublic").unwrap_or(create_as_general);

    let clean_name: String = json_str(&body, "name")
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if create_as_general {
                "General Lobby".into()
            } else {
                String::new()
            }
        })
        .trim()
        .chars()
        .take(120)
        .collect();

    let clean_desc: String = json_str(&body, "description")
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if create_as_general {
                "Centre reception lobby for citizens, department officers, and administrators."
                    .into()
            } else {
                String::new()
            }
        })
        .trim()
        .chars()
        .take(600)
        .collect();

    let clean_rules: String = json_str(&body, "rules")
        .unwrap_or_default()
        .replace("\r\n", "\n")
        .trim()
        .chars()
        .take(6000)
        .collect();

    if clean_name.is_empty() || clean_desc.is_empty() {
        return Err(AppError::bad_request(
            "Chatroom name and description are required.",
        ));
    }

    let raw_code: String = json_str(&body, "shortCode")
        .unwrap_or_default()
        .trim()
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(6)
        .collect();

    let derived_code = if create_as_general {
        if raw_code.is_empty() {
            "GEN".to_string()
        } else {
            raw_code
        }
    } else if !raw_code.is_empty() {
        raw_code
    } else {
        let s: String = clean_name
            .to_uppercase()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(5)
            .collect();
        if s.is_empty() { "ROOM".to_string() } else { s }
    };

    if !create_as_general && derived_code == "GEN" {
        return Err(AppError::bad_request(
            "Short code GEN is reserved for the #general chatroom.",
        ));
    }

    let base_slug = if create_as_general {
        "general".to_string()
    } else {
        slugify(&clean_name)
    };
    if base_slug.is_empty() || (!create_as_general && base_slug == "general") {
        return Err(AppError::bad_request(
            "Choose a valid, unique chatroom name (or create #general using the General option).",
        ));
    }

    if let Some(existing) = state.db.get_department_by_slug(&base_slug).await? {
        return Err(AppError::conflict(if create_as_general {
            "The #general chatroom already exists. Edit or delete the existing #general room instead.".to_string()
        } else {
            format!(
                "A room named \"{}\" already uses \"{}\". Choose a different name.",
                existing.name, base_slug
            )
        }));
    }

    let accent_color = json_str(&body, "accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or_else(|| {
            if create_as_general {
                "#059669".to_string()
            } else {
                "#DC2626".to_string()
            }
        });

    let mut member_ids = if !is_public {
        parse_member_ids_val(body.get("memberIds"))
    } else {
        Vec::new()
    };
    member_ids.sort_unstable();
    member_ids.dedup();

    let mut valid_members = Vec::new();
    if !member_ids.is_empty() {
        let (ph, vals) = build_in_clause_i64(&member_ids, 1);
        let sql = format!(
            "SELECT id, name, email, phone, role, avatar_color, avatar_url FROM users WHERE id IN ({}) AND is_blocked = false",
            ph
        );
        if let Ok(rows) = state.db.query(&sql, &vals).await {
            valid_members = rows;
        }
    }

    let branding = get_branding_payload(&state.db).await;
    let logo_file = files
        .iter()
        .find(|f| f.field_name == "logo")
        .or_else(|| files.first());
    let logo_url = if let Some(file) = logo_file {
        Some(
            validate_and_store_image(
                &state.storage,
                StorageCategory::Logos,
                "/api/logos",
                file,
                5 * 1024 * 1024,
            )
            .await?,
        )
    } else if create_as_general {
        branding.logo_url.clone()
    } else {
        None
    };

    let now = now_iso();
    let company_email = if create_as_general && !branding.support_email.is_empty() {
        Some(encrypt_text(&branding.support_email))
    } else {
        None
    };
    let company_phone = if create_as_general && !branding.support_phone.is_empty() {
        Some(encrypt_text(&branding.support_phone))
    } else {
        None
    };
    let office_loc = if !branding.center_location.is_empty() {
        Some(encrypt_text(&branding.center_location))
    } else {
        None
    };

    let created_row = state
        .db
        .query_one_opt(
            "INSERT INTO departments (
                slug, name, short_code, description, rules, company_email, company_phone,
                office_location, logo_url, icon_name, accent_color, room_type, created_by_id,
                is_general, is_public, is_approved, is_blocked, created_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,false,$16) RETURNING *",
            &[
                DbVal::Text(base_slug),
                DbVal::Text(clean_name),
                DbVal::Text(derived_code),
                DbVal::Text(encrypt_text(&clean_desc)),
                DbVal::Text(encrypt_text(&clean_rules)),
                DbVal::OptText(company_email),
                DbVal::OptText(company_phone),
                DbVal::OptText(office_loc),
                DbVal::OptText(logo_url.clone()),
                DbVal::Text(if create_as_general { "hash" } else { "messages-square" }.to_string()),
                DbVal::Text(accent_color),
                DbVal::Text(if create_as_general { "general" } else { "custom" }.to_string()),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Bool(create_as_general),
                DbVal::Bool(is_public),
                DbVal::Text(now.clone()),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to create chatroom"))?;
    let created_room = row_to_department(&created_row);

    let mut members_json = Vec::with_capacity(valid_members.len());
    for m in valid_members {
        let uid = m.get_i64("id");
        let _ = state
            .db
            .execute(
                "INSERT INTO room_members (channel_id, user_id, added_by_id, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (channel_id, user_id) DO NOTHING",
                &[
                    DbVal::Int(created_room.id),
                    DbVal::Int(uid),
                    DbVal::OptInt(Some(auth.user.id)),
                    DbVal::Text(now.clone()),
                ],
            )
            .await;
        members_json.push(json!({
            "id": uid,
            "name": m.get_string("name"),
            "email": m.get_string("email"),
            "phone": m.get_string("phone"),
            "role": m.get_string("role"),
            "avatarColor": m.get_string("avatar_color"),
            "avatarUrl": m.get_opt_string("avatar_url"),
            "addedAt": now,
        }));
    }

    state.ws.broadcast_department_updated(created_room.id);
    let mut payload = serialize_channel(&created_room);
    payload["messageCount"] = json!(0);
    payload["openInquiries"] = json!(0);
    payload["clientCount"] = json!(members_json.len());
    payload["memberCount"] = json!(members_json.len());
    payload["members"] = json!(members_json);

    Ok((StatusCode::CREATED, Json(json!({ "chatroom": payload }))))
}

pub async fn update_chatroom(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(room_id): Path<i64>,
    req: Request,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageChatrooms")?;
    if room_id <= 0 {
        return Err(AppError::bad_request("Invalid chatroom ID"));
    }

    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;
    let room = state
        .db
        .get_department_by_id(room_id)
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let rt = get_dept_room_type(&room);
    if rt != "custom" && rt != "general" {
        return Err(AppError::not_found("Centre chatroom not found"));
    }

    let next_name = json_str(&body, "name")
        .map(|s| s.trim().chars().take(120).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| room.name.clone());

    let next_code = json_str(&body, "shortCode")
        .map(|s| {
            s.trim()
                .to_uppercase()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
                .take(6)
                .collect::<String>()
        })
        .filter(|c| !c.is_empty() && (rt == "general" || c != "GEN"))
        .unwrap_or_else(|| room.short_code.clone());

    let next_desc = json_str(&body, "description")
        .map(|s| s.trim().chars().take(600).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| room.description.clone());

    let next_rules = json_str(&body, "rules")
        .map(|s| s.replace("\r\n", "\n").trim().chars().take(6000).collect::<String>())
        .unwrap_or_else(|| room.rules.clone());

    let next_accent = json_str(&body, "accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or_else(|| room.accent_color.clone());

    let next_public = json_bool(&body, "isPublic").unwrap_or(room.is_public);
    let next_blocked = json_bool(&body, "isBlocked").unwrap_or(room.is_blocked);

    let mut next_logo = room.logo_url.clone();
    let logo_file = files
        .iter()
        .find(|f| f.field_name == "logo")
        .or_else(|| files.first());
    if let Some(file) = logo_file {
        let uploaded_url = validate_and_store_image(
            &state.storage,
            StorageCategory::Logos,
            "/api/logos",
            file,
            5 * 1024 * 1024,
        )
        .await?;
        let branding = get_branding_payload(&state.db).await;
        if let Some(ref old_url) = room.logo_url {
            if branding.logo_url.as_deref() != Some(old_url.as_str()) {
                delete_old_logo_file(&state.storage, Some(old_url.as_str())).await;
            }
        }
        next_logo = Some(uploaded_url);
    } else if json_bool(&body, "removeLogo") == Some(true) {
        let branding = get_branding_payload(&state.db).await;
        if let Some(ref old_url) = room.logo_url {
            if branding.logo_url.as_deref() != Some(old_url.as_str()) {
                delete_old_logo_file(&state.storage, Some(old_url.as_str())).await;
            }
        }
        next_logo = None;
    }

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE departments SET name = $1, short_code = $2, description = $3, rules = $4, accent_color = $5, is_public = $6, is_blocked = $7, logo_url = $8 WHERE id = $9 RETURNING *",
            &[
                DbVal::Text(next_name),
                DbVal::Text(next_code),
                DbVal::Text(encrypt_text(&next_desc)),
                DbVal::Text(encrypt_text(&next_rules)),
                DbVal::Text(next_accent),
                DbVal::Bool(next_public),
                DbVal::Bool(next_blocked),
                DbVal::OptText(next_logo),
                DbVal::Int(room.id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let updated = row_to_department(&updated_row);

    state.ws.broadcast_department_updated(room.id);
    Ok(Json(json!({ "chatroom": serialize_channel(&updated) })))
}

pub async fn delete_chatroom(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(room_id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageChatrooms")?;
    if room_id <= 0 {
        return Err(AppError::bad_request("Invalid chatroom ID"));
    }

    let room = state
        .db
        .get_department_by_id(room_id)
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let rt = get_dept_room_type(&room);
    if rt != "custom" && rt != "general" {
        return Err(AppError::not_found("Centre chatroom not found"));
    }

    let room_msgs = state
        .db
        .query(
            "SELECT id FROM messages WHERE channel_id = $1",
            &[DbVal::Int(room.id)],
        )
        .await?;
    for mr in room_msgs {
        unlink_media_for_message(&state.db, &state.storage, mr.get_i64("id")).await;
    }

    let branding = get_branding_payload(&state.db).await;
    if let Some(ref old_url) = room.logo_url {
        if branding.logo_url.as_deref() != Some(old_url.as_str()) {
            delete_old_logo_file(&state.storage, Some(old_url.as_str())).await;
        }
    }

    state
        .db
        .execute("DELETE FROM departments WHERE id = $1", &[DbVal::Int(room.id)])
        .await?;
    state.ws.broadcast_department_updated(room.id);
    Ok(Json(json!({ "ok": true })))
}

async fn load_chatroom_members_json(state: &AppState, channel_id: i64) -> AppResult<Vec<Value>> {
    let rows = state
        .db
        .query(
            "SELECT rm.user_id, rm.created_at AS added_at, u.name, u.email, u.phone, u.role, u.avatar_color, u.avatar_url
             FROM room_members rm
             INNER JOIN users u ON rm.user_id = u.id
             WHERE rm.channel_id = $1",
            &[DbVal::Int(channel_id)],
        )
        .await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get_i64("user_id"),
                "name": r.get_string("name"),
                "email": r.get_string("email"),
                "phone": r.get_string("phone"),
                "role": r.get_string("role"),
                "avatarColor": r.get_string("avatar_color"),
                "avatarUrl": r.get_opt_string("avatar_url"),
                "addedAt": r.get_string("added_at"),
            })
        })
        .collect())
}

pub async fn list_chatroom_members(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(room_id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageChatrooms")?;
    if room_id <= 0 {
        return Err(AppError::bad_request("Invalid chatroom ID"));
    }

    let room = state
        .db
        .get_department_by_id(room_id)
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let rt = get_dept_room_type(&room);
    if rt != "custom" && rt != "general" {
        return Err(AppError::not_found("Centre chatroom not found"));
    }

    let members = load_chatroom_members_json(&state, room.id).await?;
    Ok(Json(json!({ "members": members })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddChatroomMembersBody {
    pub user_id: Option<i64>,
    pub user_ids: Option<Vec<i64>>,
}

pub async fn add_chatroom_members(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(room_id): Path<i64>,
    Json(body): Json<AddChatroomMembersBody>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageChatrooms")?;
    if room_id <= 0 {
        return Err(AppError::bad_request("Invalid chatroom ID"));
    }

    let room = state
        .db
        .get_department_by_id(room_id)
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let rt = get_dept_room_type(&room);
    if rt != "custom" && rt != "general" {
        return Err(AppError::not_found("Centre chatroom not found"));
    }

    let mut target_ids = Vec::new();
    if let Some(list) = body.user_ids {
        for id in list {
            if id > 0 {
                target_ids.push(id);
            }
        }
    }
    if let Some(uid) = body.user_id {
        if uid > 0 {
            target_ids.push(uid);
        }
    }
    target_ids.sort_unstable();
    target_ids.dedup();

    if target_ids.is_empty() {
        return Err(AppError::bad_request("Select at least one user to add."));
    }

    let (ph, vals) = build_in_clause_i64(&target_ids, 1);
    let sql = format!(
        "SELECT id FROM users WHERE id IN ({}) AND is_blocked = false",
        ph
    );
    let valid_users = state.db.query(&sql, &vals).await?;
    if valid_users.is_empty() {
        return Err(AppError::not_found("No eligible active users found."));
    }

    let now = now_iso();
    for u in valid_users {
        let uid = u.get_i64("id");
        let _ = state
            .db
            .execute(
                "INSERT INTO room_members (channel_id, user_id, added_by_id, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT (channel_id, user_id) DO NOTHING",
                &[
                    DbVal::Int(room.id),
                    DbVal::Int(uid),
                    DbVal::OptInt(Some(auth.user.id)),
                    DbVal::Text(now.clone()),
                ],
            )
            .await;
    }

    state.ws.broadcast_department_updated(room.id);
    let members = load_chatroom_members_json(&state, room.id).await?;
    Ok(Json(json!({ "ok": true, "members": members })))
}

pub async fn remove_chatroom_member(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((room_id, target_user_id)): Path<(i64, i64)>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageChatrooms")?;
    if room_id <= 0 || target_user_id <= 0 {
        return Err(AppError::bad_request("Invalid chatroom or user ID"));
    }

    let room = state
        .db
        .get_department_by_id(room_id)
        .await?
        .ok_or_else(|| AppError::not_found("Centre chatroom not found"))?;
    let rt = get_dept_room_type(&room);
    if rt != "custom" && rt != "general" {
        return Err(AppError::not_found("Centre chatroom not found"));
    }

    state
        .db
        .execute(
            "DELETE FROM room_members WHERE channel_id = $1 AND user_id = $2",
            &[DbVal::Int(room.id), DbVal::Int(target_user_id)],
        )
        .await?;

    state.ws.broadcast_department_updated(room.id);
    let members = load_chatroom_members_json(&state, room.id).await?;
    Ok(Json(json!({ "ok": true, "members": members })))
}
