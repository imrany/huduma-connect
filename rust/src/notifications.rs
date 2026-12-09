use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes128Gcm, Nonce,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::Utc;
use hkdf::Hkdf;
use lettre::{
    message::{MultiPart, SinglePart},
    transport::smtp::authentication::Credentials,
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};
use once_cell::sync::Lazy;
use p256::{
    ecdh::EphemeralSecret,
    ecdsa::{signature::Signer, Signature, SigningKey},
    elliptic_curve::sec1::ToEncodedPoint,
    PublicKey, SecretKey,
};
use rand::RngCore;
use reqwest::Client;
use serde::Serialize;
use sha2::Sha256;
use std::collections::HashMap;
use std::sync::RwLock;
use std::time::Duration;
use url::Url;

use crate::crypto::{decrypt_text, encrypt_text};
use crate::db::{helpers::build_in_clause_i64, Database, DbVal};

const UNREADABLE_ENCRYPTED_MARKER: &str = "[Encrypted text unavailable]";

#[derive(Default)]
struct CachedPushState {
    initialized: bool,
    public_key: String,
    signature: String,
}

static PUSH_CACHE: Lazy<RwLock<CachedPushState>> =
    Lazy::new(|| RwLock::new(CachedPushState::default()));

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebPushAdminStatus {
    pub vapid_keys_configured: bool,
    pub vapid_key_source: String,
    pub vapid_public_key_preview: String,
}

struct EmailSettings {
    host: String,
    port: u16,
    user: String,
    pass: String,
    from: String,
    secure: bool,
    enabled: bool,
}

struct WebPushSettings {
    enabled: bool,
    subject: String,
    public_key: String,
    private_key: String,
    has_env_push: bool,
}

pub fn reset_notification_transporter() {
    if let Ok(mut guard) = PUSH_CACHE.write() {
        guard.initialized = false;
        guard.public_key.clear();
        guard.signature.clear();
    }
}

pub fn is_valid_vapid_subject(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return false;
    }
    if let Some(email) = trimmed.strip_prefix("mailto:") {
        return crate::validation::is_valid_email(email.trim());
    }
    if trimmed.starts_with("https://") {
        if let Ok(u) = Url::parse(trimmed) {
            return u.scheme() == "https" && u.host_str().is_some_and(|h| !h.is_empty());
        }
    }
    false
}

fn env_str(k: &str) -> String {
    std::env::var(k)
        .ok()
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

fn cfg_str(cfg: &HashMap<String, String>, k: &str) -> String {
    cfg.get(k).map(|s| s.trim().to_string()).unwrap_or_default()
}

async fn get_email_settings(db: &Database) -> EmailSettings {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let host = {
        let c = cfg_str(&cfg, "smtp_host");
        if c.is_empty() { env_str("SMTP_HOST") } else { c }
    };
    let port_raw = {
        let c = cfg_str(&cfg, "smtp_port");
        if c.is_empty() { env_str("SMTP_PORT") } else { c }
    };
    let port = port_raw.parse::<u16>().unwrap_or(587);
    let user = {
        let c = cfg_str(&cfg, "smtp_user");
        if c.is_empty() { env_str("SMTP_USER") } else { c }
    };
    let dec_pass = decrypt_text(&cfg_str(&cfg, "smtp_pass"));
    let pass = if !dec_pass.is_empty()
        && dec_pass != UNREADABLE_ENCRYPTED_MARKER
        && !dec_pass.starts_with("enc:v1:")
    {
        dec_pass.trim().to_string()
    } else {
        env_str("SMTP_PASS")
    };
    let from = {
        let c = cfg_str(&cfg, "smtp_from");
        if !c.is_empty() {
            c
        } else {
            let e = env_str("SMTP_FROM");
            if !e.is_empty() {
                e
            } else if !user.is_empty() {
                format!("Huduma Hub <{}>", user)
            } else {
                String::new()
            }
        }
    };
    let secure = match cfg.get("smtp_secure") {
        Some(v) => v.trim() == "true",
        None => port == 465,
    };
    let has_env_smtp = !env_str("SMTP_HOST").is_empty()
        && !env_str("SMTP_USER").is_empty()
        && !env_str("SMTP_PASS").is_empty();
    let enabled = match cfg.get("email_enabled") {
        Some(v) => v.trim() == "true",
        None => has_env_smtp,
    };
    EmailSettings {
        host,
        port,
        user,
        pass,
        from,
        secure,
        enabled,
    }
}

pub async fn is_email_configured(db: &Database) -> bool {
    let s = get_email_settings(db).await;
    s.enabled && !s.host.is_empty() && !s.user.is_empty() && !s.pass.is_empty()
}

pub async fn send_email_notification(
    db: &Database,
    to: &str,
    subject: &str,
    text: &str,
    html: &str,
) -> bool {
    let s = get_email_settings(db).await;
    if !s.enabled || s.host.is_empty() || s.user.is_empty() || s.pass.is_empty() {
        return false;
    }

    let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let from_mb = match s.from.parse() {
        Ok(m) => m,
        Err(_) => match s.user.parse() {
            Ok(m) => m,
            Err(_) => return false,
        },
    };
    let Ok(to_mb) = to.trim().parse() else {
        return false;
    };

    let Ok(email) = Message::builder()
        .from(from_mb)
        .to(to_mb)
        .subject(subject)
        .multipart(
            MultiPart::alternative()
                .singlepart(SinglePart::plain(text.to_string()))
                .singlepart(SinglePart::html(html.to_string())),
        )
    else {
        return false;
    };

    let creds = Credentials::new(s.user.clone(), s.pass.clone());
    let mailer_res = if s.secure {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&s.host)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&s.host)
    };

    let Ok(builder) = mailer_res else {
        let _ = log_email(db, to, subject, text, "failed", &now).await;
        return false;
    };

    let mailer = builder
        .port(s.port)
        .credentials(creds)
        .timeout(Some(Duration::from_secs(15)))
        .build();

    match mailer.send(email).await {
        Ok(_) => {
            let preview: String = text.chars().take(220).collect();
            let _ = log_email(db, to, subject, &preview, "delivered", &now).await;
            true
        }
        Err(err) => {
            let snippet: String = text.chars().take(160).collect();
            let preview = format!("{} ({})", snippet, err);
            let _ = log_email(db, to, subject, &preview, "failed", &now).await;
            false
        }
    }
}

async fn log_email(
    db: &Database,
    to: &str,
    subject: &str,
    preview: &str,
    status: &str,
    created_at: &str,
) -> anyhow::Result<()> {
    db.execute(
        "INSERT INTO email_logs (recipient_email, subject, body_preview, status, preview_url, created_at) VALUES ($1,$2,$3,$4,NULL,$5)",
        &[
            DbVal::Text(to.to_string()),
            DbVal::Text(subject.to_string()),
            DbVal::Text(preview.to_string()),
            DbVal::Text(status.to_string()),
            DbVal::Text(created_at.to_string()),
        ],
    )
    .await?;
    Ok(())
}

async fn get_web_push_settings(db: &Database) -> WebPushSettings {
    let cfg = db.get_app_config_map().await.unwrap_or_default();
    let env_pub = env_str("VAPID_PUBLIC_KEY");
    let env_priv = env_str("VAPID_PRIVATE_KEY");
    let has_env_push = !env_pub.is_empty() && !env_priv.is_empty();
    let enabled = match cfg.get("webpush_enabled") {
        Some(v) => v.trim() == "true",
        None => has_env_push,
    };
    let subject = {
        let c = cfg_str(&cfg, "vapid_subject");
        if c.is_empty() { env_str("VAPID_SUBJECT") } else { c }
    };
    let public_key = if !env_pub.is_empty() {
        env_pub
    } else {
        cfg_str(&cfg, "vapid_public_key")
    };
    let dec_priv = decrypt_text(&cfg_str(&cfg, "vapid_private_key"));
    let valid_stored_priv = if !dec_priv.is_empty()
        && dec_priv != UNREADABLE_ENCRYPTED_MARKER
        && !dec_priv.starts_with("enc:v1:")
    {
        dec_priv.trim().to_string()
    } else {
        String::new()
    };
    let private_key = if !env_priv.is_empty() {
        env_priv
    } else {
        valid_stored_priv
    };

    WebPushSettings {
        enabled,
        subject,
        public_key,
        private_key,
        has_env_push,
    }
}

pub async fn is_web_push_configured(db: &Database) -> bool {
    let wp = get_web_push_settings(db).await;
    if !wp.enabled {
        return false;
    }
    if is_valid_vapid_subject(&wp.subject) {
        return true;
    }
    wp.has_env_push && wp.subject.is_empty()
}

pub async fn get_web_push_admin_status(db: &Database) -> WebPushAdminStatus {
    let wp = get_web_push_settings(db).await;
    let preview = |k: &str| {
        if k.len() > 18 {
            format!("{}…{}", &k[..10], &k[k.len() - 6..])
        } else {
            k.to_string()
        }
    };
    if wp.has_env_push {
        return WebPushAdminStatus {
            vapid_keys_configured: true,
            vapid_key_source: "env".into(),
            vapid_public_key_preview: preview(&wp.public_key),
        };
    }
    if !wp.public_key.is_empty() && !wp.private_key.is_empty() {
        return WebPushAdminStatus {
            vapid_keys_configured: true,
            vapid_key_source: "generated".into(),
            vapid_public_key_preview: preview(&wp.public_key),
        };
    }
    WebPushAdminStatus {
        vapid_keys_configured: false,
        vapid_key_source: "none".into(),
        vapid_public_key_preview: String::new(),
    }
}

fn generate_vapid_keypair() -> (String, String) {
    let sk = SecretKey::random(&mut rand::rngs::OsRng);
    let pk_bytes = sk.public_key().to_encoded_point(false);
    let pub_b64 = URL_SAFE_NO_PAD.encode(pk_bytes.as_bytes());
    let priv_b64 = URL_SAFE_NO_PAD.encode(sk.to_bytes());
    (pub_b64, priv_b64)
}

fn parse_vapid_keys(pub_b64: &str, priv_b64: &str) -> Option<(SigningKey, String)> {
    let priv_raw = URL_SAFE_NO_PAD.decode(priv_b64.trim_end_matches('=')).ok()?;
    let sk = SecretKey::from_slice(&priv_raw).ok()?;
    let pub_raw = URL_SAFE_NO_PAD.decode(pub_b64.trim_end_matches('=')).ok()?;
    let _pk = PublicKey::from_sec1_bytes(&pub_raw).ok()?;
    let signing = SigningKey::from(sk);
    Some((signing, URL_SAFE_NO_PAD.encode(pub_raw)))
}

pub async fn init_web_push(db: &Database) -> Option<String> {
    if !is_web_push_configured(db).await {
        reset_notification_transporter();
        return None;
    }
    let wp = get_web_push_settings(db).await;
    let subject = if is_valid_vapid_subject(&wp.subject) {
        wp.subject.clone()
    } else {
        "mailto:support@hudumacentre.go.ke".to_string()
    };

    let mut pub_k = wp.public_key.clone();
    let mut priv_k = wp.private_key.clone();

    if pub_k.is_empty() || priv_k.is_empty() {
        let (gp, gs) = generate_vapid_keypair();
        pub_k = gp;
        priv_k = gs;
        let _ = db.set_app_config_value("vapid_public_key", &pub_k).await;
        let _ = db
            .set_app_config_value("vapid_private_key", &encrypt_text(&priv_k))
            .await;
    }

    if parse_vapid_keys(&pub_k, &priv_k).is_none() {
        if wp.has_env_push {
            reset_notification_transporter();
            return None;
        }
        let (gp, gs) = generate_vapid_keypair();
        pub_k = gp;
        priv_k = gs;
        let _ = db.set_app_config_value("vapid_public_key", &pub_k).await;
        let _ = db
            .set_app_config_value("vapid_private_key", &encrypt_text(&priv_k))
            .await;
        parse_vapid_keys(&pub_k, &priv_k)?;
    }

    let sig = format!("{}|{}", subject, pub_k);
    if let Ok(mut guard) = PUSH_CACHE.write() {
        guard.initialized = true;
        guard.public_key = pub_k.clone();
        guard.signature = sig;
    }
    Some(pub_k)
}

fn build_vapid_jwt(signing_key: &SigningKey, audience: &str, subject: &str) -> Option<String> {
    let header_json = serde_json::json!({ "typ": "JWT", "alg": "ES256" });
    let exp = Utc::now().timestamp() + 12 * 3600;
    let claims_json = serde_json::json!({
        "aud": audience,
        "exp": exp,
        "sub": subject,
    });
    let h_b64 = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&header_json).ok()?);
    let c_b64 = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&claims_json).ok()?);
    let unsigned = format!("{}.{}", h_b64, c_b64);
    let sig: Signature = signing_key.sign(unsigned.as_bytes());
    let s_b64 = URL_SAFE_NO_PAD.encode(sig.to_bytes());
    Some(format!("{}.{}", unsigned, s_b64))
}

fn encrypt_web_push_aes128gcm(
    payload: &[u8],
    sub_p256dh_b64: &str,
    sub_auth_b64: &str,
) -> Option<Vec<u8>> {
    let ua_pub_raw = URL_SAFE_NO_PAD
        .decode(sub_p256dh_b64.trim_end_matches('='))
        .ok()?;
    let ua_pub = PublicKey::from_sec1_bytes(&ua_pub_raw).ok()?;
    let ua_pub_point = ua_pub.to_encoded_point(false);
    let ua_pub_bytes = ua_pub_point.as_bytes();
    if ua_pub_bytes.len() != 65 {
        return None;
    }

    let auth_secret = URL_SAFE_NO_PAD
        .decode(sub_auth_b64.trim_end_matches('='))
        .ok()?;
    if auth_secret.len() != 16 {
        return None;
    }

    let as_secret = EphemeralSecret::random(&mut rand::rngs::OsRng);
    let as_pub_point = as_secret.public_key().to_encoded_point(false);
    let as_pub_bytes = as_pub_point.as_bytes();
    if as_pub_bytes.len() != 65 {
        return None;
    }

    let shared = as_secret.diffie_hellman(&ua_pub);

    // RFC 8291 Section 3.3: IKM = HKDF(salt=auth_secret, IKM=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, L=32)
    let mut key_info = Vec::with_capacity(14 + 65 + 65);
    key_info.extend_from_slice(b"WebPush: info\0");
    key_info.extend_from_slice(ua_pub_bytes);
    key_info.extend_from_slice(as_pub_bytes);

    let hk_auth = Hkdf::<Sha256>::new(Some(&auth_secret), shared.raw_secret_bytes());
    let mut ikm = [0u8; 32];
    hk_auth.expand(&key_info, &mut ikm).ok()?;

    let mut salt = [0u8; 16];
    rand::rngs::OsRng.fill_bytes(&mut salt);

    let hk_cek = Hkdf::<Sha256>::new(Some(&salt), &ikm);
    let mut cek = [0u8; 16];
    let mut nonce_bytes = [0u8; 12];
    hk_cek.expand(b"Content-Encoding: aes128gcm\0", &mut cek).ok()?;
    hk_cek.expand(b"Content-Encoding: nonce\0", &mut nonce_bytes).ok()?;

    let mut padded = Vec::with_capacity(payload.len() + 1);
    padded.extend_from_slice(payload);
    padded.push(0x02); // final record delimiter

    let cipher = Aes128Gcm::new_from_slice(&cek).ok()?;
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), padded.as_slice())
        .ok()?;

    let rs: u32 = 4096;
    let mut body = Vec::with_capacity(16 + 4 + 1 + 65 + ciphertext.len());
    body.extend_from_slice(&salt);
    body.extend_from_slice(&rs.to_be_bytes());
    body.push(65);
    body.extend_from_slice(as_pub_bytes);
    body.extend_from_slice(&ciphertext);
    Some(body)
}

pub async fn send_push_to_users(
    db: &Database,
    http: &Client,
    user_ids: &[i64],
    title: &str,
    body_text: &str,
    url_path: &str,
    channel_slug: Option<&str>,
) -> usize {
    if user_ids.is_empty() || !is_web_push_configured(db).await {
        return 0;
    }
    let Some(_) = init_web_push(db).await else {
        return 0;
    };
    let wp = get_web_push_settings(db).await;
    let Some((signing_key, vapid_pub_b64)) = parse_vapid_keys(&wp.public_key, &wp.private_key)
    else {
        return 0;
    };
    let subject = if is_valid_vapid_subject(&wp.subject) {
        wp.subject
    } else {
        "mailto:support@hudumacentre.go.ke".to_string()
    };

    let (ph, vals) = build_in_clause_i64(user_ids, 1);
    let sql = format!(
        "SELECT id, push_notifications FROM users WHERE id IN ({})",
        ph
    );
    let Ok(urows) = db.query(&sql, &vals).await else {
        return 0;
    };
    let eligible: Vec<i64> = urows
        .into_iter()
        .filter(|r| r.get_bool("push_notifications"))
        .map(|r| r.get_i64("id"))
        .collect();
    if eligible.is_empty() {
        return 0;
    }

    let (sph, svals) = build_in_clause_i64(&eligible, 1);
    let ssql = format!(
        "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN ({})",
        sph
    );
    let Ok(subs) = db.query(&ssql, &svals).await else {
        return 0;
    };
    if subs.is_empty() {
        return 0;
    }

    let mut payload_val = serde_json::json!({
        "title": title,
        "body": body_text,
        "url": url_path,
    });
    if let Some(slug) = channel_slug {
        payload_val["channelSlug"] = serde_json::json!(slug);
    }
    let payload_bytes = serde_json::to_vec(&payload_val).unwrap_or_default();

    let mut sent_count = 0usize;
    for sub in subs {
        let sub_id = sub.get_i64("id");
        let endpoint = sub.get_string("endpoint");
        let p256dh = sub.get_string("p256dh");
        let auth = sub.get_string("auth");

        let Ok(parsed_url) = Url::parse(&endpoint) else {
            continue;
        };
        if parsed_url.scheme() != "https" {
            continue;
        }
        let origin = parsed_url.origin().ascii_serialization();
        let Some(jwt) = build_vapid_jwt(&signing_key, &origin, &subject) else {
            continue;
        };
        let Some(encrypted_body) = encrypt_web_push_aes128gcm(&payload_bytes, &p256dh, &auth)
        else {
            continue;
        };

        let auth_hdr = format!("vapid t={}, k={}", jwt, vapid_pub_b64);
        match http
            .post(&endpoint)
            .timeout(Duration::from_secs(12))
            .header("Content-Type", "application/octet-stream")
            .header("Content-Encoding", "aes128gcm")
            .header("TTL", "86400")
            .header("Urgency", "normal")
            .header("Authorization", auth_hdr)
            .body(encrypted_body)
            .send()
            .await
        {
            Ok(resp) => {
                let code = resp.status().as_u16();
                if (200..300).contains(&code) {
                    sent_count += 1;
                } else if code == 404 || code == 410 {
                    let _ = db
                        .execute(
                            "DELETE FROM push_subscriptions WHERE id = $1",
                            &[DbVal::Int(sub_id)],
                        )
                        .await;
                }
            }
            Err(_) => {}
        }
    }

    sent_count
}
