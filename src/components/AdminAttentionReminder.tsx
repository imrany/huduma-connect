import {useNavigate, useRouterState} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  CheckCheck,
  ChevronRight,
  FileCheck2,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  getActiveFaceCaptureRequest,
  subscribeFaceCaptureRequest,
} from '../lib/faceCaptureBridge.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {Button} from './ui/button.tsx';

const EXCLUDED_PREFIXES = ['/login', '/register', '/terms', '/privacy', '/admin'];

function dismissedSignatureKey(userId: number): string {
  return `huduma-admin-briefing-dismissed:${userId}`;
}

function readDismissedSignature(userId: number): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(dismissedSignatureKey(userId));
  } catch {
    return null;
  }
}

function writeDismissedSignature(userId: number, signature: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(dismissedSignatureKey(userId), signature);
  } catch {
    // ignore storage quota errors
  }
}

function clearDismissedSignature(userId: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(dismissedSignatureKey(userId));
  } catch {
    // ignore storage errors
  }
}

function formatSinceTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'recently';
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return 'just now';
  if (diffMs < 60 * 60_000) return `${Math.round(diffMs / 60_000)}m ago`;
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function setAdminBriefingBodyFlag(active: boolean) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (active) {
    document.body.dataset.adminBriefingVisible = 'true';
  } else {
    delete document.body.dataset.adminBriefingVisible;
  }
  window.dispatchEvent(new CustomEvent('huduma:admin-briefing-visibility', {detail: active}));
}

export const AdminAttentionReminder: React.FC = () => {
  const {user, isAuthLoading, lastLoginAt} = useHuduma();
  const {
    isAdminOrManager,
    attention,
    attentionCount,
    unseenCount,
    acknowledge,
    isAcknowledging,
    refetch,
  } = useAdminAttention();
  const navigate = useNavigate();
  const toast = useToast();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const activeCapture = useSyncExternalStore(
    subscribeFaceCaptureRequest,
    getActiveFaceCaptureRequest,
    () => null,
  );

  const [dismissedSig, setDismissedSig] = useState<string | null>(null);
  const lastHandledLoginRef = useRef<number>(0);

  const isExcludedRoute = EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const attentionSignature = useMemo(() => {
    if (!attention || attentionCount <= 0) return '';
    const c = attention.counts;
    return [
      attentionCount,
      c.pendingDepartments,
      c.newMembers,
      c.pendingNationalIdVerifications,
      c.pendingPhoneChanges,
      c.pendingDataExports,
      c.lockedUsers,
      c.recentSecurityEvents,
      attention.sinceAt,
    ].join(':');
  }, [attention, attentionCount]);

  // On explicit sign-in, always clear any prior dismissal and fetch a fresh briefing
  useEffect(() => {
    if (!user || !isAdminOrManager || !lastLoginAt) return;
    if (lastHandledLoginRef.current === lastLoginAt) return;
    lastHandledLoginRef.current = lastLoginAt;
    clearDismissedSignature(user.id);
    setDismissedSig(null);
    void refetch();
  }, [user, isAdminOrManager, lastLoginAt, refetch]);

  useEffect(() => {
    if (!user) {
      setDismissedSig(null);
      return;
    }
    setDismissedSig(readDismissedSignature(user.id));
  }, [user]);

  const shouldShow = Boolean(
    !isAuthLoading &&
      user &&
      isAdminOrManager &&
      !isExcludedRoute &&
      !activeCapture &&
      attention &&
      attention.shouldShowReminder === true &&
      attentionCount > 0 &&
      attentionSignature &&
      dismissedSig !== attentionSignature,
  );

  useEffect(() => {
    setAdminBriefingBodyFlag(shouldShow);
    return () => setAdminBriefingBodyFlag(false);
  }, [shouldShow]);

  if (!shouldShow || !user || !attention) {
    return null;
  }

  const {counts, pendingDepartmentItems, newMemberItems, recentHighlights} = attention;
  const verificationTotal =
    counts.pendingNationalIdVerifications + counts.pendingPhoneChanges + counts.pendingDataExports;
  const securityTotal = counts.lockedUsers + counts.recentSecurityEvents;

  const dismissCurrent = () => {
    writeDismissedSignature(user.id, attentionSignature);
    setDismissedSig(attentionSignature);
  };

  const openAdminRoute = (to: string) => {
    dismissCurrent();
    void navigate({to});
  };

  const handleAcknowledge = async () => {
    try {
      await acknowledge();
      dismissCurrent();
      toast.success('Recent admin updates marked as reviewed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update briefing status.');
    }
  };

  const verificationParts: string[] = [];
  if (counts.pendingNationalIdVerifications > 0) {
    verificationParts.push(`${counts.pendingNationalIdVerifications} ID review`);
  }
  if (counts.pendingPhoneChanges > 0) {
    verificationParts.push(`${counts.pendingPhoneChanges} phone`);
  }
  if (counts.pendingDataExports > 0) {
    verificationParts.push(`${counts.pendingDataExports} export`);
  }

  const deptNamesPreview = pendingDepartmentItems
    .slice(0, 2)
    .map((d) => d.name)
    .join(', ');
  const memberNamesPreview = newMemberItems
    .slice(0, 2)
    .map((m) => m.name)
    .join(', ');
  const latestSecuritySummary = recentHighlights.find(
    (h) => h.action !== 'department_registered' && h.action !== 'citizen_registered',
  )?.summary;

  const isChatWorkspaceRoute =
    pathname === '/channels' ||
    pathname.startsWith('/channels/') ||
    pathname === '/dm' ||
    pathname.startsWith('/dm/');

  return (
    <aside
      role="region"
      aria-label="Administrator activity briefing"
      className={`fixed right-4 z-40 w-[calc(100vw-2rem)] max-w-md rounded-xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 print:hidden ${
        isChatWorkspaceRoute ? 'top-14' : 'bottom-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
            <ShieldAlert className="h-4 w-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              {unseenCount > 0 ? 'What happened since your last review' : 'Items need your attention'}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              <span>Since {formatSinceTime(attention.sinceAt)}</span>
              <span> · </span>
              <span className="font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
                {attentionCount} {attentionCount === 1 ? 'update' : 'updates'}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissCurrent}
          aria-label="Remind me later"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {counts.pendingDepartments > 0 && (
          <button
            type="button"
            onClick={() => openAdminRoute('/admin/departments')}
            className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <span className="tabular-nums">{counts.pendingDepartments}</span>{' '}
                  {counts.pendingDepartments === 1 ? 'department awaits approval' : 'departments await approval'}
                </div>
                {deptNamesPreview && (
                  <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    {deptNamesPreview}
                    {pendingDepartmentItems.length > 2 ? ` +${pendingDepartmentItems.length - 2} more` : ''}
                  </div>
                )}
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
          </button>
        )}

        {counts.newMembers > 0 && (
          <button
            type="button"
            onClick={() => openAdminRoute('/admin/users')}
            className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <span className="tabular-nums">{counts.newMembers}</span>{' '}
                  {counts.newMembers === 1 ? 'new member joined' : 'new members joined'}
                </div>
                {memberNamesPreview && (
                  <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    {memberNamesPreview}
                    {counts.newMembers > 2 ? ` +${counts.newMembers - 2} more` : ''}
                  </div>
                )}
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
          </button>
        )}

        {verificationTotal > 0 && (
          <button
            type="button"
            onClick={() => openAdminRoute('/admin/verifications')}
            className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <span className="tabular-nums">{verificationTotal}</span> pending verification{' '}
                  {verificationTotal === 1 ? 'request' : 'requests'}
                </div>
                {verificationParts.length > 0 && (
                  <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    {verificationParts.join(' · ')}
                  </div>
                )}
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
          </button>
        )}

        {securityTotal > 0 && (
          <button
            type="button"
            onClick={() =>
              openAdminRoute(counts.lockedUsers > 0 ? '/admin/users' : '/admin/audit-log')
            }
            className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  {counts.lockedUsers > 0 ? (
                    <>
                      <span className="tabular-nums">{counts.lockedUsers}</span> locked{' '}
                      {counts.lockedUsers === 1 ? 'account' : 'accounts'}
                      {counts.recentSecurityEvents > 0
                        ? ` · ${counts.recentSecurityEvents} security alerts`
                        : ''}
                    </>
                  ) : (
                    <>
                      <span className="tabular-nums">{counts.recentSecurityEvents}</span> notable security{' '}
                      {counts.recentSecurityEvents === 1 ? 'event' : 'events'}
                    </>
                  )}
                </div>
                {latestSecuritySummary && (
                  <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    {latestSecuritySummary}
                  </div>
                )}
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
          </button>
        )}
      </div>

      {counts.openInquiries > 0 && (
        <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
          Active citizen inquiries across approved desks:{' '}
          <span className="font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
            {counts.openInquiries}
          </span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => openAdminRoute('/admin')}>
          <span>Open Admin console</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
        {unseenCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isAcknowledging}
            onClick={() => void handleAcknowledge()}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>{isAcknowledging ? 'Saving…' : 'Mark updates seen'}</span>
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={dismissCurrent}>
          Later
        </Button>
      </div>
    </aside>
  );
};
