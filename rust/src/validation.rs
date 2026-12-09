use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const FACE_PATCH_SIZE: usize = 128;

pub const KENYAN_PHONE_ERROR: &str =
    "Enter a valid Kenyan phone number (e.g. +254712345678, 0712345678, 0112345678, or +254206900020).";
pub const KENYAN_SUPPORT_PHONE_ERROR: &str =
    "Enter a valid Kenyan phone number (e.g. +254712345678, 0712345678, +254206900020) or a 4-digit support number (e.g. 1919).";
pub const KENYAN_NATIONAL_ID_ERROR: &str =
    "Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits), without letters or placeholder sequences.";

static EMAIL_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^[^\s@]+@[^\s@]+\.[^\s@]+$").unwrap());
static PHONE_MOBILE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^(?:\+?254|0)(7\d{8}|1\d{8})$").unwrap());
static PHONE_LANDLINE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^(?:\+?254|0)(20\d{7}|[456]\d{7,8})$").unwrap());
static NATIONAL_ID_DIGITS_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\d{7,9}$").unwrap());
static SAFE_HEX_COLOR_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$").unwrap());
static SAFE_SLUG_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^[a-z0-9]+(?:-[a-z0-9]+)*$").unwrap());
static BIOMETRIC_PCT_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\s*\([^)]*%[^)]*\)").unwrap());

static TRIVIAL_NATIONAL_ID_SEQUENCES: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "0123456",
        "01234567",
        "012345678",
        "1234567",
        "12345678",
        "123456789",
        "987654321",
        "98765432",
        "9876543",
        "87654321",
        "8765432",
        "7654321",
    ]
    .into_iter()
    .collect()
});

#[derive(Clone, Debug, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ManagerPermissions {
    #[serde(default)]
    pub can_participate_in_chat: bool,
    #[serde(default)]
    pub can_moderate_messages: bool,
    #[serde(default)]
    pub can_manage_departments: bool,
    #[serde(default)]
    pub can_manage_chatrooms: bool,
    #[serde(default)]
    pub can_manage_events: bool,
    #[serde(default)]
    pub can_send_broadcasts: bool,
    #[serde(default)]
    pub can_manage_users: bool,
    #[serde(default)]
    pub can_manage_settings: bool,
}

impl ManagerPermissions {
    pub fn all() -> Self {
        Self {
            can_participate_in_chat: true,
            can_moderate_messages: true,
            can_manage_departments: true,
            can_manage_chatrooms: true,
            can_manage_events: true,
            can_send_broadcasts: true,
            can_manage_users: true,
            can_manage_settings: true,
        }
    }

    pub fn parse_json(raw: &str) -> Self {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Self::default();
        }
        serde_json::from_str::<Self>(trimmed).unwrap_or_default()
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| "{}".to_string())
    }

    pub fn has_key(&self, key: &str) -> bool {
        match key {
            "canParticipateInChat" => self.can_participate_in_chat,
            "canModerateMessages" => self.can_moderate_messages,
            "canManageDepartments" => self.can_manage_departments,
            "canManageChatrooms" => self.can_manage_chatrooms,
            "canManageEvents" => self.can_manage_events,
            "canSendBroadcasts" => self.can_send_broadcasts,
            "canManageUsers" => self.can_manage_users,
            "canManageSettings" => self.can_manage_settings,
            _ => false,
        }
    }
}

pub fn permission_label(key: &str) -> &'static str {
    match key {
        "canParticipateInChat" => "Chat & inquiry replies",
        "canModerateMessages" => "Message moderation",
        "canManageDepartments" => "Departments & desks",
        "canManageChatrooms" => "Centre chatrooms",
        "canManageEvents" => "Centre events",
        "canSendBroadcasts" => "Centre broadcasts",
        "canManageUsers" => "User accounts & requests",
        "canManageSettings" => "Centre profile & settings",
        _ => "Administrator right",
    }
}

pub fn has_admin_right(role: &str, perms: &ManagerPermissions, key: &str) -> bool {
    if role == "admin" {
        return true;
    }
    if role != "manager" {
        return false;
    }
    perms.has_key(key)
}

pub fn parse_permissions(raw: &str) -> ManagerPermissions {
    ManagerPermissions::parse_json(raw)
}

pub fn serialize_permissions(perms: &ManagerPermissions) -> String {
    perms.to_json()
}

pub fn is_valid_email(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.len() <= 254 && EMAIL_RE.is_match(trimmed)
}

pub fn normalize_email(raw: &str) -> String {
    raw.trim().to_lowercase()
}

pub fn validate_kenyan_phone(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(KENYAN_PHONE_ERROR);
    }
    let compact: String = trimmed
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '(' | ')' | '.' | '\t' | '\n' | '\r'))
        .collect();
    if let Some(caps) = PHONE_MOBILE_RE.captures(&compact) {
        if let Some(m) = caps.get(1) {
            return Ok(format!("+254{}", m.as_str()));
        }
    }
    if let Some(caps) = PHONE_LANDLINE_RE.captures(&compact) {
        if let Some(m) = caps.get(1) {
            return Ok(format!("+254{}", m.as_str()));
        }
    }
    Err(KENYAN_PHONE_ERROR)
}

pub fn validate_kenyan_support_phone(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(KENYAN_SUPPORT_PHONE_ERROR);
    }
    let compact: String = trimmed
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '(' | ')' | '.' | '\t' | '\n' | '\r'))
        .collect();
    if compact.len() == 4 && compact.chars().all(|c| c.is_ascii_digit()) {
        return Ok(compact);
    }
    validate_kenyan_phone(raw).map_err(|_| KENYAN_SUPPORT_PHONE_ERROR)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct KenyanIdCheck {
    pub normalized: String,
    pub kind: &'static str, // "national_id" | "maisha_namba"
}

pub fn validate_kenyan_national_id(raw: &str) -> Result<KenyanIdCheck, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(KENYAN_NATIONAL_ID_ERROR);
    }
    let compact: String = trimmed
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | ',' | '\t' | '\n' | '\r'))
        .collect();
    if !NATIONAL_ID_DIGITS_RE.is_match(&compact) {
        return Err(KENYAN_NATIONAL_ID_ERROR);
    }
    let first = compact.chars().next().unwrap_or('0');
    if compact.chars().all(|c| c == first) {
        return Err("Please enter your genuine Kenyan National ID or Maisha Namba (repeated digits are not accepted).");
    }
    if TRIVIAL_NATIONAL_ID_SEQUENCES.contains(compact.as_str()) {
        return Err("Please enter your genuine Kenyan National ID or Maisha Namba (sequential placeholder digits are not accepted).");
    }
    let kind = if compact.len() == 9 {
        "maisha_namba"
    } else {
        "national_id"
    };
    Ok(KenyanIdCheck {
        normalized: compact,
        kind,
    })
}

pub fn format_kenyan_id_kind(kind: &str) -> &'static str {
    if kind == "maisha_namba" {
        "Maisha Namba"
    } else if kind == "national_id" {
        "National ID"
    } else {
        "National ID / Maisha Namba"
    }
}

pub fn evaluate_password_strength(password: &str) -> Result<(), &'static str> {
    if password.len() < 8 {
        return Err("Password must be at least 8 characters long.");
    }
    if !password.chars().any(|c| c.is_ascii_uppercase()) {
        return Err("Password must include at least one uppercase letter (A-Z).");
    }
    if !password.chars().any(|c| c.is_ascii_lowercase()) {
        return Err("Password must include at least one lowercase letter (a-z).");
    }
    if !password.chars().any(|c| c.is_ascii_digit()) {
        return Err("Password must include at least one number (0-9).");
    }
    if !password.chars().any(|c| !c.is_ascii_alphanumeric()) {
        return Err("Password must include at least one special character (e.g. !@#$%).");
    }
    Ok(())
}

pub fn derive_department_short_code(raw_name: &str) -> String {
    let stop_words: HashSet<&str> = ["and", "of", "for", "the", "in", "on", "at", "by", "to", "with"]
        .into_iter()
        .collect();
    let generic_second: HashSet<&str> = [
        "department",
        "dept",
        "desk",
        "office",
        "services",
        "service",
        "centre",
        "center",
        "unit",
        "division",
        "section",
        "counter",
    ]
    .into_iter()
    .collect();

    let replaced = raw_name.trim().replace('&', " and ");
    let words: Vec<String> = replaced
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| w.to_uppercase())
        .collect();

    if words.is_empty() {
        return String::new();
    }

    let significant: Vec<&String> = words
        .iter()
        .filter(|w| !stop_words.contains(w.to_lowercase().as_str()))
        .collect();
    let pool: Vec<&str> = if significant.is_empty() {
        words.iter().map(|s| s.as_str()).collect()
    } else {
        significant.into_iter().map(|s| s.as_str()).collect()
    };

    let mut code = if pool.len() >= 3 {
        pool.iter()
            .filter_map(|w| w.chars().next())
            .take(6)
            .collect::<String>()
    } else if pool.len() == 2 {
        let first = pool[0];
        let second = pool[1];
        if generic_second.contains(second.to_lowercase().as_str()) {
            first.chars().take(5).collect()
        } else {
            let mut s: String = first.chars().take(3).collect();
            s.extend(second.chars().take(3));
            s.chars().take(6).collect()
        }
    } else {
        let limit = if pool[0].len() <= 6 { 6 } else { 5 };
        pool[0].chars().take(limit).collect()
    };

    code = code
        .chars()
        .filter(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || *c == '-')
        .take(6)
        .collect();
    if code == "GEN" {
        code = "GEN1".to_string();
    }
    code
}

pub fn slugify(raw: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = true;
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash && out.len() < 48 {
            out.push('-');
            prev_dash = true;
        }
        if out.len() >= 48 {
            break;
        }
    }
    out.trim_matches('-').to_string()
}

pub fn is_valid_slug(slug: &str) -> bool {
    !slug.is_empty() && slug.len() <= 64 && SAFE_SLUG_RE.is_match(slug)
}

pub fn is_valid_hex_color(raw: &str) -> bool {
    let s = raw.trim();
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

pub fn sanitize_accent_color(raw: Option<&str>, fallback: &str) -> String {
    match raw.map(str::trim) {
        Some(v) if SAFE_HEX_COLOR_RE.is_match(v) => v.to_string(),
        _ => fallback.to_string(),
    }
}

pub fn mask_pii_value(value: &str, keep_end: usize) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= keep_end + 1 {
        return format!("{}*", &chars[0]);
    }
    let visible: String = chars[chars.len() - keep_end..].iter().collect();
    format!("{}{}", "*".repeat((chars.len() - keep_end).min(6)), visible)
}

pub fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn strip_biometric_percentage_text(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let replaced = BIOMETRIC_PCT_RE.replace_all(text, "");
    replaced
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn is_safe_storage_filename(name: &str) -> bool {
    if name.is_empty() || name == "." || name == ".." {
        return false;
    }
    !name.contains('/') && !name.contains('\\') && !name.contains('\0')
}

pub fn classify_attachment_kind(mime: &str, filename: &str) -> Option<&'static str> {
    let m = mime.to_lowercase();
    let lower = filename.to_lowercase();
    if m.starts_with("image/") {
        if m == "image/svg+xml" || lower.ends_with(".svg") || lower.ends_with(".svgz") {
            return None; // block active SVG in user uploads
        }
        return Some("image");
    }
    if m.starts_with("video/") {
        return Some("video");
    }
    if m.starts_with("audio/") {
        return Some("audio");
    }
    if matches!(
        m.as_str(),
        "application/pdf"
            | "text/plain"
            | "text/csv"
            | "application/msword"
            | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            | "application/vnd.ms-excel"
            | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            | "application/vnd.ms-powerpoint"
            | "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            | "application/zip"
    ) || lower.ends_with(".pdf")
        || lower.ends_with(".doc")
        || lower.ends_with(".docx")
        || lower.ends_with(".xls")
        || lower.ends_with(".xlsx")
        || lower.ends_with(".csv")
        || lower.ends_with(".txt")
    {
        return Some("document");
    }
    None
}

// =========================================================================
// Face Quality Engine (exact port of src/lib/faceQuality.ts)
// =========================================================================

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FacePatchClarityMetrics {
    pub mean_luma: f64,
    pub std_luma: f64,
    pub dark_clip_ratio: f64,
    pub bright_clip_ratio: f64,
    pub lap_variance: f64,
    pub p95_gradient: u32,
}

#[derive(Clone, Debug)]
pub struct DetectedFaceMetricsInput {
    pub box_raw: [f64; 4],
    pub box_score: f64,
    pub face_score: f64,
    pub yaw_deg: f64,
    pub pitch_deg: f64,
    pub roll_deg: f64,
    pub has_mesh: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PoseDeg {
    pub yaw: f64,
    pub pitch: f64,
    pub roll: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FaceQualityReport {
    pub ok: bool,
    pub position_ok: bool,
    pub pose_ok: bool,
    pub clarity_ok: bool,
    pub lighting_ok: bool,
    pub primary_issue: Option<String>,
    pub issue_code: Option<String>,
    pub face_count: usize,
    pub box_raw: Option<[f64; 4]>,
    pub pose_deg: Option<PoseDeg>,
    pub metrics: FacePatchClarityMetrics,
}

pub fn measure_gray_patch_clarity(
    gray: &[u8],
    width: usize,
    height: usize,
) -> FacePatchClarityMetrics {
    let total_pixels = width * height;
    if width < 24 || height < 24 || gray.len() < total_pixels {
        return FacePatchClarityMetrics {
            dark_clip_ratio: 1.0,
            ..Default::default()
        };
    }

    let mut smooth = vec![0.0_f32; total_pixels];
    for y in 0..height {
        let row_off = y * width;
        if y == 0 || y == height - 1 {
            for x in 0..width {
                smooth[row_off + x] = gray[row_off + x] as f32;
            }
            continue;
        }
        smooth[row_off] = gray[row_off] as f32;
        smooth[row_off + width - 1] = gray[row_off + width - 1] as f32;
        for x in 1..(width - 1) {
            let i = row_off + x;
            let val = (gray[i - width - 1] as f32)
                + 2.0 * (gray[i - width] as f32)
                + (gray[i - width + 1] as f32)
                + 2.0 * (gray[i - 1] as f32)
                + 4.0 * (gray[i] as f32)
                + 2.0 * (gray[i + 1] as f32)
                + (gray[i + width - 1] as f32)
                + 2.0 * (gray[i + width] as f32)
                + (gray[i + width + 1] as f32);
            smooth[i] = val * 0.0625;
        }
    }

    let x0 = ((width as f64) * 0.12).floor().max(2.0) as usize;
    let x1 = ((width as f64) * 0.88).ceil().min((width - 2) as f64) as usize;
    let y0 = ((height as f64) * 0.12).floor().max(2.0) as usize;
    let y1 = ((height as f64) * 0.88).ceil().min((height - 2) as f64) as usize;

    let mut grad_hist = [0_usize; 256];
    let mut n = 0_usize;
    let mut sum_y = 0.0_f64;
    let mut sum_y_sq = 0.0_f64;
    let mut dark_clip = 0_usize;
    let mut bright_clip = 0_usize;
    let mut sum_lap = 0.0_f64;
    let mut sum_lap_sq = 0.0_f64;

    for y in y0..y1 {
        let row_off = y * width;
        for x in x0..x1 {
            let i = row_off + x;
            let raw_val = gray[i] as f64;
            sum_y += raw_val;
            sum_y_sq += raw_val * raw_val;
            if gray[i] < 14 {
                dark_clip += 1;
            } else if gray[i] > 246 {
                bright_clip += 1;
            }

            let gx = (smooth[i + 1] - smooth[i - 1]) as f64 * 0.5;
            let gy = (smooth[i + width] - smooth[i - width]) as f64 * 0.5;
            let grad_mag = (gx.hypot(gy).round() as usize).min(255);
            grad_hist[grad_mag] += 1;

            let lap = (-4.0 * smooth[i]
                + smooth[i - 1]
                + smooth[i + 1]
                + smooth[i - width]
                + smooth[i + width]) as f64;
            sum_lap += lap;
            sum_lap_sq += lap * lap;
            n += 1;
        }
    }

    if n == 0 {
        return FacePatchClarityMetrics {
            dark_clip_ratio: 1.0,
            ..Default::default()
        };
    }

    let nf = n as f64;
    let mean_luma = sum_y / nf;
    let std_luma = ((sum_y_sq / nf) - mean_luma * mean_luma).max(0.0).sqrt();
    let mean_lap = sum_lap / nf;
    let lap_variance = ((sum_lap_sq / nf) - mean_lap * mean_lap).max(0.0);

    let target_rank = ((nf * 0.95).floor()) as usize;
    let mut cumulative = 0_usize;
    let mut p95_gradient = 0_u32;
    for (bin, count) in grad_hist.iter().enumerate() {
        cumulative += *count;
        if cumulative >= target_rank {
            p95_gradient = bin as u32;
            break;
        }
    }

    FacePatchClarityMetrics {
        mean_luma,
        std_luma,
        dark_clip_ratio: (dark_clip as f64) / nf,
        bright_clip_ratio: (bright_clip as f64) / nf,
        lap_variance,
        p95_gradient,
    }
}

pub fn extract_grayscale_patch_from_rgb(
    rgb: &[u8],
    src_width: usize,
    src_height: usize,
    channels: usize,
    box_raw: Option<[f64; 4]>,
    patch_size: usize,
) -> Vec<u8> {
    let mut out = vec![0_u8; patch_size * patch_size];
    let stride = channels.max(1);
    if src_width == 0 || src_height == 0 || rgb.len() < src_width * src_height * stride {
        return out;
    }

    let sw = src_width as f64;
    let sh = src_height as f64;
    let rx0 = box_raw
        .map(|b| b[0].clamp(0.0, 0.95) * sw)
        .unwrap_or(0.0);
    let ry0 = box_raw
        .map(|b| b[1].clamp(0.0, 0.95) * sh)
        .unwrap_or(0.0);
    let rw = box_raw
        .map(|b| (b[2] * sw).min(sw - rx0).max(8.0))
        .unwrap_or(sw);
    let rh = box_raw
        .map(|b| (b[3] * sh).min(sh - ry0).max(8.0))
        .unwrap_or(sh);

    for py in 0..patch_size {
        let sy = ((ry0 + ((py as f64 + 0.5) / patch_size as f64) * rh).floor() as isize)
            .clamp(0, (src_height - 1) as isize) as usize;
        let src_row = sy * src_width;
        let dst_row = py * patch_size;
        for px in 0..patch_size {
            let sx = ((rx0 + ((px as f64 + 0.5) / patch_size as f64) * rw).floor() as isize)
                .clamp(0, (src_width - 1) as isize) as usize;
            let idx = (src_row + sx) * stride;
            let luma = if stride >= 3 {
                0.299 * (rgb[idx] as f64)
                    + 0.587 * (rgb[idx + 1] as f64)
                    + 0.114 * (rgb[idx + 2] as f64)
            } else {
                rgb[idx] as f64
            };
            out[dst_row + px] = luma.round().clamp(0.0, 255.0) as u8;
        }
    }

    out
}

pub fn evaluate_face_quality(
    source_is_camera: bool,
    mirrored: bool,
    face_count: usize,
    primary_face: Option<&DetectedFaceMetricsInput>,
    gray_patch: &[u8],
    strict_live: bool,
) -> FaceQualityReport {
    let metrics = measure_gray_patch_clarity(gray_patch, FACE_PATCH_SIZE, FACE_PATCH_SIZE);
    let too_dark = metrics.mean_luma < 40.0 || metrics.dark_clip_ratio > 0.62;
    let too_bright = metrics.mean_luma > 230.0 || metrics.bright_clip_ratio > 0.58;
    let low_contrast = metrics.std_luma < 12.0;
    let lighting_ok = !too_dark && !too_bright && !low_contrast;

    let make_pose = |f: Option<&DetectedFaceMetricsInput>| {
        f.map(|x| PoseDeg {
            yaw: x.yaw_deg,
            pitch: x.pitch_deg,
            roll: x.roll_deg,
        })
    };

    if too_dark {
        return FaceQualityReport {
            ok: false,
            position_ok: false,
            pose_ok: false,
            clarity_ok: false,
            lighting_ok: false,
            primary_issue: Some(
                "Lighting is too dark. Face a window or turn on a front light.".to_string(),
            ),
            issue_code: Some("too_dark".to_string()),
            face_count,
            box_raw: primary_face.map(|f| f.box_raw),
            pose_deg: make_pose(primary_face),
            metrics,
        };
    }

    if too_bright {
        return FaceQualityReport {
            ok: false,
            position_ok: false,
            pose_ok: false,
            clarity_ok: false,
            lighting_ok: false,
            primary_issue: Some(
                "Image is overexposed or washed out by glare. Move out of direct bright light."
                    .to_string(),
            ),
            issue_code: Some("too_bright".to_string()),
            face_count,
            box_raw: primary_face.map(|f| f.box_raw),
            pose_deg: make_pose(primary_face),
            metrics,
        };
    }

    if low_contrast {
        return FaceQualityReport {
            ok: false,
            position_ok: false,
            pose_ok: false,
            clarity_ok: false,
            lighting_ok: false,
            primary_issue: Some(
                "Picture looks unclear or hazy. Clean the camera lens and face even lighting."
                    .to_string(),
            ),
            issue_code: Some("low_contrast".to_string()),
            face_count,
            box_raw: primary_face.map(|f| f.box_raw),
            pose_deg: make_pose(primary_face),
            metrics,
        };
    }

    if face_count == 0 || primary_face.is_none() {
        return FaceQualityReport {
            ok: false,
            position_ok: false,
            pose_ok: false,
            clarity_ok: false,
            lighting_ok: true,
            primary_issue: Some(if source_is_camera {
                "No clear face detected. Position your face inside the oval and look at the camera."
                    .to_string()
            } else {
                "No clear front-facing face found in this photo. Choose a clear portrait photo."
                    .to_string()
            }),
            issue_code: Some("no_face".to_string()),
            face_count,
            box_raw: None,
            pose_deg: None,
            metrics,
        };
    }

    let face = primary_face.unwrap();
    if face_count > 1 {
        return FaceQualityReport {
            ok: false,
            position_ok: false,
            pose_ok: false,
            clarity_ok: false,
            lighting_ok: true,
            primary_issue: Some(
                "Multiple faces detected. Only one person should appear in the picture."
                    .to_string(),
            ),
            issue_code: Some("multiple_faces".to_string()),
            face_count,
            box_raw: Some(face.box_raw),
            pose_deg: make_pose(Some(face)),
            metrics,
        };
    }

    let [nx, ny, nw, nh] = face.box_raw;
    let cx = nx + nw / 2.0;
    let cy = ny + nh / 2.0;
    let visual_cx = if mirrored { 1.0 - cx } else { cx };

    let edge_pad_x = if strict_live { 0.025 } else { 0.015 };
    let edge_pad_y = if strict_live { 0.02 } else { 0.012 };
    let min_w = if source_is_camera {
        if strict_live { 0.21 } else { 0.17 }
    } else {
        0.14
    };
    let min_h = if source_is_camera {
        if strict_live { 0.25 } else { 0.21 }
    } else {
        0.18
    };
    let max_w = if source_is_camera {
        if strict_live { 0.72 } else { 0.80 }
    } else {
        0.86
    };
    let max_h = if source_is_camera {
        if strict_live { 0.84 } else { 0.90 }
    } else {
        0.92
    };

    let position_issue: Option<(&str, &str)> = if nx < edge_pad_x
        || nx + nw > 1.0 - edge_pad_x
        || ny < edge_pad_y
        || ny + nh > 1.0 - edge_pad_y
    {
        Some((
            "edge_clipped",
            "Your face is too close to the edge. Center your full head inside the guide.",
        ))
    } else if nw < min_w || nh < min_h {
        Some((
            "too_far",
            if source_is_camera {
                "Move closer so your face fills the guide oval."
            } else {
                "Face appears too small or distant. Upload a closer portrait photo."
            },
        ))
    } else if nw > max_w || nh > max_h {
        Some((
            "too_close",
            if source_is_camera {
                "Move slightly back so your whole face fits comfortably inside the oval."
            } else {
                "Face is cropped too closely. Choose a photo showing your full head."
            },
        ))
    } else if source_is_camera {
        let tol_x = if strict_live { 0.16 } else { 0.22 };
        let tol_y = if strict_live { 0.18 } else { 0.24 };
        if visual_cx < 0.5 - tol_x {
            Some((
                "off_center_right",
                "Move slightly right to center your face inside the oval.",
            ))
        } else if visual_cx > 0.5 + tol_x {
            Some((
                "off_center_left",
                "Move slightly left to center your face inside the oval.",
            ))
        } else if cy < 0.47 - tol_y {
            Some((
                "off_center_down",
                "Lower your face or camera slightly into the oval.",
            ))
        } else if cy > 0.47 + tol_y {
            Some((
                "off_center_up",
                "Raise your face or camera slightly into the oval.",
            ))
        } else {
            None
        }
    } else if (cx - 0.5).abs() > 0.26 || (cy - 0.47).abs() > 0.26 {
        Some((
            "off_center_left",
            "Face is off-center in the photo. Choose a centered front-facing portrait.",
        ))
    } else {
        None
    };

    let max_yaw = if strict_live { 15.0 } else { 19.0 };
    let max_pitch = if strict_live { 15.0 } else { 19.0 };
    let max_roll = if strict_live { 13.0 } else { 17.0 };

    let pose_issue: Option<(&str, &str)> =
        if !face.has_mesh || face.face_score < 0.55 || face.box_score < 0.45 {
            Some((
                "low_confidence",
                "Facial features are partly hidden or unclear. Remove sunglasses, masks, or hats and face forward.",
            ))
        } else if face.yaw_deg.abs() > max_yaw {
            Some((
                "pose_yaw",
                "Look straight ahead — your head is turned to the side.",
            ))
        } else if face.pitch_deg.abs() > max_pitch {
            Some((
                "pose_pitch",
                "Look level at the camera — keep your chin straight, not tilted up or down.",
            ))
        } else if face.roll_deg.abs() > max_roll {
            Some((
                "pose_roll",
                "Keep your head upright and level without tilting sideways.",
            ))
        } else {
            None
        };

    let min_lap_var = if strict_live { 38.0 } else { 34.0 };
    let min_p95_grad = if strict_live { 10 } else { 8 };
    let is_blurry = metrics.lap_variance < min_lap_var
        || metrics.p95_gradient < min_p95_grad
        || (metrics.lap_variance < 45.0 && metrics.p95_gradient < 12);

    let clarity_issue: Option<(&str, &str)> = if face.face_score < 0.52 || face.box_score < 0.45 {
        Some((
            "low_confidence",
            "Face picture is unclear or obscured. Ensure your full face is visible in even light.",
        ))
    } else if is_blurry {
        Some((
            "blurry",
            if source_is_camera {
                "Picture looks blurry or out of focus. Hold steady in good lighting."
            } else {
                "Selected photo is blurry or out of focus. Please choose a sharp, clear portrait."
            },
        ))
    } else {
        None
    };

    let position_ok = position_issue.is_none();
    let pose_ok = pose_issue.is_none();
    let clarity_ok = clarity_issue.is_none();
    let primary = position_issue.or(pose_issue).or(clarity_issue);

    FaceQualityReport {
        ok: position_ok && pose_ok && clarity_ok && lighting_ok,
        position_ok,
        pose_ok,
        clarity_ok,
        lighting_ok,
        primary_issue: primary.map(|(_, msg)| msg.to_string()),
        issue_code: primary.map(|(code, _)| code.to_string()),
        face_count,
        box_raw: Some(face.box_raw),
        pose_deg: make_pose(Some(face)),
        metrics,
    }
}

pub fn encode_uri_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.as_bytes() {
        let ch = *byte;
        if ch.is_ascii_alphanumeric()
            || matches!(ch, b'-' | b'_' | b'.' | b'!' | b'~' | b'*' | b'\'' | b'(' | b')')
        {
            out.push(ch as char);
        } else {
            out.push('%');
            out.push_str(&format!("{:02X}", ch));
        }
    }
    out
}
