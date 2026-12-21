import {useNavigate, useRouterState} from '@tanstack/react-router';
import {BellRing, Settings, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {getWebPushSupportState, subscribeToWebPush} from '../lib/pushClient.ts';
import {Button} from './ui/button.tsx';

const SNOOZE_DURATION_MS = 12 * 60 * 60 * 1000;
const INITIAL_APPEAR_DELAY_MS = 8500;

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
  const {user, isAuthLoading, webpushSupported, refreshUser} = useHuduma();
  const navigate = useNavigate();
  const toast = useToast();
  const pathname = useRouterState({select: (s) => s.location.pathname});

  const [visible, setVisible] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [higherPriorityVisible, setHigherPriorityVisible] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.body.dataset.adminBriefingVisible === 'true' ||
        document.body.dataset.verificationReminderVisible === 'true'
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncBodyFlags = () => {
      setHigherPriorityVisible(
        document.body.dataset.adminBriefingVisible === 'true' ||
          document.body.dataset.verificationReminderVisible === 'true',
      );
    };
    window.addEventListener('huduma:admin-briefing-visibility', syncBodyFlags);
    window.addEventListener('huduma:verification-reminder-visibility', syncBodyFlags);
    return () => {
      window.removeEventListener('huduma:admin-briefing-visibility', syncBodyFlags);
      window.removeEventListener('huduma:verification-reminder-visibility', syncBodyFlags);
    };
  }, []);

  const isExcludedRoute = EXCLUDED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const supportState = getWebPushSupportState();
  const isEligible = Boolean(
    !isAuthLoading &&
      user &&
      webpushSupported &&
      supportState.supported &&
      supportState.permission === 'default' &&
      !user.pushNotifications &&
      !isExcludedRoute,
  );

  useEffect(() => {
    if (!isEligible || !user) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (Date.now() >= readSnoozedUntil(user.id)) {
        setVisible(true);
      }
    }, INITIAL_APPEAR_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [isEligible, user, pathname]);

  if (!visible || !isEligible || !user || higherPriorityVisible) {
    return null;
  }

  const snoozeAndHide = () => {
    writeSnoozedUntil(user.id, Date.now() + SNOOZE_DURATION_MS);
    setVisible(false);
  };

  const handleEnablePush = async () => {
    if (enabling) return;
    setEnabling(true);
    try {
      await subscribeToWebPush();
      await api.updatePreferences({pushNotifications: true});
      await refreshUser();
      window.dispatchEvent(new CustomEvent('huduma:push-state-changed'));
      toast.success('Web Push alerts are now enabled for this browser.');
      setVisible(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to enable Web Push alerts.';
      toast.error(msg);
      if (Notification.permission === 'denied') {
        snoozeAndHide();
      }
    } finally {
      setEnabling(false);
    }
  };

  const isChatWorkspaceRoute =
    pathname === '/channels' ||
    pathname.startsWith('/channels/') ||
    pathname === '/dm' ||
    pathname.startsWith('/dm/');

  return (
    <aside
      role="status"
      aria-live="polite"
      className={`fixed right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 print:hidden ${
        isChatWorkspaceRoute ? 'top-14' : 'bottom-4'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
          <BellRing className="h-4.5 w-4.5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Get browser alerts for replies
            </h2>
            <button
              type="button"
              onClick={snoozeAndHide}
              aria-label="Dismiss notification prompt"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            Turn on Web Push to receive desk replies, private messages, and official notices even when this tab is in the background.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={enabling}
              onClick={() => void handleEnablePush()}
            >
              <span>{enabling ? 'Enabling...' : 'Enable alerts'}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                snoozeAndHide();
                void navigate({to: '/settings'});
              }}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden />
              <span>Settings</span>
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
