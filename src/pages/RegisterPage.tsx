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
  LocateFixed,
  Lock,
  Mail,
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
import {DepartmentServicesEditor} from '../components/DepartmentServicesEditor.tsx';
import {IdCardCaptureModal} from '../components/IdCardCaptureModal.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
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
import {
  api,
  EmailTwoFactorChallengeError,
  EmailVerificationRequiredError,
  FaceTwoFactorChallengeError,
  setAuthToken,
  type EmailTwoFactorChallengePayload,
  type EmailVerificationChallengePayload,
  type FaceTwoFactorChallengePayload,
  type LocationSource,
  type UserProfile,
} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {
  clearRouteDraft,
  peekRouteDraft,
  saveRouteDraft,
  setPendingFaceCaptureRequest,
  useConsumeFaceCaptureResults,
} from '../lib/faceCaptureBridge.ts';
import {
  inspectIdCardPortraitInBrowser,
  prefetchBrowserFaceGuideDetector,
} from '../lib/faceGuideDetector.ts';
import {loadCanvasFromImageDataUrl, normalizeIdCardFileToCanvas} from '../lib/idCardImage.ts';
import {bannerReveal, FAST_TRANSITION} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {formatKenyanNationalIdKind, validateKenyanNationalId} from '../lib/nationalId.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {deriveDepartmentShortCode} from '../lib/shortCode.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {usePersistedInput, usePasswordVisibility} from '../lib/usePersistedInput.ts';

type RegisterMode = 'citizen' | 'department';

const inputCls =
  'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:border-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500';
const primaryBtn =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-[40px]';
const outlineBtn =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-medium whitespace-nowrap text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black [@media(pointer:coarse)]:min-h-[40px]';

const VERIFIED_DEPT_ACCOUNT_STORAGE_KEY = 'reg-verifiedDeptAccount';

type VerifiedDeptAccountState = {
  user: UserProfile;
  linkToken: string;
};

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
  const {
    user,
    isAuthLoading,
    isOnline,
    signupEmailVerificationEnabled,
    signInWithSession,
    logout,
  } = useHuduma();
  const toast = useToast();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const enforceSignupIdVerification =
    bootstrap?.capabilities?.enforceSignupIdVerification !== false;
  const backNav = useGoBack(
    '/centre',
    bootstrap?.branding?.centerName || 'home',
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
          ? `Register Department Desk — ${registerCentreName} | Huduma Guide`
          : `Citizen Registration — ${registerCentreName} | Huduma Guide`,
      description:
        mode === 'department'
          ? `Register an official government department service desk at ${registerCentreName} on Huduma Guide.`
          : `Create your citizen account to message reception and department desks privately at ${registerCentreName}.`,
      path: '/register',
      image: bootstrap?.branding?.heroImageUrl || '/og-image.png',
      imageAlt: `${registerCentreName} — Huduma Guide Registration`,
      siteName: 'Huduma Guide',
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
      faceExtraSamples?: Array<{
        angleKey: 'left' | 'right' | 'up' | 'down' | 'alt_light';
        imageDataUrl: string;
      }>;
      idCardDataUrl?: string | null;
      idPortraitStatus?: 'idle' | 'detected' | 'missing';
      ocrStatus?: 'idle' | 'reading' | 'extracted' | 'not_found';
      ocrHint?: string | null;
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
  const [faceExtraSamples, setFaceExtraSamples] = useState<
    Array<{angleKey: 'left' | 'right' | 'up' | 'down' | 'alt_light'; imageDataUrl: string}>
  >(registerDraft?.faceExtraSamples ?? []);
  const idFileInputRef = useRef<HTMLInputElement | null>(null);
  const [idCardDataUrl, setIdCardDataUrl] = useState<string | null>(
    registerDraft?.idCardDataUrl ?? null,
  );
  const [idPortraitStatus, setIdPortraitStatus] = useState<'idle' | 'detected' | 'missing'>(
    registerDraft?.idPortraitStatus ?? 'idle',
  );
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'reading' | 'extracted' | 'not_found'>(
    registerDraft?.ocrStatus ?? 'idle',
  );
  const [ocrHint, setOcrHint] = useState<string | null>(registerDraft?.ocrHint ?? null);
  const [loadingIdImage, setLoadingIdImage] = useState(false);
  const [idDragging, setIdDragging] = useState(false);
  const [idCameraModalOpen, setIdCameraModalOpen] = useState(false);

  const [residencyManuallyEdited, setResidencyManuallyEdited] = useState(false);
  const [residencySource, setResidencySource] = useState<LocationSource>('self_declared');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const autoGpsAttemptedRef = useRef(false);

  useConsumeFaceCaptureResults(['register_face', 'dept_verify_2fa'], (capture) => {
    if (capture.purpose === 'register_face' && capture.status === 'captured') {
      setFaceCaptureDataUrl(capture.dataUrl);
      setFaceExtraSamples(capture.extraSamples ?? []);
    } else if (capture.purpose === 'dept_verify_2fa' && capture.status === 'dept_verified') {
      autoPulledUserIdRef.current = capture.user.id;
      setVerifiedExistingAccount({user: capture.user, linkToken: capture.linkToken});
      setUseDifferentAccount(Boolean(user && capture.user.id !== user.id));
      setDeptUserMode('existing');
      setExistingPassword('');
      setExistingPasscode('');
      pullContactFromAccount(capture.user, false);
      const msg = `Two-factor face verification passed for ${capture.user.name}. Officer profile details pulled for setup.`;
      setError(null);
      setNotice(msg);
      toast.success(`Details pulled from ${capture.user.name}`);
    } else if (capture.purpose === 'dept_verify_2fa' && capture.status === 'auth_error') {
      const msg =
        capture.error instanceof Error
          ? capture.error.message
          : 'Two-factor face verification failed.';
      setError(msg);
      toast.error(msg);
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

  // Signup / unverified-account email OTP verification gate
  const [emailVerificationChallenge, setEmailVerificationChallenge] = useState<
    | (EmailVerificationChallengePayload & {
        context: 'citizen' | 'department' | 'dept_link';
        departmentName?: string;
        departmentSlug?: string;
        staySignedInReturnTo?: string;
      })
    | null
  >(null);
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [emailVerifyResendCooldown, setEmailVerifyResendCooldown] = useState(0);
  const [resendingEmailVerify, setResendingEmailVerify] = useState(false);

  // Existing-account department linking Email OTP 2FA challenge
  const [deptLinkEmail2faChallenge, setDeptLinkEmail2faChallenge] =
    useState<EmailTwoFactorChallengePayload | null>(null);
  const [deptLinkEmail2faCode, setDeptLinkEmail2faCode] = useState('');
  const [deptLinkEmail2faRecoveryCode, setDeptLinkEmail2faRecoveryCode] = useState('');
  const [deptLinkEmail2faUseRecovery, setDeptLinkEmail2faUseRecovery] = useState(false);
  const [deptLinkEmail2faResendCooldown, setDeptLinkEmail2faResendCooldown] = useState(0);
  const [verifyingDeptEmail2fa, setVerifyingDeptEmail2fa] = useState(false);
  const [resendingDeptEmail2fa, setResendingDeptEmail2fa] = useState(false);

  useEffect(() => {
    if (emailVerifyResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailVerifyResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailVerifyResendCooldown]);

  useEffect(() => {
    if (deptLinkEmail2faResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setDeptLinkEmail2faResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deptLinkEmail2faResendCooldown]);

  // Department details & officer assignment mode
  const [deptName, setDeptName] = usePersistedInput('', {storageKey: 'reg-deptName'});
  const [deptCode, setDeptCode] = usePersistedInput('', {storageKey: 'reg-deptCode'});
  const [deptDesc, setDeptDesc] = usePersistedInput('', {storageKey: 'reg-deptDesc'});
  const [servicesOffered, setServicesOffered] = usePersistedInput('', {
    storageKey: 'reg-servicesOffered',
  });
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
  const deptLogoFileRef = useRef<File | null>(null);
  const deptLogoPreviewUrlRef = useRef<string | null>(null);
  const deptDescRef = useRef(deptDesc);
  const servicesOfferedRef = useRef(servicesOffered);
  const companyEmailRef = useRef(companyEmail);
  const companyPhoneRef = useRef(companyPhone);
  const accentColorRef = useRef(accentColor);
  const deptDescTouchedRef = useRef(false);
  const servicesOfferedTouchedRef = useRef(false);
  const companyEmailTouchedRef = useRef(false);
  const companyPhoneTouchedRef = useRef(false);
  const accentColorTouchedRef = useRef(false);
  const deptLogoTouchedRef = useRef(false);
  const deptLogoAutoFilledRef = useRef(false);
  const autoFilledDeptRef = useRef<{
    shortCode?: string;
    description?: string;
    servicesOffered?: string;
    email?: string;
    phone?: string;
    accentColor?: string;
  }>({});
  const lastDeptLookupRef = useRef('');
  const deptLookupSeqRef = useRef(0);
  const deptLookupAbortRef = useRef<AbortController | null>(null);
  deptLogoFileRef.current = deptLogoFile;
  deptDescRef.current = deptDesc;
  servicesOfferedRef.current = servicesOffered;
  companyEmailRef.current = companyEmail;
  companyPhoneRef.current = companyPhone;
  accentColorRef.current = accentColor;

  const deptSignupMode = bootstrap?.departmentSignupMode || 'open';
  const deptSignupDisabled = deptSignupMode === 'disabled';
  const deptSignupRestricted = deptSignupMode === 'restricted';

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
    if (
      !user ||
      submitting ||
      pendingRecoveryGate ||
      pendingCitizenOnboarding ||
      emailVerificationChallenge
    ) {
      return;
    }
    if (mode === 'department' || (searchParams?.mode === 'department' && !deptSignupDisabled)) {
      return;
    }
    const joinSlug = searchParams?.join?.trim();
    if (joinSlug) {
      void navigate({to: '/departments/$slug', params: {slug: joinSlug}});
      return;
    }
    if (user.role === 'admin' || user.role === 'manager') {
      void navigate({to: '/admin'});
      return;
    }
    if (user.role === 'department') {
      void navigate({to: '/department-settings'});
      return;
    }
    void navigate({to: '/centre'});
  }, [
    user,
    mode,
    deptSignupDisabled,
    submitting,
    pendingRecoveryGate,
    pendingCitizenOnboarding,
    emailVerificationChallenge,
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

  useEffect(() => {
    return () => {
      deptLookupAbortRef.current?.abort();
      if (deptLogoPreviewUrlRef.current) {
        URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
        deptLogoPreviewUrlRef.current = null;
      }
    };
  }, []);

  const clearAutoFilledDeptFields = () => {
    deptLookupAbortRef.current?.abort();
    deptLookupSeqRef.current += 1;
    lastDeptLookupRef.current = '';

    const prev = autoFilledDeptRef.current;
    if (prev.description && !deptDescTouchedRef.current && deptDescRef.current === prev.description) {
      setDeptDesc('');
    }
    if (
      prev.servicesOffered &&
      !servicesOfferedTouchedRef.current &&
      servicesOfferedRef.current === prev.servicesOffered
    ) {
      setServicesOffered('');
    }
    if (prev.email && !companyEmailTouchedRef.current && companyEmailRef.current === prev.email) {
      setCompanyEmail('');
    }
    if (prev.phone && !companyPhoneTouchedRef.current && companyPhoneRef.current === prev.phone) {
      setCompanyPhone('');
    }
    if (
      prev.accentColor &&
      !accentColorTouchedRef.current &&
      accentColorRef.current === prev.accentColor
    ) {
      setAccentColor('#DC2626');
    }
    if (deptLogoAutoFilledRef.current && !deptLogoTouchedRef.current) {
      if (deptLogoPreviewUrlRef.current) {
        URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
        deptLogoPreviewUrlRef.current = null;
      }
      deptLogoAutoFilledRef.current = false;
      setDeptLogoFile(null);
      setDeptLogoPreview(null);
    }
    autoFilledDeptRef.current = {};
  };

  useEffect(() => {
    if (mode !== 'department' || deptSignupDisabled || isFirstRunSetup || !isOnline) return;
    const query = deptName.trim();
    if (query.length < 3 || query.toLowerCase() === lastDeptLookupRef.current) return;

    const timer = window.setTimeout(() => {
      deptLookupAbortRef.current?.abort();
      const controller = new AbortController();
      deptLookupAbortRef.current = controller;
      const seq = ++deptLookupSeqRef.current;
      lastDeptLookupRef.current = query.toLowerCase();

      void (async () => {
        try {
          const hint = await api.getDepartmentDetailsHint(query, controller.signal);
          if (controller.signal.aborted || seq !== deptLookupSeqRef.current || !hint.found) return;

          if (hint.shortCode && hint.shortCode !== 'GEN' && !deptCodeTouchedRef.current) {
            const cleanCode = hint.shortCode.slice(0, 6);
            autoFilledDeptRef.current.shortCode = cleanCode;
            setDeptCode(cleanCode);
          }

          if (
            hint.description &&
            !deptDescTouchedRef.current &&
            (!deptDescRef.current.trim() ||
              deptDescRef.current === autoFilledDeptRef.current.description)
          ) {
            autoFilledDeptRef.current.description = hint.description;
            setDeptDesc(hint.description);
          }

          if (
            hint.servicesOffered &&
            !servicesOfferedTouchedRef.current &&
            (!servicesOfferedRef.current.trim() ||
              servicesOfferedRef.current === autoFilledDeptRef.current.servicesOffered)
          ) {
            autoFilledDeptRef.current.servicesOffered = hint.servicesOffered;
            setServicesOffered(hint.servicesOffered);
          }

          if (
            hint.companyEmail &&
            !companyEmailTouchedRef.current &&
            (!companyEmailRef.current.trim() ||
              companyEmailRef.current === autoFilledDeptRef.current.email ||
              companyEmailRef.current.trim() === lastPulledContactRef.current.email)
          ) {
            autoFilledDeptRef.current.email = hint.companyEmail;
            setCompanyEmail(hint.companyEmail);
          }

          const phoneCheck = hint.companyPhone
            ? validateKenyanSupportPhone(hint.companyPhone)
            : null;
          if (
            phoneCheck?.valid &&
            phoneCheck.normalized &&
            !companyPhoneTouchedRef.current &&
            (!companyPhoneRef.current.trim() ||
              companyPhoneRef.current === autoFilledDeptRef.current.phone ||
              companyPhoneRef.current.trim() === lastPulledContactRef.current.phone)
          ) {
            autoFilledDeptRef.current.phone = phoneCheck.normalized;
            setCompanyPhone(phoneCheck.normalized);
          }

          if (
            hint.accentColor &&
            /^#[0-9a-fA-F]{6}$/.test(hint.accentColor) &&
            !accentColorTouchedRef.current &&
            (accentColorRef.current === '#DC2626' ||
              accentColorRef.current === autoFilledDeptRef.current.accentColor)
          ) {
            autoFilledDeptRef.current.accentColor = hint.accentColor;
            setAccentColor(hint.accentColor);
          }

          if (
            hint.logoUrl &&
            !deptLogoTouchedRef.current &&
            (!deptLogoFileRef.current || deptLogoAutoFilledRef.current)
          ) {
            const file = await api.fetchDepartmentAssetFile(hint.logoUrl, controller.signal);
            if (
              !file ||
              controller.signal.aborted ||
              seq !== deptLookupSeqRef.current ||
              deptLogoTouchedRef.current ||
              (deptLogoFileRef.current && !deptLogoAutoFilledRef.current)
            ) {
              return;
            }
            if (deptLogoPreviewUrlRef.current) {
              URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
            }
            const objectUrl = URL.createObjectURL(file);
            deptLogoPreviewUrlRef.current = objectUrl;
            deptLogoAutoFilledRef.current = true;
            setDeptLogoFile(file);
            setDeptLogoPreview(objectUrl);
          }
        } catch {
          // Stop silently if lookup fails
        }
      })();
    }, 700);

    return () => window.clearTimeout(timer);
  }, [mode, deptSignupDisabled, isFirstRunSetup, isOnline, deptName]);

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

  const detectResidencyFromGps = async (options?: {silent?: boolean}) => {
    const silent = Boolean(options?.silent);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!silent) {
        setGpsError('Location services are not supported in this browser.');
      }
      return;
    }
    if (!isOnline) {
      if (!silent) {
        setGpsError('Reconnect to look up your location from GPS.');
      }
      return;
    }
    if (!silent) setGpsError(null);
    setGpsLoading(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 300_000,
        });
      });
      const res = await api.reverseGeocodeLocation(
        pos.coords.latitude,
        pos.coords.longitude,
      );
      if (res?.location) {
        setLocation(res.location);
        setResidencySource('gps');
        setResidencyManuallyEdited(false);
        setGpsError(null);
      }
    } catch (err) {
      if (!silent) {
        const geoCode =
          err && typeof err === 'object' && 'code' in err
            ? Number((err as {code?: unknown}).code)
            : 0;
        if (geoCode === 1) {
          setGpsError('Location permission denied. Allow location access or keep your typed residency.');
        } else if (err instanceof Error && err.message) {
          setGpsError(err.message);
        } else {
          setGpsError('Could not detect current GPS location.');
        }
      }
    } finally {
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    if (mode !== 'citizen' || citizenStep !== 1) return;
    prefetchBrowserFaceGuideDetector();
  }, [mode, citizenStep]);

  useEffect(() => {
    if (mode !== 'citizen') return;
    if (!idCardDataUrl && !faceCaptureDataUrl) return;
    saveRouteDraft('register', {
      password,
      confirmPassword,
      citizenPasscode,
      officerPasscode,
      existingPassword,
      existingPasscode,
      selectedOnboardingDeptIds,
      faceCaptureDataUrl,
      faceExtraSamples,
      idCardDataUrl,
      idPortraitStatus,
      ocrStatus,
      ocrHint,
    });
  }, [
    mode,
    idCardDataUrl,
    faceCaptureDataUrl,
    faceExtraSamples,
    idPortraitStatus,
    ocrStatus,
    ocrHint,
    password,
    confirmPassword,
    citizenPasscode,
    officerPasscode,
    existingPassword,
    existingPasscode,
    selectedOnboardingDeptIds,
  ]);

  useEffect(() => {
    if (
      mode !== 'citizen' ||
      citizenStep !== 1 ||
      autoGpsAttemptedRef.current ||
      location.trim() ||
      residencyManuallyEdited ||
      !isOnline
    ) {
      return;
    }
    autoGpsAttemptedRef.current = true;
    void detectResidencyFromGps({silent: true});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, citizenStep, isOnline]);

  useEffect(() => {
    if (!enforceSignupIdVerification) return;
    if (!idCardDataUrl || ocrStatus === 'not_found') {
      if (nationalId) setNationalId('');
    }
  }, [enforceSignupIdVerification, idCardDataUrl, ocrStatus, nationalId, setNationalId]);

  if (isFirstRunSetup) return <Navigate to="/login" />;

  const citizenTotalSteps = liveDepts.length > 0 ? 3 : 2;
  const inGate =
    Boolean(pendingCitizenOnboarding) ||
    Boolean(pendingRecoveryGate) ||
    Boolean(emailVerificationChallenge);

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
    setExistingPassword('');
    setExistingPasscode('');
    setVerifiedExistingAccount(null);
    deptLookupAbortRef.current?.abort();
    deptLookupSeqRef.current += 1;
    lastDeptLookupRef.current = '';
    deptDescTouchedRef.current = false;
    companyEmailTouchedRef.current = false;
    companyPhoneTouchedRef.current = false;
    accentColorTouchedRef.current = false;
    deptLogoTouchedRef.current = false;
    deptLogoAutoFilledRef.current = false;
    autoFilledDeptRef.current = {};
    if (deptLogoPreviewUrlRef.current) {
      URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
      deptLogoPreviewUrlRef.current = null;
    }
    setDeptLogoFile(null);
    setDeptLogoPreview(null);
    setFaceCaptureDataUrl(null);
    setIdCardDataUrl(null);
    setIdPortraitStatus('idle');
    setOcrStatus('idle');
    setOcrHint(null);
    setResidencyManuallyEdited(false);
    setResidencySource('self_declared');
    setGpsError(null);
    autoPulledUserIdRef.current = null;
    deptCodeTouchedRef.current = false;
    lastPulledContactRef.current = {email: '', phone: ''};
    setAccentColor('#DC2626');
    clearRouteDraft('register');
  };

  const processIdCardCapture = async (dataUrl: string, canvas: HTMLCanvasElement) => {
    setIdCardDataUrl(dataUrl);
    setLoadingIdImage(false);

    const [preCheck, ocrRes] = await Promise.all([
      inspectIdCardPortraitInBrowser(canvas),
      isOnline
        ? api.extractRegistrationNationalId({idCardDataUrl: dataUrl}).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (preCheck.ready || ocrRes) {
      const detected = Boolean(preCheck.detected || ocrRes?.portraitDetected);
      setIdPortraitStatus(detected ? 'detected' : 'missing');
    }

    if (ocrRes?.extractedIdNumber) {
      setNationalId(ocrRes.extractedIdNumber);
      setOcrStatus('extracted');
      const label = formatKenyanNationalIdKind(ocrRes.idKind);
      setOcrHint(`Captured ${label} ${ocrRes.extractedIdNumber} automatically from front ID photo.`);
    } else {
      setOcrStatus('not_found');
      if (enforceSignupIdVerification) {
        setNationalId('');
        setOcrHint(
          isOnline
            ? 'Could not capture a valid ID number from this photo — upload or capture a clearer, glare-free front photo.'
            : 'Offline — connect to the internet so the system can verify and capture your ID number.',
        );
      } else {
        setOcrHint(
          isOnline
            ? 'Could not read the ID number automatically — enter it manually below.'
            : 'Offline — enter your ID number manually below.',
        );
      }
    }
  };

  const handleIdCardFileSelected = async (file: File | undefined) => {
    if (!file || submitting) return;
    setError(null);
    setLoadingIdImage(true);
    setIdPortraitStatus('idle');
    setOcrStatus('reading');
    setOcrHint('Reading ID number and portrait from front card photo…');
    try {
      const {dataUrl, canvas} = await normalizeIdCardFileToCanvas(file);
      await processIdCardCapture(dataUrl, canvas);
    } catch (err) {
      setLoadingIdImage(false);
      setOcrStatus('idle');
      setOcrHint(null);
      setError(err instanceof Error ? err.message : 'Unable to process the ID card photo.');
    }
  };

  const handleIdCardDataUrlSelected = async (dataUrl: string) => {
    if (!dataUrl || submitting) return;
    setError(null);
    setLoadingIdImage(true);
    setIdPortraitStatus('idle');
    setOcrStatus('reading');
    setOcrHint('Reading ID number and portrait from captured ID card…');
    try {
      const canvas = await loadCanvasFromImageDataUrl(dataUrl);
      await processIdCardCapture(dataUrl, canvas);
    } catch (err) {
      setLoadingIdImage(false);
      setOcrStatus('idle');
      setOcrHint(null);
      setError(err instanceof Error ? err.message : 'Unable to process the captured ID card photo.');
    }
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
      faceExtraSamples,
      idCardDataUrl,
      idPortraitStatus,
      ocrStatus,
      ocrHint,
    });
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/register';
    const initialCaptured = faceCaptureDataUrl
      ? {
          front: faceCaptureDataUrl,
          ...Object.fromEntries(
            (faceExtraSamples || []).map((sample) => [sample.angleKey, sample.imageDataUrl]),
          ),
        }
      : undefined;
    setPendingFaceCaptureRequest({
      purpose: 'register_face',
      returnTo,
      returnLabel: 'Registration',
      title: faceCaptureDataUrl ? 'Continue multi-angle face setup' : 'Set up multi-angle face reference',
      description: faceCaptureDataUrl
        ? 'Already-captured angles stay saved — continue smoothly through any remaining angles.'
        : 'Capture your front face and gentle side or tilt angles so verification works smoothly across angles and lighting.',
      confirmLabel: 'Use captured angles',
      ...(initialCaptured ? {meta: {initialCaptured}} : {}),
    });
  };

  const handleFilePreview = (file: File | undefined) => {
    if (!file) return;
    deptLogoTouchedRef.current = true;
    deptLogoAutoFilledRef.current = false;
    if (deptLogoPreviewUrlRef.current) {
      URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
      deptLogoPreviewUrlRef.current = null;
    }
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

  const fail = (msg: string, title?: string) => {
    setError(msg);
    toast.warning(msg, title ? {title} : undefined);
  };

  /* ----- Citizen flow ----- */

  const goToCitizenStep = (step: number) => {
    setCitizenStepRaw(String(step));
    resetFeedback();
  };

  const handleNextCitizenStep = () => {
    setError(null);
    if (!fullName.trim() || !location.trim() || !phone.trim()) {
      setError('Fill in your name, phone number, and location before continuing.');
      return;
    }
    const phoneCheck = validateKenyanPhone(phone);
    if (!phoneCheck.valid) {
      fail(phoneCheck.error || 'Enter a valid Kenyan phone number.', 'Invalid Kenyan phone number');
      return;
    }
    if (enforceSignupIdVerification) {
      if (!idCardDataUrl) {
        fail(
          'Upload or capture the front of your Kenyan National ID or Maisha card so the system can capture your ID number.',
          'ID verification required',
        );
        return;
      }
      if (loadingIdImage || ocrStatus === 'reading') {
        setError('Please wait while the system captures your National ID from the card photo.');
        return;
      }
      if (ocrStatus !== 'extracted') {
        fail(
          'Could not capture a valid Kenyan National ID from your ID photo. Replace it with a clearer, glare-free photo of the front side.',
          'ID verification required',
        );
        return;
      }
    } else if (!nationalId.trim()) {
      setError('Fill in your National ID before continuing.');
      return;
    }
    const idCheck = validateKenyanNationalId(nationalId);
    if (!idCheck.valid) {
      fail(
        idCheck.error ||
          'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        'Invalid National ID',
      );
      return;
    }
    setPhone(phoneCheck.normalized);
    setNationalId(idCheck.normalized);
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
      fail(phoneCheck.error || 'Enter a valid Kenyan phone number.', 'Invalid Kenyan phone number');
      return;
    }
    if (enforceSignupIdVerification && (!idCardDataUrl || ocrStatus !== 'extracted')) {
      goToCitizenStep(1);
      fail(
        'Upload or capture a clear front photo of your National ID or Maisha card so the system captures your ID number.',
        'ID verification required',
      );
      return;
    }
    const idCheck = validateKenyanNationalId(nationalId);
    if (!idCheck.valid) {
      goToCitizenStep(1);
      fail(
        idCheck.error ||
          'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        'Invalid National ID',
      );
      return;
    }
    const strength = evaluatePasswordStrength(password);
    if (!strength.valid) {
      fail(strength.error || 'Please choose a strong password.', 'Weak password');
      return;
    }
    if (password !== confirmPassword) {
      fail('Passwords do not match. Re-enter the same password.', 'Password mismatch');
      return;
    }
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to register.', 'Terms required');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.registerCitizen({
        name: fullName,
        email,
        phone: phoneCheck.normalized,
        nationalId: idCheck.normalized,
        location,
        locationSource: residencySource,
        password,
        passcode: citizenPasscode.trim() || undefined,
        acceptedTerms: true,
        faceCaptureDataUrl: faceCaptureDataUrl || undefined,
        faceExtraSamples:
          faceCaptureDataUrl && faceExtraSamples.length > 0 ? faceExtraSamples : undefined,
        idCardDataUrl: idCardDataUrl || undefined,
      });
      if (res.requiresEmailVerification && res.verificationToken) {
        clearSavedInputs();
        setEmailVerificationChallenge({
          requiresEmailVerification: true,
          verificationToken: res.verificationToken,
          email: res.email || email,
          emailMasked: res.emailMasked,
          expiresAt: res.expiresAt,
          resendCooldownSeconds: res.resendCooldownSeconds,
          user: res.user,
          message: res.message,
          context: 'citizen',
        });
        setEmailVerificationCode('');
        setEmailVerifyResendCooldown(res.resendCooldownSeconds ?? 45);
        setNotice(
          res.message ||
            `We sent a 6-digit verification code to ${res.emailMasked || res.email || email}.`,
        );
        setSubmitting(false);
        return;
      }

      if (!res.token || !res.user) {
        throw new Error('Unexpected response while creating citizen account.');
      }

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
        void navigate({to: '/centre'});
      }, 450);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Citizen registration failed';
      setError(msg);
      toast.error(msg);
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
      if (firstSlug && firstSlug !== 'general') {
        void navigate({to: '/departments/$slug', params: {slug: firstSlug}});
      } else {
        void navigate({to: '/centre'});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save your selected departments';
      setError(msg);
      toast.error(msg);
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
        setError('Short code GEN is reserved for the Centre Directory.');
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
        fail(`Department phone: ${companyPhoneCheck.error}`, 'Invalid support phone number');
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

  const launchDeptVerify2faCapture = (
    challenge: FaceTwoFactorChallengePayload,
    identifierHint: string,
  ) => {
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/register?mode=department';
    setPendingFaceCaptureRequest({
      purpose: 'dept_verify_2fa',
      returnTo,
      returnLabel: 'Department setup',
      title: 'Two-factor face verification',
      description: challenge.userName
        ? `${challenge.userName} enabled two-factor face verification. Complete a live face check to pull their account details.`
        : 'This account has two-factor face verification enabled. Complete a live face check to pull its account details.',
      confirmLabel: 'Verify face & pull account',
      busyLabel: 'Verifying…',
      meta: {
        challengeToken: challenge.challengeToken,
        identifier: identifierHint,
      },
    });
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
        'Account credentials required',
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
      setDeptLinkEmail2faChallenge(null);
      setUseDifferentAccount(Boolean(user && res.user.id !== user.id));
      setDeptUserMode('existing');
      setExistingPassword('');
      setExistingPasscode('');
      pullContactFromAccount(res.user, false);
      const msg = `Authenticated ${res.user.name}. Officer profile details pulled for setup.`;
      setNotice(msg);
      toast.success(`Details pulled from ${res.user.name}`);
    } catch (err) {
      if (err instanceof FaceTwoFactorChallengeError) {
        setError(null);
        setNotice(err.message);
        launchDeptVerify2faCapture(err.challenge, ident);
        return;
      }
      if (err instanceof EmailTwoFactorChallengeError) {
        setError(null);
        setNotice(err.message);
        setDeptLinkEmail2faChallenge(err.challenge);
        setDeptLinkEmail2faCode('');
        setDeptLinkEmail2faRecoveryCode('');
        setDeptLinkEmail2faUseRecovery(false);
        setDeptLinkEmail2faResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
        return;
      }
      if (err instanceof EmailVerificationRequiredError) {
        setError(null);
        setNotice(err.message);
        setEmailVerificationChallenge({
          ...err.challenge,
          context: 'dept_link',
        });
        setEmailVerificationCode('');
        setEmailVerifyResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Account verification failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setVerifyingAccount(false);
    }
  };

  const handleSubmitDeptLinkEmail2fa = async () => {
    if (!deptLinkEmail2faChallenge) return;
    resetFeedback();
    setVerifyingDeptEmail2fa(true);
    try {
      const res = await api.verifyDepartmentAccountEmail2fa({
        challengeToken: deptLinkEmail2faChallenge.challengeToken,
        ...(deptLinkEmail2faUseRecovery
          ? {recoveryCode: deptLinkEmail2faRecoveryCode}
          : {code: deptLinkEmail2faCode}),
      });
      autoPulledUserIdRef.current = res.user.id;
      setVerifiedExistingAccount({user: res.user, linkToken: res.linkToken});
      setDeptLinkEmail2faChallenge(null);
      setDeptLinkEmail2faCode('');
      setDeptLinkEmail2faRecoveryCode('');
      setUseDifferentAccount(Boolean(user && res.user.id !== user.id));
      setDeptUserMode('existing');
      setExistingPassword('');
      setExistingPasscode('');
      pullContactFromAccount(res.user, false);
      const msg = `Two-factor email verification passed for ${res.user.name}. Officer profile details pulled for setup.`;
      setNotice(msg);
      toast.success(`Details pulled from ${res.user.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email OTP verification failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setVerifyingDeptEmail2fa(false);
    }
  };

  const handleResendDeptLinkEmail2fa = async () => {
    if (!deptLinkEmail2faChallenge || resendingDeptEmail2fa || deptLinkEmail2faResendCooldown > 0) {
      return;
    }
    resetFeedback();
    setResendingDeptEmail2fa(true);
    try {
      const res = await api.resendEmail2faLogin(deptLinkEmail2faChallenge.challengeToken);
      setDeptLinkEmail2faChallenge((prev) =>
        prev
          ? {
              ...prev,
              challengeToken: res.challengeToken,
              emailMasked: res.emailMasked,
              expiresAt: res.expiresAt,
              resendCooldownSeconds: res.resendCooldownSeconds,
            }
          : prev,
      );
      setDeptLinkEmail2faResendCooldown(res.resendCooldownSeconds ?? 45);
      setNotice(`A fresh 6-digit verification code was sent to ${res.emailMasked}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resend verification code';
      setError(msg);
      toast.error(msg);
    } finally {
      setResendingDeptEmail2fa(false);
    }
  };

  const handleVerifySignupEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailVerificationChallenge) return;
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.verifySignupEmail({
        verificationToken: emailVerificationChallenge.verificationToken,
        code: emailVerificationCode.trim(),
      });
      const currentContext = emailVerificationChallenge.context;
      const pendingDeptName = emailVerificationChallenge.departmentName;
      const pendingDeptSlug =
        emailVerificationChallenge.departmentSlug || res.department?.slug || 'general';
      const staySignedInTarget = emailVerificationChallenge.staySignedInReturnTo;

      setEmailVerificationChallenge(null);
      setEmailVerificationCode('');
      setSubmitting(false);

      if (currentContext === 'dept_link') {
        const msg = 'Email verified. Click "Verify & pull account details" to continue.';
        setNotice(msg);
        toast.success(msg);
        return;
      }

      fireCelebrationConfetti();

      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        const deptCodeLabel = res.department?.shortCode || 'DESK';
        setPendingRecoveryGate({
          token: res.token,
          pendingApproval: Boolean(res.pendingApproval),
          pendingDepartmentName: pendingDeptName || res.department?.name,
          staySignedInReturnTo: staySignedInTarget,
          openCitizenOnboarding: !res.pendingApproval && res.user.role === 'citizen' && liveDepts.length > 0,
          user: res.user,
          targetChannel: res.pendingApproval ? 'general' : pendingDeptSlug,
          codes: res.recoveryCodes,
          title:
            currentContext === 'department'
              ? `Save ${deptCodeLabel} officer recovery codes`
              : 'Save your citizen recovery codes',
        });
        return;
      }

      if (res.pendingApproval || !res.token) {
        if (staySignedInTarget) {
          toast.success(
            `${pendingDeptName || 'Department desk'} registration submitted for approval by the centre Administrator or Manager.`,
          );
          if (staySignedInTarget === '/admin') {
            void navigate({to: '/admin'});
          } else {
            void navigate({to: '/centre'});
          }
          return;
        }
        void navigate({
          to: '/login',
          search: {pendingDept: pendingDeptName || res.department?.name || 'Your department desk'},
        });
        return;
      }

      if (res.user.role === 'citizen' && liveDepts.length > 0) {
        const preselected = searchParams?.join
          ? liveDepts.filter((d) => d.slug === searchParams.join).map((d) => d.id)
          : [];
        setSelectedOnboardingDeptIds(preselected);
        setDeptPickerSearch('');
        setPendingCitizenOnboarding({token: res.token, user: res.user});
        return;
      }

      signInWithSession(res.token, res.user);
      if (res.user.role === 'department') {
        void navigate({to: '/department-settings'});
      } else if (pendingDeptSlug && pendingDeptSlug !== 'general') {
        void navigate({to: '/departments/$slug', params: {slug: pendingDeptSlug}});
      } else {
        void navigate({to: '/centre'});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email verification failed';
      setError(msg);
      toast.error(msg);
      setSubmitting(false);
    }
  };

  const handleResendSignupEmailVerification = async () => {
    if (!emailVerificationChallenge || resendingEmailVerify || emailVerifyResendCooldown > 0) {
      return;
    }
    resetFeedback();
    setResendingEmailVerify(true);
    try {
      const res = await api.resendSignupEmailVerification({
        verificationToken: emailVerificationChallenge.verificationToken,
      });
      setEmailVerificationChallenge((prev) =>
        prev
          ? {
              ...prev,
              verificationToken: res.verificationToken,
              emailMasked: res.emailMasked,
              expiresAt: res.expiresAt,
              resendCooldownSeconds: res.resendCooldownSeconds,
            }
          : prev,
      );
      setEmailVerifyResendCooldown(res.resendCooldownSeconds ?? 45);
      setNotice(`A fresh 6-digit verification code was sent to ${res.emailMasked}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resend verification code';
      setError(msg);
      toast.error(msg);
    } finally {
      setResendingEmailVerify(false);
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
      toast.error(msg);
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
      fail('Short code GEN is reserved for the Centre Directory.');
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
      fail(`Department phone: ${companyPhoneCheck.error}`, 'Invalid support phone number');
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
          'Authenticate your existing Huduma Guide account or enter your credentials to link it.',
          'Officer account required',
        );
        return;
      }
    } else {
      const officerPhoneCheck = validateKenyanPhone(phone);
      if (!officerPhoneCheck.valid) {
        fail(`Officer phone: ${officerPhoneCheck.error}`, 'Invalid Kenyan phone number');
        return;
      }
      normalizedOfficerPhone = officerPhoneCheck.normalized;
      if (enforceSignupIdVerification) {
        if (!idCardDataUrl) {
          fail(
            'Upload or capture the front of the officer’s Kenyan National ID or Maisha card so the system can capture the ID number.',
            'ID verification required',
          );
          return;
        }
        if (loadingIdImage || ocrStatus === 'reading') {
          setError('Please wait while the system captures the officer ID number from the card photo.');
          return;
        }
        if (ocrStatus !== 'extracted') {
          fail(
            'Could not capture a valid Kenyan National ID from the officer ID photo. Replace it with a clearer photo of the front side.',
            'ID verification required',
          );
          return;
        }
      }
      const officerIdCheck = validateKenyanNationalId(nationalId);
      if (!officerIdCheck.valid) {
        fail(
          officerIdCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
          'Invalid National ID',
        );
        return;
      }
      const strength = evaluatePasswordStrength(password);
      if (!strength.valid) {
        fail(strength.error || 'Please choose a strong password.', 'Weak password');
        return;
      }
      if (password !== confirmPassword) {
        fail('Passwords do not match. Re-enter the same password.', 'Password mismatch');
        return;
      }
      const cleanOfficerPasscode = officerPasscode.trim();
      if (cleanOfficerPasscode && (cleanOfficerPasscode.length < 4 || cleanOfficerPasscode.length > 12)) {
        fail('Quick-login passcode must be between 4 and 12 characters or digits.', 'Invalid passcode');
        return;
      }
    }
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to register.', 'Terms required');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('departmentName', deptName.trim());
      form.append('shortCode', deptCode.trim());
      form.append('description', deptDesc.trim());
      if (servicesOffered.trim()) {
        form.append('servicesOffered', servicesOffered.trim());
      }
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
        form.append('nationalId', normalizedId);
        form.append('password', password);
        if (officerPasscode.trim()) form.append('passcode', officerPasscode.trim());
        if (faceCaptureDataUrl) {
          form.append('faceCaptureDataUrl', faceCaptureDataUrl);
          if (faceExtraSamples.length > 0) {
            form.append('faceExtraSamples', JSON.stringify(faceExtraSamples));
          }
        }
        if (idCardDataUrl) form.append('idCardDataUrl', idCardDataUrl);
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

      if (res.requiresEmailVerification && res.verificationToken) {
        const linkedOwnSignedInAccount = Boolean(
          user && linkedOfficer && linkedOfficer.id === user.id,
        );
        const staySignedInTarget =
          user && !linkedOwnSignedInAccount
            ? user.role === 'admin' || user.role === 'manager'
              ? '/admin'
              : '/centre'
            : undefined;
        if (linkedOwnSignedInAccount) {
          logout();
        }
        clearSavedInputs();
        setSubmitting(false);
        setEmailVerificationChallenge({
          requiresEmailVerification: true,
          verificationToken: res.verificationToken,
          email: res.email || email,
          emailMasked: res.emailMasked,
          expiresAt: res.expiresAt,
          resendCooldownSeconds: res.resendCooldownSeconds,
          pendingApproval: Boolean(res.pendingApproval),
          user: linkedOfficer,
          department: createdDept,
          message: res.message,
          context: 'department',
          departmentName: createdDeptName,
          departmentSlug: createdDeptSlug || 'general',
          staySignedInReturnTo: staySignedInTarget,
        });
        setEmailVerificationCode('');
        setEmailVerifyResendCooldown(res.resendCooldownSeconds ?? 45);
        setNotice(
          res.message ||
            `We sent a 6-digit verification code to ${res.emailMasked || res.email || email}.`,
        );
        return;
      }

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
              : '/centre'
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
          toast.success(
            `${createdDeptName} registration submitted for approval by the centre Administrator or Manager.`,
          );
          if (staySignedInTarget === '/admin') {
            void navigate({to: '/admin'});
          } else {
            void navigate({to: '/centre'});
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
        if (linkedOfficer.role === 'department') {
          void navigate({to: '/department-settings'});
        } else if (createdDeptSlug && createdDeptSlug !== 'general') {
          void navigate({to: '/departments/$slug', params: {slug: createdDeptSlug}});
        } else {
          void navigate({to: '/centre'});
        }
      }
    } catch (err) {
      if (err instanceof FaceTwoFactorChallengeError) {
        setError(null);
        setNotice(err.message);
        setSubmitting(false);
        launchDeptVerify2faCapture(err.challenge, existingIdentifier.trim());
        return;
      }
      if (err instanceof EmailTwoFactorChallengeError) {
        setError(null);
        setNotice(err.message);
        setDeptLinkEmail2faChallenge(err.challenge);
        setDeptLinkEmail2faCode('');
        setDeptLinkEmail2faRecoveryCode('');
        setDeptLinkEmail2faUseRecovery(false);
        setDeptLinkEmail2faResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
        setSubmitting(false);
        return;
      }
      if (err instanceof EmailVerificationRequiredError) {
        setError(null);
        setNotice(err.message);
        setEmailVerificationChallenge({
          ...err.challenge,
          context: 'dept_link',
        });
        setEmailVerificationCode('');
        setEmailVerifyResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
        setSubmitting(false);
        return;
      }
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
      toast.error(msg);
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
      `${branding?.appName || 'Huduma Guide'} — Account Recovery Codes`,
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
        toast.success(
          `${pendingDepartmentName || 'Department desk'} registration submitted for approval.`,
        );
        if (staySignedInReturnTo === '/admin') {
          void navigate({to: '/admin'});
        } else {
          void navigate({to: '/centre'});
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
    if (createdUser.role === 'admin' || createdUser.role === 'manager') {
      void navigate({to: '/admin'});
    } else if (createdUser.role === 'department') {
      void navigate({to: '/department-settings'});
    } else if (targetChannel && targetChannel !== 'general') {
      void navigate({to: '/departments/$slug', params: {slug: targetChannel}});
    } else {
      void navigate({to: '/centre'});
    }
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
          {emailVerificationChallenge ? (
            <motion.form
              key="email-verification-gate"
              {...pageAnim}
              onSubmit={(e) => void handleVerifySignupEmail(e)}
              className="space-y-6"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold text-neutral-900 dark:text-white">
                    Verify your email address
                  </h1>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Enter the 6-digit verification code sent to{' '}
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {emailVerificationChallenge.emailMasked ||
                        emailVerificationChallenge.email ||
                        'your email'}
                    </span>
                    .
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                <Field
                  label="6-digit verification code"
                  labelAside={
                    <button
                      type="button"
                      disabled={resendingEmailVerify || emailVerifyResendCooldown > 0 || !isOnline}
                      onClick={() => void handleResendSignupEmailVerification()}
                      className="text-xs font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                    >
                      {resendingEmailVerify
                        ? 'Sending…'
                        : emailVerifyResendCooldown > 0
                          ? `Resend in ${emailVerifyResendCooldown}s`
                          : 'Resend code'}
                    </button>
                  }
                >
                  {(id) => (
                    <input
                      id={id}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      value={emailVerificationCode}
                      onChange={(e) => setEmailVerificationCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="e.g. 482910"
                      className={`${inputCls} font-mono tracking-widest`}
                    />
                  )}
                </Field>
                <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Codes expire after 10 minutes. Check your spam or promotions folder if it does not arrive right away.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {emailVerificationChallenge.context === 'dept_link' ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setEmailVerificationChallenge(null);
                      setEmailVerificationCode('');
                      resetFeedback();
                    }}
                    className={outlineBtn}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back to officer link</span>
                  </button>
                ) : (
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    Verified accounts receive recovery codes next.
                  </span>
                )}
                <button
                  type="submit"
                  disabled={submitting || emailVerificationCode.trim().length !== 6 || !isOnline}
                  className={`${primaryBtn} ml-auto`}
                >
                  <span>{submitting ? 'Verifying…' : 'Verify email & continue'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.form>
          ) : pendingCitizenOnboarding ? (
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
                      ? 'Opening directory…'
                      : selectedOnboardingDeptIds.length > 0
                        ? `Continue to directory (${selectedOnboardingDeptIds.length})`
                        : 'Continue to Service Directory'}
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
                        label="County / residence"
                        className="sm:col-span-2"
                        labelAside={
                          residencyManuallyEdited ? (
                            <button
                              type="button"
                              disabled={gpsLoading || !isOnline}
                              onClick={() => void detectResidencyFromGps({silent: false})}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 transition hover:underline disabled:opacity-50 dark:text-red-400"
                            >
                              {gpsLoading ? (
                                <RefreshCw className="h-3 w-3 animate-spin" />
                              ) : (
                                <LocateFixed className="h-3 w-3" />
                              )}
                              <span>{gpsLoading ? 'Detecting GPS…' : 'Use current GPS'}</span>
                            </button>
                          ) : undefined
                        }
                      >
                        {(id) => (
                          <div>
                            <input
                              id={id}
                              type="text"
                              required
                              value={location}
                              onChange={(e) => {
                                setLocation(e.target.value);
                                setResidencySource('self_declared');
                                setResidencyManuallyEdited(true);
                                setGpsError(null);
                              }}
                              placeholder={gpsLoading ? 'Detecting your location…' : 'e.g. Westlands, Nairobi'}
                              className={inputCls}
                            />
                            {gpsError && (
                              <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{gpsError}</p>
                            )}
                          </div>
                        )}
                      </Field>
                    </div>

                    {/* National ID photo verification + National ID field */}
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                            <CreditCard className="h-4 w-4 text-red-600" />
                            <span>
                              {enforceSignupIdVerification
                                ? 'National ID verification (required)'
                                : 'National ID photo verification (optional)'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                            {enforceSignupIdVerification
                              ? 'Verify the front of your Kenyan National ID or Maisha card. The system will automatically capture your ID number below.'
                              : 'Upload or capture the front of your Kenyan National ID or Maisha card to fill your ID number and verify your National ID once registration is complete.'}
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
                          void handleIdCardFileSelected(e.dataTransfer.files?.[0]);
                        }}
                        className={`mt-3 overflow-hidden rounded-lg border border-dashed transition ${
                          idDragging
                            ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20'
                            : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'
                        }`}
                      >
                        {idCardDataUrl ? (
                          <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-3">
                              <img
                                src={idCardDataUrl}
                                alt="Front of National ID card preview"
                                className="h-16 w-24 shrink-0 rounded-md border border-neutral-200 bg-neutral-950 object-contain dark:border-neutral-700"
                              />
                              <div className="min-w-0 text-xs">
                                {ocrStatus === 'reading' ? (
                                  <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                                    <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                                    <span>Reading ID number from front card…</span>
                                  </span>
                                ) : ocrHint ? (
                                  <span
                                    className={
                                      ocrStatus === 'extracted'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }
                                  >
                                    {ocrHint}
                                  </span>
                                ) : (
                                  <span className="text-neutral-600 dark:text-neutral-400">
                                    Front ID photo ready
                                  </span>
                                )}
                                {idPortraitStatus === 'missing' && (
                                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                                    No portrait detected yet — make sure the front side is well-lit and glare-free.
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={loadingIdImage || submitting}
                                onClick={() => setIdCameraModalOpen(true)}
                                className={outlineBtn}
                              >
                                <Camera className="h-3.5 w-3.5" />
                                <span>Camera</span>
                              </button>
                              <button
                                type="button"
                                disabled={loadingIdImage || submitting}
                                onClick={() => idFileInputRef.current?.click()}
                                className={outlineBtn}
                              >
                                <Upload className="h-3.5 w-3.5" />
                                <span>Replace</span>
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setIdCardDataUrl(null);
                                  setIdPortraitStatus('idle');
                                  setOcrStatus('idle');
                                  setOcrHint(null);
                                  if (enforceSignupIdVerification) {
                                    setNationalId('');
                                  }
                                }}
                                aria-label="Remove National ID card photo"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <button
                              type="button"
                              disabled={loadingIdImage || submitting}
                              onClick={() => idFileInputRef.current?.click()}
                              className="flex flex-1 items-center gap-3 text-left text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                            >
                              {loadingIdImage ? (
                                <RefreshCw className="h-5 w-5 animate-spin shrink-0" />
                              ) : (
                                <Upload className="h-5 w-5 shrink-0 text-neutral-400" />
                              )}
                              <div>
                                <div className="font-semibold text-neutral-900 dark:text-white">
                                  {loadingIdImage
                                    ? 'Preparing ID image…'
                                    : 'Upload front of ID card'}
                                </div>
                                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                  Drag &amp; drop or choose a clear photo (JPEG, PNG, WEBP)
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              disabled={loadingIdImage || submitting}
                              onClick={() => setIdCameraModalOpen(true)}
                              className={outlineBtn}
                            >
                              <Camera className="h-3.5 w-3.5" />
                              <span>Use camera</span>
                            </button>
                          </div>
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
                          void handleIdCardFileSelected(file);
                        }}
                      />
                    </div>

                    {/* National ID number field moved below National ID photo verification */}
                    <Field
                      label="National ID"
                      hint={
                        enforceSignupIdVerification
                          ? 'Captured automatically from your verified ID card above (manual typing disabled).'
                          : '7–8 digit ID or 9-digit Maisha Namba'
                      }
                      labelAside={
                        nationalId.trim() ? (() => {
                          const check = validateKenyanNationalId(nationalId);
                          return (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                check.valid
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {enforceSignupIdVerification && <Lock className="h-3 w-3" aria-hidden />}
                              <span>
                                {check.valid
                                  ? `${enforceSignupIdVerification ? 'Captured · ' : ''}${check.label} (${check.normalized.length} digits)`
                                  : 'Invalid format'}
                              </span>
                            </span>
                          );
                        })() : enforceSignupIdVerification ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3" aria-hidden />
                            <span>Auto-captured</span>
                          </span>
                        ) : undefined
                      }
                    >
                      {(id) => (
                        <input
                          id={id}
                          type="text"
                          inputMode="numeric"
                          required={!enforceSignupIdVerification}
                          disabled={enforceSignupIdVerification}
                          readOnly={enforceSignupIdVerification}
                          value={nationalId}
                          onChange={(e) => {
                            if (!enforceSignupIdVerification) {
                              setNationalId(e.target.value);
                            }
                          }}
                          placeholder={
                            enforceSignupIdVerification
                              ? 'Captured automatically from ID photo'
                              : 'e.g. 34567890'
                          }
                          className={`${inputCls} font-mono ${
                            enforceSignupIdVerification
                              ? 'cursor-not-allowed bg-neutral-100 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300'
                              : ''
                          }`}
                        />
                      )}
                    </Field>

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

                    {signupEmailVerificationEnabled && (
                      <div className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300">
                        <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                        <span>
                          Email verification is enabled — we’ll send a 6-digit confirmation code to your email address right after you submit.
                        </span>
                      </div>
                    )}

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
                                  ? `${1 + faceExtraSamples.length} ${faceExtraSamples.length > 0 ? 'angles' : 'angle'} captured${
                                      idCardDataUrl
                                        ? ' · Matches your live selfie against your ID photo and supports varied angles & lighting.'
                                        : ' · Used to verify your identity across angles and lighting during desk inquiries and account checks.'
                                    }`
                                  : idCardDataUrl
                                    ? 'Optional: capture your front and side angles now to also match your live selfie with your uploaded ID photo.'
                                    : 'Capture your front face and gentle side angles so officers and account checks can confirm your identity across lighting and angles.'}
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
                                onClick={() => {
                                  setFaceCaptureDataUrl(null);
                                  setFaceExtraSamples([]);
                                }}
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
                        className={`${primaryBtn}`}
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
                                  'Authenticate your Huduma Guide account to auto-fill contact and officer details for this desk.'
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
                            if you already have a Huduma Guide account.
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
                              if (nextName.trim().toLowerCase() !== deptName.trim().toLowerCase()) {
                                clearAutoFilledDeptFields();
                              }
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
                          {(id) => (
                            <input
                              id={id}
                              type="color"
                              value={accentColor}
                              onChange={(e) => {
                                accentColorTouchedRef.current = true;
                                delete autoFilledDeptRef.current.accentColor;
                                setAccentColor(e.target.value);
                              }}
                              className="h-[42px] w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                            />
                          )}
                        </Field>
                      </div>

                      <Field label="Services description" className="sm:col-span-2">
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            value={deptDesc}
                            onChange={(e) => {
                              deptDescTouchedRef.current = true;
                              delete autoFilledDeptRef.current.description;
                              setDeptDesc(e.target.value);
                            }}
                            placeholder="Describe the citizen services handled in this room"
                            className={inputCls}
                          />
                        )}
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
                          deptLogoTouchedRef.current = true;
                          deptLogoAutoFilledRef.current = false;
                          if (deptLogoPreviewUrlRef.current) {
                            URL.revokeObjectURL(deptLogoPreviewUrlRef.current);
                            deptLogoPreviewUrlRef.current = null;
                          }
                          setDeptLogoFile(null);
                          setDeptLogoPreview(null);
                        }}
                        onError={(msg) => fail(msg, 'Invalid department logo')}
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
                      title={<NumberedTitle n="02">Contact, counter &amp; services</NumberedTitle>}
                      description={`How citizens and the centre reach ${deptName || 'your desk'}, where to find it, and the services you will offer here.`}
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
                        {(id) => (
                          <input
                            id={id}
                            type="email"
                            required
                            value={companyEmail}
                            onChange={(e) => {
                              companyEmailTouchedRef.current = true;
                              delete autoFilledDeptRef.current.email;
                              setCompanyEmail(e.target.value);
                            }}
                            placeholder="desk@agency.go.ke"
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <Field label="Department phone line (Kenyan or 4-digit)">
                        {(id) => (
                          <input
                            id={id}
                            type="tel"
                            required
                            value={companyPhone}
                            onChange={(e) => {
                              companyPhoneTouchedRef.current = true;
                              delete autoFilledDeptRef.current.phone;
                              setCompanyPhone(e.target.value);
                            }}
                            placeholder="+254 712 345 678 or 1919"
                            className={inputCls}
                          />
                        )}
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

                      <div className="border-t border-neutral-200 pt-4 dark:border-neutral-800 sm:col-span-2">
                        <DepartmentServicesEditor
                          value={servicesOffered}
                          onChange={(next) => {
                            setServicesOffered(next);
                          }}
                          onUserInteract={() => {
                            servicesOfferedTouchedRef.current = true;
                            delete autoFilledDeptRef.current.servicesOffered;
                          }}
                          accentColor={accentColor}
                          autoFilled={Boolean(
                            autoFilledDeptRef.current.servicesOffered &&
                              servicesOffered === autoFilledDeptRef.current.servicesOffered,
                          )}
                          label="Services offered at this Huduma Centre"
                          description="Add each service your office will avail to citizens at this desk. Press Enter after each item, or paste a list."
                          placeholder="e.g. PIN registration, Tax compliance, ID renewal"
                        />
                      </div>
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
                                      }${activeDeptAccount.face2faEnabled ? ' · 2FA protection active' : ''}`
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
                              Authenticate an existing Huduma Guide account to pull its officer details and assign it to {deptName || 'this desk'}.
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

                          {deptLinkEmail2faChallenge && (
                            <div className="space-y-3 rounded-lg border border-red-200 bg-white p-3.5 dark:border-red-900/60 dark:bg-neutral-950">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                                    <Mail className="h-3.5 w-3.5 text-red-600" />
                                    <span>Two-factor email verification required</span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                                    Enter the 6-digit code sent to{' '}
                                    <span className="font-semibold text-neutral-900 dark:text-white">
                                      {deptLinkEmail2faChallenge.emailMasked || 'your account email'}
                                    </span>
                                    .
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeptLinkEmail2faChallenge(null);
                                    setDeptLinkEmail2faCode('');
                                    setDeptLinkEmail2faRecoveryCode('');
                                  }}
                                  className="text-[11px] font-semibold text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                >
                                  Cancel
                                </button>
                              </div>

                              {deptLinkEmail2faUseRecovery ? (
                                <Field label="Single-use backup recovery code">
                                  {(id) => (
                                    <input
                                      id={id}
                                      type="text"
                                      autoComplete="off"
                                      value={deptLinkEmail2faRecoveryCode}
                                      onChange={(e) =>
                                        setDeptLinkEmail2faRecoveryCode(e.target.value.toUpperCase())
                                      }
                                      placeholder="HC-XXXX-XXXX"
                                      className={`${inputCls} font-mono tracking-wider`}
                                    />
                                  )}
                                </Field>
                              ) : (
                                <Field
                                  label="6-digit email OTP code"
                                  labelAside={
                                    <button
                                      type="button"
                                      disabled={
                                        resendingDeptEmail2fa ||
                                        deptLinkEmail2faResendCooldown > 0 ||
                                        !isOnline
                                      }
                                      onClick={() => void handleResendDeptLinkEmail2fa()}
                                      className="text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                                    >
                                      {resendingDeptEmail2fa
                                        ? 'Sending…'
                                        : deptLinkEmail2faResendCooldown > 0
                                          ? `Resend in ${deptLinkEmail2faResendCooldown}s`
                                          : 'Resend code'}
                                    </button>
                                  }
                                >
                                  {(id) => (
                                    <input
                                      id={id}
                                      type="text"
                                      inputMode="numeric"
                                      autoComplete="one-time-code"
                                      maxLength={6}
                                      value={deptLinkEmail2faCode}
                                      onChange={(e) =>
                                        setDeptLinkEmail2faCode(e.target.value.replace(/\D/g, ''))
                                      }
                                      placeholder="e.g. 482910"
                                      className={`${inputCls} font-mono tracking-widest`}
                                    />
                                  )}
                                </Field>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeptLinkEmail2faUseRecovery((prev) => !prev)
                                  }
                                  className="text-[11px] font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                                >
                                  {deptLinkEmail2faUseRecovery
                                    ? 'Use 6-digit email code instead'
                                    : 'Use backup recovery code'}
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    verifyingDeptEmail2fa ||
                                    !isOnline ||
                                    (deptLinkEmail2faUseRecovery
                                      ? !deptLinkEmail2faRecoveryCode.trim()
                                      : deptLinkEmail2faCode.trim().length !== 6)
                                  }
                                  onClick={() => void handleSubmitDeptLinkEmail2fa()}
                                  className={primaryBtn}
                                >
                                  <span>
                                    {verifyingDeptEmail2fa
                                      ? 'Verifying…'
                                      : 'Verify code & pull details'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {signupEmailVerificationEnabled && (
                          <div className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300">
                            <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                            <span>
                              Email verification is enabled — we’ll send a 6-digit confirmation code to the officer email after you submit.
                            </span>
                          </div>
                        )}
                        <Field label="Officer full name">
                          {(id) => <input id={id} type="text" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Officer full name" className={inputCls} />}
                        </Field>
                        <Field label="Officer login email">
                          {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="officer@agency.go.ke" className={inputCls} />}
                        </Field>
                        <Field label="Officer phone number" className="sm:col-span-2">
                          {(id) => <input id={id} type="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254 7XX XXX XXX" className={inputCls} />}
                        </Field>

                        <div className="sm:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                                <CreditCard className="h-4 w-4 text-red-600" />
                                <span>
                                  {enforceSignupIdVerification
                                    ? 'Officer National ID verification (required)'
                                    : 'Officer National ID photo verification (optional)'}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                                {enforceSignupIdVerification
                                  ? 'Verify the front of the officer’s Kenyan National ID or Maisha card so the system captures the ID number automatically.'
                                  : 'Upload or capture the front of the officer’s National ID card to fill and verify the ID number.'}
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
                              void handleIdCardFileSelected(e.dataTransfer.files?.[0]);
                            }}
                            className={`mt-3 overflow-hidden rounded-lg border border-dashed transition ${
                              idDragging
                                ? 'border-red-500 bg-red-50/40 dark:bg-red-950/20'
                                : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'
                            }`}
                          >
                            {idCardDataUrl ? (
                              <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={idCardDataUrl}
                                    alt="Front of officer National ID card preview"
                                    className="h-16 w-24 shrink-0 rounded-md border border-neutral-200 bg-neutral-950 object-contain dark:border-neutral-700"
                                  />
                                  <div className="min-w-0 text-xs">
                                    {ocrStatus === 'reading' ? (
                                      <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                                        <span>Reading ID number from front card…</span>
                                      </span>
                                    ) : ocrHint ? (
                                      <span
                                        className={
                                          ocrStatus === 'extracted'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-amber-700 dark:text-amber-400'
                                        }
                                      >
                                        {ocrHint}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-600 dark:text-neutral-400">
                                        Front ID photo ready
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={loadingIdImage || submitting}
                                    onClick={() => setIdCameraModalOpen(true)}
                                    className={outlineBtn}
                                  >
                                    <Camera className="h-3.5 w-3.5" />
                                    <span>Camera</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={loadingIdImage || submitting}
                                    onClick={() => idFileInputRef.current?.click()}
                                    className={outlineBtn}
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    <span>Replace</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => {
                                      setIdCardDataUrl(null);
                                      setIdPortraitStatus('idle');
                                      setOcrStatus('idle');
                                      setOcrHint(null);
                                      if (enforceSignupIdVerification) {
                                        setNationalId('');
                                      }
                                    }}
                                    aria-label="Remove officer National ID card photo"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-100 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <button
                                  type="button"
                                  disabled={loadingIdImage || submitting}
                                  onClick={() => idFileInputRef.current?.click()}
                                  className="flex flex-1 items-center gap-3 text-left text-xs text-neutral-600 transition hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
                                >
                                  {loadingIdImage ? (
                                    <RefreshCw className="h-5 w-5 animate-spin shrink-0" />
                                  ) : (
                                    <Upload className="h-5 w-5 shrink-0 text-neutral-400" />
                                  )}
                                  <div>
                                    <div className="font-semibold text-neutral-900 dark:text-white">
                                      {loadingIdImage ? 'Preparing ID image…' : 'Upload front of ID card'}
                                    </div>
                                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                      Drag &amp; drop or choose a clear photo (JPEG, PNG, WEBP)
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  disabled={loadingIdImage || submitting}
                                  onClick={() => setIdCameraModalOpen(true)}
                                  className={outlineBtn}
                                >
                                  <Camera className="h-3.5 w-3.5" />
                                  <span>Use camera</span>
                                </button>
                              </div>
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
                              void handleIdCardFileSelected(file);
                            }}
                          />
                        </div>

                        <Field
                          label="Officer National ID"
                          className="sm:col-span-2"
                          hint={
                            enforceSignupIdVerification
                              ? 'Captured automatically from the officer’s verified ID card above (manual typing disabled).'
                              : '7–8 digit ID or 9-digit Maisha Namba'
                          }
                          labelAside={
                            nationalId.trim() ? (() => {
                              const check = validateKenyanNationalId(nationalId);
                              return (
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                    check.valid
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {enforceSignupIdVerification && <Lock className="h-3 w-3" aria-hidden />}
                                  <span>
                                    {check.valid
                                      ? `${enforceSignupIdVerification ? 'Captured · ' : ''}${check.label} (${check.normalized.length} digits)`
                                      : 'Invalid format'}
                                  </span>
                                </span>
                              );
                            })() : enforceSignupIdVerification ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                <Lock className="h-3 w-3" aria-hidden />
                                <span>Auto-captured</span>
                              </span>
                            ) : undefined
                          }
                        >
                          {(id) => (
                            <input
                              id={id}
                              type="text"
                              inputMode="numeric"
                              required={!enforceSignupIdVerification}
                              disabled={enforceSignupIdVerification}
                              readOnly={enforceSignupIdVerification}
                              value={nationalId}
                              onChange={(e) => {
                                if (!enforceSignupIdVerification) {
                                  setNationalId(e.target.value);
                                }
                              }}
                              placeholder={
                                enforceSignupIdVerification
                                  ? 'Captured automatically from ID photo'
                                  : 'e.g. 34567890'
                              }
                              className={`${inputCls} font-mono ${
                                enforceSignupIdVerification
                                  ? 'cursor-not-allowed bg-neutral-100 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300'
                                  : ''
                              }`}
                            />
                          )}
                        </Field>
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
                                    ? `Officer face captured (${1 + faceExtraSamples.length} ${faceExtraSamples.length > 0 ? 'angles' : 'angle'}) · Stored privately on this account.`
                                    : 'Optional multi-angle camera capture for staff identity checks and recovery.'}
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
                                  onClick={() => {
                                    setFaceCaptureDataUrl(null);
                                    setFaceExtraSamples([]);
                                  }}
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
                      <button type="submit" disabled={submitting || !isOnline} className={`${primaryBtn}`}>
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
        open={idCameraModalOpen}
        onClose={() => setIdCameraModalOpen(false)}
        onCapture={(dataUrl) => void handleIdCardDataUrlSelected(dataUrl)}
      />
    </div>
  );
};