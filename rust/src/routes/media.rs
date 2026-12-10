use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{AuthContext, OptionalAuthContext};
use crate::biometrics::{infer_face_mime_from_filename, infer_id_doc_mime_from_filename};
use crate::db::{
    helpers::{find_active_department_data_access_grant, touch_department_data_access_grant},
    row_to_media_asset, DbVal,
};
use crate::error::{AppError, AppResult};
use crate::routes::static_assets::FaceModelAssets;
use crate::state::AppState;
use crate::storage::StorageCategory;
use crate::validation::is_safe_storage_filename;

#[derive(Deserialize)]
pub struct SignedUploadQuery {
    exp: Option<String>,
    sig: Option<String>,
}

pub async fn health(State(state): State<AppState>) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    match state.db.ping().await {
        Ok(()) => Ok(Json(json!({
            "ok": true,
            "product": crate::metadata::PRODUCT_NAME,
            "publisher": crate::metadata::PUBLISHER_NAME,
            "version": crate::metadata::APP_VERSION,
            "buildTarget": crate::metadata::BUILD_TARGET,
            "runtime": "rust",
            "db": state.db.driver_name(),
            "storage": state.storage.driver_name(),
        }))),
        Err(err) => {
            tracing::error!("Health check failed: {}", err);
            Err((
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "ok": false, "error": "Service health check failed" })),
            ))
        }
    }
}

pub async fn serve_logo(
    State(state): State<AppState>,
    Path(filename): Path<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    if !is_safe_storage_filename(&filename) {
        return Err(AppError::bad_request("Invalid filename"));
    }
    state
        .storage
        .send_stored_file(
            StorageCategory::Logos,
            &filename,
            &headers,
            None,
            Some("public, max-age=86400"),
            &[("X-Content-Type-Options", "nosniff")],
        )
        .await
        .ok_or_else(|| AppError::not_found("Logo not found"))
}

pub async fn serve_avatar(
    State(state): State<AppState>,
    Path(filename): Path<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    if !is_safe_storage_filename(&filename) {
        return Err(AppError::bad_request("Invalid filename"));
    }
    state
        .storage
        .send_stored_file(
            StorageCategory::Avatars,
            &filename,
            &headers,
            None,
            Some("public, max-age=86400"),
            &[("X-Content-Type-Options", "nosniff")],
        )
        .await
        .ok_or_else(|| AppError::not_found("Avatar not found"))
}

pub async fn serve_face_model(Path(filename): Path<String>) -> Response {
    if !is_safe_storage_filename(&filename) {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": "Invalid filename" }))).into_response();
    }
    let Some(asset) = FaceModelAssets::get(&filename) else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Face model asset not found" }))).into_response();
    };
    let ct = if filename.ends_with(".json") {
        "application/json; charset=utf-8"
    } else {
        "application/octet-stream"
    };
    let mut resp = Response::new(Body::from(asset.data.to_vec()));
    *resp.status_mut() = StatusCode::OK;
    resp.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(ct));
    resp.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400, immutable"),
    );
    resp
}

pub async fn serve_face_file(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(filename): Path<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    if !is_safe_storage_filename(&filename) {
        return Err(AppError::bad_request("Invalid filename"));
    }

    let target_url = format!("/api/faces/{}", crate::validation::encode_uri_component(&filename));
    let alt_url = format!("/api/faces/{}", filename);

    // Find owner user ID via users.face_reference_url or face_verifications.snapshot_url
    let mut owner_id: Option<i64> = state
        .db
        .query_one_opt(
            "SELECT id FROM users WHERE face_reference_url = $1 OR face_reference_url = $2 LIMIT 1",
            &[DbVal::Text(target_url.clone()), DbVal::Text(alt_url.clone())],
        )
        .await
        .ok()
        .flatten()
        .map(|r| r.get_i64("id"));

    let mut channel_id_hint: Option<i64> = None;
    if owner_id.is_none() {
        if let Ok(Some(fv)) = state
            .db
            .query_one_opt(
                "SELECT user_id, channel_id FROM face_verifications WHERE snapshot_url = $1 OR snapshot_url = $2 ORDER BY id DESC LIMIT 1",
                &[DbVal::Text(target_url), DbVal::Text(alt_url)],
            )
            .await
        {
            owner_id = Some(fv.get_i64("user_id"));
            channel_id_hint = fv.get_opt_i64("channel_id");
        }
    }

    let is_owner = owner_id == Some(auth.user.id);
    let is_privileged = auth.user.role == "admin" || auth.user.has_right("canManageUsers");

    let mut granted_by_dept = false;
    if !is_owner && !is_privileged {
        if auth.user.role == "department" {
            if let (Some(dept_id), Some(cid)) = (auth.user.department_id, owner_id) {
                let target_dept = channel_id_hint.unwrap_or(dept_id);
                if target_dept == dept_id {
                    if let Some(grant) =
                        find_active_department_data_access_grant(&state.db, dept_id, cid, "face")
                            .await
                    {
                        touch_department_data_access_grant(&state.db, grant.id).await;
                        granted_by_dept = true;
                    }
                }
            }
        }
    }

    if !is_owner && !is_privileged && !granted_by_dept {
        return Err(AppError::forbidden(
            "Forbidden: active authorization is required to inspect this face record.",
        ));
    }

    let mime = infer_face_mime_from_filename(&filename);
    state
        .storage
        .send_stored_file(
            StorageCategory::Faces,
            &filename,
            &headers,
            Some(mime),
            Some("private, no-store"),
            &[
                ("Content-Disposition", "inline"),
                ("Content-Security-Policy", "sandbox"),
                ("X-Content-Type-Options", "nosniff"),
            ],
        )
        .await
        .ok_or_else(|| AppError::not_found("Face image not found"))
}

pub async fn serve_id_doc_file(
    State(state): State<AppState>,
    auth: AuthContext,
    Path(filename): Path<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    if !is_safe_storage_filename(&filename) {
        return Err(AppError::bad_request("Invalid filename"));
    }

    let target_url = format!("/api/id-docs/{}", crate::validation::encode_uri_component(&filename));
    let alt_url = format!("/api/id-docs/{}", filename);

    let mut owner_id: Option<i64> = state
        .db
        .query_one_opt(
            "SELECT id FROM users WHERE national_id_card_url = $1 OR national_id_card_url = $2 LIMIT 1",
            &[DbVal::Text(target_url.clone()), DbVal::Text(alt_url.clone())],
        )
        .await
        .ok()
        .flatten()
        .map(|r| r.get_i64("id"));

    if owner_id.is_none() {
        if let Ok(Some(nid)) = state
            .db
            .query_one_opt(
                "SELECT user_id FROM national_id_verifications WHERE id_card_image_url = $1 OR id_card_image_url = $2 OR selfie_snapshot_url = $1 OR selfie_snapshot_url = $2 ORDER BY id DESC LIMIT 1",
                &[DbVal::Text(target_url), DbVal::Text(alt_url)],
            )
            .await
        {
            owner_id = Some(nid.get_i64("user_id"));
        }
    }

    let is_owner = owner_id == Some(auth.user.id);
    let is_privileged = auth.user.role == "admin" || auth.user.has_right("canManageUsers");

    let mut granted_by_dept = false;
    if !is_owner && !is_privileged && auth.user.role == "department" {
        if let (Some(dept_id), Some(cid)) = (auth.user.department_id, owner_id) {
            if let Some(grant) =
                find_active_department_data_access_grant(&state.db, dept_id, cid, "national_id")
                    .await
            {
                touch_department_data_access_grant(&state.db, grant.id).await;
                granted_by_dept = true;
            }
        }
    }

    if !is_owner && !is_privileged && !granted_by_dept {
        return Err(AppError::forbidden(
            "Forbidden: active authorization is required to inspect this National ID document.",
        ));
    }

    let mime = infer_id_doc_mime_from_filename(&filename);
    state
        .storage
        .send_stored_file(
            StorageCategory::IdDocs,
            &filename,
            &headers,
            Some(mime),
            Some("private, no-store"),
            &[
                ("Content-Disposition", "inline"),
                ("Content-Security-Policy", "sandbox"),
                ("X-Content-Type-Options", "nosniff"),
            ],
        )
        .await
        .ok_or_else(|| AppError::not_found("ID document not found"))
}

pub async fn serve_upload_file(
    State(state): State<AppState>,
    opt_auth: OptionalAuthContext,
    Path(filename): Path<String>,
    Query(query): Query<SignedUploadQuery>,
    headers: HeaderMap,
) -> AppResult<Response> {
    if !is_safe_storage_filename(&filename) {
        return Err(AppError::bad_request("Invalid filename"));
    }

    let sig_valid = match (&query.exp, &query.sig) {
        (Some(exp), Some(sig)) => state.auth.verify_upload_signature(&filename, exp, sig),
        _ => false,
    };

    let asset = state
        .db
        .query_one_opt(
            "SELECT * FROM media_assets WHERE storage_filename = $1 LIMIT 1",
            &[DbVal::Text(filename.clone())],
        )
        .await
        .ok()
        .flatten()
        .map(|r| row_to_media_asset(&r));

    if !sig_valid {
        let Some(ref user) = opt_auth.user else {
            return Err(AppError::unauthorized("Authentication required"));
        };
        if let Some(ref a) = asset {
            let allowed = state
                .ws
                .can_user_receive_channel_message(
                    &state.db,
                    user,
                    false,
                    a.channel_id,
                    a.citizen_id,
                    None,
                )
                .await;
            if !allowed {
                return Err(AppError::forbidden("Forbidden"));
            }
        }
    }

    let guessed_mime = mime_guess::from_path(&filename)
        .first_or_octet_stream()
        .essence_str()
        .to_string();
    let raw_mime = asset
        .as_ref()
        .map(|a| a.mime_type.as_str())
        .filter(|m| !m.is_empty())
        .unwrap_or(guessed_mime.as_str());
    let lower_mime = raw_mime.to_lowercase();
    let lower_name = filename.to_lowercase();
    let is_active_content = lower_mime.contains("svg")
        || lower_mime.contains("html")
        || lower_mime.contains("javascript")
        || lower_mime.contains("ecmascript")
        || lower_mime.contains("xml")
        || [".svg", ".svgz", ".html", ".htm", ".xhtml", ".js", ".mjs", ".cjs", ".xml"]
            .iter()
            .any(|ext| lower_name.ends_with(ext));

    let effective_mime = if is_active_content {
        "application/octet-stream"
    } else {
        raw_mime
    };
    let is_safe_inline = !is_active_content
        && (lower_mime.starts_with("image/")
            || lower_mime.starts_with("audio/")
            || lower_mime.starts_with("video/"));

    let disp_name = asset
        .as_ref()
        .map(|a| a.original_name.replace(['"', '\r', '\n', '\\'], "_"))
        .unwrap_or_else(|| filename.replace(['"', '\r', '\n', '\\'], "_"));
    let disp = format!(
        "{}; filename=\"{}\"",
        if is_safe_inline { "inline" } else { "attachment" },
        disp_name
    );

    state
        .storage
        .send_stored_file(
            StorageCategory::Uploads,
            &filename,
            &headers,
            Some(effective_mime),
            Some("private, max-age=3600"),
            &[
                ("Content-Disposition", &disp),
                ("Content-Security-Policy", "default-src 'none'; sandbox"),
                ("X-Content-Type-Options", "nosniff"),
            ],
        )
        .await
        .ok_or_else(|| AppError::not_found("File not found"))
}
