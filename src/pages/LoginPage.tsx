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
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useState} from 'react';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type UserProfile} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';

type AuthMode = 'login' | 'citizen' | 'department';
type LoginMethod = 'password' | 'passcode' | 'forgot';
type RecoveryMethod = 'email' | 'code';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {mode?: string};
  const {user, isOnline, signInWithSession} = useHuduma();

  const {data: bootstrap, isLoading: loadingBootstrap} = useQuery({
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
  const [citizenPasscode, setCitizenPasscode] = useState('');

  // Client passcode login + Admin/Dept password reset fields
  const [clientIdentifier, setClientIdentifier] = useState('');
  const [loginPasscodeInput, setLoginPasscodeInput] = useState('');
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);
  const [emailResetCode, setEmailResetCode] = useState('');
  const [recoveryBackupCode, setRecoveryBackupCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');

  // Post-signup one-time recovery codes gate (Admin & Department)
  const [pendingRecoveryGate, setPendingRecoveryGate] = useState<{
    token: string;
    user: UserProfile;
    targetChannel: string;
    codes: string[];
    title: string;
  } | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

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
  const [accentColor, setAccentColor] = useState('#059669');
  const [deptLogoFile, setDeptLogoFile] = useState<File | null>(null);
  const [deptLogoPreview, setDeptLogoPreview] = useState<string | null>(null);

  useEffect(() => {
    if (
      searchParams?.mode === 'citizen' ||
      searchParams?.mode === 'department' ||
      searchParams?.mode === 'login'
    ) {
      setMode(searchParams.mode);
      setLoginMethod('password');
      setError(null);
    }
  }, [searchParams?.mode]);

  useEffect(() => {
    if (user && !submitting && !pendingRecoveryGate) {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, submitting, pendingRecoveryGate, navigate]);

  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const branding = bootstrap?.branding;
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);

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
    setSubmitting(true);
    try {
      const form = new FormData();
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
      if (adminPasscode) form.append('passcode', adminPasscode);
      if (appLogoFile) form.append('logo', appLogoFile);

      const res = await api.claimAdmin(form);
      fireCelebrationConfetti();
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
      setError(err instanceof Error ? err.message : 'Initial setup failed');
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    setSubmitting(true);
    try {
      if (loginMethod === 'passcode') {
        const res = await api.loginWithPasscode({
          identifier: clientIdentifier,
          passcode: loginPasscodeInput,
        });
        signInWithSession(res.token, res.user);
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      } else {
        const res = await api.login({email, password});
        signInWithSession(res.token, res.user);
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dispatch reset code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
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
      setLoginMethod('password');
      setPassword('');
      setEmailResetCode('');
      setRecoveryBackupCode('');
      setNewResetPassword('');
      setRecoveryEmailSent(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCitizenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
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
      });
      fireCelebrationConfetti();
      signInWithSession(res.token, res.user);
      window.setTimeout(() => {
        setSubmitting(false);
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      }, 500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Citizen registration failed');
      setSubmitting(false);
    }
  };

  const handleDepartmentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (!deptLogoFile) {
      setError('Please upload your department or company logo.');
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

      const res = await api.registerDepartment(form);
      fireCelebrationConfetti();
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
      setError(err instanceof Error ? err.message : 'Department registration failed');
      setSubmitting(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!pendingRecoveryGate) return;
    await navigator.clipboard.writeText(pendingRecoveryGate.codes.join('\n'));
    setCopiedCodes(true);
    window.setTimeout(() => setCopiedCodes(false), 2000);
  };

  const handleDownloadRecoveryCodes = () => {
    if (!pendingRecoveryGate) return;
    const text = [
      `${branding?.appName || 'Huduma Connect'} — Account Recovery Codes`,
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
    link.download = `huduma-recovery-codes-${pendingRecoveryGate.user.role}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmRecoveryGate = () => {
    if (!pendingRecoveryGate) return;
    const {token, user: createdUser, targetChannel} = pendingRecoveryGate;
    setPendingRecoveryGate(null);
    signInWithSession(token, createdUser);
    void navigate({to: '/channels/$channelId', params: {channelId: targetChannel}});
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Single-line Brand Title */}
          <div className="flex items-center gap-3 shrink-0">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.appName}
                className="h-8 w-8 rounded-lg border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <ShieldCheck className="h-4 w-4" />
              </div>
            )}
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              {branding?.appName || 'Huduma Connect'}
            </span>
          </div>

          {/* Zone 2: Clean Single-Line Text Navigation */}
          <nav className="hidden items-center gap-6 md:flex">
            <Link
              to="/info"
              className="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 transition hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              About System
            </Link>
            {!isFirstRunSetup && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setLoginMethod('password');
                    resetFeedback();
                  }}
                  className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                    mode === 'login'
                      ? 'border-emerald-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('citizen');
                    resetFeedback();
                  }}
                  className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                    mode === 'citizen'
                      ? 'border-emerald-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Citizen Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('department');
                    resetFeedback();
                  }}
                  className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                    mode === 'department'
                      ? 'border-emerald-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Department Registration
                </button>
              </>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            {!isFirstRunSetup && mode !== 'login' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLoginMethod('password');
                  resetFeedback();
                }}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0 md:hidden"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile sub-nav */}
        <div className="flex items-center gap-6 overflow-x-auto border-t border-slate-100 px-6 py-2.5 md:hidden">
          <Link to="/info" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            About System
          </Link>
          {!isFirstRunSetup && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLoginMethod('password');
                  resetFeedback();
                }}
                className={`text-xs font-semibold whitespace-nowrap ${
                  mode === 'login' ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('citizen');
                  resetFeedback();
                }}
                className={`text-xs font-semibold whitespace-nowrap ${
                  mode === 'citizen' ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                Citizen Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('department');
                  resetFeedback();
                }}
                className={`text-xs font-semibold whitespace-nowrap ${
                  mode === 'department' ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                Department Registration
              </button>
            </>
          )}
        </div>
      </header>

      {!isOnline && (
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs font-medium text-amber-900">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. Reconnect to authenticate or complete registration.</span>
          </div>
        </div>
      )}

      {/* Open Card-Free Two-Column Editorial Layout */}
      <main className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Left Context Column: Real API Data Only */}
          <div className="lg:col-span-5">
            <h1
              className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
              style={{textWrap: 'balance'}}
            >
              {isFirstRunSetup
                ? 'Set up your Huduma service hub.'
                : branding?.appName || 'Huduma Connect'}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              {isFirstRunSetup
                ? 'Configure your centre identity and create the primary administrator account to launch the public lobby and department inquiry rooms.'
                : 'Connect in the public reception channel or open private inquiry rooms directly with registered service departments.'}
            </p>

            {/* Real-time API Metrics & Branding Info */}
            {!loadingBootstrap && bootstrap && (
              <div className="mt-8 space-y-6 border-t border-slate-200 pt-6">
                {bootstrap.hasAdmin && (
                  <>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {bootstrap.stats.departmentCount}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">Departments</div>
                      </div>
                      <div>
                        <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {bootstrap.stats.citizenCount}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">Citizens</div>
                      </div>
                      <div>
                        <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {bootstrap.stats.messageCount}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">Messages</div>
                      </div>
                    </div>

                    {(branding?.centerLocation || branding?.supportEmail || branding?.supportPhone) && (
                      <div className="space-y-1 border-t border-slate-200 pt-5 text-xs text-slate-600">
                        {branding.centerLocation && (
                          <div>
                            <span className="font-medium text-slate-900">Branch: </span>
                            {branding.centerLocation}
                          </div>
                        )}
                        {branding.supportEmail && (
                          <div>
                            <span className="font-medium text-slate-900">Support: </span>
                            {branding.supportEmail}
                            {branding.supportPhone ? ` · ${branding.supportPhone}` : ''}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Registered Departments Directory */}
                    <div className="border-t border-slate-200 pt-5">
                      <div className="text-xs font-semibold text-slate-900">
                        Registered Service Desks
                      </div>
                      {liveDepts.length === 0 ? (
                        <p className="mt-2 text-xs text-slate-500">
                          No departments registered yet. Departments can register their desk using
                          the Department Registration tab.
                        </p>
                      ) : (
                        <ul className="mt-3 divide-y divide-slate-200">
                          {liveDepts.map((dept) => (
                            <li key={dept.id} className="flex items-center gap-3 py-2.5">
                              {dept.logoUrl ? (
                                <img
                                  src={dept.logoUrl}
                                  alt={dept.name}
                                  className="h-8 w-8 rounded-lg border border-slate-200 object-cover shrink-0"
                                />
                              ) : (
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600">
                                  <Building2 className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-medium text-slate-900">
                                  {dept.name}
                                </div>
                                <div className="truncate text-xs text-slate-500">
                                  {dept.shortCode}
                                  {dept.counterNumber ? ` · Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}` : ''}
                                  {dept.floorWing ? ` · ${dept.floorWing}` : ''}
                                  {dept.officeLocation ? ` · ${dept.officeLocation}` : ''}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}

                {isFirstRunSetup && (
                  <div className="space-y-3 text-xs leading-relaxed text-slate-600">
                    <div className="font-semibold text-slate-900">Guided Setup Steps</div>
                    {[
                      {step: 1 as const, label: 'Centre Identity & Contacts'},
                      {step: 2 as const, label: 'Official Emblem & Preview'},
                      {step: 3 as const, label: 'Primary Administrator Account'},
                    ].map((item) => {
                      const active = setupStep === item.step;
                      const done = setupStep > item.step;
                      return (
                        <div
                          key={item.step}
                          className={`flex items-center gap-3 ${
                            active
                              ? 'font-semibold text-slate-900'
                              : done
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums ${
                              done
                                ? 'bg-emerald-600 text-white'
                                : active
                                  ? 'border-2 border-emerald-600 text-emerald-700'
                                  : 'border border-slate-300 text-slate-400'
                            }`}
                          >
                            {done ? <Check className="h-3.5 w-3.5" /> : item.step}
                          </span>
                          <span>{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Form Column: Open, Clean, Card-Free */}
          <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-12">
            {error && (
              <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
                <Check className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>{notice}</span>
              </div>
            )}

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
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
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
                      className="ml-auto inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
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
                  <div className="border-b border-slate-200 pb-4">
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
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
                                ? 'w-8 bg-emerald-600'
                                : step < setupStep
                                  ? 'w-4 bg-emerald-300 cursor-pointer'
                                  : 'w-4 bg-slate-200 cursor-default'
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
                          <h2 className="font-display text-2xl font-bold text-slate-900">
                            01. Centre Identity & Location
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            Enter the official Huduma Centre branch details displayed across the
                            public lobby and service notifications.
                          </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Centre / Application Name
                            </label>
                            <input
                              type="text"
                              required
                              value={appName}
                              onChange={(e) => setAppName(e.target.value)}
                              placeholder="e.g. Huduma Centre GPO Nairobi"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="button"
                            onClick={handleNextSetupStep}
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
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
                          <h2 className="font-display text-2xl font-bold text-slate-900">
                            02. Centre Emblem & Preview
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
                          <label className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-4 transition hover:border-emerald-500">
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
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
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
                          <h2 className="font-display text-2xl font-bold text-slate-900">
                            03. Primary Administrator Account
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              Password
                            </label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Minimum 6 characters"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                              />
                            </div>
                          )}
                        </div>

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
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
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
                  className="max-w-md space-y-6"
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
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                          loginMethod === 'password'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Email & Password
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLoginMethod('passcode');
                          resetFeedback();
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                          loginMethod === 'passcode'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Client Passcode</span>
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
                          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            recoveryMethod === 'email'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Recovery Email</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryMethod('code');
                            resetFeedback();
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                            recoveryMethod === 'code'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Recovery Code</span>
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
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={submitting || !isOnline}
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              <Mail className="h-3.5 w-3.5 text-emerald-600" />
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
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                                New Password
                              </label>
                              <input
                                type="password"
                                required
                                minLength={6}
                                value={newResetPassword}
                                onChange={(e) => setNewResetPassword(e.target.value)}
                                placeholder="Minimum 6 characters"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={submitting || !isOnline}
                              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-wider text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium text-slate-700">
                              New Password
                            </label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={newResetPassword}
                              onChange={(e) => setNewResetPassword(e.target.value)}
                              placeholder="Minimum 6 characters"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={submitting || !isOnline}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                                className="text-xs font-medium text-emerald-700 hover:underline"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                        </>
                      )}

                      <button
                        type="submit"
                        disabled={submitting || !isOnline}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <span>
                          {submitting
                            ? 'Signing In...'
                            : loginMethod === 'passcode'
                              ? 'Sign In with Passcode'
                              : 'Sign In'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                        New here?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('citizen');
                            resetFeedback();
                          }}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Register as a Citizen
                        </button>{' '}
                        or{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('department');
                            resetFeedback();
                          }}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Register a Department
                        </button>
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
                  <div>
                    <h2 className="font-display text-2xl font-bold text-slate-900">
                      Citizen / Client Registration
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Provide your verified details and optionally set a quick passcode for faster
                      sign-ins.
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                        placeholder="citizen@example.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Enables fast Client Passcode login using your phone number, National ID, or
                        email.
                      </p>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !isOnline}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <span>
                      {submitting ? 'Creating Citizen Account...' : 'Create Citizen Account'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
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
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                      Step {deptStep} of 2
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[1, 2].map((s) => (
                        <span
                          key={s}
                          className={`h-2 rounded-full transition-all ${
                            s === deptStep
                              ? 'w-8 bg-emerald-600'
                              : s < deptStep
                                ? 'w-4 bg-emerald-300'
                                : 'w-4 bg-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {deptStep === 1 ? (
                    <div className="space-y-5">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-slate-900">
                          01. Department Details & Huduma Counter
                        </h2>
                        <p className="mt-1 text-sm text-slate-500">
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Department / Company Logo (Required)
                          </label>
                          <label className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-3 transition hover:border-emerald-500">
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
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={handleNextDeptStep}
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
                        >
                          <span>Continue to Officer Account</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div>
                        <h2 className="font-display text-2xl font-bold text-slate-900">
                          02. Department Officer Credentials
                        </h2>
                        <p className="mt-1 text-sm text-slate-500">
                          Create the primary officer login for {deptName} ({deptCode}). You will
                          manage #general and your private desk room.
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700">
                            Password
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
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
                            placeholder="backup-desk@agency.go.ke"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
                      </div>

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
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <span>
                            {submitting
                              ? 'Opening Department Room...'
                              : 'Register Department & Open Room'}
                          </span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
};
