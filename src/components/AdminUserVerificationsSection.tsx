import {useQuery, useQueryClient} from '@tanstack/react-query';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  History,
  Image as ImageIcon,
  ImageOff,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdminUserVerificationsData,
  type FaceVerificationStatus,
  type NationalIdRecordStatus,
} from '../lib/api.ts';
import type {NationalIdKind} from '../lib/nationalId.ts';
import {
  formatRemainingCountdown,
  usePrivacyClock,
  useWindowPrivacyVeil,
} from '../lib/privacyTiming.ts';
import {ADMIN_FIELD, ADMIN_FOCUS_RING, AdminSettingsSection, adminErrorText} from './AdminUiPrimitives.tsx';
import {MediaImage} from './MediaPlaceholder.tsx';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';
import {Input, Select} from './ui/input.tsx';
import {Skeleton, SkeletonList} from './ui/skeleton.tsx';

type VerificationTab = 'overview' | 'national_id' | 'face_checks' | 'devices' | 'audit';

interface AdminUserVerificationsSectionProps {
  userId: number;
  userName: string;
  isOnline: boolean;
}

type ConfirmAction = {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<void>;
};

const NID_STATUS_LABELS: Record<'unverified' | 'pending_review' | 'verified' | 'rejected', string> = {
  unverified: 'Unverified',
  pending_review: 'Pending review',
  verified: 'Verified',
  rejected: 'Rejected',
};

const NID_RECORD_STATUS_LABELS: Record<NationalIdRecordStatus, string> = {
  pending_review: 'Pending review',
  verified: 'Verified',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const FACE_STATUS_LABELS: Record<FaceVerificationStatus, string> = {
  pending: 'Pending',
  verified: 'Verified',
  mismatch: 'Mismatch',
  review_required: 'Review required',
  declined: 'Declined',
};

function statusBadgeTone(status: string): string {
  switch (status) {
    case 'verified':
    case 'approved':
    case 'active':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'pending':
    case 'pending_review':
    case 'review_required':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'rejected':
    case 'mismatch':
    case 'declined':
    case 'revoked':
      return 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300';
    default:
      return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';
  }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString();
}

function formatAngle(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const AdminUserVerificationsSection: React.FC<AdminUserVerificationsSectionProps> = ({
  userId,
  userName,
  isOnline,
}) => {
  const {user: viewer} = useHuduma();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<VerificationTab>('overview');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{url: string; title: string; subtitle?: string} | null>(
    null,
  );
  const [previewPrivacyVeil, revealPreview] = useWindowPrivacyVeil(preview);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const privacyNowMs = usePrivacyClock(Boolean(isOnline && userId > 0));

  // User-level National ID override form
  const [nidOverrideNumber, setNidOverrideNumber] = useState<string | null>(null);
  const [nidOverrideKind, setNidOverrideKind] = useState<NationalIdKind | '' | null>(null);
  const [nidOverrideStatus, setNidOverrideStatus] = useState<
    'unverified' | 'pending_review' | 'verified' | 'rejected' | null
  >(null);
  const [nidOverrideNote, setNidOverrideNote] = useState('');

  // Per-record status & note drafts
  const [nidRecordNotes, setNidRecordNotes] = useState<Record<number, string>>({});
  const [nidRecordStatuses, setNidRecordStatuses] = useState<
    Record<number, NationalIdRecordStatus>
  >({});
  const [faceCheckNotes, setFaceCheckNotes] = useState<Record<number, string>>({});
  const [faceCheckStatuses, setFaceCheckStatuses] = useState<
    Record<number, FaceVerificationStatus>
  >({});

  const {data, isLoading, isError, error, refetch, isFetching} = useQuery<AdminUserVerificationsData>(
    {
      queryKey: ['admin-user-verifications', userId],
      enabled: Boolean(isOnline && userId > 0),
      queryFn: () => api.getAdminUserVerifications(userId),
      staleTime: 10_000,
    },
  );

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-user-verifications', userId]}),
      queryClient.invalidateQueries({queryKey: ['admin-overview']}),
    ]);
  };

  const runAction = async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
    setBusyKey(key);
    try {
      await fn();
      await refreshAll();
      toast.success(successMessage);
    } catch (err) {
      toast.error(adminErrorText(err, 'Action could not be completed.'));
    } finally {
      setBusyKey(null);
    }
  };

  const activeGrantsCount = useMemo(() => {
    return (data?.dataAccessRequests || []).filter(
      (g) => g.status === 'approved' && !g.revokedAt && new Date(g.expiresAt).getTime() > privacyNowMs,
    ).length;
  }, [data?.dataAccessRequests, privacyNowMs]);

  const activeDevicesCount = useMemo(
    () => (data?.devices || []).filter((d) => !d.revokedAt).length,
    [data?.devices],
  );

  const activeSessionsCount = useMemo(() => {
    return (data?.sessions || []).filter((s) => !s.revokedAt && s.expiresAt > privacyNowMs).length;
  }, [data?.sessions, privacyNowMs]);

  const summary = data?.summary;
  const effectiveNidNumber = nidOverrideNumber ?? summary?.nationalId ?? '';
  const effectiveNidKind = nidOverrideKind ?? summary?.nationalIdKind ?? '';
  const effectiveNidStatus = nidOverrideStatus ?? summary?.nationalIdStatus ?? 'unverified';

  const tabs: Array<{id: VerificationTab; label: string; count?: number}> = [
    {id: 'overview', label: 'Overview & photos'},
    {
      id: 'national_id',
      label: 'National ID',
      count: data?.nationalIdVerifications.length,
    },
    {
      id: 'face_checks',
      label: 'Face checks',
      count: data?.faceVerifications.length,
    },
    {
      id: 'devices',
      label: 'Devices & sessions',
      count: activeDevicesCount + activeSessionsCount,
    },
    {
      id: 'audit',
      label: 'Access & audit',
      count: activeGrantsCount || undefined,
    },
  ];

  const handleSaveNidOverride = async () => {
    await runAction(
      'nid-override',
      async () => {
        await api.updateAdminUserNationalId(userId, {
          nationalIdNumber: effectiveNidNumber.trim(),
          idKind: effectiveNidKind,
          status: effectiveNidStatus,
          reviewNote: nidOverrideNote.trim(),
        });
        setNidOverrideNumber(null);
        setNidOverrideKind(null);
        setNidOverrideStatus(null);
        setNidOverrideNote('');
      },
      `Updated National ID verification for ${userName}.`,
    );
  };

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800">
      <AdminSettingsSection
        id="edit-verifications"
        icon={<ShieldCheck className="h-4 w-4" />}
        title="Verifications, photos & access"
        description="Inspect identity photos, override or revoke ID and Face ID status, manage trusted devices, end sessions, and revoke department access grants."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching || !isOnline}
            onClick={() => void refetch()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        }
      >
        <div
          role="tablist"
          aria-label="User verification sections"
          className="mb-4 flex flex-wrap gap-1 border-b border-neutral-200 pb-2 dark:border-neutral-800"
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                  active
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                      active
                        ? 'bg-white/20 text-white dark:bg-neutral-900/15 dark:text-neutral-900'
                        : 'bg-neutral-200/80 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Skeleton className="h-20 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
            <SkeletonList rows={3} withAvatar={false} />
          </div>
        ) : isError || !data || !summary ? (
          <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {adminErrorText(error, 'Could not load verification records for this account.')}
          </div>
        ) : (
          <div className="space-y-5">
            {tab === 'overview' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="flex flex-col justify-between gap-2.5 rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                          <Mail className="h-3.5 w-3.5 text-neutral-500" />
                          <span>Email &amp; Email 2FA</span>
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                            summary.emailVerified ? 'verified' : 'unverified',
                          )}`}
                        >
                          {summary.emailVerified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                        Email 2FA: {summary.email2faEnabled ? 'Enabled' : 'Off'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyKey !== null || !isOnline}
                        onClick={() =>
                          void runAction(
                            'toggle-email-verify',
                            () =>
                              api.runAdminUserVerificationAction(
                                userId,
                                summary.emailVerified ? 'unverify_email' : 'verify_email',
                              ),
                            summary.emailVerified
                              ? 'Email verification revoked.'
                              : 'Email marked as verified.',
                          )
                        }
                      >
                        {summary.emailVerified ? 'Revoke' : 'Mark verified'}
                      </Button>
                      {(summary.emailVerified || summary.email2faEnabled) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null || !isOnline}
                          onClick={() =>
                            void runAction(
                              'toggle-email-2fa',
                              () =>
                                api.runAdminUserVerificationAction(
                                  userId,
                                  summary.email2faEnabled
                                    ? 'disable_email_2fa'
                                    : 'enable_email_2fa',
                                ),
                              summary.email2faEnabled ? 'Email 2FA disabled.' : 'Email 2FA enabled.',
                            )
                          }
                        >
                          {summary.email2faEnabled ? 'Disable 2FA' : 'Enable 2FA'}
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-2.5 rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                          <ScanFace className="h-3.5 w-3.5 text-neutral-500" />
                          <span>Face ID &amp; Face 2FA</span>
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                            summary.faceReferenceUrl ? 'verified' : 'unverified',
                          )}`}
                        >
                          {summary.faceReferenceUrl ? 'Enrolled' : 'Not set'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                        {summary.faceCapturedAt
                          ? `Enrolled ${new Date(summary.faceCapturedAt).toLocaleDateString()} · 2FA ${summary.face2faEnabled ? 'On' : 'Off'}`
                          : `Face 2FA: ${summary.face2faEnabled ? 'On' : 'Off'}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {summary.faceReferenceUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null || !isOnline}
                          onClick={() =>
                            void runAction(
                              'toggle-face-2fa',
                              () =>
                                api.runAdminUserVerificationAction(
                                  userId,
                                  summary.face2faEnabled ? 'disable_face_2fa' : 'enable_face_2fa',
                                ),
                              summary.face2faEnabled ? 'Face 2FA disabled.' : 'Face 2FA enabled.',
                            )
                          }
                        >
                          {summary.face2faEnabled ? 'Disable 2FA' : 'Enable 2FA'}
                        </Button>
                      )}
                      {(summary.faceReferenceUrl || data.faceReferences.length > 0) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busyKey !== null || !isOnline}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Revoke enrolled Face ID?',
                              description: `This removes all enrolled face portraits for ${userName}, disables Face 2FA, and clears biometric consent.`,
                              confirmLabel: 'Revoke Face ID',
                              run: () =>
                                runAction(
                                  'revoke-face-id',
                                  () => api.runAdminUserVerificationAction(userId, 'revoke_face_id'),
                                  'Enrolled Face ID revoked.',
                                ),
                            })
                          }
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-2.5 rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                          <FileText className="h-3.5 w-3.5 text-neutral-500" />
                          <span>National ID</span>
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                            summary.nationalIdStatus,
                          )}`}
                        >
                          {NID_STATUS_LABELS[summary.nationalIdStatus]}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-neutral-600 dark:text-neutral-400">
                        {summary.nationalId
                          ? `${summary.nationalIdKind === 'maisha_namba' ? 'Maisha' : 'ID'}: ${summary.nationalId}`
                          : 'No ID number on file'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setTab('national_id')}
                      >
                        Manage ID
                      </Button>
                      {summary.nationalIdCardUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPreview({
                              url: summary.nationalIdCardUrl!,
                              title: 'Current National ID card',
                              subtitle: userName,
                            })
                          }
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>View ID</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 text-xs dark:border-neutral-800 dark:bg-neutral-950/60">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                    <span>
                      <strong className="font-semibold text-black dark:text-white">Location source:</strong>{' '}
                      {summary.locationSource === 'gps' ? 'GPS' : 'Self-declared'}
                    </span>
                    <span>
                      <strong className="font-semibold text-black dark:text-white">Terms:</strong>{' '}
                      {summary.termsAcceptedAt
                        ? new Date(summary.termsAcceptedAt).toLocaleDateString()
                        : 'Not recorded'}
                    </span>
                    <span>
                      <strong className="font-semibold text-black dark:text-white">Privacy:</strong>{' '}
                      {summary.privacyAcceptedAt
                        ? new Date(summary.privacyAcceptedAt).toLocaleDateString()
                        : 'Not recorded'}
                    </span>
                    <span>
                      <strong className="font-semibold text-black dark:text-white">Biometric consent:</strong>{' '}
                      {summary.biometricConsentAt
                        ? new Date(summary.biometricConsentAt).toLocaleDateString()
                        : 'Not active'}
                    </span>
                    {summary.consentVersion && (
                      <span>
                        <strong className="font-semibold text-black dark:text-white">Policy version:</strong>{' '}
                        {summary.consentVersion}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                      <ImageIcon className="h-3.5 w-3.5 text-neutral-500" />
                      <span>Stored identity &amp; profile photos</span>
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {(summary.faceReferenceUrl ||
                        data.faceReferences.length > 0 ||
                        data.faceVerifications.some((v) => v.snapshotUrl)) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null || !isOnline}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Delete all face photos?',
                              description: `This permanently deletes all enrolled face portraits and live verification snapshots for ${userName} and disables Face 2FA.`,
                              confirmLabel: 'Delete face photos',
                              run: () =>
                                runAction(
                                  'delete-all-face',
                                  () =>
                                    api.runAdminUserVerificationAction(
                                      userId,
                                      'delete_all_face_photos',
                                    ),
                                  'All face photos deleted.',
                                ),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete all face photos</span>
                        </Button>
                      )}
                      {(summary.nationalIdCardUrl ||
                        data.nationalIdVerifications.some(
                          (v) => v.idCardImageUrl || v.selfieSnapshotUrl,
                        )) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyKey !== null || !isOnline}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Delete all ID photos?',
                              description: `This permanently deletes all stored National ID card photos and ID setup selfies for ${userName}.`,
                              confirmLabel: 'Delete ID photos',
                              run: () =>
                                runAction(
                                  'delete-all-id',
                                  () =>
                                    api.updateAdminUserNationalId(userId, {revokePhotos: true}),
                                  'All ID photos deleted.',
                                ),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete all ID photos</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {!summary.avatarUrl &&
                  !summary.nationalIdCardUrl &&
                  !summary.faceReferenceUrl &&
                  data.faceReferences.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-6 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                      No profile, ID card, or enrolled face photos are currently stored for this account.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                      {summary.avatarUrl && (
                        <div className="rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-950">
                          <button
                            type="button"
                            onClick={() =>
                              setPreview({
                                url: summary.avatarUrl!,
                                title: 'Profile avatar',
                                subtitle: userName,
                              })
                            }
                            className={`group block h-28 w-full overflow-hidden rounded bg-neutral-950 ${ADMIN_FOCUS_RING}`}
                          >
                            <MediaImage
                              src={summary.avatarUrl}
                              alt={`${userName} profile avatar`}
                              loading="eager"
                              lazy={false}
                              wrapperClassName="h-full w-full"
                              className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                            />
                          </button>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                              Profile photo
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyKey !== null || !isOnline}
                              onClick={() =>
                                setConfirmAction({
                                  title: 'Remove profile photo?',
                                  description: `Removes the current avatar image for ${userName}.`,
                                  confirmLabel: 'Remove',
                                  run: () =>
                                    runAction(
                                      'remove-avatar',
                                      () =>
                                        api.runAdminUserVerificationAction(userId, 'remove_avatar'),
                                      'Profile photo removed.',
                                    ),
                                })
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        </div>
                      )}

                      {summary.nationalIdCardUrl && (
                        <div className="rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-950">
                          <button
                            type="button"
                            onClick={() =>
                              setPreview({
                                url: summary.nationalIdCardUrl!,
                                title: 'Current National ID card',
                                subtitle: userName,
                              })
                            }
                            className={`group block h-28 w-full overflow-hidden rounded bg-neutral-950 ${ADMIN_FOCUS_RING}`}
                          >
                            <MediaImage
                              src={summary.nationalIdCardUrl}
                              alt={`${userName} National ID card`}
                              loading="eager"
                              lazy={false}
                              wrapperClassName="h-full w-full"
                              className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-105"
                            />
                          </button>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                              National ID card
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setPreview({
                                  url: summary.nationalIdCardUrl!,
                                  title: 'Current National ID card',
                                  subtitle: userName,
                                })
                              }
                            >
                              View
                            </Button>
                          </div>
                        </div>
                      )}

                      {data.faceReferences.map((ref) => (
                        <div
                          key={ref.id}
                          className="rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-950"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPreview({
                                url: ref.imageUrl,
                                title: `Enrolled face (${formatAngle(ref.angleKey)})`,
                                subtitle: `${userName} · Captured ${formatDateTime(ref.createdAt)}`,
                              })
                            }
                            className={`group block h-28 w-full overflow-hidden rounded bg-neutral-950 ${ADMIN_FOCUS_RING}`}
                          >
                            <MediaImage
                              src={ref.imageUrl}
                              alt={`${userName} enrolled face ${ref.angleKey}`}
                              loading="eager"
                              lazy={false}
                              wrapperClassName="h-full w-full"
                              className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                            />
                          </button>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                              Face · {formatAngle(ref.angleKey)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyKey !== null || !isOnline}
                              onClick={() =>
                                setConfirmAction({
                                  title: `Delete ${formatAngle(ref.angleKey)} face photo?`,
                                  description: `Removes this enrolled angle photo from ${userName}'s Face ID profile.`,
                                  confirmLabel: 'Delete',
                                  run: () =>
                                    runAction(
                                      `del-ref-${ref.id}`,
                                      () => api.deleteAdminUserFaceReference(userId, ref.id),
                                      'Enrolled face angle deleted.',
                                    ),
                                })
                              }
                            >
                              Delete
                            </Button>
                          </div>
                        </div>
                      ))}

                      {summary.faceReferenceUrl &&
                        !data.faceReferences.some((r) => r.imageUrl === summary.faceReferenceUrl) && (
                          <div className="rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-950">
                            <button
                              type="button"
                              onClick={() =>
                                setPreview({
                                  url: summary.faceReferenceUrl!,
                                  title: 'Primary enrolled face',
                                  subtitle: userName,
                                })
                              }
                              className={`group block h-28 w-full overflow-hidden rounded bg-neutral-950 ${ADMIN_FOCUS_RING}`}
                            >
                              <MediaImage
                                src={summary.faceReferenceUrl}
                                alt={`${userName} primary face portrait`}
                                loading="eager"
                                lazy={false}
                                wrapperClassName="h-full w-full"
                                className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                              />
                            </button>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                                Primary face
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setPreview({
                                    url: summary.faceReferenceUrl!,
                                    title: 'Primary enrolled face',
                                    subtitle: userName,
                                  })
                                }
                              >
                                View
                              </Button>
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'national_id' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-black dark:text-white">
                      Profile ID verification override
                    </h4>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                        summary.nationalIdStatus,
                      )}`}
                    >
                      Current: {NID_STATUS_LABELS[summary.nationalIdStatus]}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                        ID / Maisha number
                      </label>
                      <Input
                        value={effectiveNidNumber}
                        onChange={(e) => setNidOverrideNumber(e.target.value)}
                        placeholder="7–9 digits"
                        className={ADMIN_FIELD}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                        Document kind
                      </label>
                      <Select
                        value={effectiveNidKind}
                        onChange={(e) => setNidOverrideKind(e.target.value as NationalIdKind | '')}
                        className={ADMIN_FIELD}
                      >
                        <option value="">Unspecified</option>
                        <option value="national_id">National ID</option>
                        <option value="maisha_namba">Maisha Namba</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                        Verification status
                      </label>
                      <Select
                        value={effectiveNidStatus}
                        onChange={(e) =>
                          setNidOverrideStatus(
                            e.target.value as
                              | 'unverified'
                              | 'pending_review'
                              | 'verified'
                              | 'rejected',
                          )
                        }
                        className={ADMIN_FIELD}
                      >
                        <option value="unverified">Unverified</option>
                        <option value="pending_review">Pending review</option>
                        <option value="verified">Verified</option>
                        <option value="rejected">Rejected</option>
                      </Select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                        Audit note (optional)
                      </label>
                      <Input
                        value={nidOverrideNote}
                        onChange={(e) => setNidOverrideNote(e.target.value)}
                        placeholder="Reason for overriding or revoking verification"
                        className={ADMIN_FIELD}
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyKey !== null || !isOnline}
                      onClick={() =>
                        setConfirmAction({
                          title: 'Revoke verification & delete all ID photos?',
                          description: `Resets ${userName}'s ID status to unverified and permanently deletes all stored ID card images and ID selfies.`,
                          confirmLabel: 'Revoke & delete photos',
                          run: () =>
                            runAction(
                              'revoke-id-all',
                              () =>
                                api.updateAdminUserNationalId(userId, {
                                  status: 'unverified',
                                  revokePhotos: true,
                                  reviewNote: nidOverrideNote.trim() || 'Revoked by administrator',
                                }),
                              'National ID verification revoked and photos deleted.',
                            ),
                        })
                      }
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Revoke &amp; delete photos</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyKey !== null || !isOnline}
                      onClick={() => void handleSaveNidOverride()}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Save ID status</span>
                    </Button>
                  </div>
                </div>

                {data.nationalIdVerifications.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-6 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                    No National ID verification submissions recorded for this account.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.nationalIdVerifications.map((rec) => {
                      const nextStatus = nidRecordStatuses[rec.id] ?? rec.status;
                      const nextNote = nidRecordNotes[rec.id] ?? rec.reviewNote ?? '';
                      return (
                        <div
                          key={rec.id}
                          className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-950"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-black dark:text-white">
                                  Submission #{rec.id} · {rec.idKind === 'maisha_namba' ? 'Maisha Namba' : 'National ID'} {rec.nationalIdNumber}
                                </span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                                    rec.status,
                                  )}`}
                                >
                                  {NID_RECORD_STATUS_LABELS[rec.status]}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Submitted {formatDateTime(rec.createdAt)}
                                {rec.matchConfidence !== null
                                  ? ` · Match ${rec.matchConfidence}%`
                                  : ''}
                                {rec.reviewedByName ? ` · Reviewed by ${rec.reviewedByName}` : ''}
                              </p>
                            </div>
                          </div>

                          {(rec.idCardImageUrl || rec.selfieSnapshotUrl) ? (
                            <div className="mt-3 grid max-w-md grid-cols-2 gap-2.5">
                              {rec.idCardImageUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreview({
                                      url: rec.idCardImageUrl!,
                                      title: `ID document (#${rec.id})`,
                                      subtitle: `${userName} · ${rec.nationalIdNumber}`,
                                    })
                                  }
                                  className={`group overflow-hidden rounded-md border border-neutral-200 bg-neutral-950 ${ADMIN_FOCUS_RING} dark:border-neutral-800`}
                                >
                                  <MediaImage
                                    src={rec.idCardImageUrl}
                                    alt={`ID card submission ${rec.id}`}
                                    loading="eager"
                                    lazy={false}
                                    wrapperClassName="aspect-[16/10] w-full"
                                    className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-105"
                                  />
                                  <span className="block bg-neutral-900 py-1 text-[10px] font-semibold text-neutral-200">
                                    View ID card
                                  </span>
                                </button>
                              )}
                              {rec.selfieSnapshotUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreview({
                                      url: rec.selfieSnapshotUrl!,
                                      title: `ID verification selfie (#${rec.id})`,
                                      subtitle: userName,
                                    })
                                  }
                                  className={`group overflow-hidden rounded-md border border-neutral-200 bg-neutral-950 ${ADMIN_FOCUS_RING} dark:border-neutral-800`}
                                >
                                  <MediaImage
                                    src={rec.selfieSnapshotUrl}
                                    alt={`ID selfie submission ${rec.id}`}
                                    loading="eager"
                                    lazy={false}
                                    wrapperClassName="aspect-[16/10] w-full"
                                    className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                                  />
                                  <span className="block bg-neutral-900 py-1 text-[10px] font-semibold text-neutral-200">
                                    View selfie
                                  </span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <p className="mt-2 text-[11px] italic text-neutral-500 dark:text-neutral-400">
                              {rec.photoDeletedAt
                                ? `Photos removed on ${formatDateTime(rec.photoDeletedAt)}`
                                : 'No images attached to this record'}
                            </p>
                          )}

                          {rec.summary && (
                            <p className="mt-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                              {rec.summary}
                            </p>
                          )}

                          <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                            <Select
                              value={nextStatus}
                              onChange={(e) =>
                                setNidRecordStatuses((prev) => ({
                                  ...prev,
                                  [rec.id]: e.target.value as NationalIdRecordStatus,
                                }))
                              }
                              className={ADMIN_FIELD}
                            >
                              <option value="pending_review">Pending review</option>
                              <option value="verified">Verified</option>
                              <option value="rejected">Rejected</option>
                              <option value="cancelled">Cancelled</option>
                            </Select>
                            <Input
                              value={nextNote}
                              onChange={(e) =>
                                setNidRecordNotes((prev) => ({...prev, [rec.id]: e.target.value}))
                              }
                              placeholder="Review note"
                              className={ADMIN_FIELD}
                            />
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey !== null || !isOnline}
                                onClick={() =>
                                  void runAction(
                                    `nid-rec-${rec.id}`,
                                    () =>
                                      api.updateAdminUserNationalIdRecord(userId, rec.id, {
                                        status: nextStatus,
                                        reviewNote: nextNote.trim(),
                                        syncProfile: true,
                                      }),
                                    `Submission #${rec.id} updated.`,
                                  )
                                }
                              >
                                Update
                              </Button>
                              {(rec.idCardImageUrl || rec.selfieSnapshotUrl) && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busyKey !== null || !isOnline}
                                  onClick={() =>
                                    setConfirmAction({
                                      title: `Delete photos for submission #${rec.id}?`,
                                      description:
                                        'Permanently deletes the ID card and selfie images stored with this submission.',
                                      confirmLabel: 'Delete photos',
                                      run: () =>
                                        runAction(
                                          `nid-rec-del-${rec.id}`,
                                          () =>
                                            api.updateAdminUserNationalIdRecord(userId, rec.id, {
                                              deletePhotos: true,
                                            }),
                                          'Submission photos deleted.',
                                        ),
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'face_checks' && (
              <div className="space-y-3">
                {data.faceVerifications.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-6 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                    No face verification checks recorded for this account.
                  </p>
                ) : (
                  data.faceVerifications.map((check) => {
                    const nextStatus = faceCheckStatuses[check.id] ?? check.status;
                    const nextNote = faceCheckNotes[check.id] ?? check.reviewNote ?? '';
                    return (
                      <div
                        key={check.id}
                        className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-950"
                      >
                        <div className="flex flex-wrap items-start gap-3">
                          {check.snapshotUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreview({
                                  url: check.snapshotUrl!,
                                  title: `Face check #${check.id}`,
                                  subtitle: `${userName} · ${FACE_STATUS_LABELS[check.status]}`,
                                })
                              }
                              className={`group h-16 w-16 shrink-0 overflow-hidden rounded-md bg-neutral-950 ${ADMIN_FOCUS_RING}`}
                            >
                              <MediaImage
                                src={check.snapshotUrl}
                                alt={`Face check ${check.id}`}
                                loading="eager"
                                lazy={false}
                                wrapperClassName="h-full w-full"
                                className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                              />
                            </button>
                          ) : (
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-[10px] text-neutral-400 dark:bg-neutral-900">
                              No photo
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-black dark:text-white">
                                Check #{check.id} · {formatAngle(check.purpose)}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                                  check.status,
                                )}`}
                              >
                                {FACE_STATUS_LABELS[check.status]}
                              </span>
                              {check.confidence !== null && (
                                <span className="font-mono text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                  {check.confidence}%
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {formatDateTime(check.createdAt)}
                              {check.channelName ? ` · ${check.channelName}` : ''}
                              {check.reviewedByName ? ` · Reviewed by ${check.reviewedByName}` : ''}
                            </p>
                            {check.summary && (
                              <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                                {check.summary}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                          <Select
                            value={nextStatus}
                            onChange={(e) =>
                              setFaceCheckStatuses((prev) => ({
                                ...prev,
                                [check.id]: e.target.value as FaceVerificationStatus,
                              }))
                            }
                            className={ADMIN_FIELD}
                          >
                            <option value="pending">Pending</option>
                            <option value="verified">Verified</option>
                            <option value="mismatch">Mismatch</option>
                            <option value="review_required">Review required</option>
                            <option value="declined">Declined</option>
                          </Select>
                          <Input
                            value={nextNote}
                            onChange={(e) =>
                              setFaceCheckNotes((prev) => ({...prev, [check.id]: e.target.value}))
                            }
                            placeholder="Review note"
                            className={ADMIN_FIELD}
                          />
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyKey !== null || !isOnline}
                              onClick={() =>
                                void runAction(
                                  `fc-${check.id}`,
                                  () =>
                                    api.updateAdminUserFaceCheck(userId, check.id, {
                                      status: nextStatus,
                                      reviewNote: nextNote.trim(),
                                    }),
                                  `Face check #${check.id} updated.`,
                                )
                              }
                            >
                              Update
                            </Button>
                            {check.snapshotUrl && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  title="Delete snapshot photo"
                                  disabled={busyKey !== null || !isOnline}
                                  onClick={() =>
                                    setConfirmAction({
                                      title: `Delete snapshot for check #${check.id}?`,
                                      description:
                                        'Deletes the captured selfie photo while keeping the verification log record.',
                                      confirmLabel: 'Delete snapshot',
                                      run: () =>
                                        runAction(
                                          `fc-snap-${check.id}`,
                                          () =>
                                            api.updateAdminUserFaceCheck(userId, check.id, {
                                              deleteSnapshot: true,
                                            }),
                                          'Verification snapshot deleted.',
                                        ),
                                    })
                                  }
                                >
                                  <ImageOff className="h-3.5 w-3.5" />
                                  <span className="sr-only">Delete snapshot</span>
                                </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={busyKey !== null || !isOnline}
                              onClick={() =>
                                setConfirmAction({
                                  title: `Remove face check #${check.id}?`,
                                  description:
                                    'Permanently removes this verification record and any attached selfie snapshot.',
                                  confirmLabel: 'Remove',
                                  run: () =>
                                    runAction(
                                      `fc-del-${check.id}`,
                                      () =>
                                        api.updateAdminUserFaceCheck(userId, check.id, {
                                          removeRecord: true,
                                        }),
                                      'Face check removed.',
                                    ),
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {tab === 'devices' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                    <Laptop className="h-3.5 w-3.5 text-neutral-500" />
                    <span>Trusted devices ({data.devices.length})</span>
                  </h4>
                  {data.devices.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-5 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                      No trusted devices recorded.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                      {data.devices.map((d) => (
                        <div
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-semibold text-black dark:text-white">
                              <span>{d.deviceName || 'Unknown device'}</span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                                  d.revokedAt ? 'revoked' : 'active',
                                )}`}
                              >
                                {d.revokedAt ? 'Revoked' : 'Trusted'}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {[d.browser, d.os, d.ipAddress].filter(Boolean).join(' · ')} · Last seen{' '}
                              {formatDateTime(d.lastSeenAt)}
                            </p>
                          </div>
                          {!d.revokedAt && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyKey !== null || !isOnline}
                              onClick={() =>
                                setConfirmAction({
                                  title: 'Revoke trusted device?',
                                  description: `Revokes "${d.deviceName}" and ends any active sessions on that device for ${userName}.`,
                                  confirmLabel: 'Revoke device',
                                  run: () =>
                                    runAction(
                                      `dev-${d.id}`,
                                      () => api.revokeAdminUserDevice(userId, d.id),
                                      'Trusted device revoked.',
                                    ),
                                })
                              }
                            >
                              Revoke
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                    <KeyRound className="h-3.5 w-3.5 text-neutral-500" />
                    <span>Sessions ({data.sessions.length})</span>
                  </h4>
                  {data.sessions.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-5 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                      No sessions recorded.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                      {data.sessions.map((s) => {
                        const isExpired = s.expiresAt <= privacyNowMs;
                        const isActive = !s.revokedAt && !isExpired;
                        return (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-semibold text-black dark:text-white">
                                <span>{s.deviceName || 'Web browser'}</span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                                    isActive ? 'active' : 'revoked',
                                  )}`}
                                >
                                  {s.revokedAt ? 'Ended' : isExpired ? 'Expired' : 'Active'}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {[s.browser, s.os, s.ipAddress].filter(Boolean).join(' · ')} ·{' '}
                                {formatDateTime(s.lastActiveAt || s.createdAt)}
                                {s.revokedReason ? ` · ${s.revokedReason}` : ''}
                              </p>
                            </div>
                            {isActive && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyKey !== null || !isOnline}
                                onClick={() =>
                                  void runAction(
                                    `sess-${s.id}`,
                                    () => api.revokeAdminUserSession(userId, s.id),
                                    'Session ended.',
                                  )
                                }
                              >
                                Sign out
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'audit' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                    <Lock className="h-3.5 w-3.5 text-neutral-500" />
                    <span>Department data access grants ({data.dataAccessRequests.length})</span>
                  </h4>
                  {data.dataAccessRequests.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-5 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                      No departments have requested access to this user&apos;s protected data.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                      {data.dataAccessRequests.map((g) => {
                        const countdown =
                          g.status === 'approved' && !g.revokedAt
                            ? formatRemainingCountdown(g.expiresAt, privacyNowMs)
                            : null;
                        const isActiveGrant = Boolean(countdown && !countdown.isExpired);
                        return (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-semibold text-black dark:text-white">
                                <span>
                                  {g.channelName || `Dept #${g.channelId}`} · {formatAngle(g.scope)}
                                </span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeTone(
                                    isActiveGrant ? 'approved' : 'revoked',
                                  )}`}
                                >
                                  {isActiveGrant
                                    ? 'Active'
                                    : g.revokedAt
                                      ? 'Revoked'
                                      : 'Expired'}
                                </span>
                              </div>
                              <p className="mt-0.5 tabular-nums text-[11px] text-neutral-500 dark:text-neutral-400">
                                Requested by {g.requestedByName || `User #${g.requestedById}`} ·{' '}
                                {g.accessCount} {g.accessCount === 1 ? 'view' : 'views'} ·{' '}
                                {isActiveGrant && countdown
                                  ? `${countdown.compactLabel} (expires ${formatDateTime(g.expiresAt)})`
                                  : `Expires ${formatDateTime(g.expiresAt)}`}
                              </p>
                              {g.reason && (
                                <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                                  Reason: {g.reason}
                                </p>
                              )}
                            </div>
                            {isActiveGrant && (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={busyKey !== null || !isOnline}
                                onClick={() =>
                                  void runAction(
                                    `grant-${g.id}`,
                                    () => api.revokeAdminUserDataAccessGrant(userId, g.id),
                                    'Department access grant revoked.',
                                  )
                                }
                              >
                                Revoke
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                    <History className="h-3.5 w-3.5 text-neutral-500" />
                    <span>Recent audit log ({data.auditLogs.length})</span>
                  </h4>
                  {data.auditLogs.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-neutral-300 px-3.5 py-5 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                      No audit events logged for this account yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                      {data.auditLogs.map((log) => (
                        <div key={log.id} className="px-3 py-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-black dark:text-white">
                              {formatAngle(log.action)}
                            </span>
                            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                              {formatDateTime(log.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                            {log.summary}
                          </p>
                          <p className="mt-0.5 text-[10px] text-neutral-400">
                            By {log.actorName || (log.actorUserId ? `User #${log.actorUserId}` : 'System')}
                            {log.ipAddress ? ` · ${log.ipAddress}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </AdminSettingsSection>

      {/* Lightbox photo preview dialog */}
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        maxWidthClassName="max-w-2xl"
      >
        {preview && (
          <>
            <DialogHeader onClose={() => setPreview(null)}>
              <DialogTitle>{preview.title}</DialogTitle>
              {preview.subtitle && <DialogDescription>{preview.subtitle}</DialogDescription>}
            </DialogHeader>
            <DialogBody className="bg-neutral-950 p-3 sm:p-4">
              <div
                onContextMenu={(e) => e.preventDefault()}
                className="relative flex max-h-[70vh] select-none items-center justify-center overflow-hidden rounded-lg bg-black"
              >
                <MediaImage
                  src={preview.url}
                  alt={preview.title}
                  loading="eager"
                  lazy={false}
                  draggable={false}
                  wrapperClassName="pointer-events-none flex max-h-[70vh] w-full select-none items-center justify-center"
                  className={`pointer-events-none max-h-[70vh] w-auto max-w-full select-none object-contain transition duration-150 ${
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
                        {viewer?.name || 'Admin inspection'}
                      </span>
                      <span className="rounded bg-black/45 px-2 py-0.5 tabular-nums">
                        {new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
                      </span>
                    </div>
                    <div className="flex items-center justify-center -rotate-12 opacity-25">
                      <span className="rounded border border-white/50 bg-black/30 px-3 py-1 text-center text-[11px] font-bold uppercase tracking-widest text-white">
                        Protected · {viewer?.name || 'Admin'}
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
                      Window unfocused · Photo veiled for privacy
                    </span>
                    <span className="text-[11px] text-neutral-300">
                      Click here or refocus window to continue viewing
                    </span>
                  </button>
                )}
              </div>
            </DialogBody>
            <DialogFooter className="justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span>Protected identity record · Logged for audit</span>
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => setPreview(null)}>
                Close
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* Confirm destructive revocation/deletion dialog */}
      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        maxWidthClassName="max-w-sm"
      >
        {confirmAction && (
          <>
            <DialogHeader>
              <DialogTitle className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />
                <span>{confirmAction.title}</span>
              </DialogTitle>
              <DialogDescription>{confirmAction.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey !== null}
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busyKey !== null}
                onClick={async () => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  await action.run();
                }}
              >
                {confirmAction.confirmLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};
