use axum::{
    http::{HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use dashmap::DashMap;
use serde_json::json;
use std::time::{Duration, Instant};

#[derive(Clone)]
struct Bucket {
    count: u32,
    reset_at: Instant,
}

#[derive(Clone)]
pub struct RateLimiter {
    window: Duration,
    max: u32,
    key_prefix: &'static str,
    buckets: std::sync::Arc<DashMap<String, Bucket>>,
}

impl RateLimiter {
    pub fn new(window_secs: u64, max: u32, key_prefix: &'static str) -> Self {
        Self {
            window: Duration::from_secs(window_secs),
            max,
            key_prefix,
            buckets: std::sync::Arc::new(DashMap::new()),
        }
    }

    pub fn sweep_expired(&self) {
        let now = Instant::now();
        self.buckets.retain(|_, b| now < b.reset_at);
    }

    pub fn check(&self, subject: &str) -> Result<RateLimitHeaders, Response> {
        let now = Instant::now();
        if self.buckets.len() > 20_000 {
            self.buckets.retain(|_, b| now < b.reset_at);
        }
        let key = format!("{}:{}", self.key_prefix, subject);
        let mut entry = self.buckets.entry(key).or_insert_with(|| Bucket {
            count: 0,
            reset_at: now + self.window,
        });
        if now >= entry.reset_at {
            entry.count = 1;
            entry.reset_at = now + self.window;
        } else {
            entry.count += 1;
        }
        let count = entry.count;
        let reset_secs = entry
            .reset_at
            .saturating_duration_since(now)
            .as_secs()
            .max(1);
        let remaining = self.max.saturating_sub(count);
        let reset_unix = chrono::Utc::now().timestamp() as u64 + reset_secs;

        let info = RateLimitHeaders {
            limit: self.max,
            remaining,
            reset_unix,
            retry_after: reset_secs,
        };

        if count > self.max {
            let mut resp = (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({
                    "error": format!("Too many requests. Please wait {} seconds and try again.", reset_secs)
                })),
            )
                .into_response();
            info.apply(resp.headers_mut(), true);
            return Err(resp);
        }
        Ok(info)
    }
}

pub struct RateLimitHeaders {
    pub limit: u32,
    pub remaining: u32,
    pub reset_unix: u64,
    pub retry_after: u64,
}

impl RateLimitHeaders {
    pub fn apply(&self, headers: &mut HeaderMap, include_retry_after: bool) {
        if let Ok(v) = HeaderValue::from_str(&self.limit.to_string()) {
            headers.insert("X-RateLimit-Limit", v);
        }
        if let Ok(v) = HeaderValue::from_str(&self.remaining.to_string()) {
            headers.insert("X-RateLimit-Remaining", v);
        }
        if let Ok(v) = HeaderValue::from_str(&self.reset_unix.to_string()) {
            headers.insert("X-RateLimit-Reset", v);
        }
        if include_retry_after {
            if let Ok(v) = HeaderValue::from_str(&self.retry_after.to_string()) {
                headers.insert("Retry-After", v);
            }
        }
    }
}

pub fn extract_client_ip(headers: &HeaderMap, remote_ip: Option<&str>) -> String {
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
            return first.trim_start_matches("::ffff:").chars().take(64).collect();
        }
    }
    remote_ip
        .unwrap_or("unknown")
        .trim_start_matches("::ffff:")
        .chars()
        .take(64)
        .collect()
}
