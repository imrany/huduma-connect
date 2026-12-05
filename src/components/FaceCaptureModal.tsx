import {Camera, CheckCircle2, RefreshCw, ShieldCheck, Upload, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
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
  onCapture: (dataUrl: string) => Promise<void> | void;
}

const MAX_DIM = 480;

async function normalizeImageFileToJpegDataUrl(file: File): Promise<string> {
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
    const ratio = Math.min(1, MAX_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(160, Math.round((img.naturalWidth || 640) * ratio));
    const height = Math.max(160, Math.round((img.naturalHeight || 480) * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas image processing is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const FaceCaptureModal: React.FC<FaceCaptureModalProps> = ({
  open,
  onOpenChange,
  title = 'Capture face reference',
  description = 'Look directly at the camera in even lighting. This photo is stored privately for identity verification across Huduma Hub.',
  confirmLabel = 'Use this capture',
  busyLabel = 'Saving…',
  busy = false,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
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

  useEffect(() => {
    if (!open) {
      stopStream();
      setPreviewDataUrl(null);
      setErrorMessage(null);
      setCameraState('idle');
      setSubmitting(false);
      return;
    }
    if (!previewDataUrl) {
      void startCamera();
    }
    return () => {
      stopStream();
    };
  }, [open, previewDataUrl, startCamera, stopStream]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setErrorMessage('Camera feed is still warming up. Try again in a moment.');
      return;
    }
    const ratio = Math.min(1, MAX_DIM / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(240, Math.round(video.videoWidth * ratio));
    const height = Math.max(180, Math.round(video.videoHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setErrorMessage('Could not capture frame from camera.');
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setPreviewDataUrl(dataUrl);
    stopStream();
    setErrorMessage(null);
  };

  const handleRetake = () => {
    setPreviewDataUrl(null);
    setErrorMessage(null);
  };

  const handleFileFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    try {
      const normalized = await normalizeImageFileToJpegDataUrl(file);
      stopStream();
      setPreviewDataUrl(normalized);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load portrait photo.');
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

  const isBusy = submitting || busy;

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
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div className="h-[68%] w-[44%] rounded-full border-2 border-dashed border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
                </div>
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
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void startCamera()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry camera
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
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
          <span>Remove sunglasses or hats for clearest match.</span>
          {!previewDataUrl && cameraState === 'ready' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="font-semibold text-neutral-700 underline underline-offset-2 hover:text-black dark:text-neutral-300 dark:hover:text-white"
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
            onClick={handleCaptureFrame}
            disabled={cameraState !== 'ready' || isBusy}
          >
            <Camera className="h-3.5 w-3.5" />
            Capture photo
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
};
