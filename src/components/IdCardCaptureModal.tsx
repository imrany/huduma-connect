import {
  Camera,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  ShieldCheck,
  SwitchCamera,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button} from './ui/button.tsx';

const MAX_CAPTURE_DIM = 960;

export interface IdCardCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
  title?: string;
  description?: string;
}

export const IdCardCaptureModal: React.FC<IdCardCaptureModalProps> = ({
  open,
  onClose,
  onCapture,
  title = 'Capture front of National ID card',
  description = 'Place the front of your physical Kenyan National ID or Maisha card inside the frame in clear, even lighting.',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [onClose, stopStream]);

  // Reset modal state whenever opened
  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }
    setPreviewDataUrl(null);
    setErrorMessage(null);
    setCameraState('idle');
  }, [open, stopStream]);

  // Lock background scroll while full-screen capture modal is open
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const startCamera = useCallback(async () => {
    if (!open) return;
    stopStream();
    setErrorMessage(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorMessage(
        'Live camera capture is unavailable in this browser context. Upload a photo instead or open this page in a camera-enabled browser.',
      );
      return;
    }

    setCameraState('starting');
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: {ideal: facingMode},
            width: {ideal: 1280},
            height: {ideal: 720},
          },
          audio: false,
        });
      } catch {
        // Fallback to any default camera (e.g. desktop webcam without facingMode support)
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      if (navigator.mediaDevices.enumerateDevices) {
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const videoInputs = devices.filter((d) => d.kind === 'videoinput');
            setHasMultipleCameras(videoInputs.length > 1);
          })
          .catch(() => {});
      }

      setCameraState('ready');
    } catch (err) {
      stopStream();
      setCameraState('error');
      const raw = err instanceof Error ? err.message : '';
      if (/denied|permission|notallowed/i.test(raw)) {
        setErrorMessage(
          'Camera permission was denied. Allow camera access in your browser bar, then retry camera.',
        );
      } else {
        setErrorMessage(
          'No camera detected or camera is busy in another app. Close other camera apps and retry.',
        );
      }
    }
  }, [facingMode, open, stopStream]);

  useEffect(() => {
    if (!open || previewDataUrl) return;
    void startCamera();
    return () => {
      stopStream();
    };
  }, [open, previewDataUrl, startCamera, stopStream]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setErrorMessage('Camera stream is still warming up. Hold steady for a moment and retry.');
      return;
    }

    const natW = video.videoWidth;
    const natH = video.videoHeight;
    if (natW < 240 || natH < 180) {
      setErrorMessage('Camera resolution is too low. Try switching cameras or uploading a sharp photo.');
      return;
    }

    const ratio = Math.min(1, MAX_CAPTURE_DIM / Math.max(natW, natH));
    const width = Math.max(240, Math.round(natW * ratio));
    const height = Math.max(180, Math.round(natH * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setErrorMessage('Canvas image capture is unavailable in this browser.');
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopStream();
    setPreviewDataUrl(dataUrl);
    setErrorMessage(null);
  };

  const handleRetake = () => {
    setPreviewDataUrl(null);
    setErrorMessage(null);
  };

  const handleConfirm = () => {
    if (!previewDataUrl) return;
    const captured = previewDataUrl;
    stopStream();
    onCapture(captured);
    onClose();
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
            <X className="h-4 w-4" />
            <span>Close capture</span>
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
            <span>Live ID card camera capture</span>
          </span>
        </div>

        <header className="border-b border-neutral-200 pb-5 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-red-600" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              {title}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
        </header>

        <section className="space-y-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-950 dark:border-neutral-800">
            {previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Captured front ID card preview"
                className="h-full w-full object-contain"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />
                {cameraState === 'ready' && (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 pb-10"
                    >
                      <div className="aspect-[1.586/1] w-[84%] max-w-md rounded-xl border-2 border-dashed border-white/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                    </div>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/60 to-transparent px-4 pb-2.5 pt-6 text-center">
                      <p className="text-xs font-medium text-white">
                        Align the front of your National ID or Maisha card inside the rectangle and keep numbers glare-free.
                      </p>
                    </div>
                  </>
                )}
                {cameraState === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950/85 text-xs text-neutral-300">
                    <RefreshCw className="h-5 w-5 animate-spin" />
                    <span>Starting camera…</span>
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
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry camera
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>

          {errorMessage && cameraState !== 'error' && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Hold steady in bright lighting without flash reflection over your ID number, then tap Capture ID photo.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={handleClose}>
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </Button>
              {!previewDataUrl && hasMultipleCameras && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={cameraState === 'starting'}
                  onClick={() =>
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  <span>Switch camera</span>
                </Button>
              )}
            </div>

            {previewDataUrl ? (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={handleRetake}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retake</span>
                </Button>
                <Button type="button" onClick={handleConfirm}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Use ID photo</span>
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                onClick={handleCaptureFrame}
                disabled={cameraState !== 'ready'}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Capture ID photo</span>
              </Button>
            )}
          </div>
        </section>
      </main>
    </div>,
    document.body,
  );
};
