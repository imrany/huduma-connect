import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Lock,
  Phone,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_OK,
  ADMIN_TABLE_SURFACE,
  AdminConfirmButton,
  AdminEmptyState,
  AdminSection,
} from '../components/AdminUiPrimitives.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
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
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {
  formatAdminDateTime,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, maskValue} from '../lib/api.ts';
import {formatKenyanNationalIdKind} from '../lib/nationalId.ts';
import {
  formatRemainingCountdown,
  usePrivacyClock,
  useWindowPrivacyVeil,
} from '../lib/privacyTiming.ts';

type QueueFilter = 'all' | 'national_id' | 'phone' | 'exports' | 'desk_access';
type DeptAccessStatusFilter = 'all' | 'active' | 'revoked' | 'denied' | 'expired';

const DATA_ACCESS_SCOPE_LABELS: Record<string, string> = {
  national_id: 'National ID',
  face: 'Live face reference',
  contact: 'Contact details',
  all: 'Full verification packet',
};

const DATA_ACCESS_PURPOSE_LABELS: Record<string, string> = {
  verify_identity: 'Verify identity',
  process_application: 'Process service application',
  service_record: 'Verify service record',
  other: 'Other official review',
};

export const AdminVerificationsPage: React.FC = () => {
  const {user, ready, isOnline, canManageUsers} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [deptAccessStatusFilter, setDeptAccessStatusFilter] =
    useState<DeptAccessStatusFilter>('all');
  const [deptAccessSearch, setDeptAccessSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [revealedPhotos, setRevealedPhotos] = useState<Record<string, boolean>>({});
  const [nidDocPreview, setNidDocPreview] = useState<{
    url: string;
    title: string;
    subtitle?: string;
    openedAtLabel: string;
  } | null>(null);
  const [previewPrivacyVeil, revealPreview] = useWindowPrivacyVeil(nidDocPreview);
  const [nidReviewNotes, setNidReviewNotes] = useState<Record<number, string>>({});
  const [exportReviewNotes, setExportReviewNotes] = useState<Record<number, string>>({});
  const privacyNowMs = usePrivacyClock(ready && (queueFilter === 'all' || queueFilter === 'desk_access'));

  useEffect(() => {
    const maskAllSensitive = () => {
      setRevealedIds({});
      setRevealedPhotos({});
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') maskAllSensitive();
    };
    window.addEventListener('blur', maskAllSensitive);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', maskAllSensitive);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const toggleReveal = (key: string) =>
    setRevealedIds((prev) => ({...prev, [key]: !prev[key]}));

  const togglePhotoReveal = (key: string) =>
    setRevealedPhotos((prev) => ({...prev, [key]: !prev[key]}));

  const openProtectedDocPreview = (url: string, title: string, subtitle?: string) => {
    setNidDocPreview({
      url,
      title,
      subtitle,
      openedAtLabel: new Date().toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
  };

  const nationalIdVerifications = data?.nationalIdVerifications || [];
  const pendingNationalIds = useMemo(
    () => nationalIdVerifications.filter((v) => v.status === 'pending_review'),
    [nationalIdVerifications],
  );
  const resolvedNationalIds = useMemo(
    () => nationalIdVerifications.filter((v) => v.status !== 'pending_review').slice(0, 10),
    [nationalIdVerifications],
  );

  const phoneChangeRequests = data?.phoneChangeRequests || [];
  const pendingPhoneRequests = useMemo(
    () => phoneChangeRequests.filter((r) => r.status === 'pending'),
    [phoneChangeRequests],
  );

  const dataExportRequests = data?.dataExportRequests || [];
  const pendingDataExports = useMemo(
    () => dataExportRequests.filter((r) => r.status === 'pending'),
    [dataExportRequests],
  );
  const resolvedDataExports = useMemo(
    () => dataExportRequests.filter((r) => r.status !== 'pending').slice(0, 10),
    [dataExportRequests],
  );

  const deptAccessGrants = data?.departmentDataAccessRequests || [];
  const activeDeptGrants = useMemo(
    () =>
      deptAccessGrants.filter(
        (g) => g.isActive && !g.revokedAt && new Date(g.expiresAt).getTime() > privacyNowMs,
      ),
    [deptAccessGrants, privacyNowMs],
  );

  if (!ready) return null;

  const totalPending =
    pendingNationalIds.length + pendingPhoneRequests.length + pendingDataExports.length;

  const filterTabs: Array<{id: QueueFilter; label: string; count: number}> = [
    {id: 'all', label: 'All pending', count: totalPending},
    {id: 'national_id', label: 'National ID', count: pendingNationalIds.length},
    {id: 'phone', label: 'Phone changes', count: pendingPhoneRequests.length},
    {id: 'exports', label: 'Data exports', count: pendingDataExports.length},
    {id: 'desk_access', label: 'Desk data access', count: activeDeptGrants.length},
  ];

  const showNidSection = queueFilter === 'all' || queueFilter === 'national_id';
  const showPhoneSection = queueFilter === 'all' || queueFilter === 'phone';
  const showExportsSection = queueFilter === 'all' || queueFilter === 'exports';
  const showDeskAccessSection = queueFilter === 'all' || queueFilter === 'desk_access';

  return (
    <AdminLayout
      title="Verifications & compliance queues"
      description="Review National ID submissions, phone change requests, Kenya DPA data exports, and purpose-bound desk access grants."
      breadcrumbs={[{label: 'Members & Compliance'}, {label: 'Verifications & requests'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      {/* Segmented filter bar */}
      <div
        role="tablist"
        aria-label="Filter verification queues"
        className="flex flex-wrap gap-1.5 border-b border-neutral-200 pb-3 dark:border-neutral-800"
      >
        {filterTabs.map((tab) => {
          const active = queueFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setQueueFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-white/90' : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>

      {!data && isLoading && (
        <SkeletonList rows={4} withAvatar withAction label="Loading verification queues" />
      )}

      {/* National ID Verifications */}
      {showNidSection && (
        <AdminSection
          title={`National ID verifications (${pendingNationalIds.length} pending)`}
          description="Encrypted Kenyan National ID / Maisha Namba captures queued for manual administrator inspection. Documents are purged once resolved."
        >
          {pendingNationalIds.length === 0 ? (
            <AdminEmptyState>No National ID verifications awaiting review.</AdminEmptyState>
          ) : (
            <ul className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {pendingNationalIds.map((item) => {
                const revealKey = `nid-${item.id}`;
                const revealed = Boolean(revealedIds[revealKey]);
                const busy = isBusy(revealKey) || !isOnline;

                return (
                  <li key={item.id} className="space-y-4 px-3 py-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <UserAvatar
                          name={item.userName || 'Citizen'}
                          color={item.userAvatarColor || '#DC2626'}
                          src={item.userAvatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              {item.userName || `User #${item.userId}`}
                            </span>
                            <span className="font-mono font-semibold text-red-600 dark:text-red-400">
                              {formatKenyanNationalIdKind(item.idKind)}
                            </span>
                            <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                              {formatAdminDateTime(item.createdAt)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                            <span className="font-mono font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
                              {revealed
                                ? item.nationalIdNumber
                                : maskValue(item.nationalIdNumber, 'id')}
                            </span>
                            {item.userEmail && (
                              <span>{revealed ? item.userEmail : maskValue(item.userEmail, 'email')}</span>
                            )}
                            {item.userPhone && (
                              <span className="tabular-nums">
                                {revealed ? item.userPhone : maskValue(item.userPhone, 'phone')}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleReveal(revealKey)}
                              className="inline-flex items-center gap-1 font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                            >
                              {revealed ? (
                                <>
                                  <EyeOff className="h-3 w-3" />
                                  <span>Mask</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" />
                                  <span>Reveal</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
                            <span
                              className={
                                item.idFaceDetected
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              ID portrait: {item.idFaceDetected ? 'Detected' : 'Needs visual check'}
                            </span>
                            <span
                              className={
                                item.livenessPassed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              Live selfie: {item.livenessPassed ? 'Liveness passed' : 'Check manually'}
                            </span>
                            {typeof item.matchConfidence === 'number' && (
                              <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                                Match score: {Math.round(item.matchConfidence * 100)}%
                              </span>
                            )}
                          </div>

                          {item.summary && (
                            <p className="text-xs text-neutral-600 dark:text-neutral-400">
                              {item.summary}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {(item.idCardImageUrl || item.selfieSnapshotUrl) && (
                      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
                        {item.idCardImageUrl && (() => {
                          const cardKey = `${revealKey}-card`;
                          const cardShown = Boolean(revealedPhotos[cardKey]);
                          return (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                <span>Front of ID card</span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => togglePhotoReveal(cardKey)}
                                    className="inline-flex items-center gap-1 font-medium text-neutral-600 hover:text-black dark:text-neutral-300 dark:hover:text-white"
                                  >
                                    {cardShown ? (
                                      <>
                                        <EyeOff className="h-3 w-3" aria-hidden />
                                        <span>Hide</span>
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="h-3 w-3" aria-hidden />
                                        <span>Reveal</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openProtectedDocPreview(
                                        item.idCardImageUrl!,
                                        'National ID card (front)',
                                        `${item.userName || `User #${item.userId}`} · ${formatKenyanNationalIdKind(item.idKind)}`,
                                      )
                                    }
                                    className="font-medium text-red-600 hover:underline dark:text-red-400"
                                  >
                                    Full view
                                  </button>
                                </div>
                              </div>
                              <div
                                onContextMenu={(e) => e.preventDefault()}
                                className="relative select-none overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-900"
                              >
                                <MediaImage
                                  src={item.idCardImageUrl}
                                  alt={`National ID submission for ${item.userName || 'user'}`}
                                  draggable={false}
                                  wrapperClassName="aspect-[16/10] w-full overflow-hidden rounded-lg"
                                  className={`h-full w-full object-contain transition duration-150 ${
                                    cardShown ? '' : 'scale-105 opacity-70 blur-lg'
                                  }`}
                                />
                                {!cardShown && (
                                  <button
                                    type="button"
                                    onClick={() => togglePhotoReveal(cardKey)}
                                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 px-3 text-center text-white backdrop-blur-xs transition hover:bg-black/55"
                                  >
                                    <Lock className="h-4 w-4 text-amber-300" aria-hidden />
                                    <span className="text-[11px] font-semibold">
                                      Protected ID image · Click to reveal
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        {item.selfieSnapshotUrl && (() => {
                          const selfieKey = `${revealKey}-selfie`;
                          const selfieShown = Boolean(revealedPhotos[selfieKey]);
                          return (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                <span>Live selfie check</span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => togglePhotoReveal(selfieKey)}
                                    className="inline-flex items-center gap-1 font-medium text-neutral-600 hover:text-black dark:text-neutral-300 dark:hover:text-white"
                                  >
                                    {selfieShown ? (
                                      <>
                                        <EyeOff className="h-3 w-3" aria-hidden />
                                        <span>Hide</span>
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="h-3 w-3" aria-hidden />
                                        <span>Reveal</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openProtectedDocPreview(
                                        item.selfieSnapshotUrl!,
                                        'Live selfie check',
                                        `${item.userName || `User #${item.userId}`} · Pending National ID verification`,
                                      )
                                    }
                                    className="font-medium text-red-600 hover:underline dark:text-red-400"
                                  >
                                    Full view
                                  </button>
                                </div>
                              </div>
                              <div
                                onContextMenu={(e) => e.preventDefault()}
                                className="relative select-none overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-900"
                              >
                                <MediaImage
                                  src={item.selfieSnapshotUrl}
                                  alt={`Live verification selfie for ${item.userName || 'user'}`}
                                  draggable={false}
                                  wrapperClassName="aspect-[16/10] w-full overflow-hidden rounded-lg"
                                  className={`h-full w-full object-contain transition duration-150 ${
                                    selfieShown ? '' : 'scale-105 opacity-70 blur-lg'
                                  }`}
                                />
                                {!selfieShown && (
                                  <button
                                    type="button"
                                    onClick={() => togglePhotoReveal(selfieKey)}
                                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 px-3 text-center text-white backdrop-blur-xs transition hover:bg-black/55"
                                  >
                                    <Lock className="h-4 w-4 text-amber-300" aria-hidden />
                                    <span className="text-[11px] font-semibold">
                                      Protected selfie · Click to reveal
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {canManageUsers && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          type="text"
                          aria-label={`Review note for ${item.userName || 'user'}`}
                          placeholder="Optional review note (shown to user if rejected)"
                          value={nidReviewNotes[item.id] ?? ''}
                          onChange={(e) =>
                            setNidReviewNotes((prev) => ({...prev, [item.id]: e.target.value}))
                          }
                          className="max-w-xs px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const note = (nidReviewNotes[item.id] || '').trim() || undefined;
                            const ok = await runAction(
                              revealKey,
                              async () => {
                                await api.approveNationalIdVerification(item.id, note);
                                await refreshAll();
                                return `Approved National ID verification for ${item.userName || 'user'}.`;
                              },
                              'Failed to approve National ID verification',
                            );
                            if (ok) {
                              setNidReviewNotes((prev) => {
                                const next = {...prev};
                                delete next[item.id];
                                return next;
                              });
                            }
                          }}
                          className={ADMIN_ROW_OK}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{busy ? 'Working…' : 'Approve verification'}</span>
                        </button>
                        <AdminConfirmButton
                          label="Reject"
                          confirmLabel="Confirm reject"
                          icon={<X className="h-3.5 w-3.5" />}
                          disabled={busy}
                          onConfirm={async () => {
                            const note = (nidReviewNotes[item.id] || '').trim() || undefined;
                            await runAction(
                              revealKey,
                              async () => {
                                await api.rejectNationalIdVerification(item.id, note);
                                await refreshAll();
                                return `Rejected National ID verification for ${item.userName || 'user'}.`;
                              },
                              'Failed to reject National ID verification',
                              'warning',
                            );
                          }}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {resolvedNationalIds.length > 0 && (
            <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Recent National ID decisions
              </h3>
              <ul className={`mt-2 divide-y divide-neutral-200/60 text-xs dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
                {resolvedNationalIds.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {item.userName || `User #${item.userId}`}
                      </span>{' '}
                      <span className="text-neutral-500 dark:text-neutral-400">
                        · {formatKenyanNationalIdKind(item.idKind)} ({maskValue(item.nationalIdNumber, 'id')})
                      </span>
                      {item.reviewNote && (
                        <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                          — {item.reviewNote}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`font-semibold capitalize ${
                          item.status === 'verified'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                      <span className="tabular-nums text-neutral-400">
                        {formatAdminDateTime(item.reviewedAt || item.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AdminSection>
      )}

      {/* Phone Number Change Requests */}
      {showPhoneSection && (
        <AdminSection
          title={`Phone number change requests (${pendingPhoneRequests.length} pending)`}
          description="Requests supported by live biometric or reference photo comparison."
        >
          {pendingPhoneRequests.length === 0 ? (
            <AdminEmptyState>No phone number change requests pending.</AdminEmptyState>
          ) : (
            <ul className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {pendingPhoneRequests.map((req) => {
                const key = `phone-${req.id}`;
                const revealed = Boolean(revealedIds[key]);
                const busy = isBusy(key) || !isOnline;
                const blurMatched = req.faceVerificationStatus === 'verified';

                return (
                  <li key={req.id} className="space-y-3 px-3 py-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <UserAvatar
                          name={req.userName || 'User'}
                          color={req.userAvatarColor || '#0F172A'}
                          src={req.userAvatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              {req.userName || `User #${req.userId}`}
                            </span>
                            {req.userEmail && (
                              <span className="text-neutral-500 dark:text-neutral-400">
                                {revealed ? req.userEmail : maskValue(req.userEmail, 'email')}
                              </span>
                            )}
                            <span className="tabular-nums text-neutral-400">
                              {formatAdminDateTime(req.createdAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                            <Phone className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                            <span className="text-neutral-600 dark:text-neutral-400">
                              {revealed ? req.currentPhone : maskValue(req.currentPhone, 'phone')}
                            </span>
                            <span className="text-neutral-400">→</span>
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              {revealed ? req.newPhone : maskValue(req.newPhone, 'phone')}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleReveal(key)}
                              className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                            >
                              {revealed ? 'Mask' : 'Reveal'}
                            </button>
                          </div>
                          {req.reason && (
                            <p className="text-neutral-600 dark:text-neutral-400">
                              Reason: {req.reason}
                            </p>
                          )}
                          {req.faceVerificationStatus && (
                            <p
                              className={`text-[11px] font-semibold ${
                                req.faceVerificationStatus === 'verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              Face check: {req.faceVerificationStatus}
                              {typeof req.faceVerificationConfidence === 'number'
                                ? ` (${Math.round(Math.max(0, Math.min(100, req.faceVerificationConfidence)))}%)`
                                : ''}
                              {req.faceVerificationSummary ? ` · ${req.faceVerificationSummary}` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {canManageUsers && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                key,
                                async () => {
                                  await api.approvePhoneChangeRequest(req.id);
                                  await refreshAll();
                                  return `Approved phone update for ${req.userName || 'user'}.`;
                                },
                                'Failed to approve phone change request',
                              )
                            }
                            className={ADMIN_ROW_OK}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <AdminConfirmButton
                            label="Deny"
                            confirmLabel="Confirm deny"
                            icon={<X className="h-3.5 w-3.5" />}
                            disabled={busy}
                            onConfirm={() =>
                              runAction(
                                key,
                                async () => {
                                  await api.denyPhoneChangeRequest(req.id);
                                  await refreshAll();
                                  return `Denied phone update for ${req.userName || 'user'}.`;
                                },
                                'Failed to deny phone change request',
                                'warning',
                              )
                            }
                          />
                        </div>
                      )}
                    </div>

                    {(req.userFaceReferenceUrl || req.faceVerificationSnapshotUrl) && (
                      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-lg">
                        {req.userFaceReferenceUrl && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                              Enrolled reference {blurMatched ? '(obscured · auto-matched)' : ''}
                            </div>
                            <MediaImage
                              src={req.userFaceReferenceUrl}
                              alt="Enrolled face reference"
                              wrapperClassName="aspect-square w-full max-w-[160px] overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-900"
                              className={`h-full w-full object-cover ${blurMatched ? 'blur-md' : ''}`}
                            />
                          </div>
                        )}
                        {req.faceVerificationSnapshotUrl && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                              Live capture {blurMatched ? '(obscured · auto-matched)' : ''}
                            </div>
                            <MediaImage
                              src={req.faceVerificationSnapshotUrl}
                              alt="Live capture snapshot"
                              wrapperClassName="aspect-square w-full max-w-[160px] overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-900"
                              className={`h-full w-full object-cover ${blurMatched ? 'blur-md' : ''}`}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </AdminSection>
      )}

      {/* Personal Data Download Requests (Kenya DPA 2019) */}
      {showExportsSection && (
        <AdminSection
          title={`Personal data download requests (${pendingDataExports.length} pending)`}
          description="Kenya Data Protection Act, 2019 portability requests. Approving grants a single-use JSON export."
        >
          {pendingDataExports.length === 0 ? (
            <AdminEmptyState>No personal data download requests pending.</AdminEmptyState>
          ) : (
            <ul className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {pendingDataExports.map((req) => {
                const key = `export-${req.id}`;
                const revealed = Boolean(revealedIds[key]);
                const busy = isBusy(key) || !isOnline;

                return (
                  <li key={req.id} className="space-y-3 px-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <UserAvatar
                          name={req.userName || 'User'}
                          color={req.userAvatarColor || '#0284C7'}
                          src={req.userAvatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              {req.userName || `User #${req.userId}`}
                            </span>
                            {req.userEmail && (
                              <span className="text-neutral-500 dark:text-neutral-400">
                                {revealed ? req.userEmail : maskValue(req.userEmail, 'email')}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleReveal(key)}
                              className="text-[11px] font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                            >
                              {revealed ? 'Mask' : 'Reveal'}
                            </button>
                            <span className="tabular-nums text-neutral-400">
                              {formatAdminDateTime(req.createdAt)}
                            </span>
                          </div>
                          <p className="text-neutral-600 dark:text-neutral-400">
                            {req.reason || 'Personal data copy request under Kenya DPA 2019'}
                          </p>
                        </div>
                      </div>

                      {canManageUsers && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            type="text"
                            aria-label={`Note for data export request #${req.id}`}
                            placeholder="Optional decision note"
                            value={exportReviewNotes[req.id] ?? ''}
                            onChange={(e) =>
                              setExportReviewNotes((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                            className="max-w-[200px] px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                key,
                                async () => {
                                  await api.approveDataExportRequest(
                                    req.id,
                                    (exportReviewNotes[req.id] || '').trim() || undefined,
                                  );
                                  await refreshAll();
                                  return `Approved single-use data download for ${req.userName || 'user'}.`;
                                },
                                'Failed to approve data export request',
                              )
                            }
                            className={ADMIN_ROW_OK}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Approve (1 download)</span>
                          </button>
                          <AdminConfirmButton
                            label="Decline"
                            confirmLabel="Confirm decline"
                            icon={<Ban className="h-3.5 w-3.5" />}
                            disabled={busy}
                            onConfirm={() =>
                              runAction(
                                key,
                                async () => {
                                  await api.rejectDataExportRequest(
                                    req.id,
                                    (exportReviewNotes[req.id] || '').trim() || undefined,
                                  );
                                  await refreshAll();
                                  return `Declined data download request for ${req.userName || 'user'}.`;
                                },
                                'Failed to decline data export request',
                                'warning',
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {resolvedDataExports.length > 0 && (
            <div className="mt-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <h3 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Recent data export decisions
              </h3>
              <ul className={`mt-2 divide-y divide-neutral-200/60 text-xs dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
                {resolvedDataExports.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {item.userName || `User #${item.userId}`}
                      </span>
                      {item.reviewNote && (
                        <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                          — {item.reviewNote}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`font-semibold capitalize ${
                          item.status === 'downloaded' || item.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="tabular-nums text-neutral-400">
                        {formatAdminDateTime(item.downloadedAt || item.reviewedAt || item.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AdminSection>
      )}

      {/* Purpose-bound Department Data Access Log */}
      {showDeskAccessSection &&
        (() => {
          const resolveGrantStatus = (
            g: (typeof deptAccessGrants)[number],
          ): Exclude<DeptAccessStatusFilter, 'all'> => {
            if (g.revokedAt) return 'revoked';
            if (g.status === 'denied') return 'denied';
            if (g.isActive && new Date(g.expiresAt).getTime() > privacyNowMs) return 'active';
            return 'expired';
          };

          const searchNeedle = deptAccessSearch.trim().toLowerCase();
          const searchMatchedGrants = !searchNeedle
            ? deptAccessGrants
            : deptAccessGrants.filter((g) =>
                [
                  g.channelName || `Desk #${g.channelId}`,
                  g.citizenName || `Citizen #${g.citizenId}`,
                  g.requestedByName || `User #${g.requestedById}`,
                  DATA_ACCESS_SCOPE_LABELS[g.scope] || g.scope,
                  DATA_ACCESS_PURPOSE_LABELS[g.purpose] || g.purpose,
                  g.reason,
                ].some((field) => field?.toLowerCase().includes(searchNeedle)),
              );

          const statusCounts = searchMatchedGrants.reduce(
            (acc, g) => {
              acc[resolveGrantStatus(g)] += 1;
              return acc;
            },
            {active: 0, revoked: 0, denied: 0, expired: 0},
          );

          const visibleDeptGrants =
            deptAccessStatusFilter === 'all'
              ? searchMatchedGrants
              : searchMatchedGrants.filter(
                  (g) => resolveGrantStatus(g) === deptAccessStatusFilter,
                );

          const statusOptions: Array<{
            id: DeptAccessStatusFilter;
            label: string;
            count: number;
          }> = [
            {id: 'all', label: 'All', count: searchMatchedGrants.length},
            {id: 'active', label: 'Active', count: statusCounts.active},
            {id: 'revoked', label: 'Revoked', count: statusCounts.revoked},
            {id: 'expired', label: 'Expired', count: statusCounts.expired},
            {id: 'denied', label: 'Denied', count: statusCounts.denied},
          ];

          return (
            <AdminSection
              title={`Department citizen data access log (${activeDeptGrants.length} active)`}
              description="Purpose-bound verification data grants requested by service desks (automatically revoked after 30 minutes, with a 4-hour timeout between requests). Revoke any grant immediately if needed."
            >
              {deptAccessGrants.length === 0 ? (
                <AdminEmptyState>No department citizen data access requests recorded.</AdminEmptyState>
              ) : (
                <>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="tablist"
                      aria-label="Filter desk data access records"
                      className="flex flex-wrap gap-1.5"
                    >
                      {statusOptions
                        .filter((opt) => opt.id === 'all' || opt.count > 0)
                        .map((opt) => {
                          const selected = deptAccessStatusFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="tab"
                              aria-selected={selected}
                              onClick={() => setDeptAccessStatusFilter(opt.id)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                                selected
                                  ? 'border-red-600 bg-red-600 text-white'
                                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600'
                              }`}
                            >
                              <span>{opt.label}</span>
                              <span
                                className={`font-mono text-[10px] tabular-nums ${
                                  selected ? 'text-white/90' : 'text-neutral-500 dark:text-neutral-400'
                                }`}
                              >
                                ({opt.count})
                              </span>
                            </button>
                          );
                        })}
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search
                        aria-hidden
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                      />
                      <Input
                        type="search"
                        value={deptAccessSearch}
                        onChange={(e) => setDeptAccessSearch(e.target.value)}
                        placeholder="Filter desk, citizen, officer…"
                        aria-label="Search desk data access log"
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                  </div>

                  {visibleDeptGrants.length === 0 ? (
                    <AdminEmptyState>
                      No department data access records match your filter.
                    </AdminEmptyState>
                  ) : (
                    <ul
                      className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}
                    >
                      {visibleDeptGrants.map((grant) => {
                        const key = `grant-${grant.id}`;
                        const busy = isBusy(key) || !isOnline;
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

                        return (
                          <li
                            key={grant.id}
                            className="flex flex-wrap items-start justify-between gap-4 px-3 py-3.5 text-xs"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-neutral-950 dark:text-white">
                                  {grant.channelName || `Desk #${grant.channelId}`}
                                </span>
                                <span className="text-neutral-400">requested</span>
                                <span className="font-semibold text-red-600 dark:text-red-400">
                                  {DATA_ACCESS_SCOPE_LABELS[grant.scope] || grant.scope}
                                </span>
                                <span className="text-neutral-400">for</span>
                                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                                  {grant.citizenName || `Citizen #${grant.citizenId}`}
                                </span>
                              </div>
                              <p className="text-neutral-600 dark:text-neutral-400">
                                {DATA_ACCESS_PURPOSE_LABELS[grant.purpose] || grant.purpose}:{' '}
                                {grant.reason}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span>
                                  Officer: {grant.requestedByName || `User #${grant.requestedById}`}
                                </span>
                                <span className="tabular-nums">
                                  Views: {grant.accessCount} ·{' '}
                                  {countdown
                                    ? `${countdown.compactLabel} (expires ${formatAdminDateTime(grant.expiresAt)})`
                                    : `Expires ${formatAdminDateTime(grant.expiresAt)}`}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 font-semibold ${
                                    status === 'active'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : status === 'denied' || status === 'revoked'
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-neutral-500'
                                  }`}
                                >
                                  {status === 'active' ? (
                                    <ShieldCheck className="h-3 w-3" aria-hidden />
                                  ) : status === 'denied' ? (
                                    <AlertTriangle className="h-3 w-3" aria-hidden />
                                  ) : (
                                    <FileCheck2 className="h-3 w-3" aria-hidden />
                                  )}
                                  <span>{statusLabel}</span>
                                </span>
                              </div>
                            </div>

                            {canManageUsers && status === 'active' && (
                              <AdminConfirmButton
                                label="Revoke access"
                                confirmLabel="Confirm revoke"
                                icon={<Ban className="h-3.5 w-3.5" />}
                                disabled={busy}
                                onConfirm={() =>
                                  runAction(
                                    key,
                                    async () => {
                                      await api.revokeAdminDepartmentDataAccess(grant.id);
                                      await refreshAll();
                                      return 'Revoked temporary department data access.';
                                    },
                                    'Failed to revoke department data access',
                                    'warning',
                                  )
                                }
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </AdminSection>
          );
        })()}

      <Dialog
        open={Boolean(nidDocPreview)}
        onOpenChange={(open) => {
          if (!open) setNidDocPreview(null);
        }}
        maxWidthClassName="max-w-2xl"
      >
        {nidDocPreview && (
          <>
            <DialogHeader onClose={() => setNidDocPreview(null)}>
              <DialogTitle className="text-base">{nidDocPreview.title}</DialogTitle>
              {nidDocPreview.subtitle && (
                <DialogDescription>{nidDocPreview.subtitle}</DialogDescription>
              )}
            </DialogHeader>
            <DialogBody className="bg-neutral-950 p-3 sm:p-4">
              <div
                onContextMenu={(e) => e.preventDefault()}
                className="relative select-none overflow-hidden rounded-lg bg-black"
              >
                <MediaImage
                  src={nidDocPreview.url}
                  alt={nidDocPreview.title}
                  loading="eager"
                  lazy={false}
                  draggable={false}
                  wrapperClassName="pointer-events-none max-h-[68vh] w-full select-none"
                  className={`pointer-events-none max-h-[68vh] w-full select-none object-contain transition duration-150 ${
                    previewPrivacyVeil ? 'scale-105 opacity-25 blur-2xl' : ''
                  }`}
                />
                {!previewPrivacyVeil && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 flex select-none flex-col justify-between p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-white/75 drop-shadow">
                      <span className="rounded bg-black/45 px-2 py-0.5">
                        {user?.name || 'Administrator review'}
                      </span>
                      <span className="rounded bg-black/45 px-2 py-0.5 tabular-nums">
                        {nidDocPreview.openedAtLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-center -rotate-12 opacity-25">
                      <span className="rounded border border-white/50 bg-black/30 px-3 py-1 text-center text-[11px] font-bold uppercase tracking-widest text-white">
                        Protected · {user?.name || 'Admin'}
                      </span>
                    </div>
                    <div className="flex justify-end text-[10px] font-medium text-white/70 drop-shadow">
                      <span className="rounded bg-black/45 px-2 py-0.5">
                        Confidential · Audit logged
                      </span>
                    </div>
                  </div>
                )}
                {previewPrivacyVeil && (
                  <button
                    type="button"
                    onClick={revealPreview}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65 px-4 text-center text-white backdrop-blur-md"
                  >
                    <EyeOff className="h-6 w-6 text-amber-400" aria-hidden />
                    <span className="text-xs font-semibold">
                      Window unfocused · Document veiled for privacy
                    </span>
                    <span className="text-[11px] text-neutral-300">
                      Click here or refocus window to continue reviewing
                    </span>
                  </button>
                )}
              </div>
            </DialogBody>
            <DialogFooter className="justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span>Protected verification record · Purged once resolved</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNidDocPreview(null)}
              >
                Close
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </AdminLayout>
  );
};
