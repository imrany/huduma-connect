import crypto from 'crypto';
import sharp, {type Metadata} from 'sharp';
import {deleteStoredFile, putStoredFile} from './storage.ts';

export const MAX_EVENT_GALLERY_IMAGES = 24;
export const MAX_GALLERY_UPLOAD_BATCH = 12;
export const MAX_GALLERY_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per input photo
export const MAX_GALLERY_CAPTION_LENGTH = 240;

const FULL_MAX_DIMENSION = 1600;
const THUMB_MAX_DIMENSION = 640;
const FULL_WEBP_QUALITY = 82;
const THUMB_WEBP_QUALITY = 74;
const ALLOWED_INPUT_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff']);

export const ALLOWED_GALLERY_FILENAME_RE = /^evt_[a-f0-9]{24}(?:_thumb)?\.webp$/;

export class EventGalleryImageError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'EventGalleryImageError';
    this.status = status;
  }
}

export interface OptimizedGalleryAsset {
  filename: string;
  thumbFilename: string;
  fullBuffer: Buffer;
  thumbBuffer: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  thumbSizeBytes: number;
}

function looksLikeTextOrSvg(buf: Buffer): boolean {
  const head = buf.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  return (
    head.startsWith('<svg') ||
    head.startsWith('<?xml') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<script')
  );
}

export function sanitizeOriginalImageName(rawName: string | undefined): string {
  const base = (rawName || '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\x00-\x1f\x7f"<>:|?*]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return '';
  return base.slice(0, 100);
}

export function buildGalleryDownloadFilename(
  originalName: string | null | undefined,
  fallbackId?: number,
): string {
  const cleaned = sanitizeOriginalImageName(originalName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._ -]+/g, '')
    .trim()
    .replace(/\s+/g, '-');
  const stem = cleaned || (fallbackId ? `event-photo-${fallbackId}` : 'event-photo');
  return `${stem.slice(0, 80)}.webp`;
}

/**
 * Validates an uploaded raster image buffer, auto-orients using EXIF (and strips all metadata),
 * and produces two optimized WebP variants: a low-data thumbnail (<=640px) and a display/download
 * full variant (<=1600px).
 */
export async function optimizeEventGalleryImage(
  inputBuffer: Buffer,
): Promise<OptimizedGalleryAsset> {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length < 16) {
    throw new EventGalleryImageError('Uploaded file is empty or invalid.');
  }
  if (inputBuffer.length > MAX_GALLERY_FILE_BYTES) {
    throw new EventGalleryImageError('Each gallery image must be 10 MB or smaller.');
  }
  if (looksLikeTextOrSvg(inputBuffer)) {
    throw new EventGalleryImageError(
      'SVG and HTML files are not allowed. Upload a JPG, PNG, WebP, or GIF photo.',
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(inputBuffer, {
      limitInputPixels: 50_000_000,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new EventGalleryImageError(
      'Unsupported or corrupted image file. Please upload a valid JPG, PNG, or WebP photo.',
    );
  }

  const format = (metadata.format || '').toLowerCase();
  if (!ALLOWED_INPUT_FORMATS.has(format)) {
    throw new EventGalleryImageError(
      'Unsupported image format. Please upload a JPG, PNG, WebP, or GIF photo.',
    );
  }

  try {
    // Rotate applies EXIF orientation while omitting .withMetadata() strips GPS/camera EXIF.
    const fullResult = await sharp(inputBuffer, {limitInputPixels: 50_000_000})
      .rotate()
      .resize({
        width: FULL_MAX_DIMENSION,
        height: FULL_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({quality: FULL_WEBP_QUALITY, effort: 4})
      .toBuffer({resolveWithObject: true});

    const thumbBuffer = await sharp(fullResult.data)
      .resize({
        width: THUMB_MAX_DIMENSION,
        height: THUMB_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({quality: THUMB_WEBP_QUALITY, effort: 4})
      .toBuffer();

    const token = crypto.randomBytes(12).toString('hex');
    return {
      filename: `evt_${token}.webp`,
      thumbFilename: `evt_${token}_thumb.webp`,
      fullBuffer: fullResult.data,
      thumbBuffer,
      width: fullResult.info.width || 0,
      height: fullResult.info.height || 0,
      sizeBytes: fullResult.data.length,
      thumbSizeBytes: thumbBuffer.length,
    };
  } catch {
    throw new EventGalleryImageError('Failed to optimize uploaded image. Please try another photo.', 422);
  }
}

export async function storeEventGalleryAsset(asset: OptimizedGalleryAsset): Promise<void> {
  await putStoredFile('event_gallery', asset.filename, asset.fullBuffer, 'image/webp');
  try {
    await putStoredFile('event_gallery', asset.thumbFilename, asset.thumbBuffer, 'image/webp');
  } catch (err) {
    await deleteStoredFile('event_gallery', asset.filename).catch(() => {});
    throw err;
  }
}

export async function deleteEventGalleryFiles(
  entries: Array<{filename: string; thumbFilename: string}>,
): Promise<void> {
  await Promise.allSettled(
    entries.flatMap((entry) => [
      entry.filename ? deleteStoredFile('event_gallery', entry.filename) : Promise.resolve(false),
      entry.thumbFilename
        ? deleteStoredFile('event_gallery', entry.thumbFilename)
        : Promise.resolve(false),
    ]),
  );
}
