import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import crypto from 'crypto';
import path from 'path';
import {deleteStoredFile, putStoredFile, readStoredFileBuffer} from './storage.ts';
import type {FaceVerificationMethod, FaceVerificationStatus} from '../src/db/schema.ts';

const MAX_FACE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const GEMINI_FACE_MODEL = 'gemini-4-hydrogen';
const GEMINI_VERIFY_TIMEOUT_MS = 15_000;

export type FaceVerificationMode = 'auto' | 'manual';

export class FaceVerificationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'FaceVerificationError';
    this.statusCode = statusCode;
  }
}

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

export function isAutomatedFaceVerificationConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export interface ParsedDataUrlImage {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: '.jpg' | '.png' | '.webp';
}

function verifyImageMagicBytes(
  buf: Buffer,
  declaredMime: 'image/jpeg' | 'image/png' | 'image/webp',
): boolean {
  if (buf.length < 12) return false;
  if (declaredMime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (declaredMime === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (declaredMime === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function parseBase64ImageDataUrl(raw: unknown): ParsedDataUrlImage {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Face snapshot image data is required.');
  }
  const match = raw
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Face snapshot must be a valid JPEG, PNG, or WEBP camera capture.');
  }
  const rawMime = match[1].toLowerCase();
  const mimeType: ParsedDataUrlImage['mimeType'] =
    rawMime === 'image/png'
      ? 'image/png'
      : rawMime === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
  const ext: ParsedDataUrlImage['ext'] =
    mimeType === 'image/png' ? '.png' : mimeType === 'image/webp' ? '.webp' : '.jpg';

  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < 256) {
    throw new Error('Captured face image is empty or corrupted. Retake the photo.');
  }
  if (buffer.length > MAX_FACE_IMAGE_BYTES) {
    throw new Error('Face snapshot exceeds 2 MB size limit.');
  }
  if (!verifyImageMagicBytes(buffer, mimeType)) {
    throw new Error('Face image signature does not match the declared image format.');
  }
  return {buffer, mimeType, ext};
}

export function extractFaceFilename(faceUrl?: string | null): string | null {
  if (!faceUrl || !faceUrl.startsWith('/api/faces/')) return null;
  const rawName = faceUrl.slice('/api/faces/'.length).split('?')[0] || '';
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    // keep rawName
  }
  const safeName = path.basename(decoded);
  if (!safeName || safeName === '.' || safeName === '..') return null;
  return safeName;
}

export function inferFaceMimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function storeFaceSnapshotDataUrl(dataUrl: unknown): Promise<{
  filename: string;
  url: string;
  buffer: Buffer;
  mimeType: ParsedDataUrlImage['mimeType'];
}> {
  const parsed = parseBase64ImageDataUrl(dataUrl);
  const filename = `face-${crypto.randomUUID()}${parsed.ext}`;
  await putStoredFile('faces', filename, parsed.buffer, parsed.mimeType);
  return {
    filename,
    url: `/api/faces/${encodeURIComponent(filename)}`,
    buffer: parsed.buffer,
    mimeType: parsed.mimeType,
  };
}

export async function deleteFaceFile(faceUrl?: string | null): Promise<boolean> {
  const safeName = extractFaceFilename(faceUrl);
  if (!safeName) return false;
  return await deleteStoredFile('faces', safeName);
}

export interface FaceMatchAssessment {
  status: FaceVerificationStatus;
  confidence: number | null;
  method: FaceVerificationMethod;
  summary: string;
}

function isTransientUpstreamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout|ECONNRESET|ETIMEDOUT/i.test(
    msg,
  );
}

function mapUpstreamGeminiError(err: unknown): FaceVerificationError {
  const msg = err instanceof Error ? err.message : 'Automated verification request failed.';
  if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(msg)) {
    return new FaceVerificationError(
      'Automated face verification failed: the configured GEMINI_API_KEY is invalid or lacks permission. Check Settings > Secrets.',
      503,
    );
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return new FaceVerificationError(
      'Automated face verification is temporarily rate-limited. Please retry in a few seconds.',
      429,
    );
  }
  if (/timeout/i.test(msg)) {
    return new FaceVerificationError(
      'Automated face verification timed out. Please retry in a well-lit area.',
      504,
    );
  }
  return new FaceVerificationError(
    'Automated face verification could not complete right now. Please retry.',
    502,
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Verification timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function verifyLiveFaceAgainstReference(params: {
  referenceUrl: string | null | undefined;
  liveBuffer: Buffer;
  liveMimeType: string;
  mode?: FaceVerificationMode;
}): Promise<FaceMatchAssessment> {
  const mode: FaceVerificationMode = params.mode === 'manual' ? 'manual' : 'auto';

  if (mode === 'manual') {
    return {
      status: 'review_required',
      confidence: null,
      method: 'manual_review',
      summary:
        'Live face capture recorded. Manual admin/officer visual confirmation mode is active.',
    };
  }

  const refFilename = extractFaceFilename(params.referenceUrl);
  if (!refFilename) {
    return {
      status: 'review_required',
      confidence: null,
      method: 'device_capture',
      summary:
        'Live capture recorded. This account does not have an enrolled reference portrait yet, so desk officer confirmation is required.',
    };
  }

  const refBuffer = await readStoredFileBuffer('faces', refFilename);
  if (!refBuffer || refBuffer.length === 0) {
    return {
      status: 'review_required',
      confidence: null,
      method: 'manual_review',
      summary:
        'Live capture recorded, but the enrolled reference portrait could not be read. Re-enroll in Settings or confirm manually.',
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new FaceVerificationError(
      'Automated face verification requires GEMINI_API_KEY in server Secrets (or switch Face Verification to Manual mode in Admin Console -> Settings).',
      503,
    );
  }

  const refMime = inferFaceMimeFromFilename(refFilename);
  const requestPayload = {
    model: GEMINI_FACE_MODEL,
    contents: [
      {
        role: 'user' as const,
        parts: [
          {
            text:
              'Image 1 is the enrolled account reference portrait. Image 2 is the live verification camera capture. Compare both faces and return JSON.',
          },
          {
            inlineData: {
              mimeType: refMime,
              data: refBuffer.toString('base64'),
            },
          },
          {
            inlineData: {
              mimeType: params.liveMimeType,
              data: params.liveBuffer.toString('base64'),
            },
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        'You perform rapid, high-precision biometric identity verification for Huduma Centre citizen accounts. ' +
        'Compare stable craniofacial features between Image 1 (reference) and Image 2 (live capture): eye shape and spacing, brow ridge, nose bridge/tip, cheekbones, jawline, lips, and ears. ' +
        'Ignore harmless differences in lighting, camera exposure, facial expression, hairstyle, facial hair, or eyeglasses. ' +
        'Set clearFaceVisible=false if Image 2 is severely blurred, dark, cropped, or occluded. ' +
        'Set spoofSuspected=true only if Image 2 clearly shows a photo of a phone/computer screen, a printed photograph held to the camera, or a mask. ' +
        'Calibrate confidence strictly from 0 to 100 (85-100 for strong certainty, 65-84 for moderate certainty, below 65 for uncertain). Keep reason to one crisp sentence.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          samePerson: {type: Type.BOOLEAN},
          clearFaceVisible: {type: Type.BOOLEAN},
          spoofSuspected: {type: Type.BOOLEAN},
          confidence: {type: Type.INTEGER},
          reason: {type: Type.STRING},
        },
        required: [
          'samePerson',
          'clearFaceVisible',
          'spoofSuspected',
          'confidence',
          'reason',
        ],
      },
    },
  };

  let response;
  try {
    response = await withTimeout(
      ai.models.generateContent(requestPayload),
      GEMINI_VERIFY_TIMEOUT_MS,
    );
  } catch (firstErr) {
    if (!isTransientUpstreamError(firstErr)) {
      throw mapUpstreamGeminiError(firstErr);
    }
    await new Promise((r) => setTimeout(r, 250));
    try {
      response = await withTimeout(
        ai.models.generateContent(requestPayload),
        GEMINI_VERIFY_TIMEOUT_MS,
      );
    } catch (retryErr) {
      throw mapUpstreamGeminiError(retryErr);
    }
  }

  const rawText = (response.text || '').trim();
  let parsed: {
    samePerson?: boolean;
    clearFaceVisible?: boolean;
    spoofSuspected?: boolean;
    confidence?: number;
    reason?: string;
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new FaceVerificationError(
      'Automated face verification returned an unreadable assessment. Please retry.',
      502,
    );
  }

  const confidence = Math.max(
    0,
    Math.min(100, Math.round(Number(parsed.confidence ?? 0))),
  );
  const reason =
    typeof parsed.reason === 'string' && parsed.reason.trim()
      ? parsed.reason.trim().slice(0, 240)
      : '';

  if (parsed.spoofSuspected) {
    return {
      status: 'mismatch',
      confidence,
      method: 'gemini_vision',
      summary:
        reason ||
        'Live capture appears to be a screen or printed photo rather than a direct camera capture.',
    };
  }
  if (!parsed.clearFaceVisible) {
    return {
      status: 'review_required',
      confidence,
      method: 'gemini_vision',
      summary:
        reason ||
        'Face visibility was unclear in the live capture. Retake in even lighting.',
    };
  }
  if (parsed.samePerson && confidence >= 72) {
    return {
      status: 'verified',
      confidence,
      method: 'gemini_vision',
      summary:
        reason ||
        `Automatically verified against enrolled face reference (${confidence}% confidence).`,
    };
  }
  if (!parsed.samePerson && confidence >= 60) {
    return {
      status: 'mismatch',
      confidence,
      method: 'gemini_vision',
      summary:
        reason ||
        'Live camera capture does not match the enrolled face reference.',
    };
  }
  return {
    status: 'review_required',
    confidence,
    method: 'gemini_vision',
    summary:
      reason ||
      `Match confidence was borderline (${confidence}%). Retake or confirm at desk.`,
  };
}
