use dashmap::DashMap;
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::time::{Duration, Instant};
use tokio::net::lookup_host;
use url::Url;

const MAX_BYTES: usize = 1280 * 1024;
const MAX_REDIRECTS: usize = 5;
const TTL: Duration = Duration::from_secs(3600);

static META_TAG_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?is)<meta\b[^>]*>").unwrap());
static TITLE_TAG_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?is)<title[^>]*>(.*?)</title>").unwrap());
static ATTR_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"([a-zA-Z_:][-a-zA-Z0-9_.:]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))"#)
        .unwrap()
});

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreviewPayload {
    pub url: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub site_name: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Clone)]
pub struct LinkPreviewService {
    cache: std::sync::Arc<DashMap<String, (Instant, LinkPreviewPayload)>>,
    http: Client,
}

impl LinkPreviewService {
    pub fn new(http: Client) -> Self {
        Self {
            cache: std::sync::Arc::new(DashMap::new()),
            http,
        }
    }

    pub async fn fetch_preview(&self, raw_url: &str) -> Option<LinkPreviewPayload> {
        let url = Url::parse(raw_url.trim()).ok()?;
        if url.scheme() != "http" && url.scheme() != "https" {
            return None;
        }
        let cache_key = url.as_str().to_string();
        if let Some(hit) = self.cache.get(&cache_key) {
            if Instant::now().saturating_duration_since(hit.0) < TTL {
                return Some(hit.1.clone());
            }
        }

        if is_youtube_url(&url) {
            if let Some(yt) = self.fetch_youtube_oembed(&url).await {
                self.store_cache(&cache_key, yt.clone());
                return Some(yt);
            }
        }

        let (resp, final_url) = self.fetch_with_safe_redirects(url).await?;
        let ct = resp
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_lowercase();
        if !resp.status().is_success()
            || (!ct.contains("text/html") && !ct.contains("application/xhtml+xml"))
        {
            return None;
        }

        let bytes = resp.bytes().await.ok()?;
        let capped = &bytes[..bytes.len().min(MAX_BYTES)];
        let html = String::from_utf8_lossy(capped);
        let head_end = html.find("</head>").or_else(|| html.find("</HEAD>"));
        let head_html = match head_end {
            Some(idx) => &html[..idx + 7],
            None => &html,
        };

        let metas = extract_meta_map(head_html);
        let title_tag = TITLE_TAG_RE
            .captures(head_html)
            .and_then(|c| c.get(1))
            .map(|m| decode_html_entities(m.as_str()))
            .filter(|s| !s.is_empty());

        let title_candidate = metas
            .get("og:title")
            .or_else(|| metas.get("twitter:title"))
            .or_else(|| metas.get("title"))
            .cloned()
            .or(title_tag);

        let title = title_candidate.filter(|t| !is_bot_challenge_title(t));
        let description = metas
            .get("og:description")
            .or_else(|| metas.get("twitter:description"))
            .or_else(|| metas.get("description"))
            .cloned();
        let site_name = metas
            .get("og:site_name")
            .or_else(|| metas.get("application-name"))
            .cloned();

        let raw_img = metas
            .get("og:image:secure_url")
            .or_else(|| metas.get("og:image:url"))
            .or_else(|| metas.get("og:image"))
            .or_else(|| metas.get("twitter:image"))
            .or_else(|| metas.get("twitter:image:src"))
            .cloned();

        let image_url = raw_img.and_then(|img| {
            final_url
                .join(&img)
                .ok()
                .filter(|u| u.scheme() == "https")
                .map(|u| u.to_string())
        });

        if title.is_none() && description.is_none() && image_url.is_none() {
            return None;
        }

        let payload = LinkPreviewPayload {
            url: final_url.to_string(),
            title,
            description,
            site_name,
            image_url,
        };
        self.store_cache(&cache_key, payload.clone());
        Some(payload)
    }

    fn store_cache(&self, key: &str, payload: LinkPreviewPayload) {
        if self.cache.len() >= 500 {
            self.cache.clear();
        }
        self.cache.insert(key.to_string(), (Instant::now(), payload));
    }

    async fn fetch_youtube_oembed(&self, target: &Url) -> Option<LinkPreviewPayload> {
        let mut oembed = Url::parse("https://www.youtube.com/oembed").ok()?;
        oembed
            .query_pairs_mut()
            .append_pair("url", target.as_str())
            .append_pair("format", "json");
        if !assert_public_url(&oembed).await {
            return None;
        }
        let resp = self
            .http
            .get(oembed)
            .header("User-Agent", "Mozilla/5.0 (compatible; HudumaHubLinkPreview/1.0)")
            .timeout(Duration::from_millis(4500))
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let val: serde_json::Value = resp.json().await.ok()?;
        let title = val.get("title").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        let thumb = val
            .get("thumbnail_url")
            .and_then(|v| v.as_str())
            .and_then(|u| Url::parse(u).ok())
            .filter(|u| u.scheme() == "https")
            .map(|u| u.to_string());
        if title.is_none() && thumb.is_none() {
            return None;
        }
        let author = val
            .get("author_name")
            .and_then(|v| v.as_str())
            .map(|a| format!("Video by {}", a.trim()));
        let provider = val
            .get("provider_name")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|| "YouTube".to_string());

        Some(LinkPreviewPayload {
            url: target.to_string(),
            title,
            description: author,
            site_name: Some(provider),
            image_url: thumb,
        })
    }

    async fn fetch_with_safe_redirects(&self, initial: Url) -> Option<(reqwest::Response, Url)> {
        let mut current = initial;
        for _ in 0..=MAX_REDIRECTS {
            if !assert_public_url(&current).await {
                return None;
            }
            let resp = self
                .http
                .get(current.clone())
                .header("User-Agent", "Mozilla/5.0 (compatible; HudumaHubLinkPreview/1.0)")
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .timeout(Duration::from_secs(6))
                .send()
                .await
                .ok()?;

            if resp.status().is_redirection() {
                let loc = resp.headers().get("location")?.to_str().ok()?;
                current = current.join(loc).ok()?;
                continue;
            }
            return Some((resp, current));
        }
        None
    }
}

fn is_private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let oct = v4.octets();
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_multicast()
                || oct[0] == 0
                || (oct[0] == 100 && (64..=127).contains(&oct[1]))
                || oct[0] >= 224
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_private_ip(IpAddr::V4(mapped));
            }
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00 // fc00::/7 ULA
                || (v6.segments()[0] & 0xffc0) == 0xfe80 // fe80::/10 link-local
        }
    }
}

async fn assert_public_url(url: &Url) -> bool {
    if (url.scheme() != "http" && url.scheme() != "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let clean_host = host.trim_matches(|c| c == '[' || c == ']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        return !is_private_ip(ip);
    }
    let port = url.port_or_known_default().unwrap_or(80);
    let Ok(addrs) = lookup_host((clean_host, port)).await else {
        return false;
    };
    let list: Vec<_> = addrs.collect();
    !list.is_empty() && !list.iter().any(|sa| is_private_ip(sa.ip()))
}

fn is_youtube_url(url: &Url) -> bool {
    let host = url
        .host_str()
        .unwrap_or("")
        .to_lowercase();
    let trimmed = host.trim_start_matches("www.").trim_start_matches("m.");
    matches!(
        trimmed,
        "youtube.com" | "youtu.be" | "youtube-nocookie.com" | "music.youtube.com"
    )
}

fn decode_html_entities(raw: &str) -> String {
    raw.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn extract_meta_map(html: &str) -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    for m in META_TAG_RE.find_iter(html) {
        let tag = m.as_str();
        let mut attrs = std::collections::HashMap::new();
        for cap in ATTR_RE.captures_iter(tag) {
            let key = cap[1].to_lowercase();
            let val = cap
                .get(2)
                .or_else(|| cap.get(3))
                .or_else(|| cap.get(4))
                .map(|v| v.as_str())
                .unwrap_or("");
            attrs.insert(key, val.to_string());
        }
        let key = attrs
            .get("property")
            .or_else(|| attrs.get("name"))
            .map(|s| s.trim().to_lowercase())
            .unwrap_or_default();
        if !key.is_empty() && !map.contains_key(&key) {
            if let Some(content) = attrs.get("content") {
                let dec = decode_html_entities(content);
                if !dec.is_empty() {
                    map.insert(key, dec);
                }
            }
        }
    }
    map
}

fn is_bot_challenge_title(title: &str) -> bool {
    let lower = title.trim().to_lowercase();
    lower.starts_with("just a moment")
        || lower.starts_with("attention required")
        || lower.starts_with("before you continue to youtube")
        || lower.starts_with("access denied")
        || lower.starts_with("robot check")
}
