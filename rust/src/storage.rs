use axum::{
    body::Body,
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::Response,
};
use bytes::Bytes;
use chrono::Utc;
use futures_util::StreamExt;
use reqwest::Client;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use url::Url;

use crate::config::{AppConfig, S3Config};
use crate::crypto::{
    decrypt_storage_buffer, decrypt_storage_chunk, encrypt_storage_buffer,
    get_encrypted_chunk_disk_span, hmac_sha256_raw, is_encrypted_file_magic,
    parse_encrypted_file_header, random_hex, sha256_hex, DEFAULT_FILE_CHUNK_SIZE,
    FILE_HEADER_BYTES,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StorageCategory {
    Uploads,
    Logos,
    Avatars,
    Faces,
    IdDocs,
}

impl StorageCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            StorageCategory::Uploads => "uploads",
            StorageCategory::Logos => "logos",
            StorageCategory::Avatars => "avatars",
            StorageCategory::Faces => "faces",
            StorageCategory::IdDocs => "id_docs",
        }
    }
}

#[derive(Clone)]
pub struct StorageService {
    pub uploads_dir: PathBuf,
    pub logos_dir: PathBuf,
    pub avatars_dir: PathBuf,
    pub faces_dir: PathBuf,
    pub id_docs_dir: PathBuf,
    pub s3: Option<S3Config>,
    pub http: Client,
}

impl StorageService {
    pub fn new(cfg: &AppConfig, http: Client) -> Self {
        Self {
            uploads_dir: cfg.uploads_dir.clone(),
            logos_dir: cfg.logos_dir.clone(),
            avatars_dir: cfg.avatars_dir.clone(),
            faces_dir: cfg.faces_dir.clone(),
            id_docs_dir: cfg.id_docs_dir.clone(),
            s3: cfg.s3.clone(),
            http,
        }
    }

    pub fn is_s3(&self) -> bool {
        self.s3.is_some()
    }

    pub fn driver_name(&self) -> &'static str {
        if self.s3.is_some() {
            "s3"
        } else {
            "local"
        }
    }

    fn local_category_dir(&self, category: StorageCategory) -> &Path {
        match category {
            StorageCategory::Logos => &self.logos_dir,
            StorageCategory::Avatars => &self.avatars_dir,
            StorageCategory::Faces => &self.faces_dir,
            StorageCategory::IdDocs => &self.id_docs_dir,
            StorageCategory::Uploads => &self.uploads_dir,
        }
    }

    fn resolve_local_path(&self, category: StorageCategory, raw_filename: &str) -> Option<PathBuf> {
        let base_name = Path::new(raw_filename).file_name()?.to_str()?;
        if base_name.is_empty() || base_name == "." || base_name == ".." {
            return None;
        }
        let dir = self.local_category_dir(category);
        let candidate = dir.join(base_name);
        if candidate.parent() != Some(dir) {
            return None;
        }
        Some(candidate)
    }

    fn build_s3_key(&self, category: StorageCategory, raw_filename: &str) -> Option<String> {
        let s3 = self.s3.as_ref()?;
        let base_name = Path::new(raw_filename).file_name()?.to_str()?;
        if base_name.is_empty() || base_name == "." || base_name == ".." {
            return None;
        }
        if s3.prefix.is_empty() {
            Some(format!("{}/{}", category.as_str(), base_name))
        } else {
            Some(format!("{}/{}/{}", s3.prefix, category.as_str(), base_name))
        }
    }

    pub async fn init(&self) -> anyhow::Result<()> {
        if self.s3.is_none() {
            tokio::fs::create_dir_all(&self.uploads_dir).await?;
            tokio::fs::create_dir_all(&self.logos_dir).await?;
            tokio::fs::create_dir_all(&self.avatars_dir).await?;
            tokio::fs::create_dir_all(&self.faces_dir).await?;
            tokio::fs::create_dir_all(&self.id_docs_dir).await?;
        }
        Ok(())
    }

    fn sign_s3_request(
        &self,
        cfg: &S3Config,
        method: &str,
        object_key: &str,
        body: Option<&[u8]>,
        content_type: Option<&str>,
    ) -> anyhow::Result<(String, BTreeMap<String, String>)> {
        let base = Url::parse(&cfg.endpoint)?;
        let encoded_key: String = object_key
            .split('/')
            .map(crate::validation::encode_uri_component)
            .collect::<Vec<_>>()
            .join("/");
        let encoded_bucket = crate::validation::encode_uri_component(&cfg.bucket);

        let request_url = if cfg.force_path_style {
            let base_path = base.path().trim_end_matches('/');
            Url::parse(&format!(
                "{}://{}{}{}/{}/{}",
                base.scheme(),
                base.host_str().unwrap_or_default(),
                base.port().map(|p| format!(":{}", p)).unwrap_or_default(),
                base_path,
                encoded_bucket,
                encoded_key
            ))?
        } else {
            let host = format!(
                "{}.{}",
                cfg.bucket,
                base.host_str().unwrap_or_default()
            );
            Url::parse(&format!(
                "{}://{}{}/{}",
                base.scheme(),
                host,
                base.port().map(|p| format!(":{}", p)).unwrap_or_default(),
                encoded_key
            ))?
        };

        let now = Utc::now();
        let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
        let date_stamp = now.format("%Y%m%d").to_string();
        let payload_hash = sha256_hex(body.unwrap_or(&[]));

        let mut headers_to_sign = BTreeMap::new();
        let host_header = match request_url.port() {
            Some(p) => format!("{}:{}", request_url.host_str().unwrap_or_default(), p),
            None => request_url.host_str().unwrap_or_default().to_string(),
        };
        headers_to_sign.insert("host".to_string(), host_header);
        headers_to_sign.insert("x-amz-content-sha256".to_string(), payload_hash.clone());
        headers_to_sign.insert("x-amz-date".to_string(), amz_date.clone());
        if let Some(ct) = content_type {
            if method == "PUT" {
                headers_to_sign.insert("content-type".to_string(), ct.to_string());
            }
        }

        let canonical_headers: String = headers_to_sign
            .iter()
            .map(|(k, v)| format!("{}:{}\n", k, v.trim()))
            .collect();
        let signed_headers: String = headers_to_sign
            .keys()
            .cloned()
            .collect::<Vec<_>>()
            .join(";");

        let canonical_request = format!(
            "{}\n{}\n{}\n{}\n{}\n{}",
            method,
            request_url.path(),
            request_url.query().unwrap_or(""),
            canonical_headers,
            signed_headers,
            payload_hash
        );

        let credential_scope = format!("{}/{}/s3/aws4_request", date_stamp, cfg.region);
        let string_to_sign = format!(
            "AWS4-HMAC-SHA256\n{}\n{}\n{}",
            amz_date,
            credential_scope,
            sha256_hex(canonical_request.as_bytes())
        );

        let k_secret = format!("AWS4{}", cfg.secret_access_key);
        let k_date = hmac_sha256_raw(k_secret.as_bytes(), date_stamp.as_bytes());
        let k_region = hmac_sha256_raw(&k_date, cfg.region.as_bytes());
        let k_service = hmac_sha256_raw(&k_region, b"s3");
        let k_signing = hmac_sha256_raw(&k_service, b"aws4_request");
        let sig = hex::encode(hmac_sha256_raw(&k_signing, string_to_sign.as_bytes()));

        let auth = format!(
            "AWS4-HMAC-SHA256 Credential={}/{}, SignedHeaders={}, Signature={}",
            cfg.access_key_id, credential_scope, signed_headers, sig
        );

        let mut all_headers = headers_to_sign;
        all_headers.insert("Authorization".to_string(), auth);
        Ok((request_url.to_string(), all_headers))
    }

    pub async fn put_stored_file(
        &self,
        category: StorageCategory,
        filename: &str,
        data: &[u8],
    ) -> anyhow::Result<()> {
        let encrypted = encrypt_storage_buffer(data, DEFAULT_FILE_CHUNK_SIZE);
        if let Some(cfg) = &self.s3 {
            let key = self
                .build_s3_key(category, filename)
                .ok_or_else(|| anyhow::anyhow!("Invalid storage filename"))?;
            let (url, headers) =
                self.sign_s3_request(cfg, "PUT", &key, Some(&encrypted), Some("application/octet-stream"))?;
            let mut req = self.http.put(url).body(encrypted);
            for (k, v) in headers {
                req = req.header(&k, v);
            }
            let resp = req.send().await?;
            if !resp.status().is_success() {
                anyhow::bail!("Object storage upload failed ({})", resp.status());
            }
            return Ok(());
        }

        let resolved = self
            .resolve_local_path(category, filename)
            .ok_or_else(|| anyhow::anyhow!("Invalid storage path"))?;
        if let Some(parent) = resolved.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let tmp_path = resolved.with_file_name(format!(
            "{}.{}.tmp",
            resolved.file_name().unwrap_or_default().to_string_lossy(),
            random_hex(6)
        ));
        tokio::fs::write(&tmp_path, &encrypted).await?;
        tokio::fs::rename(&tmp_path, &resolved).await?;
        Ok(())
    }

    pub async fn delete_stored_file(&self, category: StorageCategory, filename: &str) -> bool {
        if let Some(cfg) = &self.s3 {
            let Some(key) = self.build_s3_key(category, filename) else {
                return false;
            };
            let Ok((url, headers)) = self.sign_s3_request(cfg, "DELETE", &key, None, None) else {
                return false;
            };
            let mut req = self.http.delete(url);
            for (k, v) in headers {
                req = req.header(&k, v);
            }
            if let Ok(resp) = req.send().await {
                return resp.status().is_success() || resp.status() == StatusCode::NOT_FOUND;
            }
            return false;
        }

        let Some(resolved) = self.resolve_local_path(category, filename) else {
            return false;
        };
        tokio::fs::remove_file(&resolved).await.is_ok()
    }

    pub async fn read_stored_file_buffer(
        &self,
        category: StorageCategory,
        raw_filename: &str,
    ) -> Option<Vec<u8>> {
        if let Some(cfg) = &self.s3 {
            let key = self.build_s3_key(category, raw_filename)?;
            let (url, headers) = self.sign_s3_request(cfg, "GET", &key, None, None).ok()?;
            let mut req = self.http.get(url);
            for (k, v) in headers {
                req = req.header(&k, v);
            }
            let resp = req.send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let raw = resp.bytes().await.ok()?;
            return decrypt_storage_buffer(&raw).ok();
        }

        let resolved = self.resolve_local_path(category, raw_filename)?;
        let raw = tokio::fs::read(&resolved).await.ok()?;
        decrypt_storage_buffer(&raw).ok()
    }

    pub async fn send_stored_file(
        &self,
        category: StorageCategory,
        raw_filename: &str,
        req_headers: &HeaderMap,
        content_type: Option<&str>,
        cache_control: Option<&str>,
        extra_headers: &[(&str, &str)],
    ) -> Option<Response> {
        let range_header = req_headers
            .get(header::RANGE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);

        let inferred_ct = content_type
            .map(str::to_string)
            .unwrap_or_else(|| {
                mime_guess::from_path(raw_filename)
                    .first_or_octet_stream()
                    .to_string()
            });

        if let Some(cfg) = &self.s3 {
            let key = self.build_s3_key(category, raw_filename)?;
            let (url, headers) = self.sign_s3_request(cfg, "GET", &key, None, None).ok()?;
            let mut req = self.http.get(url);
            for (k, v) in headers {
                req = req.header(&k, v);
            }
            let resp = req.send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let raw = resp.bytes().await.ok()?;
            return build_decrypted_buffer_response(
                &raw,
                range_header.as_deref(),
                &inferred_ct,
                cache_control,
                extra_headers,
            );
        }

        let resolved = self.resolve_local_path(category, raw_filename)?;
        let meta = tokio::fs::metadata(&resolved).await.ok()?;
        if !meta.is_file() {
            return None;
        }
        let file_len = meta.len() as usize;
        let mut file = tokio::fs::File::open(&resolved).await.ok()?;

        if file_len < FILE_HEADER_BYTES {
            let mut buf = Vec::with_capacity(file_len);
            file.read_to_end(&mut buf).await.ok()?;
            return build_plain_bytes_response(
                Bytes::from(buf),
                range_header.as_deref(),
                &inferred_ct,
                cache_control,
                extra_headers,
            );
        }

        let mut hdr_buf = [0u8; FILE_HEADER_BYTES];
        file.read_exact(&mut hdr_buf).await.ok()?;
        if !is_encrypted_file_magic(&hdr_buf) {
            let mut buf = Vec::with_capacity(file_len);
            buf.extend_from_slice(&hdr_buf);
            file.read_to_end(&mut buf).await.ok()?;
            return build_plain_bytes_response(
                Bytes::from(buf),
                range_header.as_deref(),
                &inferred_ct,
                cache_control,
                extra_headers,
            );
        }

        let header = parse_encrypted_file_header(&hdr_buf).ok()?;
        if file_len != header.expected_encrypted_size {
            return None;
        }

        let range = parse_single_byte_range(range_header.as_deref(), header.plaintext_length);
        if matches!(range, ByteRange::Unsatisfiable) {
            let mut resp = Response::new(Body::empty());
            *resp.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
            resp.headers_mut().insert(
                header::CONTENT_RANGE,
                HeaderValue::from_str(&format!("bytes */{}", header.plaintext_length)).ok()?,
            );
            return Some(resp);
        }

        let (start_byte, end_byte, is_partial) = match range {
            ByteRange::Range { start, end } => (start, end, true),
            _ => (0, header.plaintext_length.saturating_sub(1), false),
        };

        let out_len = if header.plaintext_length == 0 {
            0
        } else {
            end_byte - start_byte + 1
        };

        let body = if header.plaintext_length == 0 {
            Body::empty()
        } else {
            let first_chunk = start_byte / header.chunk_size;
            let last_chunk = end_byte / header.chunk_size;
            let stream = async_stream_chunks(
                file,
                header.clone(),
                first_chunk,
                last_chunk,
                start_byte,
                end_byte,
            );
            Body::from_stream(stream)
        };

        let mut resp = Response::new(body);
        *resp.status_mut() = if is_partial {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        };
        apply_headers(
            resp.headers_mut(),
            &inferred_ct,
            cache_control,
            extra_headers,
            out_len,
            if is_partial {
                Some((start_byte, end_byte, header.plaintext_length))
            } else {
                None
            },
        );
        Some(resp)
    }

    pub async fn migrate_local_storage_to_encrypted(&self) -> usize {
        if self.s3.is_some() {
            return 0;
        }
        let dirs = [
            &self.uploads_dir,
            &self.logos_dir,
            &self.avatars_dir,
            &self.faces_dir,
            &self.id_docs_dir,
        ];
        let mut migrated = 0usize;
        for dir in dirs {
            let Ok(mut entries) = tokio::fs::read_dir(dir).await else {
                continue;
            };
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("tmp") {
                    continue;
                }
                let Ok(meta) = entry.metadata().await else {
                    continue;
                };
                if !meta.is_file() {
                    continue;
                }
                let Ok(mut f) = tokio::fs::File::open(&path).await else {
                    continue;
                };
                let mut magic = [0u8; 4];
                if f.read_exact(&mut magic).await.is_ok() && is_encrypted_file_magic(&magic) {
                    continue;
                }
                drop(f);
                if let Ok(plain) = tokio::fs::read(&path).await {
                    let encrypted = encrypt_storage_buffer(&plain, DEFAULT_FILE_CHUNK_SIZE);
                    let tmp = path.with_file_name(format!(
                        "{}.{}.tmp",
                        path.file_name().unwrap_or_default().to_string_lossy(),
                        random_hex(6)
                    ));
                    if tokio::fs::write(&tmp, &encrypted).await.is_ok()
                        && tokio::fs::rename(&tmp, &path).await.is_ok()
                    {
                        migrated += 1;
                    }
                }
            }
        }
        migrated
    }
}

enum ByteRange {
    None,
    Unsatisfiable,
    Range { start: usize, end: usize },
}

fn parse_single_byte_range(range_header: Option<&str>, total_length: usize) -> ByteRange {
    let Some(raw) = range_header.map(str::trim).filter(|s| !s.is_empty()) else {
        return ByteRange::None;
    };
    if !raw.to_ascii_lowercase().starts_with("bytes=") {
        return ByteRange::None;
    }
    let spec = raw[6..].split(',').next().unwrap_or("").trim();
    let Some((start_str, end_str)) = spec.split_once('-') else {
        return ByteRange::Unsatisfiable;
    };
    if total_length == 0 {
        return ByteRange::Unsatisfiable;
    }
    let start_trim = start_str.trim();
    let end_trim = end_str.trim();

    if start_trim.is_empty() {
        let Ok(suffix_len) = end_trim.parse::<usize>() else {
            return ByteRange::Unsatisfiable;
        };
        if suffix_len == 0 {
            return ByteRange::Unsatisfiable;
        }
        let start = total_length.saturating_sub(suffix_len);
        return ByteRange::Range {
            start,
            end: total_length - 1,
        };
    }

    let Ok(start) = start_trim.parse::<usize>() else {
        return ByteRange::Unsatisfiable;
    };
    if start >= total_length {
        return ByteRange::Unsatisfiable;
    }
    let end = if end_trim.is_empty() {
        total_length - 1
    } else {
        let Ok(parsed_end) = end_trim.parse::<usize>() else {
            return ByteRange::Unsatisfiable;
        };
        if parsed_end < start {
            return ByteRange::Unsatisfiable;
        }
        parsed_end.min(total_length - 1)
    };
    ByteRange::Range { start, end }
}

fn async_stream_chunks(
    file: tokio::fs::File,
    header: crate::crypto::EncryptedFileHeader,
    first_chunk: usize,
    last_chunk: usize,
    start_byte: usize,
    end_byte: usize,
) -> impl futures_util::Stream<Item = Result<Bytes, std::io::Error>> + Send {
    futures_util::stream::unfold((file, first_chunk), move |(mut file, chunk_idx)| {
        let header = header.clone();
        async move {
            if chunk_idx > last_chunk {
                return None;
            }
            let span = get_encrypted_chunk_disk_span(&header, chunk_idx);
            if file
                .seek(std::io::SeekFrom::Start(span.disk_offset as u64))
                .await
                .is_err()
            {
                return Some((
                    Err(std::io::Error::new(
                        std::io::ErrorKind::UnexpectedEof,
                        "Seek failed",
                    )),
                    (file, last_chunk + 1),
                ));
            }
            let mut frame = vec![0u8; span.frame_len];
            if file.read_exact(&mut frame).await.is_err() {
                return Some((
                    Err(std::io::Error::new(
                        std::io::ErrorKind::UnexpectedEof,
                        "Read encrypted chunk failed",
                    )),
                    (file, last_chunk + 1),
                ));
            }
            let Ok(plain) = decrypt_storage_chunk(&frame, &header.raw_header, chunk_idx) else {
                return Some((
                    Err(std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        "Decryption failed",
                    )),
                    (file, last_chunk + 1),
                ));
            };
            let chunk_start = chunk_idx * header.chunk_size;
            let slice_start = if chunk_idx == first_chunk {
                start_byte - chunk_start
            } else {
                0
            };
            let slice_end = if chunk_idx == last_chunk {
                end_byte - chunk_start + 1
            } else {
                plain.len()
            };
            let out = Bytes::copy_from_slice(&plain[slice_start..slice_end]);
            Some((Ok(out), (file, chunk_idx + 1)))
        }
    })
    .boxed()
}

fn build_plain_bytes_response(
    buf: Bytes,
    range_header: Option<&str>,
    content_type: &str,
    cache_control: Option<&str>,
    extra_headers: &[(&str, &str)],
) -> Option<Response> {
    let total = buf.len();
    match parse_single_byte_range(range_header, total) {
        ByteRange::Unsatisfiable => {
            let mut resp = Response::new(Body::empty());
            *resp.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;
            resp.headers_mut().insert(
                header::CONTENT_RANGE,
                HeaderValue::from_str(&format!("bytes */{}", total)).ok()?,
            );
            Some(resp)
        }
        ByteRange::Range { start, end } => {
            let slice = buf.slice(start..=end);
            let len = slice.len();
            let mut resp = Response::new(Body::from(slice));
            *resp.status_mut() = StatusCode::PARTIAL_CONTENT;
            apply_headers(
                resp.headers_mut(),
                content_type,
                cache_control,
                extra_headers,
                len,
                Some((start, end, total)),
            );
            Some(resp)
        }
        ByteRange::None => {
            let mut resp = Response::new(Body::from(buf));
            *resp.status_mut() = StatusCode::OK;
            apply_headers(
                resp.headers_mut(),
                content_type,
                cache_control,
                extra_headers,
                total,
                None,
            );
            Some(resp)
        }
    }
}

fn build_decrypted_buffer_response(
    raw: &[u8],
    range_header: Option<&str>,
    content_type: &str,
    cache_control: Option<&str>,
    extra_headers: &[(&str, &str)],
) -> Option<Response> {
    let plain = decrypt_storage_buffer(raw).ok()?;
    build_plain_bytes_response(
        Bytes::from(plain),
        range_header,
        content_type,
        cache_control,
        extra_headers,
    )
}

fn apply_headers(
    headers: &mut HeaderMap,
    content_type: &str,
    cache_control: Option<&str>,
    extra_headers: &[(&str, &str)],
    content_length: usize,
    content_range: Option<(usize, usize, usize)>,
) {
    if let Ok(v) = HeaderValue::from_str(content_type) {
        headers.insert(header::CONTENT_TYPE, v);
    }
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    if let Ok(v) = HeaderValue::from_str(&content_length.to_string()) {
        headers.insert(header::CONTENT_LENGTH, v);
    }
    if let Some((start, end, total)) = content_range {
        if let Ok(v) = HeaderValue::from_str(&format!("bytes {}-{}/{}", start, end, total)) {
            headers.insert(header::CONTENT_RANGE, v);
        }
    }
    if let Some(cc) = cache_control {
        if let Ok(v) = HeaderValue::from_str(cc) {
            headers.insert(header::CACHE_CONTROL, v);
        }
    }
    for (k, v) in extra_headers {
        if let (Ok(name), Ok(val)) = (
            header::HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(v),
        ) {
            headers.insert(name, val);
        }
    }
}
