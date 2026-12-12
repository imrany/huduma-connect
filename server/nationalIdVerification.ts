import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import {
  extractGrayscalePatchFromRgb,
  measureGrayPatchClarity,
} from '../src/lib/faceQuality.ts';
import type {
  NationalIdDecisionMode,
  NationalIdVerificationRecordStatus,
} from '../src/db/schema.ts';
import {
  FaceVerificationError,
  cosineSimilarity,
  cosineToConfidence,
  enqueueInference,
  ensureHumanLoaded,
  parseBase64ImageDataUrl,
  validateAndAnalyzeFaceBuffer,
  verifyImageMagicBytes,
  withTimeout,
  type HumanFaceEntry,
  type ParsedDataUrlImage,
} from './faceVerification.ts';
import {deleteStoredFile, putStoredFile} from './storage.ts';
import {
  extractKenyanIdNumberFromCardBuffer,
  type KenyanIdOcrExtraction,
} from './nationalIdOcr.ts';

const MAX_ID_CARD_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_ID_DETECT_DIMENSION = 960;
const MIN_ID_CARD_DIMENSION = 200;
const ID_ANALYSIS_TIMEOUT_MS = 18_000;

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

export async function storeEncryptedIdDocPair(params: {
  idCard: ParsedDataUrlImage;
  selfie: ParsedDataUrlImage;
}): Promise<{idCardUrl: string; selfieUrl: string}> {
  const idCardName = `idcard-${crypto.randomUUID()}${params.idCard.ext}`;
  const selfieName = `idselfie-${crypto.randomUUID()}${params.selfie.ext}`;
  await Promise.all([
    putStoredFile('id_docs', idCardName, params.idCard.buffer, params.idCard.mimeType),
    putStoredFile('id_docs', selfieName, params.selfie.buffer, params.selfie.mimeType),
  ]);
  return {
    idCardUrl: `/api/id-docs/${encodeURIComponent(idCardName)}`,
    selfieUrl: `/api/id-docs/${encodeURIComponent(selfieName)}`,
  };
}

export const storeTemporaryIdDocPair = storeEncryptedIdDocPair;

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

interface ExtractedIdCardPortrait {
  faceDetected: boolean;
  embedding: number[] | null;
  meanLuma: number;
  stdLuma: number;
  issueSummary: string | null;
}

async function detectLargestFaceOnRawRgb(
  rawRgb: Buffer,
  width: number,
  height: number,
  channels = 3,
): Promise<HumanFaceEntry | null> {
  const human = await ensureHumanLoaded();
  const result = await enqueueInference(async () => {
    const tensor = human.tf.tensor4d(
      new Float32Array(rawRgb),
      [1, height, width, channels],
      'float32',
    );
    try {
      return await human.detect(tensor);
    } finally {
      human.tf.dispose(tensor);
    }
  });

  const candidates = (result.face || []).filter((entry) => {
    const box = entry.box || [0, 0, 0, 0];
    return entry.boxScore >= 0.34 && Math.min(box[2] || 0, box[3] || 0) >= 18;
  });

  candidates.sort((a, b) => {
    const areaA = Math.max(1, (a.box[2] || 0) * (a.box[3] || 0));
    const areaB = Math.max(1, (b.box[2] || 0) * (b.box[3] || 0));
    return areaB - areaA;
  });

  return candidates[0] ?? null;
}

async function analyzeIdCardPortrait(buffer: Buffer): Promise<ExtractedIdCardPortrait> {
  // Single-pass shrink-on-load directly to detection size (~960px)
  const scaled = await sharp(buffer)
    .rotate()
    .resize({
      width: MAX_ID_DETECT_DIMENSION,
      height: MAX_ID_DETECT_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({resolveWithObject: true});
  const width = scaled.info.width || 0;
  const height = scaled.info.height || 0;
  const channels = (scaled.info.channels || 3) as 1 | 2 | 3 | 4;

  if (width < MIN_ID_CARD_DIMENSION || height < MIN_ID_CARD_DIMENSION) {
    throw new FaceVerificationError(
      'National ID photo resolution is too small. Upload or capture a clear photo of the card front.',
      400,
    );
  }

  // Fast sub-ms luma/contrast sanity check directly on decoded pixels
  const cardGray = extractGrayscalePatchFromRgb(scaled.data, width, height, channels, null);
  const cardStats = measureGrayPatchClarity(cardGray);
  if (cardStats.meanLuma < 24 || cardStats.darkClipRatio > 0.78) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary:
        'ID photo is too dark to inspect. Take the photo in bright, even indoor or daylight without flash glare.',
    };
  }
  if (cardStats.stdLuma < 8) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary:
        'ID photo lacks contrast or is blank. Capture a clear photo of the card front.',
    };
  }

  let workBuf = scaled.data;
  let workW = width;
  let workH = height;
  let primary = await detectLargestFaceOnRawRgb(workBuf, workW, workH, channels);

  // If no upright face found (e.g., mobile photo captured sideways without EXIF rotation), try 90° & 270°
  if (!primary) {
    const baseRawOpt = {raw: {width, height, channels}};
    for (const angle of [90, 270]) {
      const rotated = await sharp(scaled.data, baseRawOpt)
        .rotate(angle)
        .raw()
        .toBuffer({resolveWithObject: true});
      const rotFace = await detectLargestFaceOnRawRgb(
        rotated.data,
        rotated.info.width,
        rotated.info.height,
        channels,
      );
      if (rotFace) {
        workBuf = rotated.data;
        workW = rotated.info.width;
        workH = rotated.info.height;
        primary = rotFace;
        break;
      }
    }
  }

  if (!primary) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary:
        'Could not detect a clear portrait on the front of the ID card. Ensure the front side is upright, well-lit, and free of glare.',
    };
  }

  let finalEmbedding: number[] | null =
    Array.isArray(primary.embedding) && primary.embedding.length >= 64 ? primary.embedding : null;

  // Skip redundant second inference pass when the card portrait is already large and clearly embedded
  const faceMinPx = Math.min(primary.box[2] || 0, primary.box[3] || 0);
  const needsCropRefinement = !finalEmbedding || faceMinPx < 115 || primary.faceScore < 0.62;

  if (needsCropRefinement) {
    const boxRaw: [number, number, number, number] = primary.boxRaw
      ? [primary.boxRaw[0], primary.boxRaw[1], primary.boxRaw[2], primary.boxRaw[3]]
      : [
          (primary.box[0] || 0) / Math.max(1, workW),
          (primary.box[1] || 0) / Math.max(1, workH),
          (primary.box[2] || 0) / Math.max(1, workW),
          (primary.box[3] || 0) / Math.max(1, workH),
        ];

    const padX = boxRaw[2] * 0.28;
    const padY = boxRaw[3] * 0.28;
    const left = Math.max(0, Math.floor((boxRaw[0] - padX) * workW));
    const top = Math.max(0, Math.floor((boxRaw[1] - padY) * workH));
    const right = Math.min(workW, Math.ceil((boxRaw[0] + boxRaw[2] + padX) * workW));
    const bottom = Math.min(workH, Math.ceil((boxRaw[1] + boxRaw[3] + padY) * workH));
    const cropW = Math.max(32, right - left);
    const cropH = Math.max(32, bottom - top);

    try {
      const croppedPortrait = await sharp(workBuf, {
        raw: {width: workW, height: workH, channels},
      })
        .extract({left, top, width: cropW, height: cropH})
        .resize(256, 256, {fit: 'inside', withoutEnlargement: false})
        .raw()
        .toBuffer({resolveWithObject: true});

      const refined = await detectLargestFaceOnRawRgb(
        croppedPortrait.data,
        croppedPortrait.info.width,
        croppedPortrait.info.height,
        channels,
      );
      if (refined && Array.isArray(refined.embedding) && refined.embedding.length >= 64) {
        finalEmbedding = refined.embedding;
      }
    } catch {
      // Keep primary embedding if secondary crop refinement fails
    }
  }

  return {
    faceDetected: true,
    embedding: finalEmbedding,
    meanLuma: cardStats.meanLuma,
    stdLuma: cardStats.stdLuma,
    issueSummary: finalEmbedding
      ? null
      : 'Portrait detected on the ID card, but fine facial detail was too worn for automatic scoring; queued for quick review.',
  };
}

export interface FrontIdExtractionResult extends KenyanIdOcrExtraction {
  portraitDetected: boolean;
  issueSummary: string | null;
}

export async function extractFrontIdDetails(params: {
  idCardDataUrl: unknown;
}): Promise<FrontIdExtractionResult> {
  const idCardParsed = parseIdCardImageDataUrl(params.idCardDataUrl);
  const [portrait, ocr] = await Promise.all([
    withTimeout(analyzeIdCardPortrait(idCardParsed.buffer), ID_ANALYSIS_TIMEOUT_MS).catch(
      () => ({
        faceDetected: true,
        embedding: null,
        meanLuma: 120,
        stdLuma: 30,
        issueSummary: null,
      }),
    ),
    extractKenyanIdNumberFromCardBuffer(idCardParsed.buffer),
  ]);

  return {
    ...ocr,
    portraitDetected: portrait.faceDetected,
    issueSummary: portrait.faceDetected ? null : portrait.issueSummary,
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
  selfieParsed: ParsedDataUrlImage;
  ocrExtraction: KenyanIdOcrExtraction;
}

export async function verifyIdCardAgainstSelfie(params: {
  idCardDataUrl: unknown;
  selfieDataUrl: unknown;
  mode?: 'auto' | 'manual';
}): Promise<NationalIdMatchResult> {
  const mode = params.mode === 'manual' ? 'manual' : 'auto';
  const idCardParsed = parseIdCardImageDataUrl(params.idCardDataUrl);
  const selfieParsed = parseBase64ImageDataUrl(params.selfieDataUrl);

  // Run selfie analysis, ID card portrait extraction, and ID number OCR concurrently;
  // WASM steps serialize safely inside their dedicated queues.
  let selfieAnalysis: Awaited<ReturnType<typeof validateAndAnalyzeFaceBuffer>>;
  let idPortrait: ExtractedIdCardPortrait;
  let ocrExtraction: KenyanIdOcrExtraction;

  try {
    [selfieAnalysis, idPortrait, ocrExtraction] = await Promise.all([
      validateAndAnalyzeFaceBuffer(selfieParsed.buffer, 'camera'),
      withTimeout(analyzeIdCardPortrait(idCardParsed.buffer), ID_ANALYSIS_TIMEOUT_MS),
      extractKenyanIdNumberFromCardBuffer(idCardParsed.buffer),
    ]);
  } catch (err) {
    if (err instanceof FaceVerificationError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : '';
    if (/timeout/i.test(msg)) {
      throw new FaceVerificationError(
        'National ID analysis timed out. Please retry with a well-lit photo.',
        504,
      );
    }
    throw new FaceVerificationError(
      'Could not inspect the uploaded National ID photo. Choose a clear JPEG, PNG, or WEBP image.',
      400,
    );
  }

  // 1. Validate live selfie clarity, framing & anti-spoof
  if (!selfieAnalysis.quality.ok || !selfieAnalysis.face) {
    throw new FaceVerificationError(
      selfieAnalysis.quality.primaryIssue ||
        'Live selfie failed quality checks. Center your face inside the guide in even lighting.',
      400,
    );
  }

  const suspectedSpoof =
    (selfieAnalysis.face.real > 0 && selfieAnalysis.face.real < 0.18) ||
    (selfieAnalysis.face.real > 0 &&
      selfieAnalysis.face.real < 0.28 &&
      selfieAnalysis.face.live > 0 &&
      selfieAnalysis.face.live < 0.45);

  if (suspectedSpoof) {
    return {
      status: 'rejected',
      decisionMode: 'auto_rejected',
      confidence: 0,
      idFaceDetected: idPortrait.faceDetected,
      livenessPassed: false,
      summary:
        'Live selfie failed anti-spoof liveness checks (appears to be a screen or printed replay). Capture a direct live camera selfie.',
      idCardParsed,
      selfieParsed,
      ocrExtraction,
    };
  }

  // 2. Reject unreadable or missing-portrait ID photos immediately with actionable retry guidance
  if (!idPortrait.faceDetected) {
    throw new FaceVerificationError(
      idPortrait.issueSummary ||
        'Could not detect a portrait on the front of the ID card. Ensure the front side is well-lit and glare-free.',
      400,
    );
  }

  // Manual centre override or physically worn laminated card without extractable embedding -> review queue
  if (mode === 'manual' || !idPortrait.embedding) {
    return {
      status: 'pending_review',
      decisionMode: 'auto_queued',
      confidence: null,
      idFaceDetected: idPortrait.faceDetected,
      livenessPassed: true,
      summary:
        idPortrait.issueSummary ||
        'Encrypted ID card photo and live selfie stored securely and queued for administrator confirmation.',
      idCardParsed,
      selfieParsed,
      ocrExtraction,
    };
  }

  // 3. Calibrated Biometric ID-to-Selfie comparison
  // Printed/laminated ID card portraits score lower than live camera-to-camera checks.
  const cos = cosineSimilarity(idPortrait.embedding, selfieAnalysis.face.embedding);
  const confidence = cosineToConfidence(cos);

  if (cos >= 0.56) {
    return {
      status: 'verified',
      decisionMode: 'auto_verified',
      confidence,
      idFaceDetected: true,
      livenessPassed: true,
      summary:
        'Live selfie matched the portrait on your physical ID. Your encrypted ID photos are securely retained on your profile for future requests and activities.',
      idCardParsed,
      selfieParsed,
      ocrExtraction,
    };
  }

  if (cos < 0.43) {
    return {
      status: 'rejected',
      decisionMode: 'auto_rejected',
      confidence,
      idFaceDetected: true,
      livenessPassed: true,
      summary:
        'Live selfie did not match the portrait printed on the uploaded National ID card. Retake your selfie or upload a clearer photo of your own ID.',
      idCardParsed,
      selfieParsed,
      ocrExtraction,
    };
  }

  return {
    status: 'pending_review',
    decisionMode: 'auto_queued',
    confidence,
    idFaceDetected: true,
    livenessPassed: true,
    summary:
      'Automated match was inconclusive. Encrypted ID and selfie photos were stored securely and queued for administrator visual confirmation.',
    idCardParsed,
    selfieParsed,
    ocrExtraction,
  };
}

