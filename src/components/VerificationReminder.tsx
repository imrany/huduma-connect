import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useRouterState} from '@tanstack/react-router';
import {CreditCard, ScanFace, ShieldAlert, X} from 'lucide-react';
import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {
  getActiveFaceCaptureRequest,
  setPendingFaceCaptureRequest,
  subscribeFaceCaptureRequest,
  useConsumeFaceCaptureResults,
} from '../lib/faceCaptureBridge.ts';
import {countGrantedRights} from '../lib/permissions.ts';
import {Button} from './ui/button.tsx';

const SNOOZE_DURATION_MS = 4 * 60 * 60 * 1000; // Re-remind every 4 hours while unverified
const INITIAL_APPEAR_DELAY_MS = 6000;
const CHECK_INTERVAL_MS = 60_000;

function reminderStorageKey(userId: number): string {
  return `huduma-verify-reminder:${userId}`;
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
];

function setVerificationReminderBodyFlag(active: boolean) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (active) {
    document.body.dataset.verificationReminderVisible = 'true';
  } else {
    delete document.body.dataset.verificationReminderVisible;
  }
  window.dispatchEvent(
    new CustomEvent('huduma:verification-reminder-visibility', {detail: active}),
  );
}

export const VerificationReminder: React.FC = () => {
  const {user, isAuthLoading, faceAuthEnabled, refreshUser} = useHuduma();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const activeCapture = useSyncExternalStore(
    subscribeFaceCaptureRequest,
    getActiveFaceCaptureRequest,
    () => null,
  );

  // Subscribe to bootstrap status as a fallback so capabilities stay fresh
  const bootstrapQuery = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const [visible, setVisible] = useState(false);
  const [adminBriefingActive, setAdminBriefingActive] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.body.dataset.adminBriefingVisible === 'true' : false,
  );
  const handledEnrollRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setAdminBriefingActive(Boolean(detail));
    };
    window.addEventListener('huduma:admin-briefing-visibility', handler);
    return () => window.removeEventListener('huduma:admin-briefing-visibility', handler);
  }, []);

  const effectiveFaceAuthEnabled =
    bootstrapQuery.data?.capabilities?.faceAuthEnabled ?? faceAuthEnabled;

  const isReadOnlyManager =
    user?.role === 'manager' && countGrantedRights(user.permissions) === 0;

  const needsNationalId = Boolean(
    user &&
      user.nationalIdStatus !== 'verified' &&
      user.nationalIdStatus !== 'pending_review',
  );

  const needsFaceSetup = Boolean(
    user && effectiveFaceAuthEnabled && !user.hasFaceReference,
  );

  const isExcludedRoute = EXCLUDED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const isEligible = Boolean(
    !isAuthLoading &&
      user &&
      !isReadOnlyManager &&
      !isExcludedRoute &&
      !activeCapture &&
      (needsNationalId || needsFaceSetup),
  );

  useConsumeFaceCaptureResults(['settings_enroll'], (capture) => {
    if (!user || handledEnrollRef.current) return;
    if (capture.purpose === 'settings_enroll' && capture.status === 'completed') {
      handledEnrollRef.current = true;
      void refreshUser();
      void queryClient.invalidateQueries({queryKey: ['my-face-verifications', user.id]});
      toast.success('Face verification is now active on your account.');
      setVisible(false);
    }
  });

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

  const shouldRender = Boolean(visible && isEligible && user && !adminBriefingActive);

  useEffect(() => {
    setVerificationReminderBodyFlag(shouldRender);
    return () => setVerificationReminderBodyFlag(false);
  }, [shouldRender]);

  if (!shouldRender || !user) {
    return null;
  }

  const snoozeAndHide = () => {
    writeSnoozedUntil(user.id, Date.now() + SNOOZE_DURATION_MS);
    setVisible(false);
  };

  const handleOpenNationalId = () => {
    snoozeAndHide();
    void navigate({to: '/settings/national-id'});
  };

  const handleOpenFaceSetup = () => {
    handledEnrollRef.current = false;
    snoozeAndHide();
    setPendingFaceCaptureRequest({
      purpose: 'settings_enroll',
      returnTo: pathname || '/channels/general',
      returnLabel: 'Back',
      title: 'Set up multi-angle face verification',
      description:
        'Capture your front face and gentle side or tilt angles so verification works smoothly across angles and lighting.',
      confirmLabel: 'Save face profile',
      busyLabel: 'Saving encrypted profile…',
      autoCapture: true,
      autoConfirm: false,
    });
  };

  const heading =
    needsNationalId && needsFaceSetup
      ? 'Strengthen your account security'
      : needsNationalId
        ? 'Verify your Kenyan National ID'
        : 'Set up live face verification';

  const summary =
    needsNationalId && needsFaceSetup
      ? 'Verify your National ID and enroll live face security to unlock trusted desk support and instant account recovery.'
      : needsNationalId
        ? 'Verify your Kenyan National ID or Maisha Namba to confirm your identity across Huduma desks.'
        : 'Enroll live face verification from your camera for one-tap device linking, desk checks, and account recovery.';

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
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
          <ShieldAlert className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              {heading}
            </h2>
            <button
              type="button"
              onClick={snoozeAndHide}
              aria-label="Remind me later"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            {summary}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {needsNationalId && (
              <Button type="button" size="sm" onClick={handleOpenNationalId}>
                <CreditCard className="h-3.5 w-3.5" />
                <span>Verify National ID</span>
              </Button>
            )}
            {needsFaceSetup && (
              <Button
                type="button"
                size="sm"
                variant={needsNationalId ? 'outline' : 'default'}
                onClick={handleOpenFaceSetup}
              >
                <ScanFace className="h-3.5 w-3.5" />
                <span>Set up Face ID</span>
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={snoozeAndHide}>
              Later
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
};
