use axum::{extract::State, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::AuthContext;
use crate::db::{
    helpers::{get_branding_payload, now_iso},
    DbVal,
};
use crate::error::{AppError, AppResult};
use crate::notifications::{init_web_push, is_web_push_configured, send_push_to_users};
use crate::state::AppState;

#[derive(Deserialize)]
pub struct PushKeysBody {
    pub p256dh: Option<String>,
    pub auth: Option<String>,
}

#[derive(Deserialize)]
pub struct SubscribeBody {
    pub endpoint: Option<String>,
    pub keys: Option<PushKeysBody>,
}

#[derive(Deserialize)]
pub struct UnsubscribeBody {
    pub endpoint: Option<String>,
}

pub async fn vapid_public_key(State(state): State<AppState>) -> AppResult<Json<Value>> {
    if !is_web_push_configured(&state.db).await {
        return Err(AppError::service_unavailable(
            "Web Push notifications are not configured.",
        ));
    }
    let Some(public_key) = init_web_push(&state.db).await else {
        return Err(AppError::service_unavailable(
            "Web Push notifications are not configured.",
        ));
    };
    Ok(Json(json!({ "publicKey": public_key })))
}

pub async fn subscribe_push(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<SubscribeBody>,
) -> AppResult<Json<Value>> {
    if !is_web_push_configured(&state.db).await {
        return Err(AppError::service_unavailable(
            "Web Push notifications are not configured by the administrator.",
        ));
    }
    let endpoint = body.endpoint.as_deref().map(str::trim).unwrap_or("");
    let p256dh = body
        .keys
        .as_ref()
        .and_then(|k| k.p256dh.as_deref())
        .map(str::trim)
        .unwrap_or("");
    let auth_key = body
        .keys
        .as_ref()
        .and_then(|k| k.auth.as_deref())
        .map(str::trim)
        .unwrap_or("");

    if endpoint.is_empty() || p256dh.is_empty() || auth_key.is_empty() {
        return Err(AppError::bad_request("Invalid push subscription object"));
    }

    let existing = state
        .db
        .query_one_opt(
            "SELECT id FROM push_subscriptions WHERE endpoint = $1 LIMIT 1",
            &[DbVal::Text(endpoint.to_string())],
        )
        .await?;

    if let Some(row) = existing {
        state
            .db
            .execute(
                "UPDATE push_subscriptions SET user_id = $1, p256dh = $2, auth = $3 WHERE id = $4",
                &[
                    DbVal::Int(auth.user.id),
                    DbVal::Text(p256dh.to_string()),
                    DbVal::Text(auth_key.to_string()),
                    DbVal::Int(row.get_i64("id")),
                ],
            )
            .await?;
    } else {
        state
            .db
            .execute(
                "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at) VALUES ($1, $2, $3, $4, $5)",
                &[
                    DbVal::Int(auth.user.id),
                    DbVal::Text(endpoint.to_string()),
                    DbVal::Text(p256dh.to_string()),
                    DbVal::Text(auth_key.to_string()),
                    DbVal::Text(now_iso()),
                ],
            )
            .await?;
    }

    state
        .db
        .execute(
            "UPDATE users SET push_notifications = $1 WHERE id = $2",
            &[DbVal::Bool(true), DbVal::Int(auth.user.id)],
        )
        .await?;

    Ok(Json(json!({ "ok": true })))
}

pub async fn unsubscribe_push(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(body): Json<UnsubscribeBody>,
) -> AppResult<Json<Value>> {
    let endpoint = body.endpoint.as_deref().map(str::trim).unwrap_or("");
    if !endpoint.is_empty() {
        state
            .db
            .execute(
                "DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2",
                &[DbVal::Text(endpoint.to_string()), DbVal::Int(auth.user.id)],
            )
            .await?;
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn test_push(
    State(state): State<AppState>,
    auth: AuthContext,
) -> AppResult<Json<Value>> {
    if !is_web_push_configured(&state.db).await {
        return Err(AppError::service_unavailable(
            "Web Push notifications are not configured by the administrator.",
        ));
    }
    let branding = get_branding_payload(&state.db).await;
    let sent = send_push_to_users(
        &state.db,
        &state.http,
        &[auth.user.id],
        &format!("{} Alerts Active", branding.app_name),
        "Real-time service desk notifications are active for your account.",
        "/channels/general",
        Some("general"),
    )
    .await;
    Ok(Json(json!({ "sent": sent })))
}
