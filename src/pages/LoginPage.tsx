import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, Navigate, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Mail,
  QrCode,
  ShieldAlert,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useId, useRef, useState} from 'react';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {KENYA_HUDUMA_CENTRES} from '../data/hudumaCentres.ts';
import {api, setAuthToken, type BootstrapStatus, type UserProfile} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {bannerReveal, FAST_TRANSITION, SPRING_SNAPPY} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone} from '../lib/phone.ts';
import {usePersistedInput, usePasswordVisibility} from '../lib/usePersistedInput.ts';

type LoginMethod = 'password' | 'passcode' | 'forgot';
type RecoveryMethod = 'email' | 'code';
type SetupStep = 1 | 2 | 3;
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

type Vis = ReturnType<typeof usePasswordVisibility>;

const Field: React.FC<{
  label: string;
  hint?: string;
  className?: string;
  labelAside?: React.ReactNode;
  children: (id: string) => React.ReactNode;
}> = ({label, hint, className, labelAside, children}) => {
  const id = useId();
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {label}
        </label>
        {labelAside}
      </div>
      {children(id)}
      {hint && <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
};

const PasswordInput: React.FC<{
  id: string;
  vis: Vis;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  mono?: boolean;
  minLength?: number;
  maxLength?: number;
  noun?: string;
}> = ({id, vis, value, onChange, placeholder, autoComplete, mono, minLength, maxLength, noun = 'password'}) => (
  <div className="relative">
    <input
      id={id}
      type={vis.type}
      required
      value={value}
      minLength={minLength}
      maxLength={maxLength}
      autoComplete={autoComplete}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`${inputCls} pr-11 ${mono ? 'font-mono tracking-widest' : ''}`}
    />
    <button
      type="button"
      onClick={vis.toggle}
      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
      aria-label={vis.visible ? `Hide ${noun}` : `Show ${noun}`}
    >
      {vis.visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  </div>
);

const TermsCheckbox: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  verb: string;
}> = ({checked, onChange, verb}) => (
  <label className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
    <input
      type="checkbox"
      required
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600 dark:border-neutral-700"
    />
    <span>
      I {verb} the{' '}
      <Link to="/terms" className="font-semibold text-red-600 hover:underline dark:text-red-400">
        Terms &amp; Conditions
      </Link>{' '}
      and{' '}
      <Link to="/privacy" className="font-semibold text-red-600 hover:underline dark:text-red-400">
        Privacy Policy
      </Link>
      .
    </span>
  </label>
);

const SegmentedTabs: React.FC<{
  layoutId: string;
  pillClass: string;
  value: string;
  onChange: (v: string) => void;
  options: {value: string; label: string; icon?: React.ReactNode}[];
  disabled?: boolean;
}> = ({layoutId, pillClass, value, onChange, options, disabled}) => (
  <div role="tablist" className="flex w-full rounded-lg border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-neutral-900">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        role="tab"
        aria-selected={value === o.value}
        disabled={disabled}
        onClick={() => onChange(o.value)}
        className={`relative inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
          value === o.value ? 'text-white' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
        }`}
      >
        {value === o.value && (
          <motion.span
            layoutId={layoutId}
            transition={SPRING_SNAPPY}
            className={`absolute inset-0 rounded-md ${pillClass}`}
          />
        )}
        {o.icon && <span className="relative z-10">{o.icon}</span>}
        <span className="relative z-10">{o.label}</span>
      </button>
    ))}
  </div>
);

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {
    mode?: string;
    join?: string;
    pendingDept?: string;
    returnTo?: string;
  };
  const {user, isOnline, emailSupported, signInWithSession} = useHuduma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const isFirstRunSetupEarly = Boolean(bootstrap && !bootstrap.hasAdmin);
  const backNav = useGoBack(
    isFirstRunSetupEarly ? '/info' : '/centre',
    isFirstRunSetupEarly ? 'About System' : bootstrap?.branding?.centerName || 'home',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
    },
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
  const [recoveryEmailSentRaw, setRecoveryEmailSentRaw] = usePersistedInput('', {
    storageKey: 'login-recoveryEmailSent',
  });
  const [acceptedTermsRaw, setAcceptedTermsRaw] = usePersistedInput('', {
    storageKey: 'login-acceptedTerms',
  });

  const loginMethod: LoginMethod = (['password', 'passcode', 'forgot'] as const).includes(
    loginMethodRaw as LoginMethod,
  )
    ? (loginMethodRaw as LoginMethod)
    : 'password';
  const recoveryMethod: RecoveryMethod =
    emailSupported && recoveryMethodRaw === 'email' ? 'email' : 'code';
  const setupStep: SetupStep = setupStepRaw === '2' ? 2 : setupStepRaw === '3' ? 3 : 1;
  const recoveryEmailSent = recoveryEmailSentRaw === '1';
  const acceptedTerms = acceptedTermsRaw === '1';

  const setLoginMethod = (m: LoginMethod) => setLoginMethodRaw(m);
  const setRecoveryMethod = (m: RecoveryMethod) =>
    setRecoveryMethodRaw(!emailSupported && m === 'email' ? 'code' : m);
  const setSetupStep = (s: SetupStep) => setSetupStepRaw(String(s));
  const setRecoveryStep = (s: RecoveryStep) =>
    (recoveryMethod === 'email' ? setEmailStepRaw : setCodeStepRaw)(String(s));
  const resetRecoverySteps = () => {
    setEmailStepRaw('1');
    setCodeStepRaw('1');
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
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const skipAutoRedirectRef = useRef(false);
  const [highestSetupStep, setHighestSetupStep] = useState<SetupStep>(setupStep);
  const [adminPasscode, setAdminPasscode] = useState('');
  const adminPasscodeVis = usePasswordVisibility();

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

  // Passcode login + password reset fields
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

  // Each method keeps its own step. The recovery code and new password are never
  // persisted, so a saved step is only honoured while the values it needs exist.
  const hasLoginEmail = /^\S+@\S+$/.test(email.trim());
  const hasResetCode =
    recoveryMethod === 'email'
      ? /^\d{6}$/.test(emailResetCode)
      : Boolean(recoveryBackupCode.trim());
  const savedStepRaw = recoveryMethod === 'email' ? emailStepRaw : codeStepRaw;
  const savedStep: RecoveryStep = savedStepRaw === '2' ? 2 : savedStepRaw === '3' ? 3 : 1;
  const recoveryStep: RecoveryStep = !hasLoginEmail
    ? 1
    : savedStep === 3 && !hasResetCode
      ? 2
      : savedStep;
  /** Furthest step the progress bar can jump to, forwards or backwards. */
  const reachableStep: RecoveryStep = !hasLoginEmail
    ? 1
    : hasResetCode
      ? 3
      : recoveryMethod === 'code' || recoveryEmailSent
        ? 2
        : 1;

  // Guard setup step so reloading on a cleared or partial session never strands users on Step 2/3.
  const step1Ready = Boolean(
    appName.trim() &&
      centerLocation.trim() &&
      supportEmail.trim().includes('@') &&
      validateKenyanPhone(supportPhone).valid,
  );
  const effectiveSetupStep: SetupStep = !step1Ready ? 1 : setupStep;
  const reachableSetupStep: SetupStep = !step1Ready
    ? 1
    : (Math.min(3, Math.max(2, highestSetupStep, effectiveSetupStep)) as SetupStep);

  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token: string;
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
    if (!user || submitting || pendingRecoveryGate || skipAutoRedirectRef.current) return;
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
      setClientIdentifier,
      setEmailResetCode,
      setRecoveryEmailSentRaw,
      setAcceptedTermsRaw,
    ].forEach((set) => set(''));
    setSetupStepRaw('1');
    resetRecoverySteps();
  };

  const handleFilePreview = (file: File | undefined) => {
    if (!file) return;
    const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];
    const lowerName = file.name.toLowerCase();
    if (!file.type.startsWith('image/') || !allowedExts.some((ext) => lowerName.endsWith(ext))) {
      fail('Choose a PNG, JPG, WEBP, or SVG logo image.', 'Unsupported image format');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      fail('Huduma Centre logo must be 5 MB or smaller.', 'File too large');
      return;
    }
    setError(null);
    setAppLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAppLogoPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setAppLogoFile(null);
    setAppLogoPreview(null);
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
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
      setAppName(derivedName);
      appNameEditedRef.current = false;
    }
  };

  const goToStep = (step: SetupStep) => {
    setSetupStep(step);
    setHighestSetupStep((prev) => (step > prev ? step : prev));
    resetFeedback();
  };

  const handleUseSupportContactForAdmin = () => {
    if (supportEmail.trim()) setEmail(supportEmail.trim());
    if (supportPhone.trim()) setPhone(supportPhone.trim());
    resetFeedback();
    toast.info('Administrator contact populated from centre support details.');
  };

  const handleNextSetupStep = () => {
    setError(null);
    if (effectiveSetupStep === 1) {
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
      const check = validateKenyanPhone(supportPhone);
      if (!check.valid) {
        fail(`Support phone: ${check.error}`, 'Invalid Kenyan phone number');
        return;
      }
      setSupportPhone(check.normalized);
      goToStep(2);
      return;
    }
    if (effectiveSetupStep === 2) {
      goToStep(3);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveSetupStep < 3) {
      handleNextSetupStep();
      return;
    }
    resetFeedback();

    const adminPhoneCheck = validateKenyanPhone(phone);
    if (!adminPhoneCheck.valid) {
      fail(adminPhoneCheck.error || 'Enter a valid Kenyan phone number.', 'Invalid Kenyan phone number');
      return;
    }
    const supportPhoneCheck = validateKenyanPhone(supportPhone || adminPhoneCheck.normalized);
    if (!supportPhoneCheck.valid) {
      fail(`Support phone: ${supportPhoneCheck.error}`, 'Invalid Kenyan phone number');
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
      form.append('nationalId', nationalId.trim());
      form.append('password', password);
      form.append('acceptedTerms', 'true');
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
      toast.success(`${res.branding.centerName} is live and administrator account created.`);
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

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (!acceptedTerms) {
      fail('Accept the Terms & Conditions and Privacy Policy to sign in.', 'Terms required');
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
          : await api.login({email, password, acceptedTerms: true});

      let targetSlug = 'general';
      if (searchParams?.join) {
        if (res.user.role === 'citizen') {
          try {
            setAuthToken(res.token);
            await api.joinDepartment(searchParams.join);
            targetSlug = searchParams.join;
          } catch {
            targetSlug = 'general';
          }
        } else if (res.user.role === 'admin' || res.user.role === 'manager') {
          targetSlug = searchParams.join;
        }
      }

      toast.success(`Welcome back, ${res.user.name}.`);
      clearSavedInputs();
      signInWithSession(res.token, res.user);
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      setError(msg);
      toast.error(msg, {title: 'Sign in failed'});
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
      toast.info(res.message, {title: 'Reset code sent'});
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
          : await api.resetPasswordWithRecoveryCode({
              email,
              recoveryCode: recoveryBackupCode,
              newPassword: newResetPassword,
            });
      setNotice(res.message);
      toast.success(res.message, {title: 'Password reset'});
      setLoginMethod('password');
      resetRecoverySteps();
      setPassword('');
      setConfirmPassword('');
      setEmailResetCode('');
      setRecoveryBackupCode('');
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

  const handleConfirmRecoveryGate = (destination: 'workspace' | 'admin' = 'workspace') => {
    if (!pendingRecoveryGate) return;
    const {token, user: createdUser, targetChannel} = pendingRecoveryGate;
    skipAutoRedirectRef.current = true;
    setPendingRecoveryGate(null);
    signInWithSession(token, createdUser);
    void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
    void queryClient.invalidateQueries({queryKey: ['channels']});
    if (destination === 'admin') {
      void navigate({to: '/admin'});
      return;
    }
    void navigate({to: '/channels/$channelId', params: {channelId: targetChannel}});
  };

  const isCompactLoginView = !isFirstRunSetup && !pendingRecoveryGate;
  const isRecoveryView = isCompactLoginView && loginMethod === 'forgot';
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
    <div className="flex min-h-screen flex-col bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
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
        {isRecoveryView ? (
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
                Configure your centre identity, Huduma Centre logo, and primary administrator
                account to launch the workspace.
              </p>
            </div>
            <nav aria-label="Setup progress" className="flex shrink-0 items-center gap-1.5 pt-3.5">
              {([1, 2, 3] as const).map((step) => {
                const disabled = step === effectiveSetupStep || step > reachableSetupStep;
                return (
                  <button
                    key={step}
                    type="button"
                    disabled={disabled}
                    onClick={() => goToStep(step)}
                    aria-label={`Step ${step} of 3${step <= reachableSetupStep && step !== effectiveSetupStep ? ', jump to step' : ''}`}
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
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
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
                <div className="ml-auto flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleConfirmRecoveryGate('admin')}
                    className={outlineBtn}
                  >
                    <span>Open Admin Console</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmRecoveryGate('workspace')}
                    className={primaryBtn}
                  >
                    <span>I’ve saved my codes. Enter workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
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
                    <div>
                      <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                        <span className="text-red-600 dark:text-red-400">01.</span> Centre identity &amp; location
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
                              appNameEditedRef.current = Boolean(e.target.value.trim());
                              setAppName(e.target.value);
                            }}
                            placeholder={centerLocation ? `Huduma Centre — ${centerLocation}` : 'Pick a location above first'}
                            className={inputCls}
                          />
                        )}
                      </Field>
                      <Field label="Official support email">
                        {(id) => <input id={id} type="email" required value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@hudumacentre.go.ke" className={inputCls} />}
                      </Field>
                      <Field label="Support phone number (Kenyan)">
                        {(id) => <input id={id} type="tel" required value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="+254 712 345 678" className={inputCls} />}
                      </Field>
                    </div>

                    <div className="flex justify-end pt-2">
                      <button type="button" onClick={handleNextSetupStep} className={primaryBtn}>
                        <span>Continue to centre logo</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {effectiveSetupStep === 2 && (
                  <motion.div key="setup-step-2" {...stepAnim} className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                        <span className="text-red-600 dark:text-red-400">02.</span> Huduma Centre logo
                      </h2>
                      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                        Upload the official emblem for your Huduma Centre. This becomes the Huduma
                        Centre logo on the public centre page, #general lobby, Admin Console, and
                        printable QR posters.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/70">
                      <CentreLogo
                        logoUrl={appLogoPreview}
                        centerName={appName || 'Huduma Centre'}
                        size="lg"
                        framed
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                          Live Huduma Centre logo preview
                        </div>
                        <div className="mt-0.5 truncate text-base font-bold text-black dark:text-white">
                          {appName || 'Huduma Centre'}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-neutral-600 dark:text-neutral-400">
                          {centerLocation} · {supportEmail} · {supportPhone}
                        </div>
                      </div>
                      {appLogoPreview && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className={`${outlineBtn} px-3 py-1.5 text-xs`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <Field label="Huduma Centre logo (optional, PNG/JPG/WEBP/SVG up to 5 MB)">
                      {(id) => (
                        <label
                          htmlFor={id}
                          className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-neutral-300 bg-white px-4 py-4 transition hover:border-red-500 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-red-500"
                        >
                          <ImagePlus className="h-6 w-6 shrink-0 text-neutral-400 dark:text-neutral-500" />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                              {appLogoFile ? appLogoFile.name : 'Choose a Huduma Centre logo'}
                            </div>
                            <div className="text-xs text-neutral-500 dark:text-neutral-400">
                              {appLogoFile
                                ? 'Click to replace, or remove above to use the default Huduma Centre crest.'
                                : 'Leave blank to use the default Huduma Centre crest — you can change it anytime in Admin Console.'}
                            </div>
                          </div>
                          <input
                            ref={logoInputRef}
                            id={id}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            className="sr-only"
                            onChange={(e) => handleFilePreview(e.target.files?.[0])}
                          />
                        </label>
                      )}
                    </Field>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button type="button" onClick={() => goToStep(1)} className={outlineBtn}>
                        <ArrowLeft className="h-4 w-4" />
                        <span>Back</span>
                      </button>
                      <div className="flex items-center gap-2.5">
                        {!appLogoFile && (
                          <button type="button" onClick={() => goToStep(3)} className={outlineBtn}>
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

                {effectiveSetupStep === 3 && (
                  <motion.div key="setup-step-3" {...stepAnim} className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                          <span className="text-red-600 dark:text-red-400">03.</span> Primary administrator account
                        </h2>
                        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                          Create your administrator login to launch the hub and manage departments.
                        </p>
                      </div>
                      {(supportEmail.trim() || supportPhone.trim()) && (
                        <button
                          type="button"
                          onClick={handleUseSupportContactForAdmin}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-800 transition hover:border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                        >
                          <span>Use centre support contact</span>
                        </button>
                      )}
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
                      <Field label="National ID / staff number">
                        {(id) => <input id={id} type="text" required value={nationalId} onChange={(e) => setNationalId(e.target.value)} placeholder="ID or staff number" className={inputCls} />}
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

                      {bootstrap?.adminPasscodeRequired && (
                        <Field label="Server setup passcode" className="sm:col-span-2">
                          {(id) => <PasswordInput id={id} vis={adminPasscodeVis} value={adminPasscode} onChange={setAdminPasscode} placeholder="Enter ADMIN_PASSCODE" noun="passcode" />}
                        </Field>
                      )}
                    </div>

                    <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} verb="agree to" />

                    <div className="flex items-center justify-between pt-2">
                      <button type="button" onClick={() => goToStep(2)} className={outlineBtn}>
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
          ) : (
            <motion.div key="login" {...pageAnim} className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
                  {loginMethod === 'forgot' ? 'Account recovery' : 'Sign in'}
                </h1>
                <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                  {loginMethod === 'forgot'
                    ? emailSupported
                      ? 'Reset your password with your recovery email or a backup recovery code.'
                      : 'Reset your password with one of your single-use backup recovery codes.'
                    : 'Access your citizen portal, department desk, or administrator console.'}
                </p>
              </div>

              {loginMethod !== 'forgot' && (
                <SegmentedTabs
                  layoutId="login-method-pill"
                  pillClass="bg-red-600"
                  value={loginMethod}
                  onChange={(v) => {
                    setLoginMethod(v as LoginMethod);
                    resetFeedback();
                  }}
                  options={[
                    {value: 'password', label: 'Email & password'},
                    {value: 'passcode', label: 'Client passcode', icon: <KeyRound className="h-3.5 w-3.5" />},
                  ]}
                />
              )}

              {loginMethod === 'forgot' ? (
                <div className="space-y-5">
                  {emailSupported ? (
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
                        {value: 'email', label: 'Recovery email', icon: <Mail className="h-3.5 w-3.5" />},
                        {value: 'code', label: 'Recovery code', icon: <KeyRound className="h-3.5 w-3.5" />},
                      ]}
                    />
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                      <span>Use one of the backup recovery codes saved when your account was created.</span>
                    </div>
                  )}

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

                  <form onSubmit={(e) => void handleRecoverySubmit(e)}>
                    <AnimatePresence key={recoveryMethod} mode="wait" initial={false}>
                      {recoveryStep === 1 && (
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

                      {recoveryStep === 2 && (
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
                            <span className="font-semibold text-neutral-900 dark:text-white">{email}</span>.
                          </p>
                          {resetPasswordFields}
                          <div className="flex items-center justify-between gap-3">
                            <button type="button" onClick={() => goToRecoveryStep(2)} disabled={submitting} className={outlineBtn}>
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
                  {loginMethod === 'passcode' ? (
                    <>
                      <Field label="Citizen email, phone number, or national ID">
                        {(id) => <input id={id} type="text" required autoComplete="username" value={clientIdentifier} onChange={(e) => setClientIdentifier(e.target.value)} placeholder="e.g. 34567890 or +254712345678" className={inputCls} />}
                      </Field>
                      <Field label="Quick-login passcode">
                        {(id) => <PasswordInput id={id} vis={loginPasscodeVis} value={loginPasscodeInput} onChange={setLoginPasscodeInput} placeholder="4–12 character passcode" minLength={4} maxLength={12} mono noun="passcode" autoComplete="off" />}
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field label="Email address">
                        {(id) => <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputCls} />}
                      </Field>
                      <Field
                        label="Password"
                        labelAside={
                          <button
                            type="button"
                            onClick={() => {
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

                  <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} verb="accept" />

                  <motion.button
                    type="submit"
                    whileHover={{y: -1}}
                    whileTap={{scale: 0.98}}
                    transition={FAST_TRANSITION}
                    disabled={submitting || !isOnline}
                    className={`${primaryBtn} w-full py-3`}
                  >
                    <span>
                      {submitting ? 'Signing in…' : loginMethod === 'passcode' ? 'Sign in with passcode' : 'Sign in'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>

                  <div className="text-xs text-neutral-600 dark:text-neutral-400">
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
                </form>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};