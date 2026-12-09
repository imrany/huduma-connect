use axum::body::to_bytes;
use axum::extract::{FromRequest, Multipart, Request};
use axum::http::header;
use serde_json::{Map, Value};
use std::collections::HashMap;
use uuid::Uuid;

use crate::biometrics::verify_image_magic_bytes;
use crate::error::{AppError, AppResult};
use crate::storage::{StorageCategory, StorageService};
use crate::validation::encode_uri_component;

pub struct UploadedFile {
    pub field_name: String,
    pub file_name: String,
    pub content_type: String,
    pub data: Vec<u8>,
}

pub struct ParsedMultipart {
    pub fields: HashMap<String, String>,
    pub files: Vec<UploadedFile>,
}

impl ParsedMultipart {
    pub fn field(&self, key: &str) -> Option<&str> {
        self.fields.get(key).map(|s| s.as_str())
    }

    pub fn field_trimmed(&self, key: &str) -> String {
        self.fields
            .get(key)
            .map(|s| s.trim().to_string())
            .unwrap_or_default()
    }

    pub fn first_file(&self, field_names: &[&str]) -> Option<&UploadedFile> {
        self.files
            .iter()
            .find(|f| field_names.contains(&f.field_name.as_str()))
    }
}

pub async fn parse_multipart(
    mut multipart: Multipart,
    max_file_bytes: usize,
    max_files: usize,
) -> AppResult<ParsedMultipart> {
    let mut fields = HashMap::new();
    let mut files = Vec::new();

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::bad_request(format!("Invalid multipart payload: {}", e)))?
    {
        let name = field.name().unwrap_or("").to_string();
        if let Some(file_name) = field.file_name().map(str::to_string) {
            if files.len() >= max_files {
                return Err(AppError::bad_request(format!(
                    "Too many files attached (maximum {}).",
                    max_files
                )));
            }
            let content_type = field
                .content_type()
                .unwrap_or("application/octet-stream")
                .to_string();
            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError::bad_request(format!("Failed reading uploaded file: {}", e)))?;
            if bytes.len() > max_file_bytes {
                return Err(AppError::PayloadTooLarge(format!(
                    "Uploaded file exceeds maximum allowed size ({} MB).",
                    (max_file_bytes / (1024 * 1024)).max(1)
                )));
            }
            if !bytes.is_empty() || !file_name.is_empty() {
                files.push(UploadedFile {
                    field_name: name,
                    file_name: if file_name.is_empty() {
                        "upload".into()
                    } else {
                        file_name
                    },
                    content_type,
                    data: bytes.to_vec(),
                });
            }
        } else if !name.is_empty() {
            let txt = field
                .text()
                .await
                .map_err(|e| AppError::bad_request(format!("Invalid form field: {}", e)))?;
            fields.insert(name, txt);
        }
    }

    Ok(ParsedMultipart { fields, files })
}

pub async fn parse_multipart_or_json(
    req: Request,
    max_file_bytes: usize,
    max_files: usize,
) -> AppResult<(Value, Vec<UploadedFile>)> {
    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    if ct.starts_with("multipart/form-data") {
        let mp = Multipart::from_request(req, &())
            .await
            .map_err(|e| AppError::bad_request(format!("Invalid multipart payload: {}", e)))?;
        let parsed = parse_multipart(mp, max_file_bytes, max_files).await?;
        let mut map = Map::new();
        for (k, v) in parsed.fields {
            map.insert(k, Value::String(v));
        }
        Ok((Value::Object(map), parsed.files))
    } else {
        let bytes = to_bytes(req.into_body(), 2 * 1024 * 1024)
            .await
            .map_err(|_| AppError::PayloadTooLarge("Request payload exceeds size limit.".to_string()))?;
        if bytes.is_empty() {
            return Ok((Value::Object(Map::new()), Vec::new()));
        }
        let val: Value = serde_json::from_slice(&bytes)
            .map_err(|_| AppError::bad_request("Invalid JSON request body."))?;
        Ok((val, Vec::new()))
    }
}

pub fn json_str(v: &Value, key: &str) -> Option<String> {
    match v.get(key) {
        Some(Value::String(s)) => Some(s.clone()),
        _ => None,
    }
}

pub fn json_i64(v: &Value, key: &str) -> Option<i64> {
    match v.get(key) {
        Some(Value::Number(n)) => n.as_i64(),
        Some(Value::String(s)) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
}

pub fn json_bool(v: &Value, key: &str) -> Option<bool> {
    match v.get(key) {
        Some(Value::Bool(b)) => Some(*b),
        Some(Value::String(s)) => match s.trim().to_lowercase().as_str() {
            "true" | "1" | "yes" | "on" => Some(true),
            "false" | "0" | "no" | "off" => Some(false),
            _ => None,
        },
        Some(Value::Number(n)) => n.as_i64().map(|x| x != 0),
        _ => None,
    }
}

pub fn infer_safe_raster_image_ext(buf: &[u8], declared_mime: &str) -> Option<(&'static str, &'static str)> {
    let lower = declared_mime.to_lowercase();
    if lower == "image/svg+xml" {
        return None;
    }
    if buf.len() >= 12 {
        if verify_image_magic_bytes(buf, "image/jpeg") {
            return Some(("image/jpeg", ".jpg"));
        }
        if verify_image_magic_bytes(buf, "image/png") {
            return Some(("image/png", ".png"));
        }
        if verify_image_magic_bytes(buf, "image/webp") {
            return Some(("image/webp", ".webp"));
        }
    }
    if buf.len() >= 6 && (&buf[0..6] == b"GIF87a" || &buf[0..6] == b"GIF89a") {
        return Some(("image/gif", ".gif"));
    }
    if buf.len() >= 4 && buf[0] == 0x00 && buf[1] == 0x00 && buf[2] == 0x01 && buf[3] == 0x00 {
        return Some(("image/x-icon", ".ico"));
    }
    None
}

pub async fn validate_and_store_image(
    storage: &StorageService,
    category: StorageCategory,
    route_prefix: &str,
    file: &UploadedFile,
    max_bytes: usize,
) -> AppResult<String> {
    if file.data.is_empty() {
        return Err(AppError::bad_request("Uploaded image is empty."));
    }
    if file.data.len() > max_bytes {
        return Err(AppError::PayloadTooLarge(format!(
            "Image exceeds {} MB size limit.",
            (max_bytes / (1024 * 1024)).max(1)
        )));
    }
    let Some((_mime, ext)) = infer_safe_raster_image_ext(&file.data, &file.content_type) else {
        return Err(AppError::bad_request(
            "Only valid PNG, JPG, WEBP, GIF, or ICO images are allowed.",
        ));
    };
    let filename = format!("{}{}", Uuid::new_v4(), ext);
    storage
        .put_stored_file(category, &filename, &file.data)
        .await
        .map_err(|_| AppError::internal("Failed to store uploaded image."))?;
    Ok(format!("{}/{}", route_prefix, encode_uri_component(&filename)))
}
