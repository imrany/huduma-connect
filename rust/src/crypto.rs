use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use once_cell::sync::Lazy;
use rand::RngCore;
use scrypt::{scrypt, Params as ScryptParams};
use sha2::{Digest, Sha256};
use std::sync::RwLock;
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;

pub const FILE_MAGIC: &[u8; 4] = b"HED1";
pub const FILE_VERSION_CHUNKED: u8 = 0x02;
pub const FILE_HEADER_BYTES: usize = 24;
pub const DEFAULT_FILE_CHUNK_SIZE: usize = 256 * 1024;
pub const MIN_FILE_CHUNK_SIZE: usize = 1024;
pub const MAX_FILE_CHUNK_SIZE: usize = 4 * 1024 * 1024;
pub const GCM_IV_BYTES: usize = 12;
pub const GCM_TAG_BYTES: usize = 16;
pub const CHUNK_OVERHEAD_BYTES: usize = GCM_IV_BYTES + GCM_TAG_BYTES;

pub const TEXT_PREFIX: &str = "enc:v1:";
const TEXT_AAD: &[u8] = b"huduma-text-v1";
const HKDF_SALT: &[u8] = b"huduma-at-rest-salt-v1";

#[derive(Clone)]
struct DerivedKeys {
    file_key: [u8; 32],
    text_key: [u8; 32],
    configured: bool,
}

static KEYS_STATE: Lazy<RwLock<DerivedKeys>> = Lazy::new(|| {
    let initial = std::env::var("ENCRYPTION_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    match initial {
        Some(secret) => RwLock::new(derive_subkeys(&secret, true)),
        None => {
            let mut rnd = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut rnd);
            RwLock::new(derive_subkeys(&hex::encode(rnd), false))
        }
    }
});

fn derive_subkeys(secret: &str, configured: bool) -> DerivedKeys {
    let hk = Hkdf::<Sha256>::new(Some(HKDF_SALT), secret.as_bytes());
    let mut file_key = [0u8; 32];
    let mut text_key = [0u8; 32];
    hk.expand(b"huduma-storage-file-v1", &mut file_key)
        .expect("32-byte HKDF expansion never fails");
    hk.expand(b"huduma-db-text-v1", &mut text_key)
        .expect("32-byte HKDF expansion never fails");
    DerivedKeys {
        file_key,
        text_key,
        configured,
    }
}

pub fn configure_encryption_master_secret(secret: &str) {
    let clean = secret.trim();
    if clean.is_empty() {
        return;
    }
    let next = derive_subkeys(clean, true);
    if let Ok(mut guard) = KEYS_STATE.write() {
        *guard = next;
    }
}

pub fn is_encryption_key_configured() -> bool {
    KEYS_STATE.read().map(|g| g.configured).unwrap_or(false)
}

pub fn is_encrypted_text_envelope(value: &str) -> bool {
    value.starts_with(TEXT_PREFIX)
}

pub fn encrypt_text(plaintext: &str) -> String {
    if plaintext.is_empty() {
        return String::new();
    }
    let text_key = KEYS_STATE.read().unwrap().text_key;
    let cipher = Aes256Gcm::new_from_slice(&text_key).expect("256-bit key");
    let mut iv = [0u8; GCM_IV_BYTES];
    rand::thread_rng().fill_bytes(&mut iv);
    let nonce = Nonce::from_slice(&iv);

    let mut out = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext.as_bytes(),
                aad: TEXT_AAD,
            },
        )
        .expect("AES-256-GCM encryption");

    // aes-gcm appends the 16-byte tag at the end of ciphertext
    let tag_start = out.len() - GCM_TAG_BYTES;
    let ct = &out[..tag_start];
    let tag = &out[tag_start..];
    let encoded = format!(
        "{}{}:{}:{}",
        TEXT_PREFIX,
        URL_SAFE_NO_PAD.encode(iv),
        URL_SAFE_NO_PAD.encode(tag),
        URL_SAFE_NO_PAD.encode(ct),
    );
    out.fill(0);
    encoded
}

pub fn decrypt_text(value: &str) -> String {
    if value.is_empty() || !value.starts_with(TEXT_PREFIX) {
        return value.to_string();
    }
    let rest = &value[TEXT_PREFIX.len()..];
    let mut parts = rest.splitn(3, ':');
    let (Some(iv_b64), Some(tag_b64), Some(ct_b64)) = (parts.next(), parts.next(), parts.next())
    else {
        return value.to_string();
    };

    let Ok(iv) = URL_SAFE_NO_PAD.decode(iv_b64.trim_end_matches('=')) else {
        return value.to_string();
    };
    let Ok(tag) = URL_SAFE_NO_PAD.decode(tag_b64.trim_end_matches('=')) else {
        return value.to_string();
    };
    let Ok(ct) = URL_SAFE_NO_PAD.decode(ct_b64.trim_end_matches('=')) else {
        return value.to_string();
    };
    if iv.len() != GCM_IV_BYTES || tag.len() != GCM_TAG_BYTES {
        return value.to_string();
    }

    let mut combined = Vec::with_capacity(ct.len() + tag.len());
    combined.extend_from_slice(&ct);
    combined.extend_from_slice(&tag);

    let text_key = KEYS_STATE.read().unwrap().text_key;
    let cipher = Aes256Gcm::new_from_slice(&text_key).expect("256-bit key");
    let nonce = Nonce::from_slice(&iv);
    match cipher.decrypt(
        nonce,
        Payload {
            msg: &combined,
            aad: TEXT_AAD,
        },
    ) {
        Ok(plain) => String::from_utf8(plain).unwrap_or_else(|_| "[Encrypted text unavailable]".into()),
        Err(_) => "[Encrypted text unavailable]".into(),
    }
}

#[derive(Clone, Debug)]
pub struct EncryptedFileHeader {
    pub chunk_size: usize,
    pub plaintext_length: usize,
    pub num_chunks: usize,
    pub expected_encrypted_size: usize,
    pub raw_header: [u8; FILE_HEADER_BYTES],
}

pub fn is_encrypted_file_magic(buf: &[u8]) -> bool {
    buf.len() >= 4 && &buf[..4] == FILE_MAGIC
}

pub fn build_encrypted_file_header(plaintext_length: usize, chunk_size: usize) -> [u8; FILE_HEADER_BYTES] {
    let mut header = [0u8; FILE_HEADER_BYTES];
    header[..4].copy_from_slice(FILE_MAGIC);
    header[4] = FILE_VERSION_CHUNKED;
    header[8..12].copy_from_slice(&(chunk_size as u32).to_be_bytes());
    header[12..20].copy_from_slice(&(plaintext_length as u64).to_be_bytes());
    header
}

pub fn parse_encrypted_file_header(header_buf: &[u8]) -> anyhow::Result<EncryptedFileHeader> {
    if header_buf.len() < FILE_HEADER_BYTES || !is_encrypted_file_magic(header_buf) {
        anyhow::bail!("Invalid encrypted file header");
    }
    let version = header_buf[4];
    if version != FILE_VERSION_CHUNKED {
        anyhow::bail!("Unsupported encrypted file version: {}", version);
    }
    let chunk_size = u32::from_be_bytes(header_buf[8..12].try_into()?) as usize;
    if !(MIN_FILE_CHUNK_SIZE..=MAX_FILE_CHUNK_SIZE).contains(&chunk_size) {
        anyhow::bail!("Invalid encrypted chunk size: {}", chunk_size);
    }
    let length_u64 = u64::from_be_bytes(header_buf[12..20].try_into()?);
    let plaintext_length = usize::try_from(length_u64)?;
    let num_chunks = if plaintext_length == 0 {
        0
    } else {
        plaintext_length.div_ceil(chunk_size)
    };
    let expected_encrypted_size =
        FILE_HEADER_BYTES + plaintext_length + num_chunks * CHUNK_OVERHEAD_BYTES;
    let mut raw_header = [0u8; FILE_HEADER_BYTES];
    raw_header.copy_from_slice(&header_buf[..FILE_HEADER_BYTES]);

    Ok(EncryptedFileHeader {
        chunk_size,
        plaintext_length,
        num_chunks,
        expected_encrypted_size,
        raw_header,
    })
}

fn make_chunk_aad(raw_header: &[u8; FILE_HEADER_BYTES], chunk_index: usize) -> [u8; FILE_HEADER_BYTES + 4] {
    let mut aad = [0u8; FILE_HEADER_BYTES + 4];
    aad[..FILE_HEADER_BYTES].copy_from_slice(raw_header);
    aad[FILE_HEADER_BYTES..].copy_from_slice(&(chunk_index as u32).to_be_bytes());
    aad
}

pub fn decrypt_storage_chunk(
    frame: &[u8],
    raw_header: &[u8; FILE_HEADER_BYTES],
    chunk_index: usize,
) -> anyhow::Result<Vec<u8>> {
    if frame.len() < CHUNK_OVERHEAD_BYTES {
        anyhow::bail!("Corrupted encrypted file chunk");
    }
    let iv = &frame[..GCM_IV_BYTES];
    let tag = &frame[GCM_IV_BYTES..CHUNK_OVERHEAD_BYTES];
    let ct = &frame[CHUNK_OVERHEAD_BYTES..];

    let mut combined = Vec::with_capacity(ct.len() + tag.len());
    combined.extend_from_slice(ct);
    combined.extend_from_slice(tag);

    let file_key = KEYS_STATE.read().unwrap().file_key;
    let cipher = Aes256Gcm::new_from_slice(&file_key).expect("256-bit key");
    let nonce = Nonce::from_slice(iv);
    let aad = make_chunk_aad(raw_header, chunk_index);
    cipher
        .decrypt(nonce, Payload { msg: &combined, aad: &aad })
        .map_err(|_| anyhow::anyhow!("Encrypted storage chunk authentication failed"))
}

pub fn encrypt_storage_buffer(plaintext: &[u8], chunk_size: usize) -> Vec<u8> {
    let raw_header = build_encrypted_file_header(plaintext.len(), chunk_size);
    if plaintext.is_empty() {
        return raw_header.to_vec();
    }
    let num_chunks = plaintext.len().div_ceil(chunk_size);
    let mut out =
        Vec::with_capacity(FILE_HEADER_BYTES + plaintext.len() + num_chunks * CHUNK_OVERHEAD_BYTES);
    out.extend_from_slice(&raw_header);

    let file_key = KEYS_STATE.read().unwrap().file_key;
    let cipher = Aes256Gcm::new_from_slice(&file_key).expect("256-bit key");

    for i in 0..num_chunks {
        let start = i * chunk_size;
        let end = (start + chunk_size).min(plaintext.len());
        let slice = &plaintext[start..end];
        let mut iv = [0u8; GCM_IV_BYTES];
        rand::thread_rng().fill_bytes(&mut iv);
        let nonce = Nonce::from_slice(&iv);
        let aad = make_chunk_aad(&raw_header, i);

        let encrypted = cipher
            .encrypt(nonce, Payload { msg: slice, aad: &aad })
            .expect("AES-256-GCM encryption");
        let ct_len = encrypted.len() - GCM_TAG_BYTES;
        out.extend_from_slice(&iv);
        out.extend_from_slice(&encrypted[ct_len..]);
        out.extend_from_slice(&encrypted[..ct_len]);
    }
    out
}

pub fn decrypt_storage_buffer(data: &[u8]) -> anyhow::Result<Vec<u8>> {
    if !is_encrypted_file_magic(data) {
        return Ok(data.to_vec());
    }
    let header = parse_encrypted_file_header(data)?;
    if data.len() != header.expected_encrypted_size {
        anyhow::bail!("Encrypted file length mismatch or truncation detected");
    }
    if header.plaintext_length == 0 {
        return Ok(Vec::new());
    }

    let mut out = Vec::with_capacity(header.plaintext_length);
    let mut read_offset = FILE_HEADER_BYTES;
    for i in 0..header.num_chunks {
        let plain_len = if i == header.num_chunks - 1 {
            header.plaintext_length - i * header.chunk_size
        } else {
            header.chunk_size
        };
        let frame_len = plain_len + CHUNK_OVERHEAD_BYTES;
        let decrypted = decrypt_storage_chunk(
            &data[read_offset..read_offset + frame_len],
            &header.raw_header,
            i,
        )?;
        out.extend_from_slice(&decrypted);
        read_offset += frame_len;
    }
    Ok(out)
}

pub struct EncryptedChunkSpan {
    pub disk_offset: usize,
    pub frame_len: usize,
    pub plain_len: usize,
}

pub fn get_encrypted_chunk_disk_span(
    header: &EncryptedFileHeader,
    chunk_index: usize,
) -> EncryptedChunkSpan {
    let plain_len = if chunk_index == header.num_chunks - 1 {
        header.plaintext_length - chunk_index * header.chunk_size
    } else {
        header.chunk_size
    };
    let frame_len = plain_len + CHUNK_OVERHEAD_BYTES;
    let disk_offset = FILE_HEADER_BYTES + chunk_index * (header.chunk_size + CHUNK_OVERHEAD_BYTES);
    EncryptedChunkSpan {
        disk_offset,
        frame_len,
        plain_len,
    }
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

pub fn hmac_sha256_raw(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut mac = <HmacSha256 as Mac>::new_from_slice(key).expect("HMAC key");
    mac.update(data);
    mac.finalize().into_bytes().into()
}

pub fn hmac_sha256_b64url(key: &[u8], data: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(hmac_sha256_raw(key, data))
}

pub fn constant_time_eq_str(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    ab.len() == bb.len() && bool::from(ab.ct_eq(bb))
}

pub fn random_hex(num_bytes: usize) -> String {
    let mut buf = vec![0u8; num_bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex::encode(buf)
}

pub fn random_b64url(num_bytes: usize) -> String {
    let mut buf = vec![0u8; num_bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    URL_SAFE_NO_PAD.encode(buf)
}

pub fn random_six_digit_code() -> String {
    const RANGE: u32 = 900_000;
    let limit = (u32::MAX / RANGE) * RANGE;
    let mut rng = rand::thread_rng();
    loop {
        let mut buf = [0u8; 4];
        rng.fill_bytes(&mut buf);
        let n = u32::from_be_bytes(buf);
        if n < limit {
            return format!("{:06}", 100_000 + (n % RANGE));
        }
    }
}

/// Node `crypto.scrypt` compatible defaults: N=16384 (log_n=14), r=8, p=1, dk_len=64
pub fn hash_password(password: &str) -> anyhow::Result<String> {
    let salt = random_hex(16);
    let params = ScryptParams::new(14, 8, 1, 64).map_err(|e| anyhow::anyhow!("{:?}", e))?;
    let mut derived = [0u8; 64];
    scrypt(password.as_bytes(), salt.as_bytes(), &params, &mut derived)
        .map_err(|e| anyhow::anyhow!("{:?}", e))?;
    Ok(format!("{}:{}", salt, hex::encode(derived)))
}

pub fn verify_password(password: &str, stored_hash: &str) -> bool {
    let Some((salt, key_hex)) = stored_hash.split_once(':') else {
        return false;
    };
    if salt.is_empty() || key_hex.is_empty() {
        return false;
    }
    let Ok(expected) = hex::decode(key_hex) else {
        return false;
    };
    let Ok(params) = ScryptParams::new(14, 8, 1, expected.len().clamp(16, 128)) else {
        return false;
    };
    let mut derived = vec![0u8; expected.len()];
    if scrypt(password.as_bytes(), salt.as_bytes(), &params, &mut derived).is_err() {
        return false;
    }
    bool::from(derived.ct_eq(&expected))
}

pub static DUMMY_PASSWORD_HASH: Lazy<String> = Lazy::new(|| {
    let params = ScryptParams::new(14, 8, 1, 64).unwrap();
    let mut derived = [0u8; 64];
    scrypt(
        b"__huduma_dummy_timing_pad__",
        b"huduma-dummy-salt-v1",
        &params,
        &mut derived,
    )
    .unwrap();
    format!("huduma-dummy-salt-v1:{}", hex::encode(derived))
});

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_encrypt_decrypt_roundtrip() {
        configure_encryption_master_secret("unit-test-secret-0123456789abcdef");
        let plain = "Citizen complaint with PII 0712345678 and Kiswahili chars ✓";
        let enc = encrypt_text(plain);
        assert!(enc.starts_with(TEXT_PREFIX));
        assert_ne!(enc, plain);
        assert_eq!(decrypt_text(&enc), plain);
    }

    #[test]
    fn storage_hed1_chunked_roundtrip() {
        configure_encryption_master_secret("unit-test-secret-0123456789abcdef");
        let mut payload = vec![0u8; 5120];
        for (i, b) in payload.iter_mut().enumerate() {
            *b = (i % 251) as u8;
        }
        let enc = encrypt_storage_buffer(&payload, 1024);
        assert!(is_encrypted_file_magic(&enc));
        let hdr = parse_encrypted_file_header(&enc).unwrap();
        assert_eq!(hdr.num_chunks, 5);
        assert_eq!(hdr.expected_encrypted_size, enc.len());
        let dec = decrypt_storage_buffer(&enc).unwrap();
        assert_eq!(dec, payload);

        // Verify span lookup matches chunk 2
        let span2 = get_encrypted_chunk_disk_span(&hdr, 2);
        let chunk2 = decrypt_storage_chunk(
            &enc[span2.disk_offset..span2.disk_offset + span2.frame_len],
            &hdr.raw_header,
            2,
        )
        .unwrap();
        assert_eq!(chunk2, &payload[2048..3072]);
    }

    #[test]
    fn scrypt_hash_verify_roundtrip() {
        let hash = hash_password("HudumaPass!2026").unwrap();
        assert!(verify_password("HudumaPass!2026", &hash));
        assert!(!verify_password("WrongPass!2026", &hash));
    }
}
