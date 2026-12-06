import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api} from '../lib/api.ts';
import {
  RAD_TO_DEG,
  evaluateFaceQuality,
  extractGrayscalePatchFromRgba,
  type FaceQualityReport,
} from '../lib/faceQuality.ts';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';

export interface FaceCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  confirmLabel?: string;
  busyLabel?: string;
  busy?: boolean;
  autoCapture?: boolean;
  autoConfirm?: boolean;
  onCapture: (dataUrl: string) => Promise<void> | void;
}

const MAX_DIM = 640;
const DETECT_WIDTH = 360;
const LIVE_DETECT_INTERVAL_MS = 95;

interface BrowserHumanFace {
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

interface BrowserHumanInstance {
  load: () => Promise<void>;
  init: () => Promise<void>;
  detect: (input: HTMLCanvasElement) => Promise<{face?: BrowserHumanFace[]}>;
}

let browserHumanPromise: Promise<BrowserHumanInstance> | null = null;

async function getBrowserFaceGuideDetector(): Promise<BrowserHumanInstance> {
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

    const backends: Array<'webgl' | 'wasm' | 'cpu'> = ['webgl', 'wasm', 'cpu'];
    let lastErr: unknown = null;

    for (const backend of backends) {
      try {
        const instance = new HumanCtor({
          backend,
          wasmPath: '/api/face-models/',
          modelBasePath: '/api/face-models/',
          cacheModels: true,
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

async function inspectCanvasFaceQuality(
  detector: BrowserHumanInstance,
  canvas: HTMLCanvasElement,
  source: 'camera' | 'upload',
  mirrored: boolean,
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
    return entry.boxScore >= 0.42 && Math.min(box[2] || 0, box[3] || 0) >= 24;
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
  });
}

async function normalizeImageFileToCanvas(file: File): Promise<{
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
    const ratio = Math.min(1, MAX_DIM / Math.max(natW, natH));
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

export const FaceCaptureModal: React.FC<FaceCaptureModalProps> = ({
  open,
  onOpenChange,
  title = 'Capture face reference',
  description = 'Look directly at the camera in even lighting. Hold steady until position, pose, and focus turn green.',
  confirmLabel = 'Use this capture',
  busyLabel = 'Saving…',
  busy = false,
  autoCapture = false,
  autoConfirm = false,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const detectorRef = useRef<BrowserHumanInstance | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoTriggeredRef = useRef(false);
  const captureFrameRef = useRef<() => Promise<void>>(async () => {});

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [detectorState, setDetectorState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [liveReport, setLiveReport] = useState<FaceQualityReport | null>(null);
  const [stableReady, setStableReady] = useState(false);
  const [validatingSnap, setValidatingSnap] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setErrorMessage(null);
    setLiveReport(null);
    setStableReady(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorMessage(
        'Live camera capture is unavailable in this browser context. You can upload a clear portrait photo instead.',
      );
      return;
    }

    setCameraState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: {ideal: 640},
          height: {ideal: 480},
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState('ready');
    } catch (err) {
      stopStream();
      setCameraState('error');
      const raw = err instanceof Error ? err.message : '';
      if (/denied|permission|notallowed/i.test(raw)) {
        setErrorMessage(
          'Camera permission was denied. Allow camera access in your browser bar or upload a clear portrait photo below.',
        );
      } else {
        setErrorMessage(
          'No live webcam detected or camera is busy in another app. Retry or upload a clear portrait photo below.',
        );
      }
    }
  }, [stopStream]);

  // Load lightweight client-side face detector & mesh once when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDetectorState(detectorRef.current ? 'ready' : 'loading');
    void getBrowserFaceGuideDetector()
      .then((instance) => {
        if (cancelled) return;
        detectorRef.current = instance;
        setDetectorState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setDetectorState('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Camera lifecycle
  useEffect(() => {
    if (!open) {
      stopStream();
      autoTriggeredRef.current = false;
      setPreviewDataUrl(null);
      setLiveReport(null);
      setStableReady(false);
      setValidatingSnap(false);
      setErrorMessage(null);
      setCameraState('idle');
      setSubmitting(false);
      return;
    }
    if (!previewDataUrl) {
      autoTriggeredRef.current = false;
      void startCamera();
    }
    return () => {
      stopStream();
    };
  }, [open, previewDataUrl, startCamera, stopStream]);

  // Real-time live camera frame analysis for position, pose, blur, and lighting
  useEffect(() => {
    if (!open || previewDataUrl || cameraState !== 'ready' || detectorState !== 'ready') {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastRunAt = 0;
    let running = false;
    let okStreak = 0;

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }
    const canvas = analysisCanvasRef.current;

    const tick = (now: number) => {
      if (cancelled) return;
      rafId = requestAnimationFrame(tick);

      if (running || now - lastRunAt < LIVE_DETECT_INTERVAL_MS) return;
      const video = videoRef.current;
      const detector = detectorRef.current;
      if (!video || !detector || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }

      const scale = Math.min(1, DETECT_WIDTH / Math.max(video.videoWidth, video.videoHeight));
      const targetW = Math.max(160, Math.round(video.videoWidth * scale));
      const targetH = Math.max(120, Math.round(video.videoHeight * scale));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) return;

      running = true;
      lastRunAt = now;
      ctx.drawImage(video, 0, 0, targetW, targetH);

      void inspectCanvasFaceQuality(detector, canvas, 'camera', true)
        .then((report) => {
          if (cancelled) return;
          setLiveReport(report);
          if (report.ok) {
            okStreak = Math.min(4, okStreak + 1);
            if (okStreak >= 2) {
              setStableReady(true);
              if (autoCapture && !autoTriggeredRef.current) {
                autoTriggeredRef.current = true;
                void captureFrameRef.current();
              }
            }
          } else {
            okStreak = 0;
            setStableReady(false);
          }
        })
        .catch(() => {
          // Skip transient frame error
        })
        .finally(() => {
          running = false;
        });
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [autoCapture, cameraState, detectorState, open, previewDataUrl]);

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setErrorMessage('Camera feed is still warming up. Try again in a moment.');
      return;
    }

    if (detectorState === 'ready' && liveReport && !liveReport.ok) {
      setErrorMessage(
        liveReport.primaryIssue ||
          'Adjust your head position, pose, and lighting until the guide turns green.',
      );
      return;
    }

    setValidatingSnap(true);
    setErrorMessage(null);
    try {
      const ratio = Math.min(1, MAX_DIM / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.max(240, Math.round(video.videoWidth * ratio));
      const height = Math.max(180, Math.round(video.videoHeight * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      if (!ctx) {
        setErrorMessage('Could not capture frame from camera.');
        return;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);

      // Verify the captured still frame itself (catches shutter-moment motion blur or turn)
      if (detectorRef.current) {
        const snapReport = await inspectCanvasFaceQuality(
          detectorRef.current,
          canvas,
          'camera',
          false,
        );
        if (!snapReport.ok) {
          autoTriggeredRef.current = false;
          setErrorMessage(
            snapReport.issueCode === 'blurry'
              ? 'Captured picture was blurry — hold steady for a moment and capture again.'
              : snapReport.primaryIssue ||
                  'Captured frame was unclear or poorly aligned. Please retake.',
          );
          return;
        }
      } else {
        const {quality} = await api.checkFaceQuality({imageDataUrl: dataUrl, source: 'camera'});
        if (!quality.ok) {
          autoTriggeredRef.current = false;
          setErrorMessage(
            quality.primaryIssue ||
              'Captured picture was blurry or misaligned. Please retake.',
          );
          return;
        }
      }

      stopStream();
      if (autoCapture && autoConfirm) {
        setSubmitting(true);
        try {
          await onCapture(dataUrl);
          onOpenChange(false);
          return;
        } catch (err) {
          setPreviewDataUrl(dataUrl);
          setErrorMessage(err instanceof Error ? err.message : 'Failed to save face capture.');
          return;
        } finally {
          setSubmitting(false);
        }
      }

      setPreviewDataUrl(dataUrl);
    } catch (err) {
      autoTriggeredRef.current = false;
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to validate camera snapshot clarity.',
      );
    } finally {
      setValidatingSnap(false);
    }
  };

  captureFrameRef.current = handleCaptureFrame;

  const handleRetake = () => {
    autoTriggeredRef.current = false;
    setPreviewDataUrl(null);
    setLiveReport(null);
    setStableReady(false);
    setErrorMessage(null);
  };

  const handleFileFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setValidatingSnap(true);
    try {
      const normalized = await normalizeImageFileToCanvas(file);

      // Check local browser detector if loaded, then run authoritative server validation
      if (detectorRef.current) {
        const clientQuality = await inspectCanvasFaceQuality(
          detectorRef.current,
          normalized.canvas,
          'upload',
          false,
        );
        if (!clientQuality.ok) {
          setErrorMessage(
            clientQuality.primaryIssue ||
              'Selected photo does not show a clear, forward-facing, centered portrait.',
          );
          return;
        }
      }

      const {quality} = await api.checkFaceQuality({
        imageDataUrl: normalized.dataUrl,
        source: 'upload',
      });
      if (!quality.ok) {
        setErrorMessage(
          quality.primaryIssue ||
            'Selected photo is blurry, off-angle, or poorly framed. Choose a clear front-facing portrait.',
        );
        return;
      }

      stopStream();
      setPreviewDataUrl(normalized.dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load portrait photo.');
    } finally {
      setValidatingSnap(false);
    }
  };

  const handleConfirm = async () => {
    if (!previewDataUrl || submitting || busy) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onCapture(previewDataUrl);
      onOpenChange(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save face capture.');
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = submitting || busy || validatingSnap;
  const guideStatus: 'loading' | 'ready' | 'adjust' =
    detectorState === 'loading'
      ? 'loading'
      : detectorState === 'unavailable'
        ? 'ready'
        : stableReady && liveReport?.ok
          ? 'ready'
          : 'adjust';

  const ovalRingClass =
    guideStatus === 'ready'
      ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.40)]'
      : guideStatus === 'adjust'
        ? 'border-amber-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)]'
        : 'border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.34)]';

  const guideInstruction =
    detectorState === 'loading'
      ? 'Preparing live position, pose, and focus guide…'
      : validatingSnap
        ? autoCapture && autoConfirm
          ? 'Selfie captured — finishing automatically…'
          : 'Checking clarity, pose, and framing…'
        : detectorState === 'unavailable'
          ? 'Center your face inside the oval and hold steady before capturing.'
          : liveReport?.ok
            ? autoCapture
              ? 'Aligned & clear — capturing automatically…'
              : 'Position, pose, and sharpness look good — click Capture photo.'
            : liveReport?.primaryIssue ||
              'Position your face inside the oval and look straight ahead.';

  const canClickCapture =
    cameraState === 'ready' &&
    !isBusy &&
    detectorState !== 'loading' &&
    (detectorState === 'unavailable' || Boolean(stableReady && liveReport?.ok));

  return (
    <Dialog open={open} onOpenChange={onOpenChange} maxWidthClassName="max-w-lg">
      <DialogHeader onClose={() => onOpenChange(false)}>
        <DialogTitle className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-red-600" />
          <span>{title}</span>
        </DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <DialogBody className="space-y-4">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-950 dark:border-neutral-800">
          {previewDataUrl ? (
            <img
              src={previewDataUrl}
              alt="Captured face preview"
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full -scale-x-100 object-cover"
              />
              {cameraState === 'ready' && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center pb-7"
                  >
                    <div
                      className={`h-[66%] w-[44%] rounded-full border-2 border-dashed transition-colors duration-150 ${ovalRingClass}`}
                    />
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/65 to-transparent px-4 pb-2.5 pt-6 text-center">
                    <p className="text-xs font-medium text-white">{guideInstruction}</p>
                  </div>
                </>
              )}
              {cameraState === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950/85 text-xs text-neutral-300">
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  <span>Starting camera…</span>
                </div>
              )}
              {validatingSnap && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950/75 text-xs text-white">
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  <span>Checking sharpness, pose, and position…</span>
                </div>
              )}
              {cameraState === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 p-6 text-center text-xs text-neutral-300">
                  <Camera className="h-7 w-7 text-neutral-400" />
                  <p className="max-w-xs leading-relaxed text-neutral-300">
                    {errorMessage || 'Camera feed unavailable.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void startCamera()}
                      disabled={isBusy}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry camera
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isBusy}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload portrait
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {!previewDataUrl && cameraState === 'ready' && detectorState === 'ready' && liveReport && (
          <div className="grid grid-cols-3 divide-x divide-neutral-200 rounded-lg border border-neutral-200 bg-neutral-50 text-xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-center gap-1.5 px-2 py-2">
              {liveReport.positionOk ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                {liveReport.positionOk ? 'Position centered' : 'Adjust position'}
              </span>
            </div>
            <div className="flex items-center justify-center gap-1.5 px-2 py-2">
              {liveReport.poseOk ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                {liveReport.poseOk ? 'Straight pose' : 'Face straight'}
              </span>
            </div>
            <div className="flex items-center justify-center gap-1.5 px-2 py-2">
              {liveReport.clarityOk && liveReport.lightingOk ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                {liveReport.clarityOk && liveReport.lightingOk ? 'Sharp & clear' : 'Unclear / blur'}
              </span>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => void handleFileFallback(e)}
        />

        {errorMessage && cameraState !== 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <span>Blurry, off-angle, cropped, or dark photos are automatically rejected.</span>
          {!previewDataUrl && cameraState === 'ready' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="font-semibold text-neutral-700 underline underline-offset-2 hover:text-black disabled:opacity-50 dark:text-neutral-300 dark:hover:text-white"
            >
              Upload portrait photo instead
            </button>
          )}
        </div>
      </DialogBody>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isBusy}>
          <X className="h-3.5 w-3.5" />
          Cancel
        </Button>

        {previewDataUrl ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleRetake} disabled={isBusy}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retake
            </Button>
            <Button onClick={() => void handleConfirm()} disabled={isBusy}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isBusy ? busyLabel : confirmLabel}
            </Button>
          </div>
        ) : (
          <Button
            onClick={() => void handleCaptureFrame()}
            disabled={!canClickCapture}
          >
            <Camera className="h-3.5 w-3.5" />
            {detectorState === 'loading'
              ? 'Preparing guide…'
              : validatingSnap
                ? 'Checking…'
                : 'Capture photo'}
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
};
