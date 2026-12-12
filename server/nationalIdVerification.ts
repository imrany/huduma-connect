import crypto from 'crypto';
import path from 'path';
import type {
  NationalIdDecisionMode,
  NationalIdVerificationRecordStatus,
} from '../src/db/schema.ts';
import {
  FaceVerificationError,
  verifyImageMagicBytes,
  type ParsedDataUrlImage,
} from './faceVerification.ts';
import {deleteStoredFile, putStoredFile} from './storage.ts';
import {
  extractKenyanIdNumberFromCardBuffer,
  type KenyanIdOcrExtraction,
} from './nationalIdOcr.ts';

const MAX_ID_CARD_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

export function parseIdCardImageDataUrl(raw: unknown): ParsedDataUrlImage {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new FaceVerificationError('A photo of the front of your National ID or Maisha card is required.', 400);
  }
  const match = raw
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new FaceVerificationError(
      'National ID photo must be a valid JPEG, PNG, or WEBP image.',
      400,
    );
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
  if (buffer.length < 512) {
    throw new FaceVerificationError(
      'Uploaded National ID image appears empty or corrupted. Choose a clear photo of the card.',
      400,
    );
  }
  if (buffer.length > MAX_ID_CARD_IMAGE_BYTES) {
    throw new FaceVerificationError('National ID photo exceeds the 4 MB size limit.', 400);
  }
  if (!verifyImageMagicBytes(buffer, mimeType)) {
    throw new FaceVerificationError(
      'National ID image signature does not match the declared image format.',
      400,
    );
  }
  return {buffer, mimeType, ext};
}

export function extractIdDocFilename(docUrl?: string | null): string | null {
  if (!docUrl || !docUrl.startsWith('/api/id-docs/')) return null;
  const rawName = docUrl.slice('/api/id-docs/'.length).split('?')[0] || '';
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    // preserve rawName
  }
  const safeName = path.basename(decoded);
  if (!safeName || safeName === '.' || safeName === '..') return null;
  return safeName;
}

export function inferIdDocMimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function storeEncryptedIdCard(params: {
  idCard: ParsedDataUrlImage;
}): Promise<string> {
  const idCardName = `idcard-${crypto.randomUUID()}${params.idCard.ext}`;
  await putStoredFile('id_docs', idCardName, params.idCard.buffer, params.idCard.mimeType);
  return `/api/id-docs/${encodeURIComponent(idCardName)}`;
}

export async function deleteIdDocFiles(
  urls: Array<string | null | undefined>,
): Promise<number> {
  const filenames = new Set<string>();
  for (const url of urls) {
    const name = extractIdDocFilename(url);
    if (name) filenames.add(name);
  }
  let deletedCount = 0;
  for (const name of filenames) {
    if (await deleteStoredFile('id_docs', name)) {
      deletedCount += 1;
    }
  }
  return deletedCount;
}

export interface FrontIdExtractionResult extends KenyanIdOcrExtraction {
  portraitDetected: boolean;
  issueSummary: string | null;
}

export async function extractFrontIdDetails(params: {
  idCardDataUrl: unknown;
}): Promise<FrontIdExtractionResult> {
  const idCardParsed = parseIdCardImageDataUrl(params.idCardDataUrl);
  const ocr = await extractKenyanIdNumberFromCardBuffer(idCardParsed.buffer);
  return {
    ...ocr,
    portraitDetected: true,
    issueSummary: null,
  };
}

export interface NationalIdMatchResult {
  status: NationalIdVerificationRecordStatus;
  decisionMode: NationalIdDecisionMode;
  confidence: number | null;
  idFaceDetected: boolean;
  livenessPassed: boolean;
  summary: string;
  idCardParsed: ParsedDataUrlImage;
  ocrExtraction: KenyanIdOcrExtraction;
}

/**
 * OCR-only verification: the ID is confirmed when the number read from the uploaded
 * card photo matches the number the user registered with. No camera or biometrics.
 */
export async function verifyIdCardNumberMatchesOcr(params: {
  idCardDataUrl: unknown;
  expectedNationalId: string;
}): Promise<NationalIdMatchResult> {
  const idCardParsed = parseIdCardImageDataUrl(params.idCardDataUrl);
  const ocrExtraction = await extractKenyanIdNumberFromCardBuffer(idCardParsed.buffer);

  const expected = params.expectedNationalId.replace(/[^0-9]/g, '');
  const extracted = ocrExtraction.extractedIdNumber;

  if (extracted && extracted === expected) {
    return {
      status: 'verified',
      decisionMode: 'auto_verified',
      confidence: 100,
      idFaceDetected: false,
      livenessPassed: false,
      summary:
        'The ID number read from your uploaded card photo matches the National ID registered on your account. Your encrypted ID photo is securely retained on your profile for future requests and activities.',
      idCardParsed,
      ocrExtraction,
    };
  }

  return {
    status: 'rejected',
    decisionMode: 'auto_rejected',
    confidence: 0,
    idFaceDetected: false,
    livenessPassed: false,
    summary: extracted
      ? 'The ID number read from the uploaded card photo does not match the National ID registered on your account. Upload a clear photo of your own valid ID card front.'
      : 'Could not read an ID number from the uploaded photo. Upload a clearer, well-lit photo of the front of your ID card and try again.',
    idCardParsed,
    ocrExtraction,
  };
}
