import {resolveApiUrl} from './api.ts';
import {
  RAD_TO_DEG,
  evaluateFaceQuality,
  extractGrayscalePatchFromRgba,
  type FaceQualityReport,
  type FaceTargetPose,
} from './faceQuality.ts';

export const CAPTURE_MAX_DIM = 640;

export interface BrowserHumanFace {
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
}

export interface BrowserHumanInstance {
  load: () => Promise<void>;
  init: () => Promise<void>;
  detect: (input: HTMLCanvasElement) => Promise<{face?: BrowserHumanFace[]}>;
}

let browserHumanPromise: Promise<BrowserHumanInstance> | null = null;

function resolveAbsoluteFaceModelsBase(): string {
  const resolved = resolveApiUrl('/api/face-models/');
  if (/^https?:\/\//i.test(resolved)) {
    return resolved.endsWith('/') ? resolved : `${resolved}/`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const normalized = resolved.startsWith('/') ? resolved : `/${resolved}`;
    const full = `${window.location.origin}${normalized}`;
    return full.endsWith('/') ? full : `${full}/`;
  }
  return resolved.endsWith('/') ? resolved : `${resolved}/`;
}

export function invalidateBrowserFaceGuideDetector(): void {
  browserHumanPromise = null;
}

export async function getBrowserFaceGuideDetector(): Promise<BrowserHumanInstance> {
  if (browserHumanPromise) return browserHumanPromise;

  browserHumanPromise = (async () => {
    const mod = (await import('@vladmandic/human')) as {
      default?: new (cfg: Record<string, unknown>) => BrowserHumanInstance;
      Human?: new (cfg: Record<string, unknown>) => BrowserHumanInstance;
    };
    const HumanCtor =
      mod.default ||
      mod.Human ||
      (mod as unknown as new (cfg: Record<string, unknown>) => BrowserHumanInstance);

    const modelsBase = resolveAbsoluteFaceModelsBase();
    const backends: Array<'webgl' | 'wasm' | 'cpu'> = ['webgl', 'wasm', 'cpu'];
    let lastErr: unknown = null;

    for (const backend of backends) {
      for (const cacheModels of [true, false]) {
        try {
          const instance = new HumanCtor({
            backend,
            wasmPath: modelsBase,
            modelBasePath: modelsBase,
            cacheModels,
            validateModels: false,
            warmup: 'none',
            cacheSensitivity: 0,
            async: true,
            debug: false,
            filter: {enabled: false},
            face: {
              enabled: true,
              detector: {
                enabled: true,
                rotation: true,
                maxDetected: 4,
                minConfidence: 0.3,
                iouThreshold: 0.2,
                scale: 1.4,
                return: false,
              },
              mesh: {enabled: true, keepInvalid: false},
              description: {enabled: false},
              antispoof: {enabled: false},
              liveness: {enabled: false},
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
          await instance.init();
          await instance.load();
          return instance;
        } catch (err) {
          lastErr = err;
        }
      }
    }

    browserHumanPromise = null;
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Face detector initialization unavailable.');
  })();

  return browserHumanPromise;
}

export function prefetchBrowserFaceGuideDetector(): void {
  void getBrowserFaceGuideDetector().catch(() => {});
}

export async function inspectIdCardPortraitInBrowser(
  canvas: HTMLCanvasElement,
): Promise<{detected: boolean; ready: boolean}> {
  try {
    const detector = await getBrowserFaceGuideDetector();
    const detected = await detector.detect(canvas);
    const hit = (detected.face || []).some((entry) => {
      const box = entry.box || [0, 0, 0, 0];
      return entry.boxScore >= 0.34 && Math.min(box[2] || 0, box[3] || 0) >= 18;
    });
    return {detected: hit, ready: true};
  } catch {
    return {detected: true, ready: false};
  }
}

export async function inspectCanvasFaceQuality(
  detector: BrowserHumanInstance,
  canvas: HTMLCanvasElement,
  source: 'camera' | 'upload',
  mirrored: boolean,
  targetPose: FaceTargetPose = 'front',
): Promise<FaceQualityReport> {
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) {
    throw new Error('Canvas inspection is unavailable.');
  }
  const w = canvas.width;
  const h = canvas.height;
  const imageData = ctx.getImageData(0, 0, w, h);
  const detected = await detector.detect(canvas);

  const rawFaces = (detected.face || []).filter((entry) => {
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
    const fullPatch = extractGrayscalePatchFromRgba(imageData.data, w, h, null);
    return evaluateFaceQuality({
      source,
      mirrored,
      faceCount: 0,
      primaryFace: null,
      grayPatch: fullPatch,
      strictness: 'live',
      targetPose,
    });
  }

  const primaryArea = Math.max(1, (primary.box[2] || 0) * (primary.box[3] || 0));
  const significantFaces = rawFaces.filter((f) => {
    const area = Math.max(1, (f.box[2] || 0) * (f.box[3] || 0));
    return area >= primaryArea * 0.25;
  });

  const boxRaw: [number, number, number, number] = primary.boxRaw
    ? [primary.boxRaw[0], primary.boxRaw[1], primary.boxRaw[2], primary.boxRaw[3]]
    : [
        (primary.box[0] || 0) / Math.max(1, w),
        (primary.box[1] || 0) / Math.max(1, h),
        (primary.box[2] || 0) / Math.max(1, w),
        (primary.box[3] || 0) / Math.max(1, h),
      ];

  const facePatch = extractGrayscalePatchFromRgba(imageData.data, w, h, boxRaw);
  const yawDeg = (primary.rotation?.angle?.yaw || 0) * RAD_TO_DEG;
  const pitchDeg = (primary.rotation?.angle?.pitch || 0) * RAD_TO_DEG;
  const rollDeg = (primary.rotation?.angle?.roll || 0) * RAD_TO_DEG;
  const hasMesh = Array.isArray(primary.meshRaw) && primary.meshRaw.length >= 300;

  return evaluateFaceQuality({
    source,
    mirrored,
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
    grayPatch: facePatch,
    strictness: 'live',
    targetPose,
  });
}

export async function normalizePortraitFileToCanvas(file: File): Promise<{
  canvas: HTMLCanvasElement;
  dataUrl: string;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPEG, PNG, or WEBP portrait photo.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (natW < 160 || natH < 160) {
      throw new Error('Selected photo is too small. Choose a sharper, higher-resolution portrait.');
    }
    const ratio = Math.min(1, CAPTURE_MAX_DIM / Math.max(natW, natH));
    const width = Math.max(160, Math.round(natW * ratio));
    const height = Math.max(160, Math.round(natH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) throw new Error('Canvas image processing is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return {
      canvas,
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
