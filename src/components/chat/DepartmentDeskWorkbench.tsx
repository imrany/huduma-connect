import {Link} from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Inbox,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  RotateCcw,
  ScanFace,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';
import React, {useState} from 'react';
import {DepartmentIcon} from '../DepartmentIcon.tsx';
import {MediaImage} from '../MediaPlaceholder.tsx';
import {UserAvatar} from '../ui/avatar.tsx';
import {Button} from '../ui/button.tsx';
import type {
  DepartmentOfficerItem,
  InquiryPriority,
  InquiryQueueLane,
  InquirySummary,
  TicketStatus,
} from '../../lib/api.ts';
import type {CachedChannel} from '../../lib/offlineDb.ts';

const PRIORITY_LABELS: Record<InquiryPriority, string> = {
  urgent: 'Urgent',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

const PRIORITY_TEXT_CLASS: Record<InquiryPriority, string> = {
  urgent: 'text-red-600 dark:text-red-400 font-semibold',
  high: 'text-amber-700 dark:text-amber-400 font-semibold',
  normal: 'text-neutral-600 dark:text-neutral-400',
  low: 'text-neutral-500 dark:text-neutral-500',
};

const LANE_LABELS: Record<InquiryQueueLane, string> = {
  intake: 'Intake',
  triage: 'Triage',
  processing: 'Processing',
  ready_collection: 'Ready for pickup',
  escalated: 'Escalated',
};

const TICKET_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_citizen: 'Waiting on citizen',
  escalated: 'Escalated',
  resolved: 'Resolved',
};

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString([], {month: 'short', day: 'numeric'});
}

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
  hasGeneralRoom: boolean;
  activeStatusFilter: 'all' | 'open' | 'resolved';
  activeAssignFilter: 'all' | 'mine' | 'unassigned' | 'priority';
  activeLaneFilter: 'all' | InquiryQueueLane;
  onSelectCitizen: (citizenId: number) => void;
  onClaimInquiry: (citizenId: number) => void;
  onUpdateStatus: (citizenId: number, status: 'open' | 'resolved') => void;
  onSetQuickFilter: (
    status: 'all' | 'open' | 'resolved',
    assign: 'all' | 'mine' | 'unassigned' | 'priority',
  ) => void;
  onResetFilters: () => void;
  onOpenRules: () => void;
  onOpenGeneral: () => void;
  onCopyDeskLink: () => void;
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
  hasGeneralRoom,
  activeStatusFilter,
  activeAssignFilter,
  activeLaneFilter,
  onSelectCitizen,
  onClaimInquiry,
  onUpdateStatus,
  onSetQuickFilter,
  onResetFilters,
  onOpenRules,
  onOpenGeneral,
  onCopyDeskLink,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const accent = /^#[0-9a-fA-F]{6}$/.test(channel.accentColor || '')
    ? channel.accentColor
    : '#DC2626';

  const openCount = inquiries.filter((i) => i.status !== 'resolved').length;
  const resolvedCount = inquiries.filter((i) => i.status === 'resolved').length;
  const urgentCount = inquiries.filter(
    (i) =>
      i.status !== 'resolved' &&
      (i.priority === 'urgent' || i.priority === 'high' || i.ticketStatus === 'escalated'),
  ).length;
  const assignedToMeCount = inquiries.filter(
    (i) => i.status !== 'resolved' && i.assignedOfficerId === currentUserId,
  ).length;

  const onlineSet = new Set(onlineUserIds);

  const counterLocation = [channel.counterNumber, channel.floorWing]
    .filter((v) => Boolean(v && v.trim()))
    .join(' · ');

  const serviceLines = (channel.servicesOffered || '')
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

  const handleCopy = () => {
    onCopyDeskLink();
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      {/* 1. Service Desk Identity & Controls */}
      <section className="rounded-2xl border border-neutral-200/85 bg-white/85 p-5 backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/80 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
              style={
                !channel.logoUrl
                  ? {backgroundColor: accent, color: '#FFFFFF', borderColor: accent}
                  : undefined
              }
            >
              {channel.logoUrl ? (
                <MediaImage
                  src={channel.logoUrl}
                  alt={channel.name}
                  wrapperClassName="h-full w-full"
                  placeholderContent={
                    <DepartmentIcon name={channel.iconName} className="h-6 w-6 opacity-50" />
                  }
                  fallback={<DepartmentIcon name={channel.iconName} className="h-7 w-7" />}
                  className="h-full w-full object-cover"
                />
              ) : (
                <DepartmentIcon name={channel.iconName} className="h-7 w-7" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <h2 className="font-display text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl">
                  {channel.name}
                </h2>
                <span
                  className="font-mono text-xs font-bold uppercase tracking-wider"
                  style={{color: accent}}
                >
                  {channel.shortCode}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                <span
                  className={
                    channel.isBlocked
                      ? 'font-semibold text-red-600 dark:text-red-400'
                      : 'font-semibold text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {channel.isBlocked ? 'Paused desk' : 'Active service desk'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {channel.requiresFaceVerification
                    ? 'Face verification required'
                    : 'Face verification optional'}
                </span>
                {counterLocation && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{counterLocation}</span>
                  </>
                )}
                {channel.serviceHours?.trim() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{channel.serviceHours.trim()}</span>
                  </>
                )}
              </div>

              {channel.description?.trim() && (
                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {channel.description.trim()}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopy}
              className="whitespace-nowrap shrink-0"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedLink ? 'Link copied' : 'Copy desk link'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenRules}
              className="whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Rules &amp; info</span>
            </Button>

            {canEditRoomRules && (
              <Link
                to="/channels/$channelId/rules"
                params={{channelId: channel.slug}}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit rules</span>
              </Link>
            )}

            {canEditDesk && (
              <Link
                to="/department-settings"
                search={{dept: channel.slug}}
                style={{backgroundColor: accent, borderColor: accent}}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 text-xs font-semibold text-white transition hover:opacity-90"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Desk settings</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* 2. 4-Column Queue Summary Strip (interactive filter selectors) */}
      <section
        aria-label="Queue summary"
        className="grid grid-cols-2 divide-y divide-neutral-200/80 overflow-hidden rounded-2xl border border-neutral-200/85 bg-white/85 backdrop-blur-md dark:divide-neutral-800 dark:border-neutral-800/90 dark:bg-neutral-900/80 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'all')}
          className={`flex flex-col items-start px-4 py-3.5 text-left transition hover:bg-neutral-100/70 dark:hover:bg-neutral-800/50 ${
            activeStatusFilter === 'open' && activeAssignFilter === 'all'
              ? 'bg-neutral-100/90 dark:bg-neutral-800/75'
              : ''
          }`}
        >
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Open queue
          </span>
          <span className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
            {openCount}
          </span>
          <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            Active citizen threads
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'priority')}
          className={`flex flex-col items-start px-4 py-3.5 text-left transition hover:bg-neutral-100/70 dark:hover:bg-neutral-800/50 ${
            activeAssignFilter === 'priority'
              ? 'bg-neutral-100/90 dark:bg-neutral-800/75'
              : ''
          }`}
        >
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            High priority
          </span>
          <span
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              urgentCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-black dark:text-white'
            }`}
          >
            {urgentCount}
          </span>
          <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            Urgent or escalated
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('open', 'mine')}
          className={`flex flex-col items-start px-4 py-3.5 text-left transition hover:bg-neutral-100/70 dark:hover:bg-neutral-800/50 ${
            activeAssignFilter === 'mine'
              ? 'bg-neutral-100/90 dark:bg-neutral-800/75'
              : ''
          }`}
        >
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Assigned to you
          </span>
          <span className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
            {assignedToMeCount}
          </span>
          <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            Your open cases
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSetQuickFilter('resolved', 'all')}
          className={`flex flex-col items-start px-4 py-3.5 text-left transition hover:bg-neutral-100/70 dark:hover:bg-neutral-800/50 ${
            activeStatusFilter === 'resolved'
              ? 'bg-neutral-100/90 dark:bg-neutral-800/75'
              : ''
          }`}
        >
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Resolved
          </span>
          <span className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {resolvedCount}
          </span>
          <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            Completed inquiries
          </span>
        </button>
      </section>

      {/* 3. Main Content: Active Inquiry Queue OR Desk Readiness & Staff Overview */}
      {inquiries.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-neutral-200/85 bg-white/85 backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/80">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/80 px-5 py-3.5 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
              <h3 className="font-display text-sm font-bold text-black dark:text-white">
                Citizen Inquiry Queue
              </h3>
              <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {filteredInquiries.length} of {inquiries.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-100/80 p-0.5 dark:border-neutral-800 dark:bg-neutral-950/70">
              {(
                [
                  {id: 'all', label: 'All', status: 'all', assign: 'all'},
                  {id: 'open', label: 'Open', status: 'open', assign: 'all'},
                  {id: 'mine', label: 'Mine', status: 'open', assign: 'mine'},
                  {id: 'unassigned', label: 'Unassigned', status: 'open', assign: 'unassigned'},
                  {id: 'priority', label: 'Urgent', status: 'open', assign: 'priority'},
                  {id: 'resolved', label: 'Resolved', status: 'resolved', assign: 'all'},
                ] as const
              ).map((tab) => {
                const isActive =
                  activeStatusFilter === tab.status &&
                  activeAssignFilter === tab.assign &&
                  activeLaneFilter === 'all';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSetQuickFilter(tab.status, tab.assign)}
                    className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      isActive
                        ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredInquiries.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                No citizen inquiries match the current filter.
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Clear your search or queue filters to see all {inquiries.length} citizen conversations.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onResetFilters}
                className="mt-4"
              >
                Reset queue filters
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-200/75 dark:divide-neutral-800/80">
              {filteredInquiries.map((inq) => {
                const resolved = inq.status === 'resolved';
                const priority = inq.priority || 'normal';
                const lane = inq.queueLane || 'intake';
                const ticketState = inq.ticketStatus || inq.status;
                const isAssignedToMe = Boolean(
                  inq.assignedOfficerId && inq.assignedOfficerId === currentUserId,
                );
                const isUnassigned = !inq.assignedOfficerId;
                return (
                  <li
                    key={inq.citizenId}
                    className="flex flex-col gap-3 px-5 py-3.5 transition hover:bg-neutral-50/90 dark:hover:bg-neutral-800/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCitizen(inq.citizenId)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <UserAvatar
                        name={inq.citizenName}
                        color={inq.avatarColor}
                        src={inq.avatarUrl}
                        size="md"
                        online={onlineSet.has(inq.citizenId)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-sm font-semibold text-black dark:text-white">
                            {inq.citizenName}
                          </span>
                          <span className="text-xs text-neutral-400" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs ${
                              resolved
                                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                : 'font-medium text-neutral-700 dark:text-neutral-300'
                            }`}
                          >
                            {TICKET_LABELS[ticketState]}
                          </span>
                          {priority !== 'normal' && (
                            <>
                              <span className="text-xs text-neutral-400" aria-hidden="true">
                                ·
                              </span>
                              <span className={`text-xs ${PRIORITY_TEXT_CLASS[priority]}`}>
                                {PRIORITY_LABELS[priority]}
                              </span>
                            </>
                          )}
                          {lane !== 'intake' && (
                            <>
                              <span className="text-xs text-neutral-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                {LANE_LABELS[lane]}
                              </span>
                            </>
                          )}
                          <span className="text-xs text-neutral-400" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs ${
                              isAssignedToMe
                                ? 'font-semibold text-black dark:text-white'
                                : isUnassigned
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {isAssignedToMe
                              ? 'Assigned to you'
                              : inq.assignedOfficerName
                                ? `Officer: ${inq.assignedOfficerName}`
                                : 'Unassigned'}
                          </span>
                        </div>

                        <p className="mt-1 truncate text-xs text-neutral-600 dark:text-neutral-400">
                          {inq.lastMessage || 'Attachment or inquiry update'}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center justify-between gap-2 pl-12 sm:justify-end sm:pl-0">
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        {formatRelativeTime(inq.lastMessageAt)} · {inq.messageCount}{' '}
                        {inq.messageCount === 1 ? 'msg' : 'msgs'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {!isReadOnlyManager && isUnassigned && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={triageBusy || !isOnline}
                            onClick={() => onClaimInquiry(inq.citizenId)}
                            className="h-8 whitespace-nowrap shrink-0 px-2.5 text-xs"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Claim</span>
                          </Button>
                        )}
                        {!isReadOnlyManager && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={!isOnline}
                            onClick={() =>
                              onUpdateStatus(inq.citizenId, resolved ? 'open' : 'resolved')
                            }
                            title={resolved ? 'Reopen inquiry' : 'Mark inquiry resolved'}
                            className="h-8 whitespace-nowrap shrink-0 px-2.5 text-xs text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                          >
                            {resolved ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span className="hidden md:inline">Reopen</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span className="hidden md:inline">Resolve</span>
                              </>
                            )}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onSelectCitizen(inq.citizenId)}
                          style={{backgroundColor: accent, borderColor: accent}}
                          className="h-8 whitespace-nowrap shrink-0 px-3 text-xs text-white hover:opacity-90"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          {/* Column 1: Citizen Intake & Desk Readiness */}
          <section className="flex flex-col justify-between rounded-2xl border border-neutral-200/85 bg-white/85 p-5 backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/80 sm:p-6">
            <div>
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
                <h3 className="font-display text-sm font-bold text-black dark:text-white">
                  Citizen Intake &amp; Desk Readiness
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                No citizen has opened an inquiry with {channel.name} yet. New private citizen threads
                appear automatically here and in your left queue as soon as someone messages your desk
                or clicks your department link.
              </p>

              <dl className="mt-4 divide-y divide-neutral-200/75 border-t border-neutral-200/75 text-xs dark:divide-neutral-800 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Counter &amp; wing</span>
                  </dt>
                  <dd className="text-right font-medium text-black dark:text-white">
                    {counterLocation || 'Not configured'}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Service hours</span>
                  </dt>
                  <dd className="text-right font-medium text-black dark:text-white">
                    {channel.serviceHours?.trim() || 'Not configured'}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
                    <ScanFace className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Identity gate</span>
                  </dt>
                  <dd className="text-right font-medium text-black dark:text-white">
                    {channel.requiresFaceVerification
                      ? 'Live face check required'
                      : 'Optional (request per thread)'}
                  </dd>
                </div>

                <div className="py-2.5">
                  <dt className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
                    <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Services &amp; requirements</span>
                  </dt>
                  <dd className="mt-1.5 text-neutral-700 dark:text-neutral-300">
                    {serviceLines.length > 0 ? (
                      <ul className="space-y-1">
                        {serviceLines.slice(0, 5).map((item, idx) => (
                          <li key={`${idx}-${item}`} className="flex items-start gap-1.5">
                            <span className="text-neutral-400" aria-hidden="true">
                              ·
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                        {serviceLines.length > 5 && (
                          <li className="text-[11px] text-neutral-500">
                            +{serviceLines.length - 5} more in Rules &amp; info
                          </li>
                        )}
                      </ul>
                    ) : (
                      <span className="text-neutral-500 dark:text-neutral-400">
                        No checklist added yet. Add services offered and required documents in Desk
                        settings.
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-neutral-200/75 pt-4 dark:border-neutral-800">
              {canEditDesk && (
                <Link
                  to="/department-settings"
                  search={{dept: channel.slug}}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-neutral-50 px-3 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Update counter &amp; services</span>
                </Link>
              )}
              {canRequestPoster && (
                <Link
                  to="/poster"
                  search={{type: 'department', dept: channel.slug}}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-neutral-50 px-3 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Poster studio</span>
                </Link>
              )}
              {hasGeneralRoom && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={onOpenGeneral}
                  className="h-8 whitespace-nowrap shrink-0 text-xs"
                >
                  <span>Open #general reception</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </section>

          {/* Column 2: Assigned Staff & Desk Contact */}
          <section className="flex flex-col justify-between rounded-2xl border border-neutral-200/85 bg-white/85 p-5 backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/80 sm:p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
                  <h3 className="font-display text-sm font-bold text-black dark:text-white">
                    Desk Staff &amp; Contact
                  </h3>
                </div>
                <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                  {deskOfficers.length} {deskOfficers.length === 1 ? 'person' : 'people'}
                </span>
              </div>

              {deskOfficers.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  No department officers are assigned to {channel.name} yet. Administrators or
                  approved officers can add desk managers from Desk settings.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-neutral-200/75 border-t border-neutral-200/75 dark:divide-neutral-800 dark:border-neutral-800">
                  {deskOfficers.map((officer) => {
                    const isOnlineNow = onlineSet.has(officer.id) || officer.id === currentUserId;
                    const roleText =
                      officer.role === 'admin'
                        ? 'Admin'
                        : officer.role === 'manager'
                          ? 'Manager'
                          : 'Dept Officer';
                    return (
                      <li key={officer.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={officer.name}
                            color={officer.avatarColor}
                            src={officer.avatarUrl}
                            size="sm"
                            online={isOnlineNow}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-black dark:text-white">
                              {officer.name}
                              {officer.id === currentUserId ? ' (you)' : ''}
                            </p>
                            <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                              {roleText} · {officer.email}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-[11px] font-medium ${
                            isOnlineNow
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {isOnlineNow ? 'Online' : 'Offline'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {(channel.companyPhone || channel.companyEmail || channel.officeLocation) && (
              <div className="mt-5 space-y-1.5 border-t border-neutral-200/75 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                {channel.officeLocation && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{channel.officeLocation}</span>
                  </div>
                )}
                {channel.companyPhone && (
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{channel.companyPhone}</span>
                  </div>
                )}
                {channel.companyEmail && (
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{channel.companyEmail}</span>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
