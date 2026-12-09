use axum::{
    body::Body,
    extract::Path,
    http::{header, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
    Json,
};
use rust_embed::RustEmbed;
use serde_json::json;

#[derive(RustEmbed)]
#[folder = "../dist"]
pub struct DistAssets;

#[derive(RustEmbed)]
#[folder = "../docs"]
pub struct DocsAssets;

#[derive(RustEmbed)]
#[folder = "assets/face-models"]
pub struct FaceModelAssets;

fn build_embedded_response(data: &[u8], mime: &str, cache_control: &str) -> Response {
    let mut resp = Response::new(Body::from(data.to_vec()));
    *resp.status_mut() = StatusCode::OK;
    if let Ok(ct) = HeaderValue::from_str(mime) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    if let Ok(cc) = HeaderValue::from_str(cache_control) {
        resp.headers_mut().insert(header::CACHE_CONTROL, cc);
    }
    resp.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    resp
}

pub async fn serve_docs_root() -> Response {
    serve_doc_path(String::new()).await
}

pub async fn serve_docs_wildcard(Path(path): Path<String>) -> Response {
    serve_doc_path(path).await
}

async fn serve_doc_path(raw: String) -> Response {
    let clean = raw
        .trim_start_matches('/')
        .replace('\\', "/");
    if clean.contains("..") {
        return (StatusCode::FORBIDDEN, "Forbidden").into_response();
    }
    let rel = if clean.is_empty() || clean.ends_with('/') {
        format!("{}index.html", clean)
    } else {
        clean.clone()
    };

    if let Some(file) = DocsAssets::get(&rel).or_else(|| {
        if !rel.contains('.') {
            DocsAssets::get(&format!("{}/index.html", rel.trim_end_matches('/')))
        } else {
            None
        }
    }) {
        let mime = mime_guess::from_path(&rel)
            .first_or_octet_stream()
            .to_string();
        return build_embedded_response(&file.data, &mime, "public, max-age=300");
    }
    (StatusCode::NOT_FOUND, "Not found").into_response()
}

pub async fn spa_fallback(uri: Uri) -> Response {
    let raw_path = uri.path();
    if raw_path == "/api" || raw_path.starts_with("/api/") {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "API endpoint not found" })),
        )
            .into_response();
    }

    let trimmed = raw_path.trim_start_matches('/');
    if trimmed.contains("..") {
        return (StatusCode::BAD_REQUEST, "Invalid path").into_response();
    }

    let candidate = if trimmed.is_empty() {
        "index.html"
    } else {
        trimmed
    };

    if let Some(file) = DistAssets::get(candidate) {
        let mime = mime_guess::from_path(candidate)
            .first_or_octet_stream()
            .to_string();
        let cache = if candidate == "index.html"
            || candidate == "sw.js"
            || candidate == "registerSW.js"
            || candidate == "manifest.webmanifest"
        {
            "no-cache"
        } else if candidate.starts_with("assets/") {
            "public, max-age=31536000, immutable"
        } else {
            "public, max-age=3600"
        };
        return build_embedded_response(&file.data, &mime, cache);
    }

    // Do not fall back to index.html for missing static file extensions
    if let Some(last) = candidate.rsplit('/').next() {
        if last.contains('.') && !last.ends_with(".html") {
            return (StatusCode::NOT_FOUND, "Not found").into_response();
        }
    }

    if let Some(index) = DistAssets::get("index.html") {
        return build_embedded_response(&index.data, "text/html; charset=utf-8", "no-cache");
    }

    (
        StatusCode::NOT_FOUND,
        "Frontend bundle missing. Run npm run build before building the Rust binary.",
    )
        .into_response()
}
