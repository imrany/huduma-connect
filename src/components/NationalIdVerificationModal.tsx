import {
  AlertCircle,
  Camera,
  CheckCircle2,
  CreditCard,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {
  api,
  maskValue,
  type NationalIdVerificationItem,
  type UserProfile,
} from '../lib/api.ts';
import {
  formatKenyanNationalIdKind,
  validateKenyanNationalId,
} from '../lib/nationalId.ts';
import {FaceCaptureModal} from './FaceCaptureModal.tsx';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';
import {Input} from './ui/input.tsx';

export interface NationalIdVerificationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialNationalId?: string;
  isNationalIdLocked?: boolean;
  onCompleted?: (result: {
    verification: NationalIdVerificationItem;
    user: UserProfile;
  }) => Promise<void> | void;
}

const MAX_ID_CARD_DIM = 1600;

async function normalizeIdCardFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a JPEG, PNG, or WEBP photo of the front of your ID card.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ID card photo must be under 12 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected ID card image.'));
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (natW < 240 || natH < 180) {
      throw new Error('ID card photo resolution is too low. Capture a sharper, closer photo.');
    }

    const ratio = Math.min(1, MAX_ID_CARD_DIM / Math.max(natW, natH));
    const width = Math.max(240, Math.round(natW * ratio));
    const height = Math.max(180, Math.round(natH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const NationalIdVerificationModal: React.FC<NationalIdVerificationModalProps> = ({
  open,
  onOpenChange,
  initialNationalId = '',
  isNationalIdLocked = false,
  onCompleted,
}) => {
  const idFileInputRef = useRef<HTMLInputElement | null>(null);

  const [idInput, setIdInput] = useState(initialNationalId);
  const [revealLockedId, setRevealLockedId] = useState(false);
  const [idCardDataUrl, setIdCardDataUrl] = useState<string | null>(null);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [captureSelfieOpen, setCaptureSelfieOpen] = useState(false);
  const [loadingIdImage, setLoadingIdImage] = useState(false);
  const [idDragging, setIdDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{
    verification: NationalIdVerificationItem;
    user: UserProfile;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setIdCardDataUrl(null);
      setSelfieDataUrl(null);
      setConsentAccepted(false);
      setCaptureSelfieOpen(false);
      setLoadingIdImage(false);
      setIdDragging(false);
      setSubmitting(false);
      setErrorMessage(null);
      setResult(null);
      setRevealLockedId(false);
      return;
    }
    setIdInput(initialNationalId || '');
  }, [open, initialNationalId]);

  const effectiveIdValue = isNationalIdLocked ? initialNationalId : idInput;
  const idValidation = validateKenyanNationalId(effectiveIdValue);

  const handleIdFileSelected = async (file: File | undefined) => {
    if (!file || submitting) return;
    setErrorMessage(null);
    setLoadingIdImage(true);
    try {
      const dataUrl = await normalizeIdCardFileToDataUrl(file);
      setIdCardDataUrl(dataUrl);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to process the ID card photo.',
      );
    } finally {
      setLoadingIdImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!idValidation.valid) {
      setErrorMessage(idValidation.error || 'Enter a valid Kenyan National ID or Maisha Namba.');
      return;
    }
    if (!idCardDataUrl) {
      setErrorMessage('Upload or capture a clear photo of the front of your physical ID card.');
      return;
    }
    if (!selfieDataUrl) {
      setErrorMessage('Capture a live selfie to match against your physical ID portrait.');
      return;
    }
    if (!consentAccepted) {
      setErrorMessage(
        'Confirm consent for temporary biometric matching and automatic photo deletion.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.verifyNationalId({
        ...(isNationalIdLocked ? {} : {nationalId: idValidation.normalized}),
        idCardDataUrl,
        selfieDataUrl,
        consentAccepted: true,
      });
      setResult(res);
      if (onCompleted) {
        await onCompleted(res);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'National ID verification failed. Please retry.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = () => {
    setResult(null);
    setErrorMessage(null);
    setIdCardDataUrl(null);
    setSelfieDataUrl(null);
  };

  return (
    <>
      <Dialog
        open={open && !captureSelfieOpen}
        onOpenChange={(nextOpen) => {
          if (submitting) return;
          onOpenChange(nextOpen);
        }}
        maxWidthClassName="max-w-2xl"
      >
        <DialogHeader
          onClose={() => {
            if (!submitting) onOpenChange(false);
          }}
        >
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-red-600" />
            <span>Verify Kenyan National ID</span>
          </DialogTitle>
          <DialogDescription>
            Format check, local portrait comparison against a live selfie, and automatic deletion of raw photos.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <>
            <DialogBody className="space-y-4">
              {result.verification.status === 'verified' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                        Identity verified ({formatKenyanNationalIdKind(result.verification.idKind)})
                      </h3>
                      <p className="text-xs leading-relaxed text-emerald-900 dark:text-emerald-300">
                        {result.verification.summary}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                        {typeof result.verification.matchConfidence === 'number' && (
                          <span>Biometric match: {result.verification.matchConfidence}%</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Trash2 className="h-3 w-3" />
                          Raw ID &amp; selfie photos deleted immediately
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {result.verification.status === 'pending_review' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                        Queued for administrator review
                      </h3>
                      <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-300">
                        {result.verification.summary}
                      </p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">
                        Encrypted temporary photos are kept only for admin inspection and are automatically purged on decision or within 24 hours (expires{' '}
                        {new Date(result.verification.expiresAt).toLocaleString()}).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {result.verification.status === 'rejected' && (
                <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-red-950 dark:text-red-200">
                        Verification did not match
                      </h3>
                      <p className="text-xs leading-relaxed text-red-900 dark:text-red-300">
                        {result.verification.summary}
                      </p>
                      <p className="inline-flex items-center gap-1 text-[11px] font-medium text-red-800 dark:text-red-300">
                        <Trash2 className="h-3 w-3" />
                        Both uploaded photos were automatically deleted.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              {result.verification.status === 'rejected' ? (
                <>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    Close
                  </Button>
                  <Button type="button" onClick={handleRetry}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try again
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={() => onOpenChange(false)}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Done
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <DialogBody className="space-y-5">
              {/* Layer 1: Format validation */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="nid-verify-number"
                    className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                  >
                    1. Document number (National ID or Maisha Namba)
                  </label>
                  {isNationalIdLocked ? (
                    <button
                      type="button"
                      onClick={() => setRevealLockedId((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                    >
                      <Lock className="h-3 w-3" />
                      <span>{revealLockedId ? 'Mask ID' : 'Reveal ID'}</span>
                    </button>
                  ) : (
                    idInput.trim() && (
                      <span
                        className={`text-[11px] font-semibold ${
                          idValidation.valid
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {idValidation.valid
                          ? `${idValidation.label} (${idValidation.normalized.length} digits)`
                          : 'Invalid format'}
                      </span>
                    )
                  )}
                </div>

                {isNationalIdLocked ? (
                  <Input
                    id="nid-verify-number"
                    type="text"
                    readOnly
                    value={revealLockedId ? initialNationalId : maskValue(initialNationalId, 'id')}
                    className="bg-neutral-50 font-mono text-sm dark:bg-neutral-950"
                  />
                ) : (
                  <Input
                    id="nid-verify-number"
                    type="text"
                    inputMode="numeric"
                    required
                    value={idInput}
                    onChange={(e) => {
                      setIdInput(e.target.value);
                      setErrorMessage(null);
                    }}
                    placeholder="e.g. 34567890 or 9-digit Maisha Namba"
                    className="font-mono text-sm"
                  />
                )}

                {!isNationalIdLocked && idInput.trim() && !idValidation.valid && (
                  <p className="text-xs text-red-600 dark:text-red-400">{idValidation.error}</p>
                )}
                {idValidation.valid && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Detected document type: {idValidation.label} ({idValidation.normalized.length} digits)
                  </p>
                )}
              </div>

              {/* Layer 2: Physical ID Card + Live Selfie */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                        <CreditCard className="h-3.5 w-3.5 text-red-600" />
                        2. Front of ID card
                      </span>
                      {idCardDataUrl && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Ready
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Clear, glare-free photo of your Kenyan National ID or Maisha card front showing the portrait.
                    </p>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIdDragging(true);
                    }}
                    onDragLeave={() => setIdDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIdDragging(false);
                      void handleIdFileSelected(e.dataTransfer.files?.[0]);
                    }}
                    className={`mt-3 overflow-hidden rounded-lg border border-dashed transition ${
                      idDragging
                        ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20'
                        : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'
                    }`}
                  >
                    {idCardDataUrl ? (
                      <div className="relative aspect-[4/3] w-full bg-neutral-950">
                        <img
                          src={idCardDataUrl}
                          alt="Uploaded physical ID card front preview"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={loadingIdImage || submitting}
                        onClick={() => idFileInputRef.current?.click()}
                        className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                      >
                        {loadingIdImage ? (
                          <RefreshCw className="h-5 w-5 animate-spin" />
                        ) : (
                          <Upload className="h-5 w-5 text-neutral-400" />
                        )}
                        <span className="font-medium">
                          {loadingIdImage ? 'Reading image…' : 'Upload or capture ID card front'}
                        </span>
                        <span className="text-[11px] text-neutral-400">JPEG, PNG, or WEBP</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={idFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleIdFileSelected(file);
                    }}
                  />

                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={loadingIdImage || submitting}
                      onClick={() => idFileInputRef.current?.click()}
                      className="w-full"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {idCardDataUrl ? 'Replace ID card photo' : 'Choose ID card photo'}
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                        <Camera className="h-3.5 w-3.5 text-red-600" />
                        3. Live selfie check
                      </span>
                      {selfieDataUrl && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Ready
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Live selfie compared locally against the portrait on your physical ID card.
                    </p>
                  </div>

                  <div className="mt-3 overflow-hidden rounded-lg border border-dashed border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900">
                    {selfieDataUrl ? (
                      <div className="aspect-[4/3] w-full bg-neutral-950">
                        <img
                          src={selfieDataUrl}
                          alt="Live selfie capture preview"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setCaptureSelfieOpen(true)}
                        className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                      >
                        <Camera className="h-5 w-5 text-neutral-400" />
                        <span className="font-medium">Take live selfie</span>
                        <span className="text-[11px] text-neutral-400">Guided quality check</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => setCaptureSelfieOpen(true)}
                      className="w-full"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {selfieDataUrl ? 'Retake live selfie' : 'Capture live selfie'}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Layer 3: Consent & automatic photo deletion */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 text-xs leading-relaxed text-neutral-700 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => {
                    setConsentAccepted(e.target.checked);
                    setErrorMessage(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                />
                <span>
                  I consent to comparing my physical ID portrait with my live selfie to verify my account. Raw ID and selfie photos are automatically deleted right after instant decision, or purged once administrator review finishes (maximum 24 hours).
                </span>
              </label>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
                >
                  {errorMessage}
                </div>
              )}
            </DialogBody>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submitting ||
                  !idValidation.valid ||
                  !idCardDataUrl ||
                  !selfieDataUrl ||
                  !consentAccepted
                }
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {submitting ? 'Verifying ID & matching face…' : 'Verify National ID'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>

      <FaceCaptureModal
        open={captureSelfieOpen}
        onOpenChange={setCaptureSelfieOpen}
        title="Capture live selfie for ID check"
        description="Look directly at the camera in even lighting so your live portrait matches your Kenyan National ID card."
        confirmLabel="Use this selfie"
        onCapture={(dataUrl) => {
          setSelfieDataUrl(dataUrl);
          setErrorMessage(null);
        }}
      />
    </>
  );
};
