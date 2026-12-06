import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  ScanFace,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useId, useRef, useState} from 'react';
import {FaceCaptureModal} from '../components/FaceCaptureModal.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {NationalIdVerificationModal} from '../components/NationalIdVerificationModal.tsx';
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
import {Input, Select} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  maskValue,
  type FaceVerificationItem,
  type LookupUserCandidate,
  type ThemeMode,
} from '../lib/api.ts';
import {staggerContainer, staggerItem} from '../lib/motion.ts';
import {
  formatKenyanNationalIdKind,
  validateKenyanNationalId,
} from '../lib/nationalId.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '../lib/notificationSound.ts';
import {clearAllOfflineCache} from '../lib/offlineDb.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {countGrantedRights, formatManagerRightsSummary} from '../lib/permissions.ts';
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
      <div className="flex items-center gap-2 text-neutral-900 dark:text-white">
        <span className="text-neutral-500 dark:text-neutral-400" aria-hidden>
          {icon}
        </span>
        <h2 id={`${id}-title`} className="font-display text-base font-semibold">
          {title}
        </h2>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">{description}</p>
    </header>
    <div className="min-w-0 space-y-6">{children}</div>
  </motion.section>
);

const Field: React.FC<{
  label: string;
  labelAside?: React.ReactNode;
  hint?: string;
  error?: string | null;
  className?: string;
  children: (props: {id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean}) => React.ReactNode;
}> = ({label, labelAside, hint, error, className, children}) => {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
          {label}
        </label>
        {labelAside}
      </div>
      {children({id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined})}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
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
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:text-white"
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
      checked ? 'bg-red-600' : 'bg-neutral-300 dark:bg-neutral-700'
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
      <span className="mt-0.5 text-neutral-500 dark:text-neutral-400" aria-hidden>
        {icon}
      </span>
      <div>
        <div className="text-sm font-medium text-neutral-900 dark:text-white">{title}</div>
        <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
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
    emailSupported,
    webpushSupported,
    themeMode,
    themeForced,
    faceVerificationMode,
    faceAuthEnabled,
    userThemePreference,
    setUserThemePreference,
    syncOutbox,
    refreshUser,
    logout,
  } = useHuduma();
  const toast = useToast();
  const backNav = useGoBack('/channels/general', 'channels', {
    isAuthenticated: Boolean(user),
  });
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const syncedUserId = useRef<number | null>(null);

  // Profile
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [nationalId, setNationalId] = useState(user?.nationalId || '');
  const [location, setLocation] = useState(user?.location || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#DC2626');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [nationalIdError, setNationalIdError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarDragging, setAvatarDragging] = useState(false);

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

  // Account & confirmation dialogs
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [transferCandidates, setTransferCandidates] = useState<LookupUserCandidate[]>([]);
  const [otherManagersCount, setOtherManagersCount] = useState(0);
  const [loadingTransfer, setLoadingTransfer] = useState(false);
  const [selectedTransferUserId, setSelectedTransferUserId] = useState<string>('');
  const [transferIdentifier, setTransferIdentifier] = useState('');
  const [verifiedTransferUser, setVerifiedTransferUser] = useState<LookupUserCandidate | null>(null);
  const [lookingUpTransfer, setLookingUpTransfer] = useState(false);

  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [showClearCacheConfirm, setShowClearCacheConfirm] = useState(false);
  const [showRegenCodesConfirm, setShowRegenCodesConfirm] = useState(false);

  // Masking sensitive details
  const [revealPhone, setRevealPhone] = useState(false);
  const [revealNationalId, setRevealNationalId] = useState(false);
  const [revealEmail, setRevealEmail] = useState(false);

  // Citizen phone number change request workflow
  const [showPhoneRequestForm, setShowPhoneRequestForm] = useState(false);
  const [requestedNewPhone, setRequestedNewPhone] = useState('');
  const [requestedPhoneReason, setRequestedPhoneReason] = useState('');
  const [requestedPhoneError, setRequestedPhoneError] = useState<string | null>(null);
  const [submittingPhoneRequest, setSubmittingPhoneRequest] = useState(false);
  const [attachedPhoneFaceVerification, setAttachedPhoneFaceVerification] =
    useState<FaceVerificationItem | null>(null);

  // Face verification reference & checks
  const [faceModalMode, setFaceModalMode] = useState<
    'enroll' | 'self_check' | 'phone_change' | 'link_device' | null
  >(null);
  const [faceBusy, setFaceBusy] = useState(false);
  const [showRemoveFaceConfirm, setShowRemoveFaceConfirm] = useState(false);
  const [removeFacePassword, setRemoveFacePassword] = useState('');

  // Device linking, active session control, & manual emergency account lock
  const [showPasswordLinkModal, setShowPasswordLinkModal] = useState(false);
  const [linkDevicePassword, setLinkDevicePassword] = useState('');
  const [linkingDevice, setLinkingDevice] = useState(false);
  const [sessionActionBusy, setSessionActionBusy] = useState<string | null>(null);
  const [showLockAccountConfirm, setShowLockAccountConfirm] = useState(false);
  const [lockingAccount, setLockingAccount] = useState(false);

  const [showNationalIdVerifyModal, setShowNationalIdVerifyModal] = useState(false);
  const [cancelingNationalId, setCancelingNationalId] = useState(false);

  const phoneRequestsQuery = useQuery({
    queryKey: ['phone-change-requests', user?.id],
    enabled: Boolean(user && user.role === 'citizen'),
    queryFn: () => api.getMyPhoneChangeRequests(),
  });

  const myNationalIdQuery = useQuery({
    queryKey: ['my-national-id-status', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyNationalIdStatus(),
  });

  const myFaceVerificationsQuery = useQuery({
    queryKey: ['my-face-verifications', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyFaceVerifications(),
  });

  const mySessionsQuery = useQuery({
    queryKey: ['my-sessions', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMySessions(),
  });

  useEffect(() => {
    if (user?.role === 'citizen' && user.phone) {
      setPhone(user.phone);
    }
  }, [user?.role, user?.phone]);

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

  const isReadOnly = user.role === 'manager' && countGrantedRights(user.permissions) === 0;
  const canEditRecovery = !isReadOnly;
  const isNationalIdLocked = Boolean((user.nationalId || '').trim());
  const isCitizenPhoneLocked = user.role === 'citizen' && Boolean((user.phone || '').trim());
  const phoneRequests = phoneRequestsQuery.data?.requests || [];
  const pendingPhoneRequest = phoneRequests.find((r) => r.status === 'pending') || null;
  const latestReviewedPhoneRequest = phoneRequests.find((r) => r.status !== 'pending') || null;

  const nationalIdStatus =
    myNationalIdQuery.data?.nationalIdStatus || user.nationalIdStatus || 'unverified';
  const nationalIdKind = myNationalIdQuery.data?.nationalIdKind || user.nationalIdKind || '';
  const nationalIdVerifiedAt =
    myNationalIdQuery.data?.nationalIdVerifiedAt ?? user.nationalIdVerifiedAt ?? null;
  const nationalIdVerifiedMethod =
    myNationalIdQuery.data?.nationalIdVerifiedMethod ?? user.nationalIdVerifiedMethod ?? null;
  const nationalIdRequests = myNationalIdQuery.data?.requests || [];
  const pendingNationalIdRequest =
    nationalIdRequests.find((r) => r.status === 'pending_review') || null;
  const latestNationalIdRequest = nationalIdRequests[0] || null;

  const roleLabel =
    user.role === 'admin'
      ? 'Primary administrator'
      : user.role === 'manager'
        ? `Manager (${formatManagerRightsSummary(user.role, user.permissions)})`
        : user.role === 'department'
          ? 'Department officer'
          : 'Citizen';

  const isDirty =
    name !== user.name ||
    (!isCitizenPhoneLocked && phone !== (user.phone || '')) ||
    (!isNationalIdLocked && nationalId !== (user.nationalId || '')) ||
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

  const handleAvatarSelected = async (file: File | undefined) => {
    if (!file || uploadingAvatar || !isOnline) return;
    const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico'];
    const lowerName = file.name.toLowerCase();
    const validExt = allowedExts.some((ext) => lowerName.endsWith(ext));
    const lowerType = (file.type || '').toLowerCase();
    const isIcoFallback =
      lowerName.endsWith('.ico') &&
      (!lowerType ||
        lowerType === 'application/octet-stream' ||
        lowerType === 'application/ico' ||
        lowerType === 'application/x-icon');
    if ((lowerType && !lowerType.startsWith('image/') && !isIcoFallback) || !validExt) {
      toast.warning('Choose a PNG, JPG, WEBP, GIF, or ICO image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.warning('Choose a photo under 5 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      await api.uploadAvatar(file);
      await refreshUser();
      await invalidateAvatarQueries();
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
    } catch (err) {
      toast.error(failMessage(err, 'Could not remove your photo. Try again.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    setNationalIdError(null);

    let normalizedPhone = '';
    if (!isCitizenPhoneLocked && phone.trim()) {
      const check = validateKenyanPhone(phone);
      if (!check.valid) {
        setPhoneError(check.error || 'Enter a valid Kenyan phone number, e.g. +254 712 345 678.');
        return;
      }
      normalizedPhone = check.normalized;
    }

    let normalizedNationalId = '';
    if (!isNationalIdLocked && nationalId.trim()) {
      const idCheck = validateKenyanNationalId(nationalId);
      if (!idCheck.valid) {
        setNationalIdError(
          idCheck.error || 'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        );
        return;
      }
      normalizedNationalId = idCheck.normalized;
    }

    setSaving(true);
    try {
      await api.updatePreferences({
        name,
        ...(isCitizenPhoneLocked ? {} : {phone: normalizedPhone}),
        ...(isNationalIdLocked ? {} : {nationalId: normalizedNationalId}),
        location,
        avatarColor,
      });
      if (!isCitizenPhoneLocked && normalizedPhone) setPhone(normalizedPhone);
      if (!isNationalIdLocked && normalizedNationalId) setNationalId(normalizedNationalId);
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({queryKey: ['my-national-id-status', user.id]}),
      ]);
    } catch (err) {
      toast.error(failMessage(err, 'Could not save your profile. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancelNationalIdRequest = async (requestId: number) => {
    if (cancelingNationalId || !isOnline) return;
    setCancelingNationalId(true);
    try {
      await api.cancelNationalIdRequest(requestId);
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({queryKey: ['my-national-id-status', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.info('Pending National ID review cancelled and temporary photos deleted.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not cancel National ID review.'));
    } finally {
      setCancelingNationalId(false);
    }
  };

  const handleRequestPhoneChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestedPhoneError(null);
    const check = validateKenyanPhone(requestedNewPhone);
    if (!check.valid) {
      setRequestedPhoneError(check.error || 'Enter a valid Kenyan phone number, e.g. +254 712 345 678.');
      return;
    }
    if (check.normalized === (user.phone || '').trim()) {
      setRequestedPhoneError('Enter a different phone number from your current number.');
      return;
    }
    setSubmittingPhoneRequest(true);
    try {
      await api.requestPhoneChange({
        newPhone: check.normalized,
        reason: requestedPhoneReason.trim(),
        faceVerificationId: attachedPhoneFaceVerification?.id ?? null,
      });
      setRequestedNewPhone('');
      setRequestedPhoneReason('');
      setAttachedPhoneFaceVerification(null);
      setShowPhoneRequestForm(false);
      await queryClient.invalidateQueries({queryKey: ['phone-change-requests', user.id]});
      await queryClient.invalidateQueries({queryKey: ['admin-overview']});
    } catch (err) {
      setRequestedPhoneError(failMessage(err, 'Could not submit phone change request.'));
    } finally {
      setSubmittingPhoneRequest(false);
    }
  };

  const handleCancelPhoneChangeRequest = async (requestId: number) => {
    setSubmittingPhoneRequest(true);
    try {
      await api.cancelPhoneChangeRequest(requestId);
      await queryClient.invalidateQueries({queryKey: ['phone-change-requests', user.id]});
      await queryClient.invalidateQueries({queryKey: ['admin-overview']});
    } catch (err) {
      toast.error(failMessage(err, 'Could not cancel request.'));
    } finally {
      setSubmittingPhoneRequest(false);
    }
  };

  const handleDiscard = () => {
    setName(user.name);
    setPhone(user.phone || '');
    setNationalId(user.nationalId || '');
    setLocation(user.location || '');
    setAvatarColor(user.avatarColor);
    setPhoneError(null);
    setNationalIdError(null);
  };

  /* ----- Notifications ----- */

  const handleToggleEmail = async () => {
    const next = !emailNotifications;
    setEmailNotifications(next); // optimistic
    try {
      await api.updatePreferences({emailNotifications: next});
      await refreshUser();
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
      } else {
        await subscribeToWebPush();
        await api.updatePreferences({pushNotifications: true});
        setPushSubscribed(true);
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
  };

  /* ----- Offline cache ----- */

  const handleConfirmClearCache = async () => {
    setShowClearCacheConfirm(false);
    await clearAllOfflineCache();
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
      await api.changePassword({currentPassword, newPassword});
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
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
    } catch (err) {
      toast.error(failMessage(err, 'Could not save the recovery email.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleConfirmRegenerateCodes = async () => {
    setShowRegenCodesConfirm(false);
    setSecuritySaving(true);
    try {
      const res = await api.regenerateRecoveryCodes({currentPassword: recoveryPassword});
      setFreshRecoveryCodes(res.recoveryCodes);
      setRemainingCodes(res.remainingRecoveryCodes);
      setRecoveryPassword('');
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
      const res = await api.updatePasscode({
        currentPassword: passcodePassword,
        passcode: clear ? '' : passcodeValue,
      });
      setHasPasscode(res.hasPasscode);
      setPasscodeValue('');
      setPasscodePassword('');
      await refreshUser();
    } catch (err) {
      toast.error(failMessage(err, 'Could not update the passcode.'));
    } finally {
      setSecuritySaving(false);
    }
  };

  /* ----- Account ----- */

  const handleSignOut = () => {
    setShowSignOutConfirm(true);
  };

  const handleConfirmSignOut = () => {
    setShowSignOutConfirm(false);
    logout();
    void navigate({to: '/login'});
  };

  const openDeleteAccountModal = () => {
    setShowDeleteAccount(true);
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
    setSelectedTransferUserId('');
    setTransferIdentifier('');
    setVerifiedTransferUser(null);
    if (user.role === 'admin' || user.role === 'department') {
      setLoadingTransfer(true);
      void api
        .getTransferCandidates()
        .then((res) => {
          setTransferCandidates(res.candidates || []);
          setOtherManagersCount(res.otherManagersCount ?? 0);
        })
        .catch(() => {
          setTransferCandidates([]);
          setOtherManagersCount(0);
        })
        .finally(() => setLoadingTransfer(false));
    }
  };

  const closeDeleteAccount = () => {
    if (deleting) return;
    setShowDeleteAccount(false);
    setDeletePassword('');
    setDeleteConfirmText('');
    setDeleteError(null);
    setSelectedTransferUserId('');
    setTransferIdentifier('');
    setVerifiedTransferUser(null);
  };

  const handleLookupTransferUser = async () => {
    const q = transferIdentifier.trim();
    if (!q) return;
    setLookingUpTransfer(true);
    setDeleteError(null);
    try {
      const res = await api.getTransferCandidates(q);
      if (res.candidate) {
        setVerifiedTransferUser(res.candidate);
        setSelectedTransferUserId(String(res.candidate.id));
      }
    } catch (err) {
      setVerifiedTransferUser(null);
      setDeleteError(failMessage(err, 'No matching user found for role transfer.'));
    } finally {
      setLookingUpTransfer(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      const transferId = verifiedTransferUser?.id || (selectedTransferUserId ? Number(selectedTransferUserId) : undefined);
      await api.deleteMyAccount({
        currentPassword: deletePassword,
        ...(transferId ? {transferToUserId: transferId} : {}),
        ...(!transferId && transferIdentifier.trim()
          ? {transferToIdentifier: transferIdentifier.trim()}
          : {}),
      });
      logout();
      void navigate({to: '/login'});
    } catch (err) {
      setDeleteError(failMessage(err, 'Could not delete your account. Check your password or transfer the role first.'));
    } finally {
      setDeleting(false);
    }
  };

  const canDeleteAccount = user.role !== 'manager';
  const requiresRoleTransfer =
    (user.role === 'admin' || user.role === 'department') && otherManagersCount === 0;
  const hasTransferTarget = Boolean(
    verifiedTransferUser || selectedTransferUserId || transferIdentifier.trim(),
  );

  const offlineHint = !isOnline ? 'You are offline. Reconnect to save changes.' : null;

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <OfflineBanner />

      <motion.main
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>
          <PWAInstallButton />
        </div>

        <div className="mt-5 pb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Your profile, appearance, notifications, security and offline data.
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {/* Profile */}
          <Section
            id="profile"
            icon={<User className="h-4 w-4" />}
            title="Profile"
            description="How you appear to officers and other people in Huduma Hub. Sensitive numbers are masked until you reveal them."
          >
            <div className="flex flex-wrap items-center gap-4">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon,.png,.jpg,.jpeg,.webp,.gif,.ico"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  void handleAvatarSelected(chosen);
                }}
                className="sr-only"
                aria-label="Upload profile photo"
              />
              <button
                type="button"
                disabled={uploadingAvatar || !isOnline}
                onClick={() => avatarInputRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploadingAvatar && isOnline) setAvatarDragging(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploadingAvatar && isOnline && !avatarDragging) setAvatarDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setAvatarDragging(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setAvatarDragging(false);
                  if (uploadingAvatar || !isOnline) return;
                  void handleAvatarSelected(e.dataTransfer.files?.[0]);
                }}
                aria-label={user.avatarUrl ? 'Change profile photo (click or drop an image)' : 'Upload profile photo (click or drop an image)'}
                className={`group relative rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/40 disabled:cursor-not-allowed disabled:opacity-60 ${
                  avatarDragging
                    ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-white dark:ring-offset-neutral-950'
                    : ''
                }`}
              >
                <UserAvatar name={name || user.name} color={avatarColor} src={user.avatarUrl} size="lg" />
                <span
                  aria-hidden
                  className={`absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white transition ${
                    uploadingAvatar || avatarDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                </span>
                <span
                  aria-hidden
                  className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-xs transition group-hover:border-red-500 group-hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:group-hover:border-red-500 dark:group-hover:text-red-400"
                >
                  <Camera className="h-2.5 w-2.5" />
                </span>
              </button>

              <div className="min-w-0 flex-1 basis-48">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">
                    {revealEmail ? user.email : maskValue(user.email, 'email')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRevealEmail((v) => !v)}
                    className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                    aria-label={revealEmail ? 'Hide email address' : 'Reveal email address'}
                  >
                    {revealEmail ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="text-sm text-neutral-600 dark:text-neutral-400">{roleLabel}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                  <span>
                    {uploadingAvatar
                      ? 'Uploading photo…'
                      : 'Click or drop an image on your avatar to update'}
                  </span>
                  {user.avatarUrl && (
                    <button
                      type="button"
                      disabled={uploadingAvatar || !isOnline}
                      onClick={() => void handleRemoveAvatar()}
                      className="font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            {isReadOnly && (
              <p className="rounded-lg bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                Read-only monitor accounts cannot edit profile or password details directly. Ask a centre administrator to update your details or grant manager rights.
              </p>
            )}

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              <fieldset disabled={isReadOnly} className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name">
                  {(p) => <Input {...p} type="text" required value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />}
                </Field>
                <Field
                  label="Phone number"
                  error={phoneError}
                  hint={
                    isCitizenPhoneLocked
                      ? 'Locked to your account. Request an administrator-approved change below.'
                      : 'Kenyan numbers only, e.g. 0712 345 678.'
                  }
                  labelAside={
                    phone ? (
                      <div className="flex items-center gap-2">
                        {isCitizenPhoneLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3" />
                            <span>Locked</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setRevealPhone((v) => !v)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                        >
                          {revealPhone ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          <span>{revealPhone ? 'Mask' : 'Reveal'}</span>
                        </button>
                      </div>
                    ) : null
                  }
                >
                  {(p) =>
                    isCitizenPhoneLocked || (!revealPhone && phone) ? (
                      <Input
                        {...p}
                        type="text"
                        readOnly
                        value={revealPhone ? phone : maskValue(phone, 'phone')}
                        onClick={() => setRevealPhone((v) => !v)}
                        title={
                          isCitizenPhoneLocked
                            ? 'Click to toggle mask. Request a number change below.'
                            : 'Click Reveal to view or edit'
                        }
                        className="cursor-pointer bg-neutral-50 font-mono dark:bg-neutral-900"
                      />
                    ) : (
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
                    )
                  }
                </Field>
                <Field
                  label="National ID"
                  error={nationalIdError}
                  hint={
                    isNationalIdLocked
                      ? 'Locked after setup — verify with physical card & live selfie below.'
                      : 'Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).'
                  }
                  labelAside={
                    nationalId ? (
                      <div className="flex items-center gap-2">
                        {isNationalIdLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3" />
                            <span>Locked</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setRevealNationalId((v) => !v)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                        >
                          {revealNationalId ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          <span>{revealNationalId ? 'Mask' : 'Reveal'}</span>
                        </button>
                      </div>
                    ) : null
                  }
                >
                  {(p) =>
                    isNationalIdLocked || (!revealNationalId && nationalId) ? (
                      <Input
                        {...p}
                        type="text"
                        readOnly
                        value={revealNationalId ? nationalId : maskValue(nationalId, 'id')}
                        onClick={() => setRevealNationalId((v) => !v)}
                        title={isNationalIdLocked ? 'Locked after setup' : 'Click Reveal to view or edit'}
                        className="cursor-pointer bg-neutral-50 font-mono dark:bg-neutral-900"
                      />
                    ) : (
                      <Input
                        {...p}
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g. 34567890"
                        value={nationalId}
                        onChange={(e) => {
                          setNationalId(e.target.value);
                          setNationalIdError(null);
                        }}
                      />
                    )
                  }
                </Field>
                <Field label="County or location">
                  {(p) => <Input {...p} type="text" value={location} onChange={(e) => setLocation(e.target.value)} />}
                </Field>

                <div className="sm:col-span-2">
                  <div id="avatar-color-label" className="mb-2 text-sm font-medium text-neutral-800 dark:text-neutral-200">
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
                            selected ? 'ring-2 ring-neutral-900 ring-offset-2 dark:ring-white dark:ring-offset-neutral-950' : 'hover:scale-105'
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
                  {offlineHint && <span className="mr-auto text-xs text-neutral-500 dark:text-neutral-400">{offlineHint}</span>}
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

            <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                      <CreditCard className="h-4 w-4 text-red-600" />
                      <span>Kenya National ID verification</span>
                    </h3>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                        nationalIdStatus === 'verified'
                          ? 'bg-emerald-600 text-white'
                          : nationalIdStatus === 'pending_review'
                            ? 'bg-amber-600 text-white'
                            : nationalIdStatus === 'rejected'
                              ? 'bg-red-600 text-white'
                              : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                      }`}
                    >
                      {nationalIdStatus === 'verified'
                        ? 'Verified'
                        : nationalIdStatus === 'pending_review'
                          ? 'Pending admin review'
                          : nationalIdStatus === 'rejected'
                            ? 'Not matched'
                            : 'Unverified'}
                    </span>
                    {nationalIdKind && (
                      <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                        {formatKenyanNationalIdKind(nationalIdKind)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    {nationalIdStatus === 'verified'
                      ? `Verified${nationalIdVerifiedMethod === 'auto_biometric' ? ' automatically via ID-to-selfie biometric match' : nationalIdVerifiedMethod === 'admin_review' ? ' by centre administrator review' : ''}${nationalIdVerifiedAt ? ` on ${new Date(nationalIdVerifiedAt).toLocaleDateString()}` : ''}. Raw ID photos are deleted.`
                      : 'Verify your Kenyan National ID or Maisha Namba using your physical card portrait and a live selfie. Raw photos are automatically deleted after verification.'}
                  </p>
                </div>

                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingNationalIdRequest ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={cancelingNationalId || !isOnline}
                        onClick={() => void handleCancelNationalIdRequest(pendingNationalIdRequest.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{cancelingNationalId ? 'Cancelling…' : 'Cancel pending review'}</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant={nationalIdStatus === 'verified' ? 'outline' : 'primary'}
                        size="sm"
                        disabled={!isOnline}
                        onClick={() => setShowNationalIdVerifyModal(true)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          {nationalIdStatus === 'verified'
                            ? 'Re-verify National ID'
                            : nationalIdStatus === 'rejected'
                              ? 'Retry National ID check'
                              : 'Verify National ID'}
                        </span>
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {pendingNationalIdRequest && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {formatKenyanNationalIdKind(pendingNationalIdRequest.idKind)} ·{' '}
                      <span className="font-mono">
                        {maskValue(pendingNationalIdRequest.nationalIdNumber, 'id')}
                      </span>
                    </span>
                    {typeof pendingNationalIdRequest.matchConfidence === 'number' && (
                      <span className="font-mono text-neutral-700 dark:text-neutral-300">
                        Biometric score: {pendingNationalIdRequest.matchConfidence}%
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-neutral-700 dark:text-neutral-300">
                    {pendingNationalIdRequest.summary}
                  </p>
                  <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    Encrypted temporary photos auto-delete on admin decision or by{' '}
                    {new Date(pendingNationalIdRequest.expiresAt).toLocaleString()}.
                  </p>
                </div>
              )}

              {!pendingNationalIdRequest && latestNationalIdRequest && (
                <div className="rounded-lg border border-neutral-200 bg-neutral-50/60 px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      Last check:{' '}
                      {latestNationalIdRequest.decisionMode === 'auto_verified'
                        ? 'Auto-verified'
                        : latestNationalIdRequest.decisionMode === 'admin_approved'
                          ? 'Approved by admin'
                          : latestNationalIdRequest.decisionMode === 'admin_rejected'
                            ? 'Rejected by admin'
                            : latestNationalIdRequest.decisionMode === 'auto_rejected'
                              ? 'Biometric mismatch'
                              : 'Cancelled'}
                    </span>
                    {latestNationalIdRequest.photoDeletedAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Trash2 className="h-3 w-3" />
                        <span>
                          Raw photos deleted{' '}
                          {new Date(latestNationalIdRequest.photoDeletedAt).toLocaleDateString()}
                        </span>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                    {latestNationalIdRequest.summary}
                  </p>
                  {latestNationalIdRequest.reviewNote && (
                    <p className="mt-1 text-neutral-700 dark:text-neutral-300">
                      Reviewer note: {latestNationalIdRequest.reviewNote}
                    </p>
                  )}
                </div>
              )}
            </div>

            {isCitizenPhoneLocked && (
              <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                      Phone number change request
                    </h3>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      Submit a new Kenyan phone number for administrator approval before your account updates.
                    </p>
                  </div>
                  {!pendingPhoneRequest && !showPhoneRequestForm && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!isOnline}
                      onClick={() => {
                        setShowPhoneRequestForm(true);
                        setRequestedPhoneError(null);
                      }}
                    >
                      Request number change
                    </Button>
                  )}
                </div>

                {pendingPhoneRequest && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm dark:border-amber-900/50 dark:bg-amber-950/30">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-black dark:text-white">
                          Requested: <span className="font-mono">{pendingPhoneRequest.newPhone}</span>
                        </span>
                        <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          Pending admin approval
                        </span>
                      </div>
                      {pendingPhoneRequest.reason && (
                        <p className="text-xs text-neutral-700 dark:text-neutral-300">
                          Note: {pendingPhoneRequest.reason}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={submittingPhoneRequest || !isOnline}
                      onClick={() => void handleCancelPhoneChangeRequest(pendingPhoneRequest.id)}
                    >
                      Cancel request
                    </Button>
                  </div>
                )}

                {!pendingPhoneRequest && latestReviewedPhoneRequest && !showPhoneRequestForm && (
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Last request ({latestReviewedPhoneRequest.newPhone}):{' '}
                    <span
                      className={
                        latestReviewedPhoneRequest.status === 'approved'
                          ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                          : 'font-semibold text-red-700 dark:text-red-400'
                      }
                    >
                      {latestReviewedPhoneRequest.status === 'approved' ? 'Approved' : 'Declined'}
                    </span>
                    {latestReviewedPhoneRequest.reviewNote
                      ? ` · ${latestReviewedPhoneRequest.reviewNote}`
                      : ''}
                  </p>
                )}

                {showPhoneRequestForm && !pendingPhoneRequest && (
                  <form
                    onSubmit={(e) => void handleRequestPhoneChange(e)}
                    className="grid gap-4 rounded-lg border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/50 sm:grid-cols-2"
                  >
                    <Field
                      label="New phone number"
                      error={requestedPhoneError}
                      hint="Kenyan numbers only, e.g. +254 712 345 678."
                    >
                      {(p) => (
                        <Input
                          {...p}
                          type="tel"
                          required
                          inputMode="tel"
                          placeholder="+254 7XX XXX XXX"
                          value={requestedNewPhone}
                          onChange={(e) => {
                            setRequestedNewPhone(e.target.value);
                            setRequestedPhoneError(null);
                          }}
                        />
                      )}
                    </Field>
                    <Field label="Reason (optional)" hint="Helps the administrator verify your request.">
                      {(p) => (
                        <Input
                          {...p}
                          type="text"
                          maxLength={240}
                          placeholder="e.g. Lost previous SIM card"
                          value={requestedPhoneReason}
                          onChange={(e) => setRequestedPhoneReason(e.target.value)}
                        />
                      )}
                    </Field>
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                      <div className="min-w-0 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-neutral-900 dark:text-white">
                          <ScanFace className="h-3.5 w-3.5 text-red-600" />
                          <span>Live face verification proof (optional)</span>
                        </div>
                        <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                          {attachedPhoneFaceVerification
                            ? `${attachedPhoneFaceVerification.status === 'verified' ? 'Matched' : 'Captured'} · ${attachedPhoneFaceVerification.summary}`
                            : user.hasFaceReference
                              ? 'Your Face ID is already set up — attach a quick live check so administrators can verify faster.'
                              : 'Set up your Face ID first if you want to attach live biometric proof.'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() =>
                          setFaceModalMode(user.hasFaceReference ? 'phone_change' : 'enroll')
                        }
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {attachedPhoneFaceVerification
                          ? 'Retake live check'
                          : user.hasFaceReference
                            ? 'Run face check'
                            : 'Set up face ID'}
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={submittingPhoneRequest}
                        onClick={() => {
                          setShowPhoneRequestForm(false);
                          setRequestedPhoneError(null);
                          setAttachedPhoneFaceVerification(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" disabled={submittingPhoneRequest || !isOnline}>
                        {submittingPhoneRequest ? 'Submitting…' : 'Submit request'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </Section>

          {/* Appearance */}
          <Section
            id="appearance"
            icon={<Palette className="h-4 w-4" />}
            title="Appearance"
            description="Choose light mode, dark mode, or follow your device system setting."
          >
            {themeForced ? (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                Theme is currently locked to{' '}
                <span className="font-semibold capitalize text-black dark:text-white">{themeMode}</span>{' '}
                by your Huduma Centre administrator.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    {value: 'light', label: 'Light', icon: <Sun className="h-4 w-4" />},
                    {value: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" />},
                    {value: 'system', label: 'System', icon: <Monitor className="h-4 w-4" />},
                  ] as const satisfies ReadonlyArray<{value: ThemeMode; label: string; icon: React.ReactNode}>
                ).map((opt) => {
                  const active = userThemePreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUserThemePreference(opt.value)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                        active
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Notifications */}
          <Section
            id="notifications"
            icon={<Bell className="h-4 w-4" />}
            title="Notifications"
            description="Choose how you hear about replies and official notices. Changes apply immediately."
          >
            {emailSupported && (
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
            )}
            {webpushSupported && (
              <div className={emailSupported ? 'border-t border-neutral-100 pt-6 dark:border-neutral-800' : ''}>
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
            )}
            <div className={emailSupported || webpushSupported ? 'border-t border-neutral-100 pt-6 dark:border-neutral-800' : ''}>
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
              canEditRecovery
                ? 'Manage your password, backup recovery codes, and quick-login passcode.'
                : 'Set or update your quick-login passcode for faster sign-in.'
            }
          >
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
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
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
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
              <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                    Recovery email and backup codes
                  </h3>
                  {remainingCodes !== null && (
                    <span className={`text-xs font-medium ${remainingCodes <= 2 ? 'text-red-700 dark:text-red-400' : 'text-neutral-600 dark:text-neutral-400'}`}>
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
                      onClick={() => setShowRegenCodesConfirm(true)}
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
                  <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/60 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                    <p className="text-sm font-medium text-red-900 dark:text-red-200">
                      Save these codes now. They are shown only once, and your old codes no longer work.
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {freshRecoveryCodes.map((code) => (
                        <li key={code} className="rounded border border-red-200 bg-white px-3 py-2 font-mono text-sm tracking-wider tabular-nums dark:border-red-900/50 dark:bg-neutral-900 dark:text-neutral-100">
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

            <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <KeyRound className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                  Quick-login passcode
                </h3>
                <span className={`text-xs font-medium ${hasPasscode ? 'text-green-700 dark:text-green-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
                  {hasPasscode ? 'Active' : 'Not set'}
                </span>
              </div>
              <form onSubmit={(e) => void handleUpdatePasscode(e, false)} className="grid gap-4 sm:grid-cols-2">
                <Field label={hasPasscode ? 'New passcode' : 'Passcode'} hint="4–12 letters or digits. Sign in with your email, phone, or ID.">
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

            {(() => {
              const hasMatchedFaceTest = Boolean(
                user.hasFaceReference &&
                  (myFaceVerificationsQuery.data?.hasMatchedFaceTest ||
                    (myFaceVerificationsQuery.data?.verifications || []).some((fv) => {
                      if (fv.purpose !== 'self_check' || fv.status !== 'verified') return false;
                      if (!user.faceCapturedAt) return true;
                      const capturedMs = new Date(user.faceCapturedAt).getTime();
                      const checkedMs = new Date(fv.completedAt || fv.createdAt).getTime();
                      return (
                        !Number.isFinite(capturedMs) ||
                        !Number.isFinite(checkedMs) ||
                        checkedMs >= capturedMs - 2000
                      );
                    })),
              );

              return (
                <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <ScanFace className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                      Face verification reference
                    </h3>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-neutral-500 dark:text-neutral-400">
                        {faceVerificationMode === 'manual' ? 'Manual review' : 'Automated check'}
                      </span>
                      <span aria-hidden className="text-neutral-300 dark:text-neutral-700">·</span>
                      <span
                        className={`font-medium ${
                          user.hasFaceReference
                            ? 'text-green-700 dark:text-green-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {user.hasFaceReference
                          ? hasMatchedFaceTest
                            ? 'Enrolled · Matched'
                            : 'Enrolled'
                          : 'Not enrolled'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {user.faceReferenceUrl ? (
                        <div
                          className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700"
                          title="Blurred for privacy and security"
                        >
                          <MediaImage
                            src={user.faceReferenceUrl}
                            alt="Enrolled face verification portrait (blurred for security)"
                            draggable={false}
                            wrapperClassName="h-full w-full pointer-events-none select-none"
                            className="h-full w-full scale-110 object-cover blur-md pointer-events-none select-none"
                          />
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 text-white/90"
                          >
                            <Lock className="h-4 w-4 drop-shadow" />
                          </span>
                        </div>
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-white text-neutral-400 dark:border-neutral-700 dark:bg-neutral-950">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-neutral-900 dark:text-white">
                          {user.hasFaceReference
                            ? hasMatchedFaceTest
                              ? 'Verified private face reference active'
                              : 'Private face reference active'
                            : 'Enroll a private face reference'}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                          {user.faceCapturedAt
                            ? `Captured ${new Date(user.faceCapturedAt).toLocaleDateString()} · Preview blurred for security · ${
                                faceAuthEnabled
                                  ? 'Enabled for sign-in, unlocking, recovery, device linking & desk checks.'
                                  : 'Used when desk officers or phone change reviews verify identity.'
                              }`
                            : faceAuthEnabled
                              ? 'Capture a quick webcam portrait to sign in with face verification, unlock or recover your account, and link devices.'
                              : 'Capture a quick webcam portrait so Huduma desks and account reviews can confirm your identity.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(!user.hasFaceReference || !hasMatchedFaceTest) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={faceBusy || !isOnline}
                          onClick={() => setFaceModalMode('enroll')}
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {user.hasFaceReference ? 'Update photo' : 'Enroll face'}
                        </Button>
                      )}
                      {user.hasFaceReference && !hasMatchedFaceTest && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={faceBusy || !isOnline}
                          onClick={() => setFaceModalMode('self_check')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Test match
                        </Button>
                      )}
                      {user.hasFaceReference && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={faceBusy || !isOnline}
                          onClick={() => {
                            setRemoveFacePassword('');
                            setShowRemoveFaceConfirm(true);
                          }}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>

                  {(myFaceVerificationsQuery.data?.verifications || []).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                        Recent verification checks
                      </div>
                      <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white text-xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                        {(myFaceVerificationsQuery.data?.verifications || []).slice(0, 4).map((fv) => (
                          <li key={fv.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                            <div className="min-w-0">
                              <span className="font-semibold capitalize text-neutral-900 dark:text-white">
                                {fv.purpose.replace(/_/g, ' ')}
                              </span>
                              <span className="mx-1.5 text-neutral-300 dark:text-neutral-700">·</span>
                              <span className="text-neutral-600 dark:text-neutral-400">
                                {fv.summary}
                              </span>
                            </div>
                            <span
                              className={`font-semibold uppercase tracking-wide tabular-nums ${
                                fv.status === 'verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : fv.status === 'mismatch' || fv.status === 'declined'
                                    ? 'text-red-700 dark:text-red-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {fv.status === 'verified' ? 'Matched' : fv.status.replace(/_/g, ' ')}
                              {user.role !== 'citizen' && typeof fv.confidence === 'number'
                                ? ` (${fv.confidence}%)`
                                : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}
          </Section>

          {/* Sessions & linked devices */}
          <Section
            id="devices"
            icon={<Smartphone className="h-4 w-4" />}
            title="Sessions & devices"
            description="Accounts allow one active device at a time. Review signed-in browsers and manage linked devices."
          >
            <div className="space-y-4">
              {(() => {
                const currentLinkedDevice = (mySessionsQuery.data?.devices || []).find(
                  (dev) => dev.isCurrent && dev.isLinked,
                );
                const linkedViaFace =
                  currentLinkedDevice?.verifiedVia === 'face_verification';
                const linkedViaPassword =
                  currentLinkedDevice?.verifiedVia === 'credential_confirm';

                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-900 dark:text-white">
                        <span>Single-device sign-in protection is active</span>
                        {currentLinkedDevice && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {linkedViaFace
                              ? 'This device linked with face'
                              : linkedViaPassword
                                ? 'This device linked with password'
                                : 'This device is linked'}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                        Signing in on another browser or unlinked device requires verification before switching over.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {faceAuthEnabled && user.hasFaceReference && !linkedViaFace && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={faceBusy || linkingDevice || !isOnline}
                          onClick={() => setFaceModalMode('link_device')}
                        >
                          <ScanFace className="h-3.5 w-3.5" />
                          Verify &amp; link with face
                        </Button>
                      )}
                      {!linkedViaPassword && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={linkingDevice || !isOnline}
                          onClick={() => {
                            setLinkDevicePassword('');
                            setShowPasswordLinkModal(true);
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          Link with password
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Linked devices */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                    Linked devices
                  </h3>
                  {mySessionsQuery.isFetching && (
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">Refreshing…</span>
                  )}
                </div>
                {(mySessionsQuery.data?.devices || []).length === 0 ? (
                  <p className="rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                    No device history recorded yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                    {(mySessionsQuery.data?.devices || []).map((dev) => {
                      const busy = sessionActionBusy === `dev-${dev.id}`;
                      return (
                        <li
                          key={dev.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-neutral-900 dark:text-white">
                                {dev.deviceName}
                              </span>
                              {dev.isCurrent && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  This device
                                </span>
                              )}
                              {!dev.isLinked && (
                                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                                  Unlinked
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                              {dev.browser} · {dev.os}
                              {dev.ipAddress ? ` · ${dev.ipAddress}` : ''} · Verified via{' '}
                              {dev.verifiedVia.replace(/_/g, ' ')} · Last seen{' '}
                              {new Date(dev.lastSeenAt).toLocaleString()}
                            </p>
                          </div>
                          {dev.isLinked && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy || !isOnline}
                              onClick={async () => {
                                setSessionActionBusy(`dev-${dev.id}`);
                                try {
                                  const res = await api.unlinkDevice(dev.id);
                                  await queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]});
                                  toast.success(`Unlinked ${dev.deviceName}.`);
                                  if (res.unlinkedCurrent) {
                                    logout();
                                    void navigate({to: '/login'});
                                  }
                                } catch (err) {
                                  toast.error(failMessage(err, 'Could not unlink device.'));
                                } finally {
                                  setSessionActionBusy(null);
                                }
                              }}
                            >
                              {busy ? 'Unlinking…' : 'Unlink'}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Login sessions */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                    Login sessions
                  </h3>
                  {(mySessionsQuery.data?.sessions || []).some((s) => s.isActive && !s.isCurrent) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={sessionActionBusy === 'revoke-others' || !isOnline}
                      onClick={async () => {
                        setSessionActionBusy('revoke-others');
                        try {
                          await api.revokeOtherSessions();
                          await queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]});
                          toast.success('Signed out all other active sessions.');
                        } catch (err) {
                          toast.error(failMessage(err, 'Unable to sign out other sessions.'));
                        } finally {
                          setSessionActionBusy(null);
                        }
                      }}
                    >
                      {sessionActionBusy === 'revoke-others'
                        ? 'Signing out…'
                        : 'Sign out other sessions'}
                    </Button>
                  )}
                </div>
                {(mySessionsQuery.data?.sessions || []).length === 0 ? (
                  <p className="rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                    No active sessions found.
                  </p>
                ) : (
                  <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                    {(mySessionsQuery.data?.sessions || []).slice(0, 8).map((sess) => {
                      const busy = sessionActionBusy === `sess-${sess.id}`;
                      return (
                        <li
                          key={sess.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-neutral-900 dark:text-white">
                                {sess.deviceName}
                              </span>
                              {sess.isCurrent && sess.isActive && (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  Current session
                                </span>
                              )}
                              {!sess.isCurrent && sess.isActive && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                  Active
                                </span>
                              )}
                              {!sess.isActive && (
                                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                                  {sess.revokedReason === 'switched_device'
                                    ? 'Switched device'
                                    : sess.revokedReason === 'account_locked'
                                      ? 'Locked'
                                      : sess.revokedReason
                                        ? 'Ended'
                                        : 'Expired'}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                              {sess.browser} · {sess.os}
                              {sess.ipAddress ? ` · ${sess.ipAddress}` : ''} · Active{' '}
                              {new Date(sess.lastActiveAt).toLocaleString()}
                            </p>
                          </div>
                          {sess.isActive && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy || !isOnline}
                              onClick={async () => {
                                setSessionActionBusy(`sess-${sess.id}`);
                                try {
                                  const res = await api.revokeSession(sess.id);
                                  await queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]});
                                  toast.success('Session ended.');
                                  if (res.revokedCurrent) {
                                    logout();
                                    void navigate({to: '/login'});
                                  }
                                } catch (err) {
                                  toast.error(failMessage(err, 'Could not end session.'));
                                } finally {
                                  setSessionActionBusy(null);
                                }
                              }}
                            >
                              {busy ? 'Ending…' : sess.isCurrent ? 'Sign out' : 'Revoke'}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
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
                <Button variant="outline" size="sm" onClick={() => setShowClearCacheConfirm(true)}>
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
            <SettingRow
              icon={<Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
              title="Lock account now"
              description="Immediately locks sign-in and disconnects active sessions until you unlock with Face Verification or a backup recovery code."
              control={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isOnline || lockingAccount}
                  onClick={() => setShowLockAccountConfirm(true)}
                >
                  Lock account
                </Button>
              }
            />
            <div className="border-t border-neutral-100 pt-6 dark:border-neutral-800">
              <SettingRow
                icon={<Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />}
                title="Delete account"
                description={
                  !canDeleteAccount
                    ? 'Manager accounts are removed by the Centre Administrator.'
                    : user.role === 'admin'
                      ? 'Deletes this administrator account. If you are the only admin, you must transfer the administrator role first.'
                      : user.role === 'department'
                        ? 'Deletes your officer account. If you are the sole officer on this desk, you must transfer the desk role first.'
                        : 'Permanently removes your profile and conversations. This can’t be undone.'
                }
                control={
                  <button
                    type="button"
                    disabled={!canDeleteAccount || !isOnline}
                    onClick={openDeleteAccountModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
                  >
                    Delete account…
                  </button>
                }
              />
            </div>
          </Section>
        </div>
      </motion.main>

      {/* Sign out confirmation */}
      <Dialog
        open={showSignOutConfirm}
        onOpenChange={(open) => {
          if (!open) setShowSignOutConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => setShowSignOutConfirm(false)}>
          <DialogTitle>Sign out of Huduma Hub?</DialogTitle>
          <DialogDescription>
            You will need to sign in again to access your chats on this device.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowSignOutConfirm(false)}>
            Stay signed in
          </Button>
          <Button type="button" size="sm" onClick={handleConfirmSignOut}>
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Clear cache confirmation */}
      <Dialog
        open={showClearCacheConfirm}
        onOpenChange={(open) => {
          if (!open) setShowClearCacheConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => setShowClearCacheConfirm(false)}>
          <DialogTitle>Clear local message cache?</DialogTitle>
          <DialogDescription>
            {outboxCount > 0
              ? `You still have ${outboxCount} unsent offline message(s). Sync them first, or they may be lost.`
              : 'Cached conversations on this device will be removed and reloaded the next time you are online.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowClearCacheConfirm(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => void handleConfirmClearCache()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear cache</span>
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Regenerate recovery codes confirmation */}
      <Dialog
        open={showRegenCodesConfirm}
        onOpenChange={(open) => {
          if (!open) setShowRegenCodesConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => setShowRegenCodesConfirm(false)}>
          <DialogTitle>Generate new recovery codes?</DialogTitle>
          <DialogDescription>
            This immediately invalidates all of your previous single-use recovery codes. Be ready to save the new set offline.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowRegenCodesConfirm(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => void handleConfirmRegenerateCodes()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Generate new codes</span>
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Delete account + optional/required role transfer */}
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
            {(user.role === 'admin' || user.role === 'department') && (
              <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-start gap-2 text-xs">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="text-neutral-700 dark:text-neutral-300">
                    {requiresRoleTransfer ? (
                      <>
                        <span className="font-semibold text-red-700 dark:text-red-400">Role transfer required.</span>{' '}
                        {user.role === 'admin'
                          ? 'No other administrator exists. Choose an active user to take over as administrator.'
                          : 'No other officer manages this department desk. Choose an active user to take over this desk.'}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">Optional role handover.</span>{' '}
                        {otherManagersCount} other active{' '}
                        {user.role === 'admin' ? 'administrator(s)' : 'desk officer(s)'} exist, or you can transfer your role to another user.
                      </>
                    )}
                  </div>
                </div>

                {loadingTransfer ? (
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Loading eligible users…</div>
                ) : (
                  <>
                    {transferCandidates.length > 0 && (
                      <Field label={requiresRoleTransfer ? 'Transfer role to user' : 'Transfer role (optional)'}>
                        {(p) => (
                          <Select
                            {...p}
                            value={selectedTransferUserId}
                            onChange={(e) => {
                              setSelectedTransferUserId(e.target.value);
                              setVerifiedTransferUser(null);
                              setDeleteError(null);
                            }}
                          >
                            <option value="">
                              {requiresRoleTransfer ? 'Select a user to transfer role…' : 'Keep existing team without transfer'}
                            </option>
                            {transferCandidates.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name} ({maskValue(c.email, 'email')} · {c.role})
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Or look up by email, phone, or National ID
                      </label>
                      <div className="flex gap-2">
                        <Input
                          type="text"
                          value={transferIdentifier}
                          onChange={(e) => {
                            setTransferIdentifier(e.target.value);
                            setVerifiedTransferUser(null);
                          }}
                          placeholder="user@example.com, +254..., or ID"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={lookingUpTransfer || !transferIdentifier.trim()}
                          onClick={() => void handleLookupTransferUser()}
                        >
                          {lookingUpTransfer ? 'Finding…' : 'Verify'}
                        </Button>
                      </div>
                      {verifiedTransferUser && (
                        <p className="text-xs font-medium text-green-700 dark:text-green-400">
                          Verified: {verifiedTransferUser.name} ({maskValue(verifiedTransferUser.email, 'email')})
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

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
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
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
              disabled={
                deleting ||
                !deletePassword ||
                deleteConfirmText !== 'DELETE' ||
                (requiresRoleTransfer && !hasTransferTarget)
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deleting ? 'Deleting…' : 'Delete my account'}</span>
            </button>
          </DialogFooter>
        </form>
      </Dialog>

      <FaceCaptureModal
        open={faceModalMode !== null}
        onOpenChange={(open) => {
          if (!open) setFaceModalMode(null);
        }}
        busy={faceBusy}
        title={
          faceModalMode === 'enroll'
            ? user.hasFaceReference
              ? 'Update face reference photo'
              : 'Enroll face reference photo'
            : faceModalMode === 'phone_change'
              ? 'Live identity check for phone change'
              : faceModalMode === 'link_device'
                ? 'Verify & link this device'
                : 'Run live face verification check'
        }
        description={
          faceModalMode === 'enroll'
            ? 'This private portrait stays linked to your account for identity verification at desks and account reviews.'
            : faceModalMode === 'link_device'
              ? 'Capture a live camera frame to verify your identity and mark this browser as a linked device.'
              : 'Capture a live camera frame to compare against your enrolled face reference.'
        }
        confirmLabel={
          faceModalMode === 'enroll'
            ? 'Save face reference'
            : faceModalMode === 'link_device'
              ? 'Verify & link device'
              : 'Verify live capture'
        }
        busyLabel={faceModalMode === 'enroll' ? 'Saving…' : 'Verifying…'}
        onCapture={async (dataUrl) => {
          setFaceBusy(true);
          try {
            if (faceModalMode === 'enroll') {
              await api.uploadFaceReference(dataUrl);
              await Promise.all([
                refreshUser(),
                queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]}),
              ]);
              toast.success('Face reference saved securely to your account.');
            } else if (faceModalMode === 'link_device') {
              const res = await api.linkCurrentDevice({method: 'face', imageDataUrl: dataUrl});
              await Promise.all([
                queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]}),
                queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]}),
              ]);
              toast.success(res.message);
            } else {
              const res = await api.verifyLiveFace({
                imageDataUrl: dataUrl,
                purpose: faceModalMode === 'phone_change' ? 'phone_change' : 'self_check',
              });
              if (faceModalMode === 'phone_change') {
                setAttachedPhoneFaceVerification(res.verification);
              }
              await queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
              if (res.verification.status === 'verified') {
                toast.success(res.verification.summary);
              } else if (res.verification.status === 'mismatch') {
                toast.error(res.verification.summary);
              } else {
                toast.info(res.verification.summary);
              }
            }
          } finally {
            setFaceBusy(false);
          }
        }}
      />

      <NationalIdVerificationModal
        open={showNationalIdVerifyModal}
        onOpenChange={setShowNationalIdVerifyModal}
        initialNationalId={nationalId || user.nationalId || ''}
        isNationalIdLocked={isNationalIdLocked}
        onCompleted={async (res) => {
          if (res.user.nationalId) {
            setNationalId(res.user.nationalId);
          }
          await Promise.all([
            refreshUser(),
            queryClient.invalidateQueries({queryKey: ['my-national-id-status', user.id]}),
            queryClient.invalidateQueries({queryKey: ['admin-overview']}),
          ]);
        }}
      />

      <Dialog
        open={showPasswordLinkModal}
        onOpenChange={(open) => {
          if (!open && !linkingDevice) setShowPasswordLinkModal(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => !linkingDevice && setShowPasswordLinkModal(false)}>
          <DialogTitle>Link this device with password</DialogTitle>
          <DialogDescription>
            Confirm your current password to mark this browser as a linked device on your account.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!linkDevicePassword) return;
            setLinkingDevice(true);
            try {
              const res = await api.linkCurrentDevice({
                method: 'password',
                currentPassword: linkDevicePassword,
              });
              await queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]});
              setShowPasswordLinkModal(false);
              setLinkDevicePassword('');
              toast.success(res.message);
            } catch (err) {
              toast.error(failMessage(err, 'Could not link this device.'));
            } finally {
              setLinkingDevice(false);
            }
          }}
        >
          <DialogBody>
            <Field label="Current password">
              {(p) => (
                <PasswordInput
                  {...p}
                  required
                  autoComplete="current-password"
                  value={linkDevicePassword}
                  onChange={(e) => setLinkDevicePassword(e.target.value)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={linkingDevice}
              onClick={() => setShowPasswordLinkModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={linkingDevice || !linkDevicePassword}>
              {linkingDevice ? 'Linking…' : 'Verify & link'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog
        open={showLockAccountConfirm}
        onOpenChange={(open) => {
          if (!open && !lockingAccount) setShowLockAccountConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => !lockingAccount && setShowLockAccountConfirm(false)}>
          <DialogTitle>Lock your account immediately?</DialogTitle>
          <DialogDescription>
            All active sessions will sign out right away. To sign back in later, unlock your account using{' '}
            {faceAuthEnabled && user.hasFaceReference
              ? 'Face Verification or a single-use recovery code.'
              : 'a single-use backup recovery code.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={lockingAccount}
            onClick={() => setShowLockAccountConfirm(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={lockingAccount || !isOnline}
            onClick={async () => {
              setLockingAccount(true);
              try {
                await api.lockMyAccount('Locked manually from account security settings');
                setShowLockAccountConfirm(false);
                logout();
                toast.warning('Your account is now locked. Use Face Verification or a recovery code to unlock.', {
                  title: 'Account Locked',
                });
                void navigate({to: '/login'});
              } catch (err) {
                toast.error(failMessage(err, 'Could not lock your account.'));
              } finally {
                setLockingAccount(false);
              }
            }}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{lockingAccount ? 'Locking…' : 'Lock account'}</span>
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        open={showRemoveFaceConfirm}
        onOpenChange={(open) => {
          if (!open) setShowRemoveFaceConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => setShowRemoveFaceConfirm(false)}>
          <DialogTitle>Remove enrolled face reference?</DialogTitle>
          <DialogDescription>
            Enter your current password to remove your enrolled portrait photo from Huduma Hub.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!removeFacePassword) return;
            setFaceBusy(true);
            try {
              await api.deleteFaceReference(removeFacePassword);
              await Promise.all([
                refreshUser(),
                queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]}),
              ]);
              setShowRemoveFaceConfirm(false);
              setRemoveFacePassword('');
              toast.success('Face reference removed.');
            } catch (err) {
              toast.error(failMessage(err, 'Could not remove face reference.'));
            } finally {
              setFaceBusy(false);
            }
          }}
        >
          <DialogBody>
            <Field label="Current password">
              {(p) => (
                <PasswordInput
                  {...p}
                  required
                  autoComplete="current-password"
                  value={removeFacePassword}
                  onChange={(e) => setRemoveFacePassword(e.target.value)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={faceBusy}
              onClick={() => setShowRemoveFaceConfirm(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="destructive" disabled={faceBusy || !removeFacePassword}>
              {faceBusy ? 'Removing…' : 'Remove photo'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};