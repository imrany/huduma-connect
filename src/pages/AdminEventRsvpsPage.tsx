import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  IdCard,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FOCUS_RING,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  ADMIN_ROW_SOLID_DANGER,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminSection,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminOverviewQuery} from '../lib/adminHelpers.ts';
import {api, type EventRsvpAttendee} from '../lib/api.ts';
import {formatEventTimeWindow, getEventCalendarParts} from '../lib/events.ts';
import {hasAdminRight} from '../lib/permissions.ts';

export const AdminEventRsvpsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {eventId} = useParams({strict: false}) as {eventId?: string};
  const numericEventId = Number(eventId);
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const canManageEvents = hasAdminRight(user, 'canManageEvents');
  const isReadOnlyManager = user?.role === 'manager' && !canManageEvents;
  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!hasMonitorAccess) {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, hasMonitorAccess, navigate]);

  const overviewQuery = useAdminOverviewQuery(Boolean(user && hasMonitorAccess && isOnline));
  const data = overviewQuery.data;

  const validEventId = Number.isInteger(numericEventId) && numericEventId > 0;

  const rsvpsQuery = useQuery({
    queryKey: ['admin-event-rsvps', validEventId ? numericEventId : null],
    enabled: Boolean(validEventId && user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminEventRsvps(numericEventId),
    refetchInterval: 15000,
  });

  const activeEvent = rsvpsQuery.data?.event || null;
  const rsvpAttendees = rsvpsQuery.data?.rsvps || [];

  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

  const [rsvpSearch, setRsvpSearch] = useState('');
  const [rsvpSegment, setRsvpSegment] = useState<'all' | 'verified' | 'citizens' | 'staff'>('all');
  const [selectedRsvpUserIds, setSelectedRsvpUserIds] = useState<number[]>([]);
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteUserId, setInviteUserId] = useState<string>('');
  const [inviteNotify, setInviteNotify] = useState(true);
  const [revokeDraft, setRevokeDraft] = useState<{
    mode: 'single' | 'bulk';
    attendee?: EventRsvpAttendee;
    userIds: number[];
    reason: string;
    notifyUsers: boolean;
  } | null>(null);

  const runAction = async (
    key: string,
    task: () => Promise<string>,
    fallback: string,
  ) => {
    setBusyKeys((prev) => new Set(prev).add(key));
    try {
      const msg = await task();
      if (msg) toast.success(msg);
      return true;
    } catch (err) {
      toast.error(adminErrorText(err, fallback));
      return false;
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const refreshRsvpQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-event-rsvps', numericEventId]}),
      queryClient.invalidateQueries({queryKey: ['admin-event-rsvps']}),
      queryClient.invalidateQueries({queryKey: ['admin-events']}),
      queryClient.invalidateQueries({queryKey: ['events']}),
      overviewQuery.refetch(),
    ]);
  };

  const filteredRsvpAttendees = useMemo(() => {
    const q = rsvpSearch.trim().toLowerCase();
    return rsvpAttendees.filter((a) => {
      if (rsvpSegment === 'verified' && a.nationalIdStatus !== 'verified') return false;
      if (rsvpSegment === 'citizens' && a.role !== 'citizen') return false;
      if (rsvpSegment === 'staff' && a.role === 'citizen') return false;
      if (!q) return true;
      return [
        a.name,
        a.email,
        a.phone,
        a.nationalId,
        a.location,
        a.departmentName || '',
        a.departmentShortCode || '',
        a.role,
      ].some((v) => v.toLowerCase().includes(q));
    });
  }, [rsvpAttendees, rsvpSearch, rsvpSegment]);

  const invitableUsers = useMemo(() => {
    if (!showInvitePanel) return [];
    const existingIds = new Set(rsvpAttendees.map((a) => a.userId));
    const q = inviteSearch.trim().toLowerCase();
    return (data?.users || [])
      .filter((u) => !u.isBlocked && !existingIds.has(u.id))
      .filter((u) => {
        if (!q) return true;
        return [u.name, u.email, u.phone || '', u.nationalId || '', u.location || ''].some((v) =>
          v.toLowerCase().includes(q),
        );
      })
      .slice(0, 60);
  }, [showInvitePanel, data?.users, rsvpAttendees, inviteSearch]);

  const handleAddEventInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageEvents || !activeEvent) return;
    const parsedId = Number(inviteUserId);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      toast.error('Select a person to invite.');
      return;
    }
    const ok = await runAction(
      `rsvp-invite-${activeEvent.id}`,
      async () => {
        await api.addAdminEventRsvp(activeEvent.id, {
          userId: parsedId,
          notifyUser: inviteNotify,
        });
        await refreshRsvpQueries();
        return 'Attendee added to event list.';
      },
      'Failed to add attendee',
    );
    if (ok) {
      setInviteUserId('');
      setInviteSearch('');
      setShowInvitePanel(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!canManageEvents || !activeEvent || !revokeDraft) return;
    const reason = revokeDraft.reason.trim();
    if (revokeDraft.mode === 'single' && revokeDraft.attendee) {
      const target = revokeDraft.attendee;
      const ok = await runAction(
        `rsvp-revoke-${target.userId}`,
        async () => {
          await api.revokeAdminEventRsvp(activeEvent.id, target.userId, {
            reason: reason || undefined,
            notifyUser: revokeDraft.notifyUsers,
          });
          await refreshRsvpQueries();
          return `Revoked RSVP for ${target.name}.`;
        },
        'Failed to revoke invite',
      );
      if (ok) {
        setSelectedRsvpUserIds((prev) => prev.filter((id) => id !== target.userId));
        setRevokeDraft(null);
      }
      return;
    }

    if (revokeDraft.mode === 'bulk' && revokeDraft.userIds.length > 0) {
      const idsToRevoke = revokeDraft.userIds;
      const ok = await runAction(
        `rsvp-bulk-revoke-${activeEvent.id}`,
        async () => {
          const res = await api.bulkRevokeAdminEventRsvps(activeEvent.id, {
            userIds: idsToRevoke,
            reason: reason || undefined,
            notifyUsers: revokeDraft.notifyUsers,
          });
          await refreshRsvpQueries();
          return `Revoked ${res.revokedCount} invite${res.revokedCount === 1 ? '' : 's'}.`;
        },
        'Failed to revoke selected invites',
      );
      if (ok) {
        setSelectedRsvpUserIds([]);
        setRevokeDraft(null);
      }
    }
  };

  const exportRsvpsCsv = () => {
    if (!activeEvent || filteredRsvpAttendees.length === 0) return;
    const sanitizeCsvCell = (val: unknown): string => {
      const raw = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Name',
      'Email',
      'Phone',
      'National ID',
      'ID Kind',
      'ID Verification',
      'Role',
      'Department',
      'Location',
      'Account Status',
      'RSVP Timestamp',
    ];
    const rows = filteredRsvpAttendees.map((a) => [
      a.name,
      a.email,
      a.phone,
      a.nationalId,
      a.nationalIdKind || '',
      a.nationalIdStatus,
      a.role,
      a.departmentName || '',
      a.location,
      a.isBlocked ? 'Blocked' : a.isLocked ? 'Locked' : 'Active',
      a.rsvpedAt,
    ]);
    const csv = [headers, ...rows]
      .map((cols) => cols.map(sanitizeCsvCell).join(','))
      .join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = activeEvent.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.download = `${safeSlug || 'event'}-rsvps.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  const cal = activeEvent ? getEventCalendarParts(activeEvent.eventDate) : null;
  const timeLabel = activeEvent ? formatEventTimeWindow(activeEvent) : null;
  const isFull = Boolean(
    activeEvent &&
      typeof activeEvent.capacity === 'number' &&
      activeEvent.capacity > 0 &&
      rsvpAttendees.length >= activeEvent.capacity,
  );
  const visibleIds = filteredRsvpAttendees.map((a) => a.userId);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedRsvpUserIds.includes(id));

  const subtitleParts = activeEvent
    ? [
        cal?.fullDate,
        timeLabel,
        activeEvent.location,
        activeEvent.isCancelled ? 'Cancelled event' : null,
      ].filter(Boolean)
    : [];

  return (
    <AdminLayout
      title={activeEvent ? `${activeEvent.title} · RSVPs & Invites` : 'Event RSVPs & Invites'}
      description={
        activeEvent
          ? `${subtitleParts.join(' · ')} · ${rsvpAttendees.length}${activeEvent.capacity ? ` / ${activeEvent.capacity}` : ''} attending`
          : 'Inspect attendees, invite citizens or staff, export CSV rosters, and manage event RSVPs.'
      }
      breadcrumbs={[
        {label: 'Operations'},
        {label: 'Events', to: '/admin/events'},
        {label: activeEvent ? activeEvent.title : 'RSVPs & Invites'},
      ]}
      onRefresh={() => void refreshRsvpQueries()}
      isRefreshing={rsvpsQuery.isFetching}
      updatedAt={rsvpsQuery.dataUpdatedAt}
      isError={rsvpsQuery.isError}
      errorText="Could not load attendee details for this event."
      onRetry={() => void rsvpsQuery.refetch()}
      managerReadOnlyNote={
        isReadOnlyManager
          ? 'Read-only view · Revoking or adding invites requires events management permission.'
          : undefined
      }
      actions={
        <Link to="/admin/events" className={ADMIN_ROW_NEUTRAL}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span>Back to Centre Events</span>
        </Link>
      }
    >
      {!validEventId ? (
        <AdminEmptyState>
          <div className="space-y-3">
            <p>Invalid event link.</p>
            <Link to="/admin/events" className={ADMIN_ROW_NEUTRAL}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span>Back to Centre Events</span>
            </Link>
          </div>
        </AdminEmptyState>
      ) : (
        <AdminSection
          title="Attendees & Invitations"
          description={
            isReadOnlyManager
              ? 'View registered attendees and export rosters.'
              : 'Search attendees, send direct invitations, or revoke RSVPs (logged in the compliance audit log).'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportRsvpsCsv}
                disabled={filteredRsvpAttendees.length === 0}
                className={ADMIN_ROW_NEUTRAL}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
                <span>Export CSV</span>
              </button>

              {canManageEvents && activeEvent && !activeEvent.isCancelled && (
                <button
                  type="button"
                  onClick={() => setShowInvitePanel((v) => !v)}
                  disabled={isFull || !isOnline}
                  title={isFull ? 'Event has reached capacity' : undefined}
                  className={
                    showInvitePanel
                      ? ADMIN_ROW_NEUTRAL
                      : `${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                  }
                >
                  {showInvitePanel ? (
                    <X className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" aria-hidden />
                  )}
                  <span>{showInvitePanel ? 'Close invite' : 'Invite person'}</span>
                </button>
              )}
            </div>
          }
        >
          <div className="space-y-4">
            {/* Search & segment filter */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <Input
                  type="search"
                  value={rsvpSearch}
                  onChange={(e) => setRsvpSearch(e.target.value)}
                  placeholder="Search name, email, phone, ID or location"
                  className="w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>

              <div
                role="group"
                aria-label="Filter attendees"
                className="inline-flex items-center gap-0.5 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
              >
                {(
                  [
                    {id: 'all', label: 'All'},
                    {id: 'verified', label: 'Verified ID'},
                    {id: 'citizens', label: 'Citizens'},
                    {id: 'staff', label: 'Staff'},
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRsvpSegment(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${ADMIN_FOCUS_RING} ${
                      rsvpSegment === tab.id
                        ? 'bg-white text-black shadow-2xs dark:bg-neutral-900 dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Invite / add existing user panel */}
            {canManageEvents && showInvitePanel && activeEvent && !activeEvent.isCancelled && (
              <form
                onSubmit={(e) => void handleAddEventInvite(e)}
                className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    Directly invite or add an existing user
                  </span>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Blocked accounts and current attendees are excluded.
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Input
                    type="search"
                    value={inviteSearch}
                    onChange={(e) => setInviteSearch(e.target.value)}
                    placeholder="Filter people by name, email or ID"
                    className="px-3 py-1.5 text-xs"
                  />
                  <Select
                    value={inviteUserId}
                    onChange={(e) => setInviteUserId(e.target.value)}
                    className="px-3 py-1.5 text-xs"
                  >
                    <option value="">
                      {invitableUsers.length === 0
                        ? 'No eligible users found'
                        : `Select person (${invitableUsers.length})`}
                    </option>
                    {invitableUsers.map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        {u.name} · {u.email}
                        {u.role !== 'citizen' ? ` (${u.role})` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={inviteNotify}
                      onChange={(e) => setInviteNotify(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Send push &amp; email invitation notice</span>
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      !inviteUserId ||
                      isBusy(`rsvp-invite-${activeEvent.id}`) ||
                      !isOnline
                    }
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden />
                    <span>Add invite</span>
                  </Button>
                </div>
              </form>
            )}

            {/* Bulk selection bar */}
            {canManageEvents && filteredRsvpAttendees.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-y border-neutral-200/80 py-2 text-xs dark:border-neutral-800">
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedRsvpUserIds((prev) =>
                            Array.from(new Set([...prev, ...visibleIds])),
                          );
                        } else {
                          setSelectedRsvpUserIds((prev) =>
                            prev.filter((id) => !visibleIds.includes(id)),
                          );
                        }
                      }}
                      className="h-3.5 w-3.5 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Select all visible ({filteredRsvpAttendees.length})</span>
                  </label>
                  {selectedRsvpUserIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedRsvpUserIds([])}
                      className="font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                    >
                      Clear ({selectedRsvpUserIds.length})
                    </button>
                  )}
                </div>

                {selectedRsvpUserIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setRevokeDraft({
                        mode: 'bulk',
                        userIds: selectedRsvpUserIds,
                        reason: '',
                        notifyUsers: true,
                      })
                    }
                    className={ADMIN_ROW_DANGER}
                  >
                    <UserX className="h-3.5 w-3.5" aria-hidden />
                    <span>Revoke selected ({selectedRsvpUserIds.length})</span>
                  </button>
                )}
              </div>
            )}

            {/* Confirm revoke bar (single or bulk) */}
            {canManageEvents && revokeDraft && activeEvent && (
              <div
                role="region"
                aria-label="Confirm invite revocation"
                className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/70 dark:bg-red-950/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-red-900 dark:text-red-200">
                      {revokeDraft.mode === 'single' && revokeDraft.attendee
                        ? `Revoke invite for ${revokeDraft.attendee.name}?`
                        : `Revoke ${revokeDraft.userIds.length} selected event invites?`}
                    </div>
                    <p className="mt-0.5 text-[11px] text-red-800/80 dark:text-red-300/80">
                      {revokeDraft.mode === 'single' && revokeDraft.attendee
                        ? `${revokeDraft.attendee.email} will be removed from the attendee list.`
                        : 'These attendees will be removed from the event roster.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevokeDraft(null)}
                    aria-label="Cancel revocation"
                    className="rounded p-1 text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/40"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <Input
                  value={revokeDraft.reason}
                  maxLength={300}
                  onChange={(e) =>
                    setRevokeDraft((prev) =>
                      prev ? {...prev, reason: e.target.value} : null,
                    )
                  }
                  placeholder="Optional reason (recorded in audit log and notification)"
                  className="bg-white px-3 py-1.5 text-xs dark:bg-neutral-900"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-red-900 dark:text-red-200">
                    <input
                      type="checkbox"
                      checked={revokeDraft.notifyUsers}
                      onChange={(e) =>
                        setRevokeDraft((prev) =>
                          prev ? {...prev, notifyUsers: e.target.checked} : null,
                        )
                      }
                      className="h-3.5 w-3.5 rounded border-red-300 accent-red-600"
                    />
                    <span>Notify affected attendee(s) via push &amp; email</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRevokeDraft(null)}
                      className={ADMIN_ROW_NEUTRAL}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmRevoke()}
                      disabled={
                        !isOnline ||
                        isBusy(`rsvp-bulk-revoke-${activeEvent.id}`) ||
                        Boolean(
                          revokeDraft.attendee &&
                            isBusy(`rsvp-revoke-${revokeDraft.attendee.userId}`),
                        )
                      }
                      className={ADMIN_ROW_SOLID_DANGER}
                    >
                      <UserX className="h-3.5 w-3.5" aria-hidden />
                      <span>Confirm revoke</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Attendee list */}
            {rsvpsQuery.isLoading ? (
              <SkeletonList rows={5} withAvatar withAction label="Loading RSVP attendee details" />
            ) : rsvpsQuery.isError ? (
              <AdminEmptyState>
                <div className="space-y-2.5">
                  <p>Could not load attendee details for this event.</p>
                  <button
                    type="button"
                    onClick={() => void rsvpsQuery.refetch()}
                    className={ADMIN_ROW_NEUTRAL}
                  >
                    Retry
                  </button>
                </div>
              </AdminEmptyState>
            ) : filteredRsvpAttendees.length === 0 ? (
              <AdminEmptyState>
                {rsvpAttendees.length === 0
                  ? 'No citizens or staff have RSVPed to this event yet.'
                  : 'No attendees match your search or filter.'}
              </AdminEmptyState>
            ) : (
              <ul className={`divide-y divide-neutral-200/70 px-4 dark:divide-neutral-800/70 ${ADMIN_TABLE_SURFACE}`}>
                {filteredRsvpAttendees.map((att) => {
                  const isSelected = selectedRsvpUserIds.includes(att.userId);
                  const revokingThis = isBusy(`rsvp-revoke-${att.userId}`);
                  const rsvpDate = new Date(att.rsvpedAt);
                  const rsvpTimeFormatted = Number.isNaN(rsvpDate.getTime())
                    ? att.rsvpedAt
                    : rsvpDate.toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      });

                  return (
                    <li
                      key={att.rsvpId}
                      className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between ${
                        isSelected ? 'bg-red-50/40 dark:bg-red-950/15' : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {canManageEvents && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select ${att.name}`}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRsvpUserIds((prev) =>
                                  prev.includes(att.userId) ? prev : [...prev, att.userId],
                                );
                              } else {
                                setSelectedRsvpUserIds((prev) =>
                                  prev.filter((id) => id !== att.userId),
                                );
                              }
                            }}
                            className="mt-2 h-3.5 w-3.5 shrink-0 rounded border-neutral-300 accent-red-600"
                          />
                        )}
                        <UserAvatar
                          name={att.name}
                          color={att.avatarColor}
                          src={att.avatarUrl}
                          size="sm"
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className="text-sm font-bold text-black dark:text-white">
                              {att.name}
                            </span>
                            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                              {att.role === 'department' && att.departmentShortCode
                                ? `Officer · ${att.departmentShortCode}`
                                : att.role === 'admin'
                                  ? 'Primary admin'
                                  : att.role === 'manager'
                                    ? 'Manager'
                                    : 'Citizen'}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                att.nationalIdStatus === 'verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : att.nationalIdStatus === 'pending_review'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : att.nationalIdStatus === 'rejected'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {att.nationalIdStatus === 'verified' ? (
                                <CheckCircle2 className="h-3 w-3" aria-hidden />
                              ) : (
                                <Clock className="h-3 w-3" aria-hidden />
                              )}
                              <span>
                                {att.nationalIdStatus === 'verified'
                                  ? 'Verified ID'
                                  : att.nationalIdStatus === 'pending_review'
                                    ? 'ID pending'
                                    : att.nationalIdStatus === 'rejected'
                                      ? 'ID rejected'
                                      : 'ID unverified'}
                              </span>
                            </span>
                            {(att.isBlocked || att.isLocked) && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                                <ShieldAlert className="h-3 w-3" aria-hidden />
                                <span>{att.isBlocked ? 'Blocked' : 'Locked'}</span>
                              </span>
                            )}
                          </div>

                          <div className="grid gap-x-4 gap-y-1 text-xs text-neutral-600 sm:grid-cols-2 dark:text-neutral-400">
                            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                              <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                              <span className="truncate">{att.email}</span>
                            </span>
                            <span className="inline-flex min-w-0 items-center gap-1.5 font-mono tabular-nums">
                              <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                              <span>{att.phone || 'No phone on file'}</span>
                            </span>
                            <span className="inline-flex min-w-0 items-center gap-1.5 font-mono tabular-nums">
                              <IdCard className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                              <span>
                                {att.nationalId
                                  ? `${att.nationalId}${att.nationalIdKind ? ` (${att.nationalIdKind})` : ''}`
                                  : 'No ID number'}
                              </span>
                            </span>
                            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                              <span className="truncate">
                                {att.location || 'Location not set'}
                              </span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span className="font-mono tabular-nums">
                              RSVPed {rsvpTimeFormatted}
                            </span>
                            <span>
                              {att.hasFaceReference
                                ? 'Face biometric enrolled'
                                : 'No face biometric'}
                            </span>
                            {att.departmentName && <span>Dept: {att.departmentName}</span>}
                          </div>
                        </div>
                      </div>

                      {canManageEvents && (
                        <div className="flex shrink-0 items-center justify-end sm:pt-0.5">
                          <button
                            type="button"
                            disabled={revokingThis || !isOnline}
                            onClick={() =>
                              setRevokeDraft({
                                mode: 'single',
                                attendee: att,
                                userIds: [att.userId],
                                reason: '',
                                notifyUsers: true,
                              })
                            }
                            className={ADMIN_ROW_DANGER}
                          >
                            <UserX className="h-3.5 w-3.5" aria-hidden />
                            <span>{revokingThis ? 'Revoking…' : 'Revoke'}</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </AdminSection>
      )}
    </AdminLayout>
  );
};
