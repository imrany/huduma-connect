use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::validation::validate_kenyan_national_id;

const OCR_TIMEOUT_MS: u64 = 10_000;
const OCR_TARGET_WIDTH: u32 = 1200;

static DATE_SLASH_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}\b").unwrap());
static DATE_SPACED_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b(?:0?[1-9]|[12]\d|3[01])\s+(?:0?[1-9]|1[0-2])\s+(?:19|20)\d{2}\b").unwrap());
static PHONE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?:\+?254|0)[17]\d{8}\b").unwrap());
static DIRECT_DIGITS_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b(\d{7,9})\b").unwrap());
static GROUPED_DIGITS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b(\d{3,5}[\s-]\d{3,5}(?:[\s-]\d{3})?)\b").unwrap());
static MIXED_DIGITS_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\b([0-9OoQDIl|!ZzSs$B]{7,9})\b").unwrap());

static ID_LABEL_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)\b(?:[1I]D\s*(?:NO|NUM|NUMB?ER|N0)|IDENTITY\s*(?:NO|NUMBER)|N[1I]D\s*(?:NO|NUMBER)|ID\s*N[0O])\b")
        .unwrap()
});
static MAISHA_LABEL_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\bMA[1I]SHA\s*(?:NO|NUM|NUMBER|NAMBA)?\b").unwrap());
static SERIAL_LABEL_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b(?:SER[1I]AL\s*(?:NO|NUM|NUMBER)?|S\s*/\s*NO|SERIAL)\b").unwrap());
static DOB_OR_ISSUE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b(?:DATE\s*OF|BIRTH|ISSUE|EXPIRY|DISTRICT|SEX)\b").unwrap());

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KenyanIdOcrExtraction {
    pub extracted_id_number: Option<String>,
    pub id_kind: Option<String>,
    pub confidence: String, // "high" | "medium" | "low" | "none"
    pub matched_label: Option<String>, // "id_number" | "maisha_namba" | "unlabeled"
    pub candidates: Vec<String>,
    pub duration_ms: u64,
}

#[derive(Clone, Debug)]
pub struct CandidateMatch {
    pub normalized: String,
    pub id_kind: &'static str,
    pub score: i32,
    pub matched_label: &'static str,
}

#[derive(Clone, Debug)]
pub struct ParsedKenyanIdResult {
    pub best: Option<CandidateMatch>,
    pub candidates: Vec<String>,
}

fn normalize_numeric_token_confusables(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        match ch {
            'O' | 'o' | 'Q' | 'D' => out.push('0'),
            'I' | 'l' | '|' | '!' => out.push('1'),
            'Z' | 'z' => out.push('2'),
            'S' | 's' | '$' => out.push('5'),
            'B' => out.push('8'),
            _ => out.push(ch),
        }
    }
    out
}

fn strip_dates_and_phones(text: &str) -> String {
    let s1 = DATE_SLASH_RE.replace_all(text, " ");
    let s2 = DATE_SPACED_RE.replace_all(&s1, " ");
    PHONE_RE.replace_all(&s2, " ").into_owned()
}

fn extract_digit_candidates_from_segment(segment: &str) -> Vec<String> {
    let cleaned = strip_dates_and_phones(segment);
    let mut found = Vec::new();

    for caps in DIRECT_DIGITS_RE.captures_iter(&cleaned) {
        if let Some(m) = caps.get(1) {
            found.push(m.as_str().to_string());
        }
    }

    for caps in GROUPED_DIGITS_RE.captures_iter(&cleaned) {
        if let Some(m) = caps.get(1) {
            let compact: String = m
                .as_str()
                .chars()
                .filter(|c| !c.is_whitespace() && *c != '-')
                .collect();
            if (7..=9).contains(&compact.len()) {
                found.push(compact);
            }
        }
    }

    for caps in MIXED_DIGITS_RE.captures_iter(&cleaned) {
        if let Some(m) = caps.get(1) {
            let raw = m.as_str();
            let digit_count = raw.chars().filter(|c| c.is_ascii_digit()).count();
            if digit_count < 5 {
                continue;
            }
            let repaired = normalize_numeric_token_confusables(raw);
            if (7..=9).contains(&repaired.len()) && repaired.chars().all(|c| c.is_ascii_digit()) {
                found.push(repaired);
            }
        }
    }

    found
}

pub fn parse_kenyan_id_from_ocr_text(raw_text: &str) -> ParsedKenyanIdResult {
    if raw_text.trim().is_empty() {
        return ParsedKenyanIdResult {
            best: None,
            candidates: Vec::new(),
        };
    }

    let lines: Vec<&str> = raw_text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();

    let mut scored: HashMap<String, CandidateMatch> = HashMap::new();

    let mut register_candidate =
        |raw_digits: &str, score: i32, matched_label: &'static str| {
            let Ok(check) = validate_kenyan_national_id(raw_digits) else {
                return;
            };
            let mut adjusted_score = score;
            if check.normalized.starts_with('0') && matched_label == "unlabeled" {
                adjusted_score -= 18;
            }
            match scored.get_mut(&check.normalized) {
                Some(prev) => {
                    if adjusted_score > prev.score {
                        prev.score = adjusted_score;
                        prev.matched_label = matched_label;
                    }
                }
                None => {
                    scored.insert(
                        check.normalized.clone(),
                        CandidateMatch {
                            normalized: check.normalized,
                            id_kind: check.kind,
                            score: adjusted_score,
                            matched_label,
                        },
                    );
                }
            }
        };

    for (i, line) in lines.iter().enumerate() {
        let prev_line = if i > 0 { lines[i - 1] } else { "" };

        let id_match = ID_LABEL_RE.find(line);
        let maisha_match = MAISHA_LABEL_RE.find(line);
        let serial_match = SERIAL_LABEL_RE.find(line);

        if let Some(m) = maisha_match {
            let after = &line[m.end()..];
            let after_hits = extract_digit_candidates_from_segment(after);
            for hit in &after_hits {
                let boost = if hit.len() == 9 { 145 } else { 120 };
                register_candidate(hit, boost, "maisha_namba");
            }
            if after_hits.is_empty() && i + 1 < lines.len() {
                for hit in extract_digit_candidates_from_segment(lines[i + 1]) {
                    let boost = if hit.len() == 9 { 130 } else { 105 };
                    register_candidate(&hit, boost, "maisha_namba");
                }
            }
        }

        if let Some(m) = id_match {
            let before = &line[..m.start()];
            let after = &line[m.end()..];

            if let Some(sm) = serial_match {
                if sm.start() < m.start() {
                    for hit in extract_digit_candidates_from_segment(before) {
                        register_candidate(&hit, -70, "unlabeled");
                    }
                }
            }

            let after_hits = extract_digit_candidates_from_segment(after);
            for hit in &after_hits {
                let boost = if hit.len() == 8 || hit.len() == 7 {
                    140
                } else {
                    125
                };
                register_candidate(hit, boost, "id_number");
            }

            if after_hits.is_empty() && i + 1 < lines.len() {
                for hit in extract_digit_candidates_from_segment(lines[i + 1]) {
                    register_candidate(&hit, 125, "id_number");
                }
            }
        }

        if serial_match.is_some() && id_match.is_none() && maisha_match.is_none() {
            let line_hits = extract_digit_candidates_from_segment(line);
            for hit in &line_hits {
                register_candidate(hit, -60, "unlabeled");
            }
            if line_hits.is_empty() && i + 1 < lines.len() {
                for hit in extract_digit_candidates_from_segment(lines[i + 1]) {
                    register_candidate(&hit, -40, "unlabeled");
                }
            }
            continue;
        }

        let line_hits = extract_digit_candidates_from_segment(line);
        if !line_hits.is_empty() && id_match.is_none() && maisha_match.is_none() {
            let prev_was_id = ID_LABEL_RE.is_match(prev_line);
            let prev_was_maisha = MAISHA_LABEL_RE.is_match(prev_line);
            let prev_was_serial =
                SERIAL_LABEL_RE.is_match(prev_line) && !prev_was_id && !prev_was_maisha;

            for hit in line_hits {
                if prev_was_maisha {
                    let boost = if hit.len() == 9 { 130 } else { 105 };
                    register_candidate(&hit, boost, "maisha_namba");
                } else if prev_was_id {
                    register_candidate(&hit, 125, "id_number");
                } else if prev_was_serial {
                    register_candidate(&hit, -40, "unlabeled");
                } else if DOB_OR_ISSUE_RE.is_match(line) {
                    register_candidate(&hit, -20, "unlabeled");
                } else {
                    let pos_bonus = (28_i32 - (i as i32) * 4).max(0);
                    let len_bonus = match hit.len() {
                        8 => 35,
                        7 => 24,
                        _ => 20,
                    };
                    register_candidate(&hit, len_bonus + pos_bonus, "unlabeled");
                }
            }
        }
    }

    let mut ranked: Vec<CandidateMatch> = scored.into_values().collect();
    ranked.sort_by(|a, b| b.score.cmp(&a.score));
    let positive_ranked: Vec<CandidateMatch> = ranked.into_iter().filter(|item| item.score > 0).collect();
    let best = positive_ranked.first().cloned();
    let candidates = positive_ranked.into_iter().map(|i| i.normalized).collect();

    ParsedKenyanIdResult { best, candidates }
}

async fn run_tesseract_on_png(png_bytes: &[u8], psm: u8) -> Option<String> {
    let mut child = Command::new("tesseract")
        .arg("stdin")
        .arg("stdout")
        .arg("--psm")
        .arg(psm.to_string())
        .arg("-l")
        .arg("eng")
        .arg("--dpi")
        .arg("220")
        .arg("-c")
        .arg("preserve_interword_spaces=1")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()?;

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(png_bytes).await;
        let _ = stdin.shutdown().await;
    }

    let output = tokio::time::timeout(Duration::from_millis(OCR_TIMEOUT_MS), child.wait_with_output())
        .await
        .ok()?
        .ok()?;

    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn encode_gray_band_png(
    gray_img: &image::GrayImage,
    band: &str,
) -> Option<Vec<u8>> {
    use image::{imageops, DynamicImage, ImageFormat};
    use std::io::Cursor;

    let w = gray_img.width();
    let h = gray_img.height();
    let crop_h = if band == "full" {
        h
    } else {
        ((h as f64) * 0.64).round().max(80.0).min(h as f64) as u32
    };

    let cropped = imageops::crop_imm(gray_img, 0, 0, w, crop_h).to_image();
    let work = if band == "high_contrast_top" {
        let mut adjusted = cropped;
        let mut min_v = 255_u8;
        let mut max_v = 0_u8;
        for p in adjusted.pixels() {
            let v = p[0];
            if v < min_v {
                min_v = v;
            }
            if v > max_v {
                max_v = v;
            }
        }
        let span = (max_v as f32 - min_v as f32).max(1.0);
        for p in adjusted.pixels_mut() {
            let norm = ((p[0] as f32 - min_v as f32) / span) * 255.0;
            let linear = (norm * 1.22 - 16.0).round().clamp(0.0, 255.0) as u8;
            p[0] = linear;
        }
        adjusted
    } else {
        cropped
    };

    let mut out = Cursor::new(Vec::new());
    DynamicImage::ImageLuma8(work)
        .write_to(&mut out, ImageFormat::Png)
        .ok()?;
    Some(out.into_inner())
}

pub async fn extract_kenyan_id_number_from_card_buffer(
    buffer: &[u8],
    known_rotation_deg: Option<u16>,
) -> KenyanIdOcrExtraction {
    let started = Instant::now();
    let buf_owned = buffer.to_vec();

    // Check quickly if system tesseract exists before CPU preprocessing
    let has_tesseract = tokio::process::Command::new("tesseract")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .await
        .is_ok_and(|s| s.success());

    if !has_tesseract {
        return KenyanIdOcrExtraction {
            extracted_id_number: None,
            id_kind: None,
            confidence: "none".to_string(),
            matched_label: None,
            candidates: Vec::new(),
            duration_ms: started.elapsed().as_millis() as u64,
        };
    }

    let base_gray = tokio::task::spawn_blocking(move || {
        crate::biometrics::decode_oriented_image(&buf_owned, OCR_TARGET_WIDTH).map(|img| img.to_luma8())
    })
    .await
    .ok()
    .and_then(|r| r.ok());

    let Some(base_gray) = base_gray else {
        return KenyanIdOcrExtraction {
            extracted_id_number: None,
            id_kind: None,
            confidence: "none".to_string(),
            matched_label: None,
            candidates: Vec::new(),
            duration_ms: started.elapsed().as_millis() as u64,
        };
    };

    let mut angles = Vec::new();
    if let Some(rot) = known_rotation_deg {
        if matches!(rot, 0 | 90 | 180 | 270) {
            angles.push(rot);
        }
    }
    for a in [0_u16, 90, 270] {
        if !angles.contains(&a) {
            angles.push(a);
        }
    }

    let mut seen_angles = HashSet::new();
    let mut fallback_best: Option<ParsedKenyanIdResult> = None;

    for (idx, angle) in angles.into_iter().enumerate() {
        if !seen_angles.insert(angle) {
            continue;
        }
        let oriented = match angle {
            90 => image::imageops::rotate90(&base_gray),
            180 => image::imageops::rotate180(&base_gray),
            270 => image::imageops::rotate270(&base_gray),
            _ => base_gray.clone(),
        };

        if let Some(top_png) = encode_gray_band_png(&oriented, "top_band") {
            if let Some(top_text) = run_tesseract_on_png(&top_png, 3).await {
                let top_parsed = parse_kenyan_id_from_ocr_text(&top_text);
                if let Some(ref best) = top_parsed.best {
                    if best.matched_label == "id_number" || best.matched_label == "maisha_namba" {
                        return KenyanIdOcrExtraction {
                            extracted_id_number: Some(best.normalized.clone()),
                            id_kind: Some(best.id_kind.to_string()),
                            confidence: "high".to_string(),
                            matched_label: Some(best.matched_label.to_string()),
                            candidates: top_parsed.candidates,
                            duration_ms: started.elapsed().as_millis() as u64,
                        };
                    }
                    let take = fallback_best
                        .as_ref()
                        .and_then(|fb| fb.best.as_ref())
                        .is_none_or(|prev| best.score > prev.score);
                    if take {
                        fallback_best = Some(top_parsed);
                    }
                }
            }
        }

        if idx == 0 {
            if let Some(hi_png) = encode_gray_band_png(&oriented, "high_contrast_top") {
                if let Some(hi_text) = run_tesseract_on_png(&hi_png, 11).await {
                    let hi_parsed = parse_kenyan_id_from_ocr_text(&hi_text);
                    if let Some(ref best) = hi_parsed.best {
                        if best.matched_label == "id_number" || best.matched_label == "maisha_namba"
                        {
                            return KenyanIdOcrExtraction {
                                extracted_id_number: Some(best.normalized.clone()),
                                id_kind: Some(best.id_kind.to_string()),
                                confidence: "high".to_string(),
                                matched_label: Some(best.matched_label.to_string()),
                                candidates: hi_parsed.candidates,
                                duration_ms: started.elapsed().as_millis() as u64,
                            };
                        }
                        let take = fallback_best
                            .as_ref()
                            .and_then(|fb| fb.best.as_ref())
                            .is_none_or(|prev| best.score > prev.score);
                        if take {
                            fallback_best = Some(hi_parsed);
                        }
                    }
                }
            }

            if fallback_best.is_none() {
                if let Some(full_png) = encode_gray_band_png(&oriented, "full") {
                    if let Some(full_text) = run_tesseract_on_png(&full_png, 3).await {
                        let full_parsed = parse_kenyan_id_from_ocr_text(&full_text);
                        if let Some(ref best) = full_parsed.best {
                            let is_labeled = best.matched_label == "id_number"
                                || best.matched_label == "maisha_namba";
                            return KenyanIdOcrExtraction {
                                extracted_id_number: Some(best.normalized.clone()),
                                id_kind: Some(best.id_kind.to_string()),
                                confidence: if is_labeled {
                                    "high".to_string()
                                } else {
                                    "medium".to_string()
                                },
                                matched_label: Some(best.matched_label.to_string()),
                                candidates: full_parsed.candidates,
                                duration_ms: started.elapsed().as_millis() as u64,
                            };
                        }
                    }
                }
            } else {
                break;
            }
        }
    }

    if let Some(fb) = fallback_best {
        if let Some(best) = fb.best {
            return KenyanIdOcrExtraction {
                extracted_id_number: Some(best.normalized),
                id_kind: Some(best.id_kind.to_string()),
                confidence: if best.score >= 45 {
                    "medium".to_string()
                } else {
                    "low".to_string()
                },
                matched_label: Some(best.matched_label.to_string()),
                candidates: fb.candidates,
                duration_ms: started.elapsed().as_millis() as u64,
            };
        }
    }

    KenyanIdOcrExtraction {
        extracted_id_number: None,
        id_kind: None,
        confidence: "none".to_string(),
        matched_label: None,
        candidates: Vec::new(),
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_labeled_kenyan_id_and_ignores_serial_and_dob() {
        let ocr = "REPUBLIC OF KENYA\nSERIAL NUMBER: 234567890\nID NUMBER: 34567890\nDATE OF BIRTH: 14.05.1995\nFULL NAMES: JANE DOE";
        let res = parse_kenyan_id_from_ocr_text(ocr);
        let best = res.best.expect("should parse id");
        assert_eq!(best.normalized, "34567890");
        assert_eq!(best.id_kind, "national_id");
        assert_eq!(best.matched_label, "id_number");
    }

    #[test]
    fn parses_maisha_namba_with_spaces() {
        let ocr = "MAISHA NAMBA\n123 456 789\nSEX: FEMALE";
        let res = parse_kenyan_id_from_ocr_text(ocr);
        let best = res.best.expect("should parse maisha");
        assert_eq!(best.normalized, "123456789");
        assert_eq!(best.id_kind, "maisha_namba");
        assert_eq!(best.matched_label, "maisha_namba");
    }
}
