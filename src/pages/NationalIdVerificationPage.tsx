import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  CreditCard,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {IdCardCaptureModal} from '../components/IdCardCaptureModal.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  maskValue,
  type NationalIdVerificationItem,
  type UserProfile,
} from '../lib/api.ts';
import {
  clearRouteDraft,
  peekRouteDraft,
  saveRouteDraft,
} from '../lib/faceCaptureBridge.ts';
import {
  inspectIdCardPortraitInBrowser,
  prefetchBrowserFaceGuideDetector,
} from '../lib/faceGuideDetector.ts';
import {
  loadCanvasFromImageDataUrl,
  normalizeIdCardFileToCanvas,
} from '../lib/idCardImage.ts';
import {
  formatKenyanNationalIdKind,
  validateKenyanNationalId,
} from '../lib/nationalId.ts';
import {useGoBack} from '../lib/navigationHistory.ts';

type NationalIdPageDraft = {
  idInput: string;
  idCardDataUrl: string | null;
  idPortraitStatus: 'idle' | 'detected' | 'missing';
  ocrStatus: 'idle' | 'reading' | 'extracted' | 'not_found';
  ocrHint: string | null;
  consentAccepted: boolean;
};

export const NationalIdVerificationPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline, refreshUser} = useHuduma();
  const toast = useToast();
  const idFileInputRef = useRef<HTMLInputElement | null>(null);

  const backNav = useGoBack('/settings', 'Settings', {
    isAuthenticated: Boolean(user),
  });

  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({to: '/login'});
    }
  }, [isAuthLoading, user, navigate]);

  const initialNationalId = user?.nationalId || '';
  const isNationalIdLocked = Boolean(initialNationalId.trim());

  const myNationalIdQuery = useQuery({
    queryKey: ['my-national-id-status', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyNationalIdStatus(),
  });

  const [initialDraft] = useState(() => peekRouteDraft<NationalIdPageDraft>('national_id'));

  const [idInput, setIdInput] = useState(
    initialNationalId || initialDraft?.idInput || '',
  );
  const [revealLockedId, setRevealLockedId] = useState(false);
  const [idCardDataUrl, setIdCardDataUrl] = useState<string | null>(
    initialDraft?.idCardDataUrl ?? null,
  );
  const [idPortraitStatus, setIdPortraitStatus] = useState<'idle' | 'detected' | 'missing'>(
    initialDraft?.idPortraitStatus ?? 'idle',
  );
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'reading' | 'extracted' | 'not_found'>(
    initialDraft?.ocrStatus ?? 'idle',
  );
  const [ocrHint, setOcrHint] = useState<string | null>(() => {
    const saved = initialDraft?.ocrHint ?? null;
    if (saved && /^Captured\s+.+automatically from front ID photo\.$/i.test(saved)) {
      return null;
    }
    return saved;
  });
  const [consentAccepted, setConsentAccepted] = useState(
    initialDraft?.consentAccepted ?? false,
  );
  const [idCameraOpen, setIdCameraOpen] = useState(false);
  const [loadingIdImage, setLoadingIdImage] = useState(false);
  const [idDragging, setIdDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{
    verification: NationalIdVerificationItem;
    user: UserProfile;
  } | null>(null);

  useEffect(() => {
    if (initialNationalId) {
      setIdInput(initialNationalId);
    }
  }, [initialNationalId]);

  const isReadOnly = Boolean(
    user && user.role === 'manager' && !user.permissions?.canParticipateInChat,
  );
  const requests = myNationalIdQuery.data?.requests || [];
  const pendingRequest = requests.find((r) => r.status === 'pending_review') || null;
  const nationalIdStatus =
    myNationalIdQuery.data?.nationalIdStatus || user?.nationalIdStatus || 'unverified';
  const storedIdCardUrl =
    result?.user.nationalIdCardUrl ||
    result?.verification.idCardImageUrl ||
    myNationalIdQuery.data?.nationalIdCardUrl ||
    user?.nationalIdCardUrl ||
    null;

  // Warm up browser face guide detector as soon as this page opens so front ID portrait check is instant
  useEffect(() => {
    if (!user || isReadOnly || nationalIdStatus === 'verified' || pendingRequest) return;
    prefetchBrowserFaceGuideDetector();
  }, [user, isReadOnly, nationalIdStatus, pendingRequest]);

  const effectiveIdValue = isNationalIdLocked ? initialNationalId : idInput;
  const idValidation = validateKenyanNationalId(effectiveIdValue);

  const runVerification = useCallback(async () => {
    if (!user || submitting || !isOnline || isReadOnly || nationalIdStatus === 'verified') return;
    setErrorMessage(null);

    if (!idCardDataUrl) {
      setErrorMessage('Upload or capture a clear photo of the front of your physical ID card.');
      return;
    }
    if (!idValidation.valid) {
      setErrorMessage(
        idValidation.error ||
          'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits) in Step 2.',
      );
      document.getElementById('nid-verify-number')?.focus();
      return;
    }
    if (!consentAccepted) {
      setErrorMessage(
        'Confirm consent to verify your ID and store your encrypted ID photo securely for future Huduma services.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.verifyNationalId({
        ...(isNationalIdLocked ? {} : {nationalId: idValidation.normalized}),
        idCardDataUrl,
        consentAccepted: true,
      });
      setResult(res);
      if (res.verification.status === 'verified' || res.verification.status === 'pending_review') {
        clearRouteDraft('national_id');
      }
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({queryKey: ['my-national-id-status', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'National ID verification failed. Please retry.',
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    user,
    submitting,
    isOnline,
    isReadOnly,
    nationalIdStatus,
    idValidation.valid,
    idValidation.error,
    idValidation.normalized,
    idCardDataUrl,
    consentAccepted,
    isNationalIdLocked,
    refreshUser,
    queryClient,
  ]);

  // Continuously hold draft state while filling out ID verification so switching tabs never loses uploaded photo or input.
  useEffect(() => {
    if (!user || isReadOnly || nationalIdStatus === 'verified' || result || pendingRequest) return;
    const hasDraftData = Boolean(idCardDataUrl || idInput.trim() || consentAccepted);
    if (!hasDraftData) return;
    saveRouteDraft<NationalIdPageDraft>('national_id', {
      idInput,
      idCardDataUrl,
      idPortraitStatus,
      ocrStatus,
      ocrHint,
      consentAccepted,
    });
  }, [
    user,
    isReadOnly,
    nationalIdStatus,
    result,
    pendingRequest,
    idInput,
    idCardDataUrl,
    idPortraitStatus,
    ocrStatus,
    ocrHint,
    consentAccepted,
  ]);

  // If the user left while ID number extraction was still in flight, resume it on return.
  const resumedOcrRef = useRef(false);
  useEffect(() => {
    if (resumedOcrRef.current) return;
    if (!user || !idCardDataUrl || result || pendingRequest) return;
    if (ocrStatus !== 'reading') return;
    if (!isOnline) {
      setOcrStatus('not_found');
      setOcrHint('Offline — enter your ID number manually below.');
      return;
    }
    resumedOcrRef.current = true;
    void api
      .extractNationalIdFromFrontPhoto({idCardDataUrl})
      .then((ocrRes) => {
        if (ocrRes?.extractedIdNumber) {
          if (!isNationalIdLocked) {
            setIdInput((prev) => prev || ocrRes.extractedIdNumber || '');
          }
          setOcrStatus('extracted');
          const label = formatKenyanNationalIdKind(ocrRes.idKind);
          setOcrHint(
            isNationalIdLocked && ocrRes.extractedIdNumber !== initialNationalId.trim()
              ? `Read ${label} (${maskValue(ocrRes.extractedIdNumber, 'id')}) from card — does not match your saved account ID.`
              : null,
          );
        } else {
          setOcrStatus('not_found');
          setOcrHint('Could not read the ID number automatically — confirm or enter it manually below.');
        }
      })
      .catch(() => {
        setOcrStatus('not_found');
        setOcrHint('Could not read the ID number automatically — confirm or enter it manually below.');
      });
  }, [user, isOnline, idCardDataUrl, ocrStatus, result, pendingRequest, isNationalIdLocked, initialNationalId]);

  if (isAuthLoading || !user) return null;

  const processNormalizedIdCard = async (dataUrl: string, canvas: HTMLCanvasElement) => {
    setIdCardDataUrl(dataUrl);
    setLoadingIdImage(false);

    saveRouteDraft<NationalIdPageDraft>('national_id', {
      idInput,
      idCardDataUrl: dataUrl,
      idPortraitStatus: 'idle',
      ocrStatus: 'reading',
      ocrHint: 'Reading ID number and portrait from front card photo…',
      consentAccepted,
    });

    const [preCheck, ocrRes] = await Promise.all([
      inspectIdCardPortraitInBrowser(canvas),
      isOnline
        ? api.extractNationalIdFromFrontPhoto({idCardDataUrl: dataUrl}).catch(() => null)
        : Promise.resolve(null),
    ]);

    const portraitDetected = Boolean(preCheck.detected || ocrRes?.portraitDetected);
    const nextPortraitStatus: 'idle' | 'detected' | 'missing' =
      preCheck.ready || ocrRes
        ? portraitDetected
          ? 'detected'
          : 'missing'
        : 'idle';
    if (preCheck.ready || ocrRes) {
      setIdPortraitStatus(nextPortraitStatus);
    }

    let nextIdInput = idInput;
    let nextOcrStatus: 'idle' | 'reading' | 'extracted' | 'not_found' = 'not_found';
    let nextOcrHint: string | null = null;

    if (ocrRes?.extractedIdNumber) {
      if (!isNationalIdLocked) {
        nextIdInput = ocrRes.extractedIdNumber;
        setIdInput(ocrRes.extractedIdNumber);
      }
      nextOcrStatus = 'extracted';
      setOcrStatus('extracted');
      const label = formatKenyanNationalIdKind(ocrRes.idKind);
      if (isNationalIdLocked && ocrRes.extractedIdNumber !== initialNationalId.trim()) {
        nextOcrHint = `Read ${label} (${maskValue(ocrRes.extractedIdNumber, 'id')}) from card — does not match your saved account ID.`;
      }
      setOcrHint(nextOcrHint);
    } else {
      setOcrStatus('not_found');
      nextOcrHint = isOnline
        ? 'Could not read the ID number automatically — confirm or enter it manually below.'
        : 'Offline — enter your ID number manually below.';
      setOcrHint(nextOcrHint);
    }

    const existingDraft = peekRouteDraft<NationalIdPageDraft>('national_id');
    if (existingDraft && existingDraft.idCardDataUrl === dataUrl) {
      saveRouteDraft<NationalIdPageDraft>('national_id', {
        ...existingDraft,
        idInput: isNationalIdLocked ? existingDraft.idInput : nextIdInput || existingDraft.idInput,
        idPortraitStatus: nextPortraitStatus,
        ocrStatus: nextOcrStatus,
        ocrHint: nextOcrHint,
      });
    }
  };

  const handleIdFileSelected = async (file: File | undefined) => {
    if (!file || submitting) return;
    setErrorMessage(null);
    setLoadingIdImage(true);
    setIdPortraitStatus('idle');
    setOcrStatus('reading');
    setOcrHint('Reading ID number and portrait from front card photo…');
    try {
      const {dataUrl, canvas} = await normalizeIdCardFileToCanvas(file);
      await processNormalizedIdCard(dataUrl, canvas);
    } catch (err) {
      setLoadingIdImage(false);
      setOcrStatus('idle');
      setOcrHint(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to process the ID card photo.',
      );
    }
  };

  const handleIdCameraCaptured = async (dataUrl: string) => {
    if (submitting) return;
    setErrorMessage(null);
    setLoadingIdImage(true);
    setIdPortraitStatus('idle');
    setOcrStatus('reading');
    setOcrHint('Reading ID number and portrait from front card photo…');
    try {
      const canvas = await loadCanvasFromImageDataUrl(dataUrl);
      await processNormalizedIdCard(dataUrl, canvas);
    } catch (err) {
      setLoadingIdImage(false);
      setOcrStatus('idle');
      setOcrHint(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to process the captured ID card photo.',
      );
    }
  };

  const handleCancelPending = async (requestId: number) => {
    if (canceling || !isOnline) return;
    setCanceling(true);
    try {
      await api.cancelNationalIdRequest(requestId);
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({queryKey: ['my-national-id-status', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.info('Pending National ID review cancelled.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not cancel the National ID request.',
      );
    } finally {
      setCanceling(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification();
  };

  const handleRetry = () => {
    clearRouteDraft('national_id');
    setResult(null);
    setErrorMessage(null);
    setIdCardDataUrl(null);
    setIdPortraitStatus('idle');
    setOcrStatus('idle');
    setOcrHint(null);
  };

  const handleExitPage = () => {
    clearRouteDraft('national_id');
    backNav.goBack();
  };

  return (
    <div className="min-h-screen text-neutral-900 dark:text-neutral-100">
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={handleExitPage} disabled={submitting}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>
          {nationalIdStatus === 'verified' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Currently verified</span>
            </span>
          )}
        </div>

        <header className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-red-600 dark:text-red-400" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              Verify Kenyan National ID
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            Upload or capture the front of your physical ID card to extract your ID number and verify automatically.
          </p>
        </header>

        {isReadOnly ? (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-5 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            Read-only manager accounts cannot submit National ID verification checks.
          </div>
        ) : result ? (
          <div className="space-y-6">
            {result.verification.status === 'verified' && (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0 space-y-2">
                    <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-200">
                      Identity verified automatically ({formatKenyanNationalIdKind(result.verification.idKind)})
                    </h2>
                    <p className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-300">
                      {result.verification.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5" />
                        ID photo is encrypted and saved for future Huduma desk requests
                      </span>
                    </div>
                  </div>
                </div>
                {storedIdCardUrl && (
                  <div
                    className="max-w-xs overflow-hidden rounded-lg border border-emerald-200 bg-neutral-950 dark:border-emerald-900/60"
                    title="Blurred for privacy and security"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden">
                      <MediaImage
                        src={storedIdCardUrl}
                        alt="Encrypted front ID card saved on account (blurred for security)"
                        draggable={false}
                        wrapperClassName="h-full w-full pointer-events-none select-none"
                        className="h-full w-full scale-110 object-cover blur-md pointer-events-none select-none"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/95"
                      >
                        <Lock className="h-5 w-5 drop-shadow" />
                      </span>
                    </div>
                    <div className="border-t border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-neutral-950 dark:text-emerald-300">
                      Encrypted ID photo saved (blurred for security)
                    </div>
                  </div>
                )}
              </div>
            )}

            {result.verification.status === 'pending_review' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-5 dark:border-amber-900/60 dark:bg-amber-950/30">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0 space-y-2">
                    <h2 className="text-base font-bold text-amber-950 dark:text-amber-200">
                      Queued for administrator review
                    </h2>
                    <p className="text-sm leading-relaxed text-amber-900 dark:text-amber-300">
                      {result.verification.summary}
                    </p>
                    <p className="inline-flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Your ID photo is kept encrypted for administrator review and future requests.
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {result.verification.status === 'rejected' && (
              <div className="rounded-xl border border-red-200 bg-red-50/80 p-5 dark:border-red-900/60 dark:bg-red-950/30">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="min-w-0 space-y-2">
                    <h2 className="text-base font-bold text-red-950 dark:text-red-200">
                      Verification did not match
                    </h2>
                    <p className="text-sm leading-relaxed text-red-900 dark:text-red-300">
                      {result.verification.summary}
                    </p>
                    <p className="inline-flex items-center gap-1 text-xs font-medium text-red-800 dark:text-red-300">
                      <Lock className="h-3.5 w-3.5" />
                      Submitted photo remains stored securely encrypted for audit records. You can retry with clearer lighting.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {result.verification.status === 'rejected' ? (
                <>
                  <Button type="button" variant="outline" onClick={backNav.goBack}>
                    Back to Settings
                  </Button>
                  <Button type="button" onClick={handleRetry}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try again
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={backNav.goBack}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Done
                </Button>
              )}
            </div>
          </div>
        ) : pendingRequest ? (
          <div className="space-y-5 rounded-xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-amber-950 dark:text-amber-200">
                    Verification pending administrator review
                  </h2>
                </div>
                <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  {formatKenyanNationalIdKind(pendingRequest.idKind)} ·{' '}
                  <span className="font-mono">
                    {maskValue(pendingRequest.nationalIdNumber, 'id')}
                  </span>
                </p>
                <p className="text-sm text-amber-900 dark:text-amber-300">
                  {pendingRequest.summary}
                </p>
                <p className="inline-flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Encrypted ID photo is safely retained for review and future desk activities.
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-amber-200/80 pt-4 dark:border-amber-900/50">
              <Button type="button" variant="outline" size="sm" onClick={backNav.goBack}>
                Back to Settings
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={canceling || !isOnline}
                onClick={() => void handleCancelPending(pendingRequest.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{canceling ? 'Cancelling…' : 'Cancel pending review'}</span>
              </Button>
            </div>
          </div>
        ) : nationalIdStatus === 'verified' ? (
          <div className="space-y-5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 flex-1 space-y-2">
                <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-200">
                  Identity already verified (
                  {formatKenyanNationalIdKind(
                    myNationalIdQuery.data?.nationalIdKind || user.nationalIdKind,
                  )}
                  )
                </h2>
                <p className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-300">
                  Your Kenyan National ID / Maisha Namba is verified and locked on this account. Your encrypted ID photo is retained securely for future desk services and document requests.
                </p>
                {effectiveIdValue && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                    <span className="font-mono">
                      {revealLockedId ? effectiveIdValue : maskValue(effectiveIdValue, 'id')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealLockedId((v) => !v)}
                      className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-black dark:hover:text-white"
                    >
                      <Lock className="h-3 w-3" />
                      <span>{revealLockedId ? 'Mask ID' : 'Reveal ID'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {storedIdCardUrl && (
              <div
                className="max-w-xs overflow-hidden rounded-lg border border-emerald-200 bg-neutral-950 dark:border-emerald-900/60"
                title="Blurred for privacy and security"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <MediaImage
                    src={storedIdCardUrl}
                    alt="Encrypted verified Kenyan ID card front (blurred for security)"
                    draggable={false}
                    wrapperClassName="h-full w-full pointer-events-none select-none"
                    className="h-full w-full scale-110 object-cover blur-md pointer-events-none select-none"
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/95"
                  >
                    <Lock className="h-5 w-5 drop-shadow" />
                  </span>
                </div>
                <div className="flex items-center gap-1.5 border-t border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-neutral-950 dark:text-emerald-300">
                  <Lock className="h-3 w-3 shrink-0" />
                  <span>Encrypted ID card retained (blurred for security)</span>
                </div>
              </div>
            )}

            <div className="flex justify-end border-t border-emerald-200/80 pt-4 dark:border-emerald-900/50">
              <Button type="button" onClick={backNav.goBack}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Layer 1: Front of Physical ID Card (Upload or Camera Capture) */}
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-5 dark:border-neutral-800 dark:bg-neutral-900/50">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                    <CreditCard className="h-4 w-4 text-red-600" />
                    1. Front of ID card
                  </span>
                  <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    Upload or capture a clear, glare-free photo of your Kenyan National ID or Maisha card front. Your ID number is read automatically from this photo.
                  </p>
                </div>
                {idCardDataUrl && (
                  <span
                    className={`text-xs font-semibold ${
                      idPortraitStatus === 'missing'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {idPortraitStatus === 'detected'
                      ? 'Portrait detected'
                      : idPortraitStatus === 'missing'
                        ? 'Check front portrait'
                        : 'Ready'}
                  </span>
                )}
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
                className={`mt-4 overflow-hidden rounded-lg border border-dashed transition ${
                  idDragging
                    ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20'
                    : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'
                }`}
              >
                {idCardDataUrl ? (
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-neutral-950 sm:w-56 dark:border-neutral-800">
                      <img
                        src={idCardDataUrl}
                        alt="Uploaded physical ID card front preview"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2 text-xs">
                      {ocrStatus === 'reading' ? (
                        <p className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                          <span>Reading ID number from front card…</span>
                        </p>
                      ) : ocrHint ? (
                        <p
                          className={
                            ocrStatus === 'extracted'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {ocrHint}
                        </p>
                      ) : (
                        <p className="font-medium text-neutral-700 dark:text-neutral-300">
                          Front ID photo ready
                        </p>
                      )}
                      {idPortraitStatus === 'missing' && (
                        <p className="text-amber-700 dark:text-amber-400">
                          No portrait detected yet — make sure this photo shows the front side of your ID clearly without glare.
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 px-4 py-8 text-center text-xs text-neutral-600 dark:text-neutral-400">
                    {loadingIdImage ? (
                      <RefreshCw className="h-6 w-6 animate-spin text-neutral-400" />
                    ) : (
                      <CreditCard className="h-6 w-6 text-neutral-400" />
                    )}
                    <div className="space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-white">
                        {loadingIdImage ? 'Preparing image…' : 'Upload or capture front of ID card'}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Drag &amp; drop an image here, choose a file (JPEG, PNG, WEBP), or take a live photo
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loadingIdImage || submitting}
                        onClick={() => idFileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Upload photo
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loadingIdImage || submitting}
                        onClick={() => setIdCameraOpen(true)}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Capture with camera
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <input
                ref={idFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleIdFileSelected(file);
                }}
              />

              {idCardDataUrl && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loadingIdImage || submitting}
                    onClick={() => idFileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Replace photo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loadingIdImage || submitting}
                    onClick={() => setIdCameraOpen(true)}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Retake with camera
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={loadingIdImage || submitting}
                    onClick={() => {
                      setIdCardDataUrl(null);
                      setIdPortraitStatus('idle');
                      setOcrStatus('idle');
                      setOcrHint(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </Button>
                </div>
              )}
            </div>

            {/* Layer 2: Captured / Confirmed Document Number */}
            <div className="space-y-2 rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="nid-verify-number"
                  className="text-sm font-semibold text-neutral-900 dark:text-white"
                >
                  2. Document number (captured from front ID or enter manually)
                </label>
                {isNationalIdLocked ? (
                  <button
                    type="button"
                    onClick={() => setRevealLockedId((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{revealLockedId ? 'Mask ID' : 'Reveal ID'}</span>
                  </button>
                ) : (
                  idInput.trim() && (
                    <span
                      className={`text-xs font-semibold ${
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
                  className="bg-neutral-50 font-mono text-sm dark:bg-neutral-900"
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
                  placeholder="Auto-fills from front ID photo or enter 7–9 digits"
                  className="font-mono text-sm"
                />
              )}

              {!isNationalIdLocked && idInput.trim() && !idValidation.valid && (
                <p className="text-xs text-red-600 dark:text-red-400">{idValidation.error}</p>
              )}
              {idValidation.valid && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Detected document type: {idValidation.label} ({idValidation.normalized.length} digits)
                </p>
              )}
            </div>

            {/* Layer 3: Consent & encrypted ID retention */}
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs leading-relaxed text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-300">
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
                I agree that the system may read my ID number, verify my uploaded or captured ID photo, and keep an encrypted copy on my account for future Huduma services.
              </span>
            </label>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300"
              >
                {errorMessage}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {submitting
                  ? 'Verifying National ID…'
                  : !isOnline
                    ? 'Reconnect to the internet to verify your National ID.'
                    : !idCardDataUrl
                      ? 'Upload or capture a photo of the front of your ID card to continue.'
                      : ocrStatus === 'reading'
                        ? 'Reading ID number from your front ID photo…'
                        : !consentAccepted
                          ? 'Check the consent agreement above to enable verification.'
                          : !idValidation.valid
                            ? 'Confirm or enter your 7–9 digit ID number in step 2, then click Verify National ID.'
                            : 'Ready to verify your National ID.'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={handleExitPage}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={
                    submitting ||
                    !isOnline ||
                    !idCardDataUrl ||
                    !consentAccepted ||
                    ocrStatus === 'reading'
                  }
                >
                  {submitting ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  {submitting ? 'Verifying National ID…' : 'Verify National ID'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </main>

      <IdCardCaptureModal
        open={idCameraOpen}
        onClose={() => setIdCameraOpen(false)}
        onCapture={(dataUrl) => void handleIdCameraCaptured(dataUrl)}
      />
    </div>
  );
};
