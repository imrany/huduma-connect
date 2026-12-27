import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  CheckCheck,
  FileCheck2,
  History,
  Mail,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  Plus,
  QrCode,
  ScanFace,
  Settings,
  ShieldAlert,
  ThumbsUp,
  UserPlus,
  Users,
} from 'lucide-react';
import React, {useEffect} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_SURFACE,
  ADMIN_TABLE_SURFACE_BOTTOM,
  AdminEmptyState,
} from '../components/AdminUiPrimitives.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  formatAdminDateTime,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';

const TAB_REDIRECTS: Record<string, string> = {
  communications: '/admin/messages',
  departments: '/admin/departments',
  users: '/admin/users',
  broadcasts: '/admin/broadcasts',
  posters: '/admin/posters',
  settings: '/admin/settings',
};

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/admin-shell/admin'});
  const toast = useToast();
  const {
    ready,
    isOnline,
    canManageDepartments,
    canManageUsers,
    canManageSettings,
  } = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();

  const adminConfigQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(ready && canManageSettings && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const feedbackSummaryQuery = useQuery({
    queryKey: ['admin-inquiry-feedback-summary'],
    enabled: Boolean(ready && isOnline),
    queryFn: () => api.getAdminInquiryFeedbackSummary(),
    staleTime: 1000 * 60,
    retry: 0,
  });

  const {
    attention,
    attentionCount,
    unseenCount,
    acknowledge: acknowledgeAttention,
    isAcknowledging: isAcknowledgingAttention,
  } = useAdminAttention();

  // Preserve backward compatibility for deep links like /admin?tab=users or /admin?create=department
  useEffect(() => {
    if (!ready) return;
    if (search.create === 'department') {
      void navigate({
        to: canManageDepartments ? '/admin/departments/new' : '/admin/departments',
        replace: true,
      });
      return;
    }
    if (search.create === 'user') {
      void navigate({
        to: canManageUsers ? '/admin/users/new' : '/admin/users',
        replace: true,
      });
      return;
    }
    if (search.tab && TAB_REDIRECTS[search.tab]) {
      void navigate({to: TAB_REDIRECTS[search.tab], replace: true});
    }
  }, [ready, search.tab, search.create, canManageDepartments, canManageUsers, navigate]);

  if (!ready || search.tab || search.create) return null;

  const kpis = data?.kpis;
  const nonGeneralDepts = (data?.departments || []).filter((d) => !d.isGeneral);
  const pendingDeptsCount = nonGeneralDepts.filter((d) => d.isApproved === false).length;
  const approvedDeptsCount = nonGeneralDepts.filter((d) => d.isApproved !== false).length;
  const pendingPhoneCount = (data?.phoneChangeRequests || []).filter(
    (r) => r.status === 'pending',
  ).length;
  const pendingNidCount = (data?.nationalIdVerifications || []).filter(
    (v) => v.status === 'pending_review',
  ).length;
  const pendingExportCount = (data?.dataExportRequests || []).filter(
    (r) => r.status === 'pending',
  ).length;
  const totalVerificationQueue = pendingPhoneCount + pendingNidCount + pendingExportCount;
  const recentComms = (data?.communications || []).slice(0, 6);
  const cfg = adminConfigQuery.data;

  return (
    <AdminLayout
      title="Centre overview"
      description={`${data?.branding?.centerName || 'Huduma Centre'} · Live operations, pending queues, and platform health`}
      breadcrumbs={[{label: 'Overview'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      errorText={data ? 'Could not refresh overview metrics.' : 'Could not load admin overview.'}
      onRetry={() => void refetch()}
    >
      {attention && attention.hasAttention && (
        <section
          aria-label="Activity briefing and pending reviews"
          className="border-t border-neutral-200 pt-6 dark:border-neutral-800"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
                <ShieldAlert className="h-4 w-4" aria-hidden />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-black dark:text-white">
                  {unseenCount > 0
                    ? 'What happened & needs your attention'
                    : 'Pending items needing attention'}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Since{' '}
                  {new Date(attention.sinceAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  ·{' '}
                  <span className="font-semibold text-black tabular-nums dark:text-white">
                    {attentionCount} {attentionCount === 1 ? 'item' : 'items'}
                  </span>
                </p>
              </div>
            </div>
            {unseenCount > 0 && (
              <button
                type="button"
                disabled={isAcknowledgingAttention}
                onClick={() => {
                  void acknowledgeAttention()
                    .then(() => toast.success('Recent activity marked as reviewed.'))
                    .catch((err) =>
                      toast.error(
                        err instanceof Error ? err.message : 'Failed to update briefing.',
                      ),
                    );
                }}
                className={ADMIN_ROW_NEUTRAL}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>
                  {isAcknowledgingAttention ? 'Saving…' : 'Mark updates reviewed'}
                </span>
              </button>
            )}
          </div>

          <div className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
            {attention.counts.pendingDepartments > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-black dark:text-white">
                    <span className="tabular-nums">{attention.counts.pendingDepartments}</span>{' '}
                    {attention.counts.pendingDepartments === 1
                      ? 'department awaiting approval'
                      : 'departments awaiting approval'}
                  </span>
                  {attention.pendingDepartmentItems.length > 0 && (
                    <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                      {attention.pendingDepartmentItems
                        .slice(0, 3)
                        .map((d) => `${d.name} (${d.shortCode})`)
                        .join(', ')}
                    </span>
                  )}
                </div>
                <Link to="/admin/departments" className={ADMIN_ROW_NEUTRAL}>
                  <span>Review desks</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            {attention.counts.newMembers > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  <UserPlus className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <span className="font-semibold text-black dark:text-white">
                      <span className="tabular-nums">{attention.counts.newMembers}</span>{' '}
                      {attention.counts.newMembers === 1
                        ? 'new member joined'
                        : 'new members joined'}
                    </span>
                    {attention.newMemberItems.length > 0 && (
                      <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                        {attention.newMemberItems
                          .slice(0, 4)
                          .map((m) => m.name)
                          .join(', ')}
                      </span>
                    )}
                  </div>
                </div>
                <Link to="/admin/users" className={ADMIN_ROW_NEUTRAL}>
                  <span>View directory</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            {(attention.counts.pendingNationalIdVerifications > 0 ||
              attention.counts.pendingPhoneChanges > 0 ||
              attention.counts.pendingDataExports > 0 ||
              attention.counts.lockedUsers > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div className="min-w-0 text-neutral-700 dark:text-neutral-300">
                  <span className="font-semibold text-black dark:text-white">
                    Verifications &amp; account queues:
                  </span>{' '}
                  {[
                    attention.counts.pendingNationalIdVerifications > 0
                      ? `${attention.counts.pendingNationalIdVerifications} National ID review`
                      : '',
                    attention.counts.pendingPhoneChanges > 0
                      ? `${attention.counts.pendingPhoneChanges} phone change`
                      : '',
                    attention.counts.pendingDataExports > 0
                      ? `${attention.counts.pendingDataExports} data export`
                      : '',
                    attention.counts.lockedUsers > 0
                      ? `${attention.counts.lockedUsers} locked account`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                <Link
                  to={
                    attention.counts.lockedUsers > 0 &&
                    attention.counts.pendingNationalIdVerifications === 0 &&
                    attention.counts.pendingPhoneChanges === 0 &&
                    attention.counts.pendingDataExports === 0
                      ? '/admin/users'
                      : '/admin/verifications'
                  }
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <span>Open queue</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            {attention.counts.recentSecurityEvents > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div className="min-w-0 text-neutral-700 dark:text-neutral-300">
                  <span className="font-semibold text-black dark:text-white">
                    <span className="tabular-nums">{attention.counts.recentSecurityEvents}</span>{' '}
                    security &amp; compliance{' '}
                    {attention.counts.recentSecurityEvents === 1 ? 'event' : 'events'}:
                  </span>{' '}
                  {attention.recentHighlights
                    .filter(
                      (h) =>
                        h.action !== 'department_registered' && h.action !== 'citizen_registered',
                    )
                    .slice(0, 2)
                    .map((h) => h.summary)
                    .join(' · ')}
                </div>
                <Link to="/admin/audit-log" className={ADMIN_ROW_NEUTRAL}>
                  <span>Inspect audit trail</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Key metrics strip */}
      <dl className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 ${ADMIN_TABLE_SURFACE}`}>
        {[
          {label: 'Messages', value: kpis?.totalMessages, to: '/admin/messages'},
          {label: 'Open inquiries', value: kpis?.openInquiries, to: '/admin/messages'},
          {label: 'Resolved', value: kpis?.resolvedInquiries, to: '/admin/messages'},
          {label: 'Users', value: kpis?.totalUsers, to: '/admin/users'},
          {label: 'Emails sent', value: kpis?.emailsSent, to: '/admin/broadcasts'},
          {label: 'Push subscribers', value: kpis?.pushSubscribers, to: '/admin/settings/delivery'},
        ].map((stat, idx) => (
          <Link
            key={stat.label}
            to={stat.to}
            className={`group block border-neutral-200/60 px-3 py-4 transition hover:bg-white/45 dark:border-neutral-800/60 dark:hover:bg-neutral-900/45 ${
              idx % 2 === 1 ? 'border-l sm:border-l-0' : ''
            } ${idx % 3 !== 0 ? 'sm:border-l lg:border-l-0' : ''} ${
              idx > 0 ? 'lg:border-l' : ''
            } ${idx >= 2 ? 'border-t sm:border-t-0' : ''} ${
              idx >= 3 ? 'sm:border-t lg:border-t-0' : ''
            }`}
          >
            <dt className="text-xs font-medium text-neutral-500 group-hover:text-neutral-800 dark:text-neutral-400 dark:group-hover:text-neutral-200">
              {stat.label}
            </dt>
            <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
              {stat.value?.toLocaleString() ?? '—'}
            </dd>
          </Link>
        ))}
      </dl>

      {/* Main two-column operational overview */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Recent communications */}
        <section className="lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
            <div>
              <h2 className="font-display text-base font-semibold text-black dark:text-white">
                Recent communications
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Latest citizen inquiries and lobby activity across rooms
              </p>
            </div>
            <Link
              to="/admin/messages"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!data ? (
            isLoading ? (
              <SkeletonList rows={4} withAvatar={false} withAction={false} label="Loading recent activity" />
            ) : (
              <AdminEmptyState>No activity loaded.</AdminEmptyState>
            )
          ) : recentComms.length === 0 ? (
            <AdminEmptyState>No messages recorded yet.</AdminEmptyState>
          ) : (
            <ul className={`divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {recentComms.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-3 px-3 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-neutral-950 dark:text-white">
                        {row.sendAsDepartment && row.senderDepartmentName
                          ? row.senderDepartmentName
                          : row.senderName}
                      </span>
                      <span className="text-neutral-400">in</span>
                      <Link
                        to="/channels/$channelId"
                        params={{channelId: row.channelSlug}}
                        className="font-semibold text-red-600 hover:underline dark:text-red-400"
                      >
                        {row.isGeneral ? '#general' : row.channelName}
                      </Link>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-neutral-600 dark:text-neutral-400">
                      {row.content || (row.attachmentName ? `Attachment: ${row.attachmentName}` : '—')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tabular-nums text-neutral-500 dark:text-neutral-400">
                      {formatAdminDateTime(row.createdAt)}
                    </div>
                    {!row.isGeneral && (
                      <span
                        className={`mt-0.5 inline-block font-semibold ${
                          row.status === 'resolved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {row.status === 'resolved' ? 'Resolved' : 'Open'}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Queues & platform status */}
        <div className="space-y-8 lg:col-span-5">
          <section>
            <h2 className="border-b border-neutral-200 pb-3 font-display text-base font-semibold text-black dark:border-neutral-800 dark:text-white">
              Workspace &amp; queues
            </h2>
            <ul className={`divide-y divide-neutral-200/60 text-xs dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {[
                {
                  icon: Building2,
                  label: 'Service desks',
                  detail: `${approvedDeptsCount} active${pendingDeptsCount > 0 ? ` · ${pendingDeptsCount} pending` : ''}`,
                  to: '/admin/departments',
                  highlight: pendingDeptsCount > 0,
                },
                {
                  icon: FileCheck2,
                  label: 'Verifications & DPA requests',
                  detail:
                    totalVerificationQueue > 0
                      ? `${totalVerificationQueue} pending review`
                      : 'All queues clear',
                  to: '/admin/verifications',
                  highlight: totalVerificationQueue > 0,
                },
                {
                  icon: MessagesSquare,
                  label: 'Centre chatrooms',
                  detail: `${kpis?.totalCustomChatrooms ?? (data?.customChatrooms?.length || 0)} rooms`,
                  to: '/admin/chatrooms',
                },
                {
                  icon: CalendarDays,
                  label: 'Centre events',
                  detail: `${kpis?.totalEvents ?? 0} scheduled`,
                  to: '/admin/events',
                },
                {
                  icon: Users,
                  label: 'Users directory',
                  detail: `${kpis?.totalUsers ?? (data?.users?.length || 0)} accounts`,
                  to: '/admin/users',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="flex items-center justify-between gap-3 px-3 py-3 transition hover:text-red-600 dark:hover:text-red-400"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                        <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 tabular-nums ${
                          item.highlight
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {item.detail}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="border-b border-neutral-200 pb-3 font-display text-base font-semibold text-black dark:border-neutral-800 dark:text-white">
              Quick actions &amp; settings
            </h2>
            <ul className={`divide-y divide-neutral-200/60 text-xs dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              <li>
                <Link
                  to="/admin/broadcasts/new"
                  className="flex items-center justify-between px-3 py-2.5 font-medium text-neutral-800 transition hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400"
                >
                  <span className="flex items-center gap-2">
                    <Megaphone className="h-3.5 w-3.5 text-red-600" aria-hidden />
                    <span>Send broadcast</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                </Link>
              </li>
              <li>
                <Link
                  to="/admin/posters"
                  className="flex items-center justify-between px-3 py-2.5 font-medium text-neutral-800 transition hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400"
                >
                  <span className="flex items-center gap-2">
                    <QrCode className="h-3.5 w-3.5 text-red-600" aria-hidden />
                    <span>QR posters</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                </Link>
              </li>
              {canManageDepartments && (
                <li>
                  <Link
                    to="/admin/departments/new"
                    className="flex items-center justify-between px-3 py-2.5 font-medium text-neutral-800 transition hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400"
                  >
                    <span className="flex items-center gap-2">
                      <Plus className="h-3.5 w-3.5 text-red-600" aria-hidden />
                      <span>Add service desk</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                  </Link>
                </li>
              )}
              <li>
                <Link
                  to="/admin/users/new"
                  className="flex items-center justify-between px-3 py-2.5 font-medium text-neutral-800 transition hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400"
                >
                  <span className="flex items-center gap-2">
                    <UserPlus className="h-3.5 w-3.5 text-red-600" aria-hidden />
                    <span>Create account</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                </Link>
              </li>
              <li>
                <Link
                  to="/admin/audit-log"
                  className="flex items-center justify-between px-3 py-2.5 font-medium text-neutral-800 transition hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400"
                >
                  <span className="flex items-center gap-2">
                    <History className="h-3.5 w-3.5 text-red-600" aria-hidden />
                    <span>Audit trail</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                </Link>
              </li>
            </ul>

            {cfg && (
              <dl className={`divide-y divide-neutral-200/60 text-xs dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE_BOTTOM}`}>
                <Link
                  to="/admin/settings"
                  className="flex items-center justify-between px-3 py-2.5 hover:text-red-600 dark:hover:text-red-400"
                >
                  <dt className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                    <Settings className="h-3.5 w-3.5" aria-hidden />
                    <span>Desk sign-up</span>
                  </dt>
                  <dd className="font-semibold capitalize text-neutral-950 dark:text-white">
                    {data?.departmentSignupMode || 'open'}
                  </dd>
                </Link>
                <Link
                  to="/admin/settings/delivery"
                  className="flex items-center justify-between px-3 py-2.5 hover:text-red-600 dark:hover:text-red-400"
                >
                  <dt className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                    <Mail className="h-3.5 w-3.5" aria-hidden />
                    <span>SMTP / Email</span>
                  </dt>
                  <dd className="font-semibold text-neutral-950 dark:text-white">
                    {cfg.emailSupported ? 'Ready' : 'Not configured'}
                  </dd>
                </Link>
                <Link
                  to="/admin/settings/delivery"
                  className="flex items-center justify-between px-3 py-2.5 hover:text-red-600 dark:hover:text-red-400"
                >
                  <dt className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                    <Bell className="h-3.5 w-3.5" aria-hidden />
                    <span>Browser push</span>
                  </dt>
                  <dd className="font-semibold text-neutral-950 dark:text-white">
                    {cfg.webpushSupported ? 'Active' : 'Off'}
                  </dd>
                </Link>
                <Link
                  to="/admin/settings/privacy"
                  className="flex items-center justify-between px-3 py-2.5 hover:text-red-600 dark:hover:text-red-400"
                >
                  <dt className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                    <ScanFace className="h-3.5 w-3.5" aria-hidden />
                    <span>Face checks</span>
                  </dt>
                  <dd className="font-semibold text-neutral-950 dark:text-white">
                    {(cfg.faceVerificationMode ?? 'auto') === 'auto'
                      ? 'Automated'
                      : 'Manual review'}
                  </dd>
                </Link>
              </dl>
            )}
          </section>
        </div>

        {feedbackSummaryQuery.data && (
          <section
            aria-label="Citizen satisfaction feedback"
            className="mt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ThumbsUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Citizen satisfaction
                </h2>
              </div>
              {feedbackSummaryQuery.data.totalCount > 0 ? (
                <div className="flex items-center gap-2 text-xs text-neutral-600 tabular-nums dark:text-neutral-400">
                  <span className="font-semibold text-black dark:text-white">
                    {feedbackSummaryQuery.data.satisfactionRate}% helpful
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{feedbackSummaryQuery.data.helpfulCount} helpful</span>
                  <span aria-hidden="true">·</span>
                  <span>{feedbackSummaryQuery.data.needsHelpCount} needs help</span>
                </div>
              ) : (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  No ratings yet
                </span>
              )}
            </div>

            {feedbackSummaryQuery.data.recent.length > 0 ? (
              <ul className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
                {feedbackSummaryQuery.data.recent.map((entry) => (
                  <li key={entry.id} className="px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span
                        className={`font-semibold ${
                          entry.rating === 'helpful'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {entry.rating === 'helpful' ? 'Helpful' : 'Needs more help'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">
                        {entry.departmentName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatAdminDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                      {entry.comment}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                Feedback appears here automatically after citizens rate resolved department inquiries.
              </p>
            )}
          </section>
        )}
      </div>
    </AdminLayout>
  );
};