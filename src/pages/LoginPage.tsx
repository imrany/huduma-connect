import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, Navigate, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Database,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';
import {EnvironmentConfigImporter, type EnvironmentConfigImportPayload} from '../components/EnvironmentConfigImporter.tsx';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {TermsCheckbox} from '../components/TermsConsentCheckbox.tsx';
import {AuthField as Field} from '../components/ui/form-field.tsx';
import {AuthPasswordInput as PasswordInput} from '../components/ui/password-input.tsx';
import {SegmentedTabs} from '../components/ui/segmented-tabs.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {KENYA_HUDUMA_CENTRES} from '../data/hudumaCentres.ts';
import {
  AccountLockedError,
  api,
  DeviceVerificationChallengeError,
  EmailTwoFactorChallengeError,
  EmailVerificationRequiredError,
  FaceTwoFactorChallengeError,
  setAuthToken,
  type BootstrapStatus,
  type DbDriverType,
  type DeviceChallengeMethod,
  type DeviceChallengePayload,
  type EmailTwoFactorChallengePayload,
  type EmailVerificationChallengePayload,
  type FaceTwoFactorChallengePayload,
  type PgSslMode,
  type PostgresProbeResult,
  type UserProfile,
} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {
  clearRouteDraft,
  peekRouteDraft,
  saveRouteDraft,
  setPendingFaceCaptureRequest,
  useConsumeFaceCaptureResults,
  type FaceCapturePurposeKey,
} from '../lib/faceCaptureBridge.ts';
import {bannerReveal, FAST_TRANSITION} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {validateKenyanNationalId} from '../lib/nationalId.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {usePersistedInput, usePasswordVisibility} from '../lib/usePersistedInput.ts';

type LoginMethod = 'password' | 'passcode' | 'face' | 'forgot' | 'unlock';
type RecoveryMethod = 'email' | 'code' | 'face';
type SetupStep = 1 | 2 | 3 | 4;
type RecoveryStep = 1 | 2 | 3;

const RECOVERY_STEPS = [
  {step: 1, label: 'Account'},
  {step: 2, label: 'Verify'},
  {step: 3, label: 'New password'},
] as const;

const inputCls =
  'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:border-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500';
const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50';
const outlineBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {
    mode?: string;
    join?: string;
    pendingDept?: string;
    returnTo?: 'register-department' | 'share-target';
  };
  const {user, isOnline, emailSupported, faceAuthEnabled, signInWithSession} = useHuduma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const isFirstRunSetupEarly = Boolean(bootstrap && !bootstrap.hasAdmin);
  const backNav = useGoBack(
    '/centre',
    bootstrap?.branding?.centerName || 'home',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
    },
  );

  const loginCentreName = bootstrap?.branding?.centerName || 'Huduma Centre';
  useDocumentSeo(
    {
      title: isFirstRunSetupEarly
        ? 'Initial Centre Setup — Huduma Hub'
        : `Sign In — ${loginCentreName} | Huduma Hub`,
      description: isFirstRunSetupEarly
        ? 'Create the first administrator account and configure your Huduma Centre workspace on Huduma Hub.'
        : `Sign in to your citizen or department officer account at ${loginCentreName} on Huduma Hub.`,
      path: '/login',
      image: bootstrap?.branding?.heroImageUrl || '/og-image.png',
      imageAlt: `Sign In — ${loginCentreName} | Huduma Hub`,
      siteName: 'Huduma Hub',
    },
    '/login',
  );

  // UI position is persisted too, so a reload puts people back where they were.
  const [loginMethodRaw, setLoginMethodRaw] = usePersistedInput('password', {
    storageKey: 'login-method',
  });
  const [recoveryMethodRaw, setRecoveryMethodRaw] = usePersistedInput('code', {
    storageKey: 'login-recoveryMethod',
  });
  const [setupStepRaw, setSetupStepRaw] = usePersistedInput('1', {storageKey: 'login-setupStep'});
  const [emailStepRaw, setEmailStepRaw] = usePersistedInput('1', {
    storageKey: 'login-recoveryStep-email',
  });
  const [codeStepRaw, setCodeStepRaw] = usePersistedInput('1', {
    storageKey: 'login-recoveryStep-code',
  });
  const [faceStepRaw, setFaceStepRaw] = usePersistedInput('1', {
    storageKey: 'login-recoveryStep-face',
  });
  const [recoveryEmailSentRaw, setRecoveryEmailSentRaw] = usePersistedInput('', {
    storageKey: 'login-recoveryEmailSent',
  });
  const [acceptedTermsRaw, setAcceptedTermsRaw] = usePersistedInput('', {
    storageKey: 'login-acceptedTerms',
  });

  const normalizedLoginMethod: LoginMethod = (
    ['password', 'passcode', 'face', 'forgot', 'unlock'] as const
  ).includes(loginMethodRaw as LoginMethod)
    ? (loginMethodRaw as LoginMethod)
    : 'password';
  const loginMethod: LoginMethod =
    !faceAuthEnabled && normalizedLoginMethod === 'face' ? 'password' : normalizedLoginMethod;
  const recoveryMethod: RecoveryMethod =
    faceAuthEnabled && recoveryMethodRaw === 'face'
      ? 'face'
      : emailSupported && recoveryMethodRaw === 'email'
        ? 'email'
        : 'code';
  const setupStep: SetupStep =
    setupStepRaw === '2'
      ? 2
      : setupStepRaw === '3'
        ? 3
        : setupStepRaw === '4'
          ? 4
          : 1;
  const recoveryEmailSent = recoveryEmailSentRaw === '1';
  const acceptedTerms = acceptedTermsRaw === '1';

  const setLoginMethod = (m: LoginMethod) =>
    setLoginMethodRaw(!faceAuthEnabled && m === 'face' ? 'password' : m);
  const setRecoveryMethod = (m: RecoveryMethod) => {
    if (m === 'email' && !emailSupported) {
      setRecoveryMethodRaw('code');
      return;
    }
    if (m === 'face' && !faceAuthEnabled) {
      setRecoveryMethodRaw('code');
      return;
    }
    setRecoveryMethodRaw(m);
  };
  const setSetupStep = (s: SetupStep) => setSetupStepRaw(String(s));
  const setRecoveryStep = (s: RecoveryStep) =>
    (recoveryMethod === 'email'
      ? setEmailStepRaw
      : recoveryMethod === 'face'
        ? setFaceStepRaw
        : setCodeStepRaw)(String(s));
  const resetRecoverySteps = () => {
    setEmailStepRaw('1');
    setCodeStepRaw('1');
    setFaceStepRaw('1');
  };
  const setRecoveryEmailSent = (v: boolean) => setRecoveryEmailSentRaw(v ? '1' : '');
  const setAcceptedTerms = (v: boolean) => setAcceptedTermsRaw(v ? '1' : '');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Centre setup fields
  const [appName, setAppName] = usePersistedInput('', {storageKey: 'login-appName'});
  const [centerLocation, setCenterLocation] = usePersistedInput('', {
    storageKey: 'login-centerLocation',
  });
  const appNameEditedRef = useRef(false);
  const [supportEmail, setSupportEmail] = usePersistedInput('', {storageKey: 'login-supportEmail'});
  const [supportPhone, setSupportPhone] = usePersistedInput('', {storageKey: 'login-supportPhone'});
  const [appLogoFile, setAppLogoFile] = useState<File | null>(null);
  const [appLogoPreview, setAppLogoPreview] = useState<string | null>(null);
  const appLogoFileRef = useRef<File | null>(null);
  const appLogoPreviewUrlRef = useRef<string | null>(null);
  const supportEmailRef = useRef(supportEmail);
  const supportPhoneRef = useRef(supportPhone);
  const supportEmailTouchedRef = useRef(false);
  const supportPhoneTouchedRef = useRef(false);
  const logoTouchedRef = useRef(false);
  const logoAutoFilledRef = useRef(false);
  const autoFilledSetupRef = useRef<{email?: string; phone?: string}>({});
  const lastSetupLookupRef = useRef('');
  const setupLookupSeqRef = useRef(0);
  const setupLookupAbortRef = useRef<AbortController | null>(null);
  appLogoFileRef.current = appLogoFile;
  supportEmailRef.current = supportEmail;
  supportPhoneRef.current = supportPhone;
  const skipAutoRedirectRef = useRef(false);
  const [highestSetupStep, setHighestSetupStep] = useState<SetupStep>(setupStep);
  const [adminPasscode, setAdminPasscode] = useState('');
  const adminPasscodeVis = usePasswordVisibility();

  // Setup-time database engine state (never persisted in localStorage)
  const [setupDbChoice, setSetupDbChoice] = useState<DbDriverType>('sqlite');
  const [setupDbUrl, setSetupDbUrl] = useState('');
  const setupDbUrlVis = usePasswordVisibility();
  const [setupDbSslMode, setSetupDbSslMode] = useState<PgSslMode>('auto');
  const [setupDbAutoCreate, setSetupDbAutoCreate] = useState(true);
  const [setupDbBusy, setSetupDbBusy] = useState<'test' | 'connect' | 'sqlite' | null>(null);
  const [setupDbProbe, setSetupDbProbe] = useState<PostgresProbeResult | null>(null);
  const [setupDbSyncedFromBootstrap, setSetupDbSyncedFromBootstrap] = useState(false);
  const [showEnvironmentImporter, setShowEnvironmentImporter] = useState(false);
  const [isApplyingEnvironment, setIsApplyingEnvironment] = useState(false);
  const [lastAppliedEnvSummary, setLastAppliedEnvSummary] = useState<{
    appliedCount: number;
    syncedCount: number;
    storageDriver: 'local' | 's3';
    storageBucket: string | null;
    warnings: string[];
  } | null>(null);

  const handleApplySetupEnvironment = async ({
    environmentText,
    parsed,
    connectDatabase,
  }: EnvironmentConfigImportPayload): Promise<boolean> => {
    resetFeedback();
    if (bootstrap?.adminPasscodeRequired && !adminPasscode.trim()) {
      fail('Enter the server setup passcode (ADMIN_PASSCODE) to apply environment variables.');
      return false;
    }

    setIsApplyingEnvironment(true);
    try {
      const result = await api.applySetupEnvironment({
        environmentText,
        connectDatabase,
        sslMode: parsed.detectedSslMode,
        autoCreateDatabase: setupDbAutoCreate,
        ...(adminPasscode ? {passcode: adminPasscode} : {}),
      });

      setLastAppliedEnvSummary({
        appliedCount: result.appliedKeys.length,
        syncedCount: result.syncedDatabaseKeys.length,
        storageDriver: result.storage.driver,
        storageBucket: result.storage.bucket,
        warnings: result.warnings,
      });

      if (parsed.values.ADMIN_PASSCODE) {
        setAdminPasscode(parsed.values.ADMIN_PASSCODE);
      }

      if (result.detectedDatabaseUrl && !result.databaseConnected) {
        setSetupDbChoice('postgres');
        setSetupDbUrl(result.detectedDatabaseUrl);
        setSetupDbSslMode(result.detectedSslMode);
        setSetupDbProbe(null);
      }

      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      setShowEnvironmentImporter(false);

      if (result.databaseConnected) {
        setSetupDbChoice('postgres');
        setSetupDbUrl('');
        setSetupDbProbe(null);
        fireCelebrationConfetti();
        if (result.hasExistingAdmin) {
          clearSavedInputs();
          const msg = `Applied ${result.appliedKeys.length} environment variable(s) and connected to existing PostgreSQL database "${result.databaseTarget?.database || ''}". Sign in with your existing account.`;
          setNotice(msg);
          toast.success(msg);
          return true;
        }
        const msg = `Applied ${result.appliedKeys.length} environment variable(s), synced ${result.syncedDatabaseKeys.length} portable setting(s), and connected PostgreSQL "${result.databaseTarget?.database || ''}".`;
        setNotice(msg);
        toast.success(msg);
        goToStep(2);
        return true;
      }

      const summary = `Applied and saved ${result.appliedKeys.length} environment variable${result.appliedKeys.length === 1 ? '' : 's'} (${result.syncedDatabaseKeys.length} synced to database).`;
      setNotice(summary);
      toast.success(summary);
      if (result.warnings.length > 0) {
        toast.warning(result.warnings[0]);
      }
      return true;
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Failed to apply environment configuration.');
      return false;
    } finally {
      setIsApplyingEnvironment(false);
    }
  };

  // Account fields
  const [fullName, setFullName] = usePersistedInput('', {storageKey: 'login-fullName'});
  const [email, setEmail] = usePersistedInput('', {storageKey: 'login-email'});
  const [recoveryEmail, setRecoveryEmail] = usePersistedInput('', {storageKey: 'login-recoveryEmail'});
  const [phone, setPhone] = usePersistedInput('', {storageKey: 'login-phone'});
  const [nationalId, setNationalId] = usePersistedInput('', {storageKey: 'login-nationalId'});
  const [password, setPassword] = useState('');
  const passwordVis = usePasswordVisibility();
  const [confirmPassword, setConfirmPassword] = useState('');
  const confirmPasswordVis = usePasswordVisibility();
  const [quickPasscode, setQuickPasscode] = useState('');
  const quickPasscodeVis = usePasswordVisibility();

  // Passcode / password / face login + password reset fields
  const [passwordIdentifier, setPasswordIdentifier] = usePersistedInput('', {
    storageKey: 'login-passwordIdentifier',
  });
  const [clientIdentifier, setClientIdentifier] = usePersistedInput('', {
    storageKey: 'login-clientIdentifier',
  });
  const [loginPasscodeInput, setLoginPasscodeInput] = useState('');
  const loginPasscodeVis = usePasswordVisibility();
  const [emailResetCode, setEmailResetCode] = usePersistedInput('', {
    storageKey: 'login-emailResetCode',
  });
  const [recoveryBackupCode, setRecoveryBackupCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const newResetPasswordVis = usePasswordVisibility();
  const [confirmNewResetPassword, setConfirmNewResetPassword] = useState('');
  const confirmNewResetPasswordVis = usePasswordVisibility();

  // Face auth, Email OTP 2FA, unverified email check, device linking challenge, & account lock states
  const [loginDraft] = useState(() =>
    peekRouteDraft<{
      deviceChallenge: DeviceChallengePayload | null;
      face2faChallenge: FaceTwoFactorChallengePayload | null;
      email2faChallenge?: EmailTwoFactorChallengePayload | null;
      emailVerificationChallenge?: EmailVerificationChallengePayload | null;
      selectedChallengeMethod: DeviceChallengeMethod | null;
      lockedState: {
        identifier: string;
        canUnlockWithFace: boolean;
        lockedUntil: string | null;
        lockReason: string;
      } | null;
      unlockIdentifier: string;
      unlockMethod: 'face' | 'recovery_code';
      faceRecoveryIdentifier: string;
      faceRecoveryToken: string;
      challengePassword: string;
      challengePasscode: string;
      challengeRecoveryCode: string;
      challengeEmailCode: string;
      challengeEmailSent: boolean;
    }>('login'),
  );

  const [deviceChallenge, setDeviceChallenge] = useState<DeviceChallengePayload | null>(
    loginDraft?.deviceChallenge ?? null,
  );
  const [face2faChallenge, setFace2faChallenge] = useState<FaceTwoFactorChallengePayload | null>(
    loginDraft?.face2faChallenge ?? null,
  );
  const [email2faChallenge, setEmail2faChallenge] = useState<EmailTwoFactorChallengePayload | null>(
    loginDraft?.email2faChallenge ?? null,
  );
  const [email2faCode, setEmail2faCode] = useState('');
  const [email2faRecoveryCode, setEmail2faRecoveryCode] = useState('');
  const [email2faUseRecovery, setEmail2faUseRecovery] = useState(false);
  const [email2faResendCooldown, setEmail2faResendCooldown] = useState(0);

  const [emailVerificationChallenge, setEmailVerificationChallenge] =
    useState<EmailVerificationChallengePayload | null>(
      loginDraft?.emailVerificationChallenge ?? null,
    );
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [emailVerifyResendCooldown, setEmailVerifyResendCooldown] = useState(0);

  useEffect(() => {
    if (email2faResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmail2faResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [email2faResendCooldown]);

  useEffect(() => {
    if (emailVerifyResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailVerifyResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailVerifyResendCooldown]);
  const [selectedChallengeMethod, setSelectedChallengeMethod] =
    useState<DeviceChallengeMethod | null>(loginDraft?.selectedChallengeMethod ?? null);
  const [challengePassword, setChallengePassword] = useState(
    loginDraft?.challengePassword ?? '',
  );
  const challengePasswordVis = usePasswordVisibility();
  const [challengePasscode, setChallengePasscode] = useState(
    loginDraft?.challengePasscode ?? '',
  );
  const challengePasscodeVis = usePasswordVisibility();
  const [challengeRecoveryCode, setChallengeRecoveryCode] = useState(
    loginDraft?.challengeRecoveryCode ?? '',
  );
  const [challengeEmailCode, setChallengeEmailCode] = useState(
    loginDraft?.challengeEmailCode ?? '',
  );
  const [challengeEmailSent, setChallengeEmailSent] = useState(
    loginDraft?.challengeEmailSent ?? false,
  );

  const [lockedState, setLockedState] = useState<{
    identifier: string;
    canUnlockWithFace: boolean;
    lockedUntil: string | null;
    lockReason: string;
  } | null>(loginDraft?.lockedState ?? null);
  const [unlockIdentifier, setUnlockIdentifier] = useState(
    loginDraft?.unlockIdentifier ?? '',
  );
  const [unlockMethod, setUnlockMethod] = useState<'face' | 'recovery_code'>(
    loginDraft?.unlockMethod ?? 'face',
  );
  const [unlockRecoveryCode, setUnlockRecoveryCode] = useState('');

  const [faceRecoveryIdentifier, setFaceRecoveryIdentifier] = useState(
    loginDraft?.faceRecoveryIdentifier ?? '',
  );
  const [faceRecoveryToken, setFaceRecoveryToken] = useState(
    loginDraft?.faceRecoveryToken ?? '',
  );

  // Each method keeps its own step. The recovery code and new password are never
  // persisted, so a saved step is only honoured while the values it needs exist.
  const hasLoginEmail = /^\S+@\S+$/.test(email.trim());
  const hasFaceVerified = Boolean(faceRecoveryToken && faceRecoveryIdentifier.trim());
  const hasResetCode =
    recoveryMethod === 'email'
      ? /^\d{6}$/.test(emailResetCode)
      : recoveryMethod === 'face'
        ? hasFaceVerified
        : Boolean(recoveryBackupCode.trim());
  const savedStepRaw =
    recoveryMethod === 'email'
      ? emailStepRaw
      : recoveryMethod === 'face'
        ? faceStepRaw
        : codeStepRaw;
  const savedStep: RecoveryStep = savedStepRaw === '2' ? 2 : savedStepRaw === '3' ? 3 : 1;
  const recoveryStep: RecoveryStep =
    recoveryMethod === 'face'
      ? hasFaceVerified
        ? 3
        : 1
      : !hasLoginEmail
        ? 1
        : savedStep === 3 && !hasResetCode
          ? 2
          : savedStep;
  /** Furthest step the progress bar can jump to, forwards or backwards. */
  const reachableStep: RecoveryStep =
    recoveryMethod === 'face'
      ? hasFaceVerified
        ? 3
        : 1
      : !hasLoginEmail
        ? 1
        : hasResetCode
          ? 3
          : recoveryMethod === 'code' || recoveryEmailSent
            ? 2
            : 1;

  // Guard setup step so Step 01 is Database storage (supports direct replica attach without centre setup),
  // Step 02 is Centre identity, Step 03 is Emblem, and Step 04 is Admin account.
  const activeServerDriver: DbDriverType = bootstrap?.database?.driver ?? 'sqlite';
  const dbStepReady =
    (setupDbChoice === 'sqlite' && activeServerDriver === 'sqlite') ||
    activeServerDriver === 'postgres';
  const centreStepReady = Boolean(
    appName.trim() &&
      centerLocation.trim() &&
      supportEmail.trim().includes('@') &&
      validateKenyanSupportPhone(supportPhone).valid,
  );
  const effectiveSetupStep: SetupStep = !dbStepReady
    ? 1
    : setupStep > 2 && !centreStepReady
      ? 2
      : setupStep;
  const reachableSetupStep: SetupStep = !dbStepReady
    ? 1
    : !centreStepReady
      ? (Math.min(2, Math.max(2, effectiveSetupStep)) as SetupStep)
      : (Math.min(4, Math.max(3, highestSetupStep, effectiveSetupStep)) as SetupStep);

  useEffect(() => {
    if (!bootstrap?.database || setupDbSyncedFromBootstrap) return;
    setSetupDbChoice(bootstrap.database.driver);
    setSetupDbSyncedFromBootstrap(true);
  }, [bootstrap?.database, setupDbSyncedFromBootstrap]);

  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token?: string;
    pendingApproval?: boolean;
    pendingDepartmentName?: string;
    user: UserProfile;
    targetChannel: string;
    codes: string[];
    title: string;
    centerName?: string;
    logoUrl?: string | null;
  } | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const deptSignupDisabled = bootstrap?.departmentSignupMode === 'disabled';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const branding = bootstrap?.branding;
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);
  const joinTargetDept = searchParams?.join
    ? liveDepts.find((d) => d.slug === searchParams.join)
    : undefined;

  useEffect(() => {
    if (searchParams?.pendingDept) {
      setNotice(
        `${searchParams.pendingDept} registration has been submitted for approval by the Huduma Centre Administrator or Manager. You can sign in once approved.`,
      );
    }
  }, [searchParams?.pendingDept]);

  useEffect(() => {
    return () => {
      setupLookupAbortRef.current?.abort();
      if (appLogoPreviewUrlRef.current) {
        URL.revokeObjectURL(appLogoPreviewUrlRef.current);
        appLogoPreviewUrlRef.current = null;
      }
    };
  }, []);

  const clearAutoFilledSetupFields = () => {
    setupLookupAbortRef.current?.abort();
    setupLookupSeqRef.current += 1;
    lastSetupLookupRef.current = '';

    const prev = autoFilledSetupRef.current;
    if (prev.email && !supportEmailTouchedRef.current && supportEmailRef.current === prev.email) {
      setSupportEmail('');
    }
    if (prev.phone && !supportPhoneTouchedRef.current && supportPhoneRef.current === prev.phone) {
      setSupportPhone('');
    }
    if (logoAutoFilledRef.current && !logoTouchedRef.current) {
      if (appLogoPreviewUrlRef.current) {
        URL.revokeObjectURL(appLogoPreviewUrlRef.current);
        appLogoPreviewUrlRef.current = null;
      }
      logoAutoFilledRef.current = false;
      setAppLogoFile(null);
      setAppLogoPreview(null);
    }
    autoFilledSetupRef.current = {};
  };

  useEffect(() => {
    if (!isFirstRunSetup || !isOnline || pendingRecoveryGate) return;
    const query = appName.trim();
    if (query.length < 3 || query.toLowerCase() === lastSetupLookupRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      setupLookupAbortRef.current?.abort();
      const controller = new AbortController();
      setupLookupAbortRef.current = controller;
      const seq = ++setupLookupSeqRef.current;
      lastSetupLookupRef.current = query.toLowerCase();

      void (async () => {
        try {
          const hint = await api.getSetupDetailsHint(query, controller.signal);
          if (controller.signal.aborted || seq !== setupLookupSeqRef.current || !hint.found) {
            return;
          }

          const canFillEmail =
            Boolean(hint.companyEmail) &&
            !supportEmailTouchedRef.current &&
            (!supportEmailRef.current.trim() ||
              supportEmailRef.current === autoFilledSetupRef.current.email);
          if (canFillEmail && hint.companyEmail) {
            autoFilledSetupRef.current.email = hint.companyEmail;
            setSupportEmail(hint.companyEmail);
          }

          const validHintPhone =
            hint.companyPhone && validateKenyanSupportPhone(hint.companyPhone).valid
              ? hint.companyPhone
              : undefined;
          const canFillPhone =
            Boolean(validHintPhone) &&
            !supportPhoneTouchedRef.current &&
            (!supportPhoneRef.current.trim() ||
              supportPhoneRef.current === autoFilledSetupRef.current.phone);
          if (canFillPhone && validHintPhone) {
            autoFilledSetupRef.current.phone = validHintPhone;
            setSupportPhone(validHintPhone);
          }

          if (
            hint.logoUrl &&
            !logoTouchedRef.current &&
            (!appLogoFileRef.current || logoAutoFilledRef.current)
          ) {
            const file = await api.fetchSetupAssetFile(hint.logoUrl, controller.signal);
            if (
              !file ||
              controller.signal.aborted ||
              seq !== setupLookupSeqRef.current ||
              logoTouchedRef.current ||
              (appLogoFileRef.current && !logoAutoFilledRef.current)
            ) {
              return;
            }
            if (appLogoPreviewUrlRef.current) {
              URL.revokeObjectURL(appLogoPreviewUrlRef.current);
            }
            const objectUrl = URL.createObjectURL(file);
            appLogoPreviewUrlRef.current = objectUrl;
            logoAutoFilledRef.current = true;
            setAppLogoFile(file);
            setAppLogoPreview(objectUrl);
          }
        } catch {
          // Stop silently if lookup fails
        }
      })();
    }, 700);

    return () => window.clearTimeout(timer);
  }, [isFirstRunSetup, isOnline, pendingRecoveryGate, appName, setSupportEmail, setSupportPhone]);

  useEffect(() => {
    if (!user || submitting || pendingRecoveryGate || skipAutoRedirectRef.current) return;
    if (searchParams?.returnTo === 'share-target') {
      void navigate({to: '/share-target', replace: true});
      return;
    }
    if (searchParams?.returnTo === 'register-department') {
      void navigate({
        to: '/register',
        search: {
          mode: 'department',
          ...(searchParams.join ? {join: searchParams.join} : {}),
        },
      });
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
  }, [user, submitting, pendingRecoveryGate, searchParams?.join, searchParams?.returnTo, navigate]);

  if (
    bootstrap?.hasAdmin &&
    (searchParams?.mode === 'citizen' || searchParams?.mode === 'department')
  ) {
    return (
      <Navigate
        to="/register"
        search={{
          mode: searchParams.mode,
          ...(searchParams.join ? {join: searchParams.join} : {}),
        }}
      />
    );
  }

  /** Wipe saved form values once they've served their purpose (centres can share computers). */
  const clearSavedInputs = () => {
    [
      setAppName,
      setCenterLocation,
      setSupportEmail,
      setSupportPhone,
      setFullName,
      setEmail,
      setRecoveryEmail,
      setPhone,
      setNationalId,
      setPasswordIdentifier,
      setClientIdentifier,
      setEmailResetCode,
      setRecoveryEmailSentRaw,
      setAcceptedTermsRaw,
    ].forEach((set) => set(''));
    setSetupStepRaw('1');
    resetRecoverySteps();
    setUnlockIdentifier('');
    setUnlockRecoveryCode('');
    setFaceRecoveryIdentifier('');
    setFaceRecoveryToken('');
    if (appLogoPreviewUrlRef.current) {
      URL.revokeObjectURL(appLogoPreviewUrlRef.current);
      appLogoPreviewUrlRef.current = null;
    }
    logoTouchedRef.current = false;
    logoAutoFilledRef.current = false;
    supportEmailTouchedRef.current = false;
    supportPhoneTouchedRef.current = false;
    autoFilledSetupRef.current = {};
    lastSetupLookupRef.current = '';
    setSetupDbUrl('');
    setSetupDbProbe(null);
    clearRouteDraft('login');
  };

  const handleFilePreview = (file: File | undefined) => {
    if (!file) return;
    const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico'];
    const lowerName = file.name.toLowerCase();
    const lowerType = (file.type || '').toLowerCase();
    const isIcoFallback =
      lowerName.endsWith('.ico') &&
      (!lowerType ||
        lowerType === 'application/octet-stream' ||
        lowerType === 'application/ico' ||
        lowerType === 'application/x-icon');
    if (
      (lowerType && !lowerType.startsWith('image/') && !isIcoFallback) ||
      !allowedExts.some((ext) => lowerName.endsWith(ext))
    ) {
      fail('Choose a PNG, JPG, WEBP, SVG, or ICO emblem image.', 'Unsupported image format');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      fail('Huduma Centre emblem must be 5 MB or smaller.', 'File too large');
      return;
    }
    setError(null);
    logoTouchedRef.current = true;
    logoAutoFilledRef.current = false;
    if (appLogoPreviewUrlRef.current) {
      URL.revokeObjectURL(appLogoPreviewUrlRef.current);
      appLogoPreviewUrlRef.current = null;
    }
    setAppLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAppLogoPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    logoTouchedRef.current = true;
    logoAutoFilledRef.current = false;
    if (appLogoPreviewUrlRef.current) {
      URL.revokeObjectURL(appLogoPreviewUrlRef.current);
      appLogoPreviewUrlRef.current = null;
    }
    setAppLogoFile(null);
    setAppLogoPreview(null);
  };

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const fail = (msg: string, title?: string) => {
    setError(msg);
    toast.warning(msg, title ? {title} : undefined);
  };

  const handleLocationPicked = (loc: string) => {
    setCenterLocation(loc);
    const matched = KENYA_HUDUMA_CENTRES.find((c) => c.label === loc);
    const derivedName = matched ? matched.name : loc.split(',')[0]?.trim() || loc;
    const isAutoMatch =
      !appName.trim() ||
      !appNameEditedRef.current ||
      KENYA_HUDUMA_CENTRES.some((c) => c.name === appName.trim());
    if (isAutoMatch) {
      if (derivedName.trim().toLowerCase() !== appName.trim().toLowerCase()) {
        clearAutoFilledSetupFields();
      }
      setAppName(derivedName);
      appNameEditedRef.current = false;
    }
  };

  const goToStep = (step: SetupStep) => {
    setSetupStep(step);
    setHighestSetupStep((prev) => (step > prev ? step : prev));
    resetFeedback();
  };

  const handleNextSetupStep = () => {
    setError(null);
    if (effectiveSetupStep === 1) {
      if (setupDbChoice === 'postgres' && activeServerDriver !== 'postgres') {
        fail(
          'Connect and prepare your PostgreSQL database first, or switch to Built-in SQLite to continue.',
          'PostgreSQL not connected yet',
        );
        return;
      }
      goToStep(2);
      return;
    }
    if (effectiveSetupStep === 2) {
      if (!centerLocation.trim()) {
        fail('Select your Huduma Centre location before continuing.');
        return;
      }
      if (!appName.trim() || !supportEmail.trim() || !supportPhone.trim()) {
        fail('Complete the centre name, official support email, and support phone before continuing.');
        return;
      }
      if (!supportEmail.includes('@')) {
        fail('Enter a valid support email address.');
        return;
      }
      const check = validateKenyanSupportPhone(supportPhone);
      if (!check.valid) {
        fail(`Support phone: ${check.error}`, 'Invalid support phone number');
        return;
      }
      setSupportPhone(check.normalized);
      goToStep(3);
      return;
    }
    if (effectiveSetupStep === 3) {
      goToStep(4);
    }
  };

  const handleTestSetupPostgres = async () => {
    resetFeedback();
    if (!setupDbUrl.trim()) {
      fail('Paste your external PostgreSQL URL before testing the connection.');
      return;
    }
    if (bootstrap?.adminPasscodeRequired && !adminPasscode.trim()) {
      fail('Enter the server setup passcode (ADMIN_PASSCODE) to test database settings.');
      return;
    }
    setSetupDbBusy('test');
    try {
      const probe = await api.setupDbTest({
        databaseUrl: setupDbUrl.trim(),
        sslMode: setupDbSslMode,
        ...(adminPasscode ? {passcode: adminPasscode} : {}),
      });
      setSetupDbProbe(probe);
      const summary = probe.databaseExists
        ? `Connected to "${probe.target.database}" in ${probe.latencyMs}ms.`
        : `Server reachable (${probe.latencyMs}ms). Database "${probe.target.database}" does not exist yet and will be created automatically.`;
      setNotice(summary);
      toast.success(summary);
    } catch (err) {
      setSetupDbProbe(null);
      fail(err instanceof Error ? err.message : 'PostgreSQL connection test failed.');
    } finally {
      setSetupDbBusy(null);
    }
  };

  const handleConnectSetupPostgres = async () => {
    resetFeedback();
    if (!setupDbUrl.trim()) {
      fail('Paste your external PostgreSQL URL to connect.');
      return;
    }
    if (bootstrap?.adminPasscodeRequired && !adminPasscode.trim()) {
      fail('Enter the server setup passcode (ADMIN_PASSCODE) to configure PostgreSQL.');
      return;
    }
    setSetupDbBusy('connect');
    try {
      const res = await api.setupDbConfigure({
        databaseUrl: setupDbUrl.trim(),
        sslMode: setupDbSslMode,
        autoCreateDatabase: setupDbAutoCreate,
        ...(adminPasscode ? {passcode: adminPasscode} : {}),
      });
      setSetupDbUrl('');
      setSetupDbProbe(null);
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      fireCelebrationConfetti();
      if (res.hasExistingAdmin) {
        clearSavedInputs();
        const msg = `Connected successfully to existing Huduma PostgreSQL database "${res.target.database}"! Sign in with your existing administrator or staff account.`;
        setNotice(msg);
        toast.success(msg);
        return;
      }
      const msg = res.createdDatabase
        ? `Created PostgreSQL database "${res.target.database}" and successfully applied ${res.migrationsTotal} migrations!`
        : `Connected PostgreSQL database "${res.target.database}" successfully (${res.migrationsTotal} migrations ready).`;
      toast.success(msg);
      setNotice(msg);
      goToStep(2);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Failed to connect PostgreSQL database.');
    } finally {
      setSetupDbBusy(null);
    }
  };

  const handleUseSetupSqlite = async () => {
    resetFeedback();
    const activeServerDriver = bootstrap?.database?.driver ?? 'sqlite';
    setSetupDbChoice('sqlite');
    setSetupDbProbe(null);
    if (activeServerDriver === 'sqlite') {
      return;
    }
    if (bootstrap?.adminPasscodeRequired && !adminPasscode.trim()) {
      fail('Enter the server setup passcode (ADMIN_PASSCODE) to switch back to local SQLite.');
      return;
    }
    setSetupDbBusy('sqlite');
    try {
      await api.setupDbUseSqlite(adminPasscode ? {passcode: adminPasscode} : undefined);
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      toast.success('Switched back to built-in SQLite storage.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Failed to switch back to SQLite.');
    } finally {
      setSetupDbBusy(null);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveSetupStep < 4) {
      handleNextSetupStep();
      return;
    }
    resetFeedback();

    const adminPhoneCheck = validateKenyanPhone(phone);
    if (!adminPhoneCheck.valid) {
      fail(adminPhoneCheck.error || 'Enter a valid Kenyan phone number.', 'Invalid Kenyan phone number');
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
    const supportPhoneCheck = supportPhone.trim()
      ? validateKenyanSupportPhone(supportPhone)
      : adminPhoneCheck;
    if (!supportPhoneCheck.valid) {
      fail(`Support phone: ${supportPhoneCheck.error}`, 'Invalid support phone number');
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
      fail('Accept the Terms & Conditions and Privacy Policy to continue.', 'Terms required');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('centerName', appName.trim());
      form.append('appName', appName.trim());
      form.append('centerLocation', centerLocation.trim());
      form.append('supportEmail', supportEmail.trim());
      form.append('supportPhone', supportPhoneCheck.normalized);
      form.append('name', fullName.trim());
      form.append('email', email.trim());
      if (recoveryEmail.trim()) form.append('recoveryEmail', recoveryEmail.trim());
      form.append('phone', adminPhoneCheck.normalized);
      form.append('nationalId', idCheck.normalized);
      form.append('password', password);
      form.append('acceptedTerms', 'true');
      if (quickPasscode.trim()) {
        const cleanQuick = quickPasscode.trim();
        if (cleanQuick.length < 4 || cleanQuick.length > 12) {
          setSubmitting(false);
          fail('Quick-login passcode must be between 4 and 12 characters or digits.', 'Invalid passcode');
          return;
        }
        form.append('quickPasscode', cleanQuick);
      }
      if (adminPasscode) form.append('passcode', adminPasscode);
      if (appLogoFile) form.append('logo', appLogoFile);

      const res = await api.claimAdmin(form);
      queryClient.setQueryData<BootstrapStatus | undefined>(['bootstrap-status'], (old) =>
        old
          ? {
              ...old,
              hasAdmin: true,
              branding: res.branding,
            }
          : old,
      );
      void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      void queryClient.invalidateQueries({queryKey: ['channels']});

      fireCelebrationConfetti();
      clearSavedInputs();
      setAppLogoFile(null);
      setAppLogoPreview(null);
      setHighestSetupStep(1);
      setSubmitting(false);
      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setPendingRecoveryGate({
          token: res.token,
          user: res.user,
          targetChannel: 'general',
          codes: res.recoveryCodes,
          title: 'Save administrator recovery codes',
          centerName: res.branding.centerName,
          logoUrl: res.branding.logoUrl,
        });
      } else {
        signInWithSession(res.token, res.user);
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Initial setup failed';
      setError(msg);
      toast.error(msg);
      setSubmitting(false);
    }
  };

  const finishSignIn = async (token: string, loggedUser: UserProfile) => {
    let targetSlug = 'general';
    if (searchParams?.join && searchParams?.returnTo !== 'register-department') {
      if (loggedUser.role === 'citizen') {
        try {
          setAuthToken(token);
          await api.joinDepartment(searchParams.join);
          targetSlug = searchParams.join;
        } catch {
          targetSlug = 'general';
        }
      } else if (loggedUser.role === 'admin' || loggedUser.role === 'manager') {
        targetSlug = searchParams.join;
      }
    }

    setDeviceChallenge(null);
    setFace2faChallenge(null);
    setEmail2faChallenge(null);
    setEmailVerificationChallenge(null);
    setSelectedChallengeMethod(null);
    setLockedState(null);
    clearSavedInputs();
    signInWithSession(token, loggedUser);
    if (searchParams?.returnTo === 'share-target') {
      void navigate({to: '/share-target', replace: true});
      return;
    }
    if (searchParams?.returnTo === 'register-department') {
      void navigate({
        to: '/register',
        search: {
          mode: 'department',
          ...(searchParams.join ? {join: searchParams.join} : {}),
        },
      });
      return;
    }
    void navigate({to: '/channels/$channelId', params: {channelId: targetSlug}});
  };

  const launchLoginFaceCapture = (
    purpose: 'login' | 'face_2fa' | 'unlock' | 'recovery' | 'device_challenge',
    rawIdentifier?: string,
    face2faOverride?: FaceTwoFactorChallengePayload | null,
  ) => {
    const activeFace2fa = face2faOverride ?? face2faChallenge;
    saveRouteDraft('login', {
      deviceChallenge,
      face2faChallenge: activeFace2fa,
      selectedChallengeMethod,
      lockedState,
      unlockIdentifier,
      unlockMethod,
      faceRecoveryIdentifier,
      faceRecoveryToken,
      challengePassword,
      challengePasscode,
      challengeRecoveryCode,
      challengeEmailCode,
      challengeEmailSent,
    });
    const bridgePurpose: FaceCapturePurposeKey =
      purpose === 'login'
        ? 'login_face'
        : purpose === 'face_2fa'
          ? 'login_face_2fa'
          : purpose === 'unlock'
            ? 'login_unlock'
            : purpose === 'recovery'
              ? 'login_recovery'
              : 'login_device_challenge';
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/login';
    setPendingFaceCaptureRequest({
      purpose: bridgePurpose,
      returnTo,
      returnLabel: 'Sign In',
      title:
        purpose === 'login'
          ? 'Live face verification sign-in'
          : purpose === 'face_2fa'
            ? 'Two-factor face verification'
            : purpose === 'unlock'
              ? 'Verify face to unlock account'
              : purpose === 'recovery'
                ? 'Verify face for account recovery'
                : 'Verify face to link this device',
      description:
        purpose === 'login'
          ? 'Position your face clearly inside the frame to match against your enrolled portrait.'
          : purpose === 'face_2fa'
            ? 'Your credentials matched. Complete live two-factor face verification to finish signing in.'
            : purpose === 'unlock'
              ? 'Complete live face verification to clear the security lock on your account.'
              : purpose === 'recovery'
                ? 'Complete live face verification before setting a new password.'
                : 'Confirm your identity to sign out the other active device and link this browser.',
      confirmLabel:
        purpose === 'login' || purpose === 'face_2fa'
          ? 'Verify & sign in'
          : purpose === 'unlock'
            ? 'Verify & unlock'
            : purpose === 'recovery'
              ? 'Verify & continue'
              : 'Verify & link device',
      busyLabel: 'Verifying…',
      meta: {
        identifier: rawIdentifier?.trim() || '',
        acceptedTerms: true,
        challengeToken:
          purpose === 'face_2fa'
            ? activeFace2fa?.challengeToken || ''
            : deviceChallenge?.challengeToken || '',
      },
    });
  };

  const applyAuthFailure = (err: unknown, identifierHint: string, fallbackTitle: string) => {
    if (err instanceof EmailVerificationRequiredError) {
      setDeviceChallenge(null);
      setFace2faChallenge(null);
      setEmail2faChallenge(null);
      setEmailVerificationChallenge(err.challenge);
      setEmailVerificationCode('');
      setEmailVerifyResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
      setError(null);
      setNotice(err.message);
      return;
    }
    if (err instanceof EmailTwoFactorChallengeError) {
      setDeviceChallenge(null);
      setFace2faChallenge(null);
      setEmailVerificationChallenge(null);
      setEmail2faChallenge(err.challenge);
      setEmail2faCode('');
      setEmail2faRecoveryCode('');
      setEmail2faUseRecovery(false);
      setEmail2faResendCooldown(err.challenge.resendCooldownSeconds ?? 45);
      setError(null);
      setNotice(err.message);
      return;
    }
    if (err instanceof FaceTwoFactorChallengeError) {
      setDeviceChallenge(null);
      setEmail2faChallenge(null);
      setEmailVerificationChallenge(null);
      setFace2faChallenge(err.challenge);
      setError(null);
      setNotice(err.message);
      launchLoginFaceCapture('face_2fa', identifierHint, err.challenge);
      return;
    }
    if (err instanceof DeviceVerificationChallengeError) {
      setFace2faChallenge(null);
      setEmail2faChallenge(null);
      setEmailVerificationChallenge(null);
      setDeviceChallenge(err.challenge);
      setSelectedChallengeMethod(err.challenge.availableMethods[0] ?? 'recovery_code');
      setChallengePassword('');
      setChallengePasscode('');
      setChallengeRecoveryCode('');
      setChallengeEmailCode('');
      setChallengeEmailSent(false);
      setNotice(null);
      setError(err.message);
      return;
    }
    if (err instanceof AccountLockedError) {
      const nextUnlockId = identifierHint.trim();
      setFace2faChallenge(null);
      setEmail2faChallenge(null);
      setEmailVerificationChallenge(null);
      setLockedState({
        identifier: nextUnlockId,
        canUnlockWithFace: err.canUnlockWithFace,
        lockedUntil: err.lockedUntil,
        lockReason: err.lockReason,
      });
      if (nextUnlockId) setUnlockIdentifier(nextUnlockId);
      setUnlockMethod(faceAuthEnabled && err.canUnlockWithFace ? 'face' : 'recovery_code');
      setError(err.message);
      toast.warning(err.message, {title: 'Account Locked'});
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackTitle;
    setError(msg);
    toast.error(msg, {title: fallbackTitle});
  };

  useConsumeFaceCaptureResults(
    ['login_face', 'login_face_2fa', 'login_unlock', 'login_recovery', 'login_device_challenge'],
    (capture) => {
      if (capture.status === 'signed_in') {
        if (capture.purpose === 'login_device_challenge') {
          toast.info('Previous device session signed out. This device is now linked.', {
            title: 'Device Linked',
          });
        }
        void finishSignIn(capture.token, capture.user);
      } else if (capture.status === 'unlocked') {
        setLockedState(null);
        setLoginMethod('password');
        setNotice(capture.message);
        toast.success(capture.message, {title: 'Account Unlocked'});
      } else if (capture.status === 'recovery_verified') {
        setFaceRecoveryToken(capture.resetToken);
        setEmail(capture.email);
        setFaceStepRaw('3');
        setNotice(capture.message);
        toast.success('Identity verified. Set your new password.');
      } else if (capture.status === 'auth_error') {
        if (capture.error instanceof AccountLockedError) {
          setDeviceChallenge(null);
        }
        applyAuthFailure(
          capture.error,
          capture.identifierHint || clientIdentifier || passwordIdentifier || email,
          capture.purpose === 'login_device_challenge'
            ? 'Device verification failed'
            : 'Sign in blocked',
        );
      }
    },
  );

  const openFaceCaptureAfterCheck = async (
    purpose: 'login' | 'unlock' | 'recovery',
    rawIdentifier: string,
  ) => {
    const trimmed = rawIdentifier.trim();
    if (!trimmed) {
      fail('Enter your email, phone number, or National ID first.');
      return;
    }
    resetFeedback();
    setSubmitting(true);
    try {
      await api.checkFaceEligibility({identifier: trimmed, purpose});
      launchLoginFaceCapture(purpose, trimmed);
    } catch (err) {
      applyAuthFailure(err, trimmed, 'Face verification unavailable');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    setLockedState(null);
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to sign in.', 'Terms required');
      return;
    }

    if (loginMethod === 'face') {
      await openFaceCaptureAfterCheck('login', clientIdentifier);
      return;
    }

    setSubmitting(true);
    try {
      const res =
        loginMethod === 'passcode'
          ? await api.loginWithPasscode({
              identifier: clientIdentifier,
              passcode: loginPasscodeInput,
              acceptedTerms: true,
            })
          : await api.login({
              identifier: passwordIdentifier,
              password,
              acceptedTerms: true,
            });

      await finishSignIn(res.token, res.user);
    } catch (err) {
      applyAuthFailure(
        err,
        loginMethod === 'passcode' ? clientIdentifier : passwordIdentifier,
        'Sign in failed',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail2faSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email2faChallenge) return;
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.verifyEmail2faLogin({
        challengeToken: email2faChallenge.challengeToken,
        ...(email2faUseRecovery
          ? {recoveryCode: email2faRecoveryCode}
          : {code: email2faCode.trim()}),
      });
      await finishSignIn(res.token, res.user);
    } catch (err) {
      applyAuthFailure(
        err,
        loginMethod === 'passcode' || loginMethod === 'face'
          ? clientIdentifier
          : passwordIdentifier,
        'Verification failed',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmail2fa = async () => {
    if (!email2faChallenge || submitting || email2faResendCooldown > 0) return;
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.resendEmail2faLogin(email2faChallenge.challengeToken);
      setEmail2faChallenge((prev) =>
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
      setEmail2faResendCooldown(res.resendCooldownSeconds ?? 45);
      setNotice(`A fresh 6-digit verification code was sent to ${res.emailMasked}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resend verification code.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmailLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailVerificationChallenge) return;
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.verifySignupEmail({
        verificationToken: emailVerificationChallenge.verificationToken,
        code: emailVerificationCode.trim(),
      });
      setEmailVerificationChallenge(null);
      setEmailVerificationCode('');

      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        if (res.pendingApproval || !res.token) {
          setPendingRecoveryGate({
            pendingApproval: true,
            pendingDepartmentName: res.department?.name || 'Your department desk',
            user: res.user,
            targetChannel: 'general',
            codes: res.recoveryCodes,
            title: 'Save your account recovery codes',
          });
          setSubmitting(false);
          return;
        }
        setPendingRecoveryGate({
          token: res.token,
          user: res.user,
          targetChannel: res.department?.slug || 'general',
          codes: res.recoveryCodes,
          title: 'Save your account recovery codes',
        });
        setSubmitting(false);
        return;
      }

      if (res.pendingApproval || !res.token) {
        setNotice(
          res.message ||
            'Email verified. Your department desk registration is awaiting Administrator or Manager approval.',
        );
        setSubmitting(false);
        return;
      }

      await finishSignIn(res.token, res.user);
    } catch (err) {
      applyAuthFailure(
        err,
        loginMethod === 'passcode' || loginMethod === 'face'
          ? clientIdentifier
          : passwordIdentifier,
        'Email verification failed',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmailVerification = async () => {
    if (!emailVerificationChallenge || submitting || emailVerifyResendCooldown > 0) return;
    resetFeedback();
    setSubmitting(true);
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
      setNotice(`A fresh 6-digit confirmation code was sent to ${res.emailMasked}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resend confirmation code.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeviceChallengeSubmit = async (
    overrideMethod?: DeviceChallengeMethod,
    imageDataUrl?: string,
  ) => {
    if (!deviceChallenge) return;
    const activeMethod =
      overrideMethod ?? selectedChallengeMethod ?? deviceChallenge.availableMethods[0];
    if (!activeMethod) return;

    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.verifyDeviceChallenge({
        challengeToken: deviceChallenge.challengeToken,
        method: activeMethod,
        ...(imageDataUrl ? {imageDataUrl} : {}),
        ...(activeMethod === 'password' ? {password: challengePassword} : {}),
        ...(activeMethod === 'passcode' ? {passcode: challengePasscode} : {}),
        ...(activeMethod === 'recovery_code' ? {recoveryCode: challengeRecoveryCode} : {}),
        ...(activeMethod === 'email_code' ? {emailCode: challengeEmailCode} : {}),
      });
      if (res.revokedOtherDevice) {
        toast.info('Previous device session signed out. This device is now linked.', {
          title: 'Device Linked',
        });
      }
      await finishSignIn(res.token, res.user);
    } catch (err) {
      if (err instanceof AccountLockedError) {
        setDeviceChallenge(null);
      }
      applyAuthFailure(
        err,
        loginMethod === 'passcode' || loginMethod === 'face' ? clientIdentifier : passwordIdentifier,
        'Device verification failed',
      );
      if (!imageDataUrl) {
        throw err;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChallengeEmailCode = async () => {
    if (!deviceChallenge || submitting) return;
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.sendDeviceVerificationEmailCode(deviceChallenge.challengeToken);
      setChallengeEmailSent(true);
      setNotice(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send device verification code.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openUnlockView = (identifierHint?: string, canUseFace?: boolean) => {
    const cleanHint = (
      identifierHint ??
      lockedState?.identifier ??
      clientIdentifier ??
      passwordIdentifier ??
      email
    ).trim();
    if (cleanHint) setUnlockIdentifier(cleanHint);
    const allowFace = Boolean(faceAuthEnabled && (canUseFace ?? lockedState?.canUnlockWithFace ?? true));
    setUnlockMethod(allowFace ? 'face' : 'recovery_code');
    setUnlockRecoveryCode('');
    setDeviceChallenge(null);
    setLoginMethod('unlock');
    setError(null);
  };

  const handleUnlockWithRecoveryCode = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (!unlockIdentifier.trim() || !unlockRecoveryCode.trim()) {
      fail('Enter your account identifier and one of your backup recovery codes.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.unlockAccount({
        identifier: unlockIdentifier,
        method: 'recovery_code',
        recoveryCode: unlockRecoveryCode,
      });
      setLockedState(null);
      setUnlockRecoveryCode('');
      setLoginMethod('password');
      setNotice(res.message);
      toast.success(res.message, {title: 'Account Unlocked'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not unlock account.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const goToRecoveryStep = (step: RecoveryStep) => {
    setRecoveryStep(step);
    resetFeedback();
  };

  const handleRecoveryEmailChange = (value: string) => {
    setEmail(value);
    // A code belongs to one account, so drop it when the email changes.
    setEmailResetCode('');
    setRecoveryBackupCode('');
    setRecoveryEmailSent(false);
    resetRecoverySteps();
  };

  const sendResetCode = async () => {
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.requestPasswordResetEmail({email});
      setEmailResetCode('');
      setRecoveryEmailSent(true);
      setEmailStepRaw('2');
      setNotice(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not send the reset code';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseExistingCode = () => {
    if (!hasLoginEmail) {
      setError('Enter your login email first.');
      return;
    }
    goToRecoveryStep(2);
  };

  const resetPassword = async () => {
    resetFeedback();

    const strength = evaluatePasswordStrength(newResetPassword);
    if (!strength.valid) {
      fail(strength.error || 'Please choose a strong password.', 'Weak password');
      return;
    }
    if (newResetPassword !== confirmNewResetPassword) {
      fail('New password and confirmation do not match.', 'Password mismatch');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        recoveryMethod === 'email'
          ? await api.resetPasswordWithEmailCode({
              email,
              resetCode: emailResetCode,
              newPassword: newResetPassword,
            })
          : recoveryMethod === 'face'
            ? await api.resetPasswordWithFace({
                identifier: faceRecoveryIdentifier.trim() || email,
                resetToken: faceRecoveryToken,
                newPassword: newResetPassword,
              })
            : await api.resetPasswordWithRecoveryCode({
                email,
                recoveryCode: recoveryBackupCode,
                newPassword: newResetPassword,
              });
      setNotice(res.message);
      setLoginMethod('password');
      resetRecoverySteps();
      setPassword('');
      setConfirmPassword('');
      setEmailResetCode('');
      setRecoveryBackupCode('');
      setFaceRecoveryToken('');
      setFaceRecoveryIdentifier('');
      setNewResetPassword('');
      setConfirmNewResetPassword('');
      setRecoveryEmailSent(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Password reset failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (recoveryMethod === 'face') {
      if (recoveryStep === 1) {
        await openFaceCaptureAfterCheck('recovery', faceRecoveryIdentifier);
        return;
      }
      await resetPassword();
      return;
    }

    if (recoveryStep === 1) {
      // Don't send a second code just because someone stepped back to this screen.
      if (recoveryMethod === 'email' && !recoveryEmailSent) await sendResetCode();
      else goToRecoveryStep(2);
      return;
    }
    if (recoveryStep === 2) {
      if (!hasResetCode) {
        setError(
          recoveryMethod === 'email'
            ? 'Enter the 6-digit code from your email.'
            : 'Enter one of your recovery codes.',
        );
        return;
      }
      goToRecoveryStep(3);
      return;
    }
    await resetPassword();
  };

  const leaveRecovery = () => {
    setLoginMethod('password');
    resetRecoverySteps();
    setEmailResetCode('');
    setRecoveryEmailSent(false);
    setRecoveryBackupCode('');
    setFaceRecoveryToken('');
    setFaceRecoveryIdentifier('');
    setNewResetPassword('');
    setConfirmNewResetPassword('');
    resetFeedback();
  };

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
    const {token, pendingApproval, pendingDepartmentName, user: createdUser, targetChannel} =
      pendingRecoveryGate;
    setPendingRecoveryGate(null);
    if (pendingApproval || !token) {
      setNotice(
        `${pendingDepartmentName || 'Department desk'} registration is awaiting Administrator or Manager approval. Your email is verified and recovery codes are saved.`,
      );
      return;
    }
    skipAutoRedirectRef.current = true;
    signInWithSession(token, createdUser);
    void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
    void queryClient.invalidateQueries({queryKey: ['channels']});
    void navigate({to: '/channels/$channelId', params: {channelId: targetChannel}});
  };

  const isCompactLoginView = !isFirstRunSetup && !pendingRecoveryGate;
  const hasActiveAuthChallenge = Boolean(
    deviceChallenge || face2faChallenge || email2faChallenge || emailVerificationChallenge,
  );
  const isRecoveryView =
    isCompactLoginView && loginMethod === 'forgot' && !hasActiveAuthChallenge;
  const isUnlockView =
    isCompactLoginView && loginMethod === 'unlock' && !hasActiveAuthChallenge;
  const backCls =
    'mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white';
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

  const resetPasswordFields = (
    <>
      <Field label="New password">
        {(id) => (
          <PasswordInput
            id={id}
            vis={newResetPasswordVis}
            value={newResetPassword}
            onChange={setNewResetPassword}
            placeholder="Strong password (8+ characters)"
            autoComplete="new-password"
          />
        )}
      </Field>
      <Field label="Confirm new password">
        {(id) => (
          <PasswordInput
            id={id}
            vis={confirmNewResetPasswordVis}
            value={confirmNewResetPassword}
            onChange={setConfirmNewResetPassword}
            placeholder="Re-enter new password"
            autoComplete="new-password"
          />
        )}
      </Field>
      {newResetPassword && (
        <PasswordStrengthHints password={newResetPassword} confirmPassword={confirmNewResetPassword} />
      )}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      {!isOnline && (
        <div role="status" className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>You are offline. Reconnect to sign in or finish centre setup.</span>
          </div>
        </div>
      )}

      <main
        className={`mx-auto w-full flex-1 px-6 py-8 lg:py-12 ${
          isCompactLoginView ? 'max-w-lg' : 'max-w-2xl'
        }`}
      >
        {hasActiveAuthChallenge ? (
          <button
            type="button"
            onClick={() => {
              setDeviceChallenge(null);
              setFace2faChallenge(null);
              setEmail2faChallenge(null);
              setEmailVerificationChallenge(null);
              setSelectedChallengeMethod(null);
              resetFeedback();
            }}
            disabled={submitting}
            className={backCls}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to sign in</span>
          </button>
        ) : isRecoveryView || isUnlockView ? (
          <button type="button" onClick={leaveRecovery} disabled={submitting} className={backCls}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to sign in</span>
          </button>
        ) : (
          !pendingRecoveryGate && (
            <button type="button" onClick={backNav.goBack} className={backCls}>
              <ArrowLeft className="h-4 w-4" />
              <span>{backNav.label}</span>
            </button>
          )
        )}

        {isFirstRunSetup && !pendingRecoveryGate && (
          <div className="mb-8 flex items-start justify-between gap-4">
            <div>
              <h1
                className="font-display text-3xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Set up your Huduma service hub.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                Choose database storage first — connect an existing PostgreSQL replica directly to
                sign in, or initialize a new Huduma Centre workspace.
              </p>
            </div>
            <nav aria-label="Setup progress" className="flex shrink-0 items-center gap-1.5 pt-3.5">
              {([1, 2, 3, 4] as const).map((step) => {
                const disabled = step === effectiveSetupStep || step > reachableSetupStep;
                return (
                  <button
                    key={step}
                    type="button"
                    disabled={disabled}
                    onClick={() => goToStep(step)}
                    aria-label={`Step ${step} of 4${step <= reachableSetupStep && step !== effectiveSetupStep ? ', jump to step' : ''}`}
                    aria-current={step === effectiveSetupStep ? 'step' : undefined}
                    className={`h-2 rounded-full transition-all ${
                      step === effectiveSetupStep
                        ? 'w-8 bg-red-600'
                        : step < effectiveSetupStep || step <= reachableSetupStep
                          ? 'w-4 cursor-pointer bg-red-200 hover:bg-red-300 dark:bg-red-900 dark:hover:bg-red-800'
                          : 'w-4 cursor-default bg-neutral-200 dark:bg-neutral-800'
                    }`}
                  />
                );
              })}
            </nav>
          </div>
        )}

        <AnimatePresence>
          {searchParams?.join && !isFirstRunSetup && !pendingRecoveryGate && (
            <motion.div
              key="join-banner"
              {...bannerReveal}
              className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100"
            >
              <QrCode className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                Sign in to join{' '}
                <span className="font-semibold text-black dark:text-white">
                  {joinTargetDept
                    ? `${joinTargetDept.name} (${joinTargetDept.shortCode})`
                    : searchParams.join}
                </span>{' '}
                chat room, or{' '}
                <Link
                  to="/register"
                  search={{mode: 'citizen', join: searchParams.join}}
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  create a citizen account
                </Link>
                .
              </span>
            </motion.div>
          )}
          {error && (
            <motion.div
              key="error-banner"
              {...bannerReveal}
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            >
              <span>{error}</span>
              {lockedState && loginMethod !== 'unlock' && (
                <button
                  type="button"
                  onClick={() => openUnlockView()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Unlock account</span>
                </button>
              )}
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
          {pendingRecoveryGate ? (
            <motion.div key="recovery-codes-gate" {...pageAnim} className="space-y-6">
              {pendingRecoveryGate.centerName && (
                <div className="flex items-center gap-3.5 rounded-xl border border-neutral-200 bg-neutral-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
                  <CentreLogo
                    logoUrl={pendingRecoveryGate.logoUrl}
                    centerName={pendingRecoveryGate.centerName}
                    size="md"
                    framed
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Centre ready
                    </div>
                    <div className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                      {pendingRecoveryGate.centerName}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold text-neutral-900 dark:text-white">
                    {pendingRecoveryGate.title}
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Store these {pendingRecoveryGate.codes.length} single-use codes somewhere safe and
                    offline. They are shown once and allow emergency password resets for{' '}
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {pendingRecoveryGate.user.email}
                    </span>
                    .
                  </p>
                </div>
              </div>

              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {pendingRecoveryGate.codes.map((code) => (
                  <li
                    key={code}
                    className="rounded-lg border border-neutral-200 bg-white px-4 py-2.5 font-mono text-sm font-semibold tracking-wider text-neutral-900 tabular-nums dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
                  >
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
                <button
                  type="button"
                  onClick={handleConfirmRecoveryGate}
                  className={`${primaryBtn} ml-auto`}
                >
                  <span>
                    {pendingRecoveryGate.pendingApproval
                      ? 'I’ve saved my codes. Back to sign in'
                      : 'I’ve saved my codes. Enter workspace'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ) : isFirstRunSetup ? (
            <motion.form
              key="initial-setup"
              {...pageAnim}
              onSubmit={(e) => void handleInitialSetupSubmit(e)}
              className="space-y-7"
            >
              <AnimatePresence mode="wait">
                {effectiveSetupStep === 1 && (
                  <motion.div key="setup-step-1" {...stepAnim} className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                          <span className="text-red-600 dark:text-red-400">01.</span> Database storage
                        </h2>
                        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                          {setupDbChoice === 'sqlite'
                            ? 'Starting fresh with built-in SQLite storage.'
                            : 'Connecting an external PostgreSQL database (new centre or existing replica).'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={setupDbBusy !== null || isApplyingEnvironment}
                          onClick={() => setShowEnvironmentImporter((v) => !v)}
                          className={outlineBtn}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>
                            {showEnvironmentImporter
                              ? 'Hide .env importer'
                              : 'Import .env configuration'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={setupDbBusy !== null || isApplyingEnvironment}
                          onClick={() => {
                            if (setupDbChoice === 'sqlite') {
                              resetFeedback();
                              setSetupDbChoice('postgres');
                            } else {
                              void handleUseSetupSqlite();
                            }
                          }}
                          className={outlineBtn}
                        >
                          {setupDbChoice === 'sqlite' ? (
                            <>
                              <Database className="h-3.5 w-3.5" />
                              <span>Use external PostgreSQL</span>
                            </>
                          ) : (
                            <>
                              <HardDrive className="h-3.5 w-3.5" />
                              <span>Use built-in SQLite</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {showEnvironmentImporter && (
                      <div className="space-y-3">
                        {bootstrap?.adminPasscodeRequired && (
                          <Field
                            label="Server setup passcode"
                            hint="Required before importing server environment variables."
                          >
                            {(id) => (
                              <PasswordInput
                                id={id}
                                vis={adminPasscodeVis}
                                value={adminPasscode}
                                onChange={setAdminPasscode}
                                required={false}
                                placeholder="Enter ADMIN_PASSCODE"
                                noun="passcode"
                              />
                            )}
                          </Field>
                        )}
                        <EnvironmentConfigImporter
                          mode="setup"
                          isBusy={isApplyingEnvironment}
                          disabled={setupDbBusy !== null}
                          onApply={handleApplySetupEnvironment}
                          onCancel={() => setShowEnvironmentImporter(false)}
                        />
                      </div>
                    )}

                    {lastAppliedEnvSummary && !showEnvironmentImporter && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <div className="font-semibold">
                          Applied {lastAppliedEnvSummary.appliedCount} environment variable
                          {lastAppliedEnvSummary.appliedCount === 1 ? '' : 's'} ·{' '}
                          {lastAppliedEnvSummary.syncedCount} synced to database · Storage:{' '}
                          {lastAppliedEnvSummary.storageDriver === 's3'
                            ? `S3 (${lastAppliedEnvSummary.storageBucket || 'configured'})`
                            : 'Local encrypted'}
                        </div>
                        {lastAppliedEnvSummary.warnings.length > 0 && (
                          <p className="mt-1 text-amber-800 dark:text-amber-300">
                            {lastAppliedEnvSummary.warnings.join(' ')}
                          </p>
                        )}
                      </div>
                    )}

                    {setupDbChoice === 'sqlite' ? (
                      <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                        <div className="flex items-start gap-3">
                          <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-300" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                              Built-in SQLite active
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                              Zero-config local database ready immediately. You can migrate all
                              records to an external PostgreSQL server anytime in Admin Console, or
                              toggle to PostgreSQL above if this instance should connect to an
                              existing database.
                            </p>
                          </div>
                        </div>

                        <div className="flex justify-end border-t border-neutral-200 pt-3 dark:border-neutral-800">
                          <button
                            type="button"
                            disabled={setupDbBusy !== null}
                            onClick={handleNextSetupStep}
                            className={primaryBtn}
                          >
                            <span>Continue to centre identity</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                        <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                          If this external PostgreSQL database already contains an administrator and
                          Huduma Centre records, connecting automatically skips centre setup and
                          opens Sign In for this replica instance. Empty databases are created if
                          missing and initialized with all migrations.
                        </p>

                        <Field
                          label="External PostgreSQL URL"
                          hint="Include the database name at the end (e.g. postgresql://user:pass@host:5432/huduma_hub)."
                        >
                          {(id) => (
                            <PasswordInput
                              id={id}
                              vis={setupDbUrlVis}
                              value={setupDbUrl}
                              onChange={(val) => {
                                setSetupDbUrl(val);
                                setSetupDbProbe(null);
                              }}
                              required={false}
                              mono
                              noun="connection URL"
                              autoComplete="off"
                              placeholder="postgresql://user:password@db.example.com:5432/huduma_hub"
                            />
                          )}
                        </Field>

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowEnvironmentImporter(true)}
                            className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                          >
                            Import full .env project configuration
                          </button>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="TLS / SSL mode">
                            {(id) => (
                              <select
                                id={id}
                                value={setupDbSslMode}
                                onChange={(e) => {
                                  setSetupDbSslMode(e.target.value as PgSslMode);
                                  setSetupDbProbe(null);
                                }}
                                className={inputCls}
                              >
                                <option value="auto">Auto (verify TLS on remote hosts)</option>
                                <option value="require">Require verified TLS</option>
                                <option value="no-verify">Allow self-signed TLS (no-verify)</option>
                                <option value="disable">Disable TLS (local / private VPC)</option>
                              </select>
                            )}
                          </Field>

                          <div className="flex items-end pb-2">
                            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                              <input
                                type="checkbox"
                                checked={setupDbAutoCreate}
                                onChange={(e) => setSetupDbAutoCreate(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600"
                              />
                              <span>
                                Create target database automatically if it does not exist on the
                                server
                              </span>
                            </label>
                          </div>
                        </div>

                        {bootstrap?.adminPasscodeRequired && (
                          <Field
                            label="Server setup passcode"
                            hint="Required before modifying server database configuration."
                          >
                            {(id) => (
                              <PasswordInput
                                id={id}
                                vis={adminPasscodeVis}
                                value={adminPasscode}
                                onChange={setAdminPasscode}
                                required={false}
                                placeholder="Enter ADMIN_PASSCODE"
                                noun="passcode"
                              />
                            )}
                          </Field>
                        )}

                        {setupDbProbe && (
                          <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-950">
                            <div className="font-semibold text-neutral-900 dark:text-white">
                              {setupDbProbe.databaseExists
                                ? `Database "${setupDbProbe.target.database}" is ready (${setupDbProbe.latencyMs}ms)`
                                : `Server reachable (${setupDbProbe.latencyMs}ms) · Database "${setupDbProbe.target.database}" will be created`}
                            </div>
                            <div className="mt-1 space-y-0.5 text-neutral-600 dark:text-neutral-400">
                              <div>
                                Host: {setupDbProbe.target.host}:{setupDbProbe.target.port} · SSL:{' '}
                                {setupDbProbe.target.sslMode}
                              </div>
                              {setupDbProbe.serverVersion && (
                                <div className="truncate">{setupDbProbe.serverVersion}</div>
                              )}
                              {!setupDbProbe.databaseExists && !setupDbProbe.canCreateDb && (
                                <div className="font-medium text-amber-700 dark:text-amber-400">
                                  Warning: this PostgreSQL user does not advertise CREATEDB
                                  privilege. Pre-create "{setupDbProbe.target.database}" if creation
                                  fails.
                                </div>
                              )}
                              {setupDbProbe.hasExistingAdmin && (
                                <div className="font-medium text-emerald-700 dark:text-emerald-400">
                                  Existing administrator found in PostgreSQL (
                                  {setupDbProbe.existingUsersCount} users). Connecting will attach
                                  this replica and open Sign In directly.
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {activeServerDriver === 'postgres' && !setupDbUrl.trim() && (
                          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                            PostgreSQL is currently connected ({bootstrap?.database?.target?.host}:
                            {bootstrap?.database?.target?.port}/
                            {bootstrap?.database?.target?.database}). Continue to set up a new
                            centre on it, or paste a different URL above.
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              disabled={setupDbBusy !== null || !setupDbUrl.trim() || !isOnline}
                              onClick={() => void handleTestSetupPostgres()}
                              className={outlineBtn}
                            >
                              <span>
                                {setupDbBusy === 'test'
                                  ? 'Testing connection…'
                                  : 'Test connection'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={setupDbBusy !== null || !setupDbUrl.trim() || !isOnline}
                              onClick={() => void handleConnectSetupPostgres()}
                              className={primaryBtn}
                            >
                              <span>
                                {setupDbBusy === 'connect'
                                  ? 'Connecting & migrating…'
                                  : 'Connect & run migrations'}
                              </span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </div>

                          {activeServerDriver === 'postgres' && (
                            <button
                              type="button"
                              disabled={setupDbBusy !== null}
                              onClick={handleNextSetupStep}
                              className={primaryBtn}
                            >
                              <span>Continue to centre identity</span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {effectiveSetupStep === 2 && (
                  <motion.div key="setup-step-2" {...stepAnim} className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                        <span className="text-red-600 dark:text-red-400">02.</span> Centre identity &amp; location
                      </h2>
                      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                        Pick your Huduma Centre location first — the official centre name fills in automatically and can be adjusted if needed.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Huduma Centre location (Kenya)" className="sm:col-span-2">
                        {(id) => (
                          <HudumaCentreSelect
                            id={id}
                            required
                            value={centerLocation}
                            onChange={handleLocationPicked}
                            placeholder="Search 61 Huduma Centres in Kenya..."
                          />
                        )}
                      </Field>
                      <Field
                        label="Huduma Centre name"
                        hint={centerLocation ? 'Automatically populated from your picked location.' : 'Pick a Huduma Centre location above first.'}
                        className="sm:col-span-2"
                      >
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            value={appName}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              if (nextName.trim().toLowerCase() !== appName.trim().toLowerCase()) {
                                clearAutoFilledSetupFields();
                              }
                              appNameEditedRef.current = Boolean(nextName.trim());
                              setAppName(nextName);
                            }}
                            placeholder={centerLocation ? `Huduma Centre — ${centerLocation}` : 'Pick a location above first'}
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <Field label="Official support email">
                        {(id) => (
                          <input
                            id={id}
                            type="email"
                            required
                            value={supportEmail}
                            onChange={(e) => {
                              supportEmailTouchedRef.current = true;
                              delete autoFilledSetupRef.current.email;
                              setSupportEmail(e.target.value);
                            }}
                            placeholder="support@hudumacentre.go.ke"
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <Field label="Support phone number (Kenyan or 4-digit)">
                        {(id) => (
                          <input
                            id={id}
                            type="tel"
                            required
                            value={supportPhone}
                            onChange={(e) => {
                              supportPhoneTouchedRef.current = true;
                              delete autoFilledSetupRef.current.phone;
                              setSupportPhone(e.target.value);
                            }}
                            placeholder="+254 712 345 678 or 1919"
                            className={inputCls}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button type="button" onClick={() => goToStep(1)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <button type="button" onClick={handleNextSetupStep} className={primaryBtn}>
                        <span>Continue to centre emblem</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {effectiveSetupStep === 3 && (
                  <motion.div key="setup-step-3" {...stepAnim} className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-black dark:text-white" style={{textWrap: 'balance'}}>
                        <span className="text-red-600 dark:text-red-400">03.</span> Huduma Centre emblem
                      </h2>
                      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                        Upload the official emblem for your Huduma Centre. It appears on the public
                        centre page, #general lobby, Admin Console, and printable QR posters.
                      </p>
                    </div>

                    <div className="flex items-center gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                      <CentreLogo
                        logoUrl={appLogoPreview}
                        centerName={appName || 'Huduma Centre'}
                        size="lg"
                        framed
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          {appLogoPreview ? 'Live emblem preview' : 'Default Huduma crest preview'}
                        </div>
                        <div className="mt-0.5 truncate text-base font-bold text-black dark:text-white">
                          {appName || 'Huduma Centre'}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-neutral-600 dark:text-neutral-400">
                          {[centerLocation, supportEmail, supportPhone].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>

                    <ImagePickerDropzone
                      label="Huduma Centre emblem (optional, PNG, JPG, WEBP, SVG, ICO up to 5 MB)"
                      file={appLogoFile}
                      previewUrl={appLogoPreview}
                      previewAlt={`${appName || 'Huduma Centre'} emblem preview`}
                      emptyTitle="Choose a Huduma Centre emblem"
                      emptyDescription="Drag & drop an image, paste, or click to browse. Leave blank to use the default Huduma Centre crest."
                      filledDescription="Click, paste, or drag & drop a new image to replace, or remove to use the default crest."
                      onSelectFile={handleFilePreview}
                      onRemove={handleRemoveLogo}
                      onError={(msg) => fail(msg, 'Emblem upload')}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button type="button" onClick={() => goToStep(2)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <div className="flex items-center gap-2.5">
                        {!appLogoFile && (
                          <button type="button" onClick={() => goToStep(4)} className={outlineBtn}>
                            <span>Skip for now</span>
                          </button>
                        )}
                        <button type="button" onClick={handleNextSetupStep} className={primaryBtn}>
                          <span>Continue to admin account</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {effectiveSetupStep === 4 && (
                  <motion.div key="setup-step-4" {...stepAnim} className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                        <span className="text-red-600 dark:text-red-400">04.</span> Primary administrator account
                      </h2>
                      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                        Create your administrator login to launch the hub and manage departments (
                        {(bootstrap?.database?.driver ?? 'sqlite') === 'postgres'
                          ? `PostgreSQL · ${bootstrap?.database?.target?.database || 'connected'}`
                          : 'Built-in SQLite'}
                        ).
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Full name">
                        {(id) => <input id={id} type="text" required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Administrator full name" className={inputCls} />}
                      </Field>
                      <Field label="Email address">
                        {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@hudumacentre.go.ke" className={inputCls} />}
                      </Field>
                      <Field label="Phone number">
                        {(id) => <input id={id} type="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+254 712 345 678" className={inputCls} />}
                      </Field>
                      <Field label="National ID" hint="7–8 digit ID or 9-digit Maisha Namba">
                        {(id) => <input id={id} type="text" inputMode="numeric" required value={nationalId} onChange={(e) => setNationalId(e.target.value)} placeholder="e.g. 34567890" className={inputCls} />}
                      </Field>
                      <Field label="Recovery email (optional)" className="sm:col-span-2">
                        {(id) => <input id={id} type="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder="backup-admin@agency.go.ke" className={inputCls} />}
                      </Field>
                      <Field label="Password">
                        {(id) => <PasswordInput id={id} vis={passwordVis} value={password} onChange={setPassword} placeholder="Strong password (8+ characters)" autoComplete="new-password" />}
                      </Field>
                      <Field label="Confirm password">
                        {(id) => <PasswordInput id={id} vis={confirmPasswordVis} value={confirmPassword} onChange={setConfirmPassword} placeholder="Re-enter password" autoComplete="new-password" />}
                      </Field>

                      {password && (
                        <div className="sm:col-span-2">
                          <PasswordStrengthHints password={password} confirmPassword={confirmPassword} />
                        </div>
                      )}

                      <Field
                        label="Quick-login passcode (optional)"
                        hint="4–12 letters or digits. Lets you sign in fast with your email, phone, or ID."
                        className="sm:col-span-2"
                      >
                        {(id) => <PasswordInput id={id} vis={quickPasscodeVis} value={quickPasscode} onChange={setQuickPasscode} required={false} minLength={4} maxLength={12} mono noun="passcode" autoComplete="off" placeholder="e.g. 2580" />}
                      </Field>

                      {bootstrap?.adminPasscodeRequired && (
                        <Field label="Server setup passcode" className="sm:col-span-2">
                          {(id) => <PasswordInput id={id} vis={adminPasscodeVis} value={adminPasscode} onChange={setAdminPasscode} placeholder="Enter ADMIN_PASSCODE" noun="passcode" />}
                        </Field>
                      )}
                    </div>

                    <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />

                    <div className="flex items-center justify-between pt-2">
                      <button type="button" onClick={() => goToStep(3)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <button type="submit" disabled={submitting || !isOnline} className={`${primaryBtn} py-3`}>
                        <span>{submitting ? 'Launching service hub…' : 'Complete setup & launch'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.form>
          ) : emailVerificationChallenge ? (
            <motion.form
              key="email-verification-challenge"
              {...pageAnim}
              onSubmit={(e) => void handleVerifyEmailLoginSubmit(e)}
              className="space-y-5"
            >
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <Mail className="h-3.5 w-3.5" aria-hidden />
                  <span>Email verification required</span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white" style={{textWrap: 'balance'}}>
                  Verify your email to sign in
                </h1>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  Enter the 6-digit confirmation code sent to{' '}
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {emailVerificationChallenge.emailMasked || 'your account email'}
                  </span>
                  .
                </p>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                <Field
                  label="6-digit verification code"
                  labelAside={
                    <button
                      type="button"
                      disabled={submitting || emailVerifyResendCooldown > 0 || !isOnline}
                      onClick={() => void handleResendEmailVerification()}
                      className="text-xs font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                    >
                      {submitting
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
                  Verification codes expire in 10 minutes. Check your spam folder if needed.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || emailVerificationCode.trim().length !== 6 || !isOnline}
                className={`${primaryBtn} w-full py-3`}
              >
                <span>{submitting ? 'Verifying…' : 'Verify email & sign in'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.form>
          ) : email2faChallenge ? (
            <motion.form
              key="email-2fa-challenge"
              {...pageAnim}
              onSubmit={(e) => void handleVerifyEmail2faSubmit(e)}
              className="space-y-5"
            >
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                  <Mail className="h-3.5 w-3.5" aria-hidden />
                  <span>Two-factor email verification</span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white" style={{textWrap: 'balance'}}>
                  Enter verification code
                </h1>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  {email2faChallenge.userName ? `${email2faChallenge.userName}, your` : 'Your'}{' '}
                  {email2faChallenge.authMethod === 'passcode' ? 'passcode' : 'password'} matched.
                  Enter the 6-digit code sent to{' '}
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {email2faChallenge.emailMasked || 'your email'}
                  </span>
                  .
                </p>
              </div>

              <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                {email2faUseRecovery ? (
                  <Field label="Single-use backup recovery code">
                    {(id) => (
                      <input
                        id={id}
                        type="text"
                        required
                        autoComplete="off"
                        value={email2faRecoveryCode}
                        onChange={(e) => setEmail2faRecoveryCode(e.target.value.toUpperCase())}
                        placeholder="HC-XXXX-XXXX"
                        className={`${inputCls} font-mono tracking-wider`}
                      />
                    )}
                  </Field>
                ) : (
                  <Field
                    label="6-digit email verification code"
                    labelAside={
                      <button
                        type="button"
                        disabled={submitting || email2faResendCooldown > 0 || !isOnline}
                        onClick={() => void handleResendEmail2fa()}
                        className="text-xs font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                      >
                        {submitting
                          ? 'Sending…'
                          : email2faResendCooldown > 0
                            ? `Resend in ${email2faResendCooldown}s`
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
                        value={email2faCode}
                        onChange={(e) => setEmail2faCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 482910"
                        className={`${inputCls} font-mono tracking-widest`}
                      />
                    )}
                  </Field>
                )}

                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail2faUseRecovery((prev) => !prev);
                      setError(null);
                    }}
                    className="font-semibold text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                  >
                    {email2faUseRecovery
                      ? 'Use 6-digit email code instead'
                      : 'Use a backup recovery code'}
                  </button>
                  <span className="text-neutral-500 dark:text-neutral-400">Expires in 10 min</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  !isOnline ||
                  (email2faUseRecovery
                    ? !email2faRecoveryCode.trim()
                    : email2faCode.trim().length !== 6)
                }
                className={`${primaryBtn} w-full py-3`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{submitting ? 'Verifying…' : 'Verify & sign in'}</span>
              </button>
            </motion.form>
          ) : face2faChallenge ? (
            <motion.div key="face-2fa-challenge" {...pageAnim} className="space-y-5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                  <span>Two-factor face verification</span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white" style={{textWrap: 'balance'}}>
                  Verify your face to continue
                </h1>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  {face2faChallenge.userName ? `${face2faChallenge.userName}, your` : 'Your'}{' '}
                  {face2faChallenge.authMethod === 'passcode' ? 'passcode' : 'password'} matched.
                  Complete a quick live face check to finish signing in.
                </p>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
                Two-factor face verification is enabled on this account in Settings. Capture a live
                frame matching your enrolled reference photo to proceed.
              </div>

              <button
                type="button"
                disabled={submitting || !isOnline}
                onClick={() =>
                  launchLoginFaceCapture(
                    'face_2fa',
                    loginMethod === 'passcode' ? clientIdentifier : passwordIdentifier,
                  )
                }
                className={`${primaryBtn} w-full py-3`}
              >
                <ScanFace className="h-4 w-4" />
                <span>Open camera &amp; verify face</span>
              </button>
            </motion.div>
          ) : deviceChallenge ? (
            <motion.div key="device-challenge" {...pageAnim} className="space-y-5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <Smartphone className="h-3.5 w-3.5" aria-hidden />
                  <span>Single-device protection</span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-white" style={{textWrap: 'balance'}}>
                  Verify &amp; link this device
                </h1>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  {deviceChallenge.reason === 'active_other_device'
                    ? 'Accounts can stay signed in on one device at a time. Verifying below signs out the previous device and links this one.'
                    : 'Verify your identity once to trust this browser and complete sign-in.'}
                </p>
              </div>

              <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-900 dark:text-white">This device</span>
                  <span className="text-neutral-600 dark:text-neutral-300">
                    {deviceChallenge.currentDevice.deviceName}
                  </span>
                </div>
                {deviceChallenge.activeDevice && (
                  <div className="flex items-start justify-between gap-2 border-t border-neutral-200 pt-2.5 dark:border-neutral-800">
                    <span className="font-semibold text-amber-800 dark:text-amber-300">
                      Currently signed in elsewhere
                    </span>
                    <span className="text-right text-neutral-600 dark:text-neutral-300">
                      {deviceChallenge.activeDevice.deviceName}
                      {deviceChallenge.activeDevice.ipAddress
                        ? ` · ${deviceChallenge.activeDevice.ipAddress}`
                        : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {deviceChallenge.availableMethods.map((method) => {
                  const active = (selectedChallengeMethod ?? deviceChallenge.availableMethods[0]) === method;
                  const label =
                    method === 'face_confirm'
                      ? 'Confirm switch'
                      : method === 'face'
                        ? 'Face verification'
                        : method === 'password'
                          ? 'Password'
                          : method === 'passcode'
                            ? 'Passcode'
                            : method === 'email_code'
                              ? 'Email code'
                              : 'Recovery code';
                  return (
                    <button
                      key={method}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedChallengeMethod(method);
                        resetFeedback();
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {(() => {
                const activeMethod =
                  selectedChallengeMethod ?? deviceChallenge.availableMethods[0];
                if (activeMethod === 'face_confirm') {
                  return (
                    <div className="space-y-4">
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        Your live face verification just succeeded. Approve switching your active session to this device.
                      </p>
                      <button
                        type="button"
                        disabled={submitting || !isOnline}
                        onClick={() => void handleDeviceChallengeSubmit('face_confirm')}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          {submitting ? 'Linking device…' : 'Approve transfer & link this device'}
                        </span>
                      </button>
                    </div>
                  );
                }
                if (activeMethod === 'face') {
                  return (
                    <div className="space-y-4">
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        Capture a live portrait to confirm it’s you, disconnect the other device, and link this browser.
                      </p>
                      <button
                        type="button"
                        disabled={submitting || !isOnline}
                        onClick={() => launchLoginFaceCapture('device_challenge')}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <ScanFace className="h-4 w-4" />
                        <span>Verify face &amp; link device</span>
                      </button>
                    </div>
                  );
                }
                if (activeMethod === 'password') {
                  return (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleDeviceChallengeSubmit('password').catch(() => {});
                      }}
                      className="space-y-4"
                    >
                      <Field label="Account password">
                        {(id) => (
                          <PasswordInput
                            id={id}
                            vis={challengePasswordVis}
                            value={challengePassword}
                            onChange={setChallengePassword}
                            placeholder="Confirm your password"
                            autoComplete="current-password"
                          />
                        )}
                      </Field>
                      <button
                        type="submit"
                        disabled={submitting || !challengePassword || !isOnline}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <span>{submitting ? 'Verifying…' : 'Verify & link device'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  );
                }
                if (activeMethod === 'passcode') {
                  return (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleDeviceChallengeSubmit('passcode').catch(() => {});
                      }}
                      className="space-y-4"
                    >
                      <Field label="Quick-login passcode">
                        {(id) => (
                          <PasswordInput
                            id={id}
                            vis={challengePasscodeVis}
                            value={challengePasscode}
                            onChange={setChallengePasscode}
                            minLength={4}
                            maxLength={12}
                            mono
                            noun="passcode"
                            placeholder="4–12 character passcode"
                            autoComplete="off"
                          />
                        )}
                      </Field>
                      <button
                        type="submit"
                        disabled={submitting || !challengePasscode || !isOnline}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <span>{submitting ? 'Verifying…' : 'Verify & link device'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  );
                }
                if (activeMethod === 'email_code') {
                  return (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleDeviceChallengeSubmit('email_code').catch(() => {});
                      }}
                      className="space-y-4"
                    >
                      <Field
                        label="6-digit email verification code"
                        labelAside={
                          <button
                            type="button"
                            onClick={() => void handleSendChallengeEmailCode()}
                            disabled={submitting || !isOnline}
                            className="text-xs font-medium text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                          >
                            {challengeEmailSent ? 'Resend code' : 'Send code to email'}
                          </button>
                        }
                      >
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={challengeEmailCode}
                            onChange={(e) => setChallengeEmailCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="6-digit code"
                            className={`${inputCls} font-mono tracking-widest`}
                          />
                        )}
                      </Field>
                      <button
                        type="submit"
                        disabled={submitting || challengeEmailCode.length !== 6 || !isOnline}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <span>{submitting ? 'Verifying…' : 'Verify code & link device'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  );
                }
                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleDeviceChallengeSubmit('recovery_code').catch(() => {});
                    }}
                    className="space-y-4"
                  >
                    <Field label="Single-use backup recovery code">
                      {(id) => (
                        <input
                          id={id}
                          type="text"
                          required
                          autoComplete="off"
                          value={challengeRecoveryCode}
                          onChange={(e) => setChallengeRecoveryCode(e.target.value.toUpperCase())}
                          placeholder="HC-XXXX-XXXX"
                          className={`${inputCls} font-mono tracking-wider`}
                        />
                      )}
                    </Field>
                    <button
                      type="submit"
                      disabled={submitting || !challengeRecoveryCode.trim() || !isOnline}
                      className={`${primaryBtn} w-full py-3`}
                    >
                      <span>{submitting ? 'Verifying…' : 'Verify code & link device'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>
                );
              })()}
            </motion.div>
          ) : (
            <motion.div key="login" {...pageAnim} className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
                  {loginMethod === 'forgot'
                    ? 'Account recovery'
                    : loginMethod === 'unlock'
                      ? 'Unlock account'
                      : 'Sign in'}
                </h1>
                <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                  {loginMethod === 'forgot'
                    ? `Reset your password using ${[
                        faceAuthEnabled ? 'your enrolled face verification' : null,
                        emailSupported ? 'your recovery email' : null,
                        'a backup recovery code',
                      ]
                        .filter(Boolean)
                        .join(', ')
                        .replace(/, ([^,]*)$/, ', or $1')}.`
                    : loginMethod === 'unlock'
                      ? faceAuthEnabled
                        ? 'Restore access after a security lock using live face verification or a single-use backup recovery code.'
                        : 'Restore access after a security lock using a single-use backup recovery code.'
                      : 'Access your citizen portal, department desk, or administrator console.'}
                </p>
              </div>

              {loginMethod !== 'forgot' && loginMethod !== 'unlock' && (
                <SegmentedTabs
                  layoutId="login-method-pill"
                  pillClass="bg-red-600"
                  value={loginMethod}
                  onChange={(v) => {
                    setLoginMethod(v as LoginMethod);
                    resetFeedback();
                  }}
                  options={[
                    {value: 'password', label: 'Password'},
                    {value: 'passcode', label: 'Passcode', icon: <KeyRound className="h-3.5 w-3.5" />},
                    ...(faceAuthEnabled
                      ? [{value: 'face', label: 'Face', icon: <ScanFace className="h-3.5 w-3.5" />}]
                      : []),
                  ]}
                />
              )}

              {loginMethod === 'unlock' ? (
                <form onSubmit={(e) => void handleUnlockWithRecoveryCode(e)} className="space-y-5">
                  {faceAuthEnabled && (
                    <SegmentedTabs
                      layoutId="unlock-method-pill"
                      pillClass="bg-neutral-900 dark:bg-neutral-700"
                      value={unlockMethod}
                      disabled={submitting}
                      onChange={(v) => {
                        setUnlockMethod(v as 'face' | 'recovery_code');
                        setError(null);
                      }}
                      options={[
                        {value: 'face', label: 'Face verification', icon: <ScanFace className="h-3.5 w-3.5" />},
                        {value: 'recovery_code', label: 'Recovery code', icon: <KeyRound className="h-3.5 w-3.5" />},
                      ]}
                    />
                  )}

                  <Field label="Email, phone number, or National ID">
                    {(id) => (
                      <input
                        id={id}
                        type="text"
                        required
                        autoComplete="username"
                        value={unlockIdentifier}
                        onChange={(e) => setUnlockIdentifier(e.target.value)}
                        placeholder="name@example.com, +254712345678, or ID"
                        className={inputCls}
                      />
                    )}
                  </Field>

                  {unlockMethod === 'face' && faceAuthEnabled ? (
                    <button
                      type="button"
                      disabled={submitting || !unlockIdentifier.trim() || !isOnline}
                      onClick={() => void openFaceCaptureAfterCheck('unlock', unlockIdentifier)}
                      className={`${primaryBtn} w-full py-3`}
                    >
                      <ScanFace className="h-4 w-4" />
                      <span>{submitting ? 'Checking account…' : 'Verify face & unlock account'}</span>
                    </button>
                  ) : (
                    <>
                      <Field label="Single-use backup recovery code">
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            autoComplete="off"
                            value={unlockRecoveryCode}
                            onChange={(e) => setUnlockRecoveryCode(e.target.value.toUpperCase())}
                            placeholder="HC-XXXX-XXXX"
                            className={`${inputCls} font-mono tracking-wider`}
                          />
                        )}
                      </Field>
                      <button
                        type="submit"
                        disabled={submitting || !unlockIdentifier.trim() || !unlockRecoveryCode.trim() || !isOnline}
                        className={`${primaryBtn} w-full py-3`}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>{submitting ? 'Unlocking…' : 'Verify code & unlock account'}</span>
                      </button>
                    </>
                  )}
                </form>
              ) : loginMethod === 'forgot' ? (
                <div className="space-y-5">
                  {emailSupported || faceAuthEnabled ? (
                    <SegmentedTabs
                      layoutId="recovery-method-pill"
                      pillClass="bg-neutral-900 dark:bg-neutral-700"
                      value={recoveryMethod}
                      disabled={submitting}
                      onChange={(v) => {
                        setRecoveryMethod(v as RecoveryMethod);
                        resetFeedback();
                      }}
                      options={[
                        ...(emailSupported
                          ? [{value: 'email', label: 'Recovery email', icon: <Mail className="h-3.5 w-3.5" />}]
                          : []),
                        {value: 'code', label: 'Recovery code', icon: <KeyRound className="h-3.5 w-3.5" />},
                        ...(faceAuthEnabled
                          ? [{value: 'face', label: 'Face verify', icon: <ScanFace className="h-3.5 w-3.5" />}]
                          : []),
                      ]}
                    />
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                      <span>Use one of the backup recovery codes saved when your account was created.</span>
                    </div>
                  )}

                  {recoveryMethod !== 'face' && (
                    <nav aria-label="Recovery progress">
                      <ol className="grid grid-cols-3 gap-2">
                        {RECOVERY_STEPS.map(({step, label}) => (
                          <li key={step}>
                            <button
                              type="button"
                              disabled={step === recoveryStep || step > reachableStep || submitting}
                              onClick={() => goToRecoveryStep(step)}
                              aria-current={step === recoveryStep ? 'step' : undefined}
                              className="group w-full text-left enabled:cursor-pointer disabled:cursor-default"
                            >
                              <span
                                className={`block h-1.5 rounded-full transition-colors ${
                                  step === recoveryStep
                                    ? 'bg-red-600'
                                    : step < recoveryStep || step <= reachableStep
                                      ? 'bg-red-200 group-enabled:group-hover:bg-red-300 dark:bg-red-900 dark:group-enabled:group-hover:bg-red-800'
                                      : 'bg-neutral-200 dark:bg-neutral-800'
                                }`}
                              />
                              <span
                                className={`mt-1.5 block text-xs font-medium ${
                                  step === recoveryStep ? 'text-neutral-900 dark:text-white' : 'text-neutral-500 dark:text-neutral-400'
                                }`}
                              >
                                {step}. {label}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ol>
                    </nav>
                  )}

                  <form onSubmit={(e) => void handleRecoverySubmit(e)}>
                    <AnimatePresence key={recoveryMethod} mode="wait" initial={false}>
                      {recoveryStep === 1 && recoveryMethod === 'face' && (
                        <motion.div key="recovery-face-step-1" {...stepAnim} className="space-y-4">
                          <Field label="Email, phone number, or National ID">
                            {(id) => (
                              <input
                                id={id}
                                type="text"
                                required
                                autoComplete="username"
                                value={faceRecoveryIdentifier}
                                onChange={(e) => {
                                  setFaceRecoveryIdentifier(e.target.value);
                                  setFaceRecoveryToken('');
                                }}
                                placeholder="name@example.com, +254712345678, or ID"
                                className={inputCls}
                              />
                            )}
                          </Field>
                          <button
                            type="submit"
                            disabled={submitting || !faceRecoveryIdentifier.trim() || !isOnline}
                            className={`${primaryBtn} w-full`}
                          >
                            <ScanFace className="h-4 w-4" />
                            <span>{submitting ? 'Checking account…' : 'Scan face to verify identity'}</span>
                          </button>
                        </motion.div>
                      )}

                      {recoveryStep === 1 && recoveryMethod !== 'face' && (
                        <motion.div key="recovery-step-1" {...stepAnim} className="space-y-4">
                          <Field label="Account login email">
                            {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => handleRecoveryEmailChange(e.target.value)} placeholder="your@email.com" className={inputCls} />}
                          </Field>
                          <button
                            type="submit"
                            disabled={
                              submitting ||
                              (recoveryMethod === 'email' && !recoveryEmailSent && !isOnline)
                            }
                            className={`${primaryBtn} w-full`}
                          >
                            <span>
                              {recoveryMethod === 'code' || recoveryEmailSent
                                ? 'Continue'
                                : submitting
                                  ? 'Sending code…'
                                  : 'Send 6-digit reset code'}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                          {recoveryMethod === 'email' && !recoveryEmailSent && (
                            <button
                              type="button"
                              onClick={handleUseExistingCode}
                              disabled={submitting}
                              className="block w-full text-center text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                            >
                              I already have a code
                            </button>
                          )}
                        </motion.div>
                      )}

                      {recoveryStep === 2 && recoveryMethod !== 'face' && (
                        <motion.div key="recovery-step-2" {...stepAnim} className="space-y-4">
                          <p className="text-sm text-neutral-600 dark:text-neutral-400">
                            {recoveryMethod === 'email'
                              ? 'Enter the 6-digit email code for '
                              : 'Enter one of your saved backup codes for '}
                            <span className="font-semibold text-neutral-900 dark:text-white">{email}</span>.
                          </p>
                          {recoveryMethod === 'email' ? (
                            <Field
                              label="6-digit email reset code"
                              labelAside={
                                <button
                                  type="button"
                                  onClick={() => void sendResetCode()}
                                  disabled={submitting || !isOnline}
                                  className="text-xs font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                                >
                                  {submitting ? 'Sending…' : recoveryEmailSent ? 'Resend code' : 'Send a code'}
                                </button>
                              }
                            >
                              {(id) => <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={emailResetCode} onChange={(e) => setEmailResetCode(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 482910" className={`${inputCls} font-mono tracking-widest`} />}
                            </Field>
                          ) : (
                            <Field label="Single-use recovery code">
                              {(id) => <input id={id} type="text" required autoComplete="off" value={recoveryBackupCode} onChange={(e) => setRecoveryBackupCode(e.target.value.toUpperCase())} placeholder="HC-XXXX-XXXX" className={`${inputCls} font-mono tracking-wider`} />}
                            </Field>
                          )}
                          <div className="flex items-center justify-between gap-3">
                            <button type="button" onClick={() => goToRecoveryStep(1)} disabled={submitting} className={outlineBtn}>
                              <ArrowLeft className="h-4 w-4" />
                              <span>Back</span>
                            </button>
                            <button type="submit" disabled={submitting} className={primaryBtn}>
                              <span>Continue</span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </div>
                        </motion.div>
                      )}

                      {recoveryStep === 3 && (
                        <motion.div key="recovery-step-3" {...stepAnim} className="space-y-4">
                          <p className="text-sm text-neutral-600 dark:text-neutral-400">
                            Choose a new password for{' '}
                            <span className="font-semibold text-neutral-900 dark:text-white">
                              {email || faceRecoveryIdentifier}
                            </span>
                            . Any security lock will also be cleared.
                          </p>
                          {resetPasswordFields}
                          <div className="flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                if (recoveryMethod === 'face') {
                                  setFaceRecoveryToken('');
                                  setFaceStepRaw('1');
                                } else {
                                  goToRecoveryStep(2);
                                }
                              }}
                              disabled={submitting}
                              className={outlineBtn}
                            >
                              <ArrowLeft className="h-4 w-4" />
                              <span>Back</span>
                            </button>
                            <button type="submit" disabled={submitting || !isOnline} className={primaryBtn}>
                              <span>{submitting ? 'Updating password…' : 'Reset password'}</span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </form>
                </div>
              ) : (
                <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-5">
                  {loginMethod === 'face' ? (
                    <>
                      <Field label="Email, phone number, or National ID">
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            autoComplete="username"
                            value={clientIdentifier}
                            onChange={(e) => setClientIdentifier(e.target.value)}
                            placeholder="name@example.com, +254712345678, or ID"
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Uses your enrolled face reference photo for live sign-in verification.
                      </p>
                    </>
                  ) : loginMethod === 'passcode' ? (
                    <>
                      <Field label="Email, phone number, or National ID">
                        {(id) => <input id={id} type="text" required autoComplete="username" value={clientIdentifier} onChange={(e) => setClientIdentifier(e.target.value)} placeholder="name@example.com, +254712345678, or ID" className={inputCls} />}
                      </Field>
                      <Field label="Quick-login passcode">
                        {(id) => <PasswordInput id={id} vis={loginPasscodeVis} value={loginPasscodeInput} onChange={setLoginPasscodeInput} placeholder="4–12 character passcode" minLength={4} maxLength={12} mono noun="passcode" autoComplete="off" />}
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field
                        label="Email, phone number, or National ID"
                        hint="Use your registered email, Kenyan phone number, or National ID / Maisha Namba"
                      >
                        {(id) => (
                          <input
                            id={id}
                            type="text"
                            required
                            autoComplete="username"
                            value={passwordIdentifier}
                            onChange={(e) => setPasswordIdentifier(e.target.value)}
                            placeholder="you@example.com, 0712345678, or 12345678"
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <Field
                        label="Password"
                        labelAside={
                          <button
                            type="button"
                            onClick={() => {
                              if (!email.trim() && /^\S+@\S+$/.test(passwordIdentifier.trim())) {
                                setEmail(passwordIdentifier.trim());
                              }
                              setLoginMethod('forgot');
                              resetFeedback();
                            }}
                            className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                          >
                            Forgot password?
                          </button>
                        }
                      >
                        {(id) => <PasswordInput id={id} vis={passwordVis} value={password} onChange={setPassword} placeholder="Enter your password" autoComplete="current-password" />}
                      </Field>
                    </>
                  )}

                  <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />

                  <motion.button
                    type="submit"
                    whileHover={{y: -1}}
                    whileTap={{scale: 0.98}}
                    transition={FAST_TRANSITION}
                    disabled={submitting || !isOnline}
                    className={`${primaryBtn} w-full py-3`}
                  >
                    {loginMethod === 'face' ? (
                      <>
                        <ScanFace className="h-4 w-4" />
                        <span>{submitting ? 'Checking account…' : 'Verify face & sign in'}</span>
                      </>
                    ) : (
                      <>
                        <span>
                          {submitting
                            ? 'Signing in…'
                            : loginMethod === 'passcode'
                              ? 'Sign in with passcode'
                              : 'Sign in'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </motion.button>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <div>
                      New here?{' '}
                      <Link
                        to="/register"
                        search={{mode: 'citizen', ...(searchParams?.join ? {join: searchParams.join} : {})}}
                        className="font-semibold text-black hover:underline dark:text-white"
                      >
                        Register as a citizen
                      </Link>
                      {!deptSignupDisabled && (
                        <>
                          {' '}
                          or{' '}
                          <Link to="/register" search={{mode: 'department'}} className="font-semibold text-black hover:underline dark:text-white">
                            register a department
                          </Link>
                        </>
                      )}
                      .
                    </div>
                    <button
                      type="button"
                      onClick={() => openUnlockView()}
                      className="inline-flex items-center gap-1 font-medium text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
                    >
                      <Lock className="h-3 w-3" />
                      <span>Unlock account</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};