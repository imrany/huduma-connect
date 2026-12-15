import {useQuery} from '@tanstack/react-query';
import {useNavigate, useRouterState} from '@tanstack/react-router';
import {BellRing, Loader2, X} from 'lucide-react';
import React, {useEffect, useState, useSyncExternalStore} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {
  getActiveFaceCaptureRequest,
  subscribeFaceCaptureRequest,
} from '../lib/faceCaptureBridge.ts';
import {
  getWebPushSupportState,
  isPushSubscribed,
  subscribeToWebPush,
} from '../lib/pushClient.ts';
import {Button} from './ui/button.tsx';

const SNOOZE_DURATION_MS = 4 * 60 * 60 * 1000; // Re-remind every 4 hours while push notifications remain off
const INITIAL_APPEAR_DELAY_MS = 2500;
const CHECK_INTERVAL_MS = 60_000;

function reminderStorageKey(userId: number): string {
  return `huduma-push-reminder:${userId}`;
}

function readSnoozedUntil(userId: number): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(reminderStorageKey(userId));
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSnoozedUntil(userId: number, ts: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(reminderStorageKey(userId), String(ts));
  } catch {
    // Ignore storage quota errors
  }
}

const EXCLUDED_ROUTE_PREFIXES = [
  '/login',
  '/register',
  '/settings',
  '/terms',
  '/privacy',
  '/info',
  '/centre',
  '/share-target',
];

export const PushNotificationReminder: React.FC = () => {
  const {user, isAuthLoading, isOnline, webpushSupported, refreshUser} = useHuduma();
  const navigate = useNavigate();
  const toast = useToast();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const activeCapture = useSyncExternalStore(
    subscribeFaceCaptureRequest,
    getActiveFaceCaptureRequest,
    () => null,
  );

  const bootstrapQuery = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<{checked: boolean; subscribed: boolean}>({
    checked: false,
    subscribed: false,
  });
  const [permissionTick, setPermissionTick] = useState(0);
  const [adminBriefingActive, setAdminBriefingActive] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.body.dataset.adminBriefingVisible === 'true' : false,
  );
  const [verificationReminderActive, setVerificationReminderActive] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.body.dataset.verificationReminderVisible === 'true'
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAdminVisibility = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setAdminBriefingActive(Boolean(detail));
    };
    const handleVerificationVisibility = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setVerificationReminderActive(Boolean(detail));
    };
    window.addEventListener('huduma:admin-briefing-visibility', handleAdminVisibility);
    window.addEventListener(
      'huduma:verification-reminder-visibility',
      handleVerificationVisibility,
    );
    return () => {
      window.removeEventListener('huduma:admin-briefing-visibility', handleAdminVisibility);
      window.removeEventListener(
        'huduma:verification-reminder-visibility',
        handleVerificationVisibility,
      );
    };
  }, []);

  const effectiveWebpushSupported =
    bootstrapQuery.data?.capabilities?.webpushSupported ?? webpushSupported;
  const pushSupport = getWebPushSupportState();
  const pushUserId = user?.id ?? null;
  const pushUserPref = Boolean(user?.pushNotifications);

  useEffect(() => {
    if (
      !pushUserId ||
      !effectiveWebpushSupported ||
      !pushSupport.supported ||
      pushSupport.permission === 'denied'
    ) {
      setPushStatus({checked: false, subscribed: false});
      return;
    }

    let cancelled = false;
    const syncPushState = () => {
      void isPushSubscribed().then((subActive) => {
        if (!cancelled) {
          setPushStatus({
            checked: true,
            subscribed: Boolean(subActive && pushUserPref),
          });
        }
      });
    };

    syncPushState();

    let permissionStatus: PermissionStatus | null = null;
    const handlePermissionOrSyncChange = () => {
      if (cancelled) return;
      setPermissionTick((t) => t + 1);
      syncPushState();
    };

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      void navigator.permissions
        .query({name: 'notifications'})
        .then((status) => {
          if (cancelled) return;
          permissionStatus = status;
          status.addEventListener('change', handlePermissionOrSyncChange);
        })
        .catch(() => {});
    }

    window.addEventListener('huduma:push-state-changed', handlePermissionOrSyncChange);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', syncPushState);
    }

    return () => {
      cancelled = true;
      permissionStatus?.removeEventListener('change', handlePermissionOrSyncChange);
      window.removeEventListener('huduma:push-state-changed', handlePermissionOrSyncChange);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', syncPushState);
      }
    };
  }, [
    pushUserId,
    pushUserPref,
    effectiveWebpushSupported,
    pushSupport.supported,
    pushSupport.permission,
    permissionTick,
  ]);

  const isExcludedRoute = EXCLUDED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const needsPushEnable = Boolean(
    user &&
      effectiveWebpushSupported &&
      pushSupport.supported &&
      pushSupport.permission !== 'denied' &&
      pushStatus.checked &&
      !pushStatus.subscribed,
  );

  const isEligible = Boolean(
    !isAuthLoading &&
      user &&
      isOnline &&
      !isExcludedRoute &&
      !activeCapture &&
      needsPushEnable,
  );

  useEffect(() => {
    if (!isEligible || !user) {
      setVisible(false);
      return;
    }

    const evaluateReminder = () => {
      const snoozedUntil = readSnoozedUntil(user.id);
      if (Date.now() >= snoozedUntil) {
        setVisible(true);
      }
    };

    const delayTimer = window.setTimeout(evaluateReminder, INITIAL_APPEAR_DELAY_MS);
    const intervalTimer = window.setInterval(evaluateReminder, CHECK_INTERVAL_MS);

    return () => {
      window.clearTimeout(delayTimer);
      window.clearInterval(intervalTimer);
    };
  }, [isEligible, user, pathname]);

  if (
    !visible ||
    !isEligible ||
    !user ||
    adminBriefingActive ||
    verificationReminderActive
  ) {
    return null;
  }

  const snoozeAndHide = () => {
    writeSnoozedUntil(user.id, Date.now() + SNOOZE_DURATION_MS);
    setVisible(false);
  };

  const handleEnablePush = async () => {
    const currentSupport = getWebPushSupportState();
    if (!currentSupport.supported) {
      toast.error(
        currentSupport.reason || 'Web Push notifications are not supported in this browser.',
      );
      setPermissionTick((t) => t + 1);
      return;
    }

    setBusy(true);
    try {
      await subscribeToWebPush();
      await api.updatePreferences({pushNotifications: true});
      await refreshUser();
      setPushStatus({checked: true, subscribed: true});
      setVisible(false);
      window.dispatchEvent(new CustomEvent('huduma:push-state-changed'));
      toast.success('Push notifications enabled on this device.');
    } catch (err) {
      const nextSupport = getWebPushSupportState();
      setPermissionTick((t) => t + 1);
      if (nextSupport.permission === 'denied') {
        setVisible(false);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : 'Could not enable push notifications. Check your browser notification permissions.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSettings = () => {
    snoozeAndHide();
    void navigate({to: '/settings', hash: 'notifications'});
  };

  const summary =
    pushUserPref && pushSupport.permission === 'default'
      ? 'Allow browser notifications on this device so you never miss replies from service desks or urgent public notices.'
      : 'Turn on push notifications to receive alerts for officer replies, emergency broadcasts, and event updates even when Huduma Hub is closed.';

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Enable push notifications reminder"
      className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 print:hidden"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <BellRing className="h-4.5 w-4.5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-neutral-950 [text-wrap:balance] dark:text-white">
              Enable push notifications
            </h2>
            <button
              type="button"
              onClick={snoozeAndHide}
              aria-label="Remind me later"
              className="rounded-md p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            {summary}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !isOnline}
              onClick={() => void handleEnablePush()}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <BellRing className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{busy ? 'Enabling…' : 'Enable notifications'}</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={handleOpenSettings}>
              Settings
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={snoozeAndHide}>
              Later
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
};
