import {useBlocker, useNavigate} from '@tanstack/react-router';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {
  AccountLockedError,
  DeviceVerificationChallengeError,
  api,
} from '../lib/api.ts';
import {
  clearPendingFaceCaptureRequest,
  getPendingFaceCaptureRequest,
  storeFaceCaptureResult,
  type FaceCaptureRequest,
  type FaceCaptureResultPayload,
} from '../lib/faceCaptureBridge.ts';
import {
  CAPTURE_MAX_DIM,
  getBrowserFaceGuideDetector,
  inspectCanvasFaceQuality,
  normalizePortraitFileToCanvas,
  type BrowserHumanInstance,
} from '../lib/faceGuideDetector.ts';
import {type FaceQualityReport} from '../lib/faceQuality.ts';

const DETECT_WIDTH = 360;
const LIVE_DETECT_INTERVAL_MS = 95;

export const FaceCapturePage: React.FC = () => {
  const navigate = useNavigate();

  // Read request once when the dedicated capture page mounts
  const [session] = useState<FaceCaptureRequest | null>(() =>
    getPendingFaceCaptureRequest(),
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const detectorRef = useRef<BrowserHumanInstance | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoTriggeredRef = useRef(false);
  const captureFrameRef = useRef<() => Promise<void>>(async () => {});
  const bypassLeaveGuardRef = useRef(!session);

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [captureSource, setCaptureSource] = useState<'camera' | 'upload'>('camera');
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

  // Warn user if clicking Back (browser back or in-page back) without completing capture
  const blocker = useBlocker({
    shouldBlockFn: () => !bypassLeaveGuardRef.current,
    enableBeforeUnload: () => !bypassLeaveGuardRef.current,
    withResolver: true,
  });

  const navigateBackCompleted = useCallback(
    (returnHref: string) => {
      bypassLeaveGuardRef.current = true;
      clearPendingFaceCaptureRequest();
      stopStream();
      void navigate({href: returnHref, replace: true});
    },
    [navigate, stopStream],
  );

  const startCamera = useCallback(async () => {
    if (!session) return;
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
  }, [session, stopStream]);

  // Load client-side face detector & mesh
  useEffect(() => {
    if (!session) return;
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
  }, [session]);

  // Camera lifecycle
  useEffect(() => {
    if (!session) return;
    if (!previewDataUrl) {
      autoTriggeredRef.current = false;
      void startCamera();
    }
    return () => {
      stopStream();
    };
  }, [previewDataUrl, session, startCamera, stopStream]);

  // Live position, pose, blur, and lighting inspection
  useEffect(() => {
    if (!session || previewDataUrl || cameraState !== 'ready' || detectorState !== 'ready') {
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
              if (session.autoCapture && !autoTriggeredRef.current) {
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
  }, [cameraState, detectorState, previewDataUrl, session]);

  const submitCaptureForPurpose = useCallback(
    async (dataUrl: string, source: 'camera' | 'upload') => {
      if (!session) return;
      const meta = session.meta || {};
      setSubmitting(true);
      setErrorMessage(null);
      try {
        let payload: FaceCaptureResultPayload;

        switch (session.purpose) {
          case 'national_id_selfie':
          case 'register_face': {
            payload = {
              purpose: session.purpose,
              status: 'captured',
              dataUrl,
            };
            break;
          }
          case 'settings_enroll': {
            const res = await api.uploadFaceReference(dataUrl);
            payload = {
              purpose: 'settings_enroll',
              status: 'completed',
              user: res.user,
            };
            break;
          }
          case 'settings_self_check':
          case 'settings_phone_change': {
            const res = await api.verifyLiveFace({
              imageDataUrl: dataUrl,
              purpose:
                session.purpose === 'settings_phone_change'
                  ? 'phone_change'
                  : 'self_check',
            });
            payload = {
              purpose: session.purpose,
              status: 'completed',
              verification: res.verification,
            };
            break;
          }
          case 'settings_link_device': {
            const res = await api.linkCurrentDevice({
              method: 'face',
              imageDataUrl: dataUrl,
              source,
            });
            payload = {
              purpose: 'settings_link_device',
              status: 'completed',
              message: res.message,
            };
            break;
          }
          case 'chat_inquiry': {
            if (!meta.channelSlug || !meta.userId) {
              throw new Error('Missing inquiry verification context.');
            }
            const res = await api.submitInquiryFaceVerification(
              meta.channelSlug,
              meta.userId,
              {
                imageDataUrl: dataUrl,
                verificationId: meta.verificationId,
                enrollIfMissing: Boolean(meta.enrollIfMissing),
                source,
              },
            );
            payload = {
              purpose: 'chat_inquiry',
              status: 'completed',
              verification: res.verification,
            };
            break;
          }
          case 'login_face': {
            try {
              const res = await api.loginWithFace({
                identifier: meta.identifier || '',
                imageDataUrl: dataUrl,
                acceptedTerms: meta.acceptedTerms !== false,
                source,
              });
              payload = {
                purpose: 'login_face',
                status: 'signed_in',
                token: res.token,
                user: res.user,
              };
            } catch (err) {
              if (
                err instanceof DeviceVerificationChallengeError ||
                err instanceof AccountLockedError
              ) {
                storeFaceCaptureResult({
                  purpose: 'login_face',
                  status: 'auth_error',
                  error: err,
                  identifierHint: meta.identifier || '',
                });
                navigateBackCompleted(session.returnTo);
                return;
              }
              throw err;
            }
            break;
          }
          case 'login_unlock': {
            const res = await api.unlockAccount({
              identifier: meta.identifier || '',
              method: 'face',
              imageDataUrl: dataUrl,
              source,
            });
            payload = {
              purpose: 'login_unlock',
              status: 'unlocked',
              message: res.message,
            };
            break;
          }
          case 'login_recovery': {
            const res = await api.requestFaceRecovery({
              identifier: meta.identifier || '',
              imageDataUrl: dataUrl,
              source,
            });
            payload = {
              purpose: 'login_recovery',
              status: 'recovery_verified',
              resetToken: res.resetToken,
              email: res.email,
              message: res.message,
            };
            break;
          }
          case 'login_device_challenge': {
            try {
              const res = await api.verifyDeviceChallenge({
                challengeToken: meta.challengeToken || '',
                method: 'face',
                imageDataUrl: dataUrl,
                source,
              });
              payload = {
                purpose: 'login_device_challenge',
                status: 'signed_in',
                token: res.token,
                user: res.user,
              };
            } catch (err) {
              if (err instanceof AccountLockedError) {
                storeFaceCaptureResult({
                  purpose: 'login_device_challenge',
                  status: 'auth_error',
                  error: err,
                  identifierHint: meta.identifier || '',
                });
                navigateBackCompleted(session.returnTo);
                return;
              }
              throw err;
            }
            break;
          }
        }

        storeFaceCaptureResult(payload);
        navigateBackCompleted(session.returnTo);
      } catch (err) {
        setPreviewDataUrl(dataUrl);
        setErrorMessage(
          err instanceof Error ? err.message : 'Verification failed. Please retake clearly.',
        );
      } finally {
        setSubmitting(false);
      }
    },
    [navigateBackCompleted, session],
  );

  const handleCaptureFrame = async () => {
    if (!session) return;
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
      const ratio = Math.min(1, CAPTURE_MAX_DIM / Math.max(video.videoWidth, video.videoHeight));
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

      // Verify captured still frame clarity, pose, and framing before accepting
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
      setCaptureSource('camera');

      if (session.autoCapture && session.autoConfirm) {
        await submitCaptureForPurpose(dataUrl, 'camera');
        return;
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
    if (!file || !session) return;
    setErrorMessage(null);
    setValidatingSnap(true);
    try {
      const normalized = await normalizePortraitFileToCanvas(file);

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
      setCaptureSource('upload');
      setPreviewDataUrl(normalized.dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load portrait photo.');
    } finally {
      setValidatingSnap(false);
    }
  };

  const handleRequestGoBack = () => {
    if (!session) {
      void navigate({to: '/centre'});
      return;
    }
    void navigate({href: session.returnTo, replace: true});
  };

  if (!session) {
    return (
      <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <OfflineBanner />
        <main className="mx-auto max-w-lg space-y-5 px-4 py-16 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-red-600" />
          <h1 className="font-display text-xl font-bold text-black dark:text-white">
            No active face capture session
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Start face capture from Settings, National ID verification, Sign In, or a service desk thread so the app knows where to return once completed.
          </p>
          <div className="pt-2">
            <Button type="button" onClick={() => void navigate({to: '/centre'})}>
              <ArrowLeft className="h-4 w-4" />
              <span>Return to Huduma Hub</span>
            </Button>
          </div>
        </main>
      </div>
    );
  }

  const isBusy = submitting || validatingSnap;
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
        ? session.autoCapture && session.autoConfirm
          ? 'Selfie captured — verifying automatically…'
          : 'Checking clarity, pose, and framing…'
        : detectorState === 'unavailable'
          ? 'Center your face inside the oval and hold steady before capturing.'
          : liveReport?.ok
            ? session.autoCapture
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
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <OfflineBanner />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={handleRequestGoBack}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to {session.returnLabel}</span>
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
            <span>Encrypted face check</span>
          </span>
        </div>

        <header className="border-b border-neutral-200 pb-5 dark:border-neutral-800">
          <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
            {session.title}
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            {session.description}
          </p>
        </header>

        <section className="space-y-4">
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
                {(validatingSnap || submitting) && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950/75 text-xs text-white">
                    <RefreshCw className="h-5 w-5 animate-spin" />
                    <span>
                      {submitting
                        ? session.busyLabel || 'Verifying & returning…'
                        : 'Checking sharpness, pose, and position…'}
                    </span>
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
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void startCamera()}
                        disabled={isBusy}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry camera
                      </Button>
                      <Button
                        type="button"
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
              <div className="flex items-center justify-center gap-1.5 px-2 py-2.5">
                {liveReport.positionOk ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                  {liveReport.positionOk ? 'Position centered' : 'Adjust position'}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2 py-2.5">
                {liveReport.poseOk ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                  {liveReport.poseOk ? 'Straight pose' : 'Face straight'}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2 py-2.5">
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
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={handleRequestGoBack}
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel &amp; go back</span>
            </Button>

            {previewDataUrl ? (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={handleRetake} disabled={isBusy}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retake</span>
                </Button>
                <Button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void submitCaptureForPurpose(previewDataUrl, captureSource)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{submitting ? session.busyLabel || 'Saving…' : session.confirmLabel}</span>
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                onClick={() => void handleCaptureFrame()}
                disabled={!canClickCapture}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>
                  {detectorState === 'loading'
                    ? 'Preparing guide…'
                    : validatingSnap
                      ? 'Checking…'
                      : 'Capture photo'}
                </span>
              </Button>
            )}
          </div>
        </section>
      </main>

      {/* Warning confirmation if user clicks Back before completing capture */}
      <Dialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') {
            blocker.reset();
          }
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader
          onClose={() => {
            if (blocker.status === 'blocked') blocker.reset();
          }}
        >
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>Leave without completing capture?</span>
          </DialogTitle>
          <DialogDescription>
            Your face capture is not complete yet. If you leave now, you will return to{' '}
            {session.returnLabel} without saving a captured photo.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (blocker.status === 'blocked') blocker.reset();
            }}
          >
            Stay &amp; continue
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              bypassLeaveGuardRef.current = true;
              clearPendingFaceCaptureRequest();
              stopStream();
              if (blocker.status === 'blocked') {
                blocker.proceed();
              }
            }}
          >
            Leave capture
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
