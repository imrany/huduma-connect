import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import {FACE_PATCH_SIZE, measureGrayPatchClarity} from '../src/lib/faceQuality.ts';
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

const MAX_ID_CARD_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_ID_DETECT_DIMENSION = 1024;
const MIN_ID_CARD_DIMENSION = 200;
const ID_ANALYSIS_TIMEOUT_MS = 20_000;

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

export async function storeTemporaryIdDocPair(params: {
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
): Promise<HumanFaceEntry | null> {
  const human = await ensureHumanLoaded();
  const result = await enqueueInference(async () => {
    const tensor = human.tf.tensor4d(Float32Array.from(rawRgb), [1, height, width, 3], 'float32');
    try {
      return await human.detect(tensor);
    } finally {
      human.tf.dispose(tensor);
    }
  });

  const candidates = (result.face || []).filter((entry) => {
    const box = entry.box || [0, 0, 0, 0];
    return entry.boxScore >= 0.36 && Math.min(box[2] || 0, box[3] || 0) >= 20;
  });

  candidates.sort((a, b) => {
    const areaA = Math.max(1, (a.box[2] || 0) * (a.box[3] || 0));
    const areaB = Math.max(1, (b.box[2] || 0) * (b.box[3] || 0));
    return areaB - areaA;
  });

  return candidates[0] ?? null;
}

async function analyzeIdCardPortrait(buffer: Buffer): Promise<ExtractedIdCardPortrait> {
  const oriented = await sharp(buffer)
    .rotate()
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({resolveWithObject: true});
  const srcWidth = oriented.info.width || 0;
  const srcHeight = oriented.info.height || 0;
  const srcChannels = (oriented.info.channels || 3) as 1 | 2 | 3 | 4;
  const orientedRawOpt = {raw: {width: srcWidth, height: srcHeight, channels: srcChannels}};

  if (srcWidth < MIN_ID_CARD_DIMENSION || srcHeight < MIN_ID_CARD_DIMENSION) {
    throw new FaceVerificationError(
      'National ID photo resolution is too small. Upload or capture a clear photo of the card front.',
      400,
    );
  }

  // Full card luma/contrast sanity check (avoid totally black/blank uploads)
  const cardGray = await sharp(oriented.data, orientedRawOpt)
    .resize(FACE_PATCH_SIZE, FACE_PATCH_SIZE, {fit: 'fill'})
    .grayscale()
    .raw()
    .toBuffer();
  const cardStats = measureGrayPatchClarity(
    new Uint8Array(cardGray.buffer, cardGray.byteOffset, cardGray.byteLength),
  );
  if (cardStats.meanLuma < 24 || cardStats.darkClipRatio > 0.78) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary: 'ID photo is too dark to inspect. Take the photo in bright, even indoor or daylight without flash glare.',
    };
  }
  if (cardStats.stdLuma < 8) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary: 'ID photo lacks contrast or is blank. Capture a clear photo of the card front.',
    };
  }

  // Resize full ID card up to 1024px for detection; Kenyan ID portraits are off-center (~12-30% of card width)
  const scaled = await sharp(oriented.data, orientedRawOpt)
    .resize({
      width: MAX_ID_DETECT_DIMENSION,
      height: MAX_ID_DETECT_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .raw()
    .toBuffer({resolveWithObject: true});

  const primary = await detectLargestFaceOnRawRgb(
    scaled.data,
    scaled.info.width,
    scaled.info.height,
  );
  if (!primary) {
    return {
      faceDetected: false,
      embedding: null,
      meanLuma: cardStats.meanLuma,
      stdLuma: cardStats.stdLuma,
      issueSummary:
        'Could not automatically isolate the small portrait on the ID card; routed for admin visual confirmation.',
    };
  }

  const boxRaw: [number, number, number, number] = primary.boxRaw
    ? [primary.boxRaw[0], primary.boxRaw[1], primary.boxRaw[2], primary.boxRaw[3]]
    : [
        (primary.box[0] || 0) / Math.max(1, scaled.info.width),
        (primary.box[1] || 0) / Math.max(1, scaled.info.height),
        (primary.box[2] || 0) / Math.max(1, scaled.info.width),
        (primary.box[3] || 0) / Math.max(1, scaled.info.height),
      ];

  // Re-crop the ID card portrait with ~28% margin and resize to 320x320 to get a crisp facial embedding
  const padX = boxRaw[2] * 0.28;
  const padY = boxRaw[3] * 0.28;
  const left = Math.max(0, Math.floor((boxRaw[0] - padX) * srcWidth));
  const top = Math.max(0, Math.floor((boxRaw[1] - padY) * srcHeight));
  const right = Math.min(srcWidth, Math.ceil((boxRaw[0] + boxRaw[2] + padX) * srcWidth));
  const bottom = Math.min(srcHeight, Math.ceil((boxRaw[1] + boxRaw[3] + padY) * srcHeight));
  const cropW = Math.max(32, right - left);
  const cropH = Math.max(32, bottom - top);

  let finalEmbedding: number[] | null =
    Array.isArray(primary.embedding) && primary.embedding.length >= 64 ? primary.embedding : null;

  try {
    const croppedPortrait = await sharp(oriented.data, orientedRawOpt)
      .extract({left, top, width: cropW, height: cropH})
      .resize(320, 320, {fit: 'inside', withoutEnlargement: false})
      .raw()
      .toBuffer({resolveWithObject: true});

    const refined = await detectLargestFaceOnRawRgb(
      croppedPortrait.data,
      croppedPortrait.info.width,
      croppedPortrait.info.height,
    );
    if (refined && Array.isArray(refined.embedding) && refined.embedding.length >= 64) {
      finalEmbedding = refined.embedding;
    }
  } catch {
    // Keep primary embedding from full-card detection if secondary crop fails
  }

  return {
    faceDetected: true,
    embedding: finalEmbedding,
    meanLuma: cardStats.meanLuma,
    stdLuma: cardStats.stdLuma,
    issueSummary: finalEmbedding
      ? null
      : 'Portrait detected on the ID card, but fine facial detail was too worn for automatic scoring; queued for review.',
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
}

export async function verifyIdCardAgainstSelfie(params: {
  idCardDataUrl: unknown;
  selfieDataUrl: unknown;
  mode?: 'auto' | 'manual';
}): Promise<NationalIdMatchResult> {
  const mode = params.mode === 'manual' ? 'manual' : 'auto';
  const idCardParsed = parseIdCardImageDataUrl(params.idCardDataUrl);
  const selfieParsed = parseBase64ImageDataUrl(params.selfieDataUrl);

  // 1. Validate live selfie clarity, framing & anti-spoof first
  const selfieAnalysis = await validateAndAnalyzeFaceBuffer(selfieParsed.buffer, 'camera');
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
      idFaceDetected: false,
      livenessPassed: false,
      summary:
        'Live selfie failed anti-spoof liveness checks (appears to be a screen or printed replay). Raw verification images were discarded immediately.',
      idCardParsed,
      selfieParsed,
    };
  }

  // 2. Analyze physical Kenyan ID / Maisha card portrait
  let idPortrait: ExtractedIdCardPortrait;
  try {
    idPortrait = await withTimeout(
      analyzeIdCardPortrait(idCardParsed.buffer),
      ID_ANALYSIS_TIMEOUT_MS,
    );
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

  // Blank or pitch-dark ID photo -> immediate auto-reject without queuing garbage
  if (!idPortrait.faceDetected && (idPortrait.meanLuma < 24 || idPortrait.stdLuma < 8)) {
    return {
      status: 'rejected',
      decisionMode: 'auto_rejected',
      confidence: 0,
      idFaceDetected: false,
      livenessPassed: true,
      summary:
        idPortrait.issueSummary ||
        'Uploaded ID image is unreadable. Retake a clear photo of the card front and try again.',
      idCardParsed,
      selfieParsed,
    };
  }

  // Manual centre verification mode or worn card without extractable embedding -> human review queue
  if (mode === 'manual' || !idPortrait.faceDetected || !idPortrait.embedding) {
    return {
      status: 'pending_review',
      decisionMode: 'auto_queued',
      confidence: null,
      idFaceDetected: idPortrait.faceDetected,
      livenessPassed: true,
      summary:
        idPortrait.issueSummary ||
        'Live selfie and ID photo captured. Queued for admin review; raw images auto-delete upon decision or within 24 hours.',
      idCardParsed,
      selfieParsed,
    };
  }

  // 3. Biometric ID-to-Selfie comparison
  const cos = cosineSimilarity(idPortrait.embedding, selfieAnalysis.face.embedding);
  const confidence = cosineToConfidence(cos);

  if (cos >= 0.67) {
    return {
      status: 'verified',
      decisionMode: 'auto_verified',
      confidence,
      idFaceDetected: true,
      livenessPassed: true,
      summary: `Live selfie matched the portrait on your physical ID (${confidence}% biometric match). Raw verification photos were never saved.`,
      idCardParsed,
      selfieParsed,
    };
  }

  if (cos < 0.46) {
    return {
      status: 'rejected',
      decisionMode: 'auto_rejected',
      confidence,
      idFaceDetected: true,
      livenessPassed: true,
      summary:
        'Live selfie did not match the portrait printed on the uploaded National ID card. Raw verification photos were discarded immediately.',
      idCardParsed,
      selfieParsed,
    };
  }

  return {
    status: 'pending_review',
    decisionMode: 'auto_queued',
    confidence,
    idFaceDetected: true,
    livenessPassed: true,
    summary: `Borderline automated match (${confidence}%). Queued for administrator visual confirmation; raw photos auto-delete immediately once reviewed or within 24 hours.`,
    idCardParsed,
    selfieParsed,
  };
}
