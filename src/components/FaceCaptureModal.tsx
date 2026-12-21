import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {Button} from './ui/button.tsx';
import {AccountLockedError, DeviceVerificationChallengeError, api} from '../lib/api.ts';
import {
  clearPendingFaceCaptureRequest,
  getActiveFaceCaptureRequest,
  storeFaceCaptureResult,
  subscribeFaceCaptureRequest,
  type FaceCaptureRequest,
  type FaceCaptureResultPayload,
} from '../lib/faceCaptureBridge.ts';
import {
  CAPTURE_MAX_DIM,
  getBrowserFaceGuideDetector,
  inspectCanvasFaceQuality,
  invalidateBrowserFaceGuideDetector,
  type BrowserHumanInstance,
} from '../lib/faceGuideDetector.ts';
import {type FaceQualityReport, type FaceTargetPose} from '../lib/faceQuality.ts';

const DETECT_WIDTH = 360;
const LIVE_DETECT_INTERVAL_MS = 95;
const MULTI_ANGLE_ADVANCE_PAUSE_MS = 350;
const DETECTOR_LOAD_TIMEOUT_MS = 8_000;
const MAX_CONSECUTIVE_DETECT_ERRORS = 5;

type EnrollAngleKey = 'front' | 'left' | 'right' | 'up' | 'down' | 'alt_light';
type ExtraEnrollAngleKey = Exclude<EnrollAngleKey, 'front'>;

interface EnrollAngleStep {
  key: EnrollAngleKey;
  shortLabel: string;
  title: string;
  hint: string;
  optional?: boolean;
}

const ENROLL_STEPS: EnrollAngleStep[] = [
  {
    key: 'front',
    shortLabel: 'Front',
    title: 'Look straight ahead',
    hint: 'Center your face inside the oval with even light.',
  },
  {
    key: 'left',
    shortLabel: 'Left',
    title: 'Turn slightly left',
    hint: 'Gently rotate your head to your left until the ring turns green.',
  },
  {
    key: 'right',
    shortLabel: 'Right',
    title: 'Turn slightly right',
    hint: 'Gently rotate your head to your right until the ring turns green.',
  },
  {
    key: 'up',
    shortLabel: 'Up',
    title: 'Tilt chin slightly up',
    hint: 'Optional — helps verify when a camera sits lower.',
    optional: true,
  },
  {
    key: 'down',
    shortLabel: 'Down',
    title: 'Tilt chin slightly down',
    hint: 'Optional — helps verify when looking down at a phone.',
    optional: true,
  },
  {
    key: 'alt_light',
    shortLabel: 'Lighting',
    title: 'Try softer or side light',
    hint: 'Optional — slightly tilt toward/away from a light source so varied lighting matches smoothly.',
    optional: true,
  },
];

function findNextPendingEnrollStep(
  afterKey: EnrollAngleKey | null,
  capturedMap: Partial<Record<EnrollAngleKey, string>>,
  enrolledSet: ReadonlySet<EnrollAngleKey>,
): EnrollAngleStep | undefined {
  const isDone = (key: EnrollAngleKey) => Boolean(capturedMap[key] || enrolledSet.has(key));
  if (!afterKey) {
    return ENROLL_STEPS.find((step) => !isDone(step.key));
  }
  const currentIdx = ENROLL_STEPS.findIndex((step) => step.key === afterKey);
  return (
    ENROLL_STEPS.find((step, idx) => idx > currentIdx && !isDone(step.key)) ||
    ENROLL_STEPS.find((step) => step.key !== afterKey && !isDone(step.key))
  );
}

export const FaceCaptureModal: React.FC = () => {
  // The modal tracks the shared capture request, so any page can open it by
  // setting a request. No navigation happens, so the host page keeps its state.
  const session = useSyncExternalStore(
    subscribeFaceCaptureRequest,
    getActiveFaceCaptureRequest,
    () => null,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraStartSeqRef = useRef(0);
  const detectorRef = useRef<BrowserHumanInstance | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoTriggeredRef = useRef(false);
  const flashActiveRef = useRef(false);
  const snapInFlightRef = useRef(false);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captureFrameRef = useRef<() => Promise<void>>(async () => {});
  const lastSessionRef = useRef<FaceCaptureRequest | null>(null);

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [detectorState, setDetectorState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [liveReport, setLiveReport] = useState<FaceQualityReport | null>(null);
  const [stableReady, setStableReady] = useState(false);
  const [validatingSnap, setValidatingSnap] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true);
  const [flashAngle, setFlashAngle] = useState<EnrollAngleKey | null>(null);

  // Multi-angle enrollment state (active for settings_enroll & register_face)
  const [activeEnrollAngle, setActiveEnrollAngle] = useState<EnrollAngleKey>('front');
  const [capturedAngles, setCapturedAngles] = useState<Partial<Record<EnrollAngleKey, string>>>({});
  const [enrollReviewMode, setEnrollReviewMode] = useState(false);

  const isMultiAngleEnroll =
    session?.purpose === 'settings_enroll' || session?.purpose === 'register_face';
  const enrolledAngleList = session?.meta?.enrolledAngles || [];
  const enrolledAngleSet = new Set<EnrollAngleKey>(enrolledAngleList);
  const isFlexibleVerify =
    Boolean(session) &&
    !isMultiAngleEnroll &&
    session?.purpose !== 'national_id_selfie';

  const activeTargetPose: FaceTargetPose = isMultiAngleEnroll
    ? activeEnrollAngle === 'alt_light'
      ? 'flexible'
      : activeEnrollAngle
    : isFlexibleVerify
      ? 'flexible'
      : 'front';

  const autoConfirm = session ? session.autoConfirm !== false : true;
  const effectiveAutoCapture = autoCaptureEnabled && !enrollReviewMode;

  const stopStream = useCallback(() => {
    cameraStartSeqRef.current += 1;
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

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  // Fresh open: seed any already-captured/enrolled angles and jump straight to the next missing angle
  useEffect(() => {
    if (session && !lastSessionRef.current) {
      clearAdvanceTimer();
      flashActiveRef.current = false;
      snapInFlightRef.current = false;
      setPreviewDataUrl(null);
      setCameraState('idle');
      setLiveReport(null);
      setStableReady(false);
      setValidatingSnap(false);
      setErrorMessage(null);
      setSubmitting(false);
      setAutoCaptureEnabled(session.autoCapture !== false);
      setFlashAngle(null);

      const initialMap: Partial<Record<EnrollAngleKey, string>> = session.meta?.initialCaptured
        ? {...session.meta.initialCaptured}
        : {};
      const sessionEnrolledSet = new Set<EnrollAngleKey>(session.meta?.enrolledAngles || []);
      const firstPending = findNextPendingEnrollStep(null, initialMap, sessionEnrolledSet);

      setCapturedAngles(initialMap);
      if (
        (session.purpose === 'settings_enroll' || session.purpose === 'register_face') &&
        firstPending
      ) {
        setActiveEnrollAngle(firstPending.key);
        setEnrollReviewMode(false);
      } else if (
        (session.purpose === 'settings_enroll' || session.purpose === 'register_face') &&
        Object.keys(initialMap).length > 0
      ) {
        setActiveEnrollAngle('front');
        setEnrollReviewMode(true);
      } else {
        setActiveEnrollAngle('front');
        setEnrollReviewMode(false);
      }
      autoTriggeredRef.current = false;
    }
    lastSessionRef.current = session;
  }, [clearAdvanceTimer, session]);

  useEffect(() => () => clearAdvanceTimer(), [clearAdvanceTimer]);

  const closeSession = useCallback(() => {
    clearAdvanceTimer();
    clearPendingFaceCaptureRequest();
    stopStream();
  }, [clearAdvanceTimer, stopStream]);

  // Lock background scroll while the full-page modal is open
  useEffect(() => {
    if (!session) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [session]);

  const startCamera = useCallback(async () => {
    if (!session) return;
    stopStream();
    setErrorMessage(null);
    setLiveReport(null);
    setStableReady(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorMessage(
        'Live camera capture is unavailable in this browser context. Open this page in a camera-enabled browser to continue.',
      );
      return;
    }

    setCameraState('starting');
    const mySeq = cameraStartSeqRef.current + 1;
    cameraStartSeqRef.current = mySeq;
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: {ideal: 640},
            height: {ideal: 480},
          },
          audio: false,
        });
      } catch (constraintErr) {
        const name = constraintErr instanceof Error ? constraintErr.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      if (cameraStartSeqRef.current !== mySeq) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      if (cameraStartSeqRef.current !== mySeq) {
        stopStream();
        return;
      }
      setCameraState('ready');
    } catch (err) {
      if (cameraStartSeqRef.current !== mySeq) {
        return;
      }
      stopStream();
      setCameraState('error');
      const raw = err instanceof Error ? `${err.name} ${err.message}` : '';
      if (/denied|permission|notallowed/i.test(raw)) {
        setErrorMessage(
          'Camera permission was denied. Allow camera access in your browser bar, then retry camera.',
        );
      } else {
        setErrorMessage(
          'No live webcam detected or camera is busy in another app. Close other camera apps and retry.',
        );
      }
    }
  }, [session, stopStream]);

  // Load client-side face detector & mesh (fall back to manual capture + server check if slow/unavailable)
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let settled = false;
    setDetectorState(detectorRef.current ? 'ready' : 'loading');
    const fallbackTimer = detectorRef.current
      ? null
      : setTimeout(() => {
          if (!cancelled && !settled) {
            setDetectorState('unavailable');
          }
        }, DETECTOR_LOAD_TIMEOUT_MS);

    void getBrowserFaceGuideDetector()
      .then((instance) => {
        if (cancelled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        detectorRef.current = instance;
        setDetectorState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        setDetectorState('unavailable');
      });
    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [session]);

  // Camera lifecycle: runs while the modal is open and showing the live feed
  useEffect(() => {
    if (!session || previewDataUrl || enrollReviewMode) return;
    autoTriggeredRef.current = false;
    void startCamera();
    return () => {
      stopStream();
    };
  }, [enrollReviewMode, previewDataUrl, session, startCamera, stopStream]);

  // Reset trigger streak cleanly when switching target angle without blanking live guide
  useEffect(() => {
    autoTriggeredRef.current = false;
    setStableReady(false);
    setErrorMessage(null);
  }, [activeEnrollAngle]);

  // Live position, head angle, blur, and lighting inspection
  useEffect(() => {
    if (
      !session ||
      previewDataUrl ||
      enrollReviewMode ||
      cameraState !== 'ready' ||
      detectorState !== 'ready'
    ) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastRunAt = 0;
    let running = false;
    let okStreak = 0;
    let errorStreak = 0;

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }
    const canvas = analysisCanvasRef.current;

    const tick = (now: number) => {
      if (cancelled) return;
      rafId = requestAnimationFrame(tick);

      if (running || flashActiveRef.current || now - lastRunAt < LIVE_DETECT_INTERVAL_MS) return;
      const video = videoRef.current;
      const detector = detectorRef.current;
      if (
        !video ||
        !detector ||
        video.readyState < 2 ||
        video.videoWidth <= 0 ||
        video.videoHeight <= 0
      ) {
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

      void inspectCanvasFaceQuality(detector, canvas, 'camera', true, activeTargetPose)
        .then((report) => {
          if (cancelled || flashActiveRef.current) return;
          errorStreak = 0;
          setLiveReport(report);
          if (report.ok) {
            okStreak = Math.min(4, okStreak + 1);
            if (okStreak >= 2) {
              setStableReady(true);
              if (effectiveAutoCapture && !autoTriggeredRef.current && !flashActiveRef.current) {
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
          if (cancelled) return;
          errorStreak += 1;
          if (errorStreak >= MAX_CONSECUTIVE_DETECT_ERRORS) {
            detectorRef.current = null;
            invalidateBrowserFaceGuideDetector();
            setDetectorState('unavailable');
          }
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
  }, [
    activeTargetPose,
    cameraState,
    detectorState,
    effectiveAutoCapture,
    enrollReviewMode,
    previewDataUrl,
    session,
  ]);

  const submitCaptureForPurpose = useCallback(
    async (
      dataUrl: string | undefined,
      extraSamples?: Array<{angleKey: ExtraEnrollAngleKey; imageDataUrl: string}>,
    ) => {
      if (!session) return;
      const meta = session.meta || {};
      setSubmitting(true);
      setErrorMessage(null);
      try {
        let payload: FaceCaptureResultPayload;

        if (session.purpose === 'settings_enroll') {
          const res = await api.uploadFaceReference(dataUrl, extraSamples);
          payload = {
            purpose: 'settings_enroll',
            status: 'completed',
            user: res.user,
          };
        } else {
          if (!dataUrl) {
            throw new Error('Capture a clear photo first.');
          }

          switch (session.purpose) {
            case 'national_id_selfie':
            case 'register_face': {
              payload = {
                purpose: session.purpose,
                status: 'captured',
                dataUrl,
                ...(extraSamples && extraSamples.length > 0 ? {extraSamples} : {}),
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
              source: 'camera',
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
                source: 'camera',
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
                source: 'camera',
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
                closeSession();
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
              source: 'camera',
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
              source: 'camera',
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
          case 'login_face_2fa': {
            try {
              const res = await api.verifyFace2faLogin({
                challengeToken: meta.challengeToken || '',
                imageDataUrl: dataUrl,
                source: 'camera',
              });
              payload = {
                purpose: 'login_face_2fa',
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
                  purpose: 'login_face_2fa',
                  status: 'auth_error',
                  error: err,
                  identifierHint: meta.identifier || '',
                });
                closeSession();
                return;
              }
              throw err;
            }
            break;
          }
          case 'dept_verify_2fa': {
            try {
              const res = await api.verifyDepartmentAccountFace2fa({
                challengeToken: meta.challengeToken || '',
                imageDataUrl: dataUrl,
                source: 'camera',
              });
              payload = {
                purpose: 'dept_verify_2fa',
                status: 'dept_verified',
                user: res.user,
                linkToken: res.linkToken,
              };
            } catch (err) {
              if (err instanceof AccountLockedError) {
                storeFaceCaptureResult({
                  purpose: 'dept_verify_2fa',
                  status: 'auth_error',
                  error: err,
                  identifierHint: meta.identifier || '',
                });
                closeSession();
                return;
              }
              throw err;
            }
            break;
          }
          case 'login_device_challenge': {
            try {
              const res = await api.verifyDeviceChallenge({
                challengeToken: meta.challengeToken || '',
                method: 'face',
                imageDataUrl: dataUrl,
                source: 'camera',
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
                closeSession();
                return;
              }
              throw err;
            }
            break;
          }
        }
        }

        storeFaceCaptureResult(payload);
        closeSession();
      } catch (err) {
        if (!isMultiAngleEnroll && dataUrl) {
          setPreviewDataUrl(dataUrl);
        } else if (isMultiAngleEnroll) {
          setEnrollReviewMode(true);
        }
        setErrorMessage(
          err instanceof Error ? err.message : 'Verification failed. Please retake clearly.',
        );
      } finally {
        setSubmitting(false);
      }
    },
    [closeSession, isMultiAngleEnroll, session],
  );

  const handleSaveMultiAngleProfile = async () => {
    const frontUrl = capturedAngles.front;
    const frontAlreadyEnrolled =
      session?.purpose === 'settings_enroll' && enrolledAngleSet.has('front');
    if (!frontUrl && !frontAlreadyEnrolled) {
      setErrorMessage('Capture the Front angle first before saving your face profile.');
      setEnrollReviewMode(false);
      setActiveEnrollAngle('front');
      return;
    }
    const extraSamples: Array<{angleKey: ExtraEnrollAngleKey; imageDataUrl: string}> = [];
    for (const step of ENROLL_STEPS) {
      if (step.key === 'front') continue;
      const url = capturedAngles[step.key];
      if (url) {
        extraSamples.push({angleKey: step.key, imageDataUrl: url});
      }
    }
    if (session?.purpose === 'settings_enroll' && !frontUrl && extraSamples.length === 0) {
      setErrorMessage('Capture at least one new face angle to update your profile.');
      setEnrollReviewMode(false);
      return;
    }
    await submitCaptureForPurpose(frontUrl, extraSamples);
  };

  const handleCaptureFrame = async () => {
    if (!session || snapInFlightRef.current) return;
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setErrorMessage('Camera feed is still warming up. Try again in a moment.');
      return;
    }

    if (detectorState === 'ready' && liveReport && !liveReport.ok) {
      setErrorMessage(
        liveReport.primaryIssue ||
          'Adjust your head position, angle, and lighting until the guide turns green.',
      );
      return;
    }

    snapInFlightRef.current = true;
    const showBlockingSpinner = !isMultiAngleEnroll || !detectorRef.current;
    if (showBlockingSpinner) {
      setValidatingSnap(true);
    }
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
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);

      // Verify captured still frame clarity, pose, and framing before accepting
      let snapReport: FaceQualityReport | null = null;
      if (detectorRef.current) {
        try {
          snapReport = await inspectCanvasFaceQuality(
            detectorRef.current,
            canvas,
            'camera',
            false,
            activeTargetPose,
          );
        } catch {
          detectorRef.current = null;
          invalidateBrowserFaceGuideDetector();
          setDetectorState('unavailable');
          snapReport = null;
        }
      }
      if (!snapReport) {
        const {quality} = await api.checkFaceQuality({
          imageDataUrl: dataUrl,
          source: 'camera',
          targetPose: activeTargetPose,
        });
        snapReport = quality;
      }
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

      if (isMultiAngleEnroll) {
        const justCaptured = activeEnrollAngle;
        const nextMap: Partial<Record<EnrollAngleKey, string>> = {
          ...capturedAngles,
          [justCaptured]: dataUrl,
        };
        setCapturedAngles(nextMap);
        flashActiveRef.current = true;
        setFlashAngle(justCaptured);
        clearAdvanceTimer();
        advanceTimerRef.current = setTimeout(() => {
          flashActiveRef.current = false;
          setFlashAngle(null);
          const nextUnfilled = findNextPendingEnrollStep(justCaptured, nextMap, enrolledAngleSet);
          if (nextUnfilled) {
            setActiveEnrollAngle(nextUnfilled.key);
          } else {
            stopStream();
            setEnrollReviewMode(true);
          }
        }, MULTI_ANGLE_ADVANCE_PAUSE_MS);
        return;
      }

      stopStream();

      if (effectiveAutoCapture && autoConfirm) {
        await submitCaptureForPurpose(dataUrl);
        return;
      }

      setPreviewDataUrl(dataUrl);
    } catch (err) {
      autoTriggeredRef.current = false;
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to validate camera snapshot clarity.',
      );
    } finally {
      snapInFlightRef.current = false;
      if (showBlockingSpinner) {
        setValidatingSnap(false);
      }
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

  const handleSelectEnrollAngle = (angle: EnrollAngleKey) => {
    clearAdvanceTimer();
    flashActiveRef.current = false;
    setFlashAngle(null);
    setEnrollReviewMode(false);
    setActiveEnrollAngle(angle);
  };

  const handleSkipCurrentAngle = () => {
    clearAdvanceTimer();
    flashActiveRef.current = false;
    setFlashAngle(null);
    const nextUnfilled = findNextPendingEnrollStep(
      activeEnrollAngle,
      capturedAngles,
      enrolledAngleSet,
    );
    if (nextUnfilled) {
      setActiveEnrollAngle(nextUnfilled.key);
    } else {
      stopStream();
      setEnrollReviewMode(true);
    }
  };

  if (!session) return null;

  const isBusy = submitting || validatingSnap;
  const activeStep = ENROLL_STEPS.find((s) => s.key === activeEnrollAngle) || ENROLL_STEPS[0];
  const isStepReady = (key: EnrollAngleKey) =>
    Boolean(capturedAngles[key] || (session.purpose === 'settings_enroll' && enrolledAngleSet.has(key)));
  const newCapturedCount = ENROLL_STEPS.filter((s) => Boolean(capturedAngles[s.key])).length;
  const totalReadyCount = ENROLL_STEPS.filter((s) => isStepReady(s.key)).length;
  const hasFront = isStepReady('front');
  const hasCoreAngles =
    isStepReady('front') && isStepReady('left') && isStepReady('right');
  const hasPriorServerEnrollment =
    session.purpose === 'settings_enroll' && enrolledAngleSet.size > 0;
  const canSaveEnrollProfile = hasPriorServerEnrollment
    ? hasFront && newCapturedCount > 0
    : Boolean(capturedAngles.front);
  const nextAfterSkip = findNextPendingEnrollStep(
    activeEnrollAngle,
    capturedAngles,
    enrolledAngleSet,
  );

  const guideStatus: 'loading' | 'ready' | 'adjust' =
    detectorState === 'loading'
      ? 'loading'
      : detectorState === 'unavailable'
        ? 'ready'
        : stableReady && liveReport?.ok
          ? 'ready'
          : 'adjust';

  const ovalRingClass =
    flashAngle !== null
      ? 'border-emerald-300 shadow-[0_0_0_9999px_rgba(0,0,0,0.34)]'
      : guideStatus === 'ready'
        ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.40)]'
        : guideStatus === 'adjust'
          ? 'border-amber-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)]'
          : 'border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.34)]';

  const lightingBadgeText = (() => {
    if (!liveReport) return 'Checking light';
    if (!liveReport.lightingOk) return 'Adjust light';
    if (liveReport.lightingCondition === 'dim') return 'Dim · auto-boost';
    if (liveReport.lightingCondition === 'bright') return 'Bright · balanced';
    if (liveReport.lightingCondition === 'uneven') return 'Uneven · balanced';
    if (!liveReport.clarityOk) return 'Hold steady';
    return 'Sharp & clear';
  })();

  const poseBadgeText = (() => {
    if (!liveReport) return 'Detecting pose';
    if (isMultiAngleEnroll) {
      if (liveReport.poseOk) return `${activeStep.shortLabel} OK`;
      if (activeEnrollAngle === 'left') return 'Turn slightly left';
      if (activeEnrollAngle === 'right') return 'Turn slightly right';
      if (activeEnrollAngle === 'up') return 'Tilt slightly up';
      if (activeEnrollAngle === 'down') return 'Tilt slightly down';
      if (activeEnrollAngle === 'alt_light') return 'Adjust lighting';
      return 'Face straight';
    }
    if (liveReport.poseOk) return 'Angle OK';
    return 'Adjust angle';
  })();

  const guideInstruction =
    flashAngle !== null
      ? `${ENROLL_STEPS.find((s) => s.key === flashAngle)?.shortLabel || 'Angle'} angle captured.`
      : detectorState === 'loading'
        ? 'Preparing live position, angle, and lighting guide…'
        : validatingSnap
          ? isMultiAngleEnroll
            ? `Checking ${activeStep.shortLabel.toLowerCase()} angle clarity…`
            : effectiveAutoCapture && autoConfirm
              ? 'Aligned & clear — capturing & verifying automatically…'
              : 'Checking clarity, angle, and framing…'
          : detectorState === 'unavailable'
            ? isMultiAngleEnroll
              ? `${activeStep.title}, then click Capture ${activeStep.shortLabel.toLowerCase()}.`
              : 'Center your face inside the oval and hold steady before capturing.'
            : liveReport?.ok
              ? isMultiAngleEnroll
                ? effectiveAutoCapture
                  ? `${activeStep.shortLabel} angle ready — capturing…`
                  : `${activeStep.shortLabel} angle ready — click Capture angle.`
                : effectiveAutoCapture && autoConfirm
                  ? 'Aligned & clear — verifying automatically…'
                  : effectiveAutoCapture
                    ? 'Aligned & clear — capturing automatically…'
                    : 'Ready — click Capture photo when comfortable.'
              : liveReport?.primaryIssue ||
                (isMultiAngleEnroll
                  ? activeStep.hint
                  : 'Position your face comfortably inside the oval.');

  const canClickCapture =
    cameraState === 'ready' &&
    !isBusy &&
    !enrollReviewMode &&
    detectorState !== 'loading' &&
    (detectorState === 'unavailable' || Boolean(stableReady && liveReport?.ok));

  const renderDirectionArrow = () => {
    if (
      !isMultiAngleEnroll ||
      activeEnrollAngle === 'front' ||
      activeEnrollAngle === 'alt_light' ||
      cameraState !== 'ready'
    ) {
      return null;
    }
    const isLocked = guideStatus === 'ready' || flashAngle !== null;
    const toneClass = isLocked
      ? 'bg-emerald-500/90 text-white'
      : 'bg-black/65 text-white transition-colors duration-150';

    if (activeEnrollAngle === 'left') {
      return (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full ${toneClass}`}
        >
          <ArrowLeft className="h-5 w-5" />
        </span>
      );
    }
    if (activeEnrollAngle === 'right') {
      return (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full ${toneClass}`}
        >
          <ArrowRight className="h-5 w-5" />
        </span>
      );
    }
    if (activeEnrollAngle === 'up') {
      return (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full ${toneClass}`}
        >
          <ArrowUp className="h-5 w-5" />
        </span>
      );
    }
    return (
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full ${toneClass}`}
      >
        <ArrowDown className="h-5 w-5" />
      </span>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-7 sm:px-6 sm:py-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={closeSession}
          >
            <X className="h-4 w-4" />
            <span>Close capture</span>
          </Button>
          <div className="flex items-center gap-3">
            {!previewDataUrl && !enrollReviewMode && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-600 select-none dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={autoCaptureEnabled}
                  onChange={(e) => {
                    autoTriggeredRef.current = false;
                    setAutoCaptureEnabled(e.target.checked);
                  }}
                  disabled={isBusy}
                  className="h-3.5 w-3.5 rounded border-neutral-300 accent-emerald-600"
                />
                <span>Auto-capture</span>
              </label>
            )}
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
              <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
              <span>Encrypted live check</span>
            </span>
          </div>
        </div>

        <header className="border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
            {session.title}
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            {isMultiAngleEnroll
              ? 'Capture your front face plus gentle side and tilt angles so verification works smoothly across angles and everyday lighting.'
              : session.description}
          </p>
        </header>

        <section className="space-y-4">
          {/* Multi-angle selector strip for Face ID setup */}
          {isMultiAngleEnroll && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                  {enrollReviewMode
                    ? `${totalReadyCount} of ${ENROLL_STEPS.length} angles ready to save`
                    : `Step: ${activeStep.title}${activeStep.optional ? ' (optional)' : ''}`}
                </span>
                <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  {totalReadyCount}/{ENROLL_STEPS.length} ready
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {ENROLL_STEPS.map((step) => {
                  const capturedUrl = capturedAngles[step.key];
                  const alreadySaved = !capturedUrl && session.purpose === 'settings_enroll' && enrolledAngleSet.has(step.key);
                  const stepReady = Boolean(capturedUrl || alreadySaved);
                  const isActive = !enrollReviewMode && activeEnrollAngle === step.key;
                  return (
                    <button
                      key={step.key}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSelectEnrollAngle(step.key)}
                      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-lg border px-1.5 py-2 text-[11px] font-semibold transition ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : stepReady
                            ? 'border-emerald-200 bg-emerald-50/50 text-emerald-700 hover:border-emerald-400 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-300'
                            : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-600'
                      }`}
                    >
                      {stepReady ? (
                        <CheckCircle2 className="mb-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : step.key === 'alt_light' ? (
                        <Sun className="mb-0.5 h-3.5 w-3.5 opacity-60" />
                      ) : (
                        <Camera className="mb-0.5 h-3.5 w-3.5 opacity-60" />
                      )}
                      <span>{step.shortLabel}</span>
                      {alreadySaved && (
                        <span className="text-[9px] font-medium opacity-75">Saved</span>
                      )}
                      {step.optional && !stepReady && (
                        <span className="text-[9px] font-normal opacity-75">Opt</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {enrollReviewMode && isMultiAngleEnroll ? (
            <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900/70">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                    {totalReadyCount} face {totalReadyCount === 1 ? 'angle' : 'angles'} ready
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                    Previews are blurred for privacy. Click any angle to update or add it, or save your encrypted multi-angle profile now.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {ENROLL_STEPS.map((step) => {
                  const url = capturedAngles[step.key];
                  const alreadySaved = !url && session.purpose === 'settings_enroll' && enrolledAngleSet.has(step.key);
                  return (
                    <button
                      key={step.key}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSelectEnrollAngle(step.key)}
                      className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-neutral-200 bg-neutral-200/70 text-center dark:border-neutral-700 dark:bg-neutral-800"
                    >
                      {url ? (
                        <>
                          <img
                            src={url}
                            alt={`${step.shortLabel} angle preview`}
                            className="h-full w-full scale-110 object-cover blur-sm"
                          />
                          <span className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-[10px] font-semibold text-white">
                            {step.shortLabel} · Retake
                          </span>
                        </>
                      ) : alreadySaved ? (
                        <span className="flex h-full flex-col items-center justify-center gap-0.5 bg-emerald-50/80 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{step.shortLabel} · Saved</span>
                        </span>
                      ) : (
                        <span className="flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                          <Camera className="h-3.5 w-3.5 opacity-60" />
                          <span>Add {step.shortLabel}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {submitting && (
                <div className="flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>{session.busyLabel || 'Saving encrypted face angles…'}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-950 dark:border-neutral-800">
              {previewDataUrl ? (
                <img
                  src={previewDataUrl}
                  alt="Captured face preview"
                  className="h-full w-full scale-105 object-cover blur-md"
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
                      {renderDirectionArrow()}
                      {isMultiAngleEnroll && flashAngle !== null && (
                        <div
                          aria-live="polite"
                          className="pointer-events-none absolute left-1/2 top-3 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-emerald-600/95 px-3 py-1 text-[11px] font-semibold text-white shadow-sm"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {ENROLL_STEPS.find((s) => s.key === flashAngle)?.shortLabel || 'Angle'} saved
                            {nextAfterSkip ? ` · Moving to ${nextAfterSkip.shortLabel}` : ''}
                          </span>
                        </div>
                      )}
                      {isMultiAngleEnroll && liveReport && liveReport.poseProgress > 0 && flashAngle === null && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs"
                        >
                          {activeStep.shortLabel}:{' '}
                          {liveReport.poseOk ? 'Locked' : `${Math.round(liveReport.poseProgress * 100)}%`}
                        </div>
                      )}
                      {liveReport &&
                        (liveReport.lightingCondition === 'dim' ||
                          liveReport.lightingCondition === 'bright' ||
                          liveReport.lightingCondition === 'uneven') && (
                          <div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-medium text-amber-200 backdrop-blur-xs">
                            <Sun className="h-3 w-3" />
                            <span>
                              {liveReport.lightingCondition === 'dim'
                                ? 'Low-light boost'
                                : 'Light balanced'}
                            </span>
                          </div>
                        )}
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
                          : 'Checking sharpness, angle, and lighting…'}
                      </span>
                    </div>
                  )}
                  {cameraState === 'error' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 p-6 text-center text-xs text-neutral-300">
                      <Camera className="h-7 w-7 text-neutral-400" />
                      <p className="max-w-xs leading-relaxed text-neutral-300">
                        {errorMessage || 'Camera feed unavailable.'}
                      </p>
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
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {!previewDataUrl &&
            !enrollReviewMode &&
            cameraState === 'ready' &&
            detectorState === 'ready' &&
            liveReport && (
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
                    {poseBadgeText}
                  </span>
                </div>
                <div className="flex items-center justify-center gap-1.5 px-2 py-2.5">
                  {liveReport.clarityOk && liveReport.lightingOk ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                    {lightingBadgeText}
                  </span>
                </div>
              </div>
            )}

          {errorMessage && cameraState !== 'error' && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            {isMultiAngleEnroll ? (
              <span>
                Turn off Auto-capture anytime if you want extra time to adjust your head position before snapping each angle.
                {hasCoreAngles
                  ? ' Core angles complete — add Up/Down or save now.'
                  : ' Front, Left, and Right are recommended for best matching.'}
              </span>
            ) : (
              <span>
                Live camera capture only — natural head angles and everyday indoor lighting are automatically adjusted during verification.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={closeSession}
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel &amp; close</span>
            </Button>

            {isMultiAngleEnroll ? (
              <div className="flex flex-wrap items-center gap-2">
                {!enrollReviewMode && (
                  <Button
                    type="button"
                    variant={hasCoreAngles ? 'outline' : 'primary'}
                    onClick={() => void handleCaptureFrame()}
                    disabled={!canClickCapture}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>
                      {detectorState === 'loading'
                        ? 'Preparing guide…'
                        : validatingSnap
                          ? 'Checking…'
                          : isStepReady(activeEnrollAngle)
                            ? `Retake ${activeStep.shortLabel}`
                            : `Capture ${activeStep.shortLabel}`}
                    </span>
                  </Button>
                )}
                {!enrollReviewMode && hasFront && (activeStep.optional || nextAfterSkip) && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isBusy}
                    onClick={handleSkipCurrentAngle}
                  >
                    <span>{nextAfterSkip ? 'Skip angle' : 'Done'}</span>
                  </Button>
                )}
                {!enrollReviewMode && canSaveEnrollProfile && totalReadyCount < ENROLL_STEPS.length && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => {
                      clearAdvanceTimer();
                      flashActiveRef.current = false;
                      stopStream();
                      setEnrollReviewMode(true);
                    }}
                  >
                    <span>Review ({totalReadyCount})</span>
                  </Button>
                )}
                {canSaveEnrollProfile && (
                  <Button
                    type="button"
                    variant={hasCoreAngles || enrollReviewMode ? 'primary' : 'outline'}
                    disabled={isBusy}
                    onClick={() => void handleSaveMultiAngleProfile()}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {submitting
                        ? session.busyLabel || 'Saving…'
                        : hasPriorServerEnrollment
                          ? `Save ${newCapturedCount} new ${newCapturedCount === 1 ? 'angle' : 'angles'}`
                          : `Save face profile (${totalReadyCount} ${totalReadyCount === 1 ? 'angle' : 'angles'})`}
                    </span>
                  </Button>
                )}
              </div>
            ) : previewDataUrl ? (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={handleRetake} disabled={isBusy}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retake</span>
                </Button>
                <Button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void submitCaptureForPurpose(previewDataUrl)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{submitting ? session.busyLabel || 'Verifying…' : session.confirmLabel}</span>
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
                      : effectiveAutoCapture && autoConfirm
                        ? 'Capture & verify now'
                        : 'Capture photo'}
                </span>
              </Button>
            )}
          </div>
        </section>
      </main>
    </div>,
    document.body,
  );
};
