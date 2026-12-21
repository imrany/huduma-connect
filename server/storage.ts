import crypto from 'crypto';
import type {Response} from 'express';
import fsPromises from 'fs/promises';
import path from 'path';
import {Readable} from 'stream';
import type {ReadableStream as WebReadableStream} from 'stream/web';
import {
  DEFAULT_FILE_CHUNK_SIZE,
  FILE_HEADER_BYTES,
  decryptStorageBuffer,
  decryptStorageChunk,
  encryptStorageBuffer,
  getEncryptedChunkDiskSpan,
  isEncryptedFileMagic,
  parseEncryptedFileHeader,
} from './crypto.ts';

export type StorageCategory =
  | 'uploads'
  | 'logos'
  | 'avatars'
  | 'faces'
  | 'id_docs'
  | 'event_gallery';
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
export const idDocsDir = path.resolve(uploadsDir, 'id_docs');
export const eventGalleryDir = path.resolve(uploadsDir, 'event_gallery');

function resolveS3Config(options?: {throwOnIncomplete?: boolean}): S3Config | null {
  const bucket = process.env.S3_BUCKET?.trim() || '';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || '';
  const explicitDriver = (process.env.STORAGE_DRIVER || 'auto').trim().toLowerCase();

  if (explicitDriver === 'local') return null;
  if (!bucket || !accessKeyId || !secretAccessKey) {
    if (explicitDriver === 's3' && options?.throwOnIncomplete !== false) {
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

let s3Config: S3Config | null = resolveS3Config({throwOnIncomplete: false});
export let activeStorageDriver: StorageDriver = s3Config ? 's3' : 'local';

export function getStorageRuntimeStatus(): {
  driver: StorageDriver;
  bucket: string | null;
  region: string | null;
  endpoint: string | null;
  prefix: string | null;
  forcePathStyle: boolean;
  hasCredentials: boolean;
} {
  if (s3Config) {
    return {
      driver: 's3',
      bucket: s3Config.bucket,
      region: s3Config.region,
      endpoint: s3Config.endpoint,
      prefix: s3Config.prefix,
      forcePathStyle: s3Config.forcePathStyle,
      hasCredentials: true,
    };
  }
  return {
    driver: 'local',
    bucket: null,
    region: null,
    endpoint: null,
    prefix: null,
    forcePathStyle: false,
    hasCredentials: false,
  };
}

export function reloadStorageConfig(): {
  status: ReturnType<typeof getStorageRuntimeStatus>;
  warning: string | null;
} {
  const explicitDriver = (process.env.STORAGE_DRIVER || 'auto').trim().toLowerCase();
  const bucket = process.env.S3_BUCKET?.trim() || '';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || '';

  if (explicitDriver === 's3' && (!bucket || !accessKeyId || !secretAccessKey)) {
    s3Config = null;
    activeStorageDriver = 'local';
    return {
      status: getStorageRuntimeStatus(),
      warning:
        'STORAGE_DRIVER=s3 is set, but S3_BUCKET, S3_ACCESS_KEY_ID, or S3_SECRET_ACCESS_KEY is missing. Staying on local encrypted storage until all S3 credentials are provided.',
    };
  }

  const nextConfig = resolveS3Config({throwOnIncomplete: false});
  s3Config = nextConfig;
  activeStorageDriver = nextConfig ? 's3' : 'local';
  return {
    status: getStorageRuntimeStatus(),
    warning: null,
  };
}

export async function testStorageConnection(overrides?: {
  driver?: string;
  bucket?: string;
  region?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: string;
  prefix?: string;
}): Promise<{
  ok: boolean;
  driver: StorageDriver;
  target: string;
  summary: string;
  detail: string;
}> {
  const explicitDriver = (
    overrides?.driver ??
    process.env.STORAGE_DRIVER ??
    'auto'
  )
    .trim()
    .toLowerCase();
  const bucket = (overrides?.bucket ?? process.env.S3_BUCKET ?? '').trim();
  const accessKeyId = (overrides?.accessKeyId ?? process.env.S3_ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (
    overrides?.secretAccessKey ??
    process.env.S3_SECRET_ACCESS_KEY ??
    ''
  ).trim();

  const shouldUseS3 =
    explicitDriver === 's3' ||
    (explicitDriver !== 'local' && Boolean(bucket || accessKeyId || secretAccessKey));

  if (!shouldUseS3) {
    try {
      await initStorage();
      await fsPromises.mkdir(uploadsDir, {recursive: true});
      const probePath = path.resolve(uploadsDir, `.storage-probe-${crypto.randomUUID()}.tmp`);
      await fsPromises.writeFile(probePath, 'ok', 'utf8');
      await fsPromises.unlink(probePath).catch(() => undefined);
      return {
        ok: true,
        driver: 'local',
        target: uploadsDir,
        summary: 'Local encrypted storage is ready',
        detail: `Verified read/write access to ${path.basename(uploadsDir)} on disk.`,
      };
    } catch (err) {
      return {
        ok: false,
        driver: 'local',
        target: uploadsDir,
        summary: 'Local storage check failed',
        detail:
          err instanceof Error ? err.message : 'Unable to write to the local uploads directory.',
      };
    }
  }

  if (!bucket || !accessKeyId || !secretAccessKey) {
    const missing = [
      !bucket ? 'S3_BUCKET' : null,
      !accessKeyId ? 'S3_ACCESS_KEY_ID' : null,
      !secretAccessKey ? 'S3_SECRET_ACCESS_KEY' : null,
    ].filter(Boolean);
    return {
      ok: false,
      driver: 's3',
      target: bucket || 'S3 bucket',
      summary: 'Missing required S3 credentials',
      detail: `Provide ${missing.join(', ')} to connect to S3-compatible object storage.`,
    };
  }

  const region = (overrides?.region ?? process.env.S3_REGION ?? '').trim() || 'us-east-1';
  const rawEndpoint =
    (overrides?.endpoint ?? process.env.S3_ENDPOINT ?? '').trim() ||
    `https://s3.${region}.amazonaws.com`;
  let endpoint: string;
  try {
    const parsedEndpoint = new URL(rawEndpoint);
    if (parsedEndpoint.protocol !== 'http:' && parsedEndpoint.protocol !== 'https:') {
      return {
        ok: false,
        driver: 's3',
        target: rawEndpoint,
        summary: 'Invalid S3 endpoint URL',
        detail: 'S3_ENDPOINT must begin with http:// or https://.',
      };
    }
    endpoint = rawEndpoint.replace(/\/+$/, '');
  } catch {
    return {
      ok: false,
      driver: 's3',
      target: rawEndpoint,
      summary: 'Invalid S3 endpoint URL',
      detail: 'Enter a valid S3_ENDPOINT URL (e.g. https://s3.amazonaws.com).',
    };
  }

  const forcePathStyleRaw = (
    overrides?.forcePathStyle ??
    process.env.S3_FORCE_PATH_STYLE ??
    ''
  )
    .trim()
    .toLowerCase();
  const hasCustomEndpoint = Boolean((overrides?.endpoint ?? process.env.S3_ENDPOINT ?? '').trim());
  const forcePathStyle =
    forcePathStyleRaw === 'true' ||
    forcePathStyleRaw === '1' ||
    (forcePathStyleRaw !== 'false' && hasCustomEndpoint);
  const prefix = ((overrides?.prefix ?? process.env.S3_KEY_PREFIX ?? '').trim() || 'huduma').replace(
    /^\/+|\/+$/g,
    '',
  );

  const probeCfg: S3Config = {
    bucket,
    region,
    endpoint,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
    prefix,
  };

  try {
    const signed = buildS3Request(probeCfg, 'HEAD', prefix || '');
    const resp = await fetch(signed.url, {
      method: 'HEAD',
      headers: signed.headers,
      signal: AbortSignal.timeout(8_000),
    });
    // 200 (object/prefix exists) and 404 (bucket reachable, prefix empty) confirm valid endpoint & credentials.
    if (resp.ok || resp.status === 404) {
      return {
        ok: true,
        driver: 's3',
        target: `${bucket} (${region})`,
        summary: 'S3 object storage connection verified',
        detail: `Authenticated to bucket "${bucket}" at ${new URL(endpoint).host} (HTTP ${resp.status}).`,
      };
    }
    return {
      ok: false,
      driver: 's3',
      target: `${bucket} (${region})`,
      summary: `S3 responded with HTTP ${resp.status}`,
      detail:
        resp.status === 403
          ? 'Access denied. Check S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION, and bucket permissions.'
          : resp.status === 301 || resp.status === 400
            ? 'Bucket region or path-style setting may not match the endpoint. Try toggling S3_FORCE_PATH_STYLE or verifying S3_REGION.'
            : `Bucket check failed with HTTP ${resp.status} from ${new URL(endpoint).host}.`,
    };
  } catch (err) {
    return {
      ok: false,
      driver: 's3',
      target: `${bucket} (${region})`,
      summary: 'Could not reach S3 endpoint',
      detail:
        err instanceof Error
          ? err.message
          : 'Network error or timeout while connecting to object storage.',
    };
  }
}

function getLocalCategoryDir(category: StorageCategory): string {
  if (category === 'logos') return logosDir;
  if (category === 'avatars') return avatarsDir;
  if (category === 'faces') return facesDir;
  if (category === 'id_docs') return idDocsDir;
  if (category === 'event_gallery') return eventGalleryDir;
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
  extraHeaders?: Record<string, string>,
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
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v) headersToSign[k.toLowerCase()] = v;
    }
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
    await fsPromises.mkdir(idDocsDir, {recursive: true});
    await fsPromises.mkdir(eventGalleryDir, {recursive: true});
  }
}

export async function putStoredFile(
  category: StorageCategory,
  filename: string,
  data: Buffer,
  _contentType = 'application/octet-stream',
): Promise<void> {
  const encryptedPayload = encryptStorageBuffer(data, DEFAULT_FILE_CHUNK_SIZE);

  if (s3Config) {
    const key = buildS3Key(category, filename);
    if (!key) throw new Error('Invalid storage filename');
    const signed = buildS3Request(
      s3Config,
      'PUT',
      key,
      encryptedPayload,
      'application/octet-stream',
    );
    const resp = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(encryptedPayload),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error(`Object storage upload failed (${resp.status}):`, errText.slice(0, 160));
      throw new Error('Object storage upload failed.');
    }
    return;
  }

  const resolvedPath = resolveLocalPath(category, filename);
  if (!resolvedPath) throw new Error('Invalid storage path');
  await fsPromises.mkdir(path.dirname(resolvedPath), {recursive: true});
  await fsPromises.writeFile(resolvedPath, encryptedPayload);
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
      return decryptStorageBuffer(Buffer.from(arr));
    } catch {
      return null;
    }
  }

  const resolvedPath = resolveLocalPath(category, rawFilename);
  if (!resolvedPath) return null;
  try {
    const raw = await fsPromises.readFile(resolvedPath);
    return decryptStorageBuffer(raw);
  } catch {
    return null;
  }
}

function parseSingleByteRange(
  rangeHeader: string | undefined,
  totalLength: number,
  maxWindowBytes?: number,
): {kind: 'none'} | {kind: 'unsatisfiable'} | {kind: 'range'; start: number; end: number} {
  if (!rangeHeader || !rangeHeader.trim()) return {kind: 'none'};
  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=')) return {kind: 'none'};
  const spec = trimmed.slice(6).split(',')[0]?.trim() || '';
  const dashIdx = spec.indexOf('-');
  if (dashIdx === -1) return {kind: 'unsatisfiable'};

  const startStr = spec.slice(0, dashIdx).trim();
  const endStr = spec.slice(dashIdx + 1).trim();

  if (totalLength <= 0) return {kind: 'unsatisfiable'};

  const capWindow = (start: number, requestedEnd: number): number => {
    const naturalEnd = Math.min(requestedEnd, totalLength - 1);
    if (maxWindowBytes && Number.isFinite(maxWindowBytes) && maxWindowBytes > 0) {
      return Math.min(naturalEnd, start + Math.floor(maxWindowBytes) - 1);
    }
    return naturalEnd;
  };

  if (startStr === '') {
    const suffixLen = Number(endStr);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return {kind: 'unsatisfiable'};
    const start = Math.max(0, totalLength - suffixLen);
    return {kind: 'range', start, end: capWindow(start, totalLength - 1)};
  }

  const start = Number(startStr);
  if (!Number.isInteger(start) || start < 0 || start >= totalLength) {
    return {kind: 'unsatisfiable'};
  }
  const rawEnd = endStr === '' ? totalLength - 1 : Number(endStr);
  if (!Number.isInteger(rawEnd) || rawEnd < start) return {kind: 'unsatisfiable'};
  return {kind: 'range', start, end: capWindow(start, rawEnd)};
}

function applyResponseHeaders(
  res: Response,
  rawFilename: string,
  options?: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
    securityHeaders?: Record<string, string>;
  },
  fallbackContentType?: string | null,
): void {
  if (options?.securityHeaders) {
    for (const [k, v] of Object.entries(options.securityHeaders)) {
      res.setHeader(k, v);
    }
  }
  if (options?.cacheControl) {
    res.setHeader('Cache-Control', options.cacheControl);
  }
  if (options?.contentDisposition) {
    res.setHeader('Content-Disposition', options.contentDisposition);
  }
  const resolvedType =
    options?.contentType ||
    (fallbackContentType && fallbackContentType !== 'application/octet-stream'
      ? fallbackContentType
      : undefined);
  if (resolvedType) {
    res.type(resolvedType);
  } else {
    const ext = path.extname(rawFilename);
    if (ext) res.type(ext);
  }
}

function isIfNoneMatchHit(ifNoneMatchHeader: string | string[] | undefined, etag: string): boolean {
  if (!ifNoneMatchHeader) return false;
  const raw = Array.isArray(ifNoneMatchHeader) ? ifNoneMatchHeader.join(',') : ifNoneMatchHeader;
  return raw
    .split(',')
    .map((part) => part.trim())
    .some((tag) => tag === '*' || tag === etag || tag === `W/${etag}`);
}

async function writeChunkWithBackpressure(res: Response, chunk: Buffer): Promise<boolean> {
  if (res.destroyed || res.writableEnded) return false;
  const ok = res.write(chunk);
  if (ok) return true;
  return await new Promise<boolean>((resolve) => {
    const cleanup = () => {
      res.off('drain', onDrain);
      res.off('close', onClose);
      res.off('error', onClose);
    };
    const onDrain = () => {
      cleanup();
      resolve(true);
    };
    const onClose = () => {
      cleanup();
      resolve(false);
    };
    res.once('drain', onDrain);
    res.once('close', onClose);
    res.once('error', onClose);
  });
}

export async function sendStoredFile(
  res: Response,
  category: StorageCategory,
  rawFilename: string,
  options?: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
    securityHeaders?: Record<string, string>;
    maxChunkBytes?: number;
    headOnly?: boolean;
  },
): Promise<boolean> {
  const isHead = Boolean(options?.headOnly || res.req?.method === 'HEAD');

  if (s3Config) {
    const key = buildS3Key(category, rawFilename);
    if (!key) return false;
    try {
      // Probe first 24 bytes so HED1 encrypted streams only fetch the required S3 chunk range
      const probeSigned = buildS3Request(s3Config, 'GET', key, undefined, undefined, {
        range: `bytes=0-${FILE_HEADER_BYTES - 1}`,
      });
      const probeResp = await fetch(probeSigned.url, {
        method: 'GET',
        headers: probeSigned.headers,
        signal: AbortSignal.timeout(15_000),
      });

      if (probeResp.status === 404) {
        void probeResp.body?.cancel();
        return false;
      }

      if (probeResp.ok || probeResp.status === 206) {
        const probeBuf = Buffer.from(await probeResp.arrayBuffer());
        if (probeBuf.length >= FILE_HEADER_BYTES && isEncryptedFileMagic(probeBuf)) {
          const header = parseEncryptedFileHeader(probeBuf.subarray(0, FILE_HEADER_BYTES));
          const s3Etag = `"hed1-${header.expectedEncryptedSize}-${header.plaintextLength}"`;
          const rangeHeader = res.req?.headers.range;
          const rangeParsed = parseSingleByteRange(
            rangeHeader,
            header.plaintextLength,
            options?.maxChunkBytes,
          );

          if (rangeParsed.kind === 'unsatisfiable') {
            res.status(416);
            res.setHeader('Content-Range', `bytes */${header.plaintextLength}`);
            res.end();
            return true;
          }

          applyResponseHeaders(
            res,
            rawFilename,
            options,
            probeResp.headers.get('content-type'),
          );
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('ETag', s3Etag);

          if (
            rangeParsed.kind === 'none' &&
            isIfNoneMatchHit(res.req?.headers['if-none-match'], s3Etag)
          ) {
            res.status(304).end();
            return true;
          }

          const startByte = rangeParsed.kind === 'range' ? rangeParsed.start : 0;
          const endByte =
            rangeParsed.kind === 'range'
              ? rangeParsed.end
              : Math.max(0, header.plaintextLength - 1);

          if (rangeParsed.kind === 'range') {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${startByte}-${endByte}/${header.plaintextLength}`);
            res.setHeader('Content-Length', String(endByte - startByte + 1));
          } else {
            res.status(200);
            res.setHeader('Content-Length', String(header.plaintextLength));
          }

          if (isHead || header.plaintextLength === 0) {
            res.end();
            return true;
          }

          const firstChunk = Math.floor(startByte / header.chunkSize);
          const lastChunk = Math.floor(endByte / header.chunkSize);
          const firstSpan = getEncryptedChunkDiskSpan(header, firstChunk);
          const lastSpan = getEncryptedChunkDiskSpan(header, lastChunk);
          const diskStart = firstSpan.diskOffset;
          const diskEnd = lastSpan.diskOffset + lastSpan.frameLen - 1;

          const dataSigned = buildS3Request(s3Config, 'GET', key, undefined, undefined, {
            range: `bytes=${diskStart}-${diskEnd}`,
          });
          const dataResp = await fetch(dataSigned.url, {
            method: 'GET',
            headers: dataSigned.headers,
            signal: AbortSignal.timeout(30_000),
          });
          if (!dataResp.ok || !dataResp.body) {
            void dataResp.body?.cancel();
            throw new Error('S3 chunk range fetch failed');
          }

          const nodeStream = Readable.fromWeb(dataResp.body as unknown as WebReadableStream);
          const iterator = nodeStream[Symbol.asyncIterator]();
          let pending = Buffer.alloc(0);

          for (let i = firstChunk; i <= lastChunk; i++) {
            const span = getEncryptedChunkDiskSpan(header, i);
            while (pending.length < span.frameLen) {
              const next = await iterator.next();
              if (next.done) {
                throw new Error('Encrypted S3 stream ended prematurely');
              }
              const piece = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value);
              pending = pending.length === 0 ? piece : Buffer.concat([pending, piece]);
            }

            const frame = pending.subarray(0, span.frameLen);
            pending = pending.subarray(span.frameLen);
            const decrypted = decryptStorageChunk(frame, header.rawHeader, i);
            const chunkStart = i * header.chunkSize;
            const sliceStart = i === firstChunk ? startByte - chunkStart : 0;
            const sliceEnd = i === lastChunk ? endByte - chunkStart + 1 : decrypted.length;
            const outSlice =
              sliceStart === 0 && sliceEnd === decrypted.length
                ? decrypted
                : decrypted.subarray(sliceStart, sliceEnd);

            if (!(await writeChunkWithBackpressure(res, outSlice))) {
              nodeStream.destroy();
              return true;
            }
          }

          res.end();
          return true;
        }
      } else {
        void probeResp.body?.cancel();
      }

      // Plaintext S3 object fallback (supports Range passthrough & HEAD)
      const incomingRange = typeof res.req?.headers.range === 'string' ? res.req.headers.range : '';
      const signed = buildS3Request(
        s3Config,
        isHead ? 'HEAD' : 'GET',
        key,
        undefined,
        undefined,
        incomingRange ? {range: incomingRange} : undefined,
      );
      const resp = await fetch(signed.url, {
        method: isHead ? 'HEAD' : 'GET',
        headers: signed.headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (resp.status === 404 || (!resp.ok && resp.status !== 206 && resp.status !== 416)) {
        void resp.body?.cancel();
        return false;
      }
      applyResponseHeaders(res, rawFilename, options, resp.headers.get('content-type'));
      res.status(resp.status);
      const acceptRanges = resp.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = resp.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLength = resp.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const etag = resp.headers.get('etag');
      if (etag) res.setHeader('ETag', etag);

      if (isHead || !resp.body) {
        void resp.body?.cancel();
        res.end();
        return true;
      }

      const nodeStream = Readable.fromWeb(resp.body as unknown as WebReadableStream);
      const iterator = nodeStream[Symbol.asyncIterator]();
      while (true) {
        const next = await iterator.next();
        if (next.done) break;
        const piece = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value);
        if (!(await writeChunkWithBackpressure(res, piece))) {
          nodeStream.destroy();
          return true;
        }
      }
      res.end();
      return true;
    } catch {
      if (!res.headersSent) return false;
      res.destroy();
      return true;
    }
  }

  const resolvedPath = resolveLocalPath(category, rawFilename);
  if (!resolvedPath) return false;

  let st;
  try {
    st = await fsPromises.stat(resolvedPath);
    if (!st.isFile()) return false;
  } catch {
    return false;
  }

  if (st.size < FILE_HEADER_BYTES) {
    applyResponseHeaders(res, rawFilename, options);
    res.sendFile(resolvedPath);
    return true;
  }

  let fh: fsPromises.FileHandle | null = null;
  try {
    fh = await fsPromises.open(resolvedPath, 'r');
    const headerBuf = Buffer.allocUnsafe(FILE_HEADER_BYTES);
    const {bytesRead} = await fh.read(headerBuf, 0, FILE_HEADER_BYTES, 0);
    if (bytesRead < FILE_HEADER_BYTES || !isEncryptedFileMagic(headerBuf)) {
      await fh.close();
      fh = null;
      applyResponseHeaders(res, rawFilename, options);
      res.sendFile(resolvedPath);
      return true;
    }

    const header = parseEncryptedFileHeader(headerBuf);
    if (st.size !== header.expectedEncryptedSize) {
      throw new Error('Encrypted file integrity length mismatch');
    }

    const localEtag = `"hed1-${st.size}-${Math.trunc(st.mtimeMs).toString(36)}"`;
    const rangeParsed = parseSingleByteRange(
      res.req?.headers.range,
      header.plaintextLength,
      options?.maxChunkBytes,
    );
    if (rangeParsed.kind === 'unsatisfiable') {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${header.plaintextLength}`);
      res.end();
      return true;
    }

    applyResponseHeaders(res, rawFilename, options);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', localEtag);

    if (
      rangeParsed.kind === 'none' &&
      isIfNoneMatchHit(res.req?.headers['if-none-match'], localEtag)
    ) {
      res.status(304).end();
      return true;
    }

    const startByte = rangeParsed.kind === 'range' ? rangeParsed.start : 0;
    const endByte =
      rangeParsed.kind === 'range' ? rangeParsed.end : Math.max(0, header.plaintextLength - 1);

    if (rangeParsed.kind === 'range') {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${startByte}-${endByte}/${header.plaintextLength}`);
      res.setHeader('Content-Length', String(endByte - startByte + 1));
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(header.plaintextLength));
    }

    if (isHead || header.plaintextLength === 0) {
      res.end();
      return true;
    }

    const firstChunk = Math.floor(startByte / header.chunkSize);
    const lastChunk = Math.floor(endByte / header.chunkSize);
    const reusableFrameBuf = Buffer.allocUnsafe(header.chunkSize + 28);

    for (let i = firstChunk; i <= lastChunk; i++) {
      if (res.destroyed || res.writableEnded) {
        return true;
      }
      const span = getEncryptedChunkDiskSpan(header, i);
      let readTotal = 0;
      while (readTotal < span.frameLen) {
        const resRead = await fh.read(
          reusableFrameBuf,
          readTotal,
          span.frameLen - readTotal,
          span.diskOffset + readTotal,
        );
        if (resRead.bytesRead <= 0) {
          throw new Error('Unexpected EOF reading encrypted file chunk');
        }
        readTotal += resRead.bytesRead;
      }

      const plainChunk = decryptStorageChunk(
        reusableFrameBuf.subarray(0, span.frameLen),
        header.rawHeader,
        i,
      );
      const chunkStart = i * header.chunkSize;
      const sliceStart = i === firstChunk ? startByte - chunkStart : 0;
      const sliceEnd = i === lastChunk ? endByte - chunkStart + 1 : plainChunk.length;
      const outSlice =
        sliceStart === 0 && sliceEnd === plainChunk.length
          ? plainChunk
          : plainChunk.subarray(sliceStart, sliceEnd);

      if (!(await writeChunkWithBackpressure(res, outSlice))) {
        return true;
      }
    }

    res.end();
    return true;
  } catch {
    if (!res.headersSent) return false;
    res.destroy();
    return true;
  } finally {
    if (fh) {
      await fh.close().catch(() => {});
    }
  }
}

/**
 * Encrypts any pre-existing unencrypted files in local storage directories (`uploads`, `logos`, `avatars`, `faces`).
 * Skips files that already start with `HED1`. Runs atomically via a temp file + rename.
 */
export async function migrateLocalStorageToEncrypted(): Promise<number> {
  if (activeStorageDriver !== 'local') return 0;
  const dirs = [uploadsDir, logosDir, avatarsDir, facesDir, idDocsDir, eventGalleryDir];
  let migrated = 0;

  for (const dir of dirs) {
    let entries;
    try {
      entries = await fsPromises.readdir(dir, {withFileTypes: true});
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile() || entry.name.endsWith('.tmp')) continue;
      const fullPath = path.resolve(dir, entry.name);
      if (!fullPath.startsWith(dir + path.sep)) continue;

      let fh: fsPromises.FileHandle | null = null;
      try {
        fh = await fsPromises.open(fullPath, 'r');
        const magic = Buffer.allocUnsafe(4);
        const {bytesRead} = await fh.read(magic, 0, 4, 0);
        await fh.close();
        fh = null;
        if (bytesRead >= 4 && isEncryptedFileMagic(magic)) {
          continue;
        }
        const plain = await fsPromises.readFile(fullPath);
        const encrypted = encryptStorageBuffer(plain, DEFAULT_FILE_CHUNK_SIZE);
        const tmpPath = `${fullPath}.${crypto.randomUUID()}.tmp`;
        await fsPromises.writeFile(tmpPath, encrypted);
        await fsPromises.rename(tmpPath, fullPath);
        migrated += 1;
      } catch {
        if (fh) await fh.close().catch(() => {});
      }
    }
  }
  return migrated;
}
