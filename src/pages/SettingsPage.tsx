import {useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useId, useRef, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {staggerContainer, staggerItem} from '../lib/motion.ts';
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
  {value: '#DC2626', label: 'Red'},
  {value: '#0A0A0A', label: 'Black'},
  {value: '#0284C7', label: 'Blue'},
  {value: '#D97706', label: 'Amber'},
  {value: '#DB2777', label: 'Pink'},
  {value: '#7C3AED', label: 'Purple'},
  {value: '#0D9488', label: 'Teal'},
  {value: '#4F46E5', label: 'Indigo'},
];

/* ---------- Small building blocks ---------- */

const Section: React.FC<{
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}> = ({id, icon, title, description, children}) => (
  <motion.section
    id={id}
    variants={staggerItem}
    aria-labelledby={`${id}-title`}
    className="grid gap-6 py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10"
  >
    <header>
      <div className="flex items-center gap-2 text-neutral-900">
        <span className="text-neutral-500" aria-hidden>
          {icon}
        </span>
        <h2 id={`${id}-title`} className="font-display text-base font-semibold">
          {title}
        </h2>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{description}</p>
    </header>
    <div className="min-w-0 space-y-6">{children}</div>
  </motion.section>
);

const Field: React.FC<{
  label: string;
  hint?: string;
  error?: string | null;
  className?: string;
  children: (props: {id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean}) => React.ReactNode;
}> = ({label, hint, error, className, children}) => {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-neutral-800">
        {label}
      </label>
      {children({id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined})}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
};

const PasswordInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & {id?: string}
> = (props) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className="pr-10" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-red-600"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
};

const Switch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}> = ({checked, onChange, label, disabled}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onChange}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'bg-red-600' : 'bg-neutral-300'
    }`}
  >
    <span
      className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
        checked ? 'translate-x-5' : ''
      }`}
    />
  </button>
);

const SettingRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  control: React.ReactNode;
  extra?: React.ReactNode;
}> = ({icon, title, description, control, extra}) => (
  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
    <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
      <span className="mt-0.5 text-neutral-500" aria-hidden>
        {icon}
      </span>
      <div>
        <div className="text-sm font-medium text-neutral-900">{title}</div>
        <p className="mt-0.5 text-sm text-neutral-600">{description}</p>
        {extra && <div className="mt-2">{extra}</div>}
      </div>
    </div>
    {control}
  </div>
);

/* ---------- Page ---------- */

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    user,
    isAuthLoading,
    isOnline,
    outboxCount,
    isSyncingOutbox,
    syncOutbox,
    refreshUser,
    logout,
  } = useHuduma();
  const toast = useToast();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const syncedUserId = useRef<string | null>(null);

  // Profile
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [nationalId, setNationalId] = useState(user?.nationalId || '');
  const [location, setLocation] = useState(user?.location || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#DC2626');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Notifications
  const [emailNotifications, setEmailNotifications] = useState(user?.emailNotifications ?? true);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());

  // Security
  const [recoveryEmail, setRecoveryEmail] = useState(user?.recoveryEmail || '');
  const [remainingCodes, setRemainingCodes] = useState<number | null>(null);
  const [hasPasscode, setHasPasscode] = useState(Boolean(user?.hasPasscode));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [passcodeValue, setPasscodeValue] = useState('');
  const [passcodePassword, setPasscodePassword] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [securitySaving, setSecuritySaving] = useState(false);

  // Account
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Sync local form state once per signed-in user, so background refreshes
  // (e.g. after a photo upload) never wipe edits the person hasn't saved yet.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (syncedUserId.current === user.id) return;
    syncedUserId.current = user.id;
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

  const isReadOnly = user.role === 'manager';
  const canEditRecovery = user.role === 'admin' || user.role === 'department';
  const roleLabel =
    user.role === 'admin'
      ? 'Primary administrator'
      : user.role === 'manager'
        ? 'Manager (read-only)'
        : user.role === 'department'
          ? 'Department officer'
          : 'Citizen';

  const isDirty =
    name !== user.name ||
    phone !== (user.phone || '') ||
    nationalId !== (user.nationalId || '') ||
    location !== (user.location || '') ||
    avatarColor !== user.avatarColor;

  const failMessage = (err: unknown, fallback: string) =>
    err instanceof Error ? err.message : fallback;

  const invalidateAvatarQueries = () =>
    Promise.all(
      ['messages', 'inquiries', 'channels', 'admin-overview'].map((key) =>
        queryClient.invalidateQueries({queryKey: [key]}),
      ),
    );

  /* ----- Profile ----- */

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.warning('Choose a photo under 5 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      await api.uploadAvatar(file);
      await refreshUser();
      await invalidateAvatarQueries();
      toast.success(user.avatarUrl ? 'Profile photo replaced.' : 'Profile photo added.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not upload your photo. Try again.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      await api.deleteAvatar();
      await refreshUser();
      await invalidateAvatarQueries();
      toast.info('Profile photo removed.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not remove your photo. Try again.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError(null);

    let normalizedPhone = '';
    if (phone.trim()) {
      const check = validateKenyanPhone(phone);
      if (!check.valid) {
        setPhoneError(check.error || 'Enter a valid Kenyan phone number, e.g. +254 712 345 678.');
        return;
      }
      normalizedPhone = check.normalized;
    }

    setSaving(true);
    try {
      await api.updatePreferences({name, phone: normalizedPhone, nationalId, location, avatarColor});
      if (normalizedPhone) setPhone(normalizedPhone);
      await refreshUser();
      toast.success('Profile saved.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not save your profile. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setName(user.name);
    setPhone(user.phone || '');
    setNationalId(user.nationalId || '');
    setLocation(user.location || '');
    setAvatarColor(user.avatarColor);
    setPhoneError(null);
  };

  /* ----- Notifications ----- */

  const handleToggleEmail = async () => {
    const next = !emailNotifications;
    setEmailNotifications(next); // optimistic
    try {
      await api.updatePreferences({emailNotifications: next});
      await refreshUser();
      toast.success(next ? 'Email notifications on.' : 'Email notifications off.');
    } catch (err) {
      setEmailNotifications(!next);
      toast.error(failMessage(err, 'Could not update email notifications.'));
    }
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        await unsubscribeFromWebPush();
        await api.updatePreferences({pushNotifications: false});
        setPushSubscribed(false);
        toast.info('Push notifications off on this device.');
      } else {
        await subscribeToWebPush();
        await api.updatePreferences({pushNotifications: true});
        setPushSubscribed(true);
        toast.success('Push notifications on for this device.');
      }
      await refreshUser();
    } catch (err) {
      toast.error(
        failMessage(err, 'Could not change push settings. Check your browser permissions.'),
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    try {
      const res = await api.testPush();
      if (res.sent > 0) toast.success(`Test notification sent to ${res.sent} device(s).`);
      else toast.warning('No push subscription found. Turn on push notifications first.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not send a test notification.'));
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) playNotificationSound('success', true);
    toast[next ? 'success' : 'info'](next ? 'Sounds on.' : 'Sounds muted.', {silent: true});
  };

  /* ----- Offline cache ----- */

  const handleClearOfflineCache = async () => {
    const warning =
      outboxCount > 0
        ? `You have ${outboxCount} unsent message(s). Sync them first, or they may be lost.\n\nClear the local cache anyway?`
        : 'Clear cached messages from this device? They will reload when you are online.';
    if (!window.confirm(warning)) return;
    await clearAllOfflineCache();
    toast.info('Local cache cleared.');
  };

  /* ----- Security ----- */

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.valid) {
      setPasswordError(strength.error || 'Choose a stronger password.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('The new passwords do not match.');
      return;
    }
    setSecuritySaving(true);
    try {
      const res = await api.changePassword({currentPassword, newPassword});
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.success(res.message);
    } catch (err) {
      setPasswordError(failMessage(err, 'Could not update your password. Check your current password.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleUpdateRecoveryEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecuritySaving(true);
    try {
      const res = await api.updateRecoveryEmail({recoveryEmail, currentPassword: recoveryPassword});
      setRecoveryEmail(res.recoveryEmail);
      setRecoveryPassword('');
      await refreshUser();
      toast.success('Recovery email saved.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not save the recovery email.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleRegenerateCodes = async () => {
    if (
      !window.confirm(
        'Generating new codes invalidates all your current recovery codes. Continue?',
      )
    )
      return;
    setSecuritySaving(true);
    try {
      const res = await api.regenerateRecoveryCodes({currentPassword: recoveryPassword});
      setFreshRecoveryCodes(res.recoveryCodes);
      setRemainingCodes(res.remainingRecoveryCodes);
      setRecoveryPassword('');
      toast.success('New recovery codes generated. Save them now.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not generate recovery codes.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!freshRecoveryCodes) return;
    try {
      await navigator.clipboard.writeText(freshRecoveryCodes.join('\n'));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      toast.error('Could not copy. Use Download instead.');
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!freshRecoveryCodes) return;
    const text = [
      'Huduma Hub — Account Recovery Codes',
      `Account: ${user.email} (${user.role})`,
      `Recovery email: ${recoveryEmail || user.email}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...freshRecoveryCodes.map((c, i) => `${i + 1}. ${c}`),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `huduma-hub-recovery-codes-${user.role}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleUpdatePasscode = async (e: React.FormEvent | React.MouseEvent, clear = false) => {
    e.preventDefault();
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
      toast.success(res.hasPasscode ? 'Quick-login passcode saved.' : 'Quick-login passcode removed.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not update the passcode.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  /* ----- Account ----- */

  const handleSignOut = () => {
    logout();
    void navigate({to: '/login'});
  };

  const closeDeleteAccount = () => {
    if (deleting) return;
    setShowDeleteAccount(false);
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      // Needs a matching server endpoint: it should verify the password, then remove the account.
      const deleteMyAccount = (
        api as unknown as {
          deleteMyAccount?: (input: {currentPassword: string}) => Promise<unknown>;
        }
      ).deleteMyAccount;
      if (typeof deleteMyAccount !== 'function') {
        throw new Error('Account deletion isn’t available yet. Contact your administrator.');
      }
      await deleteMyAccount.call(api, {currentPassword: deletePassword});
      toast.info('Your account was deleted.');
      logout();
      void navigate({to: '/login'});
    } catch (err) {
      setDeleteError(failMessage(err, 'Could not delete your account. Check your password.'));
    } finally {
      setDeleting(false);
    }
  };

  const canDeleteAccount = user.role !== 'admin' && user.role !== 'manager';

  const offlineHint = !isOnline ? 'You are offline. Reconnect to save changes.' : null;

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <OfflineBanner />

      <motion.main
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to channels</span>
          </Button>
          <PWAInstallButton />
        </div>

        <div className="mt-5 pb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Your profile, notifications, security and offline data.
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200">
          {/* Profile */}
          <Section
            id="profile"
            icon={<User className="h-4 w-4" />}
            title="Profile"
            description="How you appear to officers and other people in Huduma Hub."
          >
            <div className="flex flex-wrap items-center gap-4">
              <UserAvatar name={name || user.name} color={avatarColor} src={user.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1 basis-48">
                <div className="truncate text-sm font-medium">{user.email}</div>
                <div className="text-sm text-neutral-600">{roleLabel}</div>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarSelected(e)}
                className="hidden"
                aria-label="Upload profile photo"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingAvatar || !isOnline}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>
                    {uploadingAvatar ? 'Uploading…' : user.avatarUrl ? 'Change photo' : 'Add photo'}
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
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>
            </div>

            {isReadOnly && (
              <p className="rounded-lg bg-neutral-50 px-4 py-3 text-sm text-neutral-700">
                Manager accounts are read-only. Ask the Centre Administrator to change your details
                or password.
              </p>
            )}

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              <fieldset disabled={isReadOnly} className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name">
                  {(p) => <Input {...p} type="text" required value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />}
                </Field>
                <Field label="Phone number" error={phoneError} hint="Kenyan numbers only, e.g. 0712 345 678.">
                  {(p) => (
                    <Input
                      {...p}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setPhoneError(null);
                      }}
                      placeholder="+254 7XX XXX XXX"
                    />
                  )}
                </Field>
                <Field label="National ID or staff number">
                  {(p) => <Input {...p} type="text" value={nationalId} onChange={(e) => setNationalId(e.target.value)} />}
                </Field>
                <Field label="County or location">
                  {(p) => <Input {...p} type="text" value={location} onChange={(e) => setLocation(e.target.value)} />}
                </Field>

                <div className="sm:col-span-2">
                  <div id="avatar-color-label" className="mb-2 text-sm font-medium text-neutral-800">
                    Avatar colour
                  </div>
                  <div role="radiogroup" aria-labelledby="avatar-color-label" className="flex flex-wrap gap-2.5">
                    {AVATAR_SWATCHES.map(({value, label}) => {
                      const selected = avatarColor === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={label}
                          onClick={() => setAvatarColor(value)}
                          style={{backgroundColor: value}}
                          className={`flex h-9 w-9 items-center justify-center rounded-full text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                            selected ? 'ring-2 ring-neutral-900 ring-offset-2' : 'hover:scale-105'
                          }`}
                        >
                          {selected && <Check className="h-4 w-4" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </fieldset>

              {!isReadOnly && (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {offlineHint && <span className="mr-auto text-xs text-neutral-500">{offlineHint}</span>}
                  {isDirty && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleDiscard} disabled={saving}>
                      Discard changes
                    </Button>
                  )}
                  <Button type="submit" disabled={!isDirty || saving || !isOnline}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                </div>
              )}
            </form>
          </Section>

          {/* Notifications */}
          <Section
            id="notifications"
            icon={<Bell className="h-4 w-4" />}
            title="Notifications"
            description="Choose how you hear about replies and official notices. Changes apply immediately."
          >
            <SettingRow
              icon={<Mail className="h-4 w-4" />}
              title="Email"
              description="Get an email when an officer replies to your inquiry or a notice is broadcast."
              control={
                <Switch
                  checked={emailNotifications}
                  onChange={() => void handleToggleEmail()}
                  label="Email notifications"
                  disabled={!isOnline}
                />
              }
            />
            <div className="border-t border-neutral-100 pt-6">
              <SettingRow
                icon={<Bell className="h-4 w-4" />}
                title="Push on this device"
                description={
                  pushSubscribed
                    ? 'On. You will get alerts from this browser even when Huduma Hub is closed.'
                    : 'Off. Turn on to get alerts from this browser when Huduma Hub is closed.'
                }
                extra={
                  pushSubscribed && (
                    <Button variant="outline" size="sm" onClick={() => void handleTestPush()} disabled={!isOnline}>
                      <Send className="h-3.5 w-3.5" />
                      <span>Send test</span>
                    </Button>
                  )
                }
                control={
                  <Switch
                    checked={pushSubscribed}
                    onChange={() => void handleTogglePush()}
                    label="Push notifications on this device"
                    disabled={!isOnline || pushBusy}
                  />
                }
              />
            </div>
            <div className="border-t border-neutral-100 pt-6">
              <SettingRow
                icon={<Volume2 className="h-4 w-4" />}
                title="Alert sounds"
                description={soundEnabled ? 'A chime plays for new messages and alerts.' : 'Chimes are muted on this device.'}
                extra={
                  soundEnabled && (
                    <Button variant="outline" size="sm" onClick={() => playNotificationSound('info', true)}>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Play sample</span>
                    </Button>
                  )
                }
                control={<Switch checked={soundEnabled} onChange={handleToggleSound} label="Alert sounds" />}
              />
            </div>
          </Section>

          {/* Security */}
          <Section
            id="security"
            icon={<ShieldCheck className="h-4 w-4" />}
            title="Security"
            description={
              user.role === 'citizen'
                ? 'Change your password or set a passcode for quick sign-in.'
                : 'Manage your password, recovery email and backup codes.'
            }
          >
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="h-4 w-4 text-neutral-500" />
                Change password
              </h3>
              <fieldset disabled={isReadOnly} className="grid gap-4 sm:grid-cols-3">
                <Field label="Current password">
                  {(p) => <PasswordInput {...p} required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />}
                </Field>
                <Field label="New password">
                  {(p) => <PasswordInput {...p} required autoComplete="new-password" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setPasswordError(null); }} />}
                </Field>
                <Field label="Confirm new password">
                  {(p) => <PasswordInput {...p} required autoComplete="new-password" value={confirmNewPassword} onChange={(e) => { setConfirmNewPassword(e.target.value); setPasswordError(null); }} />}
                </Field>
              </fieldset>
              {newPassword && (
                <PasswordStrengthHints password={newPassword} confirmPassword={confirmNewPassword} />
              )}
              {passwordError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                  {passwordError}
                </p>
              )}
              <div className="flex justify-end">
                <Button type="submit" variant="outline" disabled={isReadOnly || securitySaving || !isOnline}>
                  Update password
                </Button>
              </div>
            </form>

            {canEditRecovery && (
              <div className="space-y-4 border-t border-neutral-200 pt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-neutral-500" />
                    Recovery email and backup codes
                  </h3>
                  {remainingCodes !== null && (
                    <span className={`text-xs font-medium ${remainingCodes <= 2 ? 'text-red-700' : 'text-neutral-600'}`}>
                      {remainingCodes} unused code{remainingCodes === 1 ? '' : 's'} left
                    </span>
                  )}
                </div>

                <form onSubmit={(e) => void handleUpdateRecoveryEmail(e)} className="grid gap-4 sm:grid-cols-2">
                  <Field label="Recovery email">
                    {(p) => <Input {...p} type="email" required value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder="backup@agency.go.ke" />}
                  </Field>
                  <Field label="Your password" hint="Needed to change the email or generate new codes.">
                    {(p) => <PasswordInput {...p} autoComplete="current-password" value={recoveryPassword} onChange={(e) => setRecoveryPassword(e.target.value)} />}
                  </Field>
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleRegenerateCodes()}
                      disabled={securitySaving || !isOnline || !recoveryPassword}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Generate new codes</span>
                    </Button>
                    <Button type="submit" disabled={securitySaving || !isOnline || !recoveryPassword}>
                      Save recovery email
                    </Button>
                  </div>
                </form>

                {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
                  <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/60 p-4">
                    <p className="text-sm font-medium text-red-900">
                      Save these codes now. They are shown only once, and your old codes no longer work.
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {freshRecoveryCodes.map((code) => (
                        <li key={code} className="rounded border border-red-200 bg-white px-3 py-2 font-mono text-sm tracking-wider tabular-nums">
                          {code}
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyRecoveryCodes()}>
                        {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedCodes ? 'Copied' : 'Copy all'}</span>
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={handleDownloadRecoveryCodes}>
                        <Download className="h-3.5 w-3.5" />
                        <span>Download .txt</span>
                      </Button>
                      <Button type="button" size="sm" className="ml-auto" onClick={() => setFreshRecoveryCodes(null)}>
                        I’ve saved my codes
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {user.role === 'citizen' && (
              <div className="space-y-4 border-t border-neutral-200 pt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-neutral-500" />
                    Quick-login passcode
                  </h3>
                  <span className={`text-xs font-medium ${hasPasscode ? 'text-green-700' : 'text-neutral-500'}`}>
                    {hasPasscode ? 'Active' : 'Not set'}
                  </span>
                </div>
                <form onSubmit={(e) => void handleUpdatePasscode(e, false)} className="grid gap-4 sm:grid-cols-2">
                  <Field label={hasPasscode ? 'New passcode' : 'Passcode'} hint="4–12 letters or digits.">
                    {(p) => <PasswordInput {...p} required minLength={4} maxLength={12} autoComplete="off" value={passcodeValue} onChange={(e) => setPasscodeValue(e.target.value)} />}
                  </Field>
                  <Field label="Your password" hint="Confirms it’s you.">
                    {(p) => <PasswordInput {...p} required autoComplete="current-password" value={passcodePassword} onChange={(e) => setPasscodePassword(e.target.value)} />}
                  </Field>
                  <div className="flex flex-wrap items-center justify-end gap-3 sm:col-span-2">
                    {hasPasscode && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={(e) => void handleUpdatePasscode(e, true)}
                        disabled={securitySaving || !isOnline || !passcodePassword}
                      >
                        Remove passcode
                      </Button>
                    )}
                    <Button type="submit" disabled={securitySaving || !isOnline}>
                      {hasPasscode ? 'Update passcode' : 'Set passcode'}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </Section>

          {/* Offline */}
          <Section
            id="offline"
            icon={<Database className="h-4 w-4" />}
            title="Offline data"
            description="Messages written offline are queued here and sent when you reconnect."
          >
            <SettingRow
              icon={<RefreshCw className={`h-4 w-4 ${isSyncingOutbox ? 'animate-spin' : ''}`} />}
              title={`${outboxCount} queued message${outboxCount === 1 ? '' : 's'}`}
              description={
                outboxCount === 0
                  ? 'Nothing waiting to send.'
                  : isOnline
                    ? 'Ready to send.'
                    : 'Waiting for a connection.'
              }
              control={
                outboxCount > 0 && (
                  <Button size="sm" onClick={() => void syncOutbox()} disabled={isSyncingOutbox || !isOnline}>
                    {isSyncingOutbox ? 'Sending…' : 'Send now'}
                  </Button>
                )
              }
            />
            <SettingRow
              icon={<Trash2 className="h-4 w-4" />}
              title="Local cache"
              description="Remove cached messages from this device. They reload when you’re online."
              control={
                <Button variant="outline" size="sm" onClick={() => void handleClearOfflineCache()}>
                  Clear cache
                </Button>
              }
            />
          </Section>

          {/* Account */}
          <Section
            id="account"
            icon={<LogOut className="h-4 w-4" />}
            title="Account"
            description="Sign out of this device or permanently delete your account."
          >
            <SettingRow
              icon={<LogOut className="h-4 w-4" />}
              title="Sign out"
              description="You’ll need to sign in again on this device. Unsent offline messages stay queued."
              control={
                <Button variant="outline" size="sm" onClick={handleSignOut}>
                  Sign out
                </Button>
              }
            />
            <div className="border-t border-neutral-100 pt-6">
              <SettingRow
                icon={<Trash2 className="h-4 w-4 text-red-600" />}
                title="Delete account"
                description={
                  canDeleteAccount
                    ? 'Permanently removes your profile and conversations. This can’t be undone.'
                    : user.role === 'admin'
                      ? 'The primary administrator account can’t be deleted here.'
                      : 'Manager accounts are removed by the Centre Administrator.'
                }
                control={
                  <button
                    type="button"
                    disabled={!canDeleteAccount || !isOnline}
                    onClick={() => setShowDeleteAccount(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Delete account…
                  </button>
                }
              />
            </div>
          </Section>
        </div>
      </motion.main>

      <Dialog
        open={showDeleteAccount}
        onOpenChange={(open) => {
          if (!open) closeDeleteAccount();
        }}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader onClose={closeDeleteAccount}>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>
            This permanently deletes your profile, messages and uploaded files. You can’t undo it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleDeleteAccount(e)}>
          <DialogBody className="space-y-4">
            <Field label="Your password">
              {(p) => (
                <PasswordInput
                  {...p}
                  required
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError(null);
                  }}
                />
              )}
            </Field>
            <Field label="Type DELETE to confirm">
              {(p) => (
                <Input
                  {...p}
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                />
              )}
            </Field>
            {deleteError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {deleteError}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={closeDeleteAccount} disabled={deleting}>
              Cancel
            </Button>
            <button
              type="submit"
              disabled={deleting || !deletePassword || deleteConfirmText !== 'DELETE'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deleting ? 'Deleting…' : 'Delete my account'}</span>
            </button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};