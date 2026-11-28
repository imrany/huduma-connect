import {useQuery} from '@tanstack/react-query';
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
  WifiOff,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useState} from 'react';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, setAuthToken, type UserProfile} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {bannerReveal, FAST_TRANSITION, SPRING_SNAPPY} from '../lib/motion.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone} from '../lib/phone.ts';
import {usePersistedInput, usePasswordVisibility} from '../lib/usePersistedInput.ts';

type LoginMethod = 'password' | 'passcode' | 'forgot';
type RecoveryMethod = 'email' | 'code';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {
    mode?: string;
    join?: string;
    pendingDept?: string;
  };
  const {user, isOnline, signInWithSession} = useHuduma();
  const toast = useToast();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const [loginMethod, setLoginMethod] = useState<LoginMethod>('password');
  const [recoveryMethod, setRecoveryMethod] = useState<RecoveryMethod>('email');
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Initial Setup (Admin + Centre) fields
  const [appName, setAppName] = usePersistedInput('', {storageKey: 'login-appName'});
  const [centerLocation, setCenterLocation] = usePersistedInput('', {
    storageKey: 'login-centerLocation',
  });
  const [supportEmail, setSupportEmail] = usePersistedInput('', {storageKey: 'login-supportEmail'});
  const [supportPhone, setSupportPhone] = usePersistedInput('', {storageKey: 'login-supportPhone'});
  const [appLogoFile, setAppLogoFile] = useState<File | null>(null);
  const [appLogoPreview, setAppLogoPreview] = useState<string | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const adminPasscodeVis = usePasswordVisibility();

  // Account credentials
  const [fullName, setFullName] = usePersistedInput('', {storageKey: 'login-fullName'});
  const [email, setEmail] = usePersistedInput('', {storageKey: 'login-email'});
  const [recoveryEmail, setRecoveryEmail] = usePersistedInput('', {storageKey: 'login-recoveryEmail'});
  const [phone, setPhone] = usePersistedInput('', {storageKey: 'login-phone'});
  const [nationalId, setNationalId] = usePersistedInput('', {storageKey: 'login-nationalId'});
  const [password, setPassword] = useState('');
  const passwordVis = usePasswordVisibility();
  const [confirmPassword, setConfirmPassword] = useState('');
  const confirmPasswordVis = usePasswordVisibility();
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Client passcode login + Admin/Dept password reset fields
  const [clientIdentifier, setClientIdentifier] = usePersistedInput('', {
    storageKey: 'login-clientIdentifier',
  });
  const [loginPasscodeInput, setLoginPasscodeInput] = useState('');
  const loginPasscodeVis = usePasswordVisibility();
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);
  const [emailResetCode, setEmailResetCode] = useState('');
  const [recoveryBackupCode, setRecoveryBackupCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const newResetPasswordVis = usePasswordVisibility();
  const [confirmNewResetPassword, setConfirmNewResetPassword] = useState('');
  const confirmNewResetPasswordVis = usePasswordVisibility();

  // Post-setup one-time recovery codes gate (Admin)
  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token: string;
    user: UserProfile;
    targetChannel: string;
    codes: string[];
    title: string;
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
    if (!user || submitting || pendingRecoveryGate) return;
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
  }, [user, submitting, pendingRecoveryGate, searchParams?.join, navigate]);

  // Redirect legacy /login?mode=citizen or /login?mode=department bookmarks to /register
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

  const handleFilePreview = (
    file: File | undefined,
    setFile: (f: File | null) => void,
    setPreview: (url: string | null) => void,
  ) => {
    if (!file) return;
    setFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const handleNextSetupStep = () => {
    setError(null);
    if (setupStep === 1) {
      if (!appName.trim() || !centerLocation.trim() || !supportEmail.trim() || !supportPhone.trim()) {
        setError('Complete all centre name, location, email, and phone fields before continuing.');
        return;
      }
      if (!supportEmail.includes('@')) {
        setError('Enter a valid support email address.');
        return;
      }
      const supportPhoneCheck = validateKenyanPhone(supportPhone);
      if (!supportPhoneCheck.valid) {
        const msg = `Support phone: ${supportPhoneCheck.error}`;
        setError(msg);
        toast.warning(msg, {title: 'Invalid Kenyan Phone Number'});
        return;
      }
      setSupportPhone(supportPhoneCheck.normalized);
      setSetupStep(2);
      return;
    }
    if (setupStep === 2) {
      setSetupStep(3);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();

    const adminPhoneCheck = validateKenyanPhone(phone);
    if (!adminPhoneCheck.valid) {
      const msg = adminPhoneCheck.error || 'Enter a valid Kenyan phone number.';
      setError(msg);
      toast.warning(msg, {title: 'Invalid Kenyan Phone Number'});
      return;
    }
    const supportPhoneCheck = validateKenyanPhone(supportPhone || adminPhoneCheck.normalized);
    if (!supportPhoneCheck.valid) {
      const msg = `Support phone: ${supportPhoneCheck.error}`;
      setError(msg);
      toast.warning(msg, {title: 'Invalid Kenyan Phone Number'});
      return;
    }

    const strength = evaluatePasswordStrength(password);
    if (!strength.valid) {
      const msg = strength.error || 'Please choose a strong password.';
      setError(msg);
      toast.warning(msg, {title: 'Weak Password'});
      return;
    }
    if (password !== confirmPassword) {
      const msg = 'Passwords do not match. Please re-enter the same password.';
      setError(msg);
      toast.warning(msg, {title: 'Password Mismatch'});
      return;
    }
    if (!acceptedTerms) {
      const msg = 'Please accept the Terms & Conditions and Privacy Policy to continue.';
      setError(msg);
      toast.warning(msg, {title: 'Terms Required'});
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('centerName', appName);
      form.append('appName', appName);
      form.append('centerLocation', centerLocation);
      form.append('supportEmail', supportEmail);
      form.append('supportPhone', supportPhoneCheck.normalized);
      form.append('name', fullName);
      form.append('email', email);
      if (recoveryEmail.trim()) form.append('recoveryEmail', recoveryEmail.trim());
      form.append('phone', adminPhoneCheck.normalized);
      form.append('nationalId', nationalId);
      form.append('password', password);
      form.append('acceptedTerms', 'true');
      if (adminPasscode) form.append('passcode', adminPasscode);
      if (appLogoFile) form.append('logo', appLogoFile);

      const res = await api.claimAdmin(form);
      fireCelebrationConfetti();
      toast.success('Centre configured and administrator account created.');
      setSubmitting(false);
      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setPendingRecoveryGate({
          token: res.token,
          user: res.user,
          targetChannel: 'general',
          codes: res.recoveryCodes,
          title: 'Save Administrator Recovery Codes',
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
      const msg = 'Please accept the Terms & Conditions and Privacy Policy to sign in.';
      setError(msg);
      toast.warning(msg, {title: 'Terms Required'});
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
      signInWithSession(res.token, res.user);
      void navigate({to: '/channels/$channelId', params: {channelId: targetSlug}});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      setError(msg);
      toast.error(msg, {title: 'Sign In Failed'});
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    setSubmitting(true);
    try {
      const res = await api.requestPasswordResetEmail({email});
      setRecoveryEmailSent(true);
      setNotice(res.message);
      toast.info(res.message, {title: 'Reset Code Dispatched'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not dispatch reset code';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();

    const strength = evaluatePasswordStrength(newResetPassword);
    if (!strength.valid) {
      const msg = strength.error || 'Please choose a strong password.';
      setError(msg);
      toast.warning(msg, {title: 'Weak Password'});
      return;
    }
    if (newResetPassword !== confirmNewResetPassword) {
      const msg = 'New password and confirmation do not match.';
      setError(msg);
      toast.warning(msg, {title: 'Password Mismatch'});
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
      toast.success(res.message, {title: 'Password Reset'});
      setLoginMethod('password');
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

  const handleCopyRecoveryCodes = async () => {
    if (!pendingRecoveryGate) return;
    await navigator.clipboard.writeText(pendingRecoveryGate.codes.join('\n'));
    setCopiedCodes(true);
    toast.success('Recovery codes copied to clipboard.');
    window.setTimeout(() => setCopiedCodes(false), 2000);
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
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `huduma-hub-recovery-codes-${pendingRecoveryGate.user.role}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded huduma-hub-recovery-codes-${pendingRecoveryGate.user.role}.txt`);
  };

  const handleConfirmRecoveryGate = () => {
    if (!pendingRecoveryGate) return;
    const {token, user: createdUser, targetChannel} = pendingRecoveryGate;
    setPendingRecoveryGate(null);
    signInWithSession(token, createdUser);
    void navigate({to: '/channels/$channelId', params: {channelId: targetChannel}});
  };

  const isCompactLoginView = !isFirstRunSetup && !pendingRecoveryGate;

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader
        branding={branding}
        activeTab="login"
        isFirstRunSetup={isFirstRunSetup || Boolean(pendingRecoveryGate)}
        joinSlug={searchParams?.join}
      />

      {!isOnline && (
        <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs font-medium text-red-900">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-red-600" />
            <span>You are offline. Reconnect to authenticate or complete centre setup.</span>
          </div>
        </div>
      )}

      <main
        className={`mx-auto w-full flex-1 px-6 py-10 lg:py-14 ${
          isCompactLoginView ? 'max-w-lg' : 'max-w-2xl'
        }`}
      >
        <div>
          {isFirstRunSetup && !pendingRecoveryGate && (
            <div className="mb-8">
              <h1
                className="font-display text-3xl font-bold tracking-tight text-black"
                style={{textWrap: 'balance'}}
              >
                Set up your Huduma service hub.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Configure your centre identity and primary administrator account to launch the
                workspace.
              </p>
            </div>
          )}

          <div>
            <AnimatePresence>
              {searchParams?.join && !isFirstRunSetup && !pendingRecoveryGate && (
                <motion.div
                  key="join-banner"
                  {...bannerReveal}
                  className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950"
                >
                  <QrCode className="h-4 w-4 shrink-0 text-red-600" />
                  <span>
                    Sign in to join{' '}
                    <span className="font-semibold text-black">
                      {joinTargetDept
                        ? `${joinTargetDept.name} (${joinTargetDept.shortCode})`
                        : searchParams.join}
                    </span>{' '}
                    chat room, or{' '}
                    <Link
                      to="/register"
                      search={{mode: 'citizen', join: searchParams.join}}
                      className="font-semibold text-red-600 hover:underline"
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
                  className="mb-6 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
                >
                  {error}
                </motion.div>
              )}
              {notice && (
                <motion.div
                  key="notice-banner"
                  {...bannerReveal}
                  className="mb-6 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black"
                >
                  <Check className="h-4 w-4 shrink-0 text-red-600" />
                  <span>{notice}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {pendingRecoveryGate ? (
                <motion.div
                  key="recovery-codes-gate"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  className="space-y-6"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-900">
                        {pendingRecoveryGate.title}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Store these 6 single-use recovery codes in a safe offline place. They are
                        shown once and allow emergency password resets for{' '}
                        <span className="font-semibold text-slate-900">
                          {pendingRecoveryGate.user.email}
                        </span>
                        .
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {pendingRecoveryGate.codes.map((code) => (
                      <div
                        key={code}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 font-mono text-sm font-semibold tracking-wider text-slate-900 tabular-nums"
                      >
                        {code}
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-slate-500">
                    Recovery email configured:{' '}
                    <span className="font-medium text-slate-800">
                      {pendingRecoveryGate.user.recoveryEmail || pendingRecoveryGate.user.email}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
                    <button
                      type="button"
                      onClick={() => void handleCopyRecoveryCodes()}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedCodes ? 'Copied Codes' : 'Copy All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadRecoveryCodes}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download .txt</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmRecoveryGate}
                      className="ml-auto inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                    >
                      <span>I&apos;ve Saved My Codes — Enter Workspace</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              ) : isFirstRunSetup ? (
                <motion.form
                  key="initial-setup"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  onSubmit={(e) => void handleInitialSetupSubmit(e)}
                  className="space-y-7"
                >
                  <div className="border-b border-neutral-200 pb-4">
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                        Step {setupStep} of 3
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3].map((step) => (
                          <button
                            key={step}
                            type="button"
                            onClick={() => {
                              if (step < setupStep) {
                                setSetupStep(step as 1 | 2 | 3);
                                resetFeedback();
                              }
                            }}
                            aria-label={`Setup step ${step}`}
                            className={`h-2 rounded-full transition-all ${
                              step === setupStep
                                ? 'w-8 bg-red-600'
                                : step < setupStep
                                  ? 'w-4 bg-red-200 cursor-pointer'
                                  : 'w-4 bg-neutral-200 cursor-default'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <AnimatePresence mode="wait">
                    {setupStep === 1 && (
                      <motion.div
                        key="setup-step-1"
                        initial={{opacity: 0, x: 10}}
                        animate={{opacity: 1, x: 0}}
                        exit={{opacity: 0, x: -10}}
                        transition={{duration: 0.16}}
                        className="space-y-5"
                      >
                        <div>
                          <h2 className="font-display text-2xl font-bold text-black">
                            <span className="text-red-600">01.</span> Centre Identity &amp; Location
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            Enter the official Huduma Centre branch details displayed across the
                            public lobby and service notifications.
                          </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Huduma Centre Name
                            </label>
                            <input
                              type="text"
                              required
                              value={appName}
                              onChange={(e) => setAppName(e.target.value)}
                              placeholder="e.g. Huduma Centre GPO Nairobi"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Huduma Centre Location (Kenya)
                            </label>
                            <HudumaCentreSelect
                              required
                              value={centerLocation}
                              onChange={setCenterLocation}
                              placeholder="Search 61 Huduma Centres in Kenya..."
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Official Support Email
                            </label>
                            <input
                              type="email"
                              required
                              value={supportEmail}
                              onChange={(e) => setSupportEmail(e.target.value)}
                              placeholder="support@hudumacentre.go.ke"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Support Phone Number (Kenyan)
                            </label>
                            <input
                              type="tel"
                              required
                              value={supportPhone}
                              onChange={(e) => setSupportPhone(e.target.value)}
                              placeholder="+254 712 345 678"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="button"
                            onClick={handleNextSetupStep}
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                          >
                            <span>Continue to Emblem</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </motion.div>
                    )}

                    {setupStep === 2 && (
                      <motion.div
                        key="setup-step-2"
                        initial={{opacity: 0, x: 10}}
                        animate={{opacity: 1, x: 0}}
                        exit={{opacity: 0, x: -10}}
                        transition={{duration: 0.16}}
                        className="space-y-5"
                      >
                        <div>
                          <h2 className="font-display text-2xl font-bold text-black">
                            <span className="text-red-600">02.</span> Centre Emblem &amp; Preview
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            Upload an official logo or emblem for the top bar and server rail. You
                            can skip this and add one later.
                          </p>
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Centre Logo (optional, PNG/JPG/WEBP/SVG)
                          </label>
                          <label className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-4 transition hover:border-red-500">
                            {appLogoPreview ? (
                              <img
                                src={appLogoPreview}
                                alt="Centre logo preview"
                                className="h-12 w-12 rounded-lg object-cover"
                              />
                            ) : (
                              <ImagePlus className="h-6 w-6 text-slate-400" />
                            )}
                            <div>
                              <div className="text-sm font-medium text-slate-900">
                                {appLogoFile ? appLogoFile.name : 'Choose a centre emblem'}
                              </div>
                              <div className="text-xs text-slate-500">
                                Displayed in the workspace rail and portal header
                              </div>
                            </div>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleFilePreview(
                                  e.target.files?.[0],
                                  setAppLogoFile,
                                  setAppLogoPreview,
                                )
                              }
                            />
                          </label>
                        </div>

                        <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                          <div className="font-semibold text-slate-900">Summary</div>
                          <div className="mt-1">
                            {appName} · {centerLocation} · {supportEmail} · {supportPhone}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSetupStep(1);
                              resetFeedback();
                            }}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <ArrowLeft className="h-4 w-4" />
                            <span>Back</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleNextSetupStep}
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                          >
                            <span>Continue to Admin Account</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </motion.div>
                    )}

                    {setupStep === 3 && (
                      <motion.div
                        key="setup-step-3"
                        initial={{opacity: 0, x: 10}}
                        animate={{opacity: 1, x: 0}}
                        exit={{opacity: 0, x: -10}}
                        transition={{duration: 0.16}}
                        className="space-y-5"
                      >
                        <div>
                          <h2 className="font-display text-2xl font-bold text-black">
                            <span className="text-red-600">03.</span> Primary Administrator Account
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            Create your primary administrator login to launch the hub and manage
                            departments.
                          </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Full Name
                            </label>
                            <input
                              type="text"
                              required
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="Administrator Full Name"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Email Address
                            </label>
                            <input
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="admin@hudumacentre.go.ke"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Phone Number
                            </label>
                            <input
                              type="tel"
                              required
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="+254 712 345 678"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              National ID / Staff Number
                            </label>
                            <input
                              type="text"
                              required
                              value={nationalId}
                              onChange={(e) => setNationalId(e.target.value)}
                              placeholder="ID or Staff Number"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Recovery Email (optional)
                            </label>
                            <input
                              type="email"
                              value={recoveryEmail}
                              onChange={(e) => setRecoveryEmail(e.target.value)}
                              placeholder="backup-admin@agency.go.ke"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Password
                            </label>
                            <div className="relative">
                              <input
                                type={passwordVis.type}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Strong password (8+ chars)"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={passwordVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={passwordVis.visible ? 'Hide password' : 'Show password'}
                              >
                                {passwordVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Confirm Password
                            </label>
                            <div className="relative">
                              <input
                                type={confirmPasswordVis.type}
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="Re-enter password"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={confirmPasswordVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={
                                  confirmPasswordVis.visible ? 'Hide password' : 'Show password'
                                }
                              >
                                {confirmPasswordVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <PasswordStrengthHints
                              password={password}
                              confirmPassword={confirmPassword}
                            />
                          </div>

                          {bootstrap?.adminPasscodeRequired && (
                            <div className="sm:col-span-2">
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                Server Setup Passcode
                              </label>
                              <div className="relative">
                                <input
                                  type={adminPasscodeVis.type}
                                  required
                                  value={adminPasscode}
                                  onChange={(e) => setAdminPasscode(e.target.value)}
                                  placeholder="Enter ADMIN_PASSCODE"
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={adminPasscodeVis.toggle}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                  aria-label={
                                    adminPasscodeVis.visible ? 'Hide passcode' : 'Show passcode'
                                  }
                                >
                                  {adminPasscodeVis.visible ? (
                                    <EyeOff className="h-4 w-4" />
                                  ) : (
                                    <Eye className="h-4 w-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <label className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700">
                          <input
                            type="checkbox"
                            required
                            checked={acceptedTerms}
                            onChange={(e) => setAcceptedTerms(e.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                          />
                          <span>
                            I agree to the{' '}
                            <Link
                              to="/terms"
                              className="font-semibold text-red-600 hover:underline"
                            >
                              Terms &amp; Conditions
                            </Link>{' '}
                            and{' '}
                            <Link
                              to="/privacy"
                              className="font-semibold text-red-600 hover:underline"
                            >
                              Privacy Policy
                            </Link>{' '}
                            governing Huduma Hub.
                          </span>
                        </label>

                        <div className="flex items-center justify-between pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSetupStep(2);
                              resetFeedback();
                            }}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <ArrowLeft className="h-4 w-4" />
                            <span>Back</span>
                          </button>

                          <button
                            type="submit"
                            disabled={submitting || !isOnline}
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                          >
                            <span>
                              {submitting ? 'Launching Service Hub...' : 'Complete Setup & Launch'}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.form>
              ) : (
                <motion.div
                  key="login"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  className="space-y-6"
                >
                  <div>
                    <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                      {loginMethod === 'forgot' ? 'Account Recovery' : 'Sign In'}
                    </h1>
                    <p className="mt-1.5 text-sm text-slate-600">
                      {loginMethod === 'forgot'
                        ? 'Reset an administrator or department password using your recovery email or backup recovery code.'
                        : 'Access your citizen portal, department desk, or administrator console.'}
                    </p>
                  </div>

                  {loginMethod !== 'forgot' && (
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setLoginMethod('password');
                          resetFeedback();
                        }}
                        className={`relative rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                          loginMethod === 'password'
                            ? 'text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {loginMethod === 'password' && (
                          <motion.span
                            layoutId="login-method-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-red-600"
                          />
                        )}
                        <span className="relative z-10">Email &amp; Password</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLoginMethod('passcode');
                          resetFeedback();
                        }}
                        className={`relative inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                          loginMethod === 'passcode'
                            ? 'text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {loginMethod === 'passcode' && (
                          <motion.span
                            layoutId="login-method-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-red-600"
                          />
                        )}
                        <KeyRound className="relative z-10 h-3.5 w-3.5" />
                        <span className="relative z-10">Client Passcode</span>
                      </button>
                    </div>
                  )}

                  {loginMethod === 'forgot' ? (
                    <div className="space-y-5">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryMethod('email');
                            resetFeedback();
                          }}
                          className={`relative inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            recoveryMethod === 'email'
                              ? 'text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {recoveryMethod === 'email' && (
                            <motion.span
                              layoutId="recovery-method-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-slate-900"
                            />
                          )}
                          <Mail className="relative z-10 h-3.5 w-3.5" />
                          <span className="relative z-10">Recovery Email</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryMethod('code');
                            resetFeedback();
                          }}
                          className={`relative inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            recoveryMethod === 'code'
                              ? 'text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {recoveryMethod === 'code' && (
                            <motion.span
                              layoutId="recovery-method-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-slate-900"
                            />
                          )}
                          <KeyRound className="relative z-10 h-3.5 w-3.5" />
                          <span className="relative z-10">Recovery Code</span>
                        </button>
                      </div>

                      {recoveryMethod === 'email' ? (
                        <div className="space-y-4">
                          <form
                            onSubmit={(e) => void handleRequestEmailReset(e)}
                            className="space-y-3"
                          >
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                Admin / Department Login or Recovery Email
                              </label>
                              <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="officer@agency.go.ke"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={submitting || !isOnline}
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              <Mail className="h-3.5 w-3.5 text-red-600" />
                              <span>
                                {recoveryEmailSent ? 'Resend 6-Digit Code' : 'Send 6-Digit Reset Code'}
                              </span>
                            </button>
                          </form>

                          <form
                            onSubmit={(e) => void handleResetPasswordSubmit(e)}
                            className="space-y-3 border-t border-slate-200 pt-4"
                          >
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                6-Digit Email Reset Code
                              </label>
                              <input
                                type="text"
                                required
                                value={emailResetCode}
                                onChange={(e) => setEmailResetCode(e.target.value)}
                                placeholder="e.g. 482910"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                New Password
                              </label>
                              <div className="relative">
                                <input
                                  type={newResetPasswordVis.type}
                                  required
                                  value={newResetPassword}
                                  onChange={(e) => setNewResetPassword(e.target.value)}
                                  placeholder="Strong password (8+ chars)"
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={newResetPasswordVis.toggle}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                  aria-label={
                                    newResetPasswordVis.visible ? 'Hide password' : 'Show password'
                                  }
                                >
                                  {newResetPasswordVis.visible ? (
                                    <EyeOff className="h-4 w-4" />
                                  ) : (
                                    <Eye className="h-4 w-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                Confirm New Password
                              </label>
                              <div className="relative">
                                <input
                                  type={confirmNewResetPasswordVis.type}
                                  required
                                  value={confirmNewResetPassword}
                                  onChange={(e) => setConfirmNewResetPassword(e.target.value)}
                                  placeholder="Re-enter new password"
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={confirmNewResetPasswordVis.toggle}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                  aria-label={
                                    confirmNewResetPasswordVis.visible
                                      ? 'Hide password'
                                      : 'Show password'
                                  }
                                >
                                  {confirmNewResetPasswordVis.visible ? (
                                    <EyeOff className="h-4 w-4" />
                                  ) : (
                                    <Eye className="h-4 w-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <PasswordStrengthHints
                              password={newResetPassword}
                              confirmPassword={confirmNewResetPassword}
                            />
                            <button
                              type="submit"
                              disabled={submitting || !isOnline}
                              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                            >
                              <span>{submitting ? 'Updating Password...' : 'Verify & Reset Password'}</span>
                              <ArrowRight className="h-4 w-4" />
                            </button>
                          </form>
                        </div>
                      ) : (
                        <form
                          onSubmit={(e) => void handleResetPasswordSubmit(e)}
                          className="space-y-4"
                        >
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Admin / Department Email
                            </label>
                            <input
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="admin@hudumacentre.go.ke"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Single-Use Recovery Code
                            </label>
                            <input
                              type="text"
                              required
                              value={recoveryBackupCode}
                              onChange={(e) => setRecoveryBackupCode(e.target.value.toUpperCase())}
                              placeholder="HC-XXXX-XXXX"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              New Password
                            </label>
                            <div className="relative">
                              <input
                                type={newResetPasswordVis.type}
                                required
                                value={newResetPassword}
                                onChange={(e) => setNewResetPassword(e.target.value)}
                                placeholder="Strong password (8+ chars)"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={newResetPasswordVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={
                                  newResetPasswordVis.visible ? 'Hide password' : 'Show password'
                                }
                              >
                                {newResetPasswordVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Confirm New Password
                            </label>
                            <div className="relative">
                              <input
                                type={confirmNewResetPasswordVis.type}
                                required
                                value={confirmNewResetPassword}
                                onChange={(e) => setConfirmNewResetPassword(e.target.value)}
                                placeholder="Re-enter new password"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={confirmNewResetPasswordVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={
                                  confirmNewResetPasswordVis.visible
                                    ? 'Hide password'
                                    : 'Show password'
                                }
                              >
                                {confirmNewResetPasswordVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                          <PasswordStrengthHints
                            password={newResetPassword}
                            confirmPassword={confirmNewResetPassword}
                          />
                          <button
                            type="submit"
                            disabled={submitting || !isOnline}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                          >
                            <span>
                              {submitting ? 'Verifying Recovery Code...' : 'Reset Password with Code'}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </form>
                      )}

                      <div className="border-t border-slate-200 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginMethod('password');
                            resetFeedback();
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span>Back to Sign In</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-5">
                      {loginMethod === 'passcode' ? (
                        <>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Citizen Email, Phone Number, or National ID
                            </label>
                            <input
                              type="text"
                              required
                              value={clientIdentifier}
                              onChange={(e) => setClientIdentifier(e.target.value)}
                              placeholder="e.g. 34567890 or +254712345678"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Client Quick Login Passcode
                            </label>
                            <div className="relative">
                              <input
                                type={loginPasscodeVis.type}
                                required
                                minLength={4}
                                maxLength={12}
                                value={loginPasscodeInput}
                                onChange={(e) => setLoginPasscodeInput(e.target.value)}
                                placeholder="Enter your 4–12 character passcode"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={loginPasscodeVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={
                                  loginPasscodeVis.visible ? 'Hide passcode' : 'Show passcode'
                                }
                              >
                                {loginPasscodeVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Email Address
                            </label>
                            <input
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="name@example.com"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <div className="mb-1.5 flex items-center justify-between">
                              <label className="block text-xs font-medium text-slate-700">
                                Password
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setLoginMethod('forgot');
                                  resetFeedback();
                                }}
                                className="text-xs font-medium text-red-600 hover:underline"
                              >
                                Forgot password?
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                type={passwordVis.type}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter your password"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={passwordVis.toggle}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                aria-label={passwordVis.visible ? 'Hide password' : 'Show password'}
                              >
                                {passwordVis.visible ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </>
                      )}

                      <label className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700">
                        <input
                          type="checkbox"
                          required
                          checked={acceptedTerms}
                          onChange={(e) => setAcceptedTerms(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                        />
                        <span>
                          I accept the{' '}
                          <Link
                            to="/terms"
                            className="font-semibold text-red-600 hover:underline"
                          >
                            Terms &amp; Conditions
                          </Link>{' '}
                          and{' '}
                          <Link
                            to="/privacy"
                            className="font-semibold text-red-600 hover:underline"
                          >
                            Privacy Policy
                          </Link>
                          .
                        </span>
                      </label>

                      <motion.button
                        type="submit"
                        whileHover={{y: -1}}
                        whileTap={{scale: 0.98}}
                        transition={FAST_TRANSITION}
                        disabled={submitting || !isOnline}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      >
                        <span>
                          {submitting
                            ? 'Signing In...'
                            : loginMethod === 'passcode'
                              ? 'Sign In with Passcode'
                              : 'Sign In'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </motion.button>

                      <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                        New here?{' '}
                        <Link
                          to="/register"
                          search={{
                            mode: 'citizen',
                            ...(searchParams?.join ? {join: searchParams.join} : {}),
                          }}
                          className="font-semibold text-red-600 hover:underline"
                        >
                          Register as a Citizen
                        </Link>
                        {!deptSignupDisabled && (
                          <>
                            {' '}
                            or{' '}
                            <Link
                              to="/register"
                              search={{mode: 'department'}}
                              className="font-semibold text-red-600 hover:underline"
                            >
                              Register a Department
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
          </div>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
