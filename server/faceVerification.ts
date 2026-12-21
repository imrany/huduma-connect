import crypto from 'crypto';
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import sharp from 'sharp';
import {
  RAD_TO_DEG,
  evaluateFaceQuality,
  extractGrayscalePatchFromRgb,
  type FaceQualityReport,
  type FaceTargetPose,
} from '../src/lib/faceQuality.ts';
import {deleteStoredFile, putStoredFile, readStoredFileBuffer} from './storage.ts';
import type {FaceVerificationMethod, FaceVerificationStatus} from '../src/db/schema.ts';

const MAX_FACE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const LOCAL_VERIFY_TIMEOUT_MS = 15_000;
const MAX_DETECT_DIMENSION = 640;
const MIN_CAPTURE_DIMENSION = 160;

export type FaceVerificationMode = 'auto' | 'manual';

export class FaceVerificationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'FaceVerificationError';
    this.statusCode = statusCode;
  }
}

export function isAutomatedFaceVerificationConfigured(): boolean {
  return true;
}

export interface ParsedDataUrlImage {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: '.jpg' | '.png' | '.webp';
}

export function verifyImageMagicBytes(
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
    throw new FaceVerificationError('Face snapshot image data is required.', 400);
  }
  const match = raw
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new FaceVerificationError(
      'Face snapshot must be a valid JPEG, PNG, or WEBP camera capture.',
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
  if (buffer.length < 256) {
    throw new FaceVerificationError(
      'Captured face image is empty or corrupted. Retake the photo.',
      400,
    );
  }
  if (buffer.length > MAX_FACE_IMAGE_BYTES) {
    throw new FaceVerificationError('Face snapshot exceeds 2 MB size limit.', 400);
  }
  if (!verifyImageMagicBytes(buffer, mimeType)) {
    throw new FaceVerificationError(
      'Face image signature does not match the declared image format.',
      400,
    );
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

export interface AnalyzedFaceFeature {
  embedding: number[];
  boxScore: number;
  faceScore: number;
  boxRaw: [number, number, number, number];
  poseDeg: {yaw: number; pitch: number; roll: number};
  real: number;
  live: number;
}

export interface AnalyzedFaceImage {
  quality: FaceQualityReport;
  face: AnalyzedFaceFeature | null;
}

export async function validateAndAnalyzeFaceBuffer(
  buffer: Buffer,
  source: 'camera' | 'upload' = 'camera',
  targetPose: FaceTargetPose = 'front',
): Promise<AnalyzedFaceImage> {
  try {
    return await withTimeout(
      analyzeFaceBuffer(buffer, source, targetPose),
      LOCAL_VERIFY_TIMEOUT_MS,
    );
  } catch (err) {
    if (err instanceof FaceVerificationError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : '';
    if (/timeout/i.test(msg)) {
      throw new FaceVerificationError(
        'Face quality analysis timed out. Please retry in even lighting.',
        504,
      );
    }
    throw new FaceVerificationError(
      'Could not inspect this portrait image. Please capture a clear JPEG, PNG, or WEBP photo from your camera.',
      400,
    );
  }
}

export async function storeFaceSnapshotDataUrl(
  dataUrl: unknown,
  options?: {source?: 'camera' | 'upload'; targetPose?: FaceTargetPose},
): Promise<{
  filename: string;
  url: string;
  buffer: Buffer;
  mimeType: ParsedDataUrlImage['mimeType'];
  analyzed: AnalyzedFaceImage;
}> {
  const parsed = parseBase64ImageDataUrl(dataUrl);
  const source = options?.source === 'upload' ? 'upload' : 'camera';
  const targetPose: FaceTargetPose = options?.targetPose ?? 'front';
  const analyzed = await validateAndAnalyzeFaceBuffer(parsed.buffer, source, targetPose);
  if (!analyzed.quality.ok) {
    throw new FaceVerificationError(
      analyzed.quality.primaryIssue ||
        'Face capture does not meet position, pose, or clarity requirements.',
      400,
    );
  }

  const filename = `face-${crypto.randomUUID()}${parsed.ext}`;
  await putStoredFile('faces', filename, parsed.buffer, parsed.mimeType);
  return {
    filename,
    url: `/api/faces/${encodeURIComponent(filename)}`,
    buffer: parsed.buffer,
    mimeType: parsed.mimeType,
    analyzed,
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

export interface HumanFaceEntry {
  box: [number, number, number, number];
  boxRaw?: [number, number, number, number];
  boxScore: number;
  faceScore: number;
  meshRaw?: unknown[];
  rotation?: {
    angle?: {
      roll?: number;
      yaw?: number;
      pitch?: number;
    };
  } | null;
  real?: number;
  live?: number;
  embedding?: number[];
}

interface HumanInstance {
  tf: {
    io: {
      registerLoadRouter: (
        router: (url: string) => {load: () => Promise<Record<string, unknown>>} | null,
      ) => void;
    };
    tensor4d: (
      values: Float32Array,
      shape: [number, number, number, number],
      dtype: 'float32',
    ) => unknown;
    dispose: (tensor: unknown) => void;
  };
  init: () => Promise<void>;
  load: () => Promise<void>;
  detect: (input: unknown) => Promise<{face?: HumanFaceEntry[]}>;
}

const require = createRequire(import.meta.url);
const LOCAL_MODEL_SCHEME = 'local-models://';

let humanInstance: HumanInstance | null = null;
let humanInitPromise: Promise<HumanInstance> | null = null;
let loadRouterRegistered = false;
let inferenceChain: Promise<void> = Promise.resolve();

export async function ensureHumanLoaded(): Promise<HumanInstance> {
  if (humanInstance) return humanInstance;
  if (humanInitPromise) return humanInitPromise;

  humanInitPromise = (async () => {
    try {
      const humanBundlePath = path.resolve(
        process.cwd(),
        'node_modules/@vladmandic/human/dist/human.node-wasm.js',
      );
      const modelsDir = path.resolve(process.cwd(), 'node_modules/@vladmandic/human/models');
      const wasmDir = path.resolve(
        process.cwd(),
        'node_modules/@tensorflow/tfjs-backend-wasm/dist',
      );

      if (!fs.existsSync(humanBundlePath) || !fs.existsSync(modelsDir)) {
        throw new FaceVerificationError(
          'Face verification service is not ready on the server.',
          500,
        );
      }

      const humanModule = require(humanBundlePath) as {
        default?: new (cfg: Record<string, unknown>) => HumanInstance;
        Human?: new (cfg: Record<string, unknown>) => HumanInstance;
      };
      const HumanCtor =
        humanModule.default ||
        humanModule.Human ||
        (humanModule as unknown as new (cfg: Record<string, unknown>) => HumanInstance);

      const instance = new HumanCtor({
        backend: 'wasm',
        wasmPath: `${wasmDir}${path.sep}`,
        modelBasePath: LOCAL_MODEL_SCHEME,
        cacheModels: false,
        validateModels: false,
        cacheSensitivity: 0,
        async: false,
        debug: false,
        filter: {enabled: false},
        face: {
          enabled: true,
          detector: {
            enabled: true,
            rotation: true,
            maxDetected: 5,
            minConfidence: 0.25,
            iouThreshold: 0.15,
            scale: 1.4,
            return: false,
          },
          mesh: {enabled: true, keepInvalid: false},
          description: {enabled: true, skipFrames: 0, skipTime: 0, minConfidence: 0.1},
          antispoof: {enabled: true, skipFrames: 0, skipTime: 0},
          liveness: {enabled: true, skipFrames: 0, skipTime: 0},
          emotion: {enabled: false},
          iris: {enabled: false},
          attention: {enabled: false},
          gear: {enabled: false},
        },
        body: {enabled: false},
        hand: {enabled: false},
        object: {enabled: false},
        gesture: {enabled: false},
        segmentation: {enabled: false},
      });

      if (!loadRouterRegistered) {
        loadRouterRegistered = true;
        instance.tf.io.registerLoadRouter((url: string) => {
          if (!url.startsWith(LOCAL_MODEL_SCHEME)) return null;
          const relPath = path.normalize(url.slice(LOCAL_MODEL_SCHEME.length));
          const resolvedJson = path.resolve(modelsDir, relPath);
          if (!resolvedJson.startsWith(modelsDir + path.sep)) {
            throw new Error(`Invalid model path requested: ${relPath}`);
          }
          return {
            load: async () => {
              const rawJson = await fs.promises.readFile(resolvedJson, 'utf8');
              const parsed = JSON.parse(rawJson) as {
                modelTopology?: unknown;
                format?: string;
                generatedBy?: string;
                convertedBy?: string;
                signature?: unknown;
                userDefinedMetadata?: unknown;
                weightsManifest?: Array<{
                  paths?: string[];
                  weights?: unknown[];
                }>;
              };
              const manifest = parsed.weightsManifest || [];
              const modelDir = path.dirname(resolvedJson);
              const weightSpecs: unknown[] = [];
              const chunks: Buffer[] = [];
              for (const group of manifest) {
                if (Array.isArray(group.weights)) {
                  weightSpecs.push(...group.weights);
                }
                for (const shardRel of group.paths || []) {
                  const shardPath = path.resolve(modelDir, shardRel);
                  if (!shardPath.startsWith(modelsDir + path.sep)) {
                    throw new Error(`Invalid shard path: ${shardRel}`);
                  }
                  chunks.push(await fs.promises.readFile(shardPath));
                }
              }
              const totalBytes = chunks.reduce((acc, buf) => acc + buf.byteLength, 0);
              const weightData = new Uint8Array(totalBytes);
              let offset = 0;
              for (const chunk of chunks) {
                weightData.set(
                  new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
                  offset,
                );
                offset += chunk.byteLength;
              }
              return {
                modelTopology: parsed.modelTopology,
                format: parsed.format,
                generatedBy: parsed.generatedBy,
                convertedBy: parsed.convertedBy,
                signature: parsed.signature,
                userDefinedMetadata: parsed.userDefinedMetadata,
                weightSpecs,
                weightData: weightData.buffer,
              };
            },
          };
        });
      }

      await instance.init();
      await instance.load();
      humanInstance = instance;
      return instance;
    } catch (err) {
      humanInitPromise = null;
      throw err;
    }
  })();

  return humanInitPromise;
}

export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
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

export function enqueueInference<T>(task: () => Promise<T>): Promise<T> {
  const next = inferenceChain.then(task, task);
  inferenceChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

let warmupPromise: Promise<void> | null = null;

/** Pre-loads WASM models and compiles TFJS inference kernels at startup so first user request is fast. */
export async function warmBiometricEngine(): Promise<void> {
  if (warmupPromise) return warmupPromise;
  warmupPromise = (async () => {
    const human = await ensureHumanLoaded();
    await enqueueInference(async () => {
      const dummy = human.tf.tensor4d(new Float32Array(96 * 96 * 3), [1, 96, 96, 3], 'float32');
      try {
        await human.detect(dummy);
      } finally {
        human.tf.dispose(dummy);
      }
    });
  })().catch((err) => {
    warmupPromise = null;
    throw err;
  });
  return warmupPromise;
}

async function analyzeFaceBuffer(
  buffer: Buffer,
  source: 'camera' | 'upload' = 'camera',
  targetPose: FaceTargetPose = 'front',
): Promise<AnalyzedFaceImage> {
  // Orient once and shrink-on-load directly to detection dimensions in a single sharp pass
  const {data, info} = await sharp(buffer)
    .rotate()
    .resize({
      width: MAX_DETECT_DIMENSION,
      height: MAX_DETECT_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({resolveWithObject: true});
  const width = info.width || 0;
  const height = info.height || 0;
  const channels = info.channels || 3;

  if (width < MIN_CAPTURE_DIMENSION || height < MIN_CAPTURE_DIMENSION) {
    throw new FaceVerificationError(
      'Portrait resolution is too small. Please capture or upload a clearer photo.',
      400,
    );
  }

  // Fast sub-millisecond full-frame grayscale patch directly from decoded RGB buffer
  const fullGray = extractGrayscalePatchFromRgb(data, width, height, channels, null);

  const preCheck = evaluateFaceQuality({
    source,
    faceCount: 1,
    primaryFace: {
      boxRaw: [0.25, 0.2, 0.5, 0.55],
      boxScore: 1,
      faceScore: 1,
      yawDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      hasMesh: true,
    },
    grayPatch: fullGray,
    strictness: 'server',
    targetPose,
  });

  // Only skip face detection on truly unusable frames (pitch-black, blown-out white, or completely blank);
  // backlit windows or dark rooms behind a well-lit face are evaluated accurately on the detected face crop.
  const isUnusableFullFrame =
    (preCheck.issueCode === 'too_dark' &&
      (preCheck.metrics.meanLuma < 12 || preCheck.metrics.darkClipRatio > 0.92)) ||
    (preCheck.issueCode === 'too_bright' &&
      (preCheck.metrics.meanLuma > 250 || preCheck.metrics.brightClipRatio > 0.92)) ||
    (preCheck.issueCode === 'low_contrast' && preCheck.metrics.stdLuma < 4);

  if (isUnusableFullFrame) {
    return {
      quality: {
        ...preCheck,
        faceCount: 0,
        boxRaw: null,
        poseDeg: null,
      },
      face: null,
    };
  }

  const human = await ensureHumanLoaded();
  const result = await enqueueInference(async () => {
    const tensor = human.tf.tensor4d(
      new Float32Array(data),
      [1, height, width, channels],
      'float32',
    );
    try {
      return await human.detect(tensor);
    } finally {
      human.tf.dispose(tensor);
    }
  });

  const rawFaces = (result.face || []).filter((entry) => {
    const box = entry.box || [0, 0, 0, 0];
    return entry.boxScore >= 0.38 && Math.min(box[2] || 0, box[3] || 0) >= 24;
  });

  rawFaces.sort((a, b) => {
    const areaA = Math.max(1, (a.box[2] || 0) * (a.box[3] || 0));
    const areaB = Math.max(1, (b.box[2] || 0) * (b.box[3] || 0));
    return areaB - areaA;
  });

  const primary = rawFaces[0] ?? null;
  if (!primary) {
    const noFaceQuality = evaluateFaceQuality({
      source,
      faceCount: 0,
      primaryFace: null,
      grayPatch: fullGray,
      strictness: 'server',
      targetPose,
    });
    return {quality: noFaceQuality, face: null};
  }

  const primaryArea = Math.max(1, (primary.box[2] || 0) * (primary.box[3] || 0));
  const significantFaces = rawFaces.filter((f) => {
    const area = Math.max(1, (f.box[2] || 0) * (f.box[3] || 0));
    return area >= primaryArea * 0.25;
  });

  const boxRaw: [number, number, number, number] = primary.boxRaw
    ? [primary.boxRaw[0], primary.boxRaw[1], primary.boxRaw[2], primary.boxRaw[3]]
    : [
        (primary.box[0] || 0) / Math.max(1, width),
        (primary.box[1] || 0) / Math.max(1, height),
        (primary.box[2] || 0) / Math.max(1, width),
        (primary.box[3] || 0) / Math.max(1, height),
      ];

  const faceGray = extractGrayscalePatchFromRgb(data, width, height, channels, boxRaw);

  const yawDeg = (primary.rotation?.angle?.yaw || 0) * RAD_TO_DEG;
  const pitchDeg = (primary.rotation?.angle?.pitch || 0) * RAD_TO_DEG;
  const rollDeg = (primary.rotation?.angle?.roll || 0) * RAD_TO_DEG;
  const hasMesh = Array.isArray(primary.meshRaw) && primary.meshRaw.length >= 300;

  const quality = evaluateFaceQuality({
    source,
    faceCount: significantFaces.length,
    primaryFace: {
      boxRaw,
      boxScore: primary.boxScore,
      faceScore: primary.faceScore,
      yawDeg,
      pitchDeg,
      rollDeg,
      hasMesh,
    },
    grayPatch: faceGray,
    strictness: 'server',
    targetPose,
  });

  const embeddingValid = Array.isArray(primary.embedding) && primary.embedding.length >= 64;
  return {
    quality,
    face: embeddingValid
      ? {
          embedding: primary.embedding!,
          boxScore: primary.boxScore,
          faceScore: primary.faceScore,
          boxRaw,
          poseDeg: {yaw: yawDeg, pitch: pitchDeg, roll: rollDeg},
          real: typeof primary.real === 'number' ? primary.real : 1,
          live: typeof primary.live === 'number' ? primary.live : 1,
        }
      : null,
  };
}

/**
 * Generates an illumination-normalized face embedding for dim, bright, or uneven lighting
 * using adaptive gamma / linear tone balancing and contrast normalization.
 */
export async function extractLightingNormalizedEmbedding(
  buffer: Buffer,
  meanLuma: number,
): Promise<number[] | null> {
  try {
    let pipeline = sharp(buffer)
      .rotate()
      .resize({
        width: MAX_DETECT_DIMENSION,
        height: MAX_DETECT_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .removeAlpha()
      .toColorspace('srgb');

    if (meanLuma < 85) {
      // Lift shadows softly for dim indoor rooms
      const gammaVal = meanLuma < 50 ? 2.15 : 1.65;
      pipeline = pipeline.gamma(gammaVal).normalise({lower: 2, upper: 98}).sharpen({sigma: 0.6});
    } else if (meanLuma > 185) {
      // Pull down overexposed highlights without clipping skin tones
      const scale = meanLuma > 210 ? 0.68 : 0.78;
      pipeline = pipeline.linear(scale, -6).normalise({lower: 2, upper: 98});
    } else {
      // Even out low-contrast / hazy lighting
      pipeline = pipeline.normalise({lower: 2, upper: 98});
    }

    const {data, info} = await pipeline.raw().toBuffer({resolveWithObject: true});
    const width = info.width || 0;
    const height = info.height || 0;
    const channels = info.channels || 3;
    if (width < MIN_CAPTURE_DIMENSION || height < MIN_CAPTURE_DIMENSION) return null;

    const human = await ensureHumanLoaded();
    const result = await enqueueInference(async () => {
      const tensor = human.tf.tensor4d(
        new Float32Array(data),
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
      return (
        entry.boxScore >= 0.36 &&
        Math.min(box[2] || 0, box[3] || 0) >= 24 &&
        Array.isArray(entry.embedding) &&
        entry.embedding.length >= 64
      );
    });
    candidates.sort((a, b) => {
      const areaA = Math.max(1, (a.box[2] || 0) * (a.box[3] || 0));
      const areaB = Math.max(1, (b.box[2] || 0) * (b.box[3] || 0));
      return areaB - areaA;
    });
    return candidates[0]?.embedding ?? null;
  } catch {
    return null;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!Number.isFinite(denom) || denom <= 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function cosineToConfidence(cosine: number): number {
  return Math.round(Math.max(0, Math.min(100, ((cosine - 0.3) / (0.96 - 0.3)) * 100)));
}

export function normalizeFaceEmbedding(raw: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < raw.length; i++) {
    normSq += raw[i] * raw[i];
  }
  const norm = Math.sqrt(normSq);
  if (!Number.isFinite(norm) || norm <= 0) return raw;
  return raw.map((v) => v / norm);
}

export function parseEmbeddingJson(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length < 64) return null;
    for (let i = 0; i < parsed.length; i++) {
      if (typeof parsed[i] !== 'number' || !Number.isFinite(parsed[i])) return null;
    }
    return parsed as number[];
  } catch {
    return null;
  }
}

export function computeNormalizedCentroid(embeddings: number[][]): number[] | null {
  if (embeddings.length < 2) return null;
  const dim = embeddings[0].length;
  if (dim < 64) return null;
  const sum = new Array<number>(dim).fill(0);
  let validCount = 0;
  for (const emb of embeddings) {
    if (emb.length !== dim) continue;
    const norm = normalizeFaceEmbedding(emb);
    for (let i = 0; i < dim; i++) {
      sum[i] += norm[i];
    }
    validCount++;
  }
  if (validCount < 2) return null;
  return normalizeFaceEmbedding(sum);
}

export interface StoredReferenceEmbedding {
  angleKey: string;
  embedding: number[];
}

export async function verifyLiveFaceAgainstReference(params: {
  referenceUrl: string | null | undefined;
  referenceEmbeddings?: StoredReferenceEmbedding[];
  liveBuffer: Buffer;
  liveMimeType: string;
  mode?: FaceVerificationMode;
  preAnalyzedLive?: AnalyzedFaceImage;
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

  const cachedRefs = (params.referenceEmbeddings || []).filter(
    (entry) => Array.isArray(entry.embedding) && entry.embedding.length >= 64,
  );
  const refFilename = extractFaceFilename(params.referenceUrl);
  if (cachedRefs.length === 0 && !refFilename) {
    return {
      status: 'review_required',
      confidence: null,
      method: 'device_capture',
      summary:
        'Live capture recorded. This account does not have an enrolled reference portrait yet, so desk officer confirmation is required.',
    };
  }

  let liveAnalysis: AnalyzedFaceImage;
  const refEmbeddings: StoredReferenceEmbedding[] = [...cachedRefs];

  try {
    const tasks: Promise<void>[] = [];
    let resolvedLive: AnalyzedFaceImage | null = params.preAnalyzedLive ?? null;
    if (!resolvedLive) {
      tasks.push(
        analyzeFaceBuffer(params.liveBuffer, 'camera', 'flexible').then((res) => {
          resolvedLive = res;
        }),
      );
    }

    if (refEmbeddings.length === 0 && refFilename) {
      tasks.push(
        (async () => {
          const refBuffer = await readStoredFileBuffer('faces', refFilename);
          if (!refBuffer || refBuffer.length === 0) return;
          const refAnalysis = await analyzeFaceBuffer(refBuffer, 'camera', 'flexible');
          if (refAnalysis.face) {
            refEmbeddings.push({angleKey: 'front', embedding: refAnalysis.face.embedding});
          }
        })(),
      );
    }

    await withTimeout(Promise.all(tasks), LOCAL_VERIFY_TIMEOUT_MS);
    liveAnalysis = resolvedLive!;
  } catch (err) {
    if (err instanceof FaceVerificationError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : '';
    if (/timeout/i.test(msg)) {
      throw new FaceVerificationError(
        'Local face verification timed out. Please retry in even lighting.',
        504,
      );
    }
    throw new FaceVerificationError(
      'Could not read this photo clearly. Please take a clear, well-lit photo.',
      502,
    );
  }

  if (refEmbeddings.length === 0) {
    return {
      status: 'review_required',
      confidence: null,
      method: 'manual_review',
      summary:
        'Enrolled reference portrait could not be read clearly. Re-enroll in Settings or confirm manually.',
    };
  }

  if (!liveAnalysis.quality.ok || !liveAnalysis.face) {
    return {
      status: 'review_required',
      confidence: 0,
      method: 'local_biometric',
      summary:
        liveAnalysis.quality.primaryIssue ||
        'No clear face detected in the live capture. Center your face inside the oval and retake.',
    };
  }

  const suspectedSpoof =
    (liveAnalysis.face.real > 0 && liveAnalysis.face.real < 0.18) ||
    (liveAnalysis.face.real > 0 &&
      liveAnalysis.face.real < 0.28 &&
      liveAnalysis.face.live > 0 &&
      liveAnalysis.face.live < 0.45);

  // Build candidate gallery: every enrolled pose embedding + normalized multi-angle centroid
  const gallery: Array<{label: string; embedding: number[]}> = refEmbeddings.map((r) => ({
    label: r.angleKey,
    embedding: r.embedding,
  }));
  const centroid = computeNormalizedCentroid(refEmbeddings.map((r) => r.embedding));
  if (centroid) {
    gallery.push({label: 'centroid', embedding: centroid});
  }

  const scoreEmbedding = (probe: number[]): {bestCos: number; bestLabel: string} => {
    let bestCos = -1;
    let bestLabel = 'front';
    for (const ref of gallery) {
      const sim = cosineSimilarity(ref.embedding, probe);
      if (sim > bestCos) {
        bestCos = sim;
        bestLabel = ref.label;
      }
    }
    return {bestCos, bestLabel};
  };

  let {bestCos: cos, bestLabel} = scoreEmbedding(liveAnalysis.face.embedding);
  let usedLightingNorm = false;

  // When lighting is dim, bright, or uneven (or score is borderline), run a second pass
  // with adaptive illumination normalization so shadows/glare don't cause false rejections.
  const lightingCondition = liveAnalysis.quality.lightingCondition;
  const needsLightingRescue =
    lightingCondition === 'dim' ||
    lightingCondition === 'bright' ||
    lightingCondition === 'uneven' ||
    (cos >= 0.56 && cos < 0.78);

  if (!suspectedSpoof && needsLightingRescue) {
    const normEmbedding = await extractLightingNormalizedEmbedding(
      params.liveBuffer,
      liveAnalysis.quality.metrics.meanLuma,
    );
    if (normEmbedding) {
      const normScore = scoreEmbedding(normEmbedding);
      if (normScore.bestCos > cos) {
        cos = normScore.bestCos;
        bestLabel = normScore.bestLabel;
        usedLightingNorm = true;
      }
    }
  }

  const confidence = cosineToConfidence(cos);

  if (suspectedSpoof) {
    return {
      status: 'mismatch',
      confidence,
      method: 'local_biometric',
      summary:
        'Live camera check failed — please look directly at the camera rather than a screen or printed photo.',
    };
  }

  if (cos >= 0.76) {
    const matchDetail =
      refEmbeddings.length > 1
        ? usedLightingNorm
          ? 'Automatically verified across your multi-angle face profile with lighting adjustment.'
          : bestLabel !== 'front' && bestLabel !== 'centroid'
            ? `Automatically verified against your enrolled ${bestLabel === 'alt_light' ? 'alternate-lighting' : bestLabel} face angle.`
            : 'Automatically verified across your enrolled face angles.'
        : usedLightingNorm
          ? 'Automatically verified against your enrolled face reference with lighting adjustment.'
          : 'Automatically verified against enrolled face reference.';
    return {
      status: 'verified',
      confidence,
      method: 'local_biometric',
      summary: matchDetail,
    };
  }

  if (cos >= 0.64) {
    return {
      status: 'review_required',
      confidence,
      method: 'local_biometric',
      summary:
        'Face verification could not be confirmed automatically. Try adjusting your angle slightly or retake in clearer light.',
    };
  }

  return {
    status: 'mismatch',
    confidence,
    method: 'local_biometric',
    summary: 'Live camera capture does not match the enrolled face reference.',
  };
}

