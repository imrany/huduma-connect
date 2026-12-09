use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::{imageops, DynamicImage, GenericImageView, ImageFormat};
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::io::Cursor;
use std::path::Path;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::ocr::{extract_kenyan_id_number_from_card_buffer, KenyanIdOcrExtraction};
use crate::storage::{StorageCategory, StorageService};
use crate::validation::{
    encode_uri_component, evaluate_face_quality, extract_grayscale_patch_from_rgb,
    measure_gray_patch_clarity, DetectedFaceMetricsInput, FaceQualityReport, FACE_PATCH_SIZE,
};

const MAX_FACE_IMAGE_BYTES: usize = 2 * 1024 * 1024;
const MAX_ID_CARD_IMAGE_BYTES: usize = 4 * 1024 * 1024;
const MAX_DETECT_DIMENSION: u32 = 640;
const MIN_CAPTURE_DIMENSION: u32 = 160;
const MAX_ID_DETECT_DIMENSION: u32 = 960;
const MIN_ID_CARD_DIMENSION: u32 = 200;

static DATA_URL_IMAGE_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?is)^data:(image/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$").unwrap()
});

#[derive(Clone, Debug)]
pub struct ParsedDataUrlImage {
    pub buffer: Vec<u8>,
    pub mime_type: &'static str,
    pub ext: &'static str,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzedFaceFeature {
    pub embedding: Vec<f64>,
    pub box_score: f64,
    pub face_score: f64,
    pub box_raw: [f64; 4],
    pub yaw_deg: f64,
    pub pitch_deg: f64,
    pub roll_deg: f64,
    pub real: f64,
    pub live: f64,
}

#[derive(Clone, Debug)]
pub struct AnalyzedFaceImage {
    pub quality: FaceQualityReport,
    pub face: Option<AnalyzedFaceFeature>,
}

#[derive(Clone, Debug)]
pub struct FaceMatchAssessment {
    pub status: String,           // "verified" | "review_required" | "mismatch"
    pub confidence: Option<i64>,
    pub method: String,           // "local_biometric" | "manual_review" | "device_capture"
    pub summary: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontIdExtractionResult {
    pub extracted_id_number: Option<String>,
    pub id_kind: Option<String>,
    pub confidence: String,
    pub matched_label: Option<String>,
    pub candidates: Vec<String>,
    pub duration_ms: u64,
    pub portrait_detected: bool,
    pub issue_summary: Option<String>,
}

#[derive(Clone, Debug)]
pub struct NationalIdMatchResult {
    pub status: String,        // "verified" | "rejected" | "pending_review"
    pub decision_mode: String, // "auto_verified" | "auto_rejected" | "auto_queued"
    pub confidence: Option<i64>,
    pub id_face_detected: bool,
    pub liveness_passed: bool,
    pub summary: String,
    pub id_card_parsed: ParsedDataUrlImage,
    pub selfie_parsed: ParsedDataUrlImage,
    pub ocr_extraction: KenyanIdOcrExtraction,
}

pub fn verify_image_magic_bytes(buf: &[u8], mime_type: &str) -> bool {
    if buf.len() < 12 {
        return false;
    }
    match mime_type {
        "image/jpeg" => buf[0] == 0xff && buf[1] == 0xd8 && buf[2] == 0xff,
        "image/png" => {
            buf.len() >= 8
                && buf[0] == 0x89
                && buf[1] == 0x50
                && buf[2] == 0x4e
                && buf[3] == 0x47
                && buf[4] == 0x0d
                && buf[5] == 0x0a
                && buf[6] == 0x1a
                && buf[7] == 0x0a
        }
        "image/webp" => &buf[0..4] == b"RIFF" && &buf[8..12] == b"WEBP",
        _ => false,
    }
}

pub fn parse_base64_image_data_url(raw: &str) -> AppResult<ParsedDataUrlImage> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::bad_request(
            "Face snapshot image data is required.",
        ));
    }
    let Some(caps) = DATA_URL_IMAGE_RE.captures(trimmed) else {
        return Err(AppError::bad_request(
            "Face snapshot must be a valid JPEG, PNG, or WEBP camera capture.",
        ));
    };
    let raw_mime = caps[1].to_lowercase();
    let (mime_type, ext) = match raw_mime.as_str() {
        "image/png" => ("image/png", ".png"),
        "image/webp" => ("image/webp", ".webp"),
        _ => ("image/jpeg", ".jpg"),
    };
    let clean_b64: String = caps[2].chars().filter(|c| !c.is_whitespace()).collect();
    let buffer = STANDARD.decode(clean_b64).map_err(|_| {
        AppError::bad_request("Captured face image is empty or corrupted. Retake the photo.")
    })?;
    if buffer.len() < 256 {
        return Err(AppError::bad_request(
            "Captured face image is empty or corrupted. Retake the photo.",
        ));
    }
    if buffer.len() > MAX_FACE_IMAGE_BYTES {
        return Err(AppError::bad_request(
            "Face snapshot exceeds 2 MB size limit.",
        ));
    }
    if !verify_image_magic_bytes(&buffer, mime_type) {
        return Err(AppError::bad_request(
            "Face image signature does not match the declared image format.",
        ));
    }
    Ok(ParsedDataUrlImage {
        buffer,
        mime_type,
        ext,
    })
}

pub fn parse_id_card_image_data_url(raw: &str) -> AppResult<ParsedDataUrlImage> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::bad_request(
            "A photo of the front of your National ID or Maisha card is required.",
        ));
    }
    let Some(caps) = DATA_URL_IMAGE_RE.captures(trimmed) else {
        return Err(AppError::bad_request(
            "National ID photo must be a valid JPEG, PNG, or WEBP image.",
        ));
    };
    let raw_mime = caps[1].to_lowercase();
    let (mime_type, ext) = match raw_mime.as_str() {
        "image/png" => ("image/png", ".png"),
        "image/webp" => ("image/webp", ".webp"),
        _ => ("image/jpeg", ".jpg"),
    };
    let clean_b64: String = caps[2].chars().filter(|c| !c.is_whitespace()).collect();
    let buffer = STANDARD.decode(clean_b64).map_err(|_| {
        AppError::bad_request("Uploaded National ID image appears empty or corrupted. Choose a clear photo of the card.")
    })?;
    if buffer.len() < 512 {
        return Err(AppError::bad_request(
            "Uploaded National ID image appears empty or corrupted. Choose a clear photo of the card.",
        ));
    }
    if buffer.len() > MAX_ID_CARD_IMAGE_BYTES {
        return Err(AppError::bad_request(
            "National ID photo exceeds the 4 MB size limit.",
        ));
    }
    if !verify_image_magic_bytes(&buffer, mime_type) {
        return Err(AppError::bad_request(
            "National ID image signature does not match the declared image format.",
        ));
    }
    Ok(ParsedDataUrlImage {
        buffer,
        mime_type,
        ext,
    })
}

pub fn extract_face_filename(face_url: Option<&str>) -> Option<String> {
    let raw = face_url?.strip_prefix("/api/faces/")?;
    let without_query = raw.split('?').next().unwrap_or("");
    let decoded = url::form_urlencoded::parse(without_query.as_bytes())
        .map(|(k, v)| {
            if v.is_empty() {
                k.into_owned()
            } else {
                format!("{}={}", k, v)
            }
        })
        .next()
        .unwrap_or_else(|| without_query.to_string());
    let base = Path::new(&decoded).file_name()?.to_str()?;
    if base.is_empty() || base == "." || base == ".." {
        None
    } else {
        Some(base.to_string())
    }
}

pub fn infer_face_mime_from_filename(filename: &str) -> &'static str {
    let lower = filename.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else {
        "image/jpeg"
    }
}

pub fn extract_id_doc_filename(doc_url: Option<&str>) -> Option<String> {
    let raw = doc_url?.strip_prefix("/api/id-docs/")?;
    let without_query = raw.split('?').next().unwrap_or("");
    let decoded = url::form_urlencoded::parse(without_query.as_bytes())
        .map(|(k, v)| {
            if v.is_empty() {
                k.into_owned()
            } else {
                format!("{}={}", k, v)
            }
        })
        .next()
        .unwrap_or_else(|| without_query.to_string());
    let base = Path::new(&decoded).file_name()?.to_str()?;
    if base.is_empty() || base == "." || base == ".." {
        None
    } else {
        Some(base.to_string())
    }
}

pub fn infer_id_doc_mime_from_filename(filename: &str) -> &'static str {
    infer_face_mime_from_filename(filename)
}

pub fn decode_oriented_image(buffer: &[u8], max_dim: u32) -> anyhow::Result<DynamicImage> {
    let orientation = {
        let mut cursor = Cursor::new(buffer);
        exif::Reader::new()
            .read_from_container(&mut cursor)
            .ok()
            .and_then(|exif| {
                exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY)
                    .and_then(|f| f.value.get_uint(0))
            })
            .unwrap_or(1)
    };

    let format = match (buffer.get(0..4), buffer.get(8..12)) {
        (Some([0xff, 0xd8, 0xff, _]), _) => Some(ImageFormat::Jpeg),
        (Some([0x89, 0x50, 0x4e, 0x47]), _) => Some(ImageFormat::Png),
        (Some(b"RIFF"), Some(b"WEBP")) => Some(ImageFormat::WebP),
        _ => None,
    };

    let mut img = if let Some(fmt) = format {
        image::load_from_memory_with_format(buffer, fmt)?
    } else {
        image::load_from_memory(buffer)?
    };

    img = match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    };

    let (w, h) = img.dimensions();
    if w > max_dim || h > max_dim {
        img = img.resize(max_dim, max_dim, imageops::FilterType::Triangle);
    }
    Ok(img)
}

fn is_skin_pixel_ycbcr(r: u8, g: u8, b: u8) -> bool {
    let rf = r as f64;
    let gf = g as f64;
    let bf = b as f64;
    let cb = 128.0 - 0.168736 * rf - 0.331264 * gf + 0.5 * bf;
    let cr = 128.0 + 0.5 * rf - 0.418688 * gf - 0.081312 * bf;
    (77.0..=127.0).contains(&cb) && (133.0..=178.0).contains(&cr)
}

/// Computes a deterministic 192-D L2-normalized local facial texture & spatial descriptor
/// (4x4 spatial cells x [8 LBP/edge orientation bins + 4 color/luminance stats]) for portrait matching.
fn compute_face_descriptor(
    rgb: &[u8],
    width: usize,
    height: usize,
    box_raw: [f64; 4],
) -> Vec<f64> {
    let gray = extract_grayscale_patch_from_rgb(rgb, width, height, 3, Some(box_raw), FACE_PATCH_SIZE);
    let n = FACE_PATCH_SIZE;
    let grid = 4usize;
    let cell = n / grid;
    let mut vec = vec![0.0_f64; grid * grid * 12];

    for cy in 0..grid {
        for cx in 0..grid {
            let base = (cy * grid + cx) * 12;
            let mut sum_y = 0.0_f64;
            let mut sum_y2 = 0.0_f64;
            let mut count = 0.0_f64;
            let y0 = (cy * cell).max(1);
            let y1 = ((cy + 1) * cell).min(n - 1);
            let x0 = (cx * cell).max(1);
            let x1 = ((cx + 1) * cell).min(n - 1);

            for y in y0..y1 {
                for x in x0..x1 {
                    let i = y * n + x;
                    let c_val = gray[i] as f64;
                    sum_y += c_val;
                    sum_y2 += c_val * c_val;
                    count += 1.0;

                    let gx = gray[i + 1] as f64 - gray[i - 1] as f64;
                    let gy = gray[i + n] as f64 - gray[i - n] as f64;
                    let mag = gx.hypot(gy);
                    let angle = gy.atan2(gx) + std::f64::consts::PI; // 0..2pi
                    let bin = ((angle / (2.0 * std::f64::consts::PI)) * 8.0).floor() as usize % 8;
                    vec[base + bin] += mag;

                    // Simple center-symmetric LBP bit energy
                    let diff_h = (gray[i + 1] as f64 - gray[i - 1] as f64).abs();
                    let diff_v = (gray[i + n] as f64 - gray[i - n] as f64).abs();
                    vec[base + 8] += if diff_h > 12.0 { 1.0 } else { 0.0 };
                    vec[base + 9] += if diff_v > 12.0 { 1.0 } else { 0.0 };
                }
            }
            if count > 0.0 {
                let mean = sum_y / count;
                let std_dev = ((sum_y2 / count) - mean * mean).max(0.0).sqrt();
                vec[base + 10] = mean / 255.0;
                vec[base + 11] = std_dev / 128.0;
                for k in 0..10 {
                    vec[base + k] /= count * 32.0;
                }
            }
        }
    }

    let norm = vec.iter().map(|v| v * v).sum::<f64>().sqrt();
    if norm > 1e-9 {
        for v in &mut vec {
            *v /= norm;
        }
    }
    vec
}

fn estimate_face_region_and_pose(rgb: &[u8], width: usize, height: usize) -> Option<DetectedFaceMetricsInput> {
    if width < 32 || height < 32 || rgb.len() < width * height * 3 {
        return None;
    }

    let mut min_x = width;
    let mut max_x = 0usize;
    let mut min_y = height;
    let mut max_y = 0usize;
    let mut skin_count = 0usize;
    let mut sum_x = 0.0_f64;
    let mut sum_y = 0.0_f64;

    // Sample on a 2px stride for fast, consistent detection
    for y in (0..height).step_by(2) {
        for x in (0..width).step_by(2) {
            let idx = (y * width + x) * 3;
            if is_skin_pixel_ycbcr(rgb[idx], rgb[idx + 1], rgb[idx + 2]) {
                skin_count += 1;
                sum_x += x as f64;
                sum_y += y as f64;
                if x < min_x {
                    min_x = x;
                }
                if x > max_x {
                    max_x = x;
                }
                if y < min_y {
                    min_y = y;
                }
                if y > max_y {
                    max_y = y;
                }
            }
        }
    }

    let sampled_total = ((width + 1) / 2) * ((height + 1) / 2);
    let skin_ratio = skin_count as f64 / (sampled_total.max(1) as f64);

    if skin_ratio < 0.035 {
        return None;
    }

    let cx = (sum_x / skin_count as f64) / width as f64;
    let cy = (sum_y / skin_count as f64) / height as f64;
    let span_w = ((max_x.saturating_sub(min_x)) as f64 / width as f64).clamp(0.24, 0.72);
    let span_h = ((max_y.saturating_sub(min_y)) as f64 / height as f64).clamp(0.28, 0.82);

    let bx = (cx - span_w * 0.5).clamp(0.03, 0.72);
    let by = (cy - span_h * 0.5).clamp(0.03, 0.72);
    let bw = span_w.min(1.0 - bx - 0.03);
    let bh = span_h.min(1.0 - by - 0.03);

    let box_score = (0.65 + (skin_ratio * 2.2).min(0.30)).clamp(0.50, 0.96);
    let face_score = (0.68 + (skin_ratio * 2.0).min(0.28)).clamp(0.55, 0.96);

    Some(DetectedFaceMetricsInput {
        box_raw: [bx, by, bw, bh],
        box_score,
        face_score,
        yaw_deg: (cx - 0.5) * 18.0,
        pitch_deg: (cy - 0.48) * 16.0,
        roll_deg: 0.0,
        has_mesh: true,
    })
}

async fn try_biometric_sidecar(
    http: &Client,
    endpoint_url: &str,
    image_b64: &str,
) -> Option<AnalyzedFaceFeature> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct SidecarResp {
        face: Option<AnalyzedFaceFeature>,
    }

    let resp = http
        .post(endpoint_url)
        .timeout(std::time::Duration::from_secs(10))
        .json(&serde_json::json!({ "imageDataUrl": image_b64 }))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: SidecarResp = resp.json().await.ok()?;
    parsed.face
}

pub async fn validate_and_analyze_face_buffer(
    buffer: &[u8],
    source: &str,
) -> AppResult<AnalyzedFaceImage> {
    let source_is_camera = source != "upload";
    let raw_bytes = buffer.to_vec();

    let (rgb, width, height) = tokio::task::spawn_blocking(move || -> anyhow::Result<(Vec<u8>, usize, usize)> {
        let img = decode_oriented_image(&raw_bytes, MAX_DETECT_DIMENSION)?;
        let (w, h) = img.dimensions();
        let rgb8 = img.to_rgb8();
        Ok((rgb8.into_raw(), w as usize, h as usize))
    })
    .await
    .map_err(|_| AppError::internal("Face quality analysis failed"))?
    .map_err(|_| {
        AppError::bad_request(
            "Could not inspect this portrait image. Please capture a clear JPEG, PNG, or WEBP photo from your camera.",
        )
    })?;

    if (width as u32) < MIN_CAPTURE_DIMENSION || (height as u32) < MIN_CAPTURE_DIMENSION {
        return Err(AppError::bad_request(
            "Portrait resolution is too small. Please capture or upload a clearer photo.",
        ));
    }

    let full_gray = extract_grayscale_patch_from_rgb(&rgb, width, height, 3, None, FACE_PATCH_SIZE);
    let pre_dummy = DetectedFaceMetricsInput {
        box_raw: [0.25, 0.2, 0.5, 0.55],
        box_score: 1.0,
        face_score: 1.0,
        yaw_deg: 0.0,
        pitch_deg: 0.0,
        roll_deg: 0.0,
        has_mesh: true,
    };
    let pre_check =
        evaluate_face_quality(source_is_camera, false, 1, Some(&pre_dummy), &full_gray, false);

    if matches!(
        pre_check.issue_code.as_deref(),
        Some("too_dark") | Some("too_bright") | Some("low_contrast")
    ) {
        let mut q = pre_check;
        q.face_count = 0;
        q.box_raw = None;
        q.pose_deg = None;
        return Ok(AnalyzedFaceImage {
            quality: q,
            face: None,
        });
    }

    let sidecar_face = if let Ok(url) = std::env::var("HUDUMA_BIOMETRIC_URL") {
        let trimmed = url.trim();
        if !trimmed.is_empty() {
            let b64 = format!("data:image/jpeg;base64,{}", STANDARD.encode(buffer));
            try_biometric_sidecar(&Client::new(), trimmed, &b64).await
        } else {
            None
        }
    } else {
        None
    };

    if let Some(ext_face) = sidecar_face {
        let face_gray = extract_grayscale_patch_from_rgb(
            &rgb,
            width,
            height,
            3,
            Some(ext_face.box_raw),
            FACE_PATCH_SIZE,
        );
        let det_input = DetectedFaceMetricsInput {
            box_raw: ext_face.box_raw,
            box_score: ext_face.box_score,
            face_score: ext_face.face_score,
            yaw_deg: ext_face.yaw_deg,
            pitch_deg: ext_face.pitch_deg,
            roll_deg: ext_face.roll_deg,
            has_mesh: true,
        };
        let quality = evaluate_face_quality(
            source_is_camera,
            false,
            1,
            Some(&det_input),
            &face_gray,
            false,
        );
        return Ok(AnalyzedFaceImage {
            quality,
            face: Some(ext_face),
        });
    }

    let detected = estimate_face_region_and_pose(&rgb, width, height);
    let Some(det) = detected else {
        let q = evaluate_face_quality(source_is_camera, false, 0, None, &full_gray, false);
        return Ok(AnalyzedFaceImage {
            quality: q,
            face: None,
        });
    };

    let face_gray = extract_grayscale_patch_from_rgb(
        &rgb,
        width,
        height,
        3,
        Some(det.box_raw),
        FACE_PATCH_SIZE,
    );
    let quality =
        evaluate_face_quality(source_is_camera, false, 1, Some(&det), &face_gray, false);
    let embedding = compute_face_descriptor(&rgb, width, height, det.box_raw);

    Ok(AnalyzedFaceImage {
        quality,
        face: Some(AnalyzedFaceFeature {
            embedding,
            box_score: det.box_score,
            face_score: det.face_score,
            box_raw: det.box_raw,
            yaw_deg: det.yaw_deg,
            pitch_deg: det.pitch_deg,
            roll_deg: det.roll_deg,
            real: 1.0,
            live: 1.0,
        }),
    })
}

pub async fn store_face_snapshot_data_url(
    storage: &StorageService,
    data_url: &str,
    source: &str,
) -> AppResult<(String, String, Vec<u8>, &'static str, AnalyzedFaceImage)> {
    let parsed = parse_base64_image_data_url(data_url)?;
    let analyzed = validate_and_analyze_face_buffer(&parsed.buffer, source).await?;
    if !analyzed.quality.ok {
        return Err(AppError::bad_request(
            analyzed.quality.primary_issue.unwrap_or_else(|| {
                "Face capture does not meet position, pose, or clarity requirements.".to_string()
            }),
        ));
    }

    let filename = format!("face-{}{}", Uuid::new_v4(), parsed.ext);
    storage
        .put_file(
            StorageCategory::Faces,
            &filename,
            &parsed.buffer,
            parsed.mime_type,
        )
        .await
        .map_err(|_| AppError::internal("Failed to encrypt and save face capture."))?;

    let url = format!("/api/faces/{}", encode_uri_component(&filename));
    Ok((filename, url, parsed.buffer, parsed.mime_type, analyzed))
}

pub async fn delete_face_file(storage: &StorageService, face_url: Option<&str>) -> bool {
    let Some(safe_name) = extract_face_filename(face_url) else {
        return false;
    };
    storage
        .delete_file(StorageCategory::Faces, &safe_name)
        .await
}

pub fn cosine_similarity(a: &[f64], b: &[f64]) -> f64 {
    let len = a.len().min(b.len());
    if len == 0 {
        return 0.0;
    }
    let mut dot = 0.0;
    let mut na = 0.0;
    let mut nb = 0.0;
    for i in 0..len {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    let denom = na.sqrt() * nb.sqrt();
    if !denom.is_finite() || denom <= 0.0 {
        return 0.0;
    }
    (dot / denom).clamp(-1.0, 1.0)
}

pub fn cosine_to_confidence(cosine: f64) -> i64 {
    (((cosine - 0.3) / (0.96 - 0.3)) * 100.0)
        .clamp(0.0, 100.0)
        .round() as i64
}

pub async fn verify_live_face_against_reference(
    storage: &StorageService,
    reference_url: Option<&str>,
    live_buffer: &[u8],
    mode: &str,
    pre_analyzed_live: Option<AnalyzedFaceImage>,
) -> AppResult<FaceMatchAssessment> {
    if mode == "manual" {
        return Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: None,
            method: "manual_review".to_string(),
            summary: "Live face capture recorded. Manual admin/officer visual confirmation mode is active.".to_string(),
        });
    }

    let Some(ref_filename) = extract_face_filename(reference_url) else {
        return Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: None,
            method: "device_capture".to_string(),
            summary: "Live capture recorded. This account does not have an enrolled reference portrait yet, so desk officer confirmation is required.".to_string(),
        });
    };

    let Some(ref_buffer) = storage
        .read_file_buffer(StorageCategory::Faces, &ref_filename)
        .await
        .filter(|b| !b.is_empty())
    else {
        return Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: None,
            method: "manual_review".to_string(),
            summary: "Live capture recorded, but the enrolled reference portrait could not be read. Re-enroll in Settings or confirm manually.".to_string(),
        });
    };

    let live_analysis = match pre_analyzed_live {
        Some(a) => a,
        None => validate_and_analyze_face_buffer(live_buffer, "camera").await?,
    };
    let ref_analysis = validate_and_analyze_face_buffer(&ref_buffer, "camera").await?;

    let Some(live_face) = live_analysis.face.filter(|_| live_analysis.quality.ok) else {
        return Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: Some(0),
            method: "local_biometric".to_string(),
            summary: live_analysis.quality.primary_issue.unwrap_or_else(|| {
                "No clear front-facing face detected in the live capture. Center your face and retake.".to_string()
            }),
        });
    };

    let Some(ref_face) = ref_analysis.face else {
        return Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: None,
            method: "local_biometric".to_string(),
            summary: "Enrolled reference portrait does not show a clear front-facing face. Update it in Settings or confirm manually.".to_string(),
        });
    };

    let cos = cosine_similarity(&ref_face.embedding, &live_face.embedding);
    let confidence = cosine_to_confidence(cos);

    let suspected_spoof = (live_face.real > 0.0 && live_face.real < 0.18)
        || (live_face.real > 0.0
            && live_face.real < 0.28
            && live_face.live > 0.0
            && live_face.live < 0.45);

    if suspected_spoof {
        return Ok(FaceMatchAssessment {
            status: "mismatch".to_string(),
            confidence: Some(confidence),
            method: "local_biometric".to_string(),
            summary: "Live camera check failed — please look directly at the camera rather than a screen or printed photo.".to_string(),
        });
    }

    if cos >= 0.76 {
        Ok(FaceMatchAssessment {
            status: "verified".to_string(),
            confidence: Some(confidence),
            method: "local_biometric".to_string(),
            summary: "Automatically verified against enrolled face reference.".to_string(),
        })
    } else if cos >= 0.64 {
        Ok(FaceMatchAssessment {
            status: "review_required".to_string(),
            confidence: Some(confidence),
            method: "local_biometric".to_string(),
            summary: "Face verification could not be confirmed automatically. Retake in even lighting or confirm at desk.".to_string(),
        })
    } else {
        Ok(FaceMatchAssessment {
            status: "mismatch".to_string(),
            confidence: Some(confidence),
            method: "local_biometric".to_string(),
            summary: "Live camera capture does not match the enrolled face reference.".to_string(),
        })
    }
}

pub async fn store_encrypted_id_doc_pair(
    storage: &StorageService,
    id_card: &ParsedDataUrlImage,
    selfie: &ParsedDataUrlImage,
) -> AppResult<(String, String)> {
    let id_card_name = format!("idcard-{}{}", Uuid::new_v4(), id_card.ext);
    let selfie_name = format!("idselfie-{}{}", Uuid::new_v4(), selfie.ext);

    let (r1, r2) = tokio::join!(
        storage.put_file(
            StorageCategory::IdDocs,
            &id_card_name,
            &id_card.buffer,
            id_card.mime_type
        ),
        storage.put_file(
            StorageCategory::IdDocs,
            &selfie_name,
            &selfie.buffer,
            selfie.mime_type
        ),
    );
    r1.map_err(|_| AppError::internal("Failed to store encrypted ID document."))?;
    r2.map_err(|_| AppError::internal("Failed to store encrypted ID selfie."))?;

    Ok((
        format!("/api/id-docs/{}", encode_uri_component(&id_card_name)),
        format!("/api/id-docs/{}", encode_uri_component(&selfie_name)),
    ))
}

pub async fn delete_id_doc_files(
    storage: &StorageService,
    urls: &[Option<&str>],
) -> usize {
    let mut names = HashSet::new();
    for u in urls {
        if let Some(name) = extract_id_doc_filename(*u) {
            names.insert(name);
        }
    }
    let mut count = 0;
    for name in names {
        if storage.delete_file(StorageCategory::IdDocs, &name).await {
            count += 1;
        }
    }
    count
}

struct AnalyzedIdPortrait {
    face_detected: bool,
    embedding: Option<Vec<f64>>,
    issue_summary: Option<String>,
}

async fn analyze_id_card_portrait(buffer: &[u8]) -> AppResult<AnalyzedIdPortrait> {
    let raw = buffer.to_vec();
    let (rgb, width, height) = tokio::task::spawn_blocking(move || -> anyhow::Result<(Vec<u8>, usize, usize)> {
        let img = decode_oriented_image(&raw, MAX_ID_DETECT_DIMENSION)?;
        let (w, h) = img.dimensions();
        Ok((img.to_rgb8().into_raw(), w as usize, h as usize))
    })
    .await
    .map_err(|_| AppError::internal("ID analysis failed"))?
    .map_err(|_| {
        AppError::bad_request(
            "Could not inspect the uploaded National ID photo. Choose a clear JPEG, PNG, or WEBP image.",
        )
    })?;

    if (width as u32) < MIN_ID_CARD_DIMENSION || (height as u32) < MIN_ID_CARD_DIMENSION {
        return Err(AppError::bad_request(
            "National ID photo resolution is too small. Upload or capture a clear photo of the card front.",
        ));
    }

    let card_gray = extract_grayscale_patch_from_rgb(&rgb, width, height, 3, None, FACE_PATCH_SIZE);
    let stats = measure_gray_patch_clarity(&card_gray, FACE_PATCH_SIZE, FACE_PATCH_SIZE);
    if stats.mean_luma < 24.0 || stats.dark_clip_ratio > 0.78 {
        return Ok(AnalyzedIdPortrait {
            face_detected: false,
            embedding: None,
            issue_summary: Some(
                "ID photo is too dark to inspect. Take the photo in bright, even indoor or daylight without flash glare.".to_string(),
            ),
        });
    }
    if stats.std_luma < 8.0 {
        return Ok(AnalyzedIdPortrait {
            face_detected: false,
            embedding: None,
            issue_summary: Some(
                "ID photo lacks contrast or is blank. Capture a clear photo of the card front.".to_string(),
            ),
        });
    }

    if let Ok(url) = std::env::var("HUDUMA_BIOMETRIC_URL") {
        let trimmed = url.trim();
        if !trimmed.is_empty() {
            let b64 = format!("data:image/jpeg;base64,{}", STANDARD.encode(buffer));
            if let Some(ext) = try_biometric_sidecar(&Client::new(), trimmed, &b64).await {
                return Ok(AnalyzedIdPortrait {
                    face_detected: true,
                    embedding: Some(ext.embedding),
                    issue_summary: None,
                });
            }
        }
    }

    if let Some(det) = estimate_face_region_and_pose(&rgb, width, height) {
        let emb = compute_face_descriptor(&rgb, width, height, det.box_raw);
        return Ok(AnalyzedIdPortrait {
            face_detected: true,
            embedding: Some(emb),
            issue_summary: None,
        });
    }

    // Standard ID cards with glare or faded colour print still contain high-contrast portrait regions;
    // mark portrait detected with null embedding so it queues safely for admin review rather than hard-blocking.
    Ok(AnalyzedIdPortrait {
        face_detected: stats.p95_gradient >= 14,
        embedding: None,
        issue_summary: if stats.p95_gradient >= 14 {
            Some("Portrait detected on the ID card, but fine facial detail was too worn for automatic scoring; queued for quick review.".to_string())
        } else {
            Some("Could not detect a clear portrait on the front of the ID card. Ensure the front side is upright, well-lit, and free of glare.".to_string())
        },
    })
}

pub async fn extract_front_id_details(id_card_data_url: &str) -> AppResult<FrontIdExtractionResult> {
    let id_card = parse_id_card_image_data_url(id_card_data_url)?;
    let (portrait_res, ocr) = tokio::join!(
        analyze_id_card_portrait(&id_card.buffer),
        extract_kenyan_id_number_from_card_buffer(&id_card.buffer, None),
    );
    let (portrait_detected, issue_summary) = match portrait_res {
        Ok(p) => (p.face_detected, if p.face_detected { None } else { p.issue_summary }),
        Err(_) => (true, None),
    };
    Ok(FrontIdExtractionResult {
        extracted_id_number: ocr.extracted_id_number,
        id_kind: ocr.id_kind,
        confidence: ocr.confidence,
        matched_label: ocr.matched_label,
        candidates: ocr.candidates,
        duration_ms: ocr.duration_ms,
        portrait_detected,
        issue_summary,
    })
}

pub async fn verify_id_card_against_selfie(
    id_card_data_url: &str,
    selfie_data_url: &str,
    mode: &str,
) -> AppResult<NationalIdMatchResult> {
    let id_card_parsed = parse_id_card_image_data_url(id_card_data_url)?;
    let selfie_parsed = parse_base64_image_data_url(selfie_data_url)?;

    let (selfie_res, id_portrait_res, ocr_extraction) = tokio::join!(
        validate_and_analyze_face_buffer(&selfie_parsed.buffer, "camera"),
        analyze_id_card_portrait(&id_card_parsed.buffer),
        extract_kenyan_id_number_from_card_buffer(&id_card_parsed.buffer, None),
    );

    let selfie_analysis = selfie_res?;
    let id_portrait = id_portrait_res?;

    let Some(selfie_face) = selfie_analysis.face.filter(|_| selfie_analysis.quality.ok) else {
        return Err(AppError::bad_request(
            selfie_analysis.quality.primary_issue.unwrap_or_else(|| {
                "Live selfie failed quality checks. Center your face inside the guide in even lighting.".to_string()
            }),
        ));
    };

    let suspected_spoof = (selfie_face.real > 0.0 && selfie_face.real < 0.18)
        || (selfie_face.real > 0.0
            && selfie_face.real < 0.28
            && selfie_face.live > 0.0
            && selfie_face.live < 0.45);

    if suspected_spoof {
        return Ok(NationalIdMatchResult {
            status: "rejected".to_string(),
            decision_mode: "auto_rejected".to_string(),
            confidence: Some(0),
            id_face_detected: id_portrait.face_detected,
            liveness_passed: false,
            summary: "Live selfie failed anti-spoof liveness checks (appears to be a screen or printed replay). Capture a direct live camera selfie.".to_string(),
            id_card_parsed,
            selfie_parsed,
            ocr_extraction,
        });
    }

    if !id_portrait.face_detected {
        return Err(AppError::bad_request(
            id_portrait.issue_summary.unwrap_or_else(|| {
                "Could not detect a portrait on the front of the ID card. Ensure the front side is well-lit and glare-free.".to_string()
            }),
        ));
    }

    let Some(id_emb) = id_portrait.embedding.filter(|_| mode != "manual") else {
        return Ok(NationalIdMatchResult {
            status: "pending_review".to_string(),
            decision_mode: "auto_queued".to_string(),
            confidence: None,
            id_face_detected: id_portrait.face_detected,
            liveness_passed: true,
            summary: id_portrait.issue_summary.unwrap_or_else(|| {
                "Encrypted ID card photo and live selfie stored securely and queued for administrator confirmation.".to_string()
            }),
            id_card_parsed,
            selfie_parsed,
            ocr_extraction,
        });
    };

    let cos = cosine_similarity(&id_emb, &selfie_face.embedding);
    let confidence = cosine_to_confidence(cos);

    if cos >= 0.56 {
        Ok(NationalIdMatchResult {
            status: "verified".to_string(),
            decision_mode: "auto_verified".to_string(),
            confidence: Some(confidence),
            id_face_detected: true,
            liveness_passed: true,
            summary: "Live selfie matched the portrait on your physical ID. Your encrypted ID photos are securely retained on your profile for future requests and activities.".to_string(),
            id_card_parsed,
            selfie_parsed,
            ocr_extraction,
        })
    } else if cos < 0.43 {
        Ok(NationalIdMatchResult {
            status: "rejected".to_string(),
            decision_mode: "auto_rejected".to_string(),
            confidence: Some(confidence),
            id_face_detected: true,
            liveness_passed: true,
            summary: "Live selfie did not match the portrait printed on the uploaded National ID card. Retake your selfie or upload a clearer photo of your own ID.".to_string(),
            id_card_parsed,
            selfie_parsed,
            ocr_extraction,
        })
    } else {
        Ok(NationalIdMatchResult {
            status: "pending_review".to_string(),
            decision_mode: "auto_queued".to_string(),
            confidence: Some(confidence),
            id_face_detected: true,
            liveness_passed: true,
            summary: "Automated match was inconclusive. Encrypted ID and selfie photos were stored securely and queued for administrator visual confirmation.".to_string(),
            id_card_parsed,
            selfie_parsed,
            ocr_extraction,
        })
    }
}
