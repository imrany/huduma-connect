import crypto from 'crypto';
import {Transform} from 'stream';

const FILE_MAGIC = Buffer.from('HED1', 'ascii');
const FILE_VERSION_CHUNKED = 0x02;
export const FILE_HEADER_BYTES = 24;
export const DEFAULT_FILE_CHUNK_SIZE = 256 * 1024; // 256 KB chunks for streaming & O(1) Range seeks
const MIN_FILE_CHUNK_SIZE = 1024;
const MAX_FILE_CHUNK_SIZE = 4 * 1024 * 1024;
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const CHUNK_OVERHEAD_BYTES = GCM_IV_BYTES + GCM_TAG_BYTES;

const TEXT_PREFIX = 'enc:v1:';
const TEXT_AAD = Buffer.from('huduma-text-v1', 'ascii');
const HKDF_SALT = Buffer.from('huduma-at-rest-salt-v1', 'ascii');

let masterSecretSource =
  process.env.ENCRYPTION_KEY?.trim() || crypto.randomBytes(32).toString('hex');
let hasExplicitOrPersistentKey = Boolean(process.env.ENCRYPTION_KEY?.trim());
let fileKeyObj: crypto.KeyObject | null = null;
let textKeyObj: crypto.KeyObject | null = null;
let warnedUnreadableText = false;

function deriveSubKeys(secret: string): {
  fileKey: crypto.KeyObject;
  textKey: crypto.KeyObject;
} {
  const ikm = Buffer.from(secret, 'utf8');
  const fileRaw = Buffer.from(
    crypto.hkdfSync('sha256', ikm, HKDF_SALT, Buffer.from('huduma-storage-file-v1', 'ascii'), 32),
  );
  const textRaw = Buffer.from(
    crypto.hkdfSync('sha256', ikm, HKDF_SALT, Buffer.from('huduma-db-text-v1', 'ascii'), 32),
  );
  return {
    fileKey: crypto.createSecretKey(fileRaw),
    textKey: crypto.createSecretKey(textRaw),
  };
}

function ensureKeys(): {fileKey: crypto.KeyObject; textKey: crypto.KeyObject} {
  if (!fileKeyObj || !textKeyObj) {
    const derived = deriveSubKeys(masterSecretSource);
    fileKeyObj = derived.fileKey;
    textKeyObj = derived.textKey;
  }
  return {fileKey: fileKeyObj, textKey: textKeyObj};
}

export function configureEncryptionMasterSecret(secret: string): void {
  const clean = secret.trim();
  if (!clean) return;
  masterSecretSource = clean;
  hasExplicitOrPersistentKey = true;
  const derived = deriveSubKeys(clean);
  fileKeyObj = derived.fileKey;
  textKeyObj = derived.textKey;
}

export function isEncryptionKeyConfigured(): boolean {
  return hasExplicitOrPersistentKey;
}

export function isEncryptedTextEnvelope(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(TEXT_PREFIX);
}

export function encryptText(plaintext: string): string {
  if (!plaintext) return plaintext;
  const {textKey} = ensureKeys();
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', textKey, iv);
  cipher.setAAD(TEXT_AAD);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TEXT_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptText(value: string): string {
  if (!value || !value.startsWith(TEXT_PREFIX)) {
    return value;
  }
  const rest = value.slice(TEXT_PREFIX.length);
  const firstSep = rest.indexOf(':');
  const secondSep = firstSep === -1 ? -1 : rest.indexOf(':', firstSep + 1);
  if (firstSep === -1 || secondSep === -1) {
    return value;
  }

  try {
    const iv = Buffer.from(rest.slice(0, firstSep), 'base64url');
    const tag = Buffer.from(rest.slice(firstSep + 1, secondSep), 'base64url');
    const ciphertext = Buffer.from(rest.slice(secondSep + 1), 'base64url');
    if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
      return value;
    }

    const {textKey} = ensureKeys();
    const decipher = crypto.createDecipheriv('aes-256-gcm', textKey, iv);
    decipher.setAAD(TEXT_AAD);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    if (!warnedUnreadableText) {
      warnedUnreadableText = true;
      console.warn(
        'Warning: one or more encrypted text fields could not be decrypted with the active ENCRYPTION_KEY.',
      );
    }
    return '[Encrypted text unavailable]';
  }
}

export function encryptScopedSecret(
  plaintext: string,
  masterSecret: string,
  contextInfo = 'huduma-db-runtime-v1',
): string {
  const cleanSecret = masterSecret.trim();
  if (!cleanSecret) {
    throw new Error('Master encryption secret is required');
  }
  const keyRaw = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(cleanSecret, 'utf8'),
      HKDF_SALT,
      Buffer.from(contextInfo, 'ascii'),
      32,
    ),
  );
  const key = crypto.createSecretKey(keyRaw);
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const aad = Buffer.from(contextInfo, 'ascii');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TEXT_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptScopedSecret(
  envelope: string,
  masterSecret: string,
  contextInfo = 'huduma-db-runtime-v1',
): string | null {
  const cleanSecret = masterSecret.trim();
  if (!cleanSecret || !envelope || !envelope.startsWith(TEXT_PREFIX)) {
    return null;
  }
  const rest = envelope.slice(TEXT_PREFIX.length);
  const firstSep = rest.indexOf(':');
  const secondSep = firstSep === -1 ? -1 : rest.indexOf(':', firstSep + 1);
  if (firstSep === -1 || secondSep === -1) {
    return null;
  }
  try {
    const iv = Buffer.from(rest.slice(0, firstSep), 'base64url');
    const tag = Buffer.from(rest.slice(firstSep + 1, secondSep), 'base64url');
    const ciphertext = Buffer.from(rest.slice(secondSep + 1), 'base64url');
    if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
      return null;
    }
    const keyRaw = Buffer.from(
      crypto.hkdfSync(
        'sha256',
        Buffer.from(cleanSecret, 'utf8'),
        HKDF_SALT,
        Buffer.from(contextInfo, 'ascii'),
        32,
      ),
    );
    const key = crypto.createSecretKey(keyRaw);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(contextInfo, 'ascii'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export interface EncryptedFileHeader {
  chunkSize: number;
  plaintextLength: number;
  numChunks: number;
  expectedEncryptedSize: number;
  rawHeader: Buffer;
}

export function buildEncryptedFileHeader(
  plaintextLength: number,
  chunkSize = DEFAULT_FILE_CHUNK_SIZE,
): Buffer {
  const header = Buffer.alloc(FILE_HEADER_BYTES);
  FILE_MAGIC.copy(header, 0);
  header[4] = FILE_VERSION_CHUNKED;
  header.writeUInt32BE(chunkSize, 8);
  header.writeBigUInt64BE(BigInt(plaintextLength), 12);
  return header;
}

export function isEncryptedFileMagic(buf: Buffer): boolean {
  return buf.length >= 4 && buf.subarray(0, 4).equals(FILE_MAGIC);
}

export function parseEncryptedFileHeader(headerBuf: Buffer): EncryptedFileHeader {
  if (headerBuf.length < FILE_HEADER_BYTES || !isEncryptedFileMagic(headerBuf)) {
    throw new Error('Invalid encrypted file header');
  }
  const version = headerBuf[4];
  if (version !== FILE_VERSION_CHUNKED) {
    throw new Error(`Unsupported encrypted file version: ${version}`);
  }
  const chunkSize = headerBuf.readUInt32BE(8);
  if (chunkSize < MIN_FILE_CHUNK_SIZE || chunkSize > MAX_FILE_CHUNK_SIZE) {
    throw new Error(`Invalid encrypted chunk size: ${chunkSize}`);
  }
  const lengthBig = headerBuf.readBigUInt64BE(12);
  if (lengthBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Encrypted file exceeds supported size');
  }
  const plaintextLength = Number(lengthBig);
  const numChunks = plaintextLength === 0 ? 0 : Math.ceil(plaintextLength / chunkSize);
  const expectedEncryptedSize =
    FILE_HEADER_BYTES + plaintextLength + numChunks * CHUNK_OVERHEAD_BYTES;
  return {
    chunkSize,
    plaintextLength,
    numChunks,
    expectedEncryptedSize,
    rawHeader: Buffer.from(headerBuf.subarray(0, FILE_HEADER_BYTES)),
  };
}

function makeChunkAad(rawHeader: Buffer, chunkIndex: number): Buffer {
  const aad = Buffer.allocUnsafe(FILE_HEADER_BYTES + 4);
  rawHeader.copy(aad, 0, 0, FILE_HEADER_BYTES);
  aad.writeUInt32BE(chunkIndex, FILE_HEADER_BYTES);
  return aad;
}

export function encryptStorageChunk(
  plainChunk: Buffer,
  rawHeader: Buffer,
  chunkIndex: number,
): Buffer {
  const {fileKey} = ensureKeys();
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', fileKey, iv);
  cipher.setAAD(makeChunkAad(rawHeader, chunkIndex));
  const ct = cipher.update(plainChunk);
  const finalCt = cipher.final();
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct, finalCt], CHUNK_OVERHEAD_BYTES + ct.length + finalCt.length);
}

export function decryptStorageChunk(
  encryptedChunkFrame: Buffer,
  rawHeader: Buffer,
  chunkIndex: number,
): Buffer {
  if (encryptedChunkFrame.length < CHUNK_OVERHEAD_BYTES) {
    throw new Error('Corrupted encrypted file chunk');
  }
  const {fileKey} = ensureKeys();
  const iv = encryptedChunkFrame.subarray(0, GCM_IV_BYTES);
  const tag = encryptedChunkFrame.subarray(GCM_IV_BYTES, CHUNK_OVERHEAD_BYTES);
  const ct = encryptedChunkFrame.subarray(CHUNK_OVERHEAD_BYTES);
  const decipher = crypto.createDecipheriv('aes-256-gcm', fileKey, iv);
  decipher.setAAD(makeChunkAad(rawHeader, chunkIndex));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

export function encryptStorageBuffer(
  plaintext: Buffer,
  chunkSize = DEFAULT_FILE_CHUNK_SIZE,
): Buffer {
  const rawHeader = buildEncryptedFileHeader(plaintext.length, chunkSize);
  if (plaintext.length === 0) {
    return rawHeader;
  }
  const numChunks = Math.ceil(plaintext.length / chunkSize);
  const out = Buffer.allocUnsafe(FILE_HEADER_BYTES + plaintext.length + numChunks * CHUNK_OVERHEAD_BYTES);
  rawHeader.copy(out, 0);

  const {fileKey} = ensureKeys();
  let writeOffset = FILE_HEADER_BYTES;
  for (let i = 0; i < numChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(plaintext.length, start + chunkSize);
    const slice = plaintext.subarray(start, end);
    const iv = crypto.randomBytes(GCM_IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', fileKey, iv);
    cipher.setAAD(makeChunkAad(rawHeader, i));
    const ct = cipher.update(slice);
    const finalCt = cipher.final();
    const tag = cipher.getAuthTag();

    iv.copy(out, writeOffset);
    writeOffset += GCM_IV_BYTES;
    tag.copy(out, writeOffset);
    writeOffset += GCM_TAG_BYTES;
    ct.copy(out, writeOffset);
    writeOffset += ct.length;
    if (finalCt.length > 0) {
      finalCt.copy(out, writeOffset);
      writeOffset += finalCt.length;
    }
  }
  return out;
}

export function decryptStorageBuffer(data: Buffer): Buffer {
  if (!isEncryptedFileMagic(data)) {
    return data;
  }
  const header = parseEncryptedFileHeader(data);
  if (data.length !== header.expectedEncryptedSize) {
    throw new Error('Encrypted file length mismatch or truncation detected');
  }
  if (header.plaintextLength === 0) {
    return Buffer.alloc(0);
  }

  const out = Buffer.allocUnsafe(header.plaintextLength);
  let readOffset = FILE_HEADER_BYTES;
  let writeOffset = 0;

  for (let i = 0; i < header.numChunks; i++) {
    const plainChunkLen =
      i === header.numChunks - 1
        ? header.plaintextLength - i * header.chunkSize
        : header.chunkSize;
    const frameLen = plainChunkLen + CHUNK_OVERHEAD_BYTES;
    const frame = data.subarray(readOffset, readOffset + frameLen);
    const decrypted = decryptStorageChunk(frame, header.rawHeader, i);
    decrypted.copy(out, writeOffset);
    readOffset += frameLen;
    writeOffset += plainChunkLen;
  }
  return out;
}

export function getEncryptedChunkDiskSpan(
  header: EncryptedFileHeader,
  chunkIndex: number,
): {diskOffset: number; frameLen: number; plainLen: number} {
  const plainLen =
    chunkIndex === header.numChunks - 1
      ? header.plaintextLength - chunkIndex * header.chunkSize
      : header.chunkSize;
  const frameLen = plainLen + CHUNK_OVERHEAD_BYTES;
  const diskOffset = FILE_HEADER_BYTES + chunkIndex * (header.chunkSize + CHUNK_OVERHEAD_BYTES);
  return {diskOffset, frameLen, plainLen};
}

/**
 * Streaming decryptor for encrypted `HED1` streams (used for S3/object storage downloads).
 * If the stream does not begin with `HED1`, transparently passes legacy plaintext bytes through.
 */
export function createStorageDecryptStream(range?: {start: number; end: number}): Transform {
  let passthroughPlaintext = false;
  let header: EncryptedFileHeader | null = null;
  let buffer: Buffer = Buffer.alloc(0);
  let chunkIndex = 0;
  let plainOffset = 0;
  let totalEncryptedSeen = 0;

  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      try {
        if (passthroughPlaintext) {
          if (range) {
            const cStart = plainOffset;
            const cEnd = plainOffset + chunk.length - 1;
            plainOffset += chunk.length;
            if (cEnd >= range.start && cStart <= range.end) {
              const s = Math.max(0, range.start - cStart);
              const e = Math.min(chunk.length, range.end - cStart + 1);
              this.push(chunk.subarray(s, e));
            }
          } else {
            this.push(chunk);
          }
          callback();
          return;
        }

        totalEncryptedSeen += chunk.length;
        buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);

        if (!header) {
          if (buffer.length < 4) {
            callback();
            return;
          }
          if (!isEncryptedFileMagic(buffer)) {
            passthroughPlaintext = true;
            const initial = buffer;
            buffer = Buffer.alloc(0);
            if (range) {
              const cStart = plainOffset;
              const cEnd = plainOffset + initial.length - 1;
              plainOffset += initial.length;
              if (cEnd >= range.start && cStart <= range.end) {
                const s = Math.max(0, range.start - cStart);
                const e = Math.min(initial.length, range.end - cStart + 1);
                this.push(initial.subarray(s, e));
              }
            } else {
              this.push(initial);
            }
            callback();
            return;
          }
          if (buffer.length < FILE_HEADER_BYTES) {
            callback();
            return;
          }
          header = parseEncryptedFileHeader(buffer);
          buffer = buffer.subarray(FILE_HEADER_BYTES);
        }

        while (chunkIndex < header.numChunks) {
          const expectedPlainLen =
            chunkIndex === header.numChunks - 1
              ? header.plaintextLength - chunkIndex * header.chunkSize
              : header.chunkSize;
          const frameLen = expectedPlainLen + CHUNK_OVERHEAD_BYTES;
          if (buffer.length < frameLen) break;

          const frame = buffer.subarray(0, frameLen);
          buffer = buffer.subarray(frameLen);
          const decrypted = decryptStorageChunk(frame, header.rawHeader, chunkIndex);
          chunkIndex += 1;

          if (range) {
            const cStart = plainOffset;
            const cEnd = plainOffset + decrypted.length - 1;
            plainOffset += decrypted.length;
            if (cEnd >= range.start && cStart <= range.end) {
              const s = Math.max(0, range.start - cStart);
              const e = Math.min(decrypted.length, range.end - cStart + 1);
              this.push(decrypted.subarray(s, e));
            }
          } else {
            this.push(decrypted);
          }
        }

        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error('Decryption failed'));
      }
    },
    flush(callback) {
      try {
        if (passthroughPlaintext) {
          if (buffer.length > 0) {
            if (range) {
              const cStart = plainOffset;
              const cEnd = plainOffset + buffer.length - 1;
              if (cEnd >= range.start && cStart <= range.end) {
                const s = Math.max(0, range.start - cStart);
                const e = Math.min(buffer.length, range.end - cStart + 1);
                this.push(buffer.subarray(s, e));
              }
            } else {
              this.push(buffer);
            }
          }
          callback();
          return;
        }
        if (header) {
          if (chunkIndex !== header.numChunks || buffer.length > 0 || totalEncryptedSeen !== header.expectedEncryptedSize) {
            callback(new Error('Encrypted stream truncated or corrupted'));
            return;
          }
        } else if (buffer.length > 0) {
          if (isEncryptedFileMagic(buffer)) {
            callback(new Error('Incomplete encrypted stream header'));
            return;
          }
          this.push(buffer);
        }
        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error('Stream flush failed'));
      }
    },
  });
}
