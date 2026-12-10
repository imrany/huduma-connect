use dashmap::DashMap;
use once_cell::sync::Lazy;
use regex::{Captures, Regex};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::time::{Duration, Instant};
use tokio::net::lookup_host;
use url::Url;

const MAX_BYTES: usize = 1280 * 1024;
const MAX_REDIRECTS: usize = 5;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
const TTL: Duration = Duration::from_secs(3600);
const DEFAULT_UA: &str = "Mozilla/5.0 (compatible; HudumaHubLinkPreview/1.0)";
const BROWSER_UA: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

static META_TAG_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?is)<meta\b[^>]*>").unwrap());
static TITLE_TAG_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?is)<title[^>]*>(.*?)</title>").unwrap());
static HEAD_END_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)</head>").unwrap());
static ATTR_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"([a-zA-Z_:][-a-zA-Z0-9_.:]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))"#)
        .unwrap()
});
static NAMED_ENTITY_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)&(amp|lt|gt|quot|apos|nbsp);").unwrap());
static DEC_ENTITY_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"&#(\d+);").unwrap());
static HEX_ENTITY_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)&#x([0-9a-f]+);").unwrap());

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

        let deadline = tokio::time::Instant::now() + REQUEST_TIMEOUT;

        if is_youtube_url(&url) {
            if let Some(yt) = self.fetch_youtube_oembed(&url, deadline).await {
                self.store_cache(&cache_key, yt.clone());
                return Some(yt);
            }
        }

        let (mut resp, final_url) = self.fetch_html_with_fallback(&url, deadline).await?;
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

        let mut buf: Vec<u8> = Vec::with_capacity(16 * 1024);
        while buf.len() < MAX_BYTES {
            let chunk_res = match tokio::time::timeout_at(deadline, resp.chunk()).await {
                Ok(r) => r,
                Err(_) => break,
            };
            let Ok(Some(chunk)) = chunk_res else {
                break;
            };
            let remaining = MAX_BYTES.saturating_sub(buf.len());
            let take = chunk.len().min(remaining);
            buf.extend_from_slice(&chunk[..take]);
            let partial = String::from_utf8_lossy(&buf);
            if HEAD_END_RE.is_match(&partial) {
                break;
            }
        }

        let html = String::from_utf8_lossy(&buf);
        let head_html = match HEAD_END_RE.find(&html) {
            Some(m) => &html[..m.end()],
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

    async fn fetch_youtube_oembed(
        &self,
        target: &Url,
        deadline: tokio::time::Instant,
    ) -> Option<LinkPreviewPayload> {
        let now = tokio::time::Instant::now();
        if deadline <= now + Duration::from_millis(400) {
            return None;
        }
        let mut oembed = Url::parse("https://www.youtube.com/oembed").ok()?;
        oembed
            .query_pairs_mut()
            .append_pair("url", target.as_str())
            .append_pair("format", "json");
        if !assert_public_url(&oembed).await {
            return None;
        }
        let timeout_dur = (deadline - now).min(Duration::from_millis(4500));
        let resp = self
            .http
            .get(oembed)
            .header("User-Agent", DEFAULT_UA)
            .header("Accept", "application/json")
            .timeout(timeout_dur)
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let val: serde_json::Value = resp.json().await.ok()?;
        let title = val
            .get("title")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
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
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "YouTube".to_string());

        Some(LinkPreviewPayload {
            url: target.to_string(),
            title,
            description: author,
            site_name: Some(provider),
            image_url: thumb,
        })
    }

    async fn fetch_html_with_fallback(
        &self,
        url: &Url,
        deadline: tokio::time::Instant,
    ) -> Option<(reqwest::Response, Url)> {
        if let Some((resp, final_url)) = self
            .fetch_with_safe_redirects(url.clone(), DEFAULT_UA, deadline)
            .await
        {
            let status = resp.status().as_u16();
            if status == 403 || status == 406 {
                drop(resp);
                return self
                    .fetch_with_safe_redirects(url.clone(), BROWSER_UA, deadline)
                    .await;
            }
            return Some((resp, final_url));
        }

        // Retry bare apex domains with www. when TLS cert only matches *.domain or www.domain
        if let Some(host) = url.host_str() {
            if !host.starts_with("www.") && host.contains('.') && host.parse::<IpAddr>().is_err() {
                let mut www_url = url.clone();
                if www_url.set_host(Some(&format!("www.{}", host))).is_ok() {
                    return self
                        .fetch_with_safe_redirects(www_url, BROWSER_UA, deadline)
                        .await;
                }
            }
        }

        None
    }

    async fn fetch_with_safe_redirects(
        &self,
        initial: Url,
        user_agent: &str,
        deadline: tokio::time::Instant,
    ) -> Option<(reqwest::Response, Url)> {
        let mut current = initial;
        for _ in 0..=MAX_REDIRECTS {
            if !assert_public_url(&current).await {
                return None;
            }
            let now = tokio::time::Instant::now();
            if deadline <= now + Duration::from_millis(200) {
                return None;
            }
            let resp = self
                .http
                .get(current.clone())
                .header("User-Agent", user_agent)
                .header(
                    "Accept",
                    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                )
                .header("Accept-Language", "en-US,en;q=0.9")
                .timeout(deadline - now)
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
    if clean_host.is_empty() {
        return false;
    }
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
    let host = url.host_str().unwrap_or("").to_lowercase();
    let trimmed = host.trim_start_matches("www.").trim_start_matches("m.");
    matches!(
        trimmed,
        "youtube.com" | "youtu.be" | "youtube-nocookie.com" | "music.youtube.com"
    )
}

fn decode_html_entities(raw: &str) -> String {
    let named = NAMED_ENTITY_RE.replace_all(raw, |caps: &Captures| {
        match caps[1].to_ascii_lowercase().as_str() {
            "amp" => "&",
            "lt" => "<",
            "gt" => ">",
            "quot" => "\"",
            "apos" => "'",
            "nbsp" => " ",
            _ => "",
        }
    });
    let dec = DEC_ENTITY_RE.replace_all(&named, |caps: &Captures| {
        caps[1]
            .parse::<u32>()
            .ok()
            .filter(|&c| c > 0)
            .and_then(char::from_u32)
            .map(|ch| ch.to_string())
            .unwrap_or_default()
    });
    let hex = HEX_ENTITY_RE.replace_all(&dec, |caps: &Captures| {
        u32::from_str_radix(&caps[1], 16)
            .ok()
            .filter(|&c| c > 0)
            .and_then(char::from_u32)
            .map(|ch| ch.to_string())
            .unwrap_or_default()
    });
    hex.split_whitespace().collect::<Vec<_>>().join(" ")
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
