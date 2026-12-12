import {useQuery} from '@tanstack/react-query';
import {Link, Navigate, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  Copy,
  CreditCard,
  Download,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  ScanFace,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';
import {IdCardCaptureModal} from '../components/IdCardCaptureModal.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {KenyaLocationPicker} from '../components/KenyaLocationPicker.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {NumberedTitle, StepProgressHeader} from '../components/StepProgressHeader.tsx';
import {TermsCheckbox} from '../components/TermsConsentCheckbox.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {AuthField as Field} from '../components/ui/form-field.tsx';
import {Input} from '../components/ui/input.tsx';
import {AuthPasswordInput as PasswordInput} from '../components/ui/password-input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, setAuthToken, type UserProfile} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {
  clearRouteDraft,
  peekRouteDraft,
  saveRouteDraft,
  setPendingFaceCaptureRequest,
  useConsumeFaceCaptureResults,
} from '../lib/faceCaptureBridge.ts';
import {bannerReveal, FAST_TRANSITION} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {formatKenyanNationalIdKind, validateKenyanNationalId} from '../lib/nationalId.ts';
import {validateKenyanLocationInput, type LocationSource} from '../data/kenyaLocations.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {deriveDepartmentShortCode} from '../lib/shortCode.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {writeCachedBootstrap} from '../lib/pwaCache.ts';
import {usePersistedInput, usePasswordVisibility} from '../lib/usePersistedInput.ts';

type RegisterMode = 'citizen' | 'department';

const inputCls =
  'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:border-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500';
const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50';
const outlineBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800';

const VERIFIED_DEPT_ACCOUNT_STORAGE_KEY = 'reg-verifiedDeptAccount';

type VerifiedDeptAccountState = {
  user: UserProfile;
  linkToken: string;
};

const MAX_REG_ID_CARD_DIM = 960;

async function normalizeRegIdCardFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a JPEG, PNG, or WEBP photo of the front of your ID card.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ID card photo must be under 12 MB.');
  }

  const drawToCanvas = (source: HTMLImageElement | ImageBitmap, w: number, h: number) => {
    const ratio = Math.min(1, MAX_REG_ID_CARD_DIM / Math.max(w, h));
    const width = Math.max(240, Math.round(w * ratio));
    const height = Math.max(180, Math.round(h * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }
    ctx.drawImage(source, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      return drawToCanvas(bitmap, bitmap.width || 240, bitmap.height || 180);
    } catch {
      // Fall through to HTMLImageElement decoding
    } finally {
      bitmap?.close();
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected ID card image.'));
      el.src = objectUrl;
    });
    return drawToCanvas(img, img.naturalWidth || 240, img.naturalHeight || 180);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function isDeptLinkTokenUnexpired(token: string): boolean {
  if (!token.startsWith('dlt_')) return false;
  const raw = token.slice('dlt_'.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return false;
  try {
    const base64 = raw.slice(0, dotIdx).replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const parsed = JSON.parse(window.atob(padded)) as {exp?: unknown};
    return typeof parsed.exp === 'number' && parsed.exp > Math.floor(Date.now() / 1000) + 15;
  } catch {
    return false;
  }
}

function readVerifiedDeptAccount(): VerifiedDeptAccountState | null {
  try {
    const raw = window.sessionStorage.getItem(VERIFIED_DEPT_ACCOUNT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VerifiedDeptAccountState> | null;
    if (
      parsed &&
      typeof parsed.linkToken === 'string' &&
      isDeptLinkTokenUnexpired(parsed.linkToken) &&
      parsed.user &&
      typeof parsed.user.id === 'number' &&
      typeof parsed.user.email === 'string'
    ) {
      return {user: parsed.user, linkToken: parsed.linkToken};
    }
    window.sessionStorage.removeItem(VERIFIED_DEPT_ACCOUNT_STORAGE_KEY);
  } catch {
    // Ignore storage errors or malformed payloads
  }
  return null;
}

function writeVerifiedDeptAccount(value: VerifiedDeptAccountState | null): void {
  try {
    if (!value) {
      window.sessionStorage.removeItem(VERIFIED_DEPT_ACCOUNT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(VERIFIED_DEPT_ACCOUNT_STORAGE_KEY, JSON.stringify(value));
    }
  } catch {
    // Ignore storage errors
  }
}

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {mode?: string; join?: string};
  const {user, isAuthLoading, isOnline, signInWithSession, logout} = useHuduma();
  const toast = useToast();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: async () => {
      const res = await api.getBootstrapStatus();
      writeCachedBootstrap(res);
      return res;
    },
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const backNav = useGoBack(
    user ? '/channels/general' : '/centre',
    user ? 'workspace' : bootstrap?.branding?.centerName || 'home',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
    },
  );

  const initialMode: RegisterMode = searchParams?.mode === 'department' ? 'department' : 'citizen';
  const [mode, setMode] = useState<RegisterMode>(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const registerCentreName = bootstrap?.branding?.centerName || 'Huduma Centre';
  useDocumentSeo(
    {
      title:
        mode === 'department'
          ? `Register Department Desk — ${registerCentreName} | Huduma Hub`
          : `Citizen Registration — ${registerCentreName} | Huduma Hub`,
      description:
        mode === 'department'
          ? `Register an official government department service desk at ${registerCentreName} on Huduma Hub.`
          : `Create your citizen account to message reception and department desks privately at ${registerCentreName}.`,
      path: '/register',
      image: bootstrap?.branding?.heroImageUrl || '/og-image.png',
      imageAlt: `${registerCentreName} — Huduma Hub Registration`,
      siteName: 'Huduma Hub',
    },
    '/register',
  );

  // Step position and terms are persisted too, so a reload returns people to where they were.
  const [citizenStepRaw, setCitizenStepRaw] = usePersistedInput('1', {storageKey: 'reg-citizenStep'});
  const [deptStepRaw, setDeptStepRaw] = usePersistedInput('1', {storageKey: 'reg-deptStep'});
  const [acceptedTermsRaw, setAcceptedTermsRaw] = usePersistedInput('', {
    storageKey: 'reg-acceptedTerms',
  });
  const acceptedTerms = acceptedTermsRaw === '1';
  const setAcceptedTerms = (v: boolean) => setAcceptedTermsRaw(v ? '1' : '');
  const citizenStep: 1 | 2 = citizenStepRaw === '2' ? 2 : 1;

  // Account fields (shared by both flows)
  const [fullName, setFullName] = usePersistedInput('', {storageKey: 'reg-fullName'});
  const [email, setEmail] = usePersistedInput('', {storageKey: 'reg-email'});
  const [recoveryEmail, setRecoveryEmail] = usePersistedInput('', {storageKey: 'reg-recoveryEmail'});
  const [phone, setPhone] = usePersistedInput('', {storageKey: 'reg-phone'});
  const [nationalId, setNationalId] = usePersistedInput('', {storageKey: 'reg-nationalId'});
  const [location, setLocation] = usePersistedInput('', {storageKey: 'reg-location'});
  const [locationSourceRaw, setLocationSourceRaw] = usePersistedInput('self_declared', {
    storageKey: 'reg-locationSource',
  });
  const locationSource: LocationSource =
    locationSourceRaw === 'gps_verified' ? 'gps_verified' : 'self_declared';
  const setLocationSource = (next: LocationSource) => setLocationSourceRaw(next);
  const [locationVerificationTokenRaw, setLocationVerificationTokenRaw] = usePersistedInput('', {
    storageKey: 'reg-locationToken',
  });
  const locationVerificationToken = locationVerificationTokenRaw || null;
  const setLocationVerificationToken = (next: string | null) =>
    setLocationVerificationTokenRaw(next ?? '');
  const [registerDraft] = useState(() =>
    peekRouteDraft<{
      password: string;
      confirmPassword: string;
      citizenPasscode: string;
      officerPasscode: string;
      existingPassword: string;
      existingPasscode: string;
      selectedOnboardingDeptIds: number[];
      faceCaptureDataUrl?: string | null;
    }>('register'),
  );

  const [password, setPassword] = useState(registerDraft?.password ?? '');
  const passwordVis = usePasswordVisibility();
  const [confirmPassword, setConfirmPassword] = useState(
    registerDraft?.confirmPassword ?? '',
  );
  const confirmPasswordVis = usePasswordVisibility();
  const [citizenPasscode, setCitizenPasscode] = useState(
    registerDraft?.citizenPasscode ?? '',
  );
  const citizenPasscodeVis = usePasswordVisibility();
  const [officerPasscode, setOfficerPasscode] = useState(
    registerDraft?.officerPasscode ?? '',
  );
  const officerPasscodeVis = usePasswordVisibility();
  const [faceCaptureDataUrl, setFaceCaptureDataUrl] = useState<string | null>(
    registerDraft?.faceCaptureDataUrl ?? null,
  );
  const [regIdCardDataUrl, setRegIdCardDataUrl] = useState<string | null>(null);
  const [regIdKind, setRegIdKind] = useState<'national_id' | 'maisha_namba' | null>(null);
  const [regIdOcrStatus, setRegIdOcrStatus] = useState<'idle' | 'reading' | 'extracted' | 'not_found'>(
    'idle',
  );
  const [regIdOcrHint, setRegIdOcrHint] = useState<string | null>(null);
  const [regIdProcessing, setRegIdProcessing] = useState(false);
  const regIdFileInputRef = useRef<HTMLInputElement | null>(null);
  const [regIdDragging, setRegIdDragging] = useState(false);
  const [idCameraOpen, setIdCameraOpen] = useState(false);

  useConsumeFaceCaptureResults(['register_face'], (capture) => {
    if (capture.status === 'captured') {
      setFaceCaptureDataUrl(capture.dataUrl);
    }
  });

  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token?: string;
    pendingApproval?: boolean;
    pendingDepartmentName?: string;
    staySignedInReturnTo?: string;
    openCitizenOnboarding?: boolean;
    user: UserProfile;
    targetChannel: string;
    codes: string[];
    title: string;
  } | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [pendingCitizenOnboarding, setPendingCitizenOnboarding] = useState<{
    token: string;
    user: UserProfile;
  } | null>(null);
  const [selectedOnboardingDeptIds, setSelectedOnboardingDeptIds] = useState<number[]>(
    registerDraft?.selectedOnboardingDeptIds ?? [],
  );
  const [deptPickerSearch, setDeptPickerSearch] = useState('');

  // Department details & officer assignment mode
  const [deptName, setDeptName] = usePersistedInput('', {storageKey: 'reg-deptName'});
  const [deptCode, setDeptCode] = usePersistedInput('', {storageKey: 'reg-deptCode'});
  const [deptDesc, setDeptDesc] = usePersistedInput('', {storageKey: 'reg-deptDesc'});
  const [companyEmail, setCompanyEmail] = usePersistedInput('', {storageKey: 'reg-companyEmail'});
  const [companyPhone, setCompanyPhone] = usePersistedInput('', {storageKey: 'reg-companyPhone'});
  const [officeLocation, setOfficeLocation] = usePersistedInput('', {storageKey: 'reg-officeLocation'});
  const [counterNumber, setCounterNumber] = usePersistedInput('', {storageKey: 'reg-counterNumber'});
  const [floorWing, setFloorWing] = usePersistedInput('', {storageKey: 'reg-floorWing'});
  const [accentColor, setAccentColor] = usePersistedInput('#DC2626', {storageKey: 'reg-accentColor'});
  const [deptSignupCode, setDeptSignupCode] = usePersistedInput('', {storageKey: 'reg-deptSignupCode'});
  const [deptUserModeRaw, setDeptUserModeRaw] = usePersistedInput('new', {storageKey: 'reg-deptUserMode'});
  const deptUserMode: 'new' | 'existing' = deptUserModeRaw === 'existing' ? 'existing' : 'new';
  const setDeptUserMode = (m: 'new' | 'existing') => setDeptUserModeRaw(m);
  const [existingIdentifier, setExistingIdentifier] = usePersistedInput('', {
    storageKey: 'reg-existingIdentifier',
  });
  const [existingPassword, setExistingPassword] = useState(
    registerDraft?.existingPassword ?? '',
  );
  const existingPasswordVis = usePasswordVisibility();
  const [existingAuthMethod, setExistingAuthMethod] = useState<'password' | 'passcode'>('password');
  const [existingPasscode, setExistingPasscode] = useState(
    registerDraft?.existingPasscode ?? '',
  );
  const existingPasscodeVis = usePasswordVisibility();
  const [verifiedExistingAccount, setVerifiedExistingAccountState] = useState<VerifiedDeptAccountState | null>(
    () => readVerifiedDeptAccount(),
  );
  const setVerifiedExistingAccount = (value: VerifiedDeptAccountState | null) => {
    setVerifiedExistingAccountState(value);
    writeVerifiedDeptAccount(value);
  };
  const [pulledCurrentProfile, setPulledCurrentProfile] = useState<UserProfile | null>(null);
  const [useDifferentAccountRaw, setUseDifferentAccountRaw] = usePersistedInput('', {
    storageKey: 'reg-useDifferentAccount',
  });
  const useDifferentAccount = useDifferentAccountRaw === '1';
  const setUseDifferentAccount = (v: boolean) => setUseDifferentAccountRaw(v ? '1' : '');
  const [verifyingAccount, setVerifyingAccount] = useState(false);
  const autoPulledUserIdRef = useRef<number | null>(null);
  const deptCodeTouchedRef = useRef(false);
  const lastPulledContactRef = useRef<{email: string; phone: string}>({email: '', phone: ''});
  const authSettledRef = useRef(!isAuthLoading);
  const prevSignedInUserIdRef = useRef<number | null>(user?.id ?? null);
  const [deptLogoFile, setDeptLogoFile] = useState<File | null>(null);
  const [deptLogoPreview, setDeptLogoPreview] = useState<string | null>(null);

  const deptSignupMode = bootstrap?.departmentSignupMode || 'open';
  const deptSignupDisabled = deptSignupMode === 'disabled';
  const deptSignupRestricted = deptSignupMode === 'restricted';
  const mandatoryNationalIdVerification = Boolean(
    bootstrap?.capabilities?.mandatoryNationalIdVerification,
  );

  const brandingCenterLocation =
    bootstrap?.branding?.centerLocation?.trim() || bootstrap?.branding?.centerName?.trim() || '';
  const resolvedDeptLocation = brandingCenterLocation || officeLocation.trim();
  const deptStep1Ready = Boolean(
    deptLogoFile &&
    deptName.trim() &&
    deptCode.trim() &&
    deptCode.trim().toUpperCase() !== 'GEN' &&
    deptDesc.trim() &&
    (!deptSignupRestricted || deptSignupCode.trim()),
  );
  const deptStep2Ready = Boolean(
    deptStep1Ready &&
    companyEmail.includes('@') &&
    validateKenyanSupportPhone(companyPhone).valid &&
    resolvedDeptLocation,
  );

  // A chosen file can't survive a reload, and each step requires earlier fields to be valid.
  const deptStep: 1 | 2 | 3 =
    deptStepRaw === '3' && deptStep2Ready
      ? 3
      : (deptStepRaw === '2' || deptStepRaw === '3') && deptStep1Ready
        ? 2
        : 1;

  // Reset stale persisted step after reload (when logo file is gone) so picking a logo won't jump ahead.
  useEffect(() => {
    if (!deptLogoFile && deptStepRaw !== '1') {
      setDeptStepRaw('1');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUserEligibleForDept = Boolean(
    user && user.role !== 'admin' && !(user.role === 'department' && user.departmentId),
  );
  const activeDeptAccount: UserProfile | null =
    verifiedExistingAccount?.user ??
    (currentUserEligibleForDept && !useDifferentAccount ? (pulledCurrentProfile ?? user) : null);

  useEffect(() => {
    if (searchParams?.mode === 'department' && !deptSignupDisabled) setMode('department');
    else setMode('citizen');
    setError(null);
  }, [searchParams?.mode, deptSignupDisabled]);

  useEffect(() => {
    if (deptSignupDisabled && mode === 'department') {
      setMode('citizen');
      setError(null);
    }
  }, [deptSignupDisabled, mode]);

  useEffect(() => {
    if (!user || submitting || pendingRecoveryGate || pendingCitizenOnboarding) return;
    if (mode === 'department' || (searchParams?.mode === 'department' && !deptSignupDisabled)) {
      return;
    }
    const joinSlug = searchParams?.join?.trim();
    if (joinSlug) {
      if (user.role === 'citizen') {
        void api
          .joinDepartment(joinSlug)
          .catch(() => {})
          .finally(() => {
            void navigate({to: '/channels/$channelId', params: {channelId: joinSlug}});
          });
        return;
      }
      if (user.role === 'admin' || user.role === 'manager') {
        void navigate({to: '/channels/$channelId', params: {channelId: joinSlug}});
        return;
      }
    }
    void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
  }, [
    user,
    mode,
    deptSignupDisabled,
    submitting,
    pendingRecoveryGate,
    pendingCitizenOnboarding,
    searchParams?.mode,
    searchParams?.join,
    navigate,
  ]);

  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const branding = bootstrap?.branding;
  const effectiveCenterLocation =
    branding?.centerLocation?.trim() || branding?.centerName?.trim() || '';
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);
  const joinTargetDept = searchParams?.join
    ? liveDepts.find((d) => d.slug === searchParams.join)
    : undefined;

  useEffect(() => {
    if (effectiveCenterLocation) setOfficeLocation(effectiveCenterLocation);
  }, [effectiveCenterLocation]);

  useEffect(() => {
    if (!deptName.trim() || deptCode.trim() || deptCodeTouchedRef.current) return;
    const derived = deriveDepartmentShortCode(deptName);
    if (derived) setDeptCode(derived);
  }, [deptName, deptCode]);

  // When a user signs in or switches accounts after auth hydration settles, activate their signed-in account automatically
  useEffect(() => {
    if (isAuthLoading) return;
    const nextUserId = user?.id ?? null;
    if (!authSettledRef.current) {
      authSettledRef.current = true;
      prevSignedInUserIdRef.current = nextUserId;
      return;
    }
    if (nextUserId !== prevSignedInUserIdRef.current) {
      prevSignedInUserIdRef.current = nextUserId;
      if (nextUserId !== null) {
        setUseDifferentAccountRaw('');
        setVerifiedExistingAccount(null);
        autoPulledUserIdRef.current = null;
      }
    }
  }, [isAuthLoading, user?.id]);

  // Pull fresh account details when an authenticated eligible user sets up a department desk
  useEffect(() => {
    if (mode !== 'department' || !currentUserEligibleForDept || !user) {
      setPulledCurrentProfile(null);
      return;
    }
    let active = true;
    void api
      .me()
      .then((res) => {
        if (!active) return;
        setPulledCurrentProfile(res.user);
      })
      .catch(() => {
        if (!active) return;
        setPulledCurrentProfile(user);
      });
    return () => {
      active = false;
    };
  }, [mode, currentUserEligibleForDept, user]);

  // Auto-select existing mode and pull department contact fields whenever an eligible account is authenticated
  useEffect(() => {
    if (mode !== 'department' || !activeDeptAccount) return;
    if (autoPulledUserIdRef.current === activeDeptAccount.id) return;
    autoPulledUserIdRef.current = activeDeptAccount.id;
    setDeptUserModeRaw('existing');
    pullContactFromAccount(activeDeptAccount, false);
  }, [mode, activeDeptAccount, effectiveCenterLocation]);

  if (isFirstRunSetup) return <Navigate to="/login" />;

  const citizenTotalSteps = liveDepts.length > 0 ? 3 : 2;
  const inGate = Boolean(pendingCitizenOnboarding) || Boolean(pendingRecoveryGate);

  /** Wipe saved form values once registration succeeds (centres can share computers). */
  const clearSavedInputs = () => {
    [
      setFullName,
      setEmail,
      setRecoveryEmail,
      setPhone,
      setNationalId,
      setLocation,
      setDeptName,
      setDeptCode,
      setDeptDesc,
      setCompanyEmail,
      setCompanyPhone,
      setCounterNumber,
      setFloorWing,
      setDeptSignupCode,
      setExistingIdentifier,
      setUseDifferentAccountRaw,
      setAcceptedTermsRaw,
    ].forEach((set) => set(''));
    setCitizenStepRaw('1');
    setDeptStepRaw('1');
    setDeptUserModeRaw('new');
    setLocationSourceRaw('self_declared');
    setLocationVerificationTokenRaw('');
    setExistingPassword('');
    setExistingPasscode('');
    setVerifiedExistingAccount(null);
    setDeptLogoFile(null);
    setDeptLogoPreview(null);
    setFaceCaptureDataUrl(null);
    setRegIdCardDataUrl(null);
    setRegIdOcrStatus('idle');
    setRegIdOcrHint(null);
    autoPulledUserIdRef.current = null;
    deptCodeTouchedRef.current = false;
    lastPulledContactRef.current = {email: '', phone: ''};
    setAccentColor('#DC2626');
    clearRouteDraft('register');
  };

  const handleOpenFaceCapture = () => {
    saveRouteDraft('register', {
      password,
      confirmPassword,
      citizenPasscode,
      officerPasscode,
      existingPassword,
      existingPasscode,
      selectedOnboardingDeptIds,
      faceCaptureDataUrl,
    });
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/register';
    setPendingFaceCaptureRequest({
      purpose: 'register_face',
      returnTo,
      returnLabel: 'Registration',
      title: 'Capture optional face reference',
      description:
        'This private photo is kept encrypted on your account to confirm your identity at service desks and for important account updates.',
      confirmLabel: 'Use this photo',
    });
  };

  const processRegIdDataUrl = async (dataUrl: string) => {
    if (submitting) return;
    setError(null);
    setRegIdCardDataUrl(dataUrl);
    setRegIdProcessing(false);
    setRegIdOcrStatus('reading');
    setRegIdOcrHint('Reading ID number from front card photo…');

    const ocrRes = isOnline
      ? await api
          .extractNationalIdFromFrontPhoto({idCardDataUrl: dataUrl}, {public: true})
          .catch(() => null)
      : null;

    if (ocrRes?.extractedIdNumber) {
      setNationalId(ocrRes.extractedIdNumber);
      setRegIdKind(ocrRes.idKind);
      setRegIdOcrStatus('extracted');
      setRegIdOcrHint(null);
    } else {
      if (mandatoryNationalIdVerification) {
        setNationalId('');
        setRegIdKind(null);
      }
      setRegIdOcrStatus('not_found');
      setRegIdOcrHint(
        mandatoryNationalIdVerification
          ? isOnline
            ? 'Could not read an ID number from this photo — capture or upload a sharper, well-lit photo of the front of your ID card.'
            : 'Reconnect to extract and verify your ID number automatically from the ID card photo.'
          : isOnline
            ? 'Could not read the ID number automatically — confirm or enter it manually.'
            : 'Offline — enter your ID number manually. Your ID photo will still be checked at verification.',
      );
    }
  };

  const handleRegIdFileSelected = async (file: File | undefined) => {
    if (!file || submitting) return;
    setError(null);
    setRegIdProcessing(true);
    setRegIdOcrStatus('reading');
    setRegIdOcrHint('Reading ID number from front card photo…');
    try {
      const dataUrl = await normalizeRegIdCardFileToDataUrl(file);
      await processRegIdDataUrl(dataUrl);
    } catch (err) {
      setRegIdProcessing(false);
      setRegIdOcrStatus('idle');
      setRegIdOcrHint(null);
      setError(err instanceof Error ? err.message : 'Unable to process the ID card photo.');
    }
  };

  const handleFilePreview = (file: File | undefined) => {
    if (!file) return;
    setDeptLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setDeptLogoPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const fail = (msg: string) => {
    setError(msg);
  };

  /* ----- Citizen flow ----- */

  const goToCitizenStep = (step: number) => {
    setCitizenStepRaw(String(step));
    resetFeedback();
  };

  const isRegIdCaptured = Boolean(regIdCardDataUrl && regIdOcrStatus === 'extracted');
  const isRegIdLockedInput = isRegIdCaptured || regIdOcrStatus === 'reading';

  const handleNextCitizenStep = () => {
    setError(null);
    if (!fullName.trim() || !location.trim() || !phone.trim() || !nationalId.trim()) {
      setError('Fill in your name, phone number, National ID, and county / sub-county before continuing.');
      return;
    }
    const locationCheck = validateKenyanLocationInput({location}, {requireSubCounty: true});
    if (!locationCheck.valid) {
      fail(locationCheck.error);
      return;
    }
    setLocation(locationCheck.formatted);
    const phoneCheck = validateKenyanPhone(phone);
    if (!phoneCheck.valid) {
      fail(phoneCheck.error || 'Enter a valid Kenyan phone number.');
      return;
    }
    if (mandatoryNationalIdVerification) {
      if (!regIdCardDataUrl) {
        fail('Capture or upload a clear photo of the front of your National ID card to continue.');
        return;
      }
      if (regIdOcrStatus === 'reading') {
        fail('Still reading your ID number from the photo. Hold on for a moment.');
        return;
      }
      const idCheck = validateKenyanNationalId(nationalId);
      if (!idCheck.valid) {
        fail(
          'Could not read a valid Kenyan National ID or Maisha Namba from your photo. Capture or upload a clearer photo of the front of your ID card.',
        );
        return;
      }
      setNationalId(idCheck.normalized);
    } else {
      const idCheck = validateKenyanNationalId(nationalId);
      if (!idCheck.valid) {
        fail(
          idCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        );
        return;
      }
      setNationalId(idCheck.normalized);
    }
    setPhone(phoneCheck.normalized);
    goToCitizenStep(2);
  };

  const handleCitizenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (citizenStep < 2) {
      handleNextCitizenStep();
      return;
    }
    resetFeedback();

    const phoneCheck = validateKenyanPhone(phone);
    if (!phoneCheck.valid) {
      goToCitizenStep(1);
      fail(phoneCheck.error || 'Enter a valid Kenyan phone number.');
      return;
    }
    if (mandatoryNationalIdVerification && !regIdCardDataUrl) {
      goToCitizenStep(1);
      fail('Capture or upload a clear photo of the front of your National ID card to register.');
      return;
    }
    const idCheck = validateKenyanNationalId(nationalId);
    if (!idCheck.valid) {
      goToCitizenStep(1);
      fail(
        mandatoryNationalIdVerification
          ? 'Could not read a valid Kenyan National ID or Maisha Namba from your photo. Capture or upload a clearer photo.'
          : idCheck.error ||
              'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
      );
      return;
    }
    const strength = evaluatePasswordStrength(password);
    if (!strength.valid) {
      fail(strength.error || 'Please choose a strong password.');
      return;
    }
    if (password !== confirmPassword) {
      fail('Passwords do not match. Re-enter the same password.');
      return;
    }
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to register.');
      return;
    }

    const locationCheck = validateKenyanLocationInput({location}, {requireSubCounty: true});
    if (!locationCheck.valid) {
      goToCitizenStep(1);
      fail(locationCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.registerCitizen({
        name: fullName,
        email,
        phone: phoneCheck.normalized,
        nationalId: idCheck.normalized,
        location: locationCheck.formatted,
        county: locationCheck.county,
        subCounty: locationCheck.subCounty,
        locationVerificationToken: locationVerificationToken || undefined,
        password,
        passcode: citizenPasscode.trim() || undefined,
        acceptedTerms: true,
        faceCaptureDataUrl: faceCaptureDataUrl || undefined,
        idCardDataUrl: regIdCardDataUrl || undefined,
      });
      fireCelebrationConfetti();
      clearSavedInputs();

      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setPendingRecoveryGate({
          token: res.token,
          user: res.user,
          targetChannel: 'general',
          openCitizenOnboarding: liveDepts.length > 0,
          codes: res.recoveryCodes,
          title: 'Save your citizen recovery codes',
        });
        setSubmitting(false);
        return;
      }

      if (liveDepts.length > 0) {
        const preselected = searchParams?.join
          ? liveDepts.filter((d) => d.slug === searchParams.join).map((d) => d.id)
          : [];
        setSelectedOnboardingDeptIds(preselected);
        setDeptPickerSearch('');
        setPendingCitizenOnboarding({token: res.token, user: res.user});
        setSubmitting(false);
        return;
      }

      signInWithSession(res.token, res.user);
      window.setTimeout(() => {
        setSubmitting(false);
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      }, 450);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Citizen registration failed';
      setError(msg);
      setSubmitting(false);
    }
  };

  const handleToggleOnboardingDept = (deptId: number) => {
    setSelectedOnboardingDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  };

  const handleCompleteCitizenOnboarding = async (skip = false) => {
    if (!pendingCitizenOnboarding) return;
    resetFeedback();
    setSubmitting(true);
    const {token, user: createdUser} = pendingCitizenOnboarding;
    try {
      setAuthToken(token);
      const chosenIds = skip ? [] : selectedOnboardingDeptIds;
      if (chosenIds.length > 0) await api.saveDepartmentSubscriptions(chosenIds, true);
      const firstSlug =
        chosenIds.length > 0
          ? liveDepts.find((d) => d.id === chosenIds[0])?.slug || 'general'
          : 'general';
      setPendingCitizenOnboarding(null);
      signInWithSession(token, createdUser);
      void navigate({to: '/channels/$channelId', params: {channelId: firstSlug}});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save your selected departments';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /* ----- Department flow ----- */

  const goToDeptStep = (step: number) => {
    setDeptStepRaw(String(step));
    resetFeedback();
  };

  const handleNextDeptStep = () => {
    setError(null);
    if (deptStep === 1) {
      if (deptSignupDisabled) {
        setError('Department desk self-registration is currently disabled by centre administration.');
        return;
      }
      if (deptSignupRestricted && !deptSignupCode.trim()) {
        setError('Enter the department authorization code from centre administration.');
        return;
      }
      if (!deptName.trim() || !deptCode.trim() || !deptDesc.trim()) {
        setError('Fill in the department name, short code and services description.');
        return;
      }
      if (deptCode.trim().toUpperCase() === 'GEN') {
        setError('Short code GEN is reserved for the #general lobby.');
        return;
      }
      if (!deptLogoFile) {
        setError('Upload your department or company logo to continue.');
        return;
      }
      goToDeptStep(2);
      return;
    }
    if (deptStep === 2) {
      const resolvedLocation = effectiveCenterLocation || officeLocation.trim();
      if (!companyEmail.trim() || !companyPhone.trim() || !resolvedLocation) {
        setError('Fill in the department email, phone and office location.');
        return;
      }
      if (!companyEmail.includes('@')) {
        setError('Enter a valid official department email.');
        return;
      }
      const companyPhoneCheck = validateKenyanSupportPhone(companyPhone);
      if (!companyPhoneCheck.valid) {
        fail(`Department phone: ${companyPhoneCheck.error}`);
        return;
      }
      setCompanyPhone(companyPhoneCheck.normalized);
      goToDeptStep(3);
    }
  };

  const pullContactFromAccount = (account: UserProfile, overwrite = false) => {
    const canPullEmail =
      overwrite ||
      !companyEmail.trim() ||
      companyEmail.trim() === lastPulledContactRef.current.email;
    const canPullPhone =
      overwrite ||
      !companyPhone.trim() ||
      companyPhone.trim() === lastPulledContactRef.current.phone;

    if (canPullEmail && account.email) {
      setCompanyEmail(account.email);
      lastPulledContactRef.current.email = account.email;
    }
    if (canPullPhone && account.phone) {
      setCompanyPhone(account.phone);
      lastPulledContactRef.current.phone = account.phone;
    }
    if (!effectiveCenterLocation && (overwrite || !officeLocation.trim()) && account.location) {
      setOfficeLocation(account.location);
    }
  };

  const handleSwitchLinkedAccount = () => {
    setVerifiedExistingAccount(null);
    setUseDifferentAccount(true);
    setDeptUserMode('existing');
    autoPulledUserIdRef.current = null;
    resetFeedback();
  };

  const handleUseSignedInAccount = () => {
    setVerifiedExistingAccount(null);
    setUseDifferentAccount(false);
    setDeptUserMode('existing');
    autoPulledUserIdRef.current = null;
    resetFeedback();
  };

  const handleVerifyExistingAccount = async () => {
    resetFeedback();
    const ident = existingIdentifier.trim();
    const cred = existingAuthMethod === 'passcode' ? existingPasscode.trim() : existingPassword;
    if (!ident || !cred) {
      fail(
        existingAuthMethod === 'passcode'
          ? 'Enter your email, phone number, or National ID and your quick-login passcode.'
          : 'Enter your email, phone number, or National ID and your password.',
      );
      return;
    }

    setVerifyingAccount(true);
    try {
      const res = await api.verifyDepartmentAccount({
        identifier: ident,
        ...(existingAuthMethod === 'passcode' ? {passcode: cred} : {password: cred}),
      });
      autoPulledUserIdRef.current = res.user.id;
      setVerifiedExistingAccount({user: res.user, linkToken: res.linkToken});
      setUseDifferentAccount(Boolean(user && res.user.id !== user.id));
      setDeptUserMode('existing');
      setExistingPassword('');
      setExistingPasscode('');
      pullContactFromAccount(res.user, false);
      setNotice(`Authenticated ${res.user.name}. Officer profile details pulled for setup.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Account verification failed';
      setError(msg);
    } finally {
      setVerifyingAccount(false);
    }
  };

  const handleInlineAuthKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      void handleVerifyExistingAccount();
    }
  };

  const handleDepartmentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deptStep < 3) {
      handleNextDeptStep();
      return;
    }
    resetFeedback();
    if (deptSignupDisabled) {
      const msg = 'Department desk self-registration is disabled by centre administration.';
      setError(msg);
      return;
    }
    if (deptSignupRestricted && !deptSignupCode.trim()) {
      goToDeptStep(1);
      fail('A department authorization code is required.');
      return;
    }
    if (!deptName.trim() || !deptCode.trim() || !deptDesc.trim()) {
      goToDeptStep(1);
      fail('Fill in the department name, short code and services description.');
      return;
    }
    if (deptCode.trim().toUpperCase() === 'GEN') {
      goToDeptStep(1);
      fail('Short code GEN is reserved for the #general lobby.');
      return;
    }
    if (!deptLogoFile) {
      goToDeptStep(1);
      fail('Upload your department or company logo.');
      return;
    }
    const lockedLocation = (effectiveCenterLocation || officeLocation).trim();
    if (!companyEmail.trim() || !companyEmail.includes('@')) {
      goToDeptStep(2);
      fail('Enter a valid official department email.');
      return;
    }
    const companyPhoneCheck = validateKenyanSupportPhone(companyPhone);
    if (!companyPhoneCheck.valid) {
      goToDeptStep(2);
      fail(`Department phone: ${companyPhoneCheck.error}`);
      return;
    }
    if (!lockedLocation) {
      goToDeptStep(2);
      fail('Enter the Huduma Centre office location.');
      return;
    }
    let normalizedOfficerPhone = '';
    if (deptUserMode === 'existing') {
      const hasAuthenticatedExisting = Boolean(verifiedExistingAccount || activeDeptAccount);
      if (
        !hasAuthenticatedExisting &&
        (!existingIdentifier.trim() ||
          (existingAuthMethod === 'passcode' ? !existingPasscode.trim() : !existingPassword))
      ) {
        fail(
          'Authenticate your existing Huduma Hub account or enter your credentials to link it.',
        );
        return;
      }
    } else {
      const officerPhoneCheck = validateKenyanPhone(phone);
      if (!officerPhoneCheck.valid) {
        fail(`Officer phone: ${officerPhoneCheck.error}`);
        return;
      }
      normalizedOfficerPhone = officerPhoneCheck.normalized;
      if (mandatoryNationalIdVerification) {
        if (!regIdCardDataUrl) {
          fail('Capture or upload a clear photo of the officer’s front National ID card.');
          return;
        }
        if (regIdOcrStatus === 'reading') {
          fail('Still reading the officer ID number from the photo. Hold on for a moment.');
          return;
        }
        const officerIdCheck = validateKenyanNationalId(nationalId);
        if (!officerIdCheck.valid) {
          fail(
            'Could not read a valid Kenyan National ID or Maisha Namba from the officer ID photo. Capture or upload a clearer front photo.',
          );
          return;
        }
      } else {
        const officerIdCheck = validateKenyanNationalId(nationalId);
        if (!officerIdCheck.valid) {
          fail(
            officerIdCheck.error ||
              'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
          );
          return;
        }
      }
      const strength = evaluatePasswordStrength(password);
      if (!strength.valid) {
        fail(strength.error || 'Please choose a strong password.');
        return;
      }
      if (password !== confirmPassword) {
        fail('Passwords do not match. Re-enter the same password.');
        return;
      }
      const cleanOfficerPasscode = officerPasscode.trim();
      if (cleanOfficerPasscode && (cleanOfficerPasscode.length < 4 || cleanOfficerPasscode.length > 12)) {
        fail('Quick-login passcode must be between 4 and 12 characters or digits.');
        return;
      }
    }
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to register.');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('departmentName', deptName.trim());
      form.append('shortCode', deptCode.trim());
      form.append('description', deptDesc.trim());
      form.append('companyEmail', companyEmail.trim());
      form.append('companyPhone', companyPhoneCheck.normalized);
      form.append('officeLocation', lockedLocation);
      form.append('counterNumber', counterNumber);
      form.append('floorWing', floorWing);
      form.append('accentColor', accentColor);
      form.append('logo', deptLogoFile);
      form.append('userMode', deptUserMode);
      if (deptUserMode === 'existing') {
        if (verifiedExistingAccount) {
          form.append('existingLinkToken', verifiedExistingAccount.linkToken);
        } else if (activeDeptAccount && currentUserEligibleForDept && !useDifferentAccount) {
          form.append('useCurrentSession', 'true');
        } else if (existingAuthMethod === 'passcode') {
          form.append('existingIdentifier', existingIdentifier.trim());
          form.append('existingPasscode', existingPasscode.trim());
        } else {
          form.append('existingIdentifier', existingIdentifier.trim());
          form.append('existingPassword', existingPassword);
        }
      } else {
        const normalizedId = validateKenyanNationalId(nationalId).normalized || nationalId.trim();
        form.append('name', fullName);
        form.append('email', email);
        if (recoveryEmail.trim()) form.append('recoveryEmail', recoveryEmail.trim());
        form.append('phone', normalizedOfficerPhone);
        if (normalizedId) {
          form.append('nationalId', normalizedId);
        }
        form.append('password', password);
        if (officerPasscode.trim()) form.append('passcode', officerPasscode.trim());
        if (faceCaptureDataUrl) form.append('faceCaptureDataUrl', faceCaptureDataUrl);
        if (regIdCardDataUrl) form.append('idCardDataUrl', regIdCardDataUrl);
      }
      form.append('acceptedTerms', 'true');
      if (deptSignupCode.trim()) form.append('signupCode', deptSignupCode.trim());

      const res = await api.registerDepartment(form);
      if (!res || (!res.department && !res.pendingApproval && !res.user)) {
        throw new Error('Unexpected response from server while submitting department registration.');
      }

      const createdDept = res.department;
      const createdDeptName = createdDept?.name || deptName.trim() || 'Department';
      const createdDeptCode =
        createdDept?.shortCode || deptCode.trim().toUpperCase() || 'DESK';
      const createdDeptSlug = createdDept?.slug || '';
      const linkedOfficer = res.user ?? activeDeptAccount ?? undefined;

      fireCelebrationConfetti();
      clearSavedInputs();
      setSubmitting(false);

      if (res.pendingApproval || !res.token || !linkedOfficer) {
        const linkedOwnSignedInAccount = Boolean(
          user && linkedOfficer && linkedOfficer.id === user.id,
        );
        const staySignedInTarget =
          user && !linkedOwnSignedInAccount
            ? user.role === 'admin' || user.role === 'manager'
              ? '/admin'
              : '/channels/general'
            : undefined;

        if (linkedOwnSignedInAccount) {
          logout();
        }

        if (res.recoveryCodes && res.recoveryCodes.length > 0 && linkedOfficer) {
          setPendingRecoveryGate({
            pendingApproval: true,
            pendingDepartmentName: createdDeptName,
            staySignedInReturnTo: staySignedInTarget,
            user: linkedOfficer,
            targetChannel: 'general',
            codes: res.recoveryCodes,
            title: `Save ${createdDeptCode} officer recovery codes`,
          });
        } else if (staySignedInTarget) {
          if (staySignedInTarget === '/admin') {
            void navigate({to: '/admin'});
          } else {
            void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
          }
        } else {
          void navigate({to: '/login', search: {pendingDept: createdDeptName}});
        }
        return;
      }

      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setPendingRecoveryGate({
          token: res.token,
          user: linkedOfficer,
          targetChannel: createdDeptSlug || 'general',
          codes: res.recoveryCodes,
          title: `Save ${createdDeptCode} officer recovery codes`,
        });
      } else {
        signInWithSession(res.token, linkedOfficer);
        void navigate({
          to: '/channels/$channelId',
          params: {channelId: createdDeptSlug || 'general'},
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Department registration failed';
      if (
        /verification expired|re-verify|matches that verification|already manages an existing department|cannot be converted|account has been blocked/i.test(
          msg,
        )
      ) {
        setVerifiedExistingAccount(null);
      } else if (/session expired/i.test(msg)) {
        setVerifiedExistingAccount(null);
        setUseDifferentAccount(true);
      }
      setError(msg);
      setSubmitting(false);
    }
  };

  /* ----- Recovery codes gate ----- */

  const handleCopyRecoveryCodes = async () => {
    if (!pendingRecoveryGate) return;
    try {
      await navigator.clipboard.writeText(pendingRecoveryGate.codes.join('\n'));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      toast.error('Could not copy. Use Download instead.');
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!pendingRecoveryGate) return;
    const text = [
      `${branding?.appName || 'Huduma Hub'} — Account Recovery Codes`,
      `Account: ${pendingRecoveryGate.user.email} (${pendingRecoveryGate.user.role})`,
      `Recovery Email: ${pendingRecoveryGate.user.recoveryEmail || pendingRecoveryGate.user.email}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Store these single-use backup recovery codes offline in a secure place:',
      ...pendingRecoveryGate.codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `huduma-hub-recovery-codes-${pendingRecoveryGate.user.role}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmRecoveryGate = () => {
    if (!pendingRecoveryGate) return;
    const {
      token,
      pendingApproval,
      pendingDepartmentName,
      staySignedInReturnTo,
      openCitizenOnboarding,
      user: createdUser,
      targetChannel,
    } = pendingRecoveryGate;
    setPendingRecoveryGate(null);
    if (pendingApproval || !token) {
      if (staySignedInReturnTo) {
        if (staySignedInReturnTo === '/admin') {
          void navigate({to: '/admin'});
        } else {
          void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
        }
        return;
      }
      void navigate({
        to: '/login',
        search: {pendingDept: pendingDepartmentName || 'Your department desk'},
      });
      return;
    }
    if (openCitizenOnboarding && createdUser.role === 'citizen' && liveDepts.length > 0) {
      const preselected = searchParams?.join
        ? liveDepts.filter((d) => d.slug === searchParams.join).map((d) => d.id)
        : [];
      setSelectedOnboardingDeptIds(preselected);
      setDeptPickerSearch('');
      setPendingCitizenOnboarding({token, user: createdUser});
      return;
    }
    signInWithSession(token, createdUser);
    void navigate({to: '/channels/$channelId', params: {channelId: targetChannel}});
  };

  const onboardingFilteredDepts = liveDepts.filter((d) => {
    const q = deptPickerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.shortCode.toLowerCase().includes(q) ||
      d.description.toLowerCase().includes(q) ||
      (d.officeLocation && d.officeLocation.toLowerCase().includes(q))
    );
  });

  const pageAnim = {
    initial: {opacity: 0, y: 6},
    animate: {opacity: 1, y: 0},
    exit: {opacity: 0, y: -6},
    transition: {duration: 0.16},
  };
  const stepAnim = {
    initial: {opacity: 0, x: 10},
    animate: {opacity: 1, x: 0},
    exit: {opacity: 0, x: -10},
    transition: {duration: 0.16},
  };
  const loginSearch = searchParams?.join ? {join: searchParams.join} : undefined;

  const passwordFields = (
    <>
      <Field label="Password">
        {(id) => (
          <PasswordInput id={id} vis={passwordVis} value={password} onChange={setPassword} placeholder="Strong password (8+ characters)" autoComplete="new-password" />
        )}
      </Field>
      <Field label="Confirm password">
        {(id) => (
          <PasswordInput id={id} vis={confirmPasswordVis} value={confirmPassword} onChange={setConfirmPassword} placeholder="Re-enter password" autoComplete="new-password" />
        )}
      </Field>
      {password && (
        <div className="sm:col-span-2">
          <PasswordStrengthHints password={password} confirmPassword={confirmPassword} />
        </div>
      )}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      {!isOnline && (
        <div role="status" className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>You are offline. Reconnect to complete registration.</span>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-8 lg:py-12">
        {!inGate && (
          <button
            type="button"
            onClick={backNav.goBack}
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </button>
        )}

        {!inGate && !deptSignupDisabled && !user && (
          <div role="tablist" aria-label="Registration type" className="mb-7 flex items-center gap-6 border-b border-neutral-200 dark:border-neutral-800">
            {(
              [
                {id: 'citizen', label: 'Citizen account'},
                {id: 'department', label: 'Department desk'},
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMode(tab.id);
                    resetFeedback();
                  }}
                  className={`-mb-px whitespace-nowrap border-b-2 pb-3 text-sm font-semibold transition ${
                    active
                      ? 'border-red-600 text-black dark:text-white'
                      : 'border-transparent text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        <AnimatePresence>
          {searchParams?.join && !inGate && (
            <motion.div
              key="join-banner"
              {...bannerReveal}
              className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100"
            >
              <QrCode className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                Joining{' '}
                <span className="font-semibold text-black dark:text-white">
                  {joinTargetDept
                    ? `${joinTargetDept.name} (${joinTargetDept.shortCode})`
                    : searchParams.join}
                </span>{' '}
                chat room. Finish registering below, or{' '}
                <Link to="/login" search={{join: searchParams.join}} className="font-semibold text-red-600 hover:underline dark:text-red-400">
                  sign in
                </Link>{' '}
                to open your inquiry.
              </span>
            </motion.div>
          )}
          {error && (
            <motion.div
              key="error-banner"
              {...bannerReveal}
              role="alert"
              className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              {error}
            </motion.div>
          )}
          {notice && (
            <motion.div
              key="notice-banner"
              {...bannerReveal}
              role="status"
              className="mb-6 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
            >
              <Check className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{notice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {pendingCitizenOnboarding ? (
            <motion.div key="citizen-dept-onboarding" {...pageAnim} className="space-y-6">
              <StepProgressHeader progressLabel="Registration progress"
                title={<NumberedTitle n="03">Choose your departments</NumberedTitle>}
                description="Pick the government departments you want to chat with. You can add or remove them anytime from your workspace."
                step={3}
                total={3}
              />

              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" aria-hidden />
                <Input
                  type="search"
                  value={deptPickerSearch}
                  onChange={(e) => setDeptPickerSearch(e.target.value)}
                  placeholder="Search departments, counters or services"
                  aria-label="Search departments"
                  className="pl-10"
                />
              </div>

              <ul className="max-h-[360px] divide-y divide-neutral-200 overflow-y-auto rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
                {onboardingFilteredDepts.length === 0 ? (
                  <li className="p-6 text-center text-xs text-neutral-600 dark:text-neutral-400">
                    No departments match &ldquo;{deptPickerSearch}&rdquo;.
                  </li>
                ) : (
                  onboardingFilteredDepts.map((dept) => {
                    const selected = selectedOnboardingDeptIds.includes(dept.id);
                    const deptAccent = dept.accentColor || '#DC2626';
                    return (
                      <li key={dept.id} className="flex items-start justify-between gap-4 p-4 transition hover:bg-neutral-50 dark:hover:bg-neutral-800/60">
                        <div className="flex min-w-0 items-start gap-3">
                          {dept.logoUrl ? (
                            <MediaImage
                              src={dept.logoUrl}
                              alt=""
                              wrapperClassName="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700"
                              placeholderContent={<Building2 className="h-4 w-4 opacity-50" aria-hidden />}
                              fallback={
                                <div
                                  style={{borderColor: deptAccent}}
                                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 bg-neutral-50 text-black dark:bg-neutral-800 dark:text-white"
                                >
                                  <Building2 className="h-4 w-4" aria-hidden />
                                </div>
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div
                              style={{borderColor: deptAccent}}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 bg-neutral-50 text-black dark:bg-neutral-800 dark:text-white"
                            >
                              <Building2 className="h-4 w-4" aria-hidden />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-sm font-bold text-black dark:text-white">{dept.name}</span>
                              <span style={{color: deptAccent}} className="font-mono text-[11px] font-semibold">
                                {dept.shortCode}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">{dept.description}</p>
                            {(dept.counterNumber || dept.officeLocation) && (
                              <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {[
                                  dept.counterNumber
                                    ? `Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                                    : '',
                                  dept.officeLocation || '',
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-pressed={selected}
                          aria-label={`${selected ? 'Remove' : 'Add'} ${dept.name}`}
                          onClick={() => handleToggleOnboardingDept(dept.id)}
                          style={selected ? {backgroundColor: deptAccent, borderColor: deptAccent} : undefined}
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                            selected
                              ? 'text-white hover:opacity-90'
                              : 'border-neutral-300 bg-white text-black hover:border-red-600 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-red-500 dark:hover:text-red-400'
                          }`}
                        >
                          {selected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          <span>{selected ? 'Added' : 'Add'}</span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="flex items-center gap-4">
                  <span role="status" className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {selectedOnboardingDeptIds.length} selected
                  </span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCompleteCitizenOnboarding(true)}
                    className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                  >
                    Skip for now
                  </button>
                </div>
                <button
                  type="button"
                  disabled={submitting || !isOnline}
                  onClick={() => void handleCompleteCitizenOnboarding(false)}
                  className={primaryBtn}
                >
                  <span>
                    {submitting
                      ? 'Opening chats…'
                      : selectedOnboardingDeptIds.length > 0
                        ? `Continue to chats (${selectedOnboardingDeptIds.length})`
                        : 'Continue to #general'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ) : pendingRecoveryGate ? (
            <motion.div key="recovery-codes-gate" {...pageAnim} className="space-y-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold text-neutral-900 dark:text-white">{pendingRecoveryGate.title}</h1>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Store these {pendingRecoveryGate.codes.length} single-use codes somewhere safe and
                    offline. They are shown once and allow emergency password resets for{' '}
                    <span className="font-semibold text-neutral-900 dark:text-white">{pendingRecoveryGate.user.email}</span>.
                  </p>
                </div>
              </div>

              {pendingRecoveryGate.pendingApproval && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
                  <span className="font-semibold">Waiting for approval.</span> Your registration for{' '}
                  <span className="font-semibold">
                    {pendingRecoveryGate.pendingDepartmentName || 'your department desk'}
                  </span>{' '}
                  is queued. It goes live once the centre Administrator or Manager approves it.
                </div>
              )}

              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {pendingRecoveryGate.codes.map((code) => (
                  <li key={code} className="rounded-lg border border-neutral-200 bg-white px-4 py-2.5 font-mono text-sm font-semibold tracking-wider text-neutral-900 tabular-nums dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
                    {code}
                  </li>
                ))}
              </ul>

              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Recovery email:{' '}
                <span className="font-medium text-neutral-800 dark:text-neutral-200">
                  {pendingRecoveryGate.user.recoveryEmail || pendingRecoveryGate.user.email}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                <button type="button" onClick={() => void handleCopyRecoveryCodes()} className={outlineBtn}>
                  {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCodes ? 'Copied' : 'Copy all'}</span>
                </button>
                <button type="button" onClick={handleDownloadRecoveryCodes} className={outlineBtn}>
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .txt</span>
                </button>
                <button type="button" onClick={handleConfirmRecoveryGate} className={`${primaryBtn} ml-auto`}>
                  <span>
                    {pendingRecoveryGate.pendingApproval
                      ? pendingRecoveryGate.staySignedInReturnTo === '/admin'
                        ? 'I’ve saved the codes. Return to Admin Console'
                        : pendingRecoveryGate.staySignedInReturnTo
                          ? 'I’ve saved the codes. Return to workspace'
                          : 'I’ve saved my codes. Go to sign in'
                      : pendingRecoveryGate.openCitizenOnboarding && liveDepts.length > 0
                        ? 'I’ve saved my codes. Choose departments'
                        : 'I’ve saved my codes. Enter workspace'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ) : mode === 'citizen' ? (
            <motion.form
              key="citizen"
              {...pageAnim}
              onSubmit={(e) => void handleCitizenRegister(e)}
              className="space-y-6"
            >
              <AnimatePresence mode="wait">
                {citizenStep === 1 ? (
                  <motion.div key="citizen-step-1" {...stepAnim} className="space-y-5">
                    <StepProgressHeader progressLabel="Registration progress"
                      title={<NumberedTitle n="01">Your details</NumberedTitle>}
                      description="Tell us who you are so officers can verify and assist you at the centre."
                      step={1}
                      total={citizenTotalSteps}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Full name">
                        {(id) => <input id={id} type="text" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full legal name" className={inputCls} />}
                      </Field>
                      <Field label="Phone number">
                        {(id) => <input id={id} type="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254 7XX XXX XXX" className={inputCls} />}
                      </Field>
                      <Field
                        label="National ID"
                        hint={
                          isRegIdCaptured
                            ? 'Captured from ID photo · retake or remove photo to edit'
                            : '7–8 digit ID or 9-digit Maisha Namba'
                        }
                      >
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            inputMode="numeric"
                            required
                            disabled={isRegIdLockedInput}
                            value={nationalId}
                            onChange={(e) => setNationalId(e.target.value)}
                            placeholder={
                              mandatoryNationalIdVerification
                                ? 'Auto-fills from ID photo or enter 7–9 digits'
                                : 'e.g. 34567890'
                            }
                            className={`${inputCls} disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-700 dark:disabled:bg-neutral-800/70 dark:disabled:text-neutral-300`}
                          />
                        )}
                      </Field>
                      <Field label="County / residence" className="sm:col-span-2">
                        {() => (
                          <KenyaLocationPicker
                            value={location}
                            locationSource={locationSource}
                            verificationToken={locationVerificationToken}
                            required
                            disabled={submitting}
                            idPrefix="citizen-reg-location"
                            onChange={(next) => {
                              setLocation(next.location);
                              setLocationSource(next.locationSource);
                              setLocationVerificationToken(next.verificationToken);
                            }}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                          <CreditCard className="h-4 w-4 text-red-600" />
                          {mandatoryNationalIdVerification
                            ? 'National ID photo verification (required)'
                            : 'Upload ID photo (optional)'}
                        </span>
                        {regIdCardDataUrl && (
                          <span className={`text-xs font-semibold ${regIdOcrStatus === 'extracted' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                            {regIdOcrStatus === 'extracted'
                              ? `ID captured${regIdKind ? ` · ${formatKenyanNationalIdKind(regIdKind)}` : ''}`
                              : regIdOcrStatus === 'reading'
                                ? 'Reading…'
                                : 'Number not read'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {mandatoryNationalIdVerification
                          ? 'Mandatory National ID verification is enabled. Capture a live photo or upload a clear photo of the front of your ID card — once captured, the ID field locks to match your card.'
                          : 'Upload or capture a clear photo of the front of your ID card. We read the ID number automatically and verify your account when it matches the ID you entered.'}
                      </p>
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setRegIdDragging(true);
                        }}
                        onDragLeave={() => setRegIdDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setRegIdDragging(false);
                          void handleRegIdFileSelected(e.dataTransfer.files?.[0]);
                        }}
                        className={`mt-3 overflow-hidden rounded-lg border border-dashed transition ${regIdDragging ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'}`}
                      >
                        {regIdCardDataUrl ? (
                          <div className="flex justify-center bg-neutral-950/95 p-2.5">
                            <img
                              src={regIdCardDataUrl}
                              alt="Uploaded ID card front preview"
                              className="h-36 w-auto max-w-full rounded object-contain sm:h-40"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={regIdProcessing || submitting}
                            onClick={() => regIdFileInputRef.current?.click()}
                            className="flex aspect-[5/2] w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                          >
                            {regIdProcessing ? (
                              <RefreshCw className="h-5 w-5 animate-spin" />
                            ) : (
                              <Upload className="h-5 w-5 text-neutral-400" />
                            )}
                            <span className="font-medium">
                              {regIdProcessing ? 'Reading ID number…' : 'Upload or capture ID card front'}
                            </span>
                            <span className="text-[11px] text-neutral-400">JPEG, PNG, or WEBP</span>
                          </button>
                        )}
                      </div>
                      {regIdOcrStatus === 'reading' && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                          <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
                          <span>Reading ID number from front card…</span>
                        </p>
                      )}
                      {regIdOcrStatus === 'not_found' && regIdOcrHint && (
                        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                          {regIdOcrHint}
                        </p>
                      )}
                      <input
                        ref={regIdFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void handleRegIdFileSelected(file);
                        }}
                      />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={`${outlineBtn} flex-1 min-w-[140px]`}
                          disabled={regIdProcessing || submitting}
                          onClick={() => regIdFileInputRef.current?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{regIdCardDataUrl ? 'Replace ID photo' : 'Choose ID photo'}</span>
                        </button>
                        <button
                          type="button"
                          className={`${outlineBtn} flex-1 min-w-[140px]`}
                          disabled={regIdProcessing || submitting}
                          onClick={() => setIdCameraOpen(true)}
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>{regIdCardDataUrl ? 'Retake live photo' : 'Capture live photo'}</span>
                        </button>
                        {regIdCardDataUrl && (
                          <button
                            type="button"
                            aria-label="Remove ID photo"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                            onClick={() => {
                              const wasExtracted = regIdOcrStatus === 'extracted';
                              setRegIdCardDataUrl(null);
                              setRegIdKind(null);
                              setRegIdOcrStatus('idle');
                              setRegIdOcrHint(null);
                              if (wasExtracted || mandatoryNationalIdVerification) setNationalId('');
                            }}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <Link to="/login" search={loginSearch} className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white">
                        Already registered? Sign in
                      </Link>
                      <button type="button" onClick={handleNextCitizenStep} className={primaryBtn}>
                        <span>Continue to account</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key="citizen-step-2" {...stepAnim} className="space-y-5">
                    <StepProgressHeader progressLabel="Registration progress"
                      title={<NumberedTitle n="02">Account &amp; security</NumberedTitle>}
                      description={
                        liveDepts.length > 0
                          ? 'Set your login details. Next, you’ll pick the departments to add to your chats.'
                          : 'Set your login details to finish creating your account.'
                      }
                      step={2}
                      total={citizenTotalSteps}
                      onGo={goToCitizenStep}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Email address" className="sm:col-span-2">
                        {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="citizen@example.com" className={inputCls} />}
                      </Field>
                      {passwordFields}
                      <Field
                        label="Quick-login passcode (optional)"
                        hint="4–12 letters or digits. Lets you sign in fast with your phone number, National ID or email."
                        className="sm:col-span-2"
                      >
                        {(id) => (
                          <PasswordInput id={id} vis={citizenPasscodeVis} value={citizenPasscode} onChange={setCitizenPasscode} required={false} minLength={4} maxLength={12} mono noun="passcode" autoComplete="off" placeholder="e.g. 2580" />
                        )}
                      </Field>

                      <div className="sm:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            {faceCaptureDataUrl ? (
                              <img
                                src={faceCaptureDataUrl}
                                alt="Captured face reference"
                                className="h-12 w-12 shrink-0 rounded-lg border border-neutral-300 object-cover blur-md dark:border-neutral-700"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-white text-neutral-500 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-400">
                                <Camera className="h-5 w-5" />
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                                <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
                                <span>Face verification photo (optional)</span>
                              </div>
                              <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                                {faceCaptureDataUrl
                                  ? 'Reference photo captured · Used to verify your identity during desk inquiries and phone number changes.'
                                  : 'Capture a quick camera portrait now so officers and account checks can verify your identity faster later.'}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleOpenFaceCapture}
                              className={outlineBtn}
                            >
                              {faceCaptureDataUrl ? (
                                <RefreshCw className="h-3.5 w-3.5" />
                              ) : (
                                <Camera className="h-3.5 w-3.5" />
                              )}
                              <span>{faceCaptureDataUrl ? 'Retake' : 'Capture face'}</span>
                            </button>
                            {faceCaptureDataUrl && (
                              <button
                                type="button"
                                onClick={() => setFaceCaptureDataUrl(null)}
                                aria-label="Remove captured face photo"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />

                    <div className="flex items-center justify-between pt-2">
                      <button type="button" onClick={() => goToCitizenStep(1)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <motion.button
                        type="submit"
                        whileHover={{y: -1}}
                        whileTap={{scale: 0.98}}
                        transition={FAST_TRANSITION}
                        disabled={submitting || !isOnline}
                        className={`${primaryBtn} py-3`}
                      >
                        <span>{submitting ? 'Creating account…' : 'Create citizen account'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.form>
          ) : (
            <motion.form
              key="department"
              {...pageAnim}
              onSubmit={(e) => void handleDepartmentRegister(e)}
              className="space-y-6"
            >
              <AnimatePresence mode="wait">
                {deptStep === 1 && (
                  <motion.div key="dept-step-1" {...stepAnim} className="space-y-5">
                    <StepProgressHeader progressLabel="Registration progress"
                      title={<NumberedTitle n="01">Department identity</NumberedTitle>}
                      description="Tell us which agency this desk represents. New desks go live after centre approval."
                      step={1}
                      total={3}
                    />

                    {deptUserMode === 'existing' && activeDeptAccount ? (
                      <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-neutral-700 dark:text-neutral-200">
                            <UserCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span>
                              Authenticated as{' '}
                              <span className="font-semibold text-black dark:text-white">
                                {activeDeptAccount.name}
                              </span>{' '}
                              — officer &amp; contact details pulled for setup.
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <button
                              type="button"
                              onClick={handleSwitchLinkedAccount}
                              className="font-semibold text-red-600 hover:underline dark:text-red-400"
                            >
                              Switch account
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeptUserMode('new');
                                resetFeedback();
                              }}
                              className="font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                            >
                              Create new officer
                            </button>
                          </div>
                        </div>
                        <dl className="grid gap-2 border-t border-neutral-200 pt-2.5 text-[11px] sm:grid-cols-3 dark:border-neutral-800">
                          <div>
                            <dt className="text-neutral-500 dark:text-neutral-400">Pulled email</dt>
                            <dd className="mt-0.5 truncate font-medium text-neutral-900 dark:text-neutral-100">
                              {activeDeptAccount.email}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-neutral-500 dark:text-neutral-400">Pulled phone</dt>
                            <dd className="mt-0.5 truncate font-medium text-neutral-900 dark:text-neutral-100">
                              {activeDeptAccount.phone || 'Not set'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-neutral-500 dark:text-neutral-400">National ID</dt>
                            <dd className="mt-0.5 truncate font-medium text-neutral-900 dark:text-neutral-100">
                              {activeDeptAccount.nationalId || 'Not set'}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    ) : (
                      <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-black dark:text-white">
                            Officer account setup
                          </span>
                          <div
                            role="tablist"
                            aria-label="Officer account choice"
                            className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-950"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={deptUserMode === 'existing'}
                              onClick={() => {
                                setDeptUserMode('existing');
                                resetFeedback();
                              }}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                deptUserMode === 'existing'
                                  ? 'bg-red-600 text-white'
                                  : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                              }`}
                            >
                              Use existing account
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={deptUserMode === 'new'}
                              onClick={() => {
                                setDeptUserMode('new');
                                resetFeedback();
                              }}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                deptUserMode === 'new'
                                  ? 'bg-red-600 text-white'
                                  : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                              }`}
                            >
                              Create new officer
                            </button>
                          </div>
                        </div>

                        {deptUserMode === 'existing' ? (
                          <div className="space-y-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-neutral-600 dark:text-neutral-400">
                                {user && !currentUserEligibleForDept ? (
                                  <>
                                    Signed in as{' '}
                                    <span className="font-semibold text-black dark:text-white">{user.name}</span>{' '}
                                    ({user.role === 'admin' ? 'Administrator' : 'Desk officer'}). Verify an eligible citizen or manager account below to pull its details.
                                  </>
                                ) : (
                                  'Authenticate your Huduma Hub account to auto-fill contact and officer details for this desk.'
                                )}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setExistingAuthMethod('password')}
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                    existingAuthMethod === 'password'
                                      ? 'bg-red-600 text-white'
                                      : 'border border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300'
                                  }`}
                                >
                                  Password
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExistingAuthMethod('passcode')}
                                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                    existingAuthMethod === 'passcode'
                                      ? 'bg-red-600 text-white'
                                      : 'border border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300'
                                  }`}
                                >
                                  <KeyRound className="h-3 w-3" />
                                  <span>Quick passcode</span>
                                </button>
                              </div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Email, phone, or National ID">
                                {(id) => (
                                  <input
                                    id={id}
                                    type="text"
                                    value={existingIdentifier}
                                    onChange={(e) => setExistingIdentifier(e.target.value)}
                                    onKeyDown={handleInlineAuthKeyDown}
                                    placeholder="name@example.com, +254..., or ID"
                                    className={inputCls}
                                  />
                                )}
                              </Field>
                              {existingAuthMethod === 'passcode' ? (
                                <Field label="Quick-login passcode">
                                  {(id) => (
                                    <PasswordInput
                                      id={id}
                                      vis={existingPasscodeVis}
                                      value={existingPasscode}
                                      onChange={setExistingPasscode}
                                      onKeyDown={handleInlineAuthKeyDown}
                                      required={false}
                                      minLength={4}
                                      maxLength={12}
                                      mono
                                      noun="passcode"
                                      autoComplete="off"
                                      placeholder="4–12 character passcode"
                                    />
                                  )}
                                </Field>
                              ) : (
                                <Field label="Account password">
                                  {(id) => (
                                    <PasswordInput
                                      id={id}
                                      vis={existingPasswordVis}
                                      value={existingPassword}
                                      onChange={setExistingPassword}
                                      onKeyDown={handleInlineAuthKeyDown}
                                      required={false}
                                      placeholder="Enter password"
                                      autoComplete="current-password"
                                    />
                                  )}
                                </Field>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-3">
                                {currentUserEligibleForDept && useDifferentAccount && (
                                  <button
                                    type="button"
                                    onClick={handleUseSignedInAccount}
                                    className="font-semibold text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
                                  >
                                    Use signed-in account ({user?.name})
                                  </button>
                                )}
                                {!user && (
                                  <Link
                                    to="/login"
                                    search={{
                                      ...(loginSearch || {}),
                                      returnTo: 'register-department',
                                    }}
                                    className="font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                                  >
                                    Open login page
                                  </Link>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={verifyingAccount || !isOnline}
                                onClick={() => void handleVerifyExistingAccount()}
                                className={primaryBtn}
                              >
                                <span>{verifyingAccount ? 'Verifying…' : 'Verify & pull details'}</span>
                                <ArrowRight className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-neutral-600 dark:text-neutral-400">
                            You will create a dedicated officer login in Step 3. Switch to{' '}
                            <button
                              type="button"
                              onClick={() => setDeptUserMode('existing')}
                              className="font-semibold text-red-600 hover:underline dark:text-red-400"
                            >
                              Use existing account
                            </button>{' '}
                            if you already have a Huduma Hub account.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      {deptSignupRestricted && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/40 sm:col-span-2">
                          <Field
                            label="Department authorization code (required)"
                            hint="Desk registration is restricted to approved agencies with an active access code."
                          >
                            {(id) => <input id={id} type="text" required value={deptSignupCode} onChange={(e) => setDeptSignupCode(e.target.value)} placeholder="Code issued by an administrator or manager" className={`${inputCls} font-mono`} />}
                          </Field>
                        </div>
                      )}

                      <Field label="Department / company name">
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            value={deptName}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setDeptName(nextName);
                              if (!deptCodeTouchedRef.current || !deptCode.trim()) {
                                setDeptCode(deriveDepartmentShortCode(nextName));
                              }
                            }}
                            placeholder="e.g. Kenya Revenue Authority"
                            className={inputCls}
                          />
                        )}
                      </Field>

                      <div className="grid grid-cols-3 gap-2">
                        <Field
                          label="Short code"
                          labelAside={
                            deptCode && deptCode === deriveDepartmentShortCode(deptName) ? (
                              <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                Auto-created
                              </span>
                            ) : undefined
                          }
                          className="col-span-2"
                        >
                          {(id) => (
                            <input
                              id={id}
                              type="text"
                              required
                              maxLength={6}
                              value={deptCode}
                              onChange={(e) => {
                                const nextCode = e.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9-]/g, '')
                                  .slice(0, 6);
                                deptCodeTouchedRef.current =
                                  Boolean(nextCode) &&
                                  nextCode !== deriveDepartmentShortCode(deptName);
                                setDeptCode(nextCode);
                              }}
                              placeholder="KRA"
                              className={inputCls}
                            />
                          )}
                        </Field>
                        <Field label="Accent">
                          {(id) => <input id={id} type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="h-[42px] w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900" />}
                        </Field>
                      </div>

                      <Field label="Services description" className="sm:col-span-2">
                        {(id) => <input id={id} type="text" required value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} placeholder="Describe the citizen services handled in this room" className={inputCls} />}
                      </Field>

                      <ImagePickerDropzone
                        className="sm:col-span-2"
                        label="Department / company logo (required)"
                        file={deptLogoFile}
                        previewUrl={deptLogoPreview}
                        previewAlt="Department logo preview"
                        emptyTitle="Upload official department logo"
                        emptyDescription="Drag & drop an image, paste, or click to browse (PNG, JPG, WEBP, SVG, ICO up to 5 MB)."
                        filledDescription="Click, paste, or drag & drop a new image to replace."
                        onSelectFile={handleFilePreview}
                        onRemove={() => {
                          setDeptLogoFile(null);
                          setDeptLogoPreview(null);
                        }}
                        onError={(msg) => fail(msg)}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      {!user ? (
                        <Link
                          to="/login"
                          search={{
                            ...(loginSearch || {}),
                            returnTo: 'register-department',
                          }}
                          className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                        >
                          Already registered? Sign in
                        </Link>
                      ) : (
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          Step 1 of 3 — Identity &amp; logo
                        </span>
                      )}
                      <button type="button" onClick={handleNextDeptStep} className={primaryBtn}>
                        <span>Continue to contact &amp; counter</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {deptStep === 2 && (
                  <motion.div key="dept-step-2" {...stepAnim} className="space-y-5">
                    <StepProgressHeader progressLabel="Registration progress"
                      title={<NumberedTitle n="02">Contact &amp; counter</NumberedTitle>}
                      description={`How citizens and the centre reach ${deptName || 'your desk'}, and where to find it in the building.`}
                      step={2}
                      total={3}
                      onGo={goToDeptStep}
                    />

                    {activeDeptAccount && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                        <span>
                          Contact pre-filled from{' '}
                          <span className="font-semibold text-black dark:text-white">
                            {activeDeptAccount.name}
                          </span>
                          ’s account. Edit below if your desk uses a separate official line.
                        </span>
                        <button
                          type="button"
                          onClick={() => pullContactFromAccount(activeDeptAccount, true)}
                          className="shrink-0 font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          Reset to account contact
                        </button>
                      </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Official department email">
                        {(id) => <input id={id} type="email" required value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} placeholder="desk@agency.go.ke" className={inputCls} />}
                      </Field>
                      <Field label="Department phone line (Kenyan or 4-digit)">
                        {(id) => <input id={id} type="tel" required value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} placeholder="+254 712 345 678 or 1919" className={inputCls} />}
                      </Field>
                      <div className="sm:col-span-2">
                        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          <label htmlFor="office-location">Huduma Centre location</label>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3" aria-hidden />
                            <span>Auto-filled</span>
                          </span>
                        </div>
                        <input
                          id="office-location"
                          type="text"
                          required
                          readOnly
                          value={effectiveCenterLocation || officeLocation}
                          placeholder="Active Huduma Centre location"
                          className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-3.5 py-2.5 text-sm font-medium text-neutral-700 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                        />
                      </div>

                      <Field label="Counter number (optional)">
                        {(id) => <input id={id} type="text" value={counterNumber} onChange={(e) => setCounterNumber(e.target.value)} placeholder="e.g. Counter 14" className={inputCls} />}
                      </Field>
                      <Field label="Floor / wing (optional)">
                        {(id) => <input id={id} type="text" value={floorWing} onChange={(e) => setFloorWing(e.target.value)} placeholder="e.g. Ground floor, East wing" className={inputCls} />}
                      </Field>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button type="button" onClick={() => goToDeptStep(1)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <button type="button" onClick={handleNextDeptStep} className={primaryBtn}>
                        <span>Continue to officer account</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {deptStep === 3 && (
                  <motion.div key="dept-step-3" {...stepAnim} className="space-y-5">
                    <StepProgressHeader progressLabel="Registration progress"
                      title={<NumberedTitle n="03">Attach desk officer account</NumberedTitle>}
                      description={`Every department desk must be linked to an officer account for ${deptName} (${deptCode}). You can add extra desk managers later in Department Settings.`}
                      step={3}
                      total={3}
                      onGo={goToDeptStep}
                    />

                    <div role="tablist" aria-label="Officer account option" className="grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={deptUserMode === 'existing'}
                        onClick={() => {
                          setDeptUserMode('existing');
                          resetFeedback();
                        }}
                        className={`rounded-md px-3 py-2 text-xs font-semibold transition ${
                          deptUserMode === 'existing'
                            ? 'bg-red-600 text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {activeDeptAccount ? 'Use authenticated account' : 'Link existing user account'}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={deptUserMode === 'new'}
                        onClick={() => {
                          setDeptUserMode('new');
                          resetFeedback();
                        }}
                        className={`rounded-md px-3 py-2 text-xs font-semibold transition ${
                          deptUserMode === 'new'
                            ? 'bg-red-600 text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        Create new officer account
                      </button>
                    </div>

                    {deptUserMode === 'existing' ? (
                      activeDeptAccount ? (
                        <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                            <div className="flex items-center gap-3">
                              <UserAvatar
                                name={activeDeptAccount.name}
                                color={activeDeptAccount.avatarColor || '#DC2626'}
                                src={activeDeptAccount.avatarUrl}
                                size="md"
                              />
                              <div>
                                <div className="flex items-center gap-1.5 text-sm font-semibold text-black dark:text-white">
                                  <span>{activeDeptAccount.name}</span>
                                  <UserCheck className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                                </div>
                                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                                  Verified account details pulled automatically — no password re-entry required
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleSwitchLinkedAccount}
                              className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                            >
                              Use a different account
                            </button>
                          </div>

                          <dl className="grid gap-3 text-xs sm:grid-cols-2">
                            <div>
                              <dt className="text-neutral-500 dark:text-neutral-400">Officer email</dt>
                              <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                {activeDeptAccount.email}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-neutral-500 dark:text-neutral-400">Officer phone</dt>
                              <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                {activeDeptAccount.phone || 'Not set'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-neutral-500 dark:text-neutral-400">National ID</dt>
                              <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                {activeDeptAccount.nationalId || 'Not set'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-neutral-500 dark:text-neutral-400">Recovery email</dt>
                              <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                {activeDeptAccount.recoveryEmail || activeDeptAccount.email}
                              </dd>
                            </div>
                            <div className="sm:col-span-2">
                              <dt className="text-neutral-500 dark:text-neutral-400">Face verification</dt>
                              <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-neutral-900 dark:text-neutral-100">
                                <ScanFace
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    activeDeptAccount.hasFaceReference
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-neutral-400'
                                  }`}
                                  aria-hidden
                                />
                                <span>
                                  {activeDeptAccount.hasFaceReference
                                    ? `Face ID already set up${
                                        activeDeptAccount.faceCapturedAt
                                          ? ` (${new Date(activeDeptAccount.faceCapturedAt).toLocaleDateString()})`
                                          : ''
                                      }`
                                    : 'Not set up yet — optional in Settings later'}
                                </span>
                              </dd>
                            </div>
                          </dl>
                        </div>
                      ) : (
                        <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-neutral-600 dark:text-neutral-400">
                              Authenticate an existing Huduma Hub account to pull its officer details and assign it to {deptName || 'this desk'}.
                            </p>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setExistingAuthMethod('password')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                  existingAuthMethod === 'password'
                                    ? 'bg-red-600 text-white'
                                    : 'border border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300'
                                }`}
                              >
                                Password
                              </button>
                              <button
                                type="button"
                                onClick={() => setExistingAuthMethod('passcode')}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                  existingAuthMethod === 'passcode'
                                    ? 'bg-red-600 text-white'
                                    : 'border border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300'
                                }`}
                              >
                                <KeyRound className="h-3 w-3" />
                                <span>Passcode</span>
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Account email, phone, or National ID">
                              {(id) => (
                                <input
                                  id={id}
                                  type="text"
                                  required
                                  value={existingIdentifier}
                                  onChange={(e) => setExistingIdentifier(e.target.value)}
                                  onKeyDown={handleInlineAuthKeyDown}
                                  placeholder="officer@agency.go.ke, +254..., or ID"
                                  className={inputCls}
                                />
                              )}
                            </Field>
                            {existingAuthMethod === 'passcode' ? (
                              <Field label="Quick-login passcode">
                                {(id) => (
                                  <PasswordInput
                                    id={id}
                                    vis={existingPasscodeVis}
                                    value={existingPasscode}
                                    onChange={setExistingPasscode}
                                    onKeyDown={handleInlineAuthKeyDown}
                                    minLength={4}
                                    maxLength={12}
                                    mono
                                    noun="passcode"
                                    placeholder="Verify quick-login passcode"
                                    autoComplete="off"
                                  />
                                )}
                              </Field>
                            ) : (
                              <Field label="Account password">
                                {(id) => (
                                  <PasswordInput
                                    id={id}
                                    vis={existingPasswordVis}
                                    value={existingPassword}
                                    onChange={setExistingPassword}
                                    onKeyDown={handleInlineAuthKeyDown}
                                    placeholder="Verify existing password"
                                    autoComplete="current-password"
                                  />
                                )}
                              </Field>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-3">
                              {currentUserEligibleForDept && useDifferentAccount && (
                                <button
                                  type="button"
                                  onClick={handleUseSignedInAccount}
                                  className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                                >
                                  Use signed-in account ({user?.name})
                                </button>
                              )}
                              {!user && (
                                <Link
                                  to="/login"
                                  search={{
                                    ...(loginSearch || {}),
                                    returnTo: 'register-department',
                                  }}
                                  className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                                >
                                  Open login page
                                </Link>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={verifyingAccount || !isOnline}
                              onClick={() => void handleVerifyExistingAccount()}
                              className={outlineBtn}
                            >
                              <span>{verifyingAccount ? 'Verifying…' : 'Verify & pull account details'}</span>
                            </button>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Officer full name">
                          {(id) => <input id={id} type="text" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Officer full name" className={inputCls} />}
                        </Field>
                        <Field label="Officer login email">
                          {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="officer@agency.go.ke" className={inputCls} />}
                        </Field>
                        <Field label="Officer phone number">
                          {(id) => <input id={id} type="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254 7XX XXX XXX" className={inputCls} />}
                        </Field>
                        <Field
                          label="Officer National ID"
                          hint={
                            isRegIdCaptured
                              ? 'Captured from ID photo · retake or remove photo to edit'
                              : '7–8 digit ID or 9-digit Maisha Namba'
                          }
                        >
                          {(id) => (
                            <input
                              id={id}
                              type="text"
                              inputMode="numeric"
                              required
                              disabled={isRegIdLockedInput}
                              value={nationalId}
                              onChange={(e) => setNationalId(e.target.value)}
                              placeholder={
                                mandatoryNationalIdVerification
                                  ? 'Auto-fills from ID photo or enter 7–9 digits'
                                  : 'e.g. 34567890'
                              }
                              className={`${inputCls} disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-700 dark:disabled:bg-neutral-800/70 dark:disabled:text-neutral-300`}
                            />
                          )}
                        </Field>

                        <div className="sm:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                              <CreditCard className="h-4 w-4 text-red-600" />
                              {mandatoryNationalIdVerification
                                ? 'Officer National ID photo verification (required)'
                                : 'Upload officer ID photo (optional)'}
                            </span>
                            {regIdCardDataUrl && (
                              <span className={`text-xs font-semibold ${regIdOcrStatus === 'extracted' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                {regIdOcrStatus === 'extracted'
                                  ? `ID captured${regIdKind ? ` · ${formatKenyanNationalIdKind(regIdKind)}` : ''}`
                                  : regIdOcrStatus === 'reading'
                                    ? 'Reading…'
                                    : 'Number not read'}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                            {mandatoryNationalIdVerification
                              ? 'Mandatory National ID verification is enabled. Capture or upload a clear photo of the front of the officer’s ID card — once captured, the ID field locks to match the card.'
                              : 'Upload or capture a clear photo of the front of the officer’s ID card to verify their National ID automatically at signup.'}
                          </p>
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setRegIdDragging(true);
                            }}
                            onDragLeave={() => setRegIdDragging(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setRegIdDragging(false);
                              void handleRegIdFileSelected(e.dataTransfer.files?.[0]);
                            }}
                            className={`mt-3 overflow-hidden rounded-lg border border-dashed transition ${regIdDragging ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'}`}
                          >
                            {regIdCardDataUrl ? (
                              <div className="flex justify-center bg-neutral-950/95 p-2.5">
                                <img
                                  src={regIdCardDataUrl}
                                  alt="Officer ID card front preview"
                                  className="h-36 w-auto max-w-full rounded object-contain sm:h-40"
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={regIdProcessing || submitting}
                                onClick={() => regIdFileInputRef.current?.click()}
                                className="flex aspect-[5/2] w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                              >
                                {regIdProcessing ? (
                                  <RefreshCw className="h-5 w-5 animate-spin" />
                                ) : (
                                  <Upload className="h-5 w-5 text-neutral-400" />
                                )}
                                <span className="font-medium">
                                  {regIdProcessing ? 'Reading ID number…' : 'Upload or capture officer ID card front'}
                                </span>
                                <span className="text-[11px] text-neutral-400">JPEG, PNG, or WEBP</span>
                              </button>
                            )}
                          </div>
                          {regIdOcrStatus === 'reading' && (
                            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                              <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
                              <span>Reading ID number from front card…</span>
                            </p>
                          )}
                          {regIdOcrStatus === 'not_found' && regIdOcrHint && (
                            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                              {regIdOcrHint}
                            </p>
                          )}
                          <input
                            ref={regIdFileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void handleRegIdFileSelected(file);
                            }}
                          />
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={`${outlineBtn} flex-1 min-w-[140px]`}
                              disabled={regIdProcessing || submitting}
                              onClick={() => regIdFileInputRef.current?.click()}
                            >
                              <Upload className="h-3.5 w-3.5" />
                              <span>{regIdCardDataUrl ? 'Replace ID photo' : 'Choose ID photo'}</span>
                            </button>
                            <button
                              type="button"
                              className={`${outlineBtn} flex-1 min-w-[140px]`}
                              disabled={regIdProcessing || submitting}
                              onClick={() => setIdCameraOpen(true)}
                            >
                              <Camera className="h-3.5 w-3.5" />
                              <span>{regIdCardDataUrl ? 'Retake live photo' : 'Capture live photo'}</span>
                            </button>
                            {regIdCardDataUrl && (
                              <button
                                type="button"
                                aria-label="Remove officer ID photo"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                                onClick={() => {
                                  const wasExtracted = regIdOcrStatus === 'extracted';
                                  setRegIdCardDataUrl(null);
                                  setRegIdKind(null);
                                  setRegIdOcrStatus('idle');
                                  setRegIdOcrHint(null);
                                  if (wasExtracted || mandatoryNationalIdVerification) setNationalId('');
                                }}
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <Field label="Recovery email (optional)" className="sm:col-span-2">
                          {(id) => <input id={id} type="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder="backup-desk@agency.go.ke" className={inputCls} />}
                        </Field>
                        {passwordFields}
                        <Field
                          label="Quick-login passcode (optional)"
                          hint="4–12 letters or digits. Lets the officer sign in fast with email, phone, or ID."
                          className="sm:col-span-2"
                        >
                          {(id) => (
                            <PasswordInput id={id} vis={officerPasscodeVis} value={officerPasscode} onChange={setOfficerPasscode} required={false} minLength={4} maxLength={12} mono noun="passcode" autoComplete="off" placeholder="e.g. 2580" />
                          )}
                        </Field>

                        <div className="sm:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-3">
                              {faceCaptureDataUrl ? (
                                <img
                                  src={faceCaptureDataUrl}
                                  alt="Officer captured face reference"
                                  className="h-12 w-12 shrink-0 rounded-lg border border-neutral-300 object-cover blur-md dark:border-neutral-700"
                                />
                              ) : (
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-white text-neutral-500 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-400">
                                  <Camera className="h-5 w-5" />
                                </div>
                              )}
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                                  <ShieldCheck className="h-3.5 w-3.5 text-red-600" />
                                  <span>Officer face reference (optional)</span>
                                </div>
                                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                                  {faceCaptureDataUrl
                                    ? 'Officer reference photo captured · Stored privately on this account.'
                                    : 'Optional camera capture for staff identity checks and recovery.'}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={handleOpenFaceCapture}
                                className={outlineBtn}
                              >
                                {faceCaptureDataUrl ? (
                                  <RefreshCw className="h-3.5 w-3.5" />
                                ) : (
                                  <Camera className="h-3.5 w-3.5" />
                                )}
                                <span>{faceCaptureDataUrl ? 'Retake' : 'Capture face'}</span>
                              </button>
                              {faceCaptureDataUrl && (
                                <button
                                  type="button"
                                  onClick={() => setFaceCaptureDataUrl(null)}
                                  aria-label="Remove captured officer face photo"
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />

                    <div className="flex items-center justify-between pt-2">
                      <button type="button" onClick={() => goToDeptStep(2)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <button type="submit" disabled={submitting || !isOnline} className={`${primaryBtn} py-3`}>
                        <span>{submitting ? 'Submitting…' : 'Submit department for approval'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.form>
          )}
        </AnimatePresence>
      </main>
      <IdCardCaptureModal
        open={idCameraOpen}
        onClose={() => setIdCameraOpen(false)}
        onCapture={(dataUrl) => void processRegIdDataUrl(dataUrl)}
      />
    </div>
  );
};