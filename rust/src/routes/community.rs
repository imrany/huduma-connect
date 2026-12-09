use axum::{
    extract::{ConnectInfo, Path, Query, Request, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::SocketAddr;

use crate::auth::{record_compliance_audit, AuthContext, OptionalAuthContext};
use crate::crypto::encrypt_text;
use crate::db::{
    helpers::{
        delete_old_logo_file, get_branding_payload, hydrate_messages, normalize_event_category,
        now_iso, serialize_events_list,
    },
    row_to_event, row_to_message, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::rate_limit::extract_client_ip;
use crate::routes::multipart_util::{
    json_bool, json_i64, json_str, parse_multipart_or_json, validate_and_store_image,
};
use crate::state::AppState;
use crate::storage::StorageCategory;
use crate::updater::UpdaterService;
use crate::validation::{is_valid_hex_color, permission_label};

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

fn is_valid_event_date(date_str: &str) -> bool {
    let bytes = date_str.as_bytes();
    bytes.len() == 10
        && bytes[0..4].iter().all(u8::is_ascii_digit)
        && bytes[4] == b'-'
        && bytes[5..7].iter().all(u8::is_ascii_digit)
        && bytes[7] == b'-'
        && bytes[8..10].iter().all(u8::is_ascii_digit)
}

pub async fn get_releases(
    State(state): State<AppState>,
    opt_auth: OptionalAuthContext,
) -> AppResult<Json<Value>> {
    let can_manage = opt_auth
        .user
        .as_ref()
        .is_some_and(|u| !u.is_blocked && !u.is_locked && u.has_right("canManageSettings"));

    if can_manage {
        let payload = state.updater.get_admin_payload(&state.db, true).await;
        let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
        val["canManage"] = json!(true);
        Ok(Json(val))
    } else {
        let payload = state.updater.get_public_payload(&state.db, true).await;
        let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
        val["canManage"] = json!(false);
        Ok(Json(val))
    }
}

#[derive(Deserialize)]
pub struct CheckUpdatesBody {
    pub repo: Option<String>,
}

pub async fn admin_check_updates(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    body: Option<Json<CheckUpdatesBody>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    if let Some(repo_raw) = body.and_then(|b| b.0.repo) {
        if !repo_raw.trim().is_empty() {
            let clean_repo =
                UpdaterService::normalize_repo_input(&repo_raw).map_err(AppError::bad_request)?;
            state
                .db
                .set_app_config_value("github_updates_repo", &clean_repo)
                .await?;
        }
    }

    state
        .updater
        .refresh_releases(&state.db, None, true)
        .await
        .map_err(|e| AppError::bad_request(e.to_string()))?;

    let payload = state.updater.get_admin_payload(&state.db, false).await;
    let ip = client_ip_from(&headers, remote);
    let repo_note = payload
        .public
        .repository
        .as_deref()
        .map(|r| format!(" for {}", r))
        .unwrap_or_default();
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        None,
        "governance",
        "updates_checked",
        &format!(
            "Checked GitHub releases{} (installed v{}).",
            repo_note, payload.public.current_version
        ),
        &ip,
    )
    .await;

    let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
    val["canManage"] = json!(true);
    Ok(Json(val))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullUpdateBody {
    pub tag_name: Option<String>,
    pub confirm_major: Option<bool>,
}

pub async fn admin_pull_update(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
    Json(body): Json<PullUpdateBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canManageSettings")?;
    let tag_name = body.tag_name.unwrap_or_default().trim().to_string();
    if tag_name.is_empty() {
        return Err(AppError::bad_request(
            "Select a target GitHub release tag to pull.",
        ));
    }

    let payload = state
        .updater
        .start_pull_and_apply(
            &state.db,
            &state.ws,
            &tag_name,
            body.confirm_major.unwrap_or(false),
            &auth.user.name,
        )
        .await
        .map_err(|e| AppError::bad_request(e.to_string()))?;

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        None,
        "governance",
        "update_pull_started",
        &format!(
            "Initiated release update pull for {} from v{}.",
            tag_name, payload.public.current_version
        ),
        &ip,
    )
    .await;

    let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
    val["canManage"] = json!(true);
    Ok((StatusCode::ACCEPTED, Json(val)))
}

pub async fn admin_stop_updates(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let payload = state
        .updater
        .stop_updates(&state.db, &state.ws, &auth.user.name)
        .await;
    state.ws.broadcast_config_updated();

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        None,
        "governance",
        "updates_stopped",
        "Stopped active/automatic GitHub release updates cleanly.",
        &ip,
    )
    .await;

    let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
    val["canManage"] = json!(true);
    Ok(Json(val))
}

pub async fn admin_resume_updates(
    State(state): State<AppState>,
    auth: AuthContext,
    headers: HeaderMap,
    remote: Option<ConnectInfo<SocketAddr>>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageSettings")?;
    let payload = state.updater.resume_updates(&state.db, &state.ws).await;
    state.ws.broadcast_config_updated();

    let ip = client_ip_from(&headers, remote);
    record_compliance_audit(
        &state.db,
        Some(auth.user.id),
        None,
        "governance",
        "updates_resumed",
        "Resumed GitHub release update checks and pull capability.",
        &ip,
    )
    .await;

    let mut val = serde_json::to_value(payload).unwrap_or_else(|_| json!({}));
    val["canManage"] = json!(true);
    Ok(Json(val))
}

#[derive(Deserialize)]
pub struct PosterTargetQuery {
    pub target: Option<String>,
}

fn parse_poster_target_key(raw: &str) -> AppResult<(&'static str, Option<i64>, String)> {
    let trimmed = raw.trim();
    if trimmed == "centre" {
        return Ok(("centre", None, "poster_centre".to_string()));
    }
    if let Some(rest) = trimmed.strip_prefix("dept:") {
        if !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()) {
            if let Ok(dept_id) = rest.parse::<i64>() {
                if dept_id > 0 {
                    return Ok(("dept", Some(dept_id), format!("poster_dept_{}", dept_id)));
                }
            }
        }
    }
    Err(AppError::bad_request("Invalid poster target."))
}

pub async fn get_poster_config(
    State(state): State<AppState>,
    _auth: AuthContext,
    Query(query): Query<PosterTargetQuery>,
) -> AppResult<Json<Value>> {
    let raw_target = query.target.as_deref().unwrap_or("centre");
    let (_, _, key) = parse_poster_target_key(raw_target)?;
    let cfg = state.db.get_app_config_map().await.unwrap_or_default();
    let parsed = cfg
        .get(&key)
        .filter(|s| !s.trim().is_empty())
        .and_then(|s| serde_json::from_str::<Value>(s).ok());
    Ok(Json(json!({ "config": parsed })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchPosterBody {
    pub target: Option<String>,
    pub headline: Option<String>,
    pub brief_info: Option<String>,
    pub placement_subtitle: Option<String>,
    pub show_contact_footer: Option<bool>,
}

pub async fn patch_poster_config(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<PatchPosterBody>,
) -> AppResult<Json<Value>> {
    let user = &auth.user;
    let raw_target = body.target.as_deref().unwrap_or("centre");
    let (kind, dept_id_opt, key) = parse_poster_target_key(raw_target)?;

    if kind == "centre" {
        if !user.has_right("canManageSettings") {
            return Err(AppError::forbidden(
                "Only administrators or managers with Centre settings rights can save the centre poster.",
            ));
        }
    } else if let Some(dept_id) = dept_id_opt {
        if !user.has_right("canManageSettings")
            && !user.has_right("canManageDepartments")
            && !(user.role == "department" && user.department_id == Some(dept_id))
        {
            return Err(AppError::forbidden(
                "You can only customize posters for your assigned department.",
            ));
        }
    }

    let sanitized = json!({
        "headline": body.headline.unwrap_or_default().trim().chars().take(140).collect::<String>(),
        "briefInfo": body.brief_info.unwrap_or_default().trim().chars().take(500).collect::<String>(),
        "placementSubtitle": body.placement_subtitle.unwrap_or_default().trim().chars().take(160).collect::<String>(),
        "showContactFooter": body.show_contact_footer.unwrap_or(true),
        "updatedAt": now_iso(),
    });
    state
        .db
        .set_app_config_value(&key, &sanitized.to_string())
        .await?;

    Ok(Json(json!({ "config": sanitized })))
}

pub async fn delete_poster_config(
    State(state): State<AppState>,
    auth: AuthContext,
    Query(query): Query<PosterTargetQuery>,
) -> AppResult<Json<Value>> {
    let user = &auth.user;
    let raw_target = query.target.as_deref().unwrap_or("centre");
    let (kind, dept_id_opt, key) = parse_poster_target_key(raw_target)?;

    if kind == "centre" {
        if !user.has_right("canManageSettings") {
            return Err(AppError::forbidden("Forbidden"));
        }
    } else if let Some(dept_id) = dept_id_opt {
        if !user.has_right("canManageSettings")
            && !user.has_right("canManageDepartments")
            && !(user.role == "department" && user.department_id == Some(dept_id))
        {
            return Err(AppError::forbidden("Forbidden"));
        }
    }

    state.db.set_app_config_value(&key, "").await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn list_public_events(
    State(state): State<AppState>,
    opt_auth: OptionalAuthContext,
) -> AppResult<Json<Value>> {
    let viewer_id = opt_auth.user.as_ref().map(|u| u.id);
    let events = serialize_events_list(&state.db, viewer_id, false).await?;
    Ok(Json(json!({ "events": events })))
}

pub async fn toggle_event_rsvp(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(event_id): Path<i64>,
) -> AppResult<Json<Value>> {
    if event_id <= 0 {
        return Err(AppError::bad_request("Invalid event ID"));
    }

    let ev_row = state
        .db
        .query_one_opt(
            "SELECT * FROM centre_events WHERE id = $1 LIMIT 1",
            &[DbVal::Int(event_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Event not found"))?;
    let ev = row_to_event(&ev_row);

    if !ev.is_published {
        return Err(AppError::not_found("Event not found"));
    }
    if ev.is_cancelled {
        return Err(AppError::bad_request("This event has been cancelled."));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT id FROM event_rsvps WHERE event_id = $1 AND user_id = $2 LIMIT 1",
            &[DbVal::Int(ev.id), DbVal::Int(auth.user.id)],
        )
        .await?;

    let is_rsvped = if let Some(ex) = existing {
        state
            .db
            .execute(
                "DELETE FROM event_rsvps WHERE id = $1",
                &[DbVal::Int(ex.get_i64("id"))],
            )
            .await?;
        false
    } else {
        if let Some(cap) = ev.capacity.filter(|&c| c > 0) {
            let current_count = state
                .db
                .query_one_opt(
                    "SELECT count(*) AS cnt FROM event_rsvps WHERE event_id = $1",
                    &[DbVal::Int(ev.id)],
                )
                .await?
                .map(|r| r.get_i64("cnt"))
                .unwrap_or(0);
            if current_count >= cap {
                return Err(AppError::conflict(
                    "This event has reached full capacity.",
                ));
            }
        }
        state
            .db
            .execute(
                "INSERT INTO event_rsvps (event_id, user_id, created_at) VALUES ($1,$2,$3) ON CONFLICT (event_id, user_id) DO NOTHING",
                &[DbVal::Int(ev.id), DbVal::Int(auth.user.id), DbVal::Text(now_iso())],
            )
            .await?;
        true
    };

    let rsvp_count = state
        .db
        .query_one_opt(
            "SELECT count(*) AS cnt FROM event_rsvps WHERE event_id = $1",
            &[DbVal::Int(ev.id)],
        )
        .await?
        .map(|r| r.get_i64("cnt"))
        .unwrap_or(0);

    state.ws.broadcast_event_updated(Some(ev.id));
    Ok(Json(json!({
        "ok": true,
        "isRsvped": is_rsvped,
        "rsvpCount": rsvp_count,
    })))
}

pub async fn list_admin_events(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    require_monitor_access(&auth)?;
    let mut events = serialize_events_list(&state.db, Some(auth.user.id), true).await?;
    events.sort_by(|a, b| {
        let da = a.get("eventDate").and_then(|v| v.as_str()).unwrap_or("");
        let db_s = b.get("eventDate").and_then(|v| v.as_str()).unwrap_or("");
        let cmp = db_s.cmp(da);
        if cmp != std::cmp::Ordering::Equal {
            return cmp;
        }
        let ta = a.get("startTime").and_then(|v| v.as_str()).unwrap_or("");
        let tb = b.get("startTime").and_then(|v| v.as_str()).unwrap_or("");
        ta.cmp(tb)
    });
    Ok(Json(json!({ "events": events })))
}

pub async fn create_event(
    State(state): State<AppState>,
    auth: AuthContext,
    req: Request,
) -> AppResult<(StatusCode, Json<Value>)> {
    require_right(&auth, "canManageEvents")?;
    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;

    let title: String = json_str(&body, "title")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(140)
        .collect();
    let summary: String = json_str(&body, "summary")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(2000)
        .collect();
    let event_date = json_str(&body, "eventDate")
        .unwrap_or_default()
        .trim()
        .to_string();

    if title.is_empty() {
        return Err(AppError::bad_request("Event title is required."));
    }
    if !is_valid_event_date(&event_date) {
        return Err(AppError::bad_request(
            "Provide a valid event date (YYYY-MM-DD).",
        ));
    }

    let branding = get_branding_payload(&state.db).await;
    let location = {
        let raw: String = json_str(&body, "location")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(180)
            .collect();
        if raw.is_empty() {
            if !branding.center_location.is_empty() {
                branding.center_location.clone()
            } else {
                branding.center_name.clone()
            }
        } else {
            raw
        }
    };

    let is_all_day = json_bool(&body, "isAllDay").unwrap_or(false);
    let start_time = if is_all_day {
        String::new()
    } else {
        json_str(&body, "startTime")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(10)
            .collect()
    };
    let end_time = if is_all_day {
        String::new()
    } else {
        json_str(&body, "endTime")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(10)
            .collect()
    };
    let requirements: String = json_str(&body, "requirements")
        .unwrap_or_default()
        .trim()
        .chars()
        .take(600)
        .collect();
    let category = normalize_event_category(json_str(&body, "category").as_deref());
    let accent_color = json_str(&body, "accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or_else(|| "#DC2626".to_string());

    let capacity: Option<i64> = match body.get("capacity") {
        Some(Value::Null) | None => None,
        Some(Value::String(s)) if s.trim().is_empty() => None,
        Some(Value::Number(n)) => {
            let cap = n
                .as_i64()
                .ok_or_else(|| AppError::bad_request("Capacity must be a positive whole number."))?;
            if !(1..=50000).contains(&cap) {
                return Err(AppError::bad_request(
                    "Capacity must be a positive whole number.",
                ));
            }
            Some(cap)
        }
        Some(Value::String(s)) => {
            let cap = s
                .trim()
                .parse::<i64>()
                .map_err(|_| AppError::bad_request("Capacity must be a positive whole number."))?;
            if !(1..=50000).contains(&cap) {
                return Err(AppError::bad_request(
                    "Capacity must be a positive whole number.",
                ));
            }
            Some(cap)
        }
        _ => {
            return Err(AppError::bad_request(
                "Capacity must be a positive whole number.",
            ));
        }
    };

    let mut linked_channel_id: Option<i64> = None;
    if let Some(cid) = json_i64(&body, "linkedChannelId").filter(|&x| x > 0) {
        if let Some(dept) = state.db.get_department_by_id(cid).await? {
            linked_channel_id = Some(dept.id);
        }
    }

    let is_published = json_bool(&body, "isPublished").unwrap_or(true);
    let cover_file = files
        .iter()
        .find(|f| f.field_name == "coverImage")
        .or_else(|| files.first());
    let cover_image_url = if let Some(file) = cover_file {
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

    let now = now_iso();
    let created_row = state
        .db
        .query_one_opt(
            "INSERT INTO centre_events (
                title, summary, category, location, event_date, start_time, end_time,
                is_all_day, requirements, cover_image_url, accent_color, capacity,
                linked_channel_id, is_cancelled, is_published, created_by_id, created_at, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,false,$14,$15,$16,$16) RETURNING *",
            &[
                DbVal::Text(encrypt_text(&title)),
                DbVal::Text(encrypt_text(&summary)),
                DbVal::Text(category.clone()),
                DbVal::Text(encrypt_text(&location)),
                DbVal::Text(event_date.clone()),
                DbVal::Text(start_time.clone()),
                DbVal::Text(end_time.clone()),
                DbVal::Bool(is_all_day),
                DbVal::Text(encrypt_text(&requirements)),
                DbVal::OptText(cover_image_url),
                DbVal::Text(accent_color),
                DbVal::OptInt(capacity),
                DbVal::OptInt(linked_channel_id),
                DbVal::Bool(is_published),
                DbVal::OptInt(Some(auth.user.id)),
                DbVal::Text(now.clone()),
            ],
        )
        .await?
        .ok_or_else(|| AppError::internal("Failed to create event"))?;
    let created_id = created_row.get_i64("id");

    if is_published && json_bool(&body, "announceInGeneral") == Some(true) {
        if let Some(general) = state.db.get_department_by_slug("general").await? {
            let time_part = if is_all_day {
                "All day".to_string()
            } else {
                [start_time.as_str(), end_time.as_str()]
                    .into_iter()
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join(" – ")
            };
            let mut lines = vec![format!("Upcoming Event: {} ({})", title, category)];
            lines.push(if time_part.is_empty() {
                format!("Date: {}", event_date)
            } else {
                format!("Date: {} · {}", event_date, time_part)
            });
            if !location.is_empty() {
                lines.push(format!("Venue: {}", location));
            }
            if !summary.is_empty() {
                lines.push(summary);
            }
            if !requirements.is_empty() {
                lines.push(format!("What to bring: {}", requirements));
            }
            let content = lines.join("\n");
            if let Some(msg_row) = state
                .db
                .query_one_opt(
                    "INSERT INTO messages (channel_id, sender_id, citizen_id, content, status, created_at) VALUES ($1,$2,NULL,$3,'open',$4) RETURNING *",
                    &[
                        DbVal::Int(general.id),
                        DbVal::Int(auth.user.id),
                        DbVal::Text(encrypt_text(&content)),
                        DbVal::Text(now),
                    ],
                )
                .await?
            {
                let m = row_to_message(&msg_row);
                let mut hlist =
                    hydrate_messages(&state.db, &state.auth, &[m], Some(&general.slug)).await?;
                if let Some(h) = hlist.pop() {
                    state.ws.broadcast_new_message(&state.db, &h, true).await;
                }
            }
        }
    }

    state.ws.broadcast_event_updated(Some(created_id));
    let all = serialize_events_list(&state.db, Some(auth.user.id), true).await?;
    let serialized = all
        .into_iter()
        .find(|v| v.get("id").and_then(|x| x.as_i64()) == Some(created_id));
    Ok((StatusCode::CREATED, Json(json!({ "event": serialized }))))
}

pub async fn update_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(event_id): Path<i64>,
    req: Request,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageEvents")?;
    if event_id <= 0 {
        return Err(AppError::bad_request("Invalid event ID"));
    }

    let (body, files) = parse_multipart_or_json(req, 5 * 1024 * 1024, 1).await?;
    let existing_row = state
        .db
        .query_one_opt(
            "SELECT * FROM centre_events WHERE id = $1 LIMIT 1",
            &[DbVal::Int(event_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Event not found"))?;
    let existing = row_to_event(&existing_row);

    let next_title = json_str(&body, "title")
        .map(|s| s.trim().chars().take(140).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| existing.title.clone());
    let next_summary = json_str(&body, "summary")
        .map(|s| s.trim().chars().take(2000).collect::<String>())
        .unwrap_or_else(|| existing.summary.clone());
    let next_category = match json_str(&body, "category") {
        Some(c) => normalize_event_category(Some(&c)),
        None => existing.category.clone(),
    };
    let next_location = json_str(&body, "location")
        .map(|s| s.trim().chars().take(180).collect::<String>())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| existing.location.clone());

    let next_date = if let Some(d) = json_str(&body, "eventDate") {
        let clean = d.trim().to_string();
        if !is_valid_event_date(&clean) {
            return Err(AppError::bad_request(
                "Provide a valid event date (YYYY-MM-DD).",
            ));
        }
        clean
    } else {
        existing.event_date.clone()
    };

    let next_all_day = json_bool(&body, "isAllDay").unwrap_or(existing.is_all_day);
    let next_start = if next_all_day {
        String::new()
    } else {
        json_str(&body, "startTime")
            .map(|s| s.trim().chars().take(10).collect::<String>())
            .unwrap_or_else(|| existing.start_time.clone())
    };
    let next_end = if next_all_day {
        String::new()
    } else {
        json_str(&body, "endTime")
            .map(|s| s.trim().chars().take(10).collect::<String>())
            .unwrap_or_else(|| existing.end_time.clone())
    };
    let next_reqs = json_str(&body, "requirements")
        .map(|s| s.trim().chars().take(600).collect::<String>())
        .unwrap_or_else(|| existing.requirements.clone());
    let next_accent = json_str(&body, "accentColor")
        .filter(|c| is_valid_hex_color(c))
        .unwrap_or_else(|| existing.accent_color.clone());

    let next_capacity = match body.get("capacity") {
        None => existing.capacity,
        Some(Value::Null) => None,
        Some(Value::String(s)) if s.trim().is_empty() => None,
        Some(Value::Number(n)) => {
            let cap = n
                .as_i64()
                .ok_or_else(|| AppError::bad_request("Capacity must be a positive whole number."))?;
            if !(1..=50000).contains(&cap) {
                return Err(AppError::bad_request(
                    "Capacity must be a positive whole number.",
                ));
            }
            Some(cap)
        }
        Some(Value::String(s)) => {
            let cap = s
                .trim()
                .parse::<i64>()
                .map_err(|_| AppError::bad_request("Capacity must be a positive whole number."))?;
            if !(1..=50000).contains(&cap) {
                return Err(AppError::bad_request(
                    "Capacity must be a positive whole number.",
                ));
            }
            Some(cap)
        }
        _ => {
            return Err(AppError::bad_request(
                "Capacity must be a positive whole number.",
            ));
        }
    };

    let next_linked_channel = match body.get("linkedChannelId") {
        None => existing.linked_channel_id,
        Some(Value::Null) => None,
        Some(Value::String(s)) if s.trim().is_empty() => None,
        _ => {
            if let Some(cid) = json_i64(&body, "linkedChannelId").filter(|&x| x > 0) {
                state
                    .db
                    .get_department_by_id(cid)
                    .await?
                    .map(|d| d.id)
            } else {
                existing.linked_channel_id
            }
        }
    };

    let next_published = json_bool(&body, "isPublished").unwrap_or(existing.is_published);
    let next_cancelled = json_bool(&body, "isCancelled").unwrap_or(existing.is_cancelled);

    let mut next_cover = existing.cover_image_url.clone();
    let cover_file = files
        .iter()
        .find(|f| f.field_name == "coverImage")
        .or_else(|| files.first());
    if let Some(file) = cover_file {
        let uploaded = validate_and_store_image(
            &state.storage,
            StorageCategory::Logos,
            "/api/logos",
            file,
            5 * 1024 * 1024,
        )
        .await?;
        delete_old_logo_file(&state.storage, existing.cover_image_url.as_deref()).await;
        next_cover = Some(uploaded);
    } else if json_bool(&body, "removeCoverImage") == Some(true) {
        delete_old_logo_file(&state.storage, existing.cover_image_url.as_deref()).await;
        next_cover = None;
    }

    let now = now_iso();
    state
        .db
        .execute(
            "UPDATE centre_events SET
                title = $1, summary = $2, category = $3, location = $4, event_date = $5,
                start_time = $6, end_time = $7, is_all_day = $8, requirements = $9,
                cover_image_url = $10, accent_color = $11, capacity = $12,
                linked_channel_id = $13, is_published = $14, is_cancelled = $15, updated_at = $16
             WHERE id = $17",
            &[
                DbVal::Text(encrypt_text(&next_title)),
                DbVal::Text(encrypt_text(&next_summary)),
                DbVal::Text(next_category),
                DbVal::Text(encrypt_text(&next_location)),
                DbVal::Text(next_date),
                DbVal::Text(next_start),
                DbVal::Text(next_end),
                DbVal::Bool(next_all_day),
                DbVal::Text(encrypt_text(&next_reqs)),
                DbVal::OptText(next_cover),
                DbVal::Text(next_accent),
                DbVal::OptInt(next_capacity),
                DbVal::OptInt(next_linked_channel),
                DbVal::Bool(next_published),
                DbVal::Bool(next_cancelled),
                DbVal::Text(now),
                DbVal::Int(existing.id),
            ],
        )
        .await?;

    state.ws.broadcast_event_updated(Some(existing.id));
    let all = serialize_events_list(&state.db, Some(auth.user.id), true).await?;
    let serialized = all
        .into_iter()
        .find(|v| v.get("id").and_then(|x| x.as_i64()) == Some(existing.id));
    Ok(Json(json!({ "event": serialized })))
}

pub async fn delete_event(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(event_id): Path<i64>,
) -> AppResult<Json<Value>> {
    require_right(&auth, "canManageEvents")?;
    if event_id <= 0 {
        return Err(AppError::bad_request("Invalid event ID"));
    }

    let existing_row = state
        .db
        .query_one_opt(
            "SELECT * FROM centre_events WHERE id = $1 LIMIT 1",
            &[DbVal::Int(event_id)],
        )
        .await?
        .ok_or_else(|| AppError::not_found("Event not found"))?;
    let existing = row_to_event(&existing_row);

    delete_old_logo_file(&state.storage, existing.cover_image_url.as_deref()).await;
    state
        .db
        .execute(
            "DELETE FROM centre_events WHERE id = $1",
            &[DbVal::Int(existing.id)],
        )
        .await?;
    state.ws.broadcast_event_updated(Some(existing.id));
    Ok(Json(json!({ "ok": true })))
}
