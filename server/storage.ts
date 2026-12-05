import crypto from 'crypto';
import type {Response} from 'express';
import fsPromises from 'fs/promises';
import path from 'path';
import {Readable} from 'stream';
import type {ReadableStream as WebReadableStream} from 'stream/web';

export type StorageCategory = 'uploads' | 'logos' | 'avatars' | 'faces';
export type StorageDriver = 'local' | 's3';

interface S3Config {
  bucket: string;
  region: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  prefix: string;
}

const rawDataDir = process.env.DATA_DIR?.trim();
const dataDir = rawDataDir ? path.resolve(process.cwd(), rawDataDir) : process.cwd();
export const uploadsDir = process.env.UPLOADS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.UPLOADS_DIR.trim())
  : path.resolve(dataDir, 'uploads');
export const logosDir = path.resolve(uploadsDir, 'logos');
export const avatarsDir = path.resolve(uploadsDir, 'avatars');
export const facesDir = path.resolve(uploadsDir, 'faces');

function resolveS3Config(): S3Config | null {
  const bucket = process.env.S3_BUCKET?.trim() || '';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || '';
  const explicitDriver = (process.env.STORAGE_DRIVER || 'auto').trim().toLowerCase();

  if (explicitDriver === 'local') return null;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    if (explicitDriver === 's3') {
      throw new Error(
        'STORAGE_DRIVER=s3 selected, but S3_BUCKET, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY is missing.',
      );
    }
    return null;
  }

  const region = process.env.S3_REGION?.trim() || 'us-east-1';
  const rawEndpoint = process.env.S3_ENDPOINT?.trim() || `https://s3.${region}.amazonaws.com`;
  const endpoint = rawEndpoint.replace(/\/+$/, '');
  const forcePathStyleRaw = process.env.S3_FORCE_PATH_STYLE?.trim().toLowerCase();
  const forcePathStyle =
    forcePathStyleRaw === 'true' ||
    forcePathStyleRaw === '1' ||
    (forcePathStyleRaw !== 'false' && Boolean(process.env.S3_ENDPOINT?.trim()));
  const prefix = (process.env.S3_KEY_PREFIX?.trim() || 'huduma').replace(/^\/+|\/+$/g, '');

  return {
    bucket,
    region,
    endpoint,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
    prefix,
  };
}

const s3Config: S3Config | null = resolveS3Config();
export const activeStorageDriver: StorageDriver = s3Config ? 's3' : 'local';

function getLocalCategoryDir(category: StorageCategory): string {
  if (category === 'logos') return logosDir;
  if (category === 'avatars') return avatarsDir;
  if (category === 'faces') return facesDir;
  return uploadsDir;
}

function resolveLocalPath(category: StorageCategory, rawFilename: string): string | null {
  const safeName = path.basename(rawFilename || '');
  if (!safeName || safeName === '.' || safeName === '..') return null;
  const baseDir = getLocalCategoryDir(category);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function buildS3Key(category: StorageCategory, rawFilename: string): string | null {
  const safeName = path.basename(rawFilename || '');
  if (!safeName || safeName === '.' || safeName === '..') return null;
  const parts = [s3Config?.prefix, category, safeName].filter(Boolean);
  return parts.join('/');
}

function encodeS3Path(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function buildS3Request(
  cfg: S3Config,
  method: 'PUT' | 'GET' | 'DELETE' | 'HEAD',
  objectKey: string,
  body?: Buffer,
  contentType?: string,
): {url: string; headers: Record<string, string>} {
  const base = new URL(cfg.endpoint);
  const encodedKey = encodeS3Path(objectKey);
  const encodedBucket = encodeURIComponent(cfg.bucket);

  let requestUrl: URL;
  if (cfg.forcePathStyle) {
    const basePath = base.pathname.replace(/\/+$/, '');
    requestUrl = new URL(`${base.origin}${basePath}/${encodedBucket}/${encodedKey}`);
  } else {
    const hostWithBucket = `${cfg.bucket}.${base.host}`;
    requestUrl = new URL(`${base.protocol}//${hostWithBucket}/${encodedKey}`);
  }

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = body ? sha256Hex(body) : sha256Hex('');

  const headersToSign: Record<string, string> = {
    host: requestUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType && method === 'PUT') {
    headersToSign['content-type'] = contentType;
  }

  const sortedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((k) => `${k}:${headersToSign[k].trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalRequest = [
    method,
    requestUrl.pathname,
    requestUrl.searchParams.toString(),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: requestUrl.toString(),
    headers: {
      ...headersToSign,
      Authorization: authorization,
    },
  };
}

export async function initStorage(): Promise<void> {
  if (activeStorageDriver === 'local') {
    await fsPromises.mkdir(uploadsDir, {recursive: true});
    await fsPromises.mkdir(logosDir, {recursive: true});
    await fsPromises.mkdir(avatarsDir, {recursive: true});
    await fsPromises.mkdir(facesDir, {recursive: true});
  }
}

export async function putStoredFile(
  category: StorageCategory,
  filename: string,
  data: Buffer,
  contentType = 'application/octet-stream',
): Promise<void> {
  if (s3Config) {
    const key = buildS3Key(category, filename);
    if (!key) throw new Error('Invalid storage filename');
    const signed = buildS3Request(s3Config, 'PUT', key, data, contentType);
    const resp = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(data),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Object storage upload failed (${resp.status}): ${errText.slice(0, 160)}`);
    }
    return;
  }

  const resolvedPath = resolveLocalPath(category, filename);
  if (!resolvedPath) throw new Error('Invalid storage path');
  await fsPromises.mkdir(path.dirname(resolvedPath), {recursive: true});
  await fsPromises.writeFile(resolvedPath, data);
}

export async function deleteStoredFile(
  category: StorageCategory,
  filename: string,
): Promise<boolean> {
  if (s3Config) {
    const key = buildS3Key(category, filename);
    if (!key) return false;
    try {
      const signed = buildS3Request(s3Config, 'DELETE', key);
      const resp = await fetch(signed.url, {
        method: 'DELETE',
        headers: signed.headers,
        signal: AbortSignal.timeout(10_000),
      });
      void resp.body?.cancel();
      return resp.ok || resp.status === 204 || resp.status === 404;
    } catch {
      return false;
    }
  }

  const resolvedPath = resolveLocalPath(category, filename);
  if (!resolvedPath) return false;
  try {
    await fsPromises.unlink(resolvedPath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return false;
    return false;
  }
}

export async function readStoredFileBuffer(
  category: StorageCategory,
  rawFilename: string,
): Promise<Buffer | null> {
  if (s3Config) {
    const key = buildS3Key(category, rawFilename);
    if (!key) return null;
    try {
      const signed = buildS3Request(s3Config, 'GET', key);
      const resp = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
        signal: AbortSignal.timeout(20_000),
      });
      if (!resp.ok) {
        void resp.body?.cancel();
        return null;
      }
      const arr = await resp.arrayBuffer();
      return Buffer.from(arr);
    } catch {
      return null;
    }
  }

  const resolvedPath = resolveLocalPath(category, rawFilename);
  if (!resolvedPath) return null;
  try {
    return await fsPromises.readFile(resolvedPath);
  } catch {
    return null;
  }
}

export async function sendStoredFile(
  res: Response,
  category: StorageCategory,
  rawFilename: string,
  options?: {
    contentType?: string;
    cacheControl?: string;
    securityHeaders?: Record<string, string>;
  },
): Promise<boolean> {
  if (s3Config) {
    const key = buildS3Key(category, rawFilename);
    if (!key) return false;
    try {
      const signed = buildS3Request(s3Config, 'GET', key);
      const resp = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (resp.status === 404 || !resp.ok || !resp.body) {
        void resp.body?.cancel();
        return false;
      }

      if (options?.securityHeaders) {
        for (const [k, v] of Object.entries(options.securityHeaders)) {
          res.setHeader(k, v);
        }
      }
      if (options?.cacheControl) {
        res.setHeader('Cache-Control', options.cacheControl);
      }
      const upstreamType = options?.contentType || resp.headers.get('content-type');
      if (upstreamType) {
        res.type(upstreamType);
      }
      const contentLength = resp.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const etag = resp.headers.get('etag');
      if (etag) {
        res.setHeader('ETag', etag);
      }

      const nodeStream = Readable.fromWeb(resp.body as unknown as WebReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.destroy();
        }
      });
      nodeStream.pipe(res);
      return true;
    } catch {
      return false;
    }
  }

  const resolvedPath = resolveLocalPath(category, rawFilename);
  if (!resolvedPath) return false;
  try {
    const st = await fsPromises.stat(resolvedPath);
    if (!st.isFile()) return false;
  } catch {
    return false;
  }

  if (options?.securityHeaders) {
    for (const [k, v] of Object.entries(options.securityHeaders)) {
      res.setHeader(k, v);
    }
  }
  if (options?.cacheControl) {
    res.setHeader('Cache-Control', options.cacheControl);
  }
  if (options?.contentType) {
    res.type(options.contentType);
  }
  res.sendFile(resolvedPath);
  return true;
}
