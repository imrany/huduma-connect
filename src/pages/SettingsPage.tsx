import {useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Camera,
  Check,
  Copy,
  Database,
  Download,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {bannerReveal, staggerContainer, staggerItem} from '../lib/motion.ts';
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '../lib/notificationSound.ts';
import {clearAllOfflineCache} from '../lib/offlineDb.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone} from '../lib/phone.ts';
import {
  isPushSubscribed,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '../lib/pushClient.ts';

const AVATAR_SWATCHES = [
  '#DC2626',
  '#0A0A0A',
  '#0284C7',
  '#D97706',
  '#DB2777',
  '#7C3AED',
  '#0D9488',
  '#4F46E5',
];

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline, outboxCount, isSyncingOutbox, syncOutbox, refreshUser} =
    useHuduma();
  const toast = useToast();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [nationalId, setNationalId] = useState(user?.nationalId || '');
  const [location, setLocation] = useState(user?.location || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#DC2626');
  const [emailNotifications, setEmailNotifications] = useState(
    user?.emailNotifications ?? true,
  );
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showError = (msg: string | null) => {
    setErrorMsg(msg);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    if (msg) {
      errorTimerRef.current = setTimeout(() => setErrorMsg(null), 2000);
    }
  };

  useEffect(() => {
    return () => {
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    };
  }, []);
  
  // Security & Recovery state
  const [recoveryEmail, setRecoveryEmail] = useState(user?.recoveryEmail || '');
  const [remainingCodes, setRemainingCodes] = useState<number | null>(null);
  const [hasPasscode, setHasPasscode] = useState<boolean>(Boolean(user?.hasPasscode));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [passcodeValue, setPasscodeValue] = useState('');
  const [passcodePassword, setPasscodePassword] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [securitySaving, setSecuritySaving] = useState(false);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    setName(user.name);
    setPhone(user.phone || '');
    setNationalId(user.nationalId || '');
    setLocation(user.location || '');
    setAvatarColor(user.avatarColor);
    setEmailNotifications(user.emailNotifications);
    setRecoveryEmail(user.recoveryEmail || '');
    setHasPasscode(Boolean(user.hasPasscode));
    void isPushSubscribed().then(setPushSubscribed);
    void api
      .getSecurityStatus()
      .then((sec) => {
        setRecoveryEmail(sec.recoveryEmail || '');
        setRemainingCodes(sec.remainingRecoveryCodes);
        setHasPasscode(sec.hasPasscode);
      })
      .catch(() => {});
  }, [user, isAuthLoading, navigate]);

  if (isAuthLoading || !user) return null;

  const isReadOnlyManager = user.role === 'manager';
  const roleLabel =
    user.role === 'admin'
      ? 'Primary Administrator'
      : user.role === 'manager'
        ? 'Manager (Read-Only Monitor)'
        : user.role === 'department'
          ? 'Department Officer'
          : 'Citizen';

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      const msg = 'Profile photo must be smaller than 5MB.';
      setErrorMsg(msg);
      toast.warning(msg);
      return;
    }
    setUploadingAvatar(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await api.uploadAvatar(file);
      await refreshUser();
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['admin-overview']});
      const msg = user.avatarUrl
        ? 'Profile photo replaced and previous photo removed.'
        : 'Profile photo uploaded.';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upload profile photo';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await api.deleteAvatar();
      await refreshUser();
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['admin-overview']});
      const msg = 'Profile photo removed.';
      setStatusMsg(msg);
      toast.info(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to remove profile photo';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);

    let normalizedPhone = '';
    if (phone.trim()) {
      const phoneCheck = validateKenyanPhone(phone);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number.';
        setErrorMsg(msg);
        toast.warning(msg);
        return;
      }
      normalizedPhone = phoneCheck.normalized;
    }

    setSaving(true);
    try {
      await api.updatePreferences({
        name,
        phone: normalizedPhone,
        nationalId,
        location,
        avatarColor,
        emailNotifications,
      });
      if (normalizedPhone) setPhone(normalizedPhone);
      await refreshUser();
      const msg = 'Profile and notification preferences saved.';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save preferences';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePush = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      if (pushSubscribed) {
        await unsubscribeFromWebPush();
        await api.updatePreferences({pushNotifications: false});
        setPushSubscribed(false);
        const msg = 'Web Push notifications disabled on this device.';
        setStatusMsg(msg);
        toast.info(msg);
      } else {
        await subscribeToWebPush();
        await api.updatePreferences({pushNotifications: true});
        setPushSubscribed(true);
        const msg = 'Web Push notifications enabled on this device.';
        setStatusMsg(msg);
        toast.success(msg);
      }
      await refreshUser();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Push permission error';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const handleTestPush = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.testPush();
      if (res.sent > 0) {
        const msg = `Test notification dispatched to ${res.sent} device(s).`;
        setStatusMsg(msg);
        toast.success(msg);
      } else {
        const msg = 'No active push subscription found on server. Enable Web Push first.';
        setStatusMsg(msg);
        toast.warning(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send test push';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      playNotificationSound('success', true);
      toast.success('Notification sound alerts enabled.', {silent: true});
    } else {
      toast.info('Notification sound alerts muted.', {silent: true});
    }
  };

  const handleTestSound = () => {
    playNotificationSound('info', true);
    toast.info('Playing notification chime.', {silent: true});
  };

  const handleClearOfflineCache = async () => {
    await clearAllOfflineCache();
    const msg = 'Local IndexedDB message cache cleared.';
    setStatusMsg(msg);
    toast.info(msg);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.valid) {
      const msg = strength.error || 'Please choose a strong password.';
      setErrorMsg(msg);
      toast.warning(msg, {title: 'Weak Password'});
      return;
    }
    if (newPassword !== confirmNewPassword) {
      const msg = 'New password and confirmation do not match.';
      setErrorMsg(msg);
      toast.warning(msg, {title: 'Password Mismatch'});
      return;
    }

    setSecuritySaving(true);
    try {
      const res = await api.changePassword({currentPassword, newPassword});
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setStatusMsg(res.message);
      toast.success(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update password';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleUpdateRecoveryEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSecuritySaving(true);
    try {
      const res = await api.updateRecoveryEmail({
        recoveryEmail,
        currentPassword: recoveryPassword,
      });
      setRecoveryEmail(res.recoveryEmail);
      setRecoveryPassword('');
      await refreshUser();
      const msg = 'Recovery email address updated.';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update recovery email';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleRegenerateCodes = async () => {
    if (!recoveryPassword) {
      const msg = 'Enter your current password in the recovery section first to rotate codes.';
      setErrorMsg(msg);
      toast.warning(msg);
      return;
    }
    setStatusMsg(null);
    setErrorMsg(null);
    setSecuritySaving(true);
    try {
      const res = await api.regenerateRecoveryCodes({currentPassword: recoveryPassword});
      setFreshRecoveryCodes(res.recoveryCodes);
      setRemainingCodes(res.remainingRecoveryCodes);
      setRecoveryPassword('');
      const msg = 'New single-use recovery codes generated. Save them offline now.';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate recovery codes';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!freshRecoveryCodes) return;
    await navigator.clipboard.writeText(freshRecoveryCodes.join('\n'));
    setCopiedCodes(true);
    toast.success('Recovery codes copied to clipboard.');
    window.setTimeout(() => setCopiedCodes(false), 2000);
  };

  const handleDownloadRecoveryCodes = () => {
    if (!freshRecoveryCodes) return;
    const text = [
      `Huduma Hub — Account Recovery Codes`,
      `Account: ${user.email} (${user.role})`,
      `Recovery Email: ${recoveryEmail || user.email}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...freshRecoveryCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `huduma-hub-recovery-codes-${user.role}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded huduma-hub-recovery-codes-${user.role}.txt`);
  };

  const handleUpdatePasscode = async (e: React.FormEvent, clear = false) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSecuritySaving(true);
    try {
      const res = await api.updateClientPasscode({
        currentPassword: passcodePassword,
        passcode: clear ? '' : passcodeValue,
      });
      setHasPasscode(res.hasPasscode);
      setPasscodeValue('');
      setPasscodePassword('');
      await refreshUser();
      const msg = res.hasPasscode
        ? 'Client quick login passcode saved.'
        : 'Client quick login passcode removed.';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update passcode';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSecuritySaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      <motion.main
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="mx-auto max-w-4xl px-6 py-8 sm:py-10"
      >
        {/* Top Back Button + Install Action */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
            }
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Channels</span>
          </Button>
          <PWAInstallButton />
        </div>

        {/* Page Titles */}
        <div className="mt-5 pb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight text-black sm:text-3xl">
            Account &amp; Notifications
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage your profile identity, push &amp; audio alerts, password security, and offline sync cache.
          </p>
        </div>

        <AnimatePresence>
          {statusMsg && (
            <motion.div
              key="settings-status"
              {...bannerReveal}
              className="mb-6 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm text-black"
            >
              <Check className="h-4 w-4 shrink-0 text-red-600" />
              <span>{statusMsg}</span>
            </motion.div>
          )}

          {errorMsg && (
            <motion.div
              key="settings-error"
              {...bannerReveal}
              className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Card-free sections separated cleanly with hairline borders */}
        <div className="divide-y divide-neutral-200 border-t border-neutral-200">
          {/* Section 1: Identity, Profile Photo & Email Alerts */}
          <motion.section variants={staggerItem} className="py-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  name={name || user.name}
                  color={avatarColor}
                  src={user.avatarUrl}
                  size="lg"
                />
                <div>
                  <h2 className="font-display text-lg font-semibold text-black">
                    Identity &amp; Profile Photo
                  </h2>
                  <p className="text-xs text-neutral-600">
                    {user.email} · Role:{' '}
                    <span className="font-semibold text-red-600">{roleLabel}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleAvatarSelected(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingAvatar || !isOnline}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <Camera className="h-3.5 w-3.5 text-red-600" />
                  <span>
                    {uploadingAvatar
                      ? 'Uploading...'
                      : user.avatarUrl
                        ? 'Change Photo'
                        : 'Upload Photo'}
                  </span>
                </Button>
                {user.avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={uploadingAvatar || !isOnline}
                    onClick={() => void handleRemoveAvatar()}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-neutral-500" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>
            </div>

            {isReadOnlyManager && (
              <div className="mb-5 border-b border-neutral-200 pb-4 text-xs text-neutral-700">
                Manager accounts are strictly read-only monitoring accounts. Contact the primary
                Centre Administrator if your account details or password need updating.
              </div>
            )}

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Full Name
                  </label>
                  <Input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Phone Number
                  </label>
                  <Input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+254 7XX XXX XXX"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    National ID / Staff Number
                  </label>
                  <Input
                    type="text"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    County / Location
                  </label>
                  <Input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                    Avatar Color
                  </label>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {AVATAR_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setAvatarColor(swatch)}
                        style={{backgroundColor: swatch}}
                        className={`h-8 w-8 rounded-full transition ${
                          avatarColor === swatch
                            ? 'ring-2 ring-black ring-offset-2 ring-offset-white'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 border-t border-neutral-100 pt-4">
                <input
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600 focus:ring-red-600"
                />
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-black">
                    <Mail className="h-4 w-4 text-red-600" />
                    <span>Email Notifications</span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">
                    Receive email updates when department officers reply to your inquiries or when
                    official notices are broadcast.
                  </p>
                </div>
              </label>

              {!isReadOnlyManager && (
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving || !isOnline}>
                    {saving ? 'Saving...' : 'Save Preferences'}
                  </Button>
                </div>
              )}
            </form>
          </motion.section>

          {/* Section 2: Web Push & Audio Notifications */}
          <motion.section variants={staggerItem} className="space-y-5 py-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {pushSubscribed ? (
                  <Bell className="h-5 w-5 text-red-600" />
                ) : (
                  <BellOff className="h-5 w-5 text-neutral-400" />
                )}
                <div>
                  <h2 className="font-display text-lg font-semibold text-black">
                    Web Push &amp; Notification Audio
                  </h2>
                  <p className="text-xs text-neutral-500">
                    {pushSubscribed
                      ? 'Active on this browser — alerts arrive with sound even in the background.'
                      : 'Not subscribed to background browser push yet on this device.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {pushSubscribed && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleTestPush()}
                    disabled={!isOnline}
                  >
                    <Send className="h-3.5 w-3.5 text-red-600" />
                    <span>Send Test Push</span>
                  </Button>
                )}
                <Button
                  variant={pushSubscribed ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() => void handleTogglePush()}
                  disabled={!isOnline}
                >
                  {pushSubscribed ? 'Disable Push' : 'Enable Push Alerts'}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 pt-5">
              <div className="flex items-center gap-3">
                {soundEnabled ? (
                  <Volume2 className="h-5 w-5 text-red-600" />
                ) : (
                  <VolumeX className="h-5 w-5 text-neutral-400" />
                )}
                <div>
                  <div className="text-sm font-medium text-black">
                    In-App &amp; Web Push Alert Chimes
                  </div>
                  <p className="text-xs text-neutral-500">
                    {soundEnabled
                      ? 'Audible chime plays when incoming messages or push notifications arrive.'
                      : 'Notification chimes are currently muted on this device.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <Button variant="outline" size="sm" onClick={handleTestSound}>
                  <Volume2 className="h-3.5 w-3.5 text-red-600" />
                  <span>Test Sound</span>
                </Button>
                <Button
                  variant={soundEnabled ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={handleToggleSound}
                >
                  {soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
                </Button>
              </div>
            </div>
          </motion.section>

          {/* Section 3: Security & Account Recovery */}
          <motion.section variants={staggerItem} className="py-8">
            <div className="flex items-center gap-3 pb-5">
              <ShieldCheck className="h-5 w-5 text-red-600" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Security &amp; Account Recovery
                </h2>
                <p className="text-xs text-slate-500">
                  {user.role === 'citizen'
                    ? 'Update your account password or manage your quick client login passcode.'
                    : 'Manage your password, recovery email, and single-use backup recovery codes.'}
                </p>
              </div>
            </div>

            <div className="space-y-8">
              {/* Password Change */}
              <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Lock className="h-4 w-4 text-slate-500" />
                  <span>Change Password</span>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Current Password
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      New Password
                    </label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Strong password (8+ chars)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>
                </div>
                <PasswordStrengthHints
                  password={newPassword}
                  confirmPassword={confirmNewPassword}
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isReadOnlyManager || securitySaving || !isOnline}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Update Password
                  </button>
                </div>
              </form>

              {/* Admin & Department Recovery Email + Backup Recovery Codes */}
              {(user.role === 'admin' || user.role === 'department') && (
                <div className="space-y-5 border-t border-neutral-200 pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-black">
                      <KeyRound className="h-4 w-4 text-red-600" />
                      <span>Recovery Email &amp; Backup Codes</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                      {remainingCodes !== null
                        ? `${remainingCodes} unused recovery code${remainingCodes === 1 ? '' : 's'} remaining`
                        : ''}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => void handleUpdateRecoveryEmail(e)}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Recovery Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="backup@agency.go.ke"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Confirm Current Password
                      </label>
                      <input
                        type="password"
                        required
                        value={recoveryPassword}
                        onChange={(e) => setRecoveryPassword(e.target.value)}
                        placeholder="Required to save email or rotate codes"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => void handleRegenerateCodes()}
                        disabled={securitySaving || !isOnline}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        Generate New Recovery Codes
                      </button>
                      <button
                        type="submit"
                        disabled={securitySaving || !isOnline}
                        className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      >
                        Save Recovery Email
                      </button>
                    </div>
                  </form>

                  {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
                    <div className="space-y-3 border-t border-red-200 bg-red-50/50 p-4">
                      <div className="text-xs font-semibold text-red-900">
                        New Single-Use Recovery Codes (shown once — previous codes are invalidated)
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {freshRecoveryCodes.map((code) => (
                          <div
                            key={code}
                            className="border border-red-200 bg-white px-3 py-2 font-mono text-xs font-semibold tracking-wider text-black tabular-nums"
                          >
                            {code}
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyRecoveryCodes()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>{copiedCodes ? 'Copied' : 'Copy All'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadRecoveryCodes}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download .txt</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Citizen Quick Login Passcode */}
              {user.role === 'citizen' && (
                <div className="space-y-4 border-t border-neutral-200 pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-black">
                      <KeyRound className="h-4 w-4 text-red-600" />
                      <span>Client Quick Login Passcode</span>
                    </div>
                    <span className="text-xs font-medium text-slate-600">
                      {hasPasscode ? 'Passcode Active' : 'Not Configured'}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => void handleUpdatePasscode(e, false)}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        {hasPasscode
                          ? 'New Passcode (4–12 chars/digits)'
                          : 'Set Passcode (4–12 chars/digits)'}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        maxLength={12}
                        value={passcodeValue}
                        onChange={(e) => setPasscodeValue(e.target.value)}
                        placeholder="e.g. 2580"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-900 focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Confirm Account Password
                      </label>
                      <input
                        type="password"
                        required
                        value={passcodePassword}
                        onChange={(e) => setPasscodePassword(e.target.value)}
                        placeholder="Enter account password"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-3 sm:col-span-2">
                      {hasPasscode && (
                        <button
                          type="button"
                          onClick={(e) => void handleUpdatePasscode(e, true)}
                          disabled={securitySaving || !isOnline || !passcodePassword}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Disable Passcode
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={securitySaving || !isOnline}
                        className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      >
                        {hasPasscode ? 'Update Passcode' : 'Enable Quick Passcode'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </motion.section>

          {/* Section 4: Offline-First Sync & Cache */}
          <motion.section variants={staggerItem} className="py-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Database className="h-5 w-5 text-red-600" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-black">
                    Offline-First Sync &amp; Cache
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Queued offline messages:{' '}
                    <span className="font-mono text-black tabular-nums">{outboxCount}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {outboxCount > 0 && isOnline && (
                  <Button
                    size="sm"
                    onClick={() => void syncOutbox()}
                    disabled={isSyncingOutbox}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncingOutbox ? 'animate-spin' : ''}`} />
                    <span>Sync Queued Messages</span>
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleClearOfflineCache()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Local Cache</span>
                </Button>
              </div>
            </div>
          </motion.section>
        </div>
      </motion.main>
    </div>
  );
};
