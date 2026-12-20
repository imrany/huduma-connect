import {useNavigate} from '@tanstack/react-router';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Inbox,
  Lock,
  MapPin,
  Palette,
  RotateCcw,
  Settings,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import React, {useMemo} from 'react';
import type {
  DepartmentOfficerItem,
  InquiryQueueLane,
  InquirySummary,
} from '../../lib/api.ts';
import type {CachedChannel} from '../../lib/offlineDb.ts';
import {Button} from '../ui/button.tsx';
import {UserAvatar} from '../ui/avatar.tsx';
import {MediaImage} from '../MediaPlaceholder.tsx';

export interface DepartmentDeskWorkbenchProps {
  channel: CachedChannel;
  currentUserId: number;
  inquiries: InquirySummary[];
  filteredInquiries: InquirySummary[];
  deskOfficers: DepartmentOfficerItem[];
  onlineUserIds: number[];
  isReadOnlyManager: boolean;
  isOnline: boolean;
  triageBusy: boolean;
  canEditDesk: boolean;
  canEditRoomRules: boolean;
  canRequestPoster: boolean;
  hasGeneralRoom?: boolean;
  activeStatusFilter: 'all' | 'open' | 'resolved';
  activeAssignFilter: 'all' | 'mine' | 'unassigned' | 'priority';
  activeLaneFilter: 'all' | InquiryQueueLane;
  onSelectCitizen: (citizenId: number) => void;
  onClaimInquiry: (citizenId: number) => void;
  onReleaseInquiry: (citizenId: number) => void;
  onUpdateStatus: (citizenId: number, status: 'open' | 'resolved') => void;
  onSetQuickFilter: (
    status: 'all' | 'open' | 'resolved',
    assign: 'all' | 'mine' | 'unassigned' | 'priority',
  ) => void;
  onResetFilters: () => void;
  onOpenRules: () => void;
  onOpenGeneral?: () => void;
  onCopyDeskLink: () => void;
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Just now';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / (60 * 60_000))}h ago`;
  return new Date(ts).toLocaleDateString([], {month: 'short', day: 'numeric'});
}

function priorityTone(priority?: string): string {
  if (priority === 'urgent') {
    return 'text-red-600 dark:text-red-400';
  }
  if (priority === 'high') {
    return 'text-amber-600 dark:text-amber-400';
  }
  return 'text-neutral-500 dark:text-neutral-400';
}

function parseAccentRgb(hex?: string | null): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [5, 150, 105];
}

export const DepartmentDeskWorkbench: React.FC<DepartmentDeskWorkbenchProps> = ({
  channel,
  currentUserId,
  inquiries,
  filteredInquiries,
  deskOfficers,
  onlineUserIds,
  isReadOnlyManager,
  isOnline,
  triageBusy,
  canEditDesk,
  canEditRoomRules,
  canRequestPoster,
  activeStatusFilter,
  activeAssignFilter,
  activeLaneFilter,
  onSelectCitizen,
  onClaimInquiry,
  onReleaseInquiry,
  onUpdateStatus,
  onSetQuickFilter,
  onResetFilters,
  onOpenRules,
  onCopyDeskLink,
}) => {
  const navigate = useNavigate();

  const stats = useMemo(() => {
    let open = 0;
    let resolved = 0;
    let unassigned = 0;
    let mine = 0;
    let others = 0;
    let urgent = 0;
    for (const inq of inquiries) {
      if (inq.status === 'resolved') resolved += 1;
      else open += 1;
      if (!inq.assignedOfficerId && inq.status !== 'resolved') unassigned += 1;
      if (inq.assignedOfficerId === currentUserId && inq.status !== 'resolved') mine += 1;
      if (
        inq.assignedOfficerId &&
        inq.assignedOfficerId !== currentUserId &&
        inq.status !== 'resolved'
      ) {
        others += 1;
      }
      if ((inq.priority === 'urgent' || inq.priority === 'high') && inq.status !== 'resolved') {
        urgent += 1;
      }
    }
    return {open, resolved, unassigned, mine, others, urgent, total: inquiries.length};
  }, [inquiries, currentUserId]);

  const onlineOfficerCount = useMemo(() => {
    const onlineSet = new Set(onlineUserIds);
    return deskOfficers.filter((o) => onlineSet.has(o.id) || o.id === currentUserId).length;
  }, [deskOfficers, onlineUserIds, currentUserId]);

  const hasCustomFilter =
    activeStatusFilter !== 'all' ||
    activeAssignFilter !== 'all' ||
    activeLaneFilter !== 'all';

  const accentHex = channel.accentColor || '#059669';
  const [accentR, accentG, accentB] = useMemo(
    () => parseAccentRgb(accentHex),
    [accentHex],
  );
  const headerGradient = `radial-gradient(ellipse 68% 120% at 100% 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.28) 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.12) 38%, rgba(${accentR}, ${accentG}, ${accentB}, 0.03) 68%, transparent 100%), linear-gradient(250deg, rgba(${accentR}, ${accentG}, ${accentB}, 0.18) 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.05) 45%, transparent 82%)`;
  const headerBorderColor = `rgba(${accentR}, ${accentG}, ${accentB}, 0.24)`;

  const actionBtnClass =
    'bg-white/85 backdrop-blur-xs hover:bg-white dark:bg-neutral-900/80 dark:hover:bg-neutral-900';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Desk Overview Header */}
      <section
        className="relative overflow-hidden rounded-xl border bg-white p-5 shadow-xs dark:bg-neutral-900 sm:p-6"
        style={{
          backgroundImage: headerGradient,
          borderColor: headerBorderColor,
        }}
      >
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white text-neutral-800 shadow-2xs dark:border-neutral-700/80 dark:bg-neutral-950 dark:text-neutral-200"
              style={{
                borderColor: `rgba(${accentR}, ${accentG}, ${accentB}, 0.22)`,
                ...(!channel.logoUrl ? {color: accentHex} : {}),
              }}
            >
              {channel.logoUrl ? (
                <MediaImage
                  src={channel.logoUrl}
                  alt={`${channel.name} logo`}
                  wrapperClassName="h-full w-full"
                  placeholderContent={<Building2 className="h-5 w-5 opacity-50" aria-hidden />}
                  fallback={<Building2 className="h-5 w-5" aria-hidden />}
                  className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                />
              ) : (
                <Building2 className="h-5 w-5" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
                  {channel.name}
                </h2>
                {channel.shortCode && (
                  <span
                    className="font-mono text-xs font-bold uppercase"
                    style={{color: accentHex}}
                  >
                    {channel.shortCode}
                  </span>
                )}
                {channel.isBlocked && (
                  <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                    Paused
                  </span>
                )}
              </div>
              {channel.description && (
                <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                  {channel.description}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                {(channel.counterNumber || channel.floorWing) && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" style={{color: accentHex}} aria-hidden />
                    <span>
                      {[channel.counterNumber, channel.floorWing].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3.5 w-3.5" aria-hidden />
                  <span>
                    {onlineOfficerCount}/{deskOfficers.length} officers online
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={actionBtnClass}
              onClick={onCopyDeskLink}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden />
              <span>Copy desk link</span>
            </Button>
            {(canEditRoomRules || Boolean(channel.rules)) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={actionBtnClass}
                onClick={onOpenRules}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden />
                <span>Desk rules</span>
              </Button>
            )}
            {canEditDesk && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={actionBtnClass}
                onClick={() => void navigate({to: '/department-settings'})}
              >
                <Settings className="h-3.5 w-3.5" aria-hidden />
                <span>Edit desk</span>
              </Button>
            )}
            {canRequestPoster && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={actionBtnClass}
                onClick={() =>
                  void navigate({
                    to: '/poster',
                    search: {type: 'department', dept: channel.slug},
                  })
                }
              >
                <Palette className="h-3.5 w-3.5" aria-hidden />
                <span>Poster</span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Queue KPI Row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'all')}
          className={`rounded-xl border p-4 text-left transition ${
            activeStatusFilter === 'open' && activeAssignFilter === 'all'
              ? 'border-red-500 bg-white shadow-xs dark:border-red-500/70 dark:bg-neutral-900'
              : 'border-neutral-200 bg-white/90 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/90 dark:hover:border-neutral-700'
          }`}
        >
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Open inquiries
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-neutral-950 tabular-nums dark:text-white">
            {stats.open}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
            {stats.others > 0
              ? `${stats.others} with other officers`
              : `${stats.total} total threads`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'unassigned')}
          className={`rounded-xl border p-4 text-left transition ${
            activeAssignFilter === 'unassigned'
              ? 'border-red-500 bg-white shadow-xs dark:border-red-500/70 dark:bg-neutral-900'
              : 'border-neutral-200 bg-white/90 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/90 dark:hover:border-neutral-700'
          }`}
        >
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Unassigned
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {stats.unassigned}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Awaiting officer pickup
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'mine')}
          className={`rounded-xl border p-4 text-left transition ${
            activeAssignFilter === 'mine'
              ? 'border-red-500 bg-white shadow-xs dark:border-red-500/70 dark:bg-neutral-900'
              : 'border-neutral-200 bg-white/90 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/90 dark:hover:border-neutral-700'
          }`}
        >
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Assigned to me
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {stats.mine}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Your active citizens
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'priority')}
          className={`rounded-xl border p-4 text-left transition ${
            activeAssignFilter === 'priority'
              ? 'border-red-500 bg-white shadow-xs dark:border-red-500/70 dark:bg-neutral-900'
              : 'border-neutral-200 bg-white/90 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/90 dark:hover:border-neutral-700'
          }`}
        >
          <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            High priority
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-red-600 tabular-nums dark:text-red-400">
            {stats.urgent}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
            {stats.resolved} resolved
          </p>
        </button>
      </section>

      {/* Citizen Inquiry Queue */}
      <section className="rounded-xl border border-neutral-200 bg-white/95 shadow-xs dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              Citizen inquiry queue
            </h3>
            <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
              {filteredInquiries.length}
            </span>
          </div>
          {hasCustomFilter && (
            <Button type="button" size="sm" variant="ghost" onClick={onResetFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              <span>Reset filters</span>
            </Button>
          )}
        </div>

        {filteredInquiries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              {inquiries.length === 0
                ? 'No citizen inquiries yet'
                : 'No inquiries match the selected filters'}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {inquiries.length === 0
                ? 'When citizens message this department desk, their private threads will appear here.'
                : 'Try resetting the status or assignment filters to view all threads.'}
            </p>
            {hasCustomFilter && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={onResetFilters}
              >
                Show all inquiries
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {filteredInquiries.map((inq) => {
              const isResolved = inq.status === 'resolved';
              const isUnassigned = !inq.assignedOfficerId;
              const isAssignedToMe = inq.assignedOfficerId === currentUserId;
              const isLockedForCaller = inq.canOpen === false;
              const isLockedByOther = isLockedForCaller && inq.accessState === 'assigned_other';
              const isLockedUnassigned = isLockedForCaller && isUnassigned;
              const canClaimRow = !isReadOnlyManager && (inq.canClaim ?? (isUnassigned && !isResolved));
              const canReleaseRow =
                !isReadOnlyManager &&
                !isLockedForCaller &&
                Boolean(inq.assignedOfficerId) &&
                (inq.canRelease ?? isAssignedToMe);
              const previewText = isLockedUnassigned
                ? 'Claim this inquiry to view messages and respond.'
                : isLockedByOther
                  ? `Locked · Currently handled by ${inq.assignedOfficerName || 'another officer'}.`
                  : inq.lastMessage || 'No messages yet';

              return (
                <div
                  key={inq.citizenId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition ${
                    isLockedByOther
                      ? 'bg-neutral-50/60 dark:bg-neutral-900/50'
                      : 'hover:bg-neutral-50/90 dark:hover:bg-neutral-800/40'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isLockedByOther}
                    onClick={() => {
                      if (isLockedForCaller) return;
                      onSelectCitizen(inq.citizenId);
                    }}
                    className={`flex min-w-0 flex-1 items-start gap-3 text-left ${
                      isLockedForCaller ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <UserAvatar
                      name={inq.citizenName}
                      color={inq.avatarColor}
                      src={inq.avatarUrl}
                      size="sm"
                      online={onlineUserIds.includes(inq.citizenId)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate text-sm font-semibold text-neutral-950 dark:text-white">
                          {inq.citizenName}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            isResolved
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {isResolved ? 'Resolved' : 'Open'}
                        </span>
                        {isLockedByOther && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3" aria-hidden />
                            <span>Locked</span>
                          </span>
                        )}
                        {inq.priority && inq.priority !== 'normal' && inq.priority !== 'low' && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-[11px] font-semibold uppercase ${priorityTone(inq.priority)}`}
                          >
                            <AlertCircle className="h-3 w-3" aria-hidden />
                            {inq.priority}
                          </span>
                        )}
                        <span className="text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                          {formatRelativeTime(inq.lastMessageAt)}
                        </span>
                      </div>
                      <p
                        className={`mt-0.5 truncate text-xs ${
                          isLockedForCaller
                            ? 'italic text-neutral-500 dark:text-neutral-400'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {previewText}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="tabular-nums">
                          {inq.messageCount} {inq.messageCount === 1 ? 'message' : 'messages'}
                        </span>
                        <span>
                          {inq.assignedOfficerName
                            ? isAssignedToMe
                              ? `Assigned to you${inq.assignedAt ? ` · ${formatRelativeTime(inq.assignedAt)}` : ''}`
                              : `Officer: ${inq.assignedOfficerName}${inq.assignedAt ? ` · ${formatRelativeTime(inq.assignedAt)}` : ''}`
                            : 'Unassigned · Claim required'}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {canClaimRow && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={triageBusy || !isOnline}
                        onClick={() => onClaimInquiry(inq.citizenId)}
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden />
                        <span>{isUnassigned ? 'Claim inquiry' : 'Take over'}</span>
                      </Button>
                    )}
                    {canReleaseRow && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={triageBusy || !isOnline}
                        onClick={() => onReleaseInquiry(inq.citizenId)}
                        title="Return inquiry to the unassigned queue"
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden />
                        <span>Release</span>
                      </Button>
                    )}
                    {!isReadOnlyManager && !isLockedForCaller && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={triageBusy || !isOnline}
                        onClick={() =>
                          onUpdateStatus(inq.citizenId, isResolved ? 'open' : 'resolved')
                        }
                      >
                        {isResolved ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                            <span>Reopen</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                            <span>Resolve</span>
                          </>
                        )}
                      </Button>
                    )}
                    {isLockedForCaller ? (
                      isLockedByOther ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          <Lock className="h-3.5 w-3.5" aria-hidden />
                          <span>Assigned</span>
                        </span>
                      ) : null
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant={canClaimRow ? 'outline' : 'default'}
                        onClick={() => onSelectCitizen(inq.citizenId)}
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />
                        <span>Open thread</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
