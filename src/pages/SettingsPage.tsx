import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  Film,
  Handshake,
  KeyRound,
  Link2,
  Loader2,
  LocateFixed,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  PenTool,
  RefreshCw,
  Scale,
  ScanFace,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {
  AVATAR_SWATCHES,
  SettingRow,
  SettingsSection as Section,
} from '../components/SettingsPrimitives.tsx';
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
import {FormField as Field} from '../components/ui/form-field.tsx';
import {Input} from '../components/ui/input.tsx';
import {PasswordInput} from '../components/ui/password-input.tsx';
import {Switch} from '../components/ui/switch.tsx';
import {
  useHuduma,
  VIDEO_STREAM_CHUNK_MB_PRESETS,
} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  maskValue,
  type DataExportRequestItem,
  type FaceVerificationItem,
  type LocationSource,
  type ThemeMode,
} from '../lib/api.ts';
import {
  clearRouteDraft,
  peekRouteDraft,
  saveRouteDraft,
  setPendingFaceCaptureRequest,
  useConsumeFaceCaptureResults,
} from '../lib/faceCaptureBridge.ts';
import {staggerContainer} from '../lib/motion.ts';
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
import {formatRemainingCountdown, usePrivacyClock} from '../lib/privacyTiming.ts';
import {
  getWebPushSupportState,
  isPushSubscribed,
  subscribeToWebPush,
  syncWebPushSubscriptionIfPermitted,
  unsubscribeFromWebPush,
} from '../lib/pushClient.ts';
import {UI_THEMES} from '../lib/themes.ts';

const SETTINGS_SECTIONS = [
  {id: 'profile', label: 'Profile'},
  {id: 'appearance', label: 'Appearance'},
  {id: 'notifications', label: 'Notifications'},
  {id: 'security', label: 'Security'},
  {id: 'devices', label: 'Devices'},
  {id: 'privacy', label: 'Privacy'},
  {id: 'offline', label: 'Offline'},
  {id: 'account', label: 'Account'},
] as const;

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
    developerEmail,
    userThemePreference,
    effectiveTheme,
    setUserThemePreference,
    uiTheme,
    setUiTheme,
    doodleBackdropEnabled,
    setDoodleBackdropEnabled,
    videoStreamChunkMb,
    setVideoStreamChunkMb,
    maxMessageMediaMb,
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
  const [activeSection, setActiveSection] = useState<string>('profile');

  // Profile
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [nationalId, setNationalId] = useState(user?.nationalId || '');
  const [location, setLocation] = useState(user?.location || '');
  const [locationSource, setLocationSource] = useState<LocationSource>(
    user?.locationSource || 'self_declared',
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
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
  const [testPushBusy, setTestPushBusy] = useState(false);
  const [, setPushPermissionTick] = useState(0);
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

  // Confirmation dialogs
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [showClearCacheConfirm, setShowClearCacheConfirm] = useState(false);
  const [showRegenCodesConfirm, setShowRegenCodesConfirm] = useState(false);

  // Masking sensitive details
  const [revealPhone, setRevealPhone] = useState(false);
  const [revealNationalId, setRevealNationalId] = useState(false);
  const [revealEmail, setRevealEmail] = useState(false);

  // Citizen phone number change request workflow
  const [settingsDraft] = useState(() =>
    peekRouteDraft<{
      showPhoneRequestForm: boolean;
      requestedNewPhone: string;
      requestedPhoneReason: string;
      attachedPhoneFaceVerification?: FaceVerificationItem | null;
    }>('settings'),
  );
  const [showPhoneRequestForm, setShowPhoneRequestForm] = useState(
    settingsDraft?.showPhoneRequestForm ?? false,
  );
  const [requestedNewPhone, setRequestedNewPhone] = useState(
    settingsDraft?.requestedNewPhone ?? '',
  );
  const [requestedPhoneReason, setRequestedPhoneReason] = useState(
    settingsDraft?.requestedPhoneReason ?? '',
  );
  const [requestedPhoneError, setRequestedPhoneError] = useState<string | null>(null);
  const [submittingPhoneRequest, setSubmittingPhoneRequest] = useState(false);
  const [attachedPhoneFaceVerification, setAttachedPhoneFaceVerification] =
    useState<FaceVerificationItem | null>(settingsDraft?.attachedPhoneFaceVerification ?? null);

  // Face verification reference & two-factor authentication (Face OR Email OTP)
  const [faceBusy, setFaceBusy] = useState(false);
  const [face2faBusy, setFace2faBusy] = useState(false);
  const [email2faBusy, setEmail2faBusy] = useState(false);
  const [showRemoveFaceConfirm, setShowRemoveFaceConfirm] = useState(false);
  const [removeFacePassword, setRemoveFacePassword] = useState('');
  const [showDisableFace2faConfirm, setShowDisableFace2faConfirm] = useState(false);
  const [disableFace2faPassword, setDisableFace2faPassword] = useState('');
  const [showDisableEmail2faConfirm, setShowDisableEmail2faConfirm] = useState(false);
  const [disableEmail2faPassword, setDisableEmail2faPassword] = useState('');
  const pendingEnable2faAfterEnrollRef = useRef(false);

  // Device linking, active session control, & manual emergency account lock
  const [showPasswordLinkModal, setShowPasswordLinkModal] = useState(false);
  const [linkDevicePassword, setLinkDevicePassword] = useState('');
  const [linkingDevice, setLinkingDevice] = useState(false);
  const [sessionActionBusy, setSessionActionBusy] = useState<string | null>(null);
  const [showLockAccountConfirm, setShowLockAccountConfirm] = useState(false);
  const [lockingAccount, setLockingAccount] = useState(false);

  const [cancelingNationalId, setCancelingNationalId] = useState(false);
  const [exportingPersonalData, setExportingPersonalData] = useState(false);
  const [dataExportReason, setDataExportReason] = useState('');
  const [requestingDataExport, setRequestingDataExport] = useState(false);
  const [cancelingDataExport, setCancelingDataExport] = useState(false);
  const [revokingDeptGrantId, setRevokingDeptGrantId] = useState<number | null>(null);
  const [confirmRevokeDeptGrantId, setConfirmRevokeDeptGrantId] = useState<number | null>(null);
  const [deptAccessFilter, setDeptAccessFilter] = useState<
    'all' | 'active' | 'revoked' | 'denied' | 'expired'
  >('all');
  const [showAllDeptAccess, setShowAllDeptAccess] = useState(false);
  const privacyNowMs = usePrivacyClock(Boolean(user));

  const bootstrapQuery = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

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

  const myDataExportsQuery = useQuery({
    queryKey: ['my-data-export-requests', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyDataExportRequests(),
  });

  const myDeptDataAccessQuery = useQuery({
    queryKey: ['my-department-data-access', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyDepartmentDataAccess(),
  });

  const partnerOverviewQuery = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyPartnerOverview(),
    staleTime: 60_000,
  });
  const isPartnerManager = Boolean(partnerOverviewQuery.data?.isPartnerManager);
  const managedPartners = partnerOverviewQuery.data?.sponsors ?? [];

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

  const hydratedPiiRef = useRef<{
    userId: number;
    phone: boolean;
    nationalId: boolean;
    recoveryEmail: boolean;
  }>({userId: 0, phone: false, nationalId: false, recoveryEmail: false});

  // Sync local form state once per signed-in user, while allowing background session
  // restoration to fill stripped PII fields (phone, nationalId, recoveryEmail) on initial reload.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (syncedUserId.current !== user.id) {
      syncedUserId.current = user.id;
      hydratedPiiRef.current = {
        userId: user.id,
        phone: Boolean(user.phone),
        nationalId: Boolean(user.nationalId),
        recoveryEmail: Boolean(user.recoveryEmail),
      };
      setName(user.name);
      setPhone(user.phone || '');
      setNationalId(user.nationalId || '');
      setLocation(user.location || '');
      setLocationSource(user.locationSource || 'self_declared');
      setGpsError(null);
      setAvatarColor(user.avatarColor);
      setEmailNotifications(user.emailNotifications);
      setRecoveryEmail(user.recoveryEmail || '');
      setHasPasscode(Boolean(user.hasPasscode));
      void isPushSubscribed().then((subActive) =>
        setPushSubscribed(Boolean(subActive && user.pushNotifications)),
      );
      void api
        .getSecurityStatus()
        .then((sec) => {
          if (sec.recoveryEmail) {
            hydratedPiiRef.current.recoveryEmail = true;
            setRecoveryEmail(sec.recoveryEmail);
          }
          setRemainingCodes(sec.remainingRecoveryCodes);
          setHasPasscode(sec.hasPasscode);
        })
        .catch(() => {});
      return;
    }

    if (!hydratedPiiRef.current.phone && user.phone) {
      hydratedPiiRef.current.phone = true;
      setPhone((prev) => prev || user.phone || '');
    } else if (user.role === 'citizen' && user.phone) {
      setPhone(user.phone);
    }

    if (!hydratedPiiRef.current.nationalId && user.nationalId) {
      hydratedPiiRef.current.nationalId = true;
      setNationalId((prev) => prev || user.nationalId || '');
    }

    if (!hydratedPiiRef.current.recoveryEmail && user.recoveryEmail) {
      hydratedPiiRef.current.recoveryEmail = true;
      setRecoveryEmail((prev) => prev || user.recoveryEmail || '');
    }
  }, [user, isAuthLoading, navigate]);

  useEffect(() => {
    const pushSupport = getWebPushSupportState();
    if (!user || !webpushSupported || !pushSupport.supported) {
      setPushSubscribed(false);
      return;
    }
    let cancelled = false;
    const syncPushUiState = () => {
      void isPushSubscribed().then((subActive) => {
        if (!cancelled) {
          setPushSubscribed(Boolean(subActive && user.pushNotifications));
        }
      });
    };
    syncPushUiState();

    let permissionStatus: PermissionStatus | null = null;
    const handlePermissionChange = () => {
      if (cancelled) return;
      setPushPermissionTick((t) => t + 1);
      syncPushUiState();
    };
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      void navigator.permissions
        .query({name: 'notifications'})
        .then((status) => {
          if (cancelled) return;
          permissionStatus = status;
          status.addEventListener('change', handlePermissionChange);
        })
        .catch(() => {});
    }

    window.addEventListener('huduma:push-state-changed', syncPushUiState);

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', syncPushUiState);
      return () => {
        cancelled = true;
        permissionStatus?.removeEventListener('change', handlePermissionChange);
        window.removeEventListener('huduma:push-state-changed', syncPushUiState);
        navigator.serviceWorker.removeEventListener('controllerchange', syncPushUiState);
      };
    }
    return () => {
      cancelled = true;
      permissionStatus?.removeEventListener('change', handlePermissionChange);
      window.removeEventListener('huduma:push-state-changed', syncPushUiState);
    };
  }, [user, webpushSupported]);

  useEffect(() => {
    if (isAuthLoading || !user || typeof window === 'undefined') return;
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(rawHash);
      target?.scrollIntoView({behavior: 'smooth', block: 'start'});
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isAuthLoading, user]);

  useConsumeFaceCaptureResults(
    ['settings_enroll', 'settings_self_check', 'settings_phone_change', 'settings_link_device'],
    (capture) => {
      if (!user) return;

      if (capture.purpose === 'settings_enroll' && capture.status === 'completed') {
        const shouldEnable2fa = pendingEnable2faAfterEnrollRef.current;
        pendingEnable2faAfterEnrollRef.current = false;
        if (shouldEnable2fa) {
          setFace2faBusy(true);
          void api
            .updateFaceTwoFactor({enabled: true})
            .then(async () => {
              await refreshUser();
              await queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
              toast.success('Face reference saved and two-factor face verification enabled.');
            })
            .catch(async (err) => {
              await refreshUser();
              await queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
              toast.error(
                err instanceof Error
                  ? err.message
                  : 'Face reference saved, but two-factor verification could not be enabled.',
              );
            })
            .finally(() => {
              setFace2faBusy(false);
            });
          return;
        }
        void refreshUser();
        void queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
        toast.success(
          capture.user.faceReferenceLocked
            ? 'All 6 face angles saved. Remove anytime with your password to re-enroll.'
            : 'Face reference angles saved securely to your account.',
        );
      } else if (capture.purpose === 'settings_link_device' && capture.status === 'completed') {
        void queryClient.invalidateQueries({queryKey: ['my-sessions', user.id]});
        void queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
        toast.success(capture.message);
      } else if (
        (capture.purpose === 'settings_self_check' ||
          capture.purpose === 'settings_phone_change') &&
        capture.status === 'completed'
      ) {
        if (capture.purpose === 'settings_phone_change') {
          setShowPhoneRequestForm(true);
          setAttachedPhoneFaceVerification(capture.verification);
        }
        void queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
        if (capture.verification.status === 'verified') {
          toast.success(capture.verification.summary);
        } else if (capture.verification.status === 'mismatch') {
          toast.error(capture.verification.summary);
        } else {
          toast.info(capture.verification.summary);
        }
        clearRouteDraft('settings');
      }
    },
  );

  useEffect(() => {
    if (isAuthLoading || !user || typeof window === 'undefined') return;
    if (typeof IntersectionObserver === 'undefined') return;

    const elements = SETTINGS_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      {rootMargin: '-15% 0px -65% 0px', threshold: 0},
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [isAuthLoading, user]);

  if (isAuthLoading || !user) return null;

  const allFaceAngles = ['front', 'left', 'right', 'up', 'down', 'alt_light'] as const;
  const hasAllFaceAngles = Boolean(
    user.faceReferenceLocked ||
      (user.hasFaceReference &&
        allFaceAngles.every((angle) =>
          (user.faceSampleAngles as readonly string[] | undefined)?.includes(angle),
        )),
  );

  const launchFaceCapture = (
    mode: 'enroll' | 'self_check' | 'phone_change' | 'link_device',
  ) => {
    if (mode === 'enroll' && hasAllFaceAngles) {
      toast.info('All 6 face angles are already set up and locked.');
      return;
    }
    saveRouteDraft('settings', {
      showPhoneRequestForm,
      requestedNewPhone,
      requestedPhoneReason,
      attachedPhoneFaceVerification,
    });
    const purpose =
      mode === 'enroll'
        ? 'settings_enroll'
        : mode === 'phone_change'
          ? 'settings_phone_change'
          : mode === 'link_device'
            ? 'settings_link_device'
            : 'settings_self_check';
    const existingAngles =
      mode === 'enroll' && user.hasFaceReference
        ? user.faceSampleAngles?.length
          ? [...user.faceSampleAngles]
          : (['front'] as const)
        : undefined;
    setPendingFaceCaptureRequest({
      purpose,
      returnTo: '/settings',
      returnLabel: 'Settings',
      title:
        mode === 'enroll'
          ? user.hasFaceReference
            ? 'Add remaining face angles'
            : 'Set up multi-angle Face ID'
          : mode === 'phone_change'
            ? 'Live identity check for phone change'
            : mode === 'link_device'
              ? 'Verify & link this device'
              : 'Run live face verification check',
      description:
        mode === 'enroll'
          ? user.hasFaceReference
            ? 'Already-configured angles are skipped automatically — capture the remaining angles in one smooth pass.'
            : 'Capture your front face and gentle side or tilt angles so verification works smoothly across angles and lighting.'
          : mode === 'link_device'
            ? 'Capture a live camera frame to verify your identity and mark this browser as a linked device.'
            : 'Capture a live camera frame to compare against your enrolled face reference.',
      confirmLabel:
        mode === 'enroll'
          ? 'Save face reference'
          : mode === 'link_device'
            ? 'Verify & link device'
            : 'Verify live capture',
      busyLabel: mode === 'enroll' ? 'Saving…' : 'Verifying…',
      meta: existingAngles && existingAngles.length > 0 ? {enrolledAngles: [...existingAngles]} : undefined,
    });
  };

  const isReadOnly = user.role === 'manager' && countGrantedRights(user.permissions) === 0;
  const canEditRecovery = !isReadOnly;
  const isNationalIdLocked = Boolean((user.nationalId || '').trim());
  const isCitizenPhoneLocked = user.role === 'citizen' && Boolean((user.phone || '').trim());
  const phoneRequests = phoneRequestsQuery.data?.requests || [];
  const pendingPhoneRequest = phoneRequests.find((r) => r.status === 'pending') || null;
  const latestReviewedPhoneRequest = phoneRequests.find((r) => r.status !== 'pending') || null;

  const nationalIdStatus =
    myNationalIdQuery.data?.nationalIdStatus || user.nationalIdStatus || 'unverified';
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
    locationSource !== (user.locationSource || 'self_declared') ||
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
        locationSource,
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

  const handleRequestDataExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || requestingDataExport || !isOnline) return;
    setRequestingDataExport(true);
    try {
      await api.requestDataExport(dataExportReason.trim() || undefined);
      setDataExportReason('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['my-data-export-requests', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.success('Request submitted. You can download your data once after an administrator or manager approves it.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not submit your data download request.'));
    } finally {
      setRequestingDataExport(false);
    }
  };

  const handleCancelDataExport = async (requestId: number) => {
    if (!user || cancelingDataExport || !isOnline) return;
    setCancelingDataExport(true);
    try {
      await api.cancelDataExportRequest(requestId);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['my-data-export-requests', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.info('Pending data download request cancelled.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not cancel your data download request.'));
    } finally {
      setCancelingDataExport(false);
    }
  };

  const handleDownloadPersonalData = async (requestId?: number) => {
    if (!user || exportingPersonalData || !isOnline) return;
    setExportingPersonalData(true);
    try {
      const payload = await api.exportMyPersonalData(requestId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `huduma-hub-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['my-data-export-requests', user.id]}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.success('Personal data export downloaded. This one-time download is now complete.');
    } catch (err) {
      await queryClient.invalidateQueries({queryKey: ['my-data-export-requests', user.id]});
      toast.error(failMessage(err, 'Could not export your personal data right now.'));
    } finally {
      setExportingPersonalData(false);
    }
  };

  const handleRevokeMyDeptDataAccess = async (grantId: number) => {
    if (!user || revokingDeptGrantId !== null || !isOnline) return;
    setRevokingDeptGrantId(grantId);
    setConfirmRevokeDeptGrantId(null);
    try {
      await api.revokeMyDepartmentDataAccess(grantId);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['my-department-data-access', user.id]}),
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.success('Department data access revoked immediately.');
    } catch (err) {
      toast.error(failMessage(err, 'Could not revoke department data access right now.'));
    } finally {
      setRevokingDeptGrantId(null);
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
    setLocationSource(user.locationSource || 'self_declared');
    setGpsError(null);
    setAvatarColor(user.avatarColor);
    setPhoneError(null);
    setNationalIdError(null);
  };

  const handleUseCurrentGps = async () => {
    if (isReadOnly || gpsLoading) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Location services are not supported in this browser.');
      return;
    }
    if (!isOnline) {
      setGpsError('Reconnect to look up your location from GPS.');
      return;
    }
    setGpsError(null);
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
        setLocationSource('gps');
        setGpsError(null);
      }
    } catch (err) {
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
    } finally {
      setGpsLoading(false);
    }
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
    const pushSupport = getWebPushSupportState();
    if (!pushSupport.supported) {
      toast.error(pushSupport.reason || 'Web Push notifications are not supported in this browser.');
      return;
    }
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        await unsubscribeFromWebPush();
        await api.updatePreferences({pushNotifications: false});
        setPushSubscribed(false);
        toast.info('Web Push notifications turned off for this device.');
      } else {
        await subscribeToWebPush();
        await api.updatePreferences({pushNotifications: true});
        setPushSubscribed(true);
        toast.success('Web Push notifications enabled on this device.');
      }
      await refreshUser();
      window.dispatchEvent(new CustomEvent('huduma:push-state-changed'));
    } catch (err) {
      toast.error(
        failMessage(err, 'Could not change push settings. Check your browser permissions.'),
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    const pushSupport = getWebPushSupportState();
    if (!pushSupport.supported) {
      toast.error(pushSupport.reason || 'Web Push notifications are not supported in this browser.');
      return;
    }
    setTestPushBusy(true);
    try {
      if (Notification.permission !== 'granted') {
        await subscribeToWebPush();
        setPushSubscribed(true);
      } else {
        await syncWebPushSubscriptionIfPermitted();
      }

      const res = await api.testPush();
      if (res.sent > 0) {
        toast.info(
          'Test push sent from server! Look for your browser banner or notification center alert.',
          {title: 'Browser Notification Sent'},
        );
      } else if (res.error) {
        toast.error(res.error);
        const subActive = await isPushSubscribed();
        setPushSubscribed(Boolean(subActive && user.pushNotifications));
      } else {
        toast.warning(
          'No active browser subscription found on the server. Toggle "Push on this device" off and back on to register this browser.',
        );
      }
    } catch (err) {
      toast.error(failMessage(err, 'Could not send test push. Make sure notifications are allowed in browser settings.'));
    } finally {
      setTestPushBusy(false);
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

  const canDeleteAccount = user.role !== 'manager';

  const offlineHint = !isOnline ? 'You are offline. Reconnect to save changes.' : null;

  return (
    <div className="min-h-screen text-neutral-900 dark:text-neutral-100">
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

        <div className="mt-5 pb-4">
          <h1 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-3xl">
            Settings
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Your profile, appearance, notifications, security and offline data.
          </p>
        </div>

        <nav
          aria-label="Settings sections"
          className="sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-1 overflow-x-auto border-y border-neutral-200 bg-white/85 px-4 py-2 backdrop-blur-md [scrollbar-width:none] sm:-mx-6 sm:px-6 dark:border-neutral-800 dark:bg-neutral-950/85 [&::-webkit-scrollbar]:hidden"
        >
          {SETTINGS_SECTIONS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={isActive ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setActiveSection(item.id);
                  const el = document.getElementById(item.id);
                  if (el) {
                    const reduced = window.matchMedia?.(
                      '(prefers-reduced-motion: reduce)',
                    ).matches;
                    el.scrollIntoView({
                      behavior: reduced ? 'auto' : 'smooth',
                      block: 'start',
                    });
                    window.history.replaceState(null, '', `#${item.id}`);
                  }
                }}
                className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[40px] ${
                  isActive
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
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

            {isPartnerManager && managedPartners.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300">
                    <Handshake className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                      Partner Manager Access Active
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      You are an assigned manager for{' '}
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                        {managedPartners.map((s) => s.name).join(', ')}
                      </span>
                      . You can configure campaigns, manage branding, and track analytics in the portal.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void navigate({to: '/partner'})}
                  className="shrink-0 self-start sm:self-auto gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  <Handshake className="h-3.5 w-3.5" />
                  <span>Open Partner Portal</span>
                </Button>
              </div>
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
                <Field
                  label="County or location"
                  error={gpsError}
                  labelAside={
                    !isReadOnly && locationSource !== 'gps' ? (
                      <button
                        type="button"
                        disabled={gpsLoading || !isOnline}
                        onClick={() => void handleUseCurrentGps()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 transition hover:underline disabled:opacity-50 dark:text-red-400"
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
                  {(p) => (
                    <Input
                      {...p}
                      type="text"
                      value={location}
                      onChange={(e) => {
                        setLocation(e.target.value);
                        setLocationSource('self_declared');
                        setGpsError(null);
                      }}
                    />
                  )}
                </Field>

                <div className="sm:col-span-2">
                  <div id="avatar-color-label" className="mb-2 text-sm font-medium text-neutral-800 dark:text-neutral-200">
                    Avatar colour
                  </div>
                  <div role="radiogroup" aria-labelledby="avatar-color-label" className="flex flex-wrap gap-2.5">
                    {AVATAR_SWATCHES.map(({value, label}) => {
                      const selected = avatarColor.toUpperCase() === value.toUpperCase();
                      const isMono = value.toUpperCase() === '#0A0A0A';
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={label}
                          onClick={() => setAvatarColor(value)}
                          style={isMono ? undefined : {backgroundColor: value}}
                          className={`flex h-9 w-9 items-center justify-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                            isMono
                              ? 'bg-[#0A0A0A] text-white dark:bg-white dark:text-neutral-950'
                              : 'text-white'
                          } ${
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-white">
                  <CreditCard className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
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
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 flex-1 basis-60 text-xs text-neutral-600 dark:text-neutral-400">
                  {nationalIdStatus === 'verified'
                    ? `Verified${nationalIdVerifiedMethod === 'auto_biometric' ? (latestNationalIdRequest?.selfieSnapshotUrl ? ' automatically by matching your ID photo and selfie' : ' automatically from your National ID photo') : nationalIdVerifiedMethod === 'admin_review' ? ' by centre administrator review' : ''}${nationalIdVerifiedAt ? ` on ${new Date(nationalIdVerifiedAt).toLocaleDateString()}` : ''}. Encrypted ID card photo saved on account.`
                    : 'Verify your Kenyan National ID or Maisha Namba using your physical card portrait and a live selfie. Your ID photo is encrypted and stored safely for ongoing services.'}
                </p>

                {!isReadOnly && nationalIdStatus !== 'verified' && (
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
                        variant="primary"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() => void navigate({to: '/settings/national-id'})}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          {nationalIdStatus === 'rejected'
                            ? 'Retry National ID check'
                            : 'Verify National ID'}
                        </span>
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {nationalIdStatus === 'verified' &&
                (myNationalIdQuery.data?.nationalIdCardUrl || user.nationalIdCardUrl) && (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200/80 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                    <div
                      className="relative h-14 w-24 shrink-0 overflow-hidden rounded border border-emerald-200 bg-neutral-950 dark:border-emerald-900"
                      title="Blurred for privacy and security"
                    >
                      <MediaImage
                        src={myNationalIdQuery.data?.nationalIdCardUrl || user.nationalIdCardUrl || ''}
                        alt="Encrypted verified ID card front (blurred for security)"
                        draggable={false}
                        wrapperClassName="h-full w-full pointer-events-none select-none"
                        className="h-full w-full scale-110 object-cover blur-md pointer-events-none select-none"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/95"
                      >
                        <Lock className="h-4 w-4 drop-shadow" />
                      </span>
                    </div>
                    <div className="min-w-0 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>Encrypted ID card retained on account</span>
                      </div>
                      <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                        Preview blurred for security · Kept encrypted on your account for ongoing desk requests and identity checks.
                      </p>
                    </div>
                  </div>
                )}

              {pendingNationalIdRequest && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {formatKenyanNationalIdKind(pendingNationalIdRequest.idKind)} ·{' '}
                      <span className="font-mono">
                        {maskValue(pendingNationalIdRequest.nationalIdNumber, 'id')}
                      </span>
                    </span>
                  </div>
                  <p className="mt-1 text-neutral-700 dark:text-neutral-300">
                    {pendingNationalIdRequest.summary}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <Lock className="h-3 w-3 shrink-0" />
                    <span>
                      Submitted photos stay encrypted on your account for admin review.
                    </span>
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
                              ? 'Face did not match'
                              : 'Cancelled'}
                    </span>
                    {latestNationalIdRequest.idCardImageUrl && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Lock className="h-3 w-3" />
                        <span>Encrypted ID retained</span>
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
                              : 'Set up your Face ID first if you want to attach a live face check.'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!isOnline}
                        onClick={() =>
                          launchFaceCapture(user.hasFaceReference ? 'phone_change' : 'enroll')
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
            description="Choose your light or dark mode, surface theme palette, and optional chat doodle background."
          >
            {themeForced ? (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                Display mode is currently locked to{' '}
                <span className="font-semibold capitalize text-black dark:text-white">{themeMode}</span>{' '}
                by your Huduma Centre administrator.
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  Display mode
                </p>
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
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[40px] ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5 border-t border-neutral-100 pt-6 dark:border-neutral-800">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                  Theme palette
                </p>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Applies across all pages &amp; chatrooms
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {UI_THEMES.map((theme) => {
                  const active = uiTheme === theme.id;
                  const swatch = effectiveTheme === 'dark' ? theme.dark : theme.light;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUiTheme(theme.id)}
                      className={`group flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-red-600 bg-red-50/60 ring-1 ring-red-600 dark:border-red-500 dark:bg-red-950/30 dark:ring-red-500'
                          : 'border-neutral-200 bg-white hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/80'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex h-10 w-12 shrink-0 flex-col justify-between overflow-hidden rounded-lg border p-1.5 shadow-xs"
                        style={{
                          backgroundColor: swatch.canvas,
                          borderColor: swatch.border,
                        }}
                      >
                        <span
                          className="block h-1.5 w-6 rounded-xs"
                          style={{backgroundColor: swatch.ink}}
                        />
                        <span
                          className="block h-3 w-full rounded-xs border"
                          style={{
                            backgroundColor: swatch.surface,
                            borderColor: swatch.border,
                          }}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-black dark:text-white">
                            {theme.label}
                          </span>
                          {active && (
                            <Check className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-neutral-600 dark:text-neutral-400">
                          {theme.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-neutral-100 pt-6 dark:border-neutral-800">
              <SettingRow
                icon={<PenTool className="h-4 w-4" />}
                title="Chat doodle background"
                description={
                  doodleBackdropEnabled
                    ? 'Subtle vector doodles appear behind chatrooms and direct messages.'
                    : 'Off. Clean solid canvas behind chatrooms and direct messages.'
                }
                control={
                  <Switch
                    checked={doodleBackdropEnabled}
                    onChange={() => setDoodleBackdropEnabled(!doodleBackdropEnabled)}
                    label="Chat doodle background"
                  />
                }
              />
            </div>

            <div className="space-y-3 border-t border-neutral-100 pt-6 dark:border-neutral-800">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    <Film className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-black dark:text-white">
                      Media &amp; large file stream buffer
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                      Streams videos, music/audio, large images, and large files in bounded{' '}
                      {videoStreamChunkMb} MB chunks for faster startup and lower data use (up to
                      your centre&apos;s {maxMessageMediaMb} MB upload limit).
                    </p>
                  </div>
                </div>
              </div>
              <div
                role="radiogroup"
                aria-label="Chat video stream buffer size in megabytes"
                className="grid grid-cols-5 gap-2"
              >
                {VIDEO_STREAM_CHUNK_MB_PRESETS.map((mb) => {
                  const active = videoStreamChunkMb === mb;
                  const subtitle =
                    mb === 0.5
                      ? 'Saver'
                      : mb === 1
                        ? 'Light'
                        : mb === 2
                          ? 'Balanced'
                          : mb === 4
                            ? 'Smooth'
                            : 'Fast';
                  return (
                    <button
                      key={mb}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setVideoStreamChunkMb(mb)}
                      className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition ${
                        active
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'group border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                      }`}
                    >
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {mb} MB
                      </span>
                      <span
                        className={`text-[10px] ${
                          active ? 'text-red-100' : 'text-neutral-500 group-hover:text-neutral-300 group-focus-visible:text-neutral-300 dark:text-neutral-400 dark:group-hover:text-neutral-600 dark:group-focus-visible:text-neutral-600'
                        }`}
                      >
                        {subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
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
            {webpushSupported && (() => {
              const pushSupport = getWebPushSupportState();
              const activePushChecked = pushSupport.supported ? pushSubscribed : false;
              const pushDescription = !pushSupport.supported
                ? pushSupport.reason || 'Web Push notifications are not supported in this browser.'
                : pushSupport.permission === 'denied'
                  ? pushSupport.inIframe
                    ? 'Notifications are blocked in this embedded view. Open the app in a separate browser tab and allow notifications.'
                    : 'Notifications are blocked in your browser site settings. Allow notifications in the address bar and toggle on.'
                  : activePushChecked
                    ? 'On. You will get alerts from this browser even when Huduma Hub is closed.'
                    : 'Off. Turn on to get alerts from this browser when Huduma Hub is closed.';
              return (
                <div className={emailSupported ? 'border-t border-neutral-100 pt-6 dark:border-neutral-800' : ''}>
                  <SettingRow
                    icon={<Bell className="h-4 w-4" />}
                    title="Push on this device"
                    description={pushDescription}
                    extra={
                      pushSupport.supported && activePushChecked && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleTestPush()}
                          disabled={!isOnline || testPushBusy}
                        >
                          {testPushBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>{testPushBusy ? 'Sending…' : 'Send test'}</span>
                        </Button>
                      )
                    }
                    control={
                      <Switch
                        checked={activePushChecked}
                        onChange={() => void handleTogglePush()}
                        label="Push notifications on this device"
                        disabled={!isOnline || pushBusy || !pushSupport.supported}
                      />
                    }
                  />
                </div>
              );
            })()}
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
                            ? hasAllFaceAngles
                              ? 'Enrolled · Matched · 6/6 angles'
                              : 'Enrolled · Matched'
                            : hasAllFaceAngles
                              ? 'Enrolled · 6/6 angles'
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
                            ? hasAllFaceAngles
                              ? 'All 6 face angles enrolled'
                              : hasMatchedFaceTest
                                ? 'Verified private face reference active'
                                : 'Private face reference active'
                            : 'Enroll a private face reference'}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                          {hasAllFaceAngles
                            ? `${
                                user.faceCapturedAt
                                  ? `Captured ${new Date(user.faceCapturedAt).toLocaleDateString()} · `
                                  : ''
                              }All 6 angles are set up and preview is blurred for security. You can remove your face verification anytime with your password to re-enroll.`
                            : user.faceCapturedAt
                              ? `Captured ${new Date(user.faceCapturedAt).toLocaleDateString()} · ${
                                  (user.faceSampleCount || 1) > 1
                                    ? `${user.faceSampleCount} of 6 angles active`
                                    : '1 angle enrolled — add side angles for better matching'
                                } · Preview blurred for security · ${
                                  faceAuthEnabled
                                    ? 'Enabled for sign-in, unlocking, recovery, device linking & desk checks.'
                                    : 'Used when desk officers or phone change reviews verify identity.'
                                }`
                              : faceAuthEnabled
                                ? 'Capture your face from multiple gentle angles so sign-in, unlocking, recovery, and desk checks work across lighting and angles.'
                                : 'Capture your face from multiple gentle angles so Huduma desks and account reviews can confirm your identity reliably.'}
                        </p>
                        {user.hasFaceReference && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Enrolled face angles">
                            {(
                              [
                                ['front', 'Front'],
                                ['left', 'Left'],
                                ['right', 'Right'],
                                ['up', 'Up'],
                                ['down', 'Down'],
                                ['alt_light', 'Lighting'],
                              ] as const
                            ).map(([key, label]) => {
                              const activeAngles = user.faceSampleAngles?.length
                                ? user.faceSampleAngles
                                : (['front'] as const);
                              const enrolled = (activeAngles as readonly string[]).includes(key);
                              return (
                                <span
                                  key={key}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                    enrolled
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'border-neutral-200 bg-white text-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-500'
                                  }`}
                                >
                                  {enrolled ? (
                                    <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <span aria-hidden="true" className="text-[11px] leading-none opacity-60">
                                      -
                                    </span>
                                  )}
                                  <span>{label}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!hasAllFaceAngles && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={faceBusy || !isOnline}
                          onClick={() => {
                            pendingEnable2faAfterEnrollRef.current = false;
                            launchFaceCapture('enroll');
                          }}
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {user.hasFaceReference
                            ? (user.faceSampleCount || 1) > 1
                              ? 'Update angles'
                              : 'Add face angles'
                            : 'Enroll face'}
                        </Button>
                      )}
                      {user.hasFaceReference && !hasMatchedFaceTest && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={faceBusy || !isOnline}
                          onClick={() => launchFaceCapture('self_check')}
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

                  {(() => {
                    const hasActive2fa = Boolean(user.face2faEnabled || user.email2faEnabled);
                    const showFace2faOption = !user.email2faEnabled;
                    const showEmail2faOption = !user.face2faEnabled;
                    const face2faBlockedByAdmin = !faceAuthEnabled && !user.face2faEnabled;
                    const email2faBlockedBySmtp = !emailSupported && !user.email2faEnabled;
                    const email2faMissingAddress = !user.email && !user.email2faEnabled;
                    const canEnableEmail2fa =
                      Boolean(user.email2faEnabled) || (emailSupported && Boolean(user.email));
                    const canToggleFace2fa =
                      Boolean(user.face2faEnabled) ||
                      (faceAuthEnabled && Boolean(user.hasFaceReference));

                    return (
                      <div className="space-y-3 border-t border-neutral-200/70 pt-4 dark:border-neutral-800/70">
                        <div className="space-y-0.5">
                          <h4 className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-white">
                            <ShieldCheck className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                            Two-factor authentication (2FA)
                          </h4>
                          {!hasActive2fa && (
                            <p className="text-xs text-neutral-600 dark:text-neutral-400">
                              You haven&apos;t set up 2FA yet. Choose one of the options below to
                              add an extra verification step for sign-in and department desk
                              linking.
                            </p>
                          )}
                        </div>

                        {showFace2faOption && (
                          <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                            <SettingRow
                              icon={<ScanFace className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />}
                              title="Two-factor face verification (2FA)"
                              description={
                                face2faBlockedByAdmin
                                  ? 'Face verification sign-in is currently disabled by the centre administrator.'
                                  : user.hasFaceReference
                                    ? 'Require a live face scan after password or passcode verification during sign-in, and before pulling your account details.'
                                    : 'Enroll your face reference photo above to require a live face check during sign-in and authentication.'
                              }
                              control={
                                <div className="flex items-center gap-2.5">
                                  {face2faBlockedByAdmin ? (
                                    <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                                      Unavailable
                                    </span>
                                  ) : !user.hasFaceReference ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={
                                        faceBusy ||
                                        face2faBusy ||
                                        email2faBusy ||
                                        !isOnline ||
                                        hasAllFaceAngles
                                      }
                                      onClick={() => {
                                        pendingEnable2faAfterEnrollRef.current = true;
                                        launchFaceCapture('enroll');
                                      }}
                                    >
                                      <Camera className="h-3.5 w-3.5" />
                                      Enroll &amp; enable
                                    </Button>
                                  ) : (
                                    <span
                                      className={`text-xs font-semibold ${
                                        user.face2faEnabled
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-neutral-500 dark:text-neutral-400'
                                      }`}
                                    >
                                      {user.face2faEnabled ? 'Active' : 'Off'}
                                    </span>
                                  )}
                                  <Switch
                                    label="Two-factor face verification"
                                    checked={Boolean(user.face2faEnabled)}
                                    disabled={
                                      faceBusy ||
                                      face2faBusy ||
                                      email2faBusy ||
                                      !isOnline ||
                                      !canToggleFace2fa
                                    }
                                    onChange={async () => {
                                      const nextEnabled = !user.face2faEnabled;
                                      if (nextEnabled && !faceAuthEnabled) {
                                        toast.error(
                                          'Face verification sign-in is disabled by the centre administrator.',
                                        );
                                        return;
                                      }
                                      if (nextEnabled && !user.hasFaceReference) return;
                                      if (nextEnabled && user.email2faEnabled) {
                                        toast.error(
                                          'Turn off Email OTP 2FA before enabling Face verification 2FA.',
                                        );
                                        return;
                                      }
                                      if (!nextEnabled) {
                                        setDisableFace2faPassword('');
                                        setShowDisableFace2faConfirm(true);
                                        return;
                                      }
                                      setFace2faBusy(true);
                                      try {
                                        await api.updateFaceTwoFactor({enabled: true});
                                        await refreshUser();
                                      } catch (err) {
                                        toast.error(
                                          failMessage(err, 'Could not enable two-factor face verification.'),
                                        );
                                      } finally {
                                        setFace2faBusy(false);
                                      }
                                    }}
                                  />
                                </div>
                              }
                            />
                          </div>
                        )}

                        {showEmail2faOption && (
                          <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                            <SettingRow
                              icon={<Mail className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />}
                              title="Two-factor email OTP (2FA)"
                              description={
                                email2faBlockedBySmtp
                                  ? user.role === 'admin'
                                    ? 'Send a 6-digit code to your email during sign-in. Configure SMTP under Admin Console → Database & Env or Email & alerts to enable.'
                                    : 'Send a 6-digit code to your email during sign-in. Requires SMTP email delivery to be configured by an administrator.'
                                  : email2faMissingAddress
                                    ? 'Add an email address to your account to receive 6-digit sign-in verification codes.'
                                    : 'Send a 6-digit verification code to your account email whenever you sign in with a password or passcode.'
                              }
                              control={
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={`text-xs font-semibold ${
                                      user.email2faEnabled
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-neutral-500 dark:text-neutral-400'
                                    }`}
                                  >
                                    {user.email2faEnabled
                                      ? 'Active'
                                      : email2faBlockedBySmtp
                                        ? 'Needs SMTP'
                                        : email2faMissingAddress
                                          ? 'No email'
                                          : 'Off'}
                                  </span>
                                  <Switch
                                    label="Two-factor email OTP verification"
                                    checked={Boolean(user.email2faEnabled)}
                                    disabled={
                                      email2faBusy ||
                                      face2faBusy ||
                                      !isOnline ||
                                      !canEnableEmail2fa
                                    }
                                    onChange={async () => {
                                      const nextEnabled = !user.email2faEnabled;
                                      if (nextEnabled && !emailSupported) {
                                        toast.error(
                                          'Email OTP 2FA requires SMTP email delivery to be configured by the administrator.',
                                        );
                                        return;
                                      }
                                      if (nextEnabled && !user.email) {
                                        toast.error(
                                          'Add an email address to your account before enabling Email OTP 2FA.',
                                        );
                                        return;
                                      }
                                      if (nextEnabled && user.face2faEnabled) {
                                        toast.error(
                                          'Turn off Face verification 2FA before enabling Email OTP 2FA.',
                                        );
                                        return;
                                      }
                                      if (!nextEnabled) {
                                        setDisableEmail2faPassword('');
                                        setShowDisableEmail2faConfirm(true);
                                        return;
                                      }
                                      setEmail2faBusy(true);
                                      try {
                                        await api.updateEmailTwoFactor({enabled: true});
                                        await refreshUser();
                                        toast.success('Two-factor email OTP enabled.');
                                      } catch (err) {
                                        toast.error(
                                          failMessage(err, 'Could not enable two-factor email OTP.'),
                                        );
                                      } finally {
                                        setEmail2faBusy(false);
                                      }
                                    }}
                                  />
                                </div>
                              }
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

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
                              className={`font-semibold capitalize tabular-nums ${
                                fv.status === 'verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : fv.status === 'mismatch' || fv.status === 'declined'
                                    ? 'text-red-700 dark:text-red-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {fv.status === 'verified' ? 'Matched' : fv.status.replace(/_/g, ' ')}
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
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                              ·
                            </span>
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                            <span>
                              {linkedViaFace
                                ? 'This device linked with face'
                                : linkedViaPassword
                                  ? 'This device linked with password'
                                  : 'This device is linked'}
                            </span>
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
                          onClick={() => launchFaceCapture('link_device')}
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
                  <h3 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-neutral-900 dark:text-white">
                                {dev.deviceName}
                              </span>
                              {dev.isCurrent && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    This device
                                  </span>
                                </>
                              )}
                              {!dev.isLinked && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                    Unlinked
                                  </span>
                                </>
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
                  <h3 className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-neutral-900 dark:text-white">
                                {sess.deviceName}
                              </span>
                              {sess.isCurrent && sess.isActive && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    Current session
                                  </span>
                                </>
                              )}
                              {!sess.isCurrent && sess.isActive && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    Active
                                  </span>
                                </>
                              )}
                              {!sess.isActive && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                    {sess.revokedReason === 'switched_device'
                                      ? 'Switched device'
                                      : sess.revokedReason === 'account_locked'
                                        ? 'Locked'
                                        : sess.revokedReason
                                          ? 'Ended'
                                          : 'Expired'}
                                  </span>
                                </>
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

          {/* Data Protection & Privacy Rights */}
          <Section
            id="privacy"
            icon={<Scale className="h-4 w-4" />}
            title="Data protection & privacy rights"
            description="Exercise your statutory rights under the Kenya Data Protection Act, 2019 (Access, Portability, Correction & Erasure)."
          >
            {(() => {
              const dataExportRequests: DataExportRequestItem[] =
                myDataExportsQuery.data?.requests ?? [];
              const approvedDataExport = dataExportRequests.find(
                (r) => r.status === 'approved' && r.downloadCount === 0,
              );
              const pendingDataExport = dataExportRequests.find((r) => r.status === 'pending');
              const latestDataExport = dataExportRequests[0] ?? null;

              if (approvedDataExport) {
                return (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>Data download approved · 1 one-time download ready</span>
                        </div>
                        <p className="text-emerald-800 dark:text-emerald-300">
                          Approved
                          {approvedDataExport.reviewerName
                            ? ` by ${approvedDataExport.reviewerName}`
                            : ''}
                          {approvedDataExport.reviewedAt
                            ? ` on ${new Date(approvedDataExport.reviewedAt).toLocaleString()}`
                            : ''}
                          . You can download your profile, consent history, linked devices, ID check statuses, event bookings, and service messages once. After downloading, submit a new request if you need another copy.
                        </p>
                        {approvedDataExport.reviewNote && (
                          <p className="text-emerald-900/80 dark:text-emerald-200/80">
                            Reviewer note: {approvedDataExport.reviewNote}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={exportingPersonalData || !isOnline}
                        onClick={() => void handleDownloadPersonalData(approvedDataExport.id)}
                        className="bg-emerald-700 text-white hover:bg-emerald-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{exportingPersonalData ? 'Downloading…' : 'Download my data (once)'}</span>
                      </Button>
                    </div>
                  </div>
                );
              }

              if (pendingDataExport) {
                return (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                          <Clock className="h-4 w-4 shrink-0" />
                          <span>Data download request pending approval</span>
                        </div>
                        <p className="text-amber-800 dark:text-amber-300">
                          Submitted {new Date(pendingDataExport.createdAt).toLocaleString()}. Once an administrator or centre manager approves this request, you will be able to download your personal data once.
                        </p>
                        {pendingDataExport.reason && (
                          <p className="text-amber-900/80 dark:text-amber-200/80">
                            Reason: {pendingDataExport.reason}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={cancelingDataExport || !isOnline}
                        onClick={() => void handleCancelDataExport(pendingDataExport.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{cancelingDataExport ? 'Cancelling…' : 'Cancel request'}</span>
                      </Button>
                    </div>
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  <form onSubmit={(e) => void handleRequestDataExport(e)} className="space-y-3">
                    <SettingRow
                      icon={<Download className="h-4 w-4" />}
                      title="Request to download my data"
                      description="Submit a request to export your profile, consent history, linked devices, ID check statuses, event bookings, and service messages. Once approved by an administrator or centre manager, you can download the copy once."
                      control={
                        <Button
                          type="submit"
                          variant="outline"
                          size="sm"
                          disabled={requestingDataExport || myDataExportsQuery.isLoading || !isOnline}
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>
                            {requestingDataExport ? 'Submitting…' : 'Request to download my data'}
                          </span>
                        </Button>
                      }
                    />
                    <Input
                      type="text"
                      maxLength={300}
                      value={dataExportReason}
                      disabled={requestingDataExport || !isOnline}
                      onChange={(e) => setDataExportReason(e.target.value)}
                      placeholder="Optional note for reviewer (e.g. Personal backup or DPA access request)"
                      className="text-xs"
                    />
                  </form>

                  {latestDataExport?.status === 'downloaded' && (
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
                      Last one-time download completed
                      {latestDataExport.downloadedAt
                        ? ` on ${new Date(latestDataExport.downloadedAt).toLocaleString()}`
                        : ''}
                      . Submit a new request above whenever you need another copy.
                    </div>
                  )}

                  {latestDataExport?.status === 'rejected' && (
                    <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                      Previous request declined
                      {latestDataExport.reviewedAt
                        ? ` on ${new Date(latestDataExport.reviewedAt).toLocaleString()}`
                        : ''}
                      {latestDataExport.reviewNote ? ` · Note: ${latestDataExport.reviewNote}` : '.'}
                    </div>
                  )}
                </div>
              );
            })()}

            {(() => {
              const deptGrants = myDeptDataAccessQuery.data?.grants ?? [];
              const resolveGrantStatus = (
                g: (typeof deptGrants)[number],
              ): 'active' | 'revoked' | 'denied' | 'expired' => {
                if (g.revokedAt) return 'revoked';
                if (g.status === 'denied') return 'denied';
                if (g.isActive && new Date(g.expiresAt).getTime() > privacyNowMs) return 'active';
                return 'expired';
              };
              const counts = deptGrants.reduce(
                (acc, g) => {
                  acc[resolveGrantStatus(g)] += 1;
                  return acc;
                },
                {active: 0, revoked: 0, denied: 0, expired: 0},
              );
              const filteredGrants =
                deptAccessFilter === 'all'
                  ? deptGrants
                  : deptGrants.filter((g) => resolveGrantStatus(g) === deptAccessFilter);
              const visibleGrants = showAllDeptAccess
                ? filteredGrants
                : filteredGrants.slice(0, 12);
              const hasMoreGrants = filteredGrants.length > 12;
              const scopeNames: Record<string, string> = {
                national_id: 'National ID & document',
                face: 'Face portrait (1-time view)',
                contact: 'Contact details',
                all: 'Full record (1-time face)',
              };
              const filterOptions: Array<{
                id: 'all' | 'active' | 'revoked' | 'denied' | 'expired';
                label: string;
                count: number;
              }> = [
                {id: 'all', label: 'All', count: deptGrants.length},
                {id: 'active', label: 'Active', count: counts.active},
                {id: 'revoked', label: 'Revoked', count: counts.revoked},
                {id: 'expired', label: 'Expired', count: counts.expired},
                {id: 'denied', label: 'Denied', count: counts.denied},
              ];
              return (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-neutral-900 dark:text-white">
                      Department access activity
                      {counts.active > 0 && (
                        <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {counts.active} active
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Auto-revokes after 30 mins · Face photo is 1-time view
                    </span>
                  </div>
                  {deptGrants.length > 0 && (
                    <div
                      role="tablist"
                      aria-label="Filter department access records"
                      className="mt-2.5 flex flex-wrap gap-1.5"
                    >
                      {filterOptions
                        .filter((opt) => opt.id === 'all' || opt.count > 0)
                        .map((opt) => {
                          const selected = deptAccessFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="tab"
                              aria-selected={selected}
                              onClick={() => {
                                setDeptAccessFilter(opt.id);
                                setShowAllDeptAccess(false);
                              }}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                selected
                                  ? 'border-red-600 bg-red-600 text-white'
                                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-black dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:border-neutral-600'
                              }`}
                            >
                              <span>{opt.label}</span>
                              <span
                                className={`tabular-nums ${
                                  selected ? 'text-white/90' : 'text-neutral-400 dark:text-neutral-500'
                                }`}
                              >
                                ({opt.count})
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  )}
                  {myDeptDataAccessQuery.isLoading ? (
                    <p className="mt-2 text-neutral-500 dark:text-neutral-400">
                      Loading access records…
                    </p>
                  ) : deptGrants.length === 0 ? (
                    <p className="mt-2 text-neutral-500 dark:text-neutral-400">
                      No service department has requested access to your protected details.
                    </p>
                  ) : visibleGrants.length === 0 ? (
                    <p className="mt-3 text-neutral-500 dark:text-neutral-400">
                      No {deptAccessFilter} access records found.
                    </p>
                  ) : (
                    <>
                      <ul className="mt-3 divide-y divide-neutral-200/70 dark:divide-neutral-800">
                        {visibleGrants.map((grant) => {
                          const status = resolveGrantStatus(grant);
                          const statusLabel =
                            status === 'active'
                              ? 'Active'
                              : status === 'revoked'
                                ? 'Revoked'
                                : status === 'denied'
                                  ? 'Denied'
                                  : 'Expired';
                          const countdown =
                            status === 'active'
                              ? formatRemainingCountdown(grant.expiresAt, privacyNowMs)
                              : null;
                          const isConfirming = confirmRevokeDeptGrantId === grant.id;
                          return (
                            <li
                              key={grant.id}
                              className="flex flex-wrap items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-neutral-900 dark:text-neutral-100">
                                  <span>{grant.channelName || 'Department'}</span>
                                  <span className="text-neutral-400">·</span>
                                  <span className="text-red-600 dark:text-red-400">
                                    {scopeNames[grant.scope] || grant.scope}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      status === 'active'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : status === 'denied'
                                          ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                          : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                                    }`}
                                  >
                                    {statusLabel}
                                  </span>
                                </div>
                                <p className="text-neutral-600 dark:text-neutral-400">
                                  {grant.requestedByName ? `${grant.requestedByName}: ` : ''}
                                  {grant.reason}
                                </p>
                                <div className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                                  Requested {new Date(grant.createdAt).toLocaleString()} · Views:{' '}
                                  {grant.accessCount}
                                  {status === 'active' && countdown
                                    ? ` · ${countdown.compactLabel} (until ${countdown.clockLabel})`
                                    : grant.revokedAt
                                      ? ` · Revoked ${new Date(grant.revokedAt).toLocaleTimeString([], {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}`
                                      : ''}
                                </div>
                              </div>
                              {status === 'active' && (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {isConfirming ? (
                                    <>
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="primary"
                                        disabled={revokingDeptGrantId === grant.id || !isOnline}
                                        onClick={() => void handleRevokeMyDeptDataAccess(grant.id)}
                                        className="bg-red-600 text-white hover:bg-red-700"
                                      >
                                        <Lock className="h-3 w-3" aria-hidden />
                                        <span>
                                          {revokingDeptGrantId === grant.id
                                            ? 'Revoking…'
                                            : 'Confirm revoke'}
                                        </span>
                                      </Button>
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        disabled={revokingDeptGrantId === grant.id}
                                        onClick={() => setConfirmRevokeDeptGrantId(null)}
                                      >
                                        Cancel
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="xs"
                                      variant="outline"
                                      disabled={revokingDeptGrantId !== null || !isOnline}
                                      onClick={() => setConfirmRevokeDeptGrantId(grant.id)}
                                      className="shrink-0 border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                                    >
                                      <Lock className="h-3 w-3" aria-hidden />
                                      <span>Revoke access</span>
                                    </Button>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {hasMoreGrants && (
                        <div className="mt-3 border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                          <button
                            type="button"
                            onClick={() => setShowAllDeptAccess((v) => !v)}
                            className="text-[11px] font-semibold text-red-600 hover:underline dark:text-red-400"
                          >
                            {showAllDeptAccess
                              ? 'Show latest 12 entries'
                              : `Show all ${filteredGrants.length} access records`}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
              <div className="font-semibold text-neutral-900 dark:text-white">
                Recorded consent &amp; governance details
              </div>
              <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Policy version accepted</dt>
                  <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                    {user.consentVersion || 'Current active version'}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Terms &amp; Privacy consent</dt>
                  <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                    {user.privacyAcceptedAt
                      ? new Date(user.privacyAcceptedAt).toLocaleString()
                      : user.createdAt
                        ? new Date(user.createdAt).toLocaleString()
                        : 'Recorded'}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Face &amp; ID check consent</dt>
                  <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                    {user.biometricConsentAt
                      ? new Date(user.biometricConsentAt).toLocaleString()
                      : 'Not enrolled'}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Data Protection Officer (DPO)</dt>
                  <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                    {bootstrapQuery.data?.branding?.dpoName
                      ? `${bootstrapQuery.data.branding.dpoName} · `
                      : ''}
                    {bootstrapQuery.data?.branding?.dpoEmail ||
                      bootstrapQuery.data?.branding?.supportEmail ||
                      'Contact centre support'}
                    {bootstrapQuery.data?.branding?.odpcRegistrationNumber
                      ? ` · ODPC Reg: ${bootstrapQuery.data.branding.odpcRegistrationNumber}`
                      : ''}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <Link
                  to="/privacy"
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Read Privacy Policy &rarr;
                </Link>
                <Link
                  to="/terms"
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Read Terms &amp; Conditions &rarr;
                </Link>
                <a
                  href="https://www.odpc.go.ke"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-neutral-700 hover:underline dark:text-neutral-300"
                >
                  Office of the Data Protection Commissioner (ODPC) &rarr;
                </a>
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
              description={
                faceAuthEnabled && user.hasFaceReference
                  ? 'Immediately locks sign-in and disconnects active sessions until you unlock with Face Verification or a backup recovery code.'
                  : 'Immediately locks sign-in and disconnects active sessions until you unlock with a backup recovery code.'
              }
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
                    onClick={() => void navigate({to: '/settings/delete-account'})}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50"
                  >
                    Delete account…
                  </button>
                }
              />
            </div>
          </Section>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-6 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            <span>
              Huduma Hub · Need support or custom assistance?
            </span>
            <a
              href={`mailto:${developerEmail}`}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-700 transition hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Contact developer ({developerEmail})</span>
            </a>
          </div>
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
                toast.warning(
                  faceAuthEnabled && user.hasFaceReference
                    ? 'Your account is now locked. Use Face Verification or a recovery code to unlock.'
                    : 'Your account is now locked. Use a backup recovery code to unlock.',
                  {
                    title: 'Account Locked',
                  },
                );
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
            Enter your current password to remove your enrolled portrait photos from Huduma Hub.
            {user.face2faEnabled
              ? ' Two-factor face verification will also be turned off.'
              : ''}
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
                queryClient.invalidateQueries({queryKey: ['face-verifications']}),
                queryClient.invalidateQueries({queryKey: ['inquiries']}),
                queryClient.invalidateQueries({queryKey: ['phone-change-requests']}),
                queryClient.invalidateQueries({queryKey: ['admin-overview']}),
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

      <Dialog
        open={showDisableFace2faConfirm}
        onOpenChange={(open) => {
          if (!open && !face2faBusy) setShowDisableFace2faConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => !face2faBusy && setShowDisableFace2faConfirm(false)}>
          <DialogTitle>Turn off two-factor face verification?</DialogTitle>
          <DialogDescription>
            Enter your current password to stop requiring a live face check during password or passcode sign-in and department desk linking.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!disableFace2faPassword) return;
            setFace2faBusy(true);
            try {
              await api.updateFaceTwoFactor({
                enabled: false,
                currentPassword: disableFace2faPassword,
              });
              await refreshUser();
              setShowDisableFace2faConfirm(false);
              setDisableFace2faPassword('');
              toast.success('Two-factor face verification turned off.');
            } catch (err) {
              toast.error(failMessage(err, 'Could not turn off two-factor face verification.'));
            } finally {
              setFace2faBusy(false);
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
                  value={disableFace2faPassword}
                  onChange={(e) => setDisableFace2faPassword(e.target.value)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={face2faBusy}
              onClick={() => setShowDisableFace2faConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              disabled={face2faBusy || !disableFace2faPassword}
            >
              {face2faBusy ? 'Updating…' : 'Turn off 2FA'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog
        open={showDisableEmail2faConfirm}
        onOpenChange={(open) => {
          if (!open && !email2faBusy) setShowDisableEmail2faConfirm(false);
        }}
        maxWidthClassName="max-w-sm"
      >
        <DialogHeader onClose={() => !email2faBusy && setShowDisableEmail2faConfirm(false)}>
          <DialogTitle>Turn off two-factor email OTP?</DialogTitle>
          <DialogDescription>
            Enter your current password to stop requiring a 6-digit email verification code during sign-in and department desk linking.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!disableEmail2faPassword) return;
            setEmail2faBusy(true);
            try {
              await api.updateEmailTwoFactor({
                enabled: false,
                currentPassword: disableEmail2faPassword,
              });
              await refreshUser();
              setShowDisableEmail2faConfirm(false);
              setDisableEmail2faPassword('');
              toast.success('Two-factor email OTP turned off.');
            } catch (err) {
              toast.error(failMessage(err, 'Could not turn off two-factor email OTP.'));
            } finally {
              setEmail2faBusy(false);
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
                  value={disableEmail2faPassword}
                  onChange={(e) => setDisableEmail2faPassword(e.target.value)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={email2faBusy}
              onClick={() => setShowDisableEmail2faConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              disabled={email2faBusy || !disableEmail2faPassword}
            >
              {email2faBusy ? 'Updating…' : 'Turn off 2FA'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};