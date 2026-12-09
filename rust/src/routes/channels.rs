use axum::{
    extract::{ConnectInfo, Path, Query, Request, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::net::SocketAddr;
use uuid::Uuid;

use crate::auth::{
    record_compliance_audit, serialize_user, AuthContext, OptionalAuthContext,
};
use crate::biometrics::{
    delete_face_file, store_face_snapshot_data_url, verify_live_face_against_reference,
};
use crate::crypto::{encrypt_text, hash_password};
use crate::db::{
    helpers::{
        build_in_clause_i64, can_user_access_centre_room, delete_old_logo_file,
        find_active_department_data_access_grant, find_duplicate_user, find_user_by_identifier,
        future_iso_millis, get_branding_payload, get_dept_room_type, get_face_verification_mode,
        get_message_media_limit_bytes, get_message_media_limit_mb, get_reactions_for_message,
        has_full_citizen_data_access, hydrate_messages, is_citizen_associated_with_department,
        now_iso, pick_avatar_color, row_to_department_data_access_request, row_to_face_verification,
        serialize_channel, serialize_face_verification, unlink_media_for_message,
        DEPARTMENT_DATA_ACCESS_TTL_MS,
    },
    models::{
        DepartmentDataAccessRequestRow, DepartmentRow, FaceMatchAssessment, InquiryTicketRow,
    },
    row_to_department, row_to_media_asset, row_to_message, row_to_user, DbRow, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::notifications::{send_email_notification, send_push_to_users};
use crate::rate_limit::extract_client_ip;
use crate::routes::multipart_util::{
    json_bool, json_i64, json_str, parse_multipart_or_json, validate_and_store_image,
};
use crate::state::AppState;
use crate::storage::StorageCategory;
use crate::validation::{
    classify_attachment_kind, encode_uri_component, escape_html, evaluate_password_strength,
    mask_pii_value, validate_kenyan_national_id,
    validate_kenyan_phone, validate_kenyan_support_phone,
};

const VALID_PRIORITIES: &[&str] = &["urgent", "high", "normal", "low"];
const VALID_LANES: &[&str] = &[
    "intake",
    "triage",
    "processing",
    "ready_collection",
    "escalated",
];
const VALID_TICKET_STATUSES: &[&str] = &[
    "open",
    "in_progress",
    "waiting_citizen",
    "escalated",
    "resolved",
];
const VALID_DATA_ACCESS_SCOPES: &[&str] = &["national_id", "face", "contact", "all"];
const VALID_DATA_ACCESS_PURPOSES: &[&str] = &[
    "identity_verification",
    "record_lookup",
    "eligibility_check",
    "citizen_support",
    "other",
];

fn client_ip_from(headers: &HeaderMap, remote: Option<ConnectInfo<SocketAddr>>) -> String {
    let r = remote.map(|c| c.0.ip().to_string());
    extract_client_ip(headers, r.as_deref())
}

async fn get_department_by_slug(db: &crate::db::Database, slug: &str) -> Option<DepartmentRow> {
    db.query_one_opt(
        "SELECT * FROM departments WHERE slug = $1 LIMIT 1",
        &[DbVal::Text(slug.trim().to_string())],
    )
    .await
    .ok()
    .flatten()
    .map(|r| row_to_department(&r))
}

fn row_to_inquiry_ticket(r: &DbRow) -> InquiryTicketRow {
    InquiryTicketRow {
        id: r.get_i64("id"),
        channel_id: r.get_i64("channel_id"),
        citizen_id: r.get_i64("citizen_id"),
        status: r.get_string("status"),
        priority: r.get_string("priority"),
        queue_lane: r.get_string("queue_lane"),
        priority_order: r.get_i64("priority_order"),
        assigned_officer_id: r.get_opt_i64("assigned_officer_id"),
        assigned_by_id: r.get_opt_i64("assigned_by_id"),
        assigned_at: r.get_opt_string("assigned_at"),
        escalated_to_channel_id: r.get_opt_i64("escalated_to_channel_id"),
        escalation_note: r.get_string("escalation_note"),
        internal_notes: r.get_string("internal_notes"),
        updated_by_id: r.get_opt_i64("updated_by_id"),
        resolved_at: r.get_opt_string("resolved_at"),
        created_at: r.get_string("created_at"),
        updated_at: r.get_string("updated_at"),
    }
}

fn serialize_ticket(t: &InquiryTicketRow) -> Value {
    json!({
        "id": t.id,
        "channelId": t.channel_id,
        "citizenId": t.citizen_id,
        "status": t.status,
        "priority": t.priority,
        "queueLane": t.queue_lane,
        "priorityOrder": t.priority_order,
        "assignedOfficerId": t.assigned_officer_id,
        "assignedById": t.assigned_by_id,
        "assignedAt": t.assigned_at,
        "escalatedToChannelId": t.escalated_to_channel_id,
        "escalationNote": t.escalation_note,
        "internalNotes": t.internal_notes,
        "updatedById": t.updated_by_id,
        "resolvedAt": t.resolved_at,
        "createdAt": t.created_at,
        "updatedAt": t.updated_at,
    })
}

fn serialize_data_access_grant_full(g: &DepartmentDataAccessRequestRow) -> Value {
    json!({
        "id": g.id,
        "channelId": g.channel_id,
        "requestedById": g.requested_by_id,
        "citizenId": g.citizen_id,
        "scope": g.scope,
        "purpose": g.purpose,
        "reason": g.reason,
        "status": g.status,
        "decisionMode": g.decision_mode,
        "decisionNote": g.decision_note,
        "expiresAt": g.expires_at,
        "revokedAt": g.revoked_at,
        "revokedById": g.revoked_by_id,
        "accessCount": g.access_count,
        "lastAccessedAt": g.last_accessed_at,
        "createdAt": g.created_at,
    })
}

fn matches_mention_token(text_body: &str, token: &str) -> bool {
    let clean = token.trim();
    if clean.is_empty() {
        return false;
    }
    let escaped = regex::escape(clean);
    let pattern = format!(r"(?i)(?:^|\s)@{}(?=$|\s|[.,!?:;)])", escaped);
    regex::Regex::new(&pattern)
        .map(|re| re.is_match(text_body))
        .unwrap_or(false)
}

pub async fn public_department(
    State(state): State<AppState>,
    opt_auth: OptionalAuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved {
        return Err(AppError::not_found("Department not found"));
    }

    let joined_count = state
        .db
        .query_one_opt(
            "SELECT count(*) AS cnt FROM user_departments WHERE department_id = $1",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);

    let mut is_joined = false;
    if let Some(ref viewer) = opt_auth.user {
        let link = state
            .db
            .query_one_opt(
                "SELECT id FROM user_departments WHERE user_id = $1 AND department_id = $2 LIMIT 1",
                &[DbVal::Int(viewer.id), DbVal::Int(dept.id)],
            )
            .await?;
        is_joined = link.is_some();
    }

    let all_depts = state
        .db
        .query("SELECT * FROM departments ORDER BY name ASC", &[])
        .await?
        .into_iter()
        .map(|r| row_to_department(&r))
        .collect::<Vec<_>>();

    let other_departments: Vec<Value> = all_depts
        .into_iter()
        .filter(|d| {
            !d.is_general
                && get_dept_room_type(d) == "department"
                && !d.is_blocked
                && d.is_approved
                && d.is_public
                && d.id != dept.id
        })
        .map(|d| {
            json!({
                "id": d.id,
                "slug": d.slug,
                "name": d.name,
                "shortCode": d.short_code,
                "logoUrl": d.logo_url,
                "counterNumber": d.counter_number,
                "officeLocation": d.office_location,
            })
        })
        .collect();

    Ok(Json(json!({
        "department": {
            "id": dept.id,
            "slug": dept.slug,
            "name": dept.name,
            "shortCode": dept.short_code,
            "description": dept.description,
            "rules": dept.rules,
            "companyEmail": dept.company_email,
            "companyPhone": dept.company_phone,
            "registrationNumber": dept.registration_number,
            "officeLocation": dept.office_location,
            "counterNumber": dept.counter_number,
            "floorWing": dept.floor_wing,
            "serviceHours": dept.service_hours,
            "servicesOffered": dept.services_offered,
            "logoUrl": dept.logo_url,
            "accentColor": dept.accent_color,
            "isPublic": dept.is_public,
            "isBlocked": dept.is_blocked,
            "requiresFaceVerification": dept.requires_face_verification,
        },
        "joinedCount": joined_count,
        "isJoined": is_joined,
        "otherDepartments": other_departments,
        "branding": get_branding_payload(&state.db).await,
    })))
}

pub async fn list_channels(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    let user = &auth.user;
    let all_depts: Vec<DepartmentRow> = state
        .db
        .query("SELECT * FROM departments ORDER BY id ASC", &[])
        .await?
        .into_iter()
        .map(|r| row_to_department(&r))
        .filter(|d| d.is_general || d.is_approved)
        .collect();

    let custom_membership_rows = state
        .db
        .query(
            "SELECT channel_id FROM room_members WHERE user_id = $1",
            &[DbVal::Int(user.id)],
        )
        .await?;
    let my_custom_room_ids: HashSet<i64> = custom_membership_rows
        .into_iter()
        .map(|r| r.get_i64("channel_id"))
        .collect();

    let mut joined_dept_ids: HashSet<i64> = HashSet::new();
    if user.role == "citizen" {
        let sub_rows = state
            .db
            .query(
                "SELECT department_id FROM user_departments WHERE user_id = $1",
                &[DbVal::Int(user.id)],
            )
            .await?;
        for r in sub_rows {
            joined_dept_ids.insert(r.get_i64("department_id"));
        }
        let msg_depts = state
            .db
            .query(
                "SELECT DISTINCT channel_id FROM messages WHERE citizen_id = $1",
                &[DbVal::Int(user.id)],
            )
            .await?;
        for r in msg_depts {
            joined_dept_ids.insert(r.get_i64("channel_id"));
        }
    }

    let visible_depts: Vec<&DepartmentRow> = all_depts
        .iter()
        .filter(|d| {
            let rt = get_dept_room_type(d);
            if rt == "general" || rt == "custom" {
                if user.role == "admin" || user.has_right("canManageChatrooms") {
                    return true;
                }
                if d.is_blocked {
                    return false;
                }
                return d.is_public || my_custom_room_ids.contains(&d.id);
            }
            if user.role == "department" {
                return Some(d.id) == user.department_id;
            }
            if user.role == "citizen" {
                return joined_dept_ids.contains(&d.id);
            }
            true
        })
        .collect();

    let visible_room_ids: Vec<i64> = visible_depts.iter().map(|d| d.id).collect();
    let room_channel_ids: Vec<i64> = visible_depts
        .iter()
        .filter(|d| {
            let rt = get_dept_room_type(d);
            rt == "general" || rt == "custom"
        })
        .map(|d| d.id)
        .collect();
    let dept_channel_ids: Vec<i64> = visible_depts
        .iter()
        .filter(|d| get_dept_room_type(d) == "department")
        .map(|d| d.id)
        .collect();

    let mut channel_msg_counts: HashMap<i64, i64> = HashMap::new();
    if !visible_room_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&visible_room_ids, 1);
        let sql = format!(
            "SELECT channel_id, count(*) AS cnt FROM messages WHERE channel_id IN ({}) GROUP BY channel_id",
            in_c
        );
        for r in state.db.query(&sql, &vals).await? {
            channel_msg_counts.insert(r.get_i64("channel_id"), r.get_i64("cnt"));
        }
    }

    let mut room_member_counts: HashMap<i64, i64> = HashMap::new();
    if !room_channel_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&room_channel_ids, 1);
        let sql = format!(
            "SELECT channel_id, count(*) AS cnt FROM room_members WHERE channel_id IN ({}) GROUP BY channel_id",
            in_c
        );
        for r in state.db.query(&sql, &vals).await? {
            room_member_counts.insert(r.get_i64("channel_id"), r.get_i64("cnt"));
        }
    }

    let mut citizen_msg_counts: HashMap<i64, i64> = HashMap::new();
    if user.role == "citizen" && !dept_channel_ids.is_empty() {
        let (in_c, mut vals) = build_in_clause_i64(&dept_channel_ids, 1);
        let cid_idx = vals.len() + 1;
        vals.push(DbVal::Int(user.id));
        let sql = format!(
            "SELECT channel_id, count(*) AS cnt FROM messages WHERE channel_id IN ({}) AND citizen_id = ${} GROUP BY channel_id",
            in_c, cid_idx
        );
        for r in state.db.query(&sql, &vals).await? {
            citizen_msg_counts.insert(r.get_i64("channel_id"), r.get_i64("cnt"));
        }
    }

    let mut open_threads_by_dept: HashMap<i64, HashSet<i64>> = HashMap::new();
    let mut clients_by_dept: HashMap<i64, HashSet<i64>> = HashMap::new();

    if user.role != "citizen" && !dept_channel_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&dept_channel_ids, 1);
        let thread_sql = format!(
            "SELECT channel_id, citizen_id, max(case when status = 'open' then 1 else 0 end) AS has_open FROM messages WHERE channel_id IN ({}) AND citizen_id IS NOT NULL GROUP BY channel_id, citizen_id",
            in_c
        );
        for r in state.db.query(&thread_sql, &vals).await? {
            let cid = match r.get_opt_i64("citizen_id") {
                Some(v) => v,
                None => continue,
            };
            let ch_id = r.get_i64("channel_id");
            clients_by_dept.entry(ch_id).or_default().insert(cid);
            if r.get_i64("has_open") == 1 {
                open_threads_by_dept.entry(ch_id).or_default().insert(cid);
            }
        }

        let joined_sql = format!(
            "SELECT department_id, user_id FROM user_departments WHERE department_id IN ({})",
            in_c
        );
        for r in state.db.query(&joined_sql, &vals).await? {
            clients_by_dept
                .entry(r.get_i64("department_id"))
                .or_default()
                .insert(r.get_i64("user_id"));
        }
    }

    let enriched: Vec<Value> = visible_depts
        .iter()
        .map(|dept| {
            let rt = get_dept_room_type(dept);
            let mut msg_count = 0i64;
            let mut open_inquiries = 0usize;
            let mut client_count = 0usize;
            let mut member_count = 0usize;

            if rt == "general" || rt == "custom" {
                msg_count = *channel_msg_counts.get(&dept.id).unwrap_or(&0);
                member_count = *room_member_counts.get(&dept.id).unwrap_or(&0) as usize;
                client_count = member_count;
            } else if user.role == "citizen" {
                msg_count = *citizen_msg_counts.get(&dept.id).unwrap_or(&0);
            } else {
                msg_count = *channel_msg_counts.get(&dept.id).unwrap_or(&0);
                open_inquiries = open_threads_by_dept
                    .get(&dept.id)
                    .map(|s| s.len())
                    .unwrap_or(0);
                client_count = clients_by_dept
                    .get(&dept.id)
                    .map(|s| s.len())
                    .unwrap_or(0);
            }

            let mut obj = serialize_channel(dept);
            obj["messageCount"] = json!(msg_count);
            obj["openInquiries"] = json!(open_inquiries);
            obj["clientCount"] = json!(client_count);
            obj["memberCount"] = json!(member_count);
            obj
        })
        .collect();

    let available_departments: Vec<Value> = if user.role == "citizen" {
        all_depts
            .iter()
            .filter(|d| {
                !d.is_general
                    && get_dept_room_type(d) == "department"
                    && !d.is_blocked
                    && d.is_public
            })
            .map(|d| {
                let mut obj = serialize_channel(d);
                obj["roomType"] = json!("department");
                obj["isBlocked"] = json!(false);
                obj["isJoined"] = json!(joined_dept_ids.contains(&d.id));
                obj
            })
            .collect()
    } else {
        Vec::new()
    };

    Ok(Json(json!({
        "channels": enriched,
        "availableDepartments": available_departments,
        "branding": get_branding_payload(&state.db).await,
        "onlineUserIds": state.ws.get_online_user_ids(),
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionsBody {
    pub department_ids: Option<Vec<Value>>,
    pub replace: Option<bool>,
}

pub async fn save_subscriptions(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<SubscriptionsBody>,
) -> AppResult<Json<Value>> {
    if auth.user.role != "citizen" {
        return Err(AppError::forbidden(
            "Department subscriptions apply to citizen accounts.",
        ));
    }

    let requested_ids: Vec<i64> = body
        .department_ids
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| match v {
            Value::Number(n) => n.as_i64(),
            Value::String(s) => s.trim().parse::<i64>().ok(),
            _ => None,
        })
        .filter(|id| *id > 0)
        .collect();

    let mut valid_ids = Vec::new();
    if !requested_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&requested_ids, 1);
        let sql = format!(
            "SELECT id FROM departments WHERE id IN ({}) AND is_general = FALSE AND room_type = 'department' AND is_approved = TRUE AND is_blocked = FALSE",
            in_c
        );
        for r in state.db.query(&sql, &vals).await? {
            valid_ids.push(r.get_i64("id"));
        }
    }

    let now = now_iso();
    if body.replace.unwrap_or(false) {
        state
            .db
            .execute(
                "DELETE FROM user_departments WHERE user_id = $1",
                &[DbVal::Int(auth.user.id)],
            )
            .await?;
    }

    for dept_id in &valid_ids {
        state
            .db
            .execute(
                "INSERT INTO user_departments (user_id, department_id, created_at) VALUES ($1, $2, $3) ON CONFLICT (user_id, department_id) DO NOTHING",
                &[
                    DbVal::Int(auth.user.id),
                    DbVal::Int(*dept_id),
                    DbVal::Text(now.clone()),
                ],
            )
            .await?;
        state.ws.broadcast_department_updated(*dept_id);
    }

    Ok(Json(json!({
        "ok": true,
        "subscribedDepartmentIds": valid_ids,
    })))
}

pub async fn join_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found or pending approval."));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved {
        return Err(AppError::not_found("Department not found or pending approval."));
    }
    if auth.user.role != "citizen" {
        return Err(AppError::forbidden(
            "Only citizen accounts join department chats.",
        ));
    }
    if dept.is_blocked {
        return Err(AppError::forbidden(
            "This department room is currently blocked by the centre administrator.",
        ));
    }

    state
        .db
        .execute(
            "INSERT INTO user_departments (user_id, department_id, created_at) VALUES ($1, $2, $3) ON CONFLICT (user_id, department_id) DO NOTHING",
            &[
                DbVal::Int(auth.user.id),
                DbVal::Int(dept.id),
                DbVal::Text(now_iso()),
            ],
        )
        .await?;

    state.ws.broadcast_department_updated(dept.id);
    Ok(Json(json!({
        "ok": true,
        "joined": true,
        "department": serialize_channel(&dept),
    })))
}

pub async fn leave_department(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    if auth.user.role != "citizen" {
        return Err(AppError::forbidden(
            "Only citizen accounts manage department memberships.",
        ));
    }
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" {
        return Err(AppError::not_found("Department not found"));
    }

    let personal_msgs = state
        .db
        .query(
            "SELECT id FROM messages WHERE channel_id = $1 AND citizen_id = $2",
            &[DbVal::Int(dept.id), DbVal::Int(auth.user.id)],
        )
        .await?;

    let msg_ids: Vec<i64> = personal_msgs.iter().map(|r| r.get_i64("id")).collect();
    for &mid in &msg_ids {
        unlink_media_for_message(&state.db, &state.storage, mid).await;
    }

    state
        .db
        .execute(
            "DELETE FROM messages WHERE channel_id = $1 AND citizen_id = $2",
            &[DbVal::Int(dept.id), DbVal::Int(auth.user.id)],
        )
        .await?;
    state
        .db
        .execute(
            "DELETE FROM user_departments WHERE user_id = $1 AND department_id = $2",
            &[DbVal::Int(auth.user.id), DbVal::Int(dept.id)],
        )
        .await?;

    for mid in &msg_ids {
        state
            .ws
            .broadcast_message_deleted(&state.db, *mid, dept.id, false, Some(auth.user.id))
            .await;
    }
    state.ws.broadcast_department_updated(dept.id);

    Ok(Json(json!({
        "ok": true,
        "joined": false,
        "deletedMessages": msg_ids.len(),
    })))
}

pub async fn clear_my_department_chats(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    if auth.user.role != "citizen" {
        return Err(AppError::forbidden(
            "Only citizen accounts can clear personal inquiry threads.",
        ));
    }
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let personal_msgs = state
        .db
        .query(
            "SELECT id FROM messages WHERE channel_id = $1 AND citizen_id = $2",
            &[DbVal::Int(dept.id), DbVal::Int(auth.user.id)],
        )
        .await?;
    let msg_ids: Vec<i64> = personal_msgs.iter().map(|r| r.get_i64("id")).collect();

    for &mid in &msg_ids {
        unlink_media_for_message(&state.db, &state.storage, mid).await;
    }

    state
        .db
        .execute(
            "DELETE FROM messages WHERE channel_id = $1 AND citizen_id = $2",
            &[DbVal::Int(dept.id), DbVal::Int(auth.user.id)],
        )
        .await?;

    for mid in &msg_ids {
        state
            .ws
            .broadcast_message_deleted(&state.db, *mid, dept.id, false, Some(auth.user.id))
            .await;
    }
    state.ws.broadcast_department_updated(dept.id);

    Ok(Json(json!({
        "ok": true,
        "deletedMessages": msg_ids.len(),
    })))
}

pub async fn get_department_settings(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let can_manage = auth.user.has_right("canManageDepartments");
    if !can_manage && (auth.user.role != "department" || auth.user.department_id != Some(dept.id)) {
        return Err(AppError::forbidden(
            "Only assigned department officers or authorized centre managers can view desk settings.",
        ));
    }

    Ok(Json(json!({
        "department": serialize_channel(&dept),
    })))
}

pub async fn update_department_settings(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    req: Request,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let can_manage = auth.user.has_right("canManageDepartments");
    if !dept.is_approved && !can_manage {
        return Err(AppError::forbidden(
            "This department desk is pending approval by the centre administrator or manager.",
        ));
    }
    if !can_manage && (auth.user.role != "department" || auth.user.department_id != Some(dept.id)) {
        return Err(AppError::forbidden(
            "Only assigned department officers or authorized centre managers can update this department.",
        ));
    }
    if dept.is_blocked && !can_manage {
        return Err(AppError::forbidden(
            "This department desk is currently blocked by the centre administrator.",
        ));
    }

    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;

    let mut set_clauses: Vec<String> = Vec::new();
    let mut vals: Vec<DbVal> = Vec::new();
    let mut push_set = |col: &str, v: DbVal| {
        let idx = vals.len() + 1;
        set_clauses.push(format!("{} = ${}", col, idx));
        vals.push(v);
    };

    if let Some(name) = json_str(&body, "name").map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        push_set("name", DbVal::Text(name.chars().take(100).collect()));
    }
    if let Some(sc) = json_str(&body, "shortCode")
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
    {
        push_set("short_code", DbVal::Text(sc.chars().take(6).collect()));
    }
    if let Some(desc) = json_str(&body, "description")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
    {
        let clean: String = desc.chars().take(600).collect();
        push_set("description", DbVal::Text(encrypt_text(&clean)));
    }
    if let Some(rules) = json_str(&body, "rules") {
        let clean: String = rules.replace("\r\n", "\n").trim().chars().take(6000).collect();
        push_set("rules", DbVal::Text(encrypt_text(&clean)));
    }
    if let Some(email) = json_str(&body, "companyEmail") {
        let clean = email.trim().to_lowercase();
        if !clean.is_empty() && !clean.contains('@') {
            return Err(AppError::bad_request(
                "Enter a valid official department email address.",
            ));
        }
        push_set(
            "company_email",
            DbVal::OptText(if clean.is_empty() {
                None
            } else {
                Some(encrypt_text(&clean))
            }),
        );
    }
    if let Some(phone) = json_str(&body, "companyPhone") {
        let raw = phone.trim();
        if raw.is_empty() {
            push_set("company_phone", DbVal::OptText(None));
        } else {
            let norm = validate_kenyan_support_phone(raw).map_err(AppError::bad_request)?;
            push_set("company_phone", DbVal::OptText(Some(encrypt_text(&norm))));
        }
    }

    let center_branding = get_branding_payload(&state.db).await;
    let configured_loc = center_branding.center_location.trim().to_string();
    if !configured_loc.is_empty() {
        push_set("office_location", DbVal::OptText(Some(encrypt_text(&configured_loc))));
    } else if let Some(loc) = json_str(&body, "officeLocation") {
        let clean: String = loc.trim().chars().take(120).collect();
        push_set(
            "office_location",
            DbVal::OptText(if clean.is_empty() {
                None
            } else {
                Some(encrypt_text(&clean))
            }),
        );
    }

    if let Some(cn) = json_str(&body, "counterNumber") {
        push_set("counter_number", DbVal::Text(cn.trim().chars().take(40).collect()));
    }
    if let Some(fw) = json_str(&body, "floorWing") {
        push_set("floor_wing", DbVal::Text(fw.trim().chars().take(80).collect()));
    }
    if let Some(sh) = json_str(&body, "serviceHours") {
        push_set("service_hours", DbVal::Text(sh.trim().chars().take(100).collect()));
    }
    if let Some(so) = json_str(&body, "servicesOffered") {
        let clean: String = so.trim().chars().take(400).collect();
        push_set("services_offered", DbVal::Text(encrypt_text(&clean)));
    }
    if let Some(color) = json_str(&body, "accentColor") {
        if crate::validation::is_valid_hex_color(&color) {
            push_set("accent_color", DbVal::Text(color));
        }
    }
    if let Some(req_fv) = json_bool(&body, "requiresFaceVerification") {
        push_set("requires_face_verification", DbVal::Bool(req_fv));
    }

    let mut new_logo_url: Option<String> = None;
    if let Some(file) = files.iter().find(|f| f.field_name == "logo") {
        let logo_url = validate_and_store_image(
            &state.storage,
            StorageCategory::Logos,
            "/api/logos",
            file,
            5 * 1024 * 1024,
        )
        .await?;
        push_set("logo_url", DbVal::OptText(Some(logo_url.clone())));
        new_logo_url = Some(logo_url);
    }

    if !set_clauses.is_empty() {
        let id_idx = vals.len() + 1;
        vals.push(DbVal::Int(dept.id));
        let sql = format!(
            "UPDATE departments SET {} WHERE id = ${}",
            set_clauses.join(", "),
            id_idx
        );
        state.db.execute(&sql, &vals).await?;
        if new_logo_url.is_some() {
            delete_old_logo_file(&state.storage, dept.logo_url.as_deref()).await;
        }
        state.ws.broadcast_department_updated(dept.id);
    }

    let updated = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .map(|r| row_to_department(&r))
        .ok_or_else(|| AppError::not_found("Department not found"))?;

    Ok(Json(json!({
        "department": serialize_channel(&updated),
    })))
}

pub async fn get_channel_rules(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let dept = get_department_by_slug(&state.db, &slug).await;
    let can_manage_depts = auth.user.has_right("canManageDepartments");
    let Some(dept) = dept else {
        return Err(AppError::not_found("Room not found"));
    };
    if !dept.is_general && !dept.is_approved && !can_manage_depts {
        return Err(AppError::not_found("Room not found"));
    }

    let rt = get_dept_room_type(&dept);
    if rt == "general" || rt == "custom" {
        if !can_user_access_centre_room(&state.db, &state.ws, &dept, &auth.user).await {
            return Err(AppError::forbidden(
                "You do not have access to this chatroom.",
            ));
        }
    } else if auth.user.role == "department" && auth.user.department_id != Some(dept.id) {
        return Err(AppError::forbidden(
            "Department officers can only view their own department room or accessible centre chatrooms.",
        ));
    }

    let member_count = if rt == "general" || rt == "custom" {
        state
            .db
            .query_one_opt(
                "SELECT count(*) AS cnt FROM room_members WHERE channel_id = $1",
                &[DbVal::Int(dept.id)],
            )
            .await?
            .map(|r| r.get_i64("cnt"))
            .unwrap_or(0)
    } else {
        0
    };

    let mut ch = serialize_channel(&dept);
    ch["memberCount"] = json!(member_count);
    Ok(Json(json!({ "channel": ch })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateRulesBody {
    pub name: Option<Value>,
    pub description: Option<Value>,
    pub rules: Option<Value>,
    pub is_public: Option<Value>,
}

pub async fn update_channel_rules(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    Json(body): Json<UpdateRulesBody>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Room not found"));
    };
    let rt = get_dept_room_type(&dept);
    let can_manage_chatrooms = auth.user.has_right("canManageChatrooms");
    let can_manage_departments = auth.user.has_right("canManageDepartments");

    if dept.is_general || rt == "custom" {
        if !can_manage_chatrooms {
            return Err(AppError::forbidden(
                "Only administrators or managers with Centre chatrooms rights can update this chatroom.",
            ));
        }
    } else {
        let is_assigned = auth.user.role == "department" && auth.user.department_id == Some(dept.id);
        if !can_manage_departments && !is_assigned {
            return Err(AppError::forbidden(
                "Only authorized managers or assigned department desk officers can edit this department room.",
            ));
        }
        if !dept.is_approved && !can_manage_departments {
            return Err(AppError::forbidden(
                "This department desk is awaiting approval by centre management.",
            ));
        }
        if dept.is_blocked && !can_manage_departments {
            return Err(AppError::forbidden(
                "This department room is currently blocked by centre management.",
            ));
        }
    }

    let Some(Value::String(desc_raw)) = body.description else {
        return Err(AppError::bad_request(
            "Both description and rules text fields are required.",
        ));
    };
    let Some(Value::String(rules_raw)) = body.rules else {
        return Err(AppError::bad_request(
            "Both description and rules text fields are required.",
        ));
    };

    let clean_desc: String = desc_raw.trim().chars().take(600).collect();
    let clean_rules: String = rules_raw.replace("\r\n", "\n").trim().chars().take(6000).collect();

    let can_rename = if dept.is_general || rt == "custom" {
        can_manage_chatrooms
    } else {
        can_manage_departments
    };

    let mut next_name = dept.name.clone();
    if let Some(Value::String(raw_name)) = body.name {
        let cleaned: String = raw_name
            .trim()
            .trim_start_matches('#')
            .trim()
            .chars()
            .take(120)
            .collect();
        if can_rename {
            if cleaned.is_empty() {
                return Err(AppError::bad_request("Chatroom name cannot be empty."));
            }
            next_name = cleaned;
        } else if !cleaned.is_empty() && cleaned != dept.name {
            return Err(AppError::forbidden(
                "Only centre administrators or authorized managers can rename a room.",
            ));
        }
    }

    let next_public = match body.is_public {
        Some(Value::Bool(b)) => b,
        _ => dept.is_public,
    };

    state
        .db
        .execute(
            "UPDATE departments SET name = $1, description = $2, rules = $3, is_public = $4 WHERE id = $5",
            &[
                DbVal::Text(next_name),
                DbVal::Text(encrypt_text(&clean_desc)),
                DbVal::Text(encrypt_text(&clean_rules)),
                DbVal::Bool(next_public),
                DbVal::Int(dept.id),
            ],
        )
        .await?;

    state.ws.broadcast_department_updated(dept.id);

    let updated = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .map(|r| row_to_department(&r))
        .ok_or_else(|| AppError::not_found("Room not found"))?;
    let updated_rt = get_dept_room_type(&updated);
    let member_count = if updated_rt == "general" || updated_rt == "custom" {
        state
            .db
            .query_one_opt(
                "SELECT count(*) AS cnt FROM room_members WHERE channel_id = $1",
                &[DbVal::Int(updated.id)],
            )
            .await?
            .map(|r| r.get_i64("cnt"))
            .unwrap_or(0)
    } else {
        0
    };

    let mut ch = serialize_channel(&updated);
    ch["memberCount"] = json!(member_count);
    Ok(Json(json!({ "channel": ch })))
}

pub async fn list_channel_inquiries(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Channel not found"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" {
        return Ok(Json(json!({ "inquiries": [] })));
    }
    if !dept.is_approved {
        return Err(AppError::forbidden("Department desk is pending approval."));
    }
    if auth.user.role == "citizen" {
        return Err(AppError::forbidden("Access denied"));
    }
    if auth.user.role == "department" && auth.user.department_id != Some(dept.id) {
        return Err(AppError::forbidden(
            "You can only view inquiries in your assigned department",
        ));
    }

    struct AggThread {
        citizen_id: i64,
        last_message: String,
        last_message_at: String,
        message_count: i64,
        status: String,
    }

    let mut thread_aggs = state
        .db
        .query(
            "SELECT citizen_id, count(*) AS message_count, max(id) AS latest_id FROM messages WHERE channel_id = $1 AND citizen_id IS NOT NULL GROUP BY citizen_id",
            &[DbVal::Int(dept.id)],
        )
        .await?;

    thread_aggs.sort_by(|a, b| b.get_i64("latest_id").cmp(&a.get_i64("latest_id")));

    let latest_ids: Vec<i64> = thread_aggs
        .iter()
        .map(|r| r.get_i64("latest_id"))
        .filter(|id| *id > 0)
        .collect();

    let mut latest_msg_map: HashMap<i64, DbRow> = HashMap::new();
    if !latest_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&latest_ids, 1);
        let sql = format!(
            "SELECT id, citizen_id, content, attachment_name, created_at, status FROM messages WHERE id IN ({})",
            in_c
        );
        for r in state.db.query(&sql, &vals).await? {
            latest_msg_map.insert(r.get_i64("id"), r);
        }
    }

    let mut citizen_map: HashMap<i64, AggThread> = HashMap::new();
    for agg in &thread_aggs {
        let Some(cid) = agg.get_opt_i64("citizen_id") else {
            continue;
        };
        let lid = agg.get_i64("latest_id");
        let Some(latest) = latest_msg_map.get(&lid) else {
            continue;
        };
        let dec_content = latest.get_dec_string("content");
        let dec_attach = latest.get_dec_opt_string("attachment_name");
        let last_message = if !dec_content.is_empty() {
            dec_content
        } else if let Some(a) = dec_attach.filter(|s| !s.is_empty()) {
            a
        } else {
            "Attachment".to_string()
        };
        citizen_map.insert(
            cid,
            AggThread {
                citizen_id: cid,
                last_message,
                last_message_at: latest.get_string("created_at"),
                message_count: agg.get_i64("message_count"),
                status: latest.get_string("status"),
            },
        );
    }

    let joined_rows = state
        .db
        .query(
            "SELECT user_id, created_at FROM user_departments WHERE department_id = $1",
            &[DbVal::Int(dept.id)],
        )
        .await?;
    for jr in joined_rows {
        let uid = jr.get_i64("user_id");
        citizen_map.entry(uid).or_insert_with(|| AggThread {
            citizen_id: uid,
            last_message: "Joined service desk (no messages yet)".to_string(),
            last_message_at: jr.get_string("created_at"),
            message_count: 0,
            status: "open".to_string(),
        });
    }

    let ticket_rows: Vec<InquiryTicketRow> = state
        .db
        .query(
            "SELECT * FROM inquiry_tickets WHERE channel_id = $1",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .into_iter()
        .map(|r| row_to_inquiry_ticket(&r))
        .collect();
    let ticket_map: HashMap<i64, &InquiryTicketRow> =
        ticket_rows.iter().map(|t| (t.citizen_id, t)).collect();

    for tk in &ticket_rows {
        citizen_map.entry(tk.citizen_id).or_insert_with(|| AggThread {
            citizen_id: tk.citizen_id,
            last_message: if !tk.escalation_note.is_empty() {
                tk.escalation_note.clone()
            } else {
                "Transferred service inquiry".to_string()
            },
            last_message_at: if !tk.updated_at.is_empty() {
                tk.updated_at.clone()
            } else {
                tk.created_at.clone()
            },
            message_count: 0,
            status: if tk.status == "resolved" {
                "resolved".to_string()
            } else {
                "open".to_string()
            },
        });
    }

    let citizen_ids: Vec<i64> = citizen_map.keys().copied().collect();
    if citizen_ids.is_empty() {
        return Ok(Json(json!({ "inquiries": [] })));
    }

    let (cit_in, cit_vals) = build_in_clause_i64(&citizen_ids, 1);
    let citizen_users = state
        .db
        .query(
            &format!("SELECT * FROM users WHERE id IN ({})", cit_in),
            &cit_vals,
        )
        .await?
        .into_iter()
        .map(|r| row_to_user(&r))
        .collect::<Vec<_>>();
    let profile_map: HashMap<i64, _> = citizen_users.into_iter().map(|u| (u.id, u)).collect();

    let (fv_in, mut fv_vals) = build_in_clause_i64(&citizen_ids, 2);
    fv_vals.insert(0, DbVal::Int(dept.id));
    let face_rows = state
        .db
        .query(
            &format!(
                "SELECT * FROM face_verifications WHERE channel_id = $1 AND user_id IN ({}) ORDER BY id DESC",
                fv_in
            ),
            &fv_vals,
        )
        .await?
        .into_iter()
        .map(|r| row_to_face_verification(&r))
        .collect::<Vec<_>>();

    let mut latest_face_map = HashMap::new();
    for fv in face_rows {
        latest_face_map.entry(fv.user_id).or_insert(fv);
    }

    let verified_account_rows = state
        .db
        .query(
            &format!(
                "SELECT user_id, max(coalesce(completed_at, reviewed_at, created_at)) AS verified_at FROM face_verifications WHERE user_id IN ({}) AND status = 'verified' GROUP BY user_id",
                cit_in
            ),
            &cit_vals,
        )
        .await?;
    let mut verified_account_map: HashMap<i64, String> = HashMap::new();
    for r in verified_account_rows {
        if let Some(va) = r.get_opt_string("verified_at") {
            verified_account_map.insert(r.get_i64("user_id"), va);
        }
    }

    let mut staff_ids_set: HashSet<i64> = HashSet::new();
    for t in &ticket_rows {
        if let Some(id) = t.assigned_officer_id {
            staff_ids_set.insert(id);
        }
    }
    for fv in latest_face_map.values() {
        if let Some(id) = fv.requested_by_id {
            staff_ids_set.insert(id);
        }
        if let Some(id) = fv.reviewed_by_id {
            staff_ids_set.insert(id);
        }
    }

    let mut staff_name_map: HashMap<i64, String> = HashMap::new();
    let staff_ids: Vec<i64> = staff_ids_set.into_iter().collect();
    if !staff_ids.is_empty() {
        let (st_in, st_vals) = build_in_clause_i64(&staff_ids, 1);
        for r in state
            .db
            .query(&format!("SELECT id, name FROM users WHERE id IN ({})", st_in), &st_vals)
            .await?
        {
            staff_name_map.insert(r.get_i64("id"), r.get_string("name"));
        }
    }

    // Active temporary data access grants per citizen
    let now_str = now_iso();
    let (acc_in, mut acc_vals) = build_in_clause_i64(&citizen_ids, 2);
    acc_vals.insert(0, DbVal::Int(dept.id));
    let exp_idx = acc_vals.len() + 1;
    acc_vals.push(DbVal::Text(now_str));
    let grant_rows = state
        .db
        .query(
            &format!(
                "SELECT * FROM department_data_access_requests WHERE channel_id = $1 AND citizen_id IN ({}) AND status = 'approved' AND revoked_at IS NULL AND expires_at > ${} ORDER BY id DESC",
                acc_in, exp_idx
            ),
            &acc_vals,
        )
        .await?
        .into_iter()
        .map(|r| row_to_department_data_access_request(&r))
        .collect::<Vec<_>>();

    let mut grants_by_citizen: HashMap<i64, Vec<DepartmentDataAccessRequestRow>> = HashMap::new();
    for g in grant_rows {
        grants_by_citizen.entry(g.citizen_id).or_default().push(g);
    }

    let caller_has_full_access = has_full_citizen_data_access(&auth.user);

    let priority_rank = |p: &str| -> i64 {
        match p {
            "urgent" => 4,
            "high" => 3,
            "normal" => 2,
            "low" => 1,
            _ => 2,
        }
    };

    let mut inquiry_items: Vec<(i64, String, String, i64, String, Value)> = Vec::new();
    for item in citizen_map.into_values() {
        let profile = profile_map.get(&item.citizen_id);
        let ticket = ticket_map.get(&item.citizen_id).copied();
        let latest_fv = latest_face_map.get(&item.citizen_id);
        let c_grants = grants_by_citizen
            .get(&item.citizen_id)
            .map(|v| v.as_slice())
            .unwrap_or(&[]);

        let mut granted_scopes: Vec<String> = Vec::new();
        let mut seen_scopes: HashSet<String> = HashSet::new();
        let mut active_grants_json: Vec<Value> = Vec::new();
        let mut grant_nid = false;
        let mut grant_face = false;
        let mut grant_contact = false;
        for g in c_grants {
            if seen_scopes.insert(g.scope.clone()) {
                granted_scopes.push(g.scope.clone());
            }
            if g.scope == "national_id" || g.scope == "all" {
                grant_nid = true;
            }
            if g.scope == "face" || g.scope == "all" {
                grant_face = true;
            }
            if g.scope == "contact" || g.scope == "all" {
                grant_contact = true;
            }
            active_grants_json.push(json!({
                "id": g.id,
                "scope": g.scope,
                "purpose": g.purpose,
                "reason": g.reason,
                "expiresAt": g.expires_at,
                "createdAt": g.created_at,
            }));
        }

        let has_nid_access = caller_has_full_access || grant_nid;
        let has_face_access = caller_has_full_access || grant_face;
        let has_contact_access = caller_has_full_access || grant_contact;

        let effective_status = if ticket.map(|t| t.status.as_str()) == Some("resolved")
            || item.status == "resolved"
        {
            "resolved".to_string()
        } else {
            "open".to_string()
        };
        let priority = ticket
            .map(|t| t.priority.clone())
            .unwrap_or_else(|| "normal".to_string());
        let priority_order = ticket.map(|t| t.priority_order).unwrap_or(0);
        let queue_lane = ticket
            .map(|t| t.queue_lane.clone())
            .unwrap_or_else(|| "intake".to_string());
        let ticket_status = ticket
            .map(|t| t.status.clone())
            .unwrap_or_else(|| effective_status.clone());

        let email = profile.map(|p| p.email.as_str()).unwrap_or("");
        let phone = profile.map(|p| p.phone.as_str()).unwrap_or("");
        let nid = profile.map(|p| p.national_id.as_str()).unwrap_or("");

        let latest_fv_json = latest_fv.map(|fv| {
            let mut obj = serialize_face_verification(
                fv,
                false,
                fv.requested_by_id
                    .and_then(|id| staff_name_map.get(&id).map(String::as_str)),
                fv.reviewed_by_id
                    .and_then(|id| staff_name_map.get(&id).map(String::as_str)),
            );
            if !has_face_access {
                obj["snapshotUrl"] = Value::Null;
            }
            obj
        });

        let assigned_officer_id = ticket.and_then(|t| t.assigned_officer_id);
        let assigned_officer_name = assigned_officer_id
            .and_then(|id| staff_name_map.get(&id).cloned());

        let obj = json!({
            "citizenId": item.citizen_id,
            "lastMessage": item.last_message,
            "lastMessageAt": item.last_message_at,
            "messageCount": item.message_count,
            "status": effective_status,
            "citizenName": profile.map(|p| p.name.as_str()).unwrap_or("Citizen"),
            "citizenEmail": if has_contact_access { email } else { "" },
            "citizenPhone": if has_contact_access { phone } else { "" },
            "citizenNationalId": if has_nid_access { nid } else { "" },
            "citizenEmailMasked": if email.is_empty() { String::new() } else { mask_pii_value(email, 4) },
            "citizenPhoneMasked": if phone.is_empty() { String::new() } else { mask_pii_value(phone, 2) },
            "citizenNationalIdMasked": if nid.is_empty() { String::new() } else { mask_pii_value(nid, 2) },
            "citizenHasNationalId": !nid.is_empty(),
            "citizenHasNationalIdCard": profile.and_then(|p| p.national_id_card_url.as_ref()).is_some(),
            "citizenNationalIdStatus": profile.map(|p| p.national_id_status.as_str()).unwrap_or("unverified"),
            "citizenNationalIdKind": profile.map(|p| p.national_id_kind.as_str()).unwrap_or(""),
            "citizenNationalIdCardUrl": if has_nid_access { profile.and_then(|p| p.national_id_card_url.clone()) } else { None },
            "citizenLocation": if has_contact_access { profile.map(|p| p.location.as_str()).unwrap_or("") } else { "" },
            "avatarColor": profile.map(|p| p.avatar_color.as_str()).unwrap_or("#0284C7"),
            "avatarUrl": profile.and_then(|p| p.avatar_url.clone()),
            "citizenHasFaceReference": profile.and_then(|p| p.face_reference_url.as_ref()).is_some(),
            "citizenFaceReferenceUrl": if has_face_access { profile.and_then(|p| p.face_reference_url.clone()) } else { None },
            "citizenFaceCapturedAt": profile.and_then(|p| p.face_captured_at.clone()),
            "citizenHasVerifiedFaceCheck": verified_account_map.contains_key(&item.citizen_id),
            "citizenLatestVerifiedFaceAt": verified_account_map.get(&item.citizen_id).cloned(),
            "citizenDataAccess": {
                "mode": if caller_has_full_access { "admin_full" } else { "request_required" },
                "hasNationalIdAccess": has_nid_access,
                "hasFaceAccess": has_face_access,
                "hasContactAccess": has_contact_access,
                "grantedScopes": granted_scopes,
                "activeGrants": active_grants_json,
            },
            "citizenBlocked": profile.map(|p| p.is_blocked).unwrap_or(false),
            "priority": priority,
            "priorityOrder": priority_order,
            "queueLane": queue_lane,
            "ticketStatus": ticket_status,
            "assignedOfficerId": assigned_officer_id,
            "assignedOfficerName": assigned_officer_name,
            "internalNotes": ticket.map(|t| t.internal_notes.as_str()).unwrap_or(""),
            "escalatedToChannelId": ticket.and_then(|t| t.escalated_to_channel_id),
            "escalationNote": ticket.map(|t| t.escalation_note.as_str()).unwrap_or(""),
            "ticketUpdatedAt": ticket.map(|t| t.updated_at.clone()),
            "latestFaceVerification": latest_fv_json,
        });

        inquiry_items.push((
            if effective_status == "open" { 0 } else { 1 },
            priority,
            effective_status,
            priority_order,
            item.last_message_at,
            obj,
        ));
    }

    inquiry_items.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| priority_rank(&b.1).cmp(&priority_rank(&a.1)))
            .then_with(|| b.3.cmp(&a.3))
            .then_with(|| b.4.cmp(&a.4))
    });

    let inquiries: Vec<Value> = inquiry_items.into_iter().map(|x| x.5).collect();
    Ok(Json(json!({ "inquiries": inquiries })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticipantsQuery {
    pub citizen_id: Option<i64>,
}

pub async fn list_channel_participants(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    Query(query): Query<ParticipantsQuery>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Channel not found"));
    };
    if !dept.is_general && !dept.is_approved {
        return Err(AppError::not_found("Channel not found"));
    }

    let rt = get_dept_room_type(&dept);
    if rt == "general" || rt == "custom" {
        if !can_user_access_centre_room(&state.db, &state.ws, &dept, &auth.user).await {
            return Err(AppError::forbidden(
                "You do not have access to this chatroom.",
            ));
        }
    } else if auth.user.role == "department" && auth.user.department_id != Some(dept.id) {
        return Err(AppError::forbidden(
            "Department staff can only view participants in their own department room or accessible centre chatrooms.",
        ));
    }

    let online_set: HashSet<i64> = state.ws.get_online_user_ids().into_iter().collect();
    let mut participant_rows: Vec<DbRow> = Vec::new();

    if rt == "general" || rt == "custom" {
        if dept.is_public {
            participant_rows = state
                .db
                .query(
                    "SELECT id, name, role, avatar_color, avatar_url, department_id FROM users WHERE is_blocked = FALSE",
                    &[],
                )
                .await?;
        } else {
            let member_ids: Vec<i64> = state
                .db
                .query(
                    "SELECT user_id FROM room_members WHERE channel_id = $1",
                    &[DbVal::Int(dept.id)],
                )
                .await?
                .into_iter()
                .map(|r| r.get_i64("user_id"))
                .collect();
            if member_ids.is_empty() {
                participant_rows = state
                    .db
                    .query(
                        "SELECT id, name, role, avatar_color, avatar_url, department_id FROM users WHERE is_blocked = FALSE AND role = 'admin'",
                        &[],
                    )
                    .await?;
            } else {
                let (in_c, vals) = build_in_clause_i64(&member_ids, 1);
                participant_rows = state
                    .db
                    .query(
                        &format!(
                            "SELECT id, name, role, avatar_color, avatar_url, department_id FROM users WHERE is_blocked = FALSE AND (role = 'admin' OR id IN ({}))",
                            in_c
                        ),
                        &vals,
                    )
                    .await?;
            }
        }
    } else {
        let staff_and_admins = state
            .db
            .query(
                "SELECT id, name, role, avatar_color, avatar_url, department_id FROM users WHERE is_blocked = FALSE AND (role = 'admin' OR (role = 'department' AND department_id = $1))",
                &[DbVal::Int(dept.id)],
            )
            .await?;

        let mut citizen_ids: Vec<i64> = if auth.user.role == "citizen" {
            vec![auth.user.id]
        } else if let Some(cid) = query.citizen_id.filter(|id| *id > 0) {
            vec![cid]
        } else {
            let mut set = HashSet::new();
            for r in state
                .db
                .query(
                    "SELECT user_id FROM user_departments WHERE department_id = $1",
                    &[DbVal::Int(dept.id)],
                )
                .await?
            {
                set.insert(r.get_i64("user_id"));
            }
            for r in state
                .db
                .query(
                    "SELECT DISTINCT citizen_id FROM messages WHERE channel_id = $1 AND citizen_id IS NOT NULL",
                    &[DbVal::Int(dept.id)],
                )
                .await?
            {
                if let Some(cid) = r.get_opt_i64("citizen_id") {
                    set.insert(cid);
                }
            }
            set.into_iter().collect()
        };
        citizen_ids.sort_unstable();
        citizen_ids.dedup();

        let citizen_rows = if !citizen_ids.is_empty() {
            let (in_c, vals) = build_in_clause_i64(&citizen_ids, 1);
            state
                .db
                .query(
                    &format!(
                        "SELECT id, name, role, avatar_color, avatar_url, department_id FROM users WHERE is_blocked = FALSE AND id IN ({})",
                        in_c
                    ),
                    &vals,
                )
                .await?
        } else {
            Vec::new()
        };

        let mut seen = HashSet::new();
        for r in staff_and_admins.into_iter().chain(citizen_rows) {
            if seen.insert(r.get_i64("id")) {
                participant_rows.push(r);
            }
        }
    }

    let mention_depts: Vec<Value> = if dept.is_general || rt == "custom" {
        state
            .db
            .query(
                "SELECT id, slug, name, short_code, logo_url, accent_color FROM departments WHERE is_general = FALSE AND room_type = 'department' AND is_approved = TRUE AND is_blocked = FALSE ORDER BY name ASC",
                &[],
            )
            .await?
            .into_iter()
            .map(|r| {
                json!({
                    "id": r.get_i64("id"),
                    "slug": r.get_string("slug"),
                    "name": r.get_string("name"),
                    "shortCode": r.get_string("short_code"),
                    "logoUrl": r.get_opt_string("logo_url"),
                    "accentColor": r.get_string("accent_color"),
                })
            })
            .collect()
    } else if dept.is_approved && !dept.is_blocked {
        vec![json!({
            "id": dept.id,
            "slug": dept.slug,
            "name": dept.name,
            "shortCode": dept.short_code,
            "logoUrl": dept.logo_url,
            "accentColor": dept.accent_color,
        })]
    } else {
        Vec::new()
    };

    let dept_code_map: HashMap<i64, String> = mention_depts
        .iter()
        .filter_map(|d| {
            Some((
                d.get("id")?.as_i64()?,
                d.get("shortCode")?.as_str()?.to_string(),
            ))
        })
        .collect();

    let mut participants: Vec<(bool, String, Value)> = participant_rows
        .into_iter()
        .map(|p| {
            let pid = p.get_i64("id");
            let name = p.get_string("name");
            let is_online = online_set.contains(&pid);
            let dept_id = p.get_opt_i64("department_id");
            let dept_code = dept_id.and_then(|did| dept_code_map.get(&did).cloned());
            (
                is_online,
                name.clone(),
                json!({
                    "id": pid,
                    "name": name,
                    "role": p.get_string("role"),
                    "avatarColor": p.get_string("avatar_color"),
                    "avatarUrl": p.get_opt_string("avatar_url"),
                    "isOnline": is_online,
                    "departmentId": dept_id,
                    "departmentShortCode": dept_code,
                }),
            )
        })
        .collect();

    participants.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
    });

    let serialized: Vec<Value> = participants.into_iter().map(|p| p.2).collect();
    Ok(Json(json!({
        "participants": serialized,
        "departmentMentions": mention_depts,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagesQuery {
    pub citizen_id: Option<i64>,
    pub limit: Option<i64>,
    pub before: Option<i64>,
}

pub async fn list_channel_messages(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    Query(query): Query<MessagesQuery>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Channel not found"));
    };
    if !dept.is_general && !dept.is_approved {
        return Err(AppError::not_found("Channel not found"));
    }

    let rt = get_dept_room_type(&dept);
    if rt == "general" || rt == "custom" {
        if !can_user_access_centre_room(&state.db, &state.ws, &dept, &auth.user).await {
            return Err(AppError::forbidden(
                "You do not have access to this chatroom.",
            ));
        }
    } else if auth.user.role == "department" && auth.user.department_id != Some(dept.id) {
        return Err(AppError::forbidden(
            "Department staff can only access their own department room or accessible centre chatrooms.",
        ));
    }

    let page_limit = query.limit.map(|l| l.clamp(1, 150)).unwrap_or(60);
    let before_id = query.before.filter(|b| *b > 0);

    let (where_sql, mut vals) = if rt == "general" || rt == "custom" {
        ("channel_id = $1".to_string(), vec![DbVal::Int(dept.id)])
    } else if auth.user.role == "citizen" {
        (
            "channel_id = $1 AND citizen_id = $2".to_string(),
            vec![DbVal::Int(dept.id), DbVal::Int(auth.user.id)],
        )
    } else if let Some(cid) = query.citizen_id.filter(|id| *id > 0) {
        (
            "channel_id = $1 AND citizen_id = $2".to_string(),
            vec![DbVal::Int(dept.id), DbVal::Int(cid)],
        )
    } else {
        ("channel_id = $1".to_string(), vec![DbVal::Int(dept.id)])
    };

    let paged_sql = if let Some(bid) = before_id {
        let idx = vals.len() + 1;
        vals.push(DbVal::Int(bid));
        format!(
            "SELECT * FROM messages WHERE {} AND id < ${} ORDER BY id DESC LIMIT {}",
            where_sql,
            idx,
            page_limit + 1
        )
    } else {
        format!(
            "SELECT * FROM messages WHERE {} ORDER BY id DESC LIMIT {}",
            where_sql,
            page_limit + 1
        )
    };

    let desc_rows: Vec<_> = state
        .db
        .query(&paged_sql, &vals)
        .await?
        .into_iter()
        .map(|r| row_to_message(&r))
        .collect();

    let has_more = desc_rows.len() > page_limit as usize;
    let mut page_rows: Vec<_> = desc_rows
        .into_iter()
        .take(page_limit as usize)
        .collect();
    page_rows.reverse();

    let hydrated_messages = hydrate_messages(&state.db, &state.auth, &page_rows, Some(&dept.slug)).await?;

    let pinned_messages = if before_id.is_none() {
        let pin_vals = if rt == "general" || rt == "custom" {
            vec![DbVal::Int(dept.id)]
        } else if auth.user.role == "citizen" {
            vec![DbVal::Int(dept.id), DbVal::Int(auth.user.id)]
        } else if let Some(cid) = query.citizen_id.filter(|id| *id > 0) {
            vec![DbVal::Int(dept.id), DbVal::Int(cid)]
        } else {
            vec![DbVal::Int(dept.id)]
        };
        let pin_rows: Vec<_> = state
            .db
            .query(
                &format!(
                    "SELECT * FROM messages WHERE {} AND is_pinned = TRUE ORDER BY pinned_at DESC, id DESC LIMIT 20",
                    where_sql
                ),
                &pin_vals,
            )
            .await?
            .into_iter()
            .map(|r| row_to_message(&r))
            .collect();
        if pin_rows.is_empty() {
            Some(Vec::new())
        } else {
            Some(hydrate_messages(&state.db, &state.auth, &pin_rows, Some(&dept.slug)).await?)
        }
    } else {
        None
    };

    let next_before_id = hydrated_messages.first().map(|m| m.id);
    let mut resp = json!({
        "channel": serialize_channel(&dept),
        "messages": hydrated_messages,
        "pagination": {
            "hasMore": has_more,
            "nextBeforeId": next_before_id,
            "limit": page_limit,
        },
    });
    if let Some(pins) = pinned_messages {
        resp["pinnedMessages"] = json!(pins);
    }

    Ok(Json(resp))
}

pub async fn post_channel_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    req: Request,
) -> AppResult<(StatusCode, Json<Value>)> {
    let user = &auth.user;
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Channel not found"));
    };
    if !dept.is_general && !dept.is_approved {
        return Err(AppError::forbidden(
            "This department desk is awaiting approval by the centre administrator or manager.",
        ));
    }
    if user.role == "manager" && !user.has_right("canParticipateInChat") {
        return Err(AppError::forbidden(
            "Read-only manager accounts do not have permission to send messages.",
        ));
    }
    if dept.is_blocked {
        return Err(AppError::forbidden(
            "This room is currently blocked by the centre administrator.",
        ));
    }

    let rt = get_dept_room_type(&dept);
    if rt == "general" || rt == "custom" {
        if !can_user_access_centre_room(&state.db, &state.ws, &dept, user).await {
            return Err(AppError::forbidden(
                "You are not a member of this private centre chatroom.",
            ));
        }
    } else if user.role == "department" && user.department_id != Some(dept.id) {
        return Err(AppError::forbidden(
            "Department officers can only post in their own department room or accessible centre chatrooms.",
        ));
    }

    if !dept.is_general && rt == "department" && user.role == "citizen" && dept.requires_face_verification {
        let checks = state
            .db
            .query(
                "SELECT id, status FROM face_verifications WHERE channel_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 10",
                &[DbVal::Int(dept.id), DbVal::Int(user.id)],
            )
            .await?;
        let fv_mode = get_face_verification_mode(&state.db).await;
        let has_verified = checks.iter().any(|r| r.get_string("status") == "verified");
        let has_manual = fv_mode == "manual"
            && checks
                .first()
                .map(|r| r.get_string("status") == "review_required")
                .unwrap_or(false);
        if !has_verified && !has_manual {
            return Err(AppError::CustomJson(
                StatusCode::FORBIDDEN,
                json!({
                    "error": format!("{} requires face verification before messaging this desk.", dept.name),
                    "requiresFaceVerification": true,
                }),
            ));
        }
    }

    let limit_mb = get_message_media_limit_mb(&state.db, &state.config).await;
    let limit_bytes = get_message_media_limit_bytes(&state.db, &state.config).await;

    let (body, files) = parse_multipart_or_json(req, limit_bytes.saturating_sub(1), 10).await?;

    let incoming_files: Vec<_> = files
        .into_iter()
        .filter(|f| f.field_name == "attachments" || f.field_name == "attachment")
        .collect();
    if incoming_files.len() > 10 {
        return Err(AppError::bad_request(format!(
            "You can upload up to 10 files per message (under {} MB total).",
            limit_mb
        )));
    }
    let total_bytes: usize = incoming_files.iter().map(|f| f.data.len()).sum();
    if total_bytes >= limit_bytes {
        return Err(AppError::bad_request(format!(
            "Total media upload size must be less than {} MB.",
            limit_mb
        )));
    }

    let content = json_str(&body, "content")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let client_temp_id = json_str(&body, "clientTempId")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    if content.is_empty() && incoming_files.is_empty() {
        return Err(AppError::bad_request(
            "Message text or attachment is required.",
        ));
    }

    if let Some(ref temp_id) = client_temp_id {
        if let Some(existing_row) = state
            .db
            .query_one_opt(
                "SELECT * FROM messages WHERE sender_id = $1 AND client_temp_id = $2 LIMIT 1",
                &[DbVal::Int(user.id), DbVal::Text(temp_id.clone())],
            )
            .await?
        {
            let msg = row_to_message(&existing_row);
            let hydrated = hydrate_messages(&state.db, &state.auth, &[msg], Some(&dept.slug)).await?;
            if let Some(h) = hydrated.into_iter().next() {
                return Ok((
                    StatusCode::OK,
                    Json(json!({ "message": h, "deduplicated": true })),
                ));
            }
        }
    }

    let target_citizen_id: Option<i64> = if !dept.is_general && rt == "department" {
        if user.role == "citizen" {
            Some(user.id)
        } else {
            let raw_cid = json_i64(&body, "citizenId").filter(|id| *id > 0);
            let Some(cid) = raw_cid else {
                return Err(AppError::bad_request(
                    "Select a citizen inquiry thread to reply in a private department room.",
                ));
            };
            let exists = state
                .db
                .query_one_opt("SELECT id FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(cid)])
                .await?;
            if exists.is_none() {
                return Err(AppError::not_found("Selected citizen was not found."));
            }
            Some(cid)
        }
    } else {
        None
    };

    // Validate attachments BEFORE writing files
    struct StagedUpload {
        storage_filename: String,
        original_name: String,
        mime_type: String,
        media_kind: &'static str,
        size_bytes: i64,
        data: Vec<u8>,
    }
    let mut staged_uploads: Vec<StagedUpload> = Vec::with_capacity(incoming_files.len());
    for f in incoming_files {
        let Some(kind) = classify_attachment_kind(&f.content_type, &f.file_name) else {
            return Err(AppError::bad_request(
                "Unsupported or unsafe attachment file type. SVG, HTML, scripts, and executables are not permitted.",
            ));
        };
        let ext = std::path::Path::new(&f.file_name)
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| format!(".{}", e.to_lowercase()))
            .filter(|e| {
                matches!(
                    e.as_str(),
                    ".jpg"
                        | ".jpeg"
                        | ".png"
                        | ".webp"
                        | ".gif"
                        | ".ico"
                        | ".mp4"
                        | ".webm"
                        | ".mov"
                        | ".mp3"
                        | ".ogg"
                        | ".wav"
                        | ".m4a"
                        | ".pdf"
                        | ".doc"
                        | ".docx"
                        | ".xls"
                        | ".xlsx"
                        | ".csv"
                        | ".txt"
                        | ".zip"
                )
            })
            .unwrap_or_else(|| ".bin".to_string());
        let storage_filename = format!("{}{}", Uuid::new_v4(), ext);
        let size_bytes = f.data.len() as i64;
        let orig_name = if f.file_name.is_empty() {
            "attachment".to_string()
        } else {
            f.file_name
        };
        let mime_type = if f.content_type.is_empty() {
            "application/octet-stream".to_string()
        } else {
            f.content_type
        };
        staged_uploads.push(StagedUpload {
            storage_filename,
            original_name: orig_name,
            mime_type,
            media_kind: kind,
            size_bytes,
            data: f.data,
        });
    }

    // Store files to storage
    let mut persisted_names: Vec<String> = Vec::new();
    for up in &staged_uploads {
        if state
            .storage
            .put_stored_file(StorageCategory::Uploads, &up.storage_filename, &up.data)
            .await
            .is_err()
        {
            for name in &persisted_names {
                let _ = state.storage.delete_stored_file(StorageCategory::Uploads, name).await;
            }
            return Err(AppError::internal("Unable to store uploaded files."));
        }
        persisted_names.push(up.storage_filename.clone());
    }

    // Optional reply_to_message_id
    let mut valid_reply_to: Option<i64> = None;
    let mut reply_parent_sender: Option<i64> = None;
    if let Some(rid) = json_i64(&body, "replyToMessageId").filter(|id| *id > 0) {
        if let Ok(Some(parent)) = state
            .db
            .query_one_opt("SELECT * FROM messages WHERE id = $1 LIMIT 1", &[DbVal::Int(rid)])
            .await
        {
            let pm = row_to_message(&parent);
            if pm.channel_id == dept.id
                && (dept.is_general || rt == "custom" || pm.citizen_id == target_citizen_id)
            {
                valid_reply_to = Some(pm.id);
                reply_parent_sender = Some(pm.sender_id);
            }
        }
    }

    // Resolve recipient_id
    let mut resolved_recipient_id: Option<i64> = None;
    if let Some(rec_id) = json_i64(&body, "recipientId").filter(|id| *id > 0) {
        if state
            .db
            .query_one_opt("SELECT id FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(rec_id)])
            .await?
            .is_some()
        {
            resolved_recipient_id = Some(rec_id);
        }
    }
    if resolved_recipient_id.is_none() {
        if let Some(rps) = reply_parent_sender.filter(|id| *id != user.id) {
            resolved_recipient_id = Some(rps);
        }
    }
    if resolved_recipient_id.is_none() && !dept.is_general && rt == "department" {
        if user.role == "citizen" {
            let primary_staff = state
                .db
                .query_one_opt(
                    "SELECT id FROM users WHERE role = 'department' AND department_id = $1 AND is_blocked = FALSE LIMIT 1",
                    &[DbVal::Int(dept.id)],
                )
                .await?
                .map(|r| r.get_i64("id"));
            resolved_recipient_id = match primary_staff {
                Some(id) => Some(id),
                None => state
                    .db
                    .query_one_opt(
                        "SELECT id FROM users WHERE role = 'admin' AND is_blocked = FALSE LIMIT 1",
                        &[],
                    )
                    .await?
                    .map(|r| r.get_i64("id")),
            };
        } else {
            resolved_recipient_id = target_citizen_id;
        }
    }

    // Server-authoritative sendAsDepartment
    let mut sender_dept: Option<DepartmentRow> = None;
    if user.role == "department" {
        if let Some(did) = user.department_id {
            sender_dept = state
                .db
                .query_one_opt("SELECT * FROM departments WHERE id = $1 LIMIT 1", &[DbVal::Int(did)])
                .await?
                .map(|r| row_to_department(&r));
        }
    }
    let has_active_dept = sender_dept
        .as_ref()
        .map(|d| d.is_approved && !d.is_blocked)
        .unwrap_or(false);
    let requested_as_dept = json_bool(&body, "sendAsDepartment").unwrap_or(false);
    let send_as_department = if has_active_dept {
        if rt == "department" && sender_dept.as_ref().map(|d| d.id) == Some(dept.id) {
            true
        } else if rt == "general" || rt == "custom" {
            requested_as_dept
        } else {
            false
        }
    } else {
        false
    };

    let primary = staged_uploads.first();
    let attachment_url = primary.map(|p| state.auth.sign_upload_filename(&p.storage_filename));
    let attachment_name = primary.map(|p| p.original_name.clone());
    let attachment_type = primary.map(|p| p.media_kind.to_string());
    let attachment_size = primary.map(|p| p.size_bytes);

    let now = now_iso();
    let insert_res = state
        .db
        .query_one_opt(
            "INSERT INTO messages (channel_id, sender_id, recipient_id, citizen_id, reply_to_message_id, send_as_department, content, attachment_url, attachment_name, attachment_type, attachment_size, client_temp_id, status, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'open',$13) RETURNING *",
            &[
                DbVal::Int(dept.id),
                DbVal::Int(user.id),
                DbVal::OptInt(resolved_recipient_id),
                DbVal::OptInt(target_citizen_id),
                DbVal::OptInt(valid_reply_to),
                DbVal::Bool(send_as_department),
                DbVal::Text(encrypt_text(&content)),
                DbVal::OptText(attachment_url.clone()),
                DbVal::OptText(attachment_name.as_deref().map(encrypt_text)),
                DbVal::OptText(attachment_type),
                DbVal::OptInt(attachment_size),
                DbVal::OptText(client_temp_id),
                DbVal::Text(now.clone()),
            ],
        )
        .await;

    let inserted_row = match insert_res {
        Ok(Some(r)) => row_to_message(&r),
        _ => {
            for name in &persisted_names {
                let _ = state.storage.delete_stored_file(StorageCategory::Uploads, name).await;
            }
            return Err(AppError::internal("Failed to send message"));
        }
    };

    for up in &staged_uploads {
        let _ = state
            .db
            .execute(
                "INSERT INTO media_assets (message_id, channel_id, sender_id, recipient_id, citizen_id, media_kind, storage_filename, original_name, mime_type, size_bytes, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
                &[
                    DbVal::Int(inserted_row.id),
                    DbVal::Int(dept.id),
                    DbVal::Int(user.id),
                    DbVal::OptInt(resolved_recipient_id),
                    DbVal::OptInt(target_citizen_id),
                    DbVal::Text(up.media_kind.to_string()),
                    DbVal::Text(up.storage_filename.clone()),
                    DbVal::Text(encrypt_text(&up.original_name)),
                    DbVal::Text(up.mime_type.clone()),
                    DbVal::Int(up.size_bytes),
                    DbVal::Text(now.clone()),
                ],
            )
            .await;
    }

    let mut did_reopen_ticket = false;
    if !dept.is_general && rt == "department" && user.role == "citizen" {
        if let Some(cid) = target_citizen_id {
            let _ = state
                .db
                .execute(
                    "INSERT INTO user_departments (user_id, department_id, created_at) VALUES ($1,$2,$3) ON CONFLICT (user_id, department_id) DO NOTHING",
                    &[DbVal::Int(user.id), DbVal::Int(dept.id), DbVal::Text(now.clone())],
                )
                .await;
            let _ = state
                .db
                .execute(
                    "UPDATE messages SET status = 'open' WHERE channel_id = $1 AND citizen_id = $2",
                    &[DbVal::Int(dept.id), DbVal::Int(cid)],
                )
                .await;
            let reopened = state
                .db
                .query(
                    "UPDATE inquiry_tickets SET status = 'open', resolved_at = NULL, updated_at = $1 WHERE channel_id = $2 AND citizen_id = $3 AND status = 'resolved' RETURNING id",
                    &[DbVal::Text(now.clone()), DbVal::Int(dept.id), DbVal::Int(cid)],
                )
                .await
                .unwrap_or_default();
            did_reopen_ticket = !reopened.is_empty();
        }
    }

    let hydrated_vec = hydrate_messages(&state.db, &state.auth, &[inserted_row.clone()], Some(&dept.slug)).await?;
    let Some(hydrated) = hydrated_vec.into_iter().next() else {
        return Err(AppError::internal("Failed to hydrate sent message"));
    };

    state.ws.broadcast_new_message(&state.db, &hydrated, dept.is_general).await;
    if did_reopen_ticket {
        if let Some(cid) = target_citizen_id {
            state
                .ws
                .broadcast_inquiry_status(&state.db, dept.id, cid, "open")
                .await;
        }
    }

    // Background push & email notifications
    let state_bg = state.clone();
    let user_bg = user.clone();
    let dept_bg = dept.clone();
    let sender_dept_bg = sender_dept.clone();
    let rt_bg = rt.to_string();
    let content_bg = content.clone();
    let attachment_name_bg = attachment_name.clone();
    let file_count = staged_uploads.len();
    let msg_id = inserted_row.id;

    tokio::spawn(async move {
        let preview_text = if !content_bg.is_empty() {
            content_bg.clone()
        } else if file_count > 1 {
            format!("Sent {} attachments", file_count)
        } else {
            format!(
                "Sent attachment: {}",
                attachment_name_bg.as_deref().unwrap_or("file")
            )
        };
        let sender_display_name = if send_as_department {
            if let Some(ref sd) = sender_dept_bg {
                format!("{} ({})", sd.name, sd.short_code)
            } else {
                user_bg.name.clone()
            }
        } else {
            user_bg.name.clone()
        };

        if rt_bg == "general" || rt_bg == "custom" {
            let room_label = if dept_bg.is_general {
                "#general".to_string()
            } else {
                dept_bg.name.clone()
            };
            let mut allowed_ids: Option<HashSet<i64>> = None;
            if !dept_bg.is_public {
                let mut set = HashSet::new();
                if let Ok(mrows) = state_bg
                    .db
                    .query(
                        "SELECT user_id FROM room_members WHERE channel_id = $1",
                        &[DbVal::Int(dept_bg.id)],
                    )
                    .await
                {
                    for r in mrows {
                        set.insert(r.get_i64("user_id"));
                    }
                }
                if let Ok(arows) = state_bg
                    .db
                    .query(
                        "SELECT id FROM users WHERE role = 'admin' AND is_blocked = FALSE",
                        &[],
                    )
                    .await
                {
                    for r in arows {
                        set.insert(r.get_i64("id"));
                    }
                }
                allowed_ids = Some(set);
            }

            let approved_depts: Vec<DepartmentRow> = state_bg
                .db
                .query(
                    "SELECT * FROM departments WHERE is_general = FALSE AND room_type = 'department' AND is_approved = TRUE AND is_blocked = FALSE",
                    &[],
                )
                .await
                .unwrap_or_default()
                .into_iter()
                .map(|r| row_to_department(&r))
                .collect();

            let mentioned_depts: Vec<DepartmentRow> = if !content_bg.is_empty() {
                approved_depts
                    .into_iter()
                    .filter(|d| {
                        matches_mention_token(&content_bg, &d.short_code)
                            || matches_mention_token(&content_bg, &d.name)
                    })
                    .collect()
            } else {
                Vec::new()
            };

            let mut mentioned_officers = Vec::new();
            let dept_by_id: HashMap<i64, &DepartmentRow> =
                mentioned_depts.iter().map(|d| (d.id, d)).collect();
            if !mentioned_depts.is_empty() {
                let dids: Vec<i64> = mentioned_depts.iter().map(|d| d.id).collect();
                let (in_c, vals) = build_in_clause_i64(&dids, 1);
                if let Ok(orows) = state_bg
                    .db
                    .query(
                        &format!(
                            "SELECT id, email, name, department_id, email_notifications FROM users WHERE role = 'department' AND is_blocked = FALSE AND department_id IN ({})",
                            in_c
                        ),
                        &vals,
                    )
                    .await
                {
                    for r in orows {
                        let oid = r.get_i64("id");
                        if oid != user_bg.id
                            && allowed_ids.as_ref().map(|s| s.contains(&oid)).unwrap_or(true)
                        {
                            mentioned_officers.push(r);
                        }
                    }
                }
            }

            let officer_ids: Vec<i64> = mentioned_officers.iter().map(|r| r.get_i64("id")).collect();
            let officer_id_set: HashSet<i64> = officer_ids.iter().copied().collect();

            let mut personal_recipient: Option<crate::db::models::UserRow> = None;
            if let Some(rid) = resolved_recipient_id.filter(|id| *id != user_bg.id) {
                if let Ok(Some(cand)) = state_bg
                    .db
                    .query_one_opt(
                        "SELECT * FROM users WHERE id = $1 AND is_blocked = FALSE LIMIT 1",
                        &[DbVal::Int(rid)],
                    )
                    .await
                {
                    let cu = row_to_user(&cand);
                    if allowed_ids
                        .as_ref()
                        .map(|s| s.contains(&cu.id))
                        .unwrap_or(true)
                        && (content_bg.is_empty() || matches_mention_token(&content_bg, &cu.name))
                    {
                        personal_recipient = Some(cu);
                    }
                }
            }
            if personal_recipient.is_none() && !content_bg.is_empty() {
                if let Ok(all_u) = state_bg
                    .db
                    .query("SELECT * FROM users WHERE is_blocked = FALSE", &[])
                    .await
                {
                    for r in all_u {
                        let u = row_to_user(&r);
                        if u.id != user_bg.id
                            && allowed_ids
                                .as_ref()
                                .map(|s| s.contains(&u.id))
                                .unwrap_or(true)
                            && matches_mention_token(&content_bg, &u.name)
                        {
                            personal_recipient = Some(u);
                            break;
                        }
                    }
                }
            }

            let url_path = format!("/channels/{}#msg-{}", dept_bg.slug, msg_id);
            let snippet: String = preview_text.chars().take(110).collect();

            if !officer_ids.is_empty() {
                let _ = send_push_to_users(
                    &state_bg.db,
                    &state_bg.http,
                    &officer_ids,
                    &format!("Department mentioned in {}", room_label),
                    &format!("{}: {}", sender_display_name, snippet),
                    &url_path,
                    Some(&dept_bg.slug),
                )
                .await;
                for off in &mentioned_officers {
                    if off.get_bool("email_notifications") {
                        if let Some(td) = off.get_opt_i64("department_id").and_then(|id| dept_by_id.get(&id)) {
                            let oname = off.get_string("name");
                            let oemail = off.get_string("email");
                            let _ = send_email_notification(
                                &state_bg.db,
                                &oemail,
                                &format!("[{}] Mentioned in {} by {}", td.short_code, room_label, sender_display_name),
                                &format!("Hello {},\n\n{} mentioned @{} ({}) in {}:\n\"{}\"", oname, sender_display_name, td.short_code, td.name, room_label, preview_text),
                                &format!("<p>Hello <strong>{}</strong>,</p><p><strong>{}</strong> mentioned <strong>@{}</strong> ({}) in <strong>{}</strong>:</p><blockquote>{}</blockquote>", escape_html(&oname), escape_html(&sender_display_name), escape_html(&td.short_code), escape_html(&td.name), escape_html(&room_label), escape_html(&preview_text)),
                            ).await;
                        }
                    }
                }
            }

            let mut alerted = officer_id_set;
            alerted.insert(user_bg.id);

            if let Some(ref prec) = personal_recipient {
                if !alerted.contains(&prec.id) {
                    alerted.insert(prec.id);
                    let p_snip: String = preview_text.chars().take(120).collect();
                    let _ = send_push_to_users(
                        &state_bg.db,
                        &state_bg.http,
                        &[prec.id],
                        &format!("{} mentioned you personally", sender_display_name),
                        &p_snip,
                        &url_path,
                        Some(&dept_bg.slug),
                    )
                    .await;
                    if prec.email_notifications {
                        let _ = send_email_notification(
                            &state_bg.db,
                            &prec.email,
                            &format!("You were personally mentioned in {}", room_label),
                            &format!("Hello {},\n\n{} mentioned you personally in {}:\n\"{}\"", prec.name, sender_display_name, room_label, preview_text),
                            &format!("<p>Hello <strong>{}</strong>,</p><p><strong>{}</strong> mentioned you personally in <strong>{}</strong>:</p><blockquote>{}</blockquote>", escape_html(&prec.name), escape_html(&sender_display_name), escape_html(&room_label), escape_html(&preview_text)),
                        ).await;
                    }
                }
            }

            let remaining: Vec<i64> = if let Some(ref allow) = allowed_ids {
                allow.iter().copied().filter(|id| !alerted.contains(id)).collect()
            } else {
                state_bg
                    .db
                    .query("SELECT id FROM users WHERE is_blocked = FALSE", &[])
                    .await
                    .unwrap_or_default()
                    .into_iter()
                    .map(|r| r.get_i64("id"))
                    .filter(|id| !alerted.contains(id))
                    .collect()
            };
            if !remaining.is_empty() {
                let p_snip: String = preview_text.chars().take(120).collect();
                let _ = send_push_to_users(
                    &state_bg.db,
                    &state_bg.http,
                    &remaining,
                    &format!("{} — {}", room_label, sender_display_name),
                    &p_snip,
                    &url_path,
                    Some(&dept_bg.slug),
                )
                .await;
            }
        } else if user_bg.role == "citizen" {
            let dept_staff = state_bg
                .db
                .query(
                    "SELECT id, email, name, email_notifications FROM users WHERE department_id = $1 AND is_blocked = FALSE",
                    &[DbVal::Int(dept_bg.id)],
                )
                .await
                .unwrap_or_default();
            let recipients = if !dept_staff.is_empty() {
                dept_staff
            } else {
                state_bg
                    .db
                    .query(
                        "SELECT id, email, name, email_notifications FROM users WHERE role = 'admin' AND is_blocked = FALSE",
                        &[],
                    )
                    .await
                    .unwrap_or_default()
            };
            let rec_ids: Vec<i64> = recipients
                .iter()
                .map(|r| r.get_i64("id"))
                .filter(|id| *id != user_bg.id)
                .collect();
            let snip: String = preview_text.chars().take(100).collect();
            let _ = send_push_to_users(
                &state_bg.db,
                &state_bg.http,
                &rec_ids,
                &format!("New Inquiry · {}", dept_bg.name),
                &format!("{}: {}", user_bg.name, snip),
                &format!("/channels/{}", dept_bg.slug),
                Some(&dept_bg.slug),
            )
            .await;

            for st in recipients {
                if st.get_bool("email_notifications") {
                    let sname = st.get_string("name");
                    let semail = st.get_string("email");
                    let _ = send_email_notification(
                        &state_bg.db,
                        &semail,
                        &format!("[{}] New Citizen Inquiry from {}", dept_bg.short_code, user_bg.name),
                        &format!("Hello {},\n\n{} submitted an inquiry in {}:\n\"{}\"", sname, user_bg.name, dept_bg.name, preview_text),
                        &format!("<p>Hello <strong>{}</strong>,</p><p><strong>{}</strong> submitted a private inquiry in <strong>{}</strong>:</p><blockquote>{}</blockquote>", escape_html(&sname), escape_html(&user_bg.name), escape_html(&dept_bg.name), escape_html(&preview_text)),
                    ).await;
                }
            }
        } else if let Some(cid) = target_citizen_id {
            if let Ok(Some(crow)) = state_bg
                .db
                .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(cid)])
                .await
            {
                let citizen = row_to_user(&crow);
                if !citizen.is_blocked {
                    let title = if send_as_department {
                        format!("{} ({}) Replied", dept_bg.name, dept_bg.short_code)
                    } else {
                        format!("{} Officer Replied", dept_bg.name)
                    };
                    let body_txt = if send_as_department {
                        preview_text.chars().take(110).collect::<String>()
                    } else {
                        format!("{}: {}", user_bg.name, preview_text.chars().take(100).collect::<String>())
                    };
                    let _ = send_push_to_users(
                        &state_bg.db,
                        &state_bg.http,
                        &[citizen.id],
                        &title,
                        &body_txt,
                        &format!("/channels/{}", dept_bg.slug),
                        Some(&dept_bg.slug),
                    )
                    .await;
                    if citizen.email_notifications {
                        let _ = send_email_notification(
                            &state_bg.db,
                            &citizen.email,
                            &format!("[{}] Reply from {}", dept_bg.short_code, sender_display_name),
                            &format!("Hello {},\n\n{} replied to your inquiry in {}:\n\"{}\"", citizen.name, sender_display_name, dept_bg.name, preview_text),
                            &format!("<p>Hello <strong>{}</strong>,</p><p><strong>{}</strong> replied to your inquiry in <strong>{}</strong>:</p><blockquote>{}</blockquote>", escape_html(&citizen.name), escape_html(&sender_display_name), escape_html(&dept_bg.name), escape_html(&preview_text)),
                        ).await;
                    }
                }
            }
        }
    });

    Ok((StatusCode::CREATED, Json(json!({ "message": hydrated }))))
}

#[derive(Deserialize)]
pub struct ReactionBody {
    pub emoji: Option<String>,
}

pub async fn toggle_reaction(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(message_id): Path<i64>,
    Json(body): Json<ReactionBody>,
) -> AppResult<Json<Value>> {
    if auth.user.role == "manager" && !auth.user.has_right("canParticipateInChat") {
        return Err(AppError::forbidden(
            "Read-only manager accounts do not have permission to react to messages.",
        ));
    }
    let emoji = body.emoji.as_deref().map(str::trim).unwrap_or("");
    if message_id <= 0 || emoji.is_empty() || emoji.chars().count() > 16 {
        return Err(AppError::bad_request("Invalid reaction payload"));
    }

    let msg = state
        .db
        .query_one_opt(
            "SELECT * FROM messages WHERE id = $1 LIMIT 1",
            &[DbVal::Int(message_id)],
        )
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    let dept = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg.channel_id)],
        )
        .await?
        .map(|r| row_to_department(&r))
        .ok_or_else(|| AppError::not_found("Channel not found"))?;

    if !dept.is_general && dept.is_blocked {
        return Err(AppError::forbidden(
            "This department room is currently blocked.",
        ));
    }

    if !state
        .ws
        .can_user_receive_channel_message(
            &state.db,
            &auth.user,
            dept.is_general,
            dept.id,
            msg.citizen_id,
            Some(get_dept_room_type(&dept)),
        )
        .await
    {
        return Err(AppError::forbidden(
            "You do not have access to this message",
        ));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT id FROM reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3 LIMIT 1",
            &[
                DbVal::Int(message_id),
                DbVal::Int(auth.user.id),
                DbVal::Text(emoji.to_string()),
            ],
        )
        .await?;

    if let Some(ex) = existing {
        state
            .db
            .execute("DELETE FROM reactions WHERE id = $1", &[DbVal::Int(ex.get_i64("id"))])
            .await?;
    } else {
        state
            .db
            .execute(
                "INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES ($1,$2,$3,$4)",
                &[
                    DbVal::Int(message_id),
                    DbVal::Int(auth.user.id),
                    DbVal::Text(emoji.to_string()),
                    DbVal::Text(now_iso()),
                ],
            )
            .await?;
    }

    let updated_reactions = get_reactions_for_message(&state.db, message_id).await;
    state
        .ws
        .broadcast_reaction_update(
            &state.db,
            message_id,
            dept.id,
            dept.is_general,
            msg.citizen_id,
            &json!(updated_reactions),
        )
        .await;

    Ok(Json(json!({
        "messageId": message_id,
        "reactions": updated_reactions,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteMediaQuery {
    pub asset_id: Option<i64>,
}

pub async fn delete_message_media(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(msg_id): Path<i64>,
    Query(query): Query<DeleteMediaQuery>,
) -> AppResult<Json<Value>> {
    if auth.user.role == "manager" && !auth.user.has_right("canParticipateInChat") {
        return Err(AppError::forbidden(
            "Read-only manager accounts do not have permission to delete messages or media.",
        ));
    }
    if msg_id <= 0 {
        return Err(AppError::bad_request("Invalid message ID"));
    }

    let msg = state
        .db
        .query_one_opt("SELECT * FROM messages WHERE id = $1 LIMIT 1", &[DbVal::Int(msg_id)])
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    if msg.sender_id != auth.user.id {
        return Err(AppError::forbidden(
            "Only the original sender can delete uploaded media.",
        ));
    }

    let dept = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg.channel_id)],
        )
        .await?
        .map(|r| row_to_department(&r));

    if let Some(asset_id) = query.asset_id.filter(|id| *id > 0) {
        let target_asset = state
            .db
            .query_one_opt(
                "SELECT * FROM media_assets WHERE id = $1 AND message_id = $2 LIMIT 1",
                &[DbVal::Int(asset_id), DbVal::Int(msg.id)],
            )
            .await?
            .map(|r| row_to_media_asset(&r))
            .ok_or_else(|| AppError::not_found("Attachment not found on this message."))?;

        if let Some(safe_name) = std::path::Path::new(&target_asset.storage_filename)
            .file_name()
            .and_then(|s| s.to_str())
        {
            let _ = state
                .storage
                .delete_stored_file(StorageCategory::Uploads, safe_name)
                .await;
        }
        state
            .db
            .execute(
                "DELETE FROM media_assets WHERE id = $1",
                &[DbVal::Int(target_asset.id)],
            )
            .await?;

        let remaining: Vec<_> = state
            .db
            .query(
                "SELECT * FROM media_assets WHERE message_id = $1 ORDER BY id ASC",
                &[DbVal::Int(msg.id)],
            )
            .await?
            .into_iter()
            .map(|r| row_to_media_asset(&r))
            .collect();

        if let Some(next_primary) = remaining.first() {
            let signed_url = state.auth.sign_upload_filename(&next_primary.storage_filename);
            let updated_row = state
                .db
                .query_one_opt(
                    "UPDATE messages SET attachment_url = $1, attachment_name = $2, attachment_type = $3, attachment_size = $4 WHERE id = $5 RETURNING *",
                    &[
                        DbVal::OptText(Some(signed_url)),
                        DbVal::OptText(Some(encrypt_text(&next_primary.original_name))),
                        DbVal::OptText(Some(next_primary.media_kind.clone())),
                        DbVal::OptInt(Some(next_primary.size_bytes)),
                        DbVal::Int(msg.id),
                    ],
                )
                .await?
                .map(|r| row_to_message(&r))
                .ok_or_else(|| AppError::not_found("Message not found"))?;
            let hydrated = hydrate_messages(
                &state.db,
                &state.auth,
                &[updated_row],
                dept.as_ref().map(|d| d.slug.as_str()),
            )
            .await?
            .into_iter()
            .next();
            if let (Some(ref d), Some(ref h)) = (&dept, &hydrated) {
                state
                    .ws
                    .broadcast_message_updated(&state.db, h, d.is_general)
                    .await;
            }
            return Ok(Json(json!({
                "ok": true,
                "deletedMessage": false,
                "message": hydrated,
            })));
        }
    } else {
        unlink_media_for_message(&state.db, &state.storage, msg.id).await;
    }

    if !msg.content.trim().is_empty() {
        let updated_row = state
            .db
            .query_one_opt(
                "UPDATE messages SET attachment_url = NULL, attachment_name = NULL, attachment_type = NULL, attachment_size = NULL WHERE id = $1 RETURNING *",
                &[DbVal::Int(msg.id)],
            )
            .await?
            .map(|r| row_to_message(&r))
            .ok_or_else(|| AppError::not_found("Message not found"))?;
        let hydrated = hydrate_messages(
            &state.db,
            &state.auth,
            &[updated_row],
            dept.as_ref().map(|d| d.slug.as_str()),
        )
        .await?
        .into_iter()
        .next();
        if let (Some(ref d), Some(ref h)) = (&dept, &hydrated) {
            state
                .ws
                .broadcast_message_updated(&state.db, h, d.is_general)
                .await;
        }
        return Ok(Json(json!({
            "ok": true,
            "deletedMessage": false,
            "message": hydrated,
        })));
    }

    state
        .db
        .execute("DELETE FROM messages WHERE id = $1", &[DbVal::Int(msg.id)])
        .await?;
    if let Some(ref d) = dept {
        state
            .ws
            .broadcast_message_deleted(&state.db, msg.id, d.id, d.is_general, msg.citizen_id)
            .await;
    }
    Ok(Json(json!({ "ok": true, "deletedMessage": true })))
}

#[derive(Deserialize)]
pub struct EditMessageBody {
    pub content: Option<Value>,
}

pub async fn edit_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(msg_id): Path<i64>,
    Json(body): Json<EditMessageBody>,
) -> AppResult<Json<Value>> {
    if auth.user.role == "manager" && !auth.user.has_right("canParticipateInChat") {
        return Err(AppError::forbidden(
            "Read-only manager accounts do not have permission to edit messages.",
        ));
    }
    if auth.user.is_blocked {
        return Err(AppError::forbidden(
            "Your account is blocked from sending or editing messages.",
        ));
    }
    if msg_id <= 0 {
        return Err(AppError::bad_request("Invalid message ID"));
    }

    let msg = state
        .db
        .query_one_opt("SELECT * FROM messages WHERE id = $1 LIMIT 1", &[DbVal::Int(msg_id)])
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    if msg.sender_id != auth.user.id {
        return Err(AppError::forbidden(
            "Only the original sender can edit this message.",
        ));
    }

    let dept = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg.channel_id)],
        )
        .await?
        .map(|r| row_to_department(&r))
        .ok_or_else(|| AppError::not_found("Channel not found"))?;

    if !dept.is_general && (!dept.is_approved || dept.is_blocked) {
        return Err(AppError::forbidden(
            "Messages cannot be edited while this department room is inactive or blocked.",
        ));
    }

    let Some(Value::String(raw_content)) = body.content else {
        return Err(AppError::bad_request("Message text must be a string."));
    };
    let next_content = raw_content.trim().to_string();
    if next_content.chars().count() > 4000 {
        return Err(AppError::bad_request(
            "Message text cannot exceed 4,000 characters.",
        ));
    }

    let has_linked_media = msg.attachment_url.is_some()
        || state
            .db
            .query_one_opt(
                "SELECT id FROM media_assets WHERE message_id = $1 LIMIT 1",
                &[DbVal::Int(msg.id)],
            )
            .await?
            .is_some();
    if next_content.is_empty() && !has_linked_media {
        return Err(AppError::bad_request(
            "Message text cannot be empty. Delete the message instead.",
        ));
    }

    if next_content == msg.content {
        let hydrated = hydrate_messages(&state.db, &state.auth, &[msg], Some(&dept.slug))
            .await?
            .into_iter()
            .next();
        return Ok(Json(json!({ "message": hydrated })));
    }

    let edited_at = now_iso();
    let updated = state
        .db
        .query_one_opt(
            "UPDATE messages SET content = $1, edited_at = $2 WHERE id = $3 RETURNING *",
            &[
                DbVal::Text(encrypt_text(&next_content)),
                DbVal::Text(edited_at),
                DbVal::Int(msg.id),
            ],
        )
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    let hydrated = hydrate_messages(&state.db, &state.auth, &[updated], Some(&dept.slug))
        .await?
        .into_iter()
        .next();
    if let Some(ref h) = hydrated {
        state
            .ws
            .broadcast_message_updated(&state.db, h, dept.is_general)
            .await;
    }

    Ok(Json(json!({ "message": hydrated })))
}

pub async fn delete_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(msg_id): Path<i64>,
) -> AppResult<Json<Value>> {
    if auth.user.role == "manager" && !auth.user.has_right("canParticipateInChat") {
        return Err(AppError::forbidden(
            "Read-only manager accounts do not have permission to delete messages.",
        ));
    }
    if msg_id <= 0 {
        return Err(AppError::bad_request("Invalid message ID"));
    }

    let msg = state
        .db
        .query_one_opt("SELECT * FROM messages WHERE id = $1 LIMIT 1", &[DbVal::Int(msg_id)])
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    if msg.sender_id != auth.user.id {
        return Err(AppError::forbidden(
            "Only the sender of a message can delete it and its media.",
        ));
    }

    let dept = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg.channel_id)],
        )
        .await?
        .map(|r| row_to_department(&r));

    unlink_media_for_message(&state.db, &state.storage, msg.id).await;
    state
        .db
        .execute("DELETE FROM messages WHERE id = $1", &[DbVal::Int(msg.id)])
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
pub struct PinMessageBody {
    pub pinned: Option<Value>,
}

pub async fn toggle_pin_message(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(msg_id): Path<i64>,
    body: Option<Json<PinMessageBody>>,
) -> AppResult<Json<Value>> {
    if !auth.user.has_right("canModerateMessages") {
        return Err(AppError::forbidden("Missing permission: canModerateMessages"));
    }
    if msg_id <= 0 {
        return Err(AppError::bad_request("Invalid message ID"));
    }

    let msg = state
        .db
        .query_one_opt("SELECT * FROM messages WHERE id = $1 LIMIT 1", &[DbVal::Int(msg_id)])
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    let dept = state
        .db
        .query_one_opt(
            "SELECT * FROM departments WHERE id = $1 LIMIT 1",
            &[DbVal::Int(msg.channel_id)],
        )
        .await?
        .map(|r| row_to_department(&r))
        .ok_or_else(|| AppError::not_found("Channel not found"))?;

    let next_pinned = match body.and_then(|b| b.0.pinned) {
        Some(Value::Bool(b)) => b,
        _ => !msg.is_pinned,
    };

    let updated = state
        .db
        .query_one_opt(
            "UPDATE messages SET is_pinned = $1, pinned_at = $2, pinned_by_id = $3 WHERE id = $4 RETURNING *",
            &[
                DbVal::Bool(next_pinned),
                DbVal::OptText(if next_pinned { Some(now_iso()) } else { None }),
                DbVal::OptInt(if next_pinned { Some(auth.user.id) } else { None }),
                DbVal::Int(msg.id),
            ],
        )
        .await?
        .map(|r| row_to_message(&r))
        .ok_or_else(|| AppError::not_found("Message not found"))?;

    let hydrated = hydrate_messages(&state.db, &state.auth, &[updated], Some(&dept.slug))
        .await?
        .into_iter()
        .next();
    if let Some(ref h) = hydrated {
        state
            .ws
            .broadcast_message_updated(&state.db, h, dept.is_general)
            .await;
    }

    Ok(Json(json!({ "message": hydrated })))
}

#[derive(Deserialize)]
pub struct InquiryStatusBody {
    pub status: Option<String>,
}

pub async fn update_inquiry_status(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
    Json(body): Json<InquiryStatusBody>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request(
            "Invalid or unapproved department inquiry parameters",
        ));
    };
    if dept.is_general || !dept.is_approved || citizen_id <= 0 {
        return Err(AppError::bad_request(
            "Invalid or unapproved department inquiry parameters",
        ));
    }

    let can_reply = auth.user.role == "admin"
        || auth.user.has_right("canParticipateInChat")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_reply {
        return Err(AppError::forbidden(
            "Only assigned department officers or authorized centre managers can update inquiry status.",
        ));
    }

    let status = if body.status.as_deref() == Some("resolved") {
        "resolved"
    } else {
        "open"
    };

    state
        .db
        .execute(
            "UPDATE messages SET status = $1 WHERE channel_id = $2 AND citizen_id = $3",
            &[
                DbVal::Text(status.to_string()),
                DbVal::Int(dept.id),
                DbVal::Int(citizen_id),
            ],
        )
        .await?;

    let now = now_iso();
    let existing = state
        .db
        .query_one_opt(
            "SELECT id FROM inquiry_tickets WHERE channel_id = $1 AND citizen_id = $2 LIMIT 1",
            &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
        )
        .await?;

    let resolved_at = if status == "resolved" {
        Some(now.clone())
    } else {
        None
    };

    if let Some(row) = existing {
        state
            .db
            .execute(
                "UPDATE inquiry_tickets SET status = $1, resolved_at = $2, updated_at = $3 WHERE id = $4",
                &[
                    DbVal::Text(status.to_string()),
                    DbVal::OptText(resolved_at),
                    DbVal::Text(now.clone()),
                    DbVal::Int(row.get_i64("id")),
                ],
            )
            .await?;
    } else {
        state
            .db
            .execute(
                "INSERT INTO inquiry_tickets (channel_id, citizen_id, priority, priority_order, queue_lane, status, resolved_at, created_at, updated_at)
                 VALUES ($1,$2,'normal',0,'intake',$3,$4,$5,$5)",
                &[
                    DbVal::Int(dept.id),
                    DbVal::Int(citizen_id),
                    DbVal::Text(status.to_string()),
                    DbVal::OptText(resolved_at),
                    DbVal::Text(now.clone()),
                ],
            )
            .await?;
    }

    state
        .ws
        .broadcast_inquiry_status(&state.db, dept.id, citizen_id, status)
        .await;

    if status == "resolved" {
        let state_bg = state.clone();
        let dept_bg = dept.clone();
        let actor_name = auth.user.name.clone();
        tokio::spawn(async move {
            if let Ok(Some(crow)) = state_bg
                .db
                .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(citizen_id)])
                .await
            {
                let citizen = row_to_user(&crow);
                if !citizen.is_blocked && citizen.email_notifications {
                    let _ = send_email_notification(
                        &state_bg.db,
                        &citizen.email,
                        &format!("[{}] Your Inquiry Has Been Marked Resolved", dept_bg.short_code),
                        &format!("Hello {}, your inquiry with {} was marked as resolved by {}.", citizen.name, dept_bg.name, actor_name),
                        &format!("<p>Hello <strong>{}</strong>,</p><p>Your inquiry with <strong>{}</strong> has been marked <strong>Resolved</strong> by {}.</p>", escape_html(&citizen.name), escape_html(&dept_bg.name), escape_html(&actor_name)),
                    ).await;
                }
            }
        });
    }

    Ok(Json(json!({ "ok": true, "status": status })))
}

pub async fn list_channel_officers(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved {
        return Err(AppError::not_found("Department not found"));
    }

    let can_view = auth.user.role == "admin"
        || auth.user.role == "manager"
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_view {
        return Err(AppError::forbidden(
            "Only desk officers or centre managers can list desk officers.",
        ));
    }

    let mut officers: Vec<(i64, String, Value)> = state
        .db
        .query(
            "SELECT id, name, email, role, department_id, avatar_color, avatar_url FROM users WHERE is_blocked = FALSE AND ((role = 'department' AND department_id = $1) OR role = 'admin' OR role = 'manager')",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .into_iter()
        .map(|r| {
            let did = r.get_opt_i64("department_id");
            let name = r.get_string("name");
            let own_rank = if did == Some(dept.id) { 0 } else { 1 };
            (
                own_rank,
                name.clone(),
                json!({
                    "id": r.get_i64("id"),
                    "name": name,
                    "email": r.get_string("email"),
                    "role": r.get_string("role"),
                    "departmentId": did,
                    "avatarColor": r.get_string("avatar_color"),
                    "avatarUrl": r.get_opt_string("avatar_url"),
                }),
            )
        })
        .collect();

    officers.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
    });

    let serialized: Vec<Value> = officers.into_iter().map(|o| o.2).collect();
    Ok(Json(json!({ "officers": serialized })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriageBody {
    pub assigned_officer_id: Option<Value>,
    pub claim_for_self: Option<bool>,
    pub priority: Option<String>,
    pub move_direction: Option<String>,
    pub queue_lane: Option<String>,
    pub ticket_status: Option<String>,
    pub internal_notes: Option<String>,
    pub transfer_to_channel_slug: Option<String>,
    pub transfer_note: Option<String>,
}

pub async fn triage_inquiry(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
    Json(body): Json<TriageBody>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request(
            "Invalid or unapproved department inquiry parameters",
        ));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved || citizen_id <= 0
    {
        return Err(AppError::bad_request(
            "Invalid or unapproved department inquiry parameters",
        ));
    }

    let can_triage = auth.user.role == "admin"
        || auth.user.has_right("canParticipateInChat")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_triage {
        return Err(AppError::forbidden(
            "Only assigned desk officers or authorized centre managers can manage inquiry queues.",
        ));
    }

    let citizen_exists = state
        .db
        .query_one_opt(
            "SELECT id FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(citizen_id)],
        )
        .await?
        .is_some();
    if !citizen_exists {
        return Err(AppError::not_found("Citizen account not found"));
    }

    let now = now_iso();
    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM inquiry_tickets WHERE channel_id = $1 AND citizen_id = $2 LIMIT 1",
            &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
        )
        .await?
        .map(|r| row_to_inquiry_ticket(&r));

    let ticket = match existing {
        Some(t) => t,
        None => {
            let row = state
                .db
                .query_one_opt(
                    "INSERT INTO inquiry_tickets (channel_id, citizen_id, priority, priority_order, queue_lane, status, created_at, updated_at)
                     VALUES ($1,$2,'normal',0,'intake','open',$3,$3) RETURNING *",
                    &[
                        DbVal::Int(dept.id),
                        DbVal::Int(citizen_id),
                        DbVal::Text(now.clone()),
                    ],
                )
                .await?
                .ok_or_else(|| AppError::internal("Failed to create inquiry ticket"))?;
            row_to_inquiry_ticket(&row)
        }
    };

    let mut assigned_officer_id = ticket.assigned_officer_id;
    let mut assigned_at = ticket.assigned_at.clone();
    let mut status = ticket.status.clone();
    let mut priority = ticket.priority.clone();
    let mut priority_order = ticket.priority_order;
    let mut queue_lane = ticket.queue_lane.clone();
    let mut resolved_at = ticket.resolved_at.clone();
    let mut internal_notes = ticket.internal_notes.clone();
    let mut escalated_to_channel_id = ticket.escalated_to_channel_id;
    let mut escalation_note = ticket.escalation_note.clone();

    if body.claim_for_self.unwrap_or(false) {
        assigned_officer_id = Some(auth.user.id);
        assigned_at = Some(now.clone());
        if status == "open" {
            status = "in_progress".to_string();
        }
    } else if let Some(ref val) = body.assigned_officer_id {
        if val.is_null() {
            assigned_officer_id = None;
            assigned_at = None;
        } else if let Some(target_oid) = val.as_i64().or_else(|| val.as_str().and_then(|s| s.parse().ok())) {
            let officer = state
                .db
                .query_one_opt(
                    "SELECT * FROM users WHERE id = $1 LIMIT 1",
                    &[DbVal::Int(target_oid)],
                )
                .await?
                .map(|r| row_to_user(&r));
            let valid_off = officer.as_ref().map(|o| {
                !o.is_blocked
                    && (o.role == "admin"
                        || o.role == "manager"
                        || (o.role == "department" && o.department_id == Some(dept.id)))
            }).unwrap_or(false);
            if !valid_off {
                return Err(AppError::bad_request(
                    "Selected assignee must be an active officer in this desk or a centre manager.",
                ));
            }
            assigned_officer_id = Some(target_oid);
            assigned_at = Some(now.clone());
            if status == "open" {
                status = "in_progress".to_string();
            }
        }
    }

    if let Some(ref p) = body.priority {
        if VALID_PRIORITIES.contains(&p.as_str()) {
            priority = p.clone();
        }
    }

    if let Some(dir) = body.move_direction.as_deref() {
        if dir == "up" || dir == "down" {
            let siblings = state
                .db
                .query(
                    "SELECT priority_order FROM inquiry_tickets WHERE channel_id = $1 AND priority = $2 AND citizen_id != $3",
                    &[
                        DbVal::Int(dept.id),
                        DbVal::Text(priority.clone()),
                        DbVal::Int(citizen_id),
                    ],
                )
                .await?;
            if dir == "up" {
                let max_order = siblings
                    .iter()
                    .map(|r| r.get_i64("priority_order"))
                    .fold(ticket.priority_order, i64::max);
                priority_order = max_order + 1;
            } else {
                let min_order = siblings
                    .iter()
                    .map(|r| r.get_i64("priority_order"))
                    .fold(ticket.priority_order, i64::min);
                priority_order = min_order - 1;
            }
        }
    }

    if let Some(ref lane) = body.queue_lane {
        if VALID_LANES.contains(&lane.as_str()) {
            queue_lane = lane.clone();
        }
    }

    if let Some(ref ts) = body.ticket_status {
        if VALID_TICKET_STATUSES.contains(&ts.as_str()) {
            status = ts.clone();
            resolved_at = if ts == "resolved" {
                Some(now.clone())
            } else {
                None
            };
            let msg_status = if ts == "resolved" { "resolved" } else { "open" };
            state
                .db
                .execute(
                    "UPDATE messages SET status = $1 WHERE channel_id = $2 AND citizen_id = $3",
                    &[
                        DbVal::Text(msg_status.to_string()),
                        DbVal::Int(dept.id),
                        DbVal::Int(citizen_id),
                    ],
                )
                .await?;
            state
                .ws
                .broadcast_inquiry_status(&state.db, dept.id, citizen_id, msg_status)
                .await;
        }
    }

    if let Some(ref notes) = body.internal_notes {
        internal_notes = notes.trim().chars().take(2000).collect();
    }

    let mut transferred_to_dept: Option<DepartmentRow> = None;
    if let Some(target_slug) = body
        .transfer_to_channel_slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let target_dept = get_department_by_slug(&state.db, target_slug).await;
        let Some(target_dept) = target_dept.filter(|td| {
            td.id != dept.id
                && !td.is_general
                && get_dept_room_type(td) == "department"
                && td.is_approved
                && !td.is_blocked
        }) else {
            return Err(AppError::bad_request(
                "Select another active, approved service desk to transfer this chat.",
            ));
        };

        let clean_note: String = body
            .transfer_note
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.chars().take(400).collect())
            .unwrap_or_else(|| "Escalated / transferred for specialist desk handling.".to_string());

        queue_lane = "escalated".to_string();
        status = "escalated".to_string();
        escalated_to_channel_id = Some(target_dept.id);
        escalation_note = clean_note.clone();

        state
            .db
            .execute(
                "INSERT INTO user_departments (user_id, department_id, created_at) VALUES ($1,$2,$3) ON CONFLICT (user_id, department_id) DO NOTHING",
                &[
                    DbVal::Int(citizen_id),
                    DbVal::Int(target_dept.id),
                    DbVal::Text(now.clone()),
                ],
            )
            .await?;

        let target_note = format!(
            "Transferred from {} ({}): {}",
            dept.name, dept.short_code, clean_note
        );
        let existing_target_tk = state
            .db
            .query_one_opt(
                "SELECT id FROM inquiry_tickets WHERE channel_id = $1 AND citizen_id = $2 LIMIT 1",
                &[DbVal::Int(target_dept.id), DbVal::Int(citizen_id)],
            )
            .await?;
        if let Some(tr) = existing_target_tk {
            state
                .db
                .execute(
                    "UPDATE inquiry_tickets SET priority = $1, queue_lane = 'intake', status = 'open', escalation_note = $2, updated_at = $3 WHERE id = $4",
                    &[
                        DbVal::Text(priority.clone()),
                        DbVal::Text(target_note),
                        DbVal::Text(now.clone()),
                        DbVal::Int(tr.get_i64("id")),
                    ],
                )
                .await?;
        } else {
            state
                .db
                .execute(
                    "INSERT INTO inquiry_tickets (channel_id, citizen_id, priority, priority_order, queue_lane, status, escalation_note, created_at, updated_at)
                     VALUES ($1,$2,$3,1,'intake','open',$4,$5,$5)",
                    &[
                        DbVal::Int(target_dept.id),
                        DbVal::Int(citizen_id),
                        DbVal::Text(priority.clone()),
                        DbVal::Text(target_note),
                        DbVal::Text(now.clone()),
                    ],
                )
                .await?;
        }

        let src_text = format!(
            "Transferred inquiry to {} ({}). Reason: {}",
            target_dept.name, target_dept.short_code, clean_note
        );
        let tgt_text = format!(
            "Incoming inquiry transferred from {} ({}) by {}. Reason: {}",
            dept.name, dept.short_code, auth.user.name, clean_note
        );

        let src_row = state
            .db
            .query_one_opt(
                "INSERT INTO messages (channel_id, sender_id, citizen_id, send_as_department, content, status, created_at) VALUES ($1,$2,$3,$4,$5,'open',$6) RETURNING *",
                &[
                    DbVal::Int(dept.id),
                    DbVal::Int(auth.user.id),
                    DbVal::OptInt(Some(citizen_id)),
                    DbVal::Bool(auth.user.role == "department"),
                    DbVal::Text(encrypt_text(&src_text)),
                    DbVal::Text(now.clone()),
                ],
            )
            .await?
            .map(|r| row_to_message(&r));

        let tgt_row = state
            .db
            .query_one_opt(
                "INSERT INTO messages (channel_id, sender_id, citizen_id, send_as_department, content, status, created_at) VALUES ($1,$2,$3,FALSE,$4,'open',$5) RETURNING *",
                &[
                    DbVal::Int(target_dept.id),
                    DbVal::Int(auth.user.id),
                    DbVal::OptInt(Some(citizen_id)),
                    DbVal::Text(encrypt_text(&tgt_text)),
                    DbVal::Text(now.clone()),
                ],
            )
            .await?
            .map(|r| row_to_message(&r));

        if let Some(sr) = src_row {
            if let Some(h) = hydrate_messages(&state.db, &state.auth, &[sr], Some(&dept.slug))
                .await?
                .into_iter()
                .next()
            {
                state.ws.broadcast_new_message(&state.db, &h, false).await;
            }
        }
        if let Some(tr) = tgt_row {
            if let Some(h) = hydrate_messages(&state.db, &state.auth, &[tr], Some(&target_dept.slug))
                .await?
                .into_iter()
                .next()
            {
                state.ws.broadcast_new_message(&state.db, &h, false).await;
            }
        }

        state
            .ws
            .broadcast_inquiry_triage(
                &state.db,
                target_dept.id,
                citizen_id,
                &priority,
                "intake",
                "open",
                None,
            )
            .await;

        transferred_to_dept = Some(target_dept);
    }

    let updated_row = state
        .db
        .query_one_opt(
            "UPDATE inquiry_tickets SET assigned_officer_id = $1, assigned_at = $2, status = $3, priority = $4, priority_order = $5, queue_lane = $6, resolved_at = $7, internal_notes = $8, escalated_to_channel_id = $9, escalation_note = $10, updated_at = $11 WHERE id = $12 RETURNING *",
            &[
                DbVal::OptInt(assigned_officer_id),
                DbVal::OptText(assigned_at),
                DbVal::Text(status),
                DbVal::Text(priority),
                DbVal::Int(priority_order),
                DbVal::Text(queue_lane),
                DbVal::OptText(resolved_at),
                DbVal::Text(internal_notes),
                DbVal::OptInt(escalated_to_channel_id),
                DbVal::Text(escalation_note),
                DbVal::Text(now),
                DbVal::Int(ticket.id),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to update inquiry ticket"))?;

    let updated_ticket = row_to_inquiry_ticket(&updated_row);
    state
        .ws
        .broadcast_inquiry_triage(
            &state.db,
            dept.id,
            citizen_id,
            &updated_ticket.priority,
            &updated_ticket.queue_lane,
            &updated_ticket.status,
            updated_ticket.assigned_officer_id,
        )
        .await;

    Ok(Json(json!({
        "ticket": serialize_ticket(&updated_ticket),
        "transferredTo": transferred_to_dept.map(|td| json!({
            "id": td.id,
            "slug": td.slug,
            "name": td.name,
        })),
    })))
}

pub async fn list_inquiry_face_verifications(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved || citizen_id <= 0
    {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    }

    let is_self_citizen = auth.user.role == "citizen" && auth.user.id == citizen_id;
    let is_staff = auth.user.role == "admin"
        || auth.user.role == "manager"
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !is_self_citizen && !is_staff {
        return Err(AppError::forbidden("Access denied"));
    }

    let rows: Vec<_> = state
        .db
        .query(
            "SELECT * FROM face_verifications WHERE channel_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 15",
            &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
        )
        .await?
        .into_iter()
        .map(|r| row_to_face_verification(&r))
        .collect();

    let mut staff_ids_set = HashSet::new();
    for r in &rows {
        if let Some(id) = r.requested_by_id {
            staff_ids_set.insert(id);
        }
        if let Some(id) = r.reviewed_by_id {
            staff_ids_set.insert(id);
        }
    }
    let staff_ids: Vec<i64> = staff_ids_set.into_iter().collect();
    let mut staff_map: HashMap<i64, String> = HashMap::new();
    if !staff_ids.is_empty() {
        let (in_c, vals) = build_in_clause_i64(&staff_ids, 1);
        for r in state
            .db
            .query(&format!("SELECT id, name FROM users WHERE id IN ({})", in_c), &vals)
            .await?
        {
            staff_map.insert(r.get_i64("id"), r.get_string("name"));
        }
    }

    let citizen_row = state
        .db
        .query_one_opt(
            "SELECT face_reference_url, face_captured_at FROM users WHERE id = $1 LIMIT 1",
            &[DbVal::Int(citizen_id)],
        )
        .await?;

    let latest_verified_row = state
        .db
        .query_one_opt(
            "SELECT completed_at, reviewed_at, created_at FROM face_verifications WHERE user_id = $1 AND status = 'verified' ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(citizen_id)],
        )
        .await?;

    let can_see_photos = is_self_citizen
        || has_full_citizen_data_access(&auth.user)
        || find_active_department_data_access_grant(&state.db, dept.id, citizen_id, "face")
            .await
            .is_some();

    let serialized: Vec<Value> = rows
        .iter()
        .map(|r| {
            let mut obj = serialize_face_verification(
                r,
                !is_staff,
                r.requested_by_id
                    .and_then(|id| staff_map.get(&id).map(String::as_str)),
                r.reviewed_by_id
                    .and_then(|id| staff_map.get(&id).map(String::as_str)),
            );
            if !can_see_photos {
                obj["snapshotUrl"] = Value::Null;
            }
            obj
        })
        .collect();

    let face_ref_url = citizen_row
        .as_ref()
        .and_then(|r| r.get_opt_string("face_reference_url"));
    let face_cap_at = citizen_row
        .as_ref()
        .and_then(|r| r.get_opt_string("face_captured_at"));
    let latest_verified_at = latest_verified_row.as_ref().and_then(|r| {
        r.get_opt_string("completed_at")
            .or_else(|| r.get_opt_string("reviewed_at"))
            .or_else(|| r.get_opt_string("created_at"))
    });

    Ok(Json(json!({
        "departmentRequiresFaceVerification": dept.requires_face_verification,
        "citizenHasFaceReference": face_ref_url.is_some(),
        "citizenFaceReferenceUrl": if can_see_photos { face_ref_url } else { None },
        "citizenFaceCapturedAt": face_cap_at,
        "citizenHasVerifiedFaceCheck": latest_verified_row.is_some(),
        "citizenLatestVerifiedFaceAt": latest_verified_at,
        "verifications": serialized,
    })))
}

#[derive(Deserialize)]
pub struct DataAccessRequestBody {
    pub scope: Option<String>,
    pub purpose: Option<String>,
    pub reason: Option<String>,
}

pub async fn request_citizen_data_access(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Json(body): Json<DataAccessRequestBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid department inquiry parameters."));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved || citizen_id <= 0
    {
        return Err(AppError::bad_request("Invalid department inquiry parameters."));
    }

    let can_request = auth.user.role == "admin"
        || auth.user.has_right("canManageUsers")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_request {
        return Err(AppError::forbidden(
            "Only assigned department officers can submit citizen data access requests for this desk.",
        ));
    }

    let scope = body
        .scope
        .as_deref()
        .filter(|s| VALID_DATA_ACCESS_SCOPES.contains(s))
        .unwrap_or("national_id")
        .to_string();
    let purpose = body
        .purpose
        .as_deref()
        .filter(|p| VALID_DATA_ACCESS_PURPOSES.contains(p))
        .unwrap_or("other")
        .to_string();
    let clean_reason: String = body
        .reason
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(300)
        .collect();
    if clean_reason.chars().count() < 3 {
        return Err(AppError::bad_request(
            "Please enter a brief, specific reason for requesting citizen data.",
        ));
    }

    let target_citizen = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(citizen_id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Citizen account not found."))?;

    let now = now_iso();
    let associated = is_citizen_associated_with_department(&state.db, dept.id, citizen_id).await;

    let denial_reason = if target_citizen.is_blocked {
        "Denied automatically: target citizen account is currently suspended."
    } else if target_citizen.role == "admin" {
        "Denied automatically: administrator accounts cannot be accessed by department requests."
    } else if !associated {
        "Denied automatically: citizen has no active inquiry, ticket, or desk membership with this department."
    } else {
        ""
    };

    let ip = client_ip_from(&headers, remote);

    if !denial_reason.is_empty() {
        let denied_row = state
            .db
            .query_one_opt(
                "INSERT INTO department_data_access_requests (channel_id, requested_by_id, citizen_id, scope, purpose, reason, status, decision_mode, decision_note, expires_at, revoked_at, revoked_by_id, access_count, last_accessed_at, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,'denied','auto_denied',$7,$8,NULL,NULL,0,NULL,$8) RETURNING *",
                &[
                    DbVal::Int(dept.id),
                    DbVal::Int(auth.user.id),
                    DbVal::Int(citizen_id),
                    DbVal::Text(scope.clone()),
                    DbVal::Text(purpose),
                    DbVal::Text(encrypt_text(&clean_reason)),
                    DbVal::Text(encrypt_text(denial_reason)),
                    DbVal::Text(now),
                ],
            )
            .await?
            .map(|r| row_to_department_data_access_request(&r))
            .ok_or_else(|| AppError::internal("Failed to record access request"))?;

        record_compliance_audit(
            &state.db,
            Some(auth.user.id),
            Some(citizen_id),
            "identity_access",
            "department_data_access_auto_denied",
            &format!(
                "Department {} ({}) request for {} access on account #{} was auto-denied ({}). Reason stated: \"{}\".",
                dept.name, dept.short_code, scope, citizen_id, denial_reason, clean_reason
            ),
            &ip,
        )
        .await;

        state
            .ws
            .broadcast_dept_data_access_updated(dept.id, citizen_id, Some(denied_row.id));

        return Err(AppError::CustomJson(
            StatusCode::FORBIDDEN,
            json!({
                "error": denial_reason,
                "request": serialize_data_access_grant_full(&denied_row),
            }),
        ));
    }

    let expires_at = future_iso_millis(DEPARTMENT_DATA_ACCESS_TTL_MS);
    let decision_note = format!(
        "Automatically approved for {} ({}): active citizen desk association verified (valid 4 hours).",
        dept.name, dept.short_code
    );

    let approved_row = state
        .db
        .query_one_opt(
            "INSERT INTO department_data_access_requests (channel_id, requested_by_id, citizen_id, scope, purpose, reason, status, decision_mode, decision_note, expires_at, revoked_at, revoked_by_id, access_count, last_accessed_at, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,'approved','auto_approved',$7,$8,NULL,NULL,0,NULL,$9) RETURNING *",
            &[
                DbVal::Int(dept.id),
                DbVal::Int(auth.user.id),
                DbVal::Int(citizen_id),
                DbVal::Text(scope.clone()),
                DbVal::Text(purpose),
                DbVal::Text(encrypt_text(&clean_reason)),
                DbVal::Text(encrypt_text(&decision_note)),
                DbVal::Text(expires_at),
                DbVal::Text(now),
            ],
        )
        .await?
        .map(|r| row_to_department_data_access_request(&r))
        .ok_or_else(|| AppError::internal("Failed to record access request"))?;

    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(citizen_id),
        "identity_access",
        "department_data_access_auto_approved",
        &format!(
            "Department {} ({}) auto-approved for {} access on {} (#{}) for \"{}\" (request #{}).",
            dept.name, dept.short_code, scope, target_citizen.name, citizen_id, clean_reason, approved_row.id
        ),
        &ip,
    )
    .await;

    state
        .ws
        .broadcast_dept_data_access_updated(dept.id, citizen_id, Some(approved_row.id));

    let mut req_json = serialize_data_access_grant_full(&approved_row);
    req_json["channelName"] = json!(dept.name);
    req_json["channelShortCode"] = json!(dept.short_code);
    req_json["requestedByName"] = json!(auth.user.name);
    req_json["citizenName"] = json!(target_citizen.name);
    req_json["isActive"] = json!(true);

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "ok": true,
            "request": req_json,
        })),
    ))
}

pub async fn revoke_citizen_data_access(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id, request_id)): Path<(String, i64, i64)>,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid access grant parameters."));
    };
    if citizen_id <= 0 || request_id <= 0 {
        return Err(AppError::bad_request("Invalid access grant parameters."));
    }

    let can_revoke = has_full_citizen_data_access(&auth.user)
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_revoke {
        return Err(AppError::forbidden(
            "You do not have permission to revoke this access grant.",
        ));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT * FROM department_data_access_requests WHERE id = $1 AND channel_id = $2 AND citizen_id = $3 LIMIT 1",
            &[
                DbVal::Int(request_id),
                DbVal::Int(dept.id),
                DbVal::Int(citizen_id),
            ],
        )
        .await?
        .map(|r| row_to_department_data_access_request(&r))
        .ok_or_else(|| AppError::not_found("Access grant record not found."))?;

    if existing.status != "approved" || existing.revoked_at.is_some() {
        return Ok(Json(json!({
            "ok": true,
            "request": serialize_data_access_grant_full(&existing),
        })));
    }

    let updated = state
        .db
        .query_one_opt(
            "UPDATE department_data_access_requests SET status = 'revoked', revoked_at = $1, revoked_by_id = $2 WHERE id = $3 RETURNING *",
            &[
                DbVal::Text(now_iso()),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Int(request_id),
            ],
        )
        .await?
        .map(|r| row_to_department_data_access_request(&r))
        .ok_or_else(|| AppError::not_found("Access grant record not found."))?;

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        Some(citizen_id),
        "identity_access",
        "department_data_access_revoked",
        &format!(
            "{} ({}) closed/revoked department {} access grant #{} for account #{}.",
            auth.user.name, auth.user.role, dept.name, request_id, citizen_id
        ),
        &ip,
    )
    .await;

    state
        .ws
        .broadcast_dept_data_access_updated(dept.id, citizen_id, Some(request_id));

    Ok(Json(json!({
        "ok": true,
        "request": serialize_data_access_grant_full(&updated),
    })))
}

#[derive(Deserialize)]
pub struct FaceRequestBody {
    pub note: Option<String>,
}

pub async fn request_inquiry_face_verification(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
    body: Option<Json<FaceRequestBody>>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved || citizen_id <= 0
    {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    }

    let can_request = auth.user.role == "admin"
        || auth.user.has_right("canParticipateInChat")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_request {
        return Err(AppError::forbidden(
            "Only desk officers or authorized centre managers can request face verification.",
        ));
    }

    let citizen = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(citizen_id)])
        .await?
        .map(|r| row_to_user(&r))
        .ok_or_else(|| AppError::not_found("Citizen account not found"))?;

    if let Some(latest_row) = state
        .db
        .query_one_opt(
            "SELECT * FROM face_verifications WHERE channel_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
        )
        .await?
    {
        let latest = row_to_face_verification(&latest_row);
        if latest.status == "verified" {
            let captured_ms = citizen
                .face_captured_at
                .as_deref()
                .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp_millis());
            let checked_str = latest
                .completed_at
                .as_deref()
                .or(latest.reviewed_at.as_deref())
                .unwrap_or(latest.created_at.as_str());
            let checked_ms = chrono::DateTime::parse_from_rfc3339(checked_str)
                .ok()
                .map(|dt| dt.timestamp_millis());
            let still_current = match (captured_ms, checked_ms) {
                (None, _) | (_, None) => true,
                (Some(cap), Some(chk)) => chk >= cap - 2000,
            };
            if still_current {
                return Err(AppError::conflict(
                    "Face verification is already matched for this inquiry.",
                ));
            }
        }
    }

    let clean_note: String = body
        .and_then(|b| b.0.note)
        .map(|s| s.trim().chars().take(240).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            "Desk officer requested a live face check to verify account ownership for this inquiry."
                .to_string()
        });

    let inserted_row = state
        .db
        .query_one_opt(
            "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, review_note, created_at)
             VALUES ($1,'inquiry_check',$2,$3,NULL,'pending',NULL,'device_capture',$4,$5,$6) RETURNING *",
            &[
                DbVal::Int(citizen_id),
                DbVal::OptInt(Some(dept.id)),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Text(encrypt_text(&clean_note)),
                DbVal::Text(encrypt_text("")),
                DbVal::Text(now_iso()),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to create face verification request"))?;

    let inserted = row_to_face_verification(&inserted_row);
    state
        .ws
        .broadcast_face_verification_updated(citizen_id, Some(dept.id), Some(inserted.id));

    if !citizen.is_blocked {
        let state_bg = state.clone();
        let dept_name = dept.name.clone();
        let dept_slug = dept.slug.clone();
        let note_bg = clean_note.clone();
        tokio::spawn(async move {
            let _ = send_push_to_users(
                &state_bg.db,
                &state_bg.http,
                &[citizen.id],
                &format!("{}: Identity Face Check Requested", dept_name),
                &note_bg,
                &format!("/channels/{}", dept_slug),
                Some(&dept_slug),
            )
            .await;
        });
    }

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "verification": serialize_face_verification(&inserted, false, Some(&auth.user.name), None),
        })),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubmitInquiryFaceBody {
    pub image_data_url: Option<String>,
    pub verification_id: Option<i64>,
    pub enroll_if_missing: Option<bool>,
    pub source: Option<String>,
}

pub async fn submit_inquiry_face_verification(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id)): Path<(String, i64)>,
    Json(body): Json<SubmitInquiryFaceBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    };
    if dept.is_general || get_dept_room_type(&dept) == "custom" || !dept.is_approved || citizen_id <= 0
    {
        return Err(AppError::bad_request("Invalid department inquiry parameters"));
    }

    let is_self_citizen = auth.user.role == "citizen" && auth.user.id == citizen_id;
    let is_staff = auth.user.role == "admin"
        || auth.user.has_right("canParticipateInChat")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !is_self_citizen && !is_staff {
        return Err(AppError::forbidden(
            "You do not have permission to submit verification for this inquiry.",
        ));
    }

    if body.source.as_deref() == Some("upload") {
        return Err(AppError::bad_request(
            "Live face verification requires your live camera. Photo uploads are disabled.",
        ));
    }

    let data_url = body.image_data_url.as_deref().unwrap_or("");
    let (saved_filename, saved_url, saved_buffer, _mime, analyzed) =
        store_face_snapshot_data_url(&state.storage, data_url, "camera").await?;

    let Some(citizen) = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(citizen_id)])
        .await?
        .map(|r| row_to_user(&r))
    else {
        delete_face_file(&state.storage, Some(&saved_url)).await;
        return Err(AppError::not_found("Citizen account not found"));
    };

    if let Some(latest_row) = state
        .db
        .query_one_opt(
            "SELECT * FROM face_verifications WHERE channel_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1",
            &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
        )
        .await?
    {
        let latest = row_to_face_verification(&latest_row);
        if latest.status == "verified" {
            let captured_ms = citizen
                .face_captured_at
                .as_deref()
                .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp_millis());
            let checked_str = latest
                .completed_at
                .as_deref()
                .or(latest.reviewed_at.as_deref())
                .unwrap_or(latest.created_at.as_str());
            let checked_ms = chrono::DateTime::parse_from_rfc3339(checked_str)
                .ok()
                .map(|dt| dt.timestamp_millis());
            let still_current = match (captured_ms, checked_ms) {
                (None, _) | (_, None) => true,
                (Some(cap), Some(chk)) => chk >= cap - 2000,
            };
            if still_current {
                delete_face_file(&state.storage, Some(&saved_url)).await;
                return Err(AppError::conflict(
                    "Identity is already matched for this inquiry.",
                ));
            }
        }
    }

    let mode = get_face_verification_mode(&state.db).await;
    let now = now_iso();
    let should_enroll = body.enroll_if_missing.unwrap_or(false)
        && is_self_citizen
        && citizen.face_reference_url.is_none();

    let mut enrolled_user: Option<crate::db::models::UserRow> = None;
    let assessment: FaceMatchAssessment = if should_enroll {
        let suspected_spoof = analyzed.face.as_ref().map(|lf| {
            (lf.real > 0.0 && lf.real < 0.18)
                || (lf.real > 0.0 && lf.real < 0.28 && lf.live > 0.0 && lf.live < 0.45)
        }).unwrap_or(false);

        if mode == "auto" && suspected_spoof {
            FaceMatchAssessment {
                status: "mismatch".to_string(),
                confidence: Some(0),
                method: "local_biometric".to_string(),
                summary: "Live capture failed liveness verification and appears to be a screen or printed photo. Please capture a live camera portrait.".to_string(),
            }
        } else {
            let ext = std::path::Path::new(&saved_filename)
                .extension()
                .and_then(|s| s.to_str())
                .map(|e| format!(".{}", e))
                .unwrap_or_else(|| ".jpg".to_string());
            let ref_filename = format!("face-ref-{}{}", Uuid::new_v4(), ext);
            state
                .storage
                .put_stored_file(StorageCategory::Faces, &ref_filename, &saved_buffer)
                .await
                .map_err(|_| AppError::internal("Failed to store enrolled face reference"))?;
            let ref_url = format!("/api/faces/{}", encode_uri_component(&ref_filename));

            if let Some(ur) = state
                .db
                .query_one_opt(
                    "UPDATE users SET face_reference_url = $1, face_captured_at = $2 WHERE id = $3 RETURNING *",
                    &[
                        DbVal::OptText(Some(ref_url)),
                        DbVal::OptText(Some(now.clone())),
                        DbVal::Int(citizen.id),
                    ],
                )
                .await?
            {
                enrolled_user = Some(row_to_user(&ur));
            }
            state.auth.invalidate_auth_user_cache(Some(citizen.id));

            if mode == "manual" {
                FaceMatchAssessment {
                    status: "review_required".to_string(),
                    confidence: None,
                    method: "manual_review".to_string(),
                    summary: format!(
                        "Face ID saved to your account. Live capture queued for {} confirmation.",
                        dept.name
                    ),
                }
            } else {
                FaceMatchAssessment {
                    status: "verified".to_string(),
                    confidence: Some(100),
                    method: "local_biometric".to_string(),
                    summary: format!(
                        "Face ID set up on your account and verified for {}.",
                        dept.name
                    ),
                }
            }
        }
    } else {
        match verify_live_face_against_reference(
            &state.storage,
            citizen.face_reference_url.as_deref(),
            &saved_buffer,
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
        }
    };

    let is_auto_verified = mode == "auto" && assessment.status == "verified";
    let review_note = if is_auto_verified {
        if enrolled_user.is_some() {
            "Enrolled face ID and verified for desk"
        } else {
            "Automatically verified via face match"
        }
    } else {
        ""
    };
    let auto_ts = if is_auto_verified {
        Some(now.clone())
    } else {
        None
    };

    let target_ver = if let Some(vid) = body.verification_id.filter(|id| *id > 0) {
        state
            .db
            .query_one_opt(
                "SELECT * FROM face_verifications WHERE id = $1 AND channel_id = $2 AND user_id = $3 LIMIT 1",
                &[
                    DbVal::Int(vid),
                    DbVal::Int(dept.id),
                    DbVal::Int(citizen_id),
                ],
            )
            .await?
            .map(|r| row_to_face_verification(&r))
    } else {
        state
            .db
            .query_one_opt(
                "SELECT * FROM face_verifications WHERE channel_id = $1 AND user_id = $2 AND status = 'pending' ORDER BY id DESC LIMIT 1",
                &[DbVal::Int(dept.id), DbVal::Int(citizen_id)],
            )
            .await?
            .map(|r| row_to_face_verification(&r))
    };

    let saved_row = if let Some(tv) = target_ver {
        if tv.snapshot_url.is_some() {
            delete_face_file(&state.storage, tv.snapshot_url.as_deref()).await;
        }
        let r = state
            .db
            .query_one_opt(
                "UPDATE face_verifications SET snapshot_url = $1, status = $2, confidence = $3, method = $4, summary = $5, reviewed_by_id = NULL, reviewed_at = $6, review_note = $7, completed_at = $8 WHERE id = $9 RETURNING *",
                &[
                    DbVal::OptText(Some(saved_url)),
                    DbVal::Text(assessment.status),
                    DbVal::OptInt(assessment.confidence),
                    DbVal::Text(assessment.method),
                    DbVal::Text(encrypt_text(&assessment.summary)),
                    DbVal::OptText(auto_ts.clone()),
                    DbVal::Text(encrypt_text(review_note)),
                    DbVal::OptText(auto_ts),
                    DbVal::Int(tv.id),
                ],
            )
            .await?
            .ok_or_else(|| AppError::internal("Failed to update face verification"))?;
        row_to_face_verification(&r)
    } else {
        let r = state
            .db
            .query_one_opt(
                "INSERT INTO face_verifications (user_id, purpose, channel_id, requested_by_id, snapshot_url, status, confidence, method, summary, reviewed_by_id, reviewed_at, review_note, completed_at, created_at)
                 VALUES ($1,'inquiry_check',$2,$3,$4,$5,$6,$7,$8,NULL,$9,$10,$11,$12) RETURNING *",
                &[
                    DbVal::Int(citizen_id),
                    DbVal::OptInt(Some(dept.id)),
                    DbVal::OptInt(if is_staff { Some(auth.user.id) } else { None }),
                    DbVal::OptText(Some(saved_url)),
                    DbVal::Text(assessment.status),
                    DbVal::OptInt(assessment.confidence),
                    DbVal::Text(assessment.method),
                    DbVal::Text(encrypt_text(&assessment.summary)),
                    DbVal::OptText(auto_ts.clone()),
                    DbVal::Text(encrypt_text(review_note)),
                    DbVal::OptText(auto_ts),
                    DbVal::Text(now),
                ],
            )
            .await?
            .ok_or_else(|| AppError::internal("Failed to record face verification"))?;
        row_to_face_verification(&r)
    };

    state
        .ws
        .broadcast_face_verification_updated(citizen_id, Some(dept.id), Some(saved_row.id));

    let mut resp = json!({
        "verification": serialize_face_verification(&saved_row, !is_staff, None, None),
        "mode": mode,
    });
    if let Some(ref eu) = enrolled_user {
        let auth_eu = crate::auth::user_row_to_auth_user(eu, None);
        resp["user"] = serialize_user(&auth_eu);
    }

    Ok((StatusCode::CREATED, Json(resp)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewFaceBody {
    pub status: Option<String>,
    pub review_note: Option<String>,
}

pub async fn review_inquiry_face_verification(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, citizen_id, verification_id)): Path<(String, i64, i64)>,
    Json(body): Json<ReviewFaceBody>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::bad_request("Invalid verification review parameters"));
    };
    if dept.is_general
        || get_dept_room_type(&dept) == "custom"
        || !dept.is_approved
        || citizen_id <= 0
        || verification_id <= 0
    {
        return Err(AppError::bad_request("Invalid verification review parameters"));
    }

    let can_review = auth.user.role == "admin"
        || auth.user.has_right("canParticipateInChat")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_review {
        return Err(AppError::forbidden(
            "Only desk officers or authorized centre managers can review face verifications.",
        ));
    }

    let row = state
        .db
        .query_one_opt(
            "SELECT * FROM face_verifications WHERE id = $1 AND channel_id = $2 AND user_id = $3 LIMIT 1",
            &[
                DbVal::Int(verification_id),
                DbVal::Int(dept.id),
                DbVal::Int(citizen_id),
            ],
        )
        .await?
        .map(|r| row_to_face_verification(&r))
        .ok_or_else(|| AppError::not_found("Face verification check not found"))?;

    if row.status == "verified" {
        return Err(AppError::conflict(
            "This face verification is already matched and locked.",
        ));
    }

    let next_status = match body.status.as_deref() {
        Some("verified") => "verified",
        Some("mismatch") => "mismatch",
        Some("declined") => "declined",
        _ => "review_required",
    };
    let review_note: String = body
        .review_note
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(240)
        .collect();
    let now = now_iso();

    let next_summary = if next_status == "verified" {
        if review_note.is_empty() {
            format!("Confirmed by {}.", auth.user.name)
        } else {
            format!("Confirmed by {}: {}", auth.user.name, review_note)
        }
    } else if next_status == "mismatch" {
        if review_note.is_empty() {
            format!("Flagged as mismatch by {}.", auth.user.name)
        } else {
            format!("Flagged as mismatch by {}: {}", auth.user.name, review_note)
        }
    } else {
        row.summary.clone()
    };

    let final_note = if !review_note.is_empty() {
        review_note
    } else {
        row.review_note.clone()
    };
    let final_completed = if next_status == "verified" {
        Some(now.clone())
    } else {
        row.completed_at.clone()
    };

    let updated = state
        .db
        .query_one_opt(
            "UPDATE face_verifications SET status = $1, reviewed_by_id = $2, reviewed_at = $3, completed_at = $4, review_note = $5, summary = $6 WHERE id = $7 RETURNING *",
            &[
                DbVal::Text(next_status.to_string()),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::OptText(Some(now)),
                DbVal::OptText(final_completed),
                DbVal::Text(encrypt_text(&final_note)),
                DbVal::Text(encrypt_text(&next_summary)),
                DbVal::Int(row.id),
            ],
        )
        .await?
        .map(|r| row_to_face_verification(&r))
        .ok_or_else(|| AppError::not_found("Face verification check not found"))?;

    state
        .ws
        .broadcast_face_verification_updated(citizen_id, Some(dept.id), Some(updated.id));

    Ok(Json(json!({
        "verification": serialize_face_verification(&updated, false, None, Some(&auth.user.name)),
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddManagerBody {
    pub mode: Option<String>,
    pub identifier: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub national_id: Option<String>,
    pub name: Option<String>,
    pub password: Option<String>,
}

pub async fn add_department_manager(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
    Json(body): Json<AddManagerBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let can_manage = auth.user.has_right("canManageDepartments")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_manage {
        return Err(AppError::forbidden(
            "Only department officers or authorized centre managers can add managers.",
        ));
    }

    let ident = body.identifier.as_deref().map(str::trim).unwrap_or("");
    if body.mode.as_deref() == Some("existing") || !ident.is_empty() {
        if ident.is_empty() {
            return Err(AppError::bad_request(
                "Enter the user email, phone number, or National ID.",
            ));
        }
        let target = find_user_by_identifier(&state.db, ident)
            .await
            .filter(|u| !u.is_blocked)
            .ok_or_else(|| {
                AppError::not_found("No active user account matches that identifier.")
            })?;

        if target.role == "admin" {
            return Err(AppError::bad_request(
                "The primary centre administrator cannot be reassigned as a desk officer.",
            ));
        }
        if target.role == "department" && target.department_id == Some(dept.id) {
            return Err(AppError::conflict(
                "This user is already a manager for this department desk.",
            ));
        }
        if target.role == "department"
            && target.department_id.is_some()
            && target.department_id != Some(dept.id)
        {
            return Err(AppError::conflict(
                "This user already manages another department desk.",
            ));
        }

        let updated_row = state
            .db
            .query_one_opt(
                "UPDATE users SET role = 'department', department_id = $1, avatar_color = $2 WHERE id = $3 RETURNING *",
                &[
                    DbVal::OptInt(Some(dept.id)),
                    DbVal::Text(dept.accent_color.clone()),
                    DbVal::Int(target.id),
                ],
            )
            .await?
            .ok_or_else(|| AppError::internal("Failed to assign manager"))?;

        state.auth.invalidate_auth_user_cache(Some(target.id));
        state.ws.broadcast_department_updated(dept.id);
        let updated_u = row_to_user(&updated_row);
        let auth_u = crate::auth::user_row_to_auth_user(&updated_u, None);
        return Ok((
            StatusCode::OK,
            Json(json!({ "user": serialize_user(&auth_u) })),
        ));
    }

    let clean_email = body
        .email
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .unwrap_or_default();
    let raw_phone = body.phone.as_deref().map(str::trim).unwrap_or("");
    let clean_nid = body.national_id.as_deref().map(str::trim).unwrap_or("");
    let clean_name = body.name.as_deref().map(str::trim).unwrap_or("");
    let password = body.password.as_deref().unwrap_or("");

    if clean_name.is_empty()
        || !clean_email.contains('@')
        || raw_phone.is_empty()
        || clean_nid.is_empty()
        || password.is_empty()
    {
        return Err(AppError::bad_request(
            "Name, email, phone, ID, and password are required.",
        ));
    }

    let phone_norm = validate_kenyan_phone(raw_phone).map_err(AppError::bad_request)?;
    let id_check = validate_kenyan_national_id(clean_nid).map_err(AppError::bad_request)?;
    if let Some(dup) =
        find_duplicate_user(&state.db, &clean_email, &phone_norm, &id_check.normalized, None).await
    {
        return Err(AppError::conflict(format!(
            "An account with this {} already exists.",
            dup
        )));
    }
    evaluate_password_strength(password).map_err(AppError::bad_request)?;

    let pw_hash = hash_password(password).map_err(|_| AppError::internal("Password hash failed"))?;
    let loc = dept.office_location.clone().unwrap_or_default();
    let avatar_col = if !dept.accent_color.is_empty() {
        dept.accent_color.clone()
    } else {
        pick_avatar_color(&clean_email).to_string()
    };

    let created_row = state
        .db
        .query_one_opt(
            "INSERT INTO users (name, email, recovery_email, phone, national_id, national_id_kind, location, password_hash, role, department_id, avatar_color, email_notifications, push_notifications, created_at)
             VALUES ($1,$2,$2,$3,$4,$5,$6,$7,'department',$8,$9,TRUE,TRUE,$10) RETURNING *",
            &[
                DbVal::Text(clean_name.to_string()),
                DbVal::Text(clean_email),
                DbVal::Text(phone_norm),
                DbVal::Text(id_check.normalized),
                DbVal::Text(id_check.kind.to_string()),
                DbVal::Text(encrypt_text(&loc)),
                DbVal::Text(pw_hash),
                DbVal::OptInt(Some(dept.id)),
                DbVal::Text(avatar_col),
                DbVal::Text(now_iso()),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to create manager account"))?;

    state.ws.broadcast_department_updated(dept.id);
    let created_u = row_to_user(&created_row);
    let auth_u = crate::auth::user_row_to_auth_user(&created_u, None);
    Ok((
        StatusCode::CREATED,
        Json(json!({ "user": serialize_user(&auth_u) })),
    ))
}

pub async fn list_department_managers(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(slug): Path<String>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let can_view = auth.user.role == "admin"
        || auth.user.role == "manager"
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_view {
        return Err(AppError::forbidden("Access denied"));
    }

    let managers: Vec<Value> = state
        .db
        .query(
            "SELECT id, name, email, phone, national_id, role, avatar_color, avatar_url, is_blocked, created_at FROM users WHERE role = 'department' AND department_id = $1",
            &[DbVal::Int(dept.id)],
        )
        .await?
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get_i64("id"),
                "name": r.get_string("name"),
                "email": r.get_string("email"),
                "phone": r.get_string("phone"),
                "nationalId": r.get_string("national_id"),
                "role": r.get_string("role"),
                "avatarColor": r.get_string("avatar_color"),
                "avatarUrl": r.get_opt_string("avatar_url"),
                "isBlocked": r.get_bool("is_blocked"),
                "createdAt": r.get_string("created_at"),
            })
        })
        .collect();

    Ok(Json(json!({ "managers": managers })))
}

pub async fn remove_department_manager(
    State(state): State<AppState>,
    auth: AuthContext,
    Path((slug, target_id)): Path<(String, i64)>,
) -> AppResult<Json<Value>> {
    let Some(dept) = get_department_by_slug(&state.db, &slug).await else {
        return Err(AppError::not_found("Department not found"));
    };
    if dept.is_general {
        return Err(AppError::not_found("Department not found"));
    }

    let can_manage = auth.user.has_right("canManageDepartments")
        || (auth.user.role == "department" && auth.user.department_id == Some(dept.id));
    if !can_manage {
        return Err(AppError::forbidden(
            "Only department officers or authorized centre managers can remove managers.",
        ));
    }
    if target_id <= 0 {
        return Err(AppError::bad_request("Invalid user ID"));
    }

    let target = state
        .db
        .query_one_opt("SELECT * FROM users WHERE id = $1 LIMIT 1", &[DbVal::Int(target_id)])
        .await?
        .map(|r| row_to_user(&r));

    let Some(t) = target.filter(|u| u.role == "department" && u.department_id == Some(dept.id)) else {
        return Err(AppError::not_found(
            "Manager not found in this department.",
        ));
    };

    let active_officers = state
        .db
        .query(
            "SELECT id FROM users WHERE role = 'department' AND department_id = $1 AND is_blocked = FALSE",
            &[DbVal::Int(dept.id)],
        )
        .await?;
    if active_officers.len() <= 1 {
        return Err(AppError::bad_request(
            "At least one active officer must remain assigned to this department desk.",
        ));
    }

    state
        .db
        .execute(
            "UPDATE users SET role = 'citizen', department_id = NULL WHERE id = $1",
            &[DbVal::Int(t.id)],
        )
        .await?;

    state.auth.invalidate_auth_user_cache(Some(t.id));
    state
        .ws
        .disconnect_user_sockets(t.id, "Department manager role removed", None, None);
    state.ws.broadcast_department_updated(dept.id);

    Ok(Json(json!({ "ok": true })))
}
