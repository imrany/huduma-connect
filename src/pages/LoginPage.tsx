import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Mail,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useState} from 'react';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, setAuthToken, type UserProfile} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {bannerReveal, FAST_TRANSITION, SPRING_SNAPPY} from '../lib/motion.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';

type AuthMode = 'login' | 'citizen' | 'department';
type LoginMethod = 'password' | 'passcode' | 'forgot';
type RecoveryMethod = 'email' | 'code';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {mode?: string; join?: string};
  const {user, isOnline, signInWithSession} = useHuduma();
  const toast = useToast();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const initialMode: AuthMode =
    searchParams?.mode === 'citizen' || searchParams?.mode === 'department'
      ? searchParams.mode
      : 'login';

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('password');
  const [recoveryMethod, setRecoveryMethod] = useState<RecoveryMethod>('email');
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [deptStep, setDeptStep] = useState<1 | 2>(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Initial Setup (Admin + App) fields
  const [appName, setAppName] = useState('');
  const [centerLocation, setCenterLocation] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [appLogoFile, setAppLogoFile] = useState<File | null>(null);
  const [appLogoPreview, setAppLogoPreview] = useState<string | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');

  // Shared user account fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [citizenPasscode, setCitizenPasscode] = useState('');

  // Client passcode login + Admin/Dept password reset fields
  const [clientIdentifier, setClientIdentifier] = useState('');
  const [loginPasscodeInput, setLoginPasscodeInput] = useState('');
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);
  const [emailResetCode, setEmailResetCode] = useState('');
  const [recoveryBackupCode, setRecoveryBackupCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmNewResetPassword, setConfirmNewResetPassword] = useState('');

  // Post-signup one-time recovery codes gate (Admin & Department)
  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token: string;
    user: UserProfile;
    targetChannel: string;
    codes: string[];
    title: string;
  } | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Post-signup X/Twitter-style department onboarding for newly registered citizens
  const [pendingCitizenOnboarding, setPendingCitizenOnboarding] = useState<{
    token: string;
    user: UserProfile;
  } | null>(null);
  const [selectedOnboardingDeptIds, setSelectedOnboardingDeptIds] = useState<number[]>([]);
  const [deptPickerSearch, setDeptPickerSearch] = useState('');

  // Department company details
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [officeLocation, setOfficeLocation] = useState('');
  const [counterNumber, setCounterNumber] = useState('');
  const [floorWing, setFloorWing] = useState('');
  const [accentColor, setAccentColor] = useState('#DC2626');
  const [deptLogoFile, setDeptLogoFile] = useState<File | null>(null);
  const [deptLogoPreview, setDeptLogoPreview] = useState<string | null>(null);
  const [deptSignupCode, setDeptSignupCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const deptSignupMode = bootstrap?.departmentSignupMode || 'open';
  const deptSignupDisabled = deptSignupMode === 'disabled';
  const deptSignupRestricted = deptSignupMode === 'restricted';

  useEffect(() => {
    if (
      searchParams?.mode === 'citizen' ||
      searchParams?.mode === 'department' ||
      searchParams?.mode === 'login'
    ) {
      if (searchParams.mode === 'department' && deptSignupDisabled) {
        setMode('login');
      } else {
        setMode(searchParams.mode);
      }
      setLoginMethod('password');
      setError(null);
    }
  }, [searchParams?.mode, deptSignupDisabled]);

  useEffect(() => {
    if (deptSignupDisabled && mode === 'department') {
      setMode('login');
      setError(null);
    }
  }, [deptSignupDisabled, mode]);

  useEffect(() => {
    if (!user || submitting || pendingRecoveryGate || pendingCitizenOnboarding) return;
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
  }, [user, submitting, pendingRecoveryGate, pendingCitizenOnboarding, searchParams?.join, navigate]);

  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const branding = bootstrap?.branding;
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);
  const joinTargetDept = searchParams?.join
    ? liveDepts.find((d) => d.slug === searchParams.join)
    : undefined;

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
      setSetupStep(2);
      return;
    }
    if (setupStep === 2) {
      setSetupStep(3);
    }
  };

  const handleNextDeptStep = () => {
    setError(null);
    if (deptSignupDisabled) {
      setError('Department desk self-registration is currently disabled by centre administration.');
      return;
    }
    if (deptSignupRestricted && !deptSignupCode.trim()) {
      setError('Enter the Department Authorization Code provided by centre administration.');
      return;
    }
    if (
      !deptName.trim() ||
      !deptCode.trim() ||
      !deptDesc.trim() ||
      !companyEmail.trim() ||
      !companyPhone.trim() ||
      !registrationNumber.trim() ||
      !officeLocation.trim()
    ) {
      setError('Fill in all department agency details and office location before continuing.');
      return;
    }
    if (!companyEmail.includes('@')) {
      setError('Enter a valid official department email.');
      return;
    }
    if (!deptLogoFile) {
      setError('Please upload your department or company logo to continue.');
      return;
    }
    setDeptStep(2);
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();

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
      form.append('supportPhone', supportPhone);
      form.append('name', fullName);
      form.append('email', email);
      if (recoveryEmail.trim()) form.append('recoveryEmail', recoveryEmail.trim());
      form.append('phone', phone);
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

  const handleCitizenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();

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
      const msg = 'Please accept the Terms & Conditions and Privacy Policy to register.';
      setError(msg);
      toast.warning(msg, {title: 'Terms Required'});
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.registerCitizen({
        name: fullName,
        email,
        phone,
        nationalId,
        location,
        password,
        passcode: citizenPasscode.trim() || undefined,
        acceptedTerms: true,
      });
      fireCelebrationConfetti();
      toast.success('Citizen account created.');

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
      if (chosenIds.length > 0) {
        await api.saveDepartmentSubscriptions(chosenIds, true);
      }
      const firstSlug =
        chosenIds.length > 0
          ? liveDepts.find((d) => d.id === chosenIds[0])?.slug || 'general'
          : 'general';

      setPendingCitizenOnboarding(null);
      signInWithSession(token, createdUser);
      void navigate({to: '/channels/$channelId', params: {channelId: firstSlug}});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save selected departments';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDepartmentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (deptSignupDisabled) {
      const msg = 'Department desk self-registration is disabled by centre administration.';
      setError(msg);
      toast.error(msg);
      return;
    }
    if (deptSignupRestricted && !deptSignupCode.trim()) {
      const msg = 'Department authorization code is required.';
      setError(msg);
      toast.warning(msg);
      return;
    }
    if (!deptLogoFile) {
      const msg = 'Please upload your department or company logo.';
      setError(msg);
      toast.warning(msg);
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
      const msg = 'Please accept the Terms & Conditions and Privacy Policy to register.';
      setError(msg);
      toast.warning(msg, {title: 'Terms Required'});
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('departmentName', deptName);
      form.append('shortCode', deptCode);
      form.append('description', deptDesc);
      form.append('companyEmail', companyEmail);
      form.append('companyPhone', companyPhone);
      form.append('registrationNumber', registrationNumber);
      form.append('officeLocation', officeLocation);
      form.append('counterNumber', counterNumber);
      form.append('floorWing', floorWing);
      form.append('accentColor', accentColor);
      form.append('logo', deptLogoFile);
      form.append('name', fullName);
      form.append('email', email);
      if (recoveryEmail.trim()) form.append('recoveryEmail', recoveryEmail.trim());
      form.append('phone', phone);
      form.append('nationalId', nationalId);
      form.append('password', password);
      form.append('acceptedTerms', 'true');
      if (deptSignupCode.trim()) form.append('signupCode', deptSignupCode.trim());

      const res = await api.registerDepartment(form);
      fireCelebrationConfetti();
      toast.success(`${res.department.name} desk registered.`);
      setSubmitting(false);
      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setPendingRecoveryGate({
          token: res.token,
          user: res.user,
          targetChannel: res.department.slug,
          codes: res.recoveryCodes,
          title: `Save ${res.department.shortCode} Officer Recovery Codes`,
        });
      } else {
        signInWithSession(res.token, res.user);
        void navigate({
          to: '/channels/$channelId',
          params: {channelId: res.department.slug},
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Department registration failed';
      setError(msg);
      toast.error(msg);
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

  const isCompactLoginView =
    !isFirstRunSetup &&
    !pendingCitizenOnboarding &&
    !pendingRecoveryGate &&
    mode === 'login';

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader
        branding={branding}
        activeTab={mode}
        isFirstRunSetup={
          isFirstRunSetup || Boolean(pendingCitizenOnboarding) || Boolean(pendingRecoveryGate)
        }
        onSelectAuthMode={(nextMode) => {
          setMode(nextMode);
          setLoginMethod('password');
          resetFeedback();
        }}
        joinSlug={searchParams?.join}
      />

      {!isOnline && (
        <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs font-medium text-red-900">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-red-600" />
            <span>You are offline. Reconnect to authenticate or complete registration.</span>
          </div>
        </div>
      )}

      {/* Focused Single-Column Auth Layout */}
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

          {!isFirstRunSetup &&
            !pendingCitizenOnboarding &&
            !pendingRecoveryGate && (
              <div className="mb-7 flex items-center gap-6 border-b border-neutral-200">
                {(
                  [
                    {id: 'login', label: 'Sign In'},
                    {id: 'citizen', label: 'Citizen Account'},
                    ...(!deptSignupDisabled
                      ? [{id: 'department' as const, label: 'Department Desk'}]
                      : []),
                  ] as const
                ).map((tab) => {
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setMode(tab.id);
                        setLoginMethod('password');
                        resetFeedback();
                      }}
                      className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition whitespace-nowrap ${
                        active
                          ? 'border-red-600 text-black'
                          : 'border-transparent text-neutral-500 hover:text-black'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}

          <div>
            <AnimatePresence>
              {searchParams?.join &&
                !isFirstRunSetup &&
                !pendingCitizenOnboarding &&
                !pendingRecoveryGate && (
                  <motion.div
                    key="join-banner"
                    {...bannerReveal}
                    className="mb-6 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-950"
                  >
                    <QrCode className="h-4 w-4 shrink-0 text-red-600" />
                    <span>
                      Joining{' '}
                      <span className="font-semibold text-black">
                        {joinTargetDept
                          ? `${joinTargetDept.name} (${joinTargetDept.shortCode})`
                          : searchParams.join}
                      </span>{' '}
                      chat room. Sign in or create a citizen account below to open your inquiry.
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
              {pendingCitizenOnboarding ? (
                <motion.div
                  key="citizen-dept-onboarding"
                  initial={{opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -8}}
                  transition={{duration: 0.16}}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                    <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                      Step 2 of 2
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-4 rounded-full bg-red-200" />
                      <span className="h-2 w-8 rounded-full bg-red-600" />
                    </div>
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-bold text-black">
                      Choose Huduma Departments to Add to Your Chats
                    </h2>
                    <p className="mt-1 text-sm text-neutral-600">
                      Pick the government departments you want to chat with personally. You can
                      add or remove departments anytime from your workspace.
                    </p>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                    <Input
                      type="search"
                      value={deptPickerSearch}
                      onChange={(e) => setDeptPickerSearch(e.target.value)}
                      placeholder="Search Huduma departments, counters, or services..."
                      className="pl-10"
                    />
                  </div>

                  <div className="max-h-[360px] divide-y divide-neutral-200 overflow-y-auto rounded-xl border border-neutral-200 bg-white">
                    {onboardingFilteredDepts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-600">
                        No departments match &ldquo;{deptPickerSearch}&rdquo;.
                      </div>
                    ) : (
                      onboardingFilteredDepts.map((dept) => {
                        const selected = selectedOnboardingDeptIds.includes(dept.id);
                        return (
                          <div
                            key={dept.id}
                            className="flex items-start justify-between gap-4 p-4 transition hover:bg-neutral-50"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              {dept.logoUrl ? (
                                <img
                                  src={dept.logoUrl}
                                  alt={dept.name}
                                  className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black">
                                  <Building2 className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display text-sm font-bold text-black">
                                    {dept.name}
                                  </span>
                                  <span className="font-mono text-[11px] font-semibold text-red-600">
                                    {dept.shortCode}
                                  </span>
                                </div>
                                <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600">
                                  {dept.description}
                                </p>
                                {(dept.counterNumber || dept.officeLocation) && (
                                  <div className="mt-1 text-[11px] text-neutral-500">
                                    {dept.counterNumber
                                      ? `Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                                      : ''}
                                    {dept.counterNumber && dept.officeLocation ? ' · ' : ''}
                                    {dept.officeLocation || ''}
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleOnboardingDept(dept.id)}
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
                                selected
                                  ? 'bg-red-600 text-white hover:bg-red-700'
                                  : 'border border-neutral-300 bg-white text-black hover:border-red-600 hover:text-red-600'
                              }`}
                            >
                              {selected ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Added</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>Add</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                        {selectedOnboardingDeptIds.length} selected
                      </span>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleCompleteCitizenOnboarding(true)}
                        className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline disabled:opacity-50"
                      >
                        Skip for now
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={submitting || !isOnline}
                      onClick={() => void handleCompleteCitizenOnboarding(false)}
                      className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                    >
                      <span>
                        {submitting
                          ? 'Opening Chats...'
                          : selectedOnboardingDeptIds.length > 0
                            ? `Continue to Chats (${selectedOnboardingDeptIds.length})`
                            : 'Continue to #general Lobby'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              ) : pendingRecoveryGate ? (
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
                  {/* Stepper Header */}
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
                            <span className="text-red-600">01.</span> Centre Identity & Location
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
                              Branch / Physical Location
                            </label>
                            <input
                              type="text"
                              required
                              value={centerLocation}
                              onChange={(e) => setCenterLocation(e.target.value)}
                              placeholder="e.g. Kenyatta Avenue, Nairobi"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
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
                              Support Phone Number
                            </label>
                            <input
                              type="tel"
                              required
                              value={supportPhone}
                              onChange={(e) => setSupportPhone(e.target.value)}
                              placeholder="+254 700 000 000"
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
                            <span className="text-red-600">02.</span> Centre Emblem & Preview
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
                            <input
                              type="password"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Strong password (8+ chars)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Confirm Password
                            </label>
                            <input
                              type="password"
                              required
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Re-enter password"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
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
                              <input
                                type="password"
                                required
                                value={adminPasscode}
                                onChange={(e) => setAdminPasscode(e.target.value)}
                                placeholder="Enter ADMIN_PASSCODE"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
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
              ) : mode === 'login' ? (
                <motion.div
                  key="login"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="font-display text-2xl font-bold text-slate-900">
                      {loginMethod === 'forgot' ? 'Account Recovery' : 'Sign In'}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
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
                        <span className="relative z-10">Email & Password</span>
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
                              <input
                                type="password"
                                required
                                value={newResetPassword}
                                onChange={(e) => setNewResetPassword(e.target.value)}
                                placeholder="Strong password (8+ chars)"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                Confirm New Password
                              </label>
                              <input
                                type="password"
                                required
                                value={confirmNewResetPassword}
                                onChange={(e) => setConfirmNewResetPassword(e.target.value)}
                                placeholder="Re-enter new password"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                              />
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
                            <input
                              type="password"
                              required
                              value={newResetPassword}
                              onChange={(e) => setNewResetPassword(e.target.value)}
                              placeholder="Strong password (8+ chars)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Confirm New Password
                            </label>
                            <input
                              type="password"
                              required
                              value={confirmNewResetPassword}
                              onChange={(e) => setConfirmNewResetPassword(e.target.value)}
                              placeholder="Re-enter new password"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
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
                            <input
                              type="password"
                              required
                              minLength={4}
                              maxLength={12}
                              value={loginPasscodeInput}
                              onChange={(e) => setLoginPasscodeInput(e.target.value)}
                              placeholder="Enter your 4–12 character passcode"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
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
                            <input
                              type="password"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Enter your password"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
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
                        <button
                          type="button"
                          onClick={() => {
                            setMode('citizen');
                            resetFeedback();
                          }}
                          className="font-semibold text-red-600 hover:underline"
                        >
                          Register as a Citizen
                        </button>
                        {!deptSignupDisabled && (
                          <>
                            {' '}
                            or{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setMode('department');
                                resetFeedback();
                              }}
                              className="font-semibold text-red-600 hover:underline"
                            >
                              Register a Department
                            </button>
                          </>
                        )}
                        .
                      </div>
                    </form>
                  )}
                </motion.div>
              ) : mode === 'citizen' ? (
                <motion.form
                  key="citizen"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  onSubmit={(e) => void handleCitizenRegister(e)}
                  className="space-y-5"
                >
                  {liveDepts.length > 0 && (
                    <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                      <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                        Step 1 of 2
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-8 rounded-full bg-red-600" />
                        <span className="h-2 w-4 rounded-full bg-neutral-200" />
                      </div>
                    </div>
                  )}

                  <div>
                    <h2 className="font-display text-2xl font-bold text-black">
                      Citizen / Client Registration
                    </h2>
                    <p className="mt-1 text-sm text-neutral-600">
                      Provide your verified details and optionally set a quick passcode. Next, you
                      will pick the Huduma departments to add to your chats.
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
                        placeholder="Full Legal Name"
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
                        placeholder="+254 7XX XXX XXX"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        National ID / Passport Number
                      </label>
                      <input
                        type="text"
                        required
                        value={nationalId}
                        onChange={(e) => setNationalId(e.target.value)}
                        placeholder="e.g. 34567890"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        County / Residence Location
                      </label>
                      <input
                        type="text"
                        required
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g. Westlands, Nairobi"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="citizen@example.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Strong password (8+ chars)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <PasswordStrengthHints
                        password={password}
                        confirmPassword={confirmPassword}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Quick Login Passcode (optional, 4–12 characters or digits)
                      </label>
                      <input
                        type="password"
                        minLength={4}
                        maxLength={12}
                        value={citizenPasscode}
                        onChange={(e) => setCitizenPasscode(e.target.value)}
                        placeholder="e.g. 2580 or custom quick PIN"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Enables fast Client Passcode login using your phone number, National ID, or
                        email.
                      </p>
                    </div>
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
                      {submitting ? 'Creating Citizen Account...' : 'Create Citizen Account'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>

                  <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        resetFeedback();
                      }}
                      className="font-semibold text-red-600 hover:underline"
                    >
                      Sign In
                    </button>
                    .
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="department"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.16}}
                  onSubmit={(e) => void handleDepartmentRegister(e)}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                    <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                      Step {deptStep} of 2
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[1, 2].map((s) => (
                        <span
                          key={s}
                          className={`h-2 rounded-full transition-all ${
                            s === deptStep
                              ? 'w-8 bg-red-600'
                              : s < deptStep
                                ? 'w-4 bg-red-200'
                                : 'w-4 bg-neutral-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {deptStep === 1 ? (
                    <div className="space-y-5">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-black">
                          <span className="text-red-600">01.</span> Department Details & Huduma
                          Counter
                        </h2>
                        <p className="mt-1 text-sm text-neutral-600">
                          Provide your agency identity, counter number, physical branch location,
                          and official logo.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Department / Company Name
                          </label>
                          <input
                            type="text"
                            required
                            value={deptName}
                            onChange={(e) => setDeptName(e.target.value)}
                            placeholder="e.g. Kenya Revenue Authority"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="col-span-2">
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Short Code
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={6}
                              value={deptCode}
                              onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                              placeholder="KRA"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Accent
                            </label>
                            <input
                              type="color"
                              value={accentColor}
                              onChange={(e) => setAccentColor(e.target.value)}
                              className="h-[42px] w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Services Description
                          </label>
                          <input
                            type="text"
                            required
                            value={deptDesc}
                            onChange={(e) => setDeptDesc(e.target.value)}
                            placeholder="Describe the citizen services handled in this room"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Official Department Email
                          </label>
                          <input
                            type="email"
                            required
                            value={companyEmail}
                            onChange={(e) => setCompanyEmail(e.target.value)}
                            placeholder="desk@agency.go.ke"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Department Phone Line
                          </label>
                          <input
                            type="tel"
                            required
                            value={companyPhone}
                            onChange={(e) => setCompanyPhone(e.target.value)}
                            placeholder="+254 20 000 000"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Agency / Registration Number
                          </label>
                          <input
                            type="text"
                            required
                            value={registrationNumber}
                            onChange={(e) => setRegistrationNumber(e.target.value)}
                            placeholder="e.g. GOV-AG-402"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Huduma Centre Location
                          </label>
                          <input
                            type="text"
                            required
                            value={officeLocation}
                            onChange={(e) => setOfficeLocation(e.target.value)}
                            placeholder="e.g. Huduma GPO Nairobi"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Counter Number (optional)
                          </label>
                          <input
                            type="text"
                            value={counterNumber}
                            onChange={(e) => setCounterNumber(e.target.value)}
                            placeholder="e.g. Counter 14"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Floor / Wing (optional)
                          </label>
                          <input
                            type="text"
                            value={floorWing}
                            onChange={(e) => setFloorWing(e.target.value)}
                            placeholder="e.g. Ground Floor, East Wing"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Department / Company Logo (Required)
                          </label>
                          <label className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-3 transition hover:border-red-500">
                            {deptLogoPreview ? (
                              <img
                                src={deptLogoPreview}
                                alt="Department logo preview"
                                className="h-11 w-11 rounded-lg object-cover"
                              />
                            ) : (
                              <ImagePlus className="h-5 w-5 text-slate-400" />
                            )}
                            <span className="text-xs text-slate-600">
                              {deptLogoFile
                                ? deptLogoFile.name
                                : 'Upload official department logo (PNG, JPG, WEBP, SVG)'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleFilePreview(
                                  e.target.files?.[0],
                                  setDeptLogoFile,
                                  setDeptLogoPreview,
                                )
                              }
                            />
                          </label>
                        </div>
                        {deptSignupRestricted && (
                          <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3.5">
                            <label className="mb-1.5 block text-xs font-semibold text-amber-950">
                              Department Authorization Code (Required)
                            </label>
                            <input
                              type="text"
                              required
                              value={deptSignupCode}
                              onChange={(e) => setDeptSignupCode(e.target.value)}
                              placeholder="Enter the authorization code issued by an administrator or manager"
                              className="w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                            />
                            <p className="mt-1 text-[11px] text-amber-900">
                              Department desk registration is currently restricted to approved
                              agencies with an active access code.
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={handleNextDeptStep}
                          className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                        >
                          <span>Continue to Officer Account</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-black">
                          <span className="text-red-600">02.</span> Department Officer Credentials
                        </h2>
                        <p className="mt-1 text-sm text-neutral-600">
                          Create the primary officer login for {deptName} ({deptCode}). You will
                          manage #general and all personal client chats for your desk.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Officer Full Name
                          </label>
                          <input
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Officer Full Name"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Officer Login Email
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

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Officer Phone Number
                          </label>
                          <input
                            type="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+254 7XX XXX XXX"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Officer Staff / National ID
                          </label>
                          <input
                            type="text"
                            required
                            value={nationalId}
                            onChange={(e) => setNationalId(e.target.value)}
                            placeholder="Staff or ID Number"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Recovery Email (optional)
                          </label>
                          <input
                            type="email"
                            value={recoveryEmail}
                            onChange={(e) => setRecoveryEmail(e.target.value)}
                            placeholder="backup-desk@agency.go.ke"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Password
                          </label>
                          <input
                            type="password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Strong password (8+ chars)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Confirm Password
                          </label>
                          <input
                            type="password"
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter password"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <PasswordStrengthHints
                            password={password}
                            confirmPassword={confirmPassword}
                          />
                        </div>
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

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDeptStep(1);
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
                            {submitting
                              ? 'Opening Department Room...'
                              : 'Register Department & Open Room'}
                          </span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('login');
                            resetFeedback();
                          }}
                          className="font-semibold text-red-600 hover:underline"
                        >
                          Sign In
                        </button>
                        .
                      </div>
                    </div>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
