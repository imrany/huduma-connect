import {Link} from '@tanstack/react-router';
import {ExternalLink, Megaphone, Search} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_BTN,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminSection,
} from '../components/AdminUiPrimitives.tsx';
import {Input} from '../components/ui/input.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {
  formatAdminDateTime,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';

export const AdminBroadcastsPage: React.FC = () => {
  const {ready, canSendBroadcasts} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();

  const [logSearch, setLogSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const logs = data?.emailLogs || [];
    const q = logSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) =>
      [l.subject, l.recipientEmail, l.status, l.bodyPreview].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  }, [data?.emailLogs, logSearch]);

  if (!ready) return null;

  const generalChatroom = (data?.customChatrooms || []).find((r) => r.isGeneral);

  return (
    <AdminLayout
      title="Broadcasts & email log"
      description="Send centre-wide announcements to #general, push subscribers, and email recipients."
      breadcrumbs={[{label: 'Operations'}, {label: 'Broadcasts'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      {canSendBroadcasts && data && !generalChatroom && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:bg-amber-950/35 dark:text-amber-200">
          <span>
            No <strong className="font-semibold">#general</strong> room exists yet. Create #general
            to post announcements in-app alongside push and email delivery.
          </span>
          <Link
            to="/admin/chatrooms/new"
            search={{type: 'general'}}
            className="font-semibold text-red-600 hover:underline dark:text-red-400"
          >
            Create #general &rarr;
          </Link>
        </div>
      )}

      <AdminSection
        title="Email delivery log"
        description={
          data ? `${filteredLogs.length} email${filteredLogs.length === 1 ? '' : 's'} shown` : undefined
        }
        actions={
          canSendBroadcasts && (
            <Link
              to="/admin/broadcasts/new"
              className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span>New announcement</span>
            </Link>
          )
        }
      >
        {(data?.emailLogs || []).length > 0 && (
          <div className="py-3">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <Input
                type="search"
                aria-label="Search email log"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search recipient, subject, or status"
                className="w-full py-2 pl-8 pr-3 text-xs"
              />
            </div>
          </div>
        )}

        {!data ? (
          isLoading ? (
            <SkeletonList rows={4} withAvatar={false} withAction={false} bordered={false} label="Loading email log" />
          ) : (
            <AdminEmptyState>No data loaded.</AdminEmptyState>
          )
        ) : filteredLogs.length === 0 ? (
          <AdminEmptyState>
            {logSearch.trim() ? (
              'No emails match your search.'
            ) : (
              <div className="space-y-3">
                <p>No emails sent yet.</p>
                {canSendBroadcasts && (
                  <Link
                    to="/admin/broadcasts/new"
                    className={`${ADMIN_ROW_BTN} inline-flex border-neutral-200 bg-white text-neutral-800 hover:border-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200`}
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>New announcement</span>
                  </Link>
                )}
              </div>
            )}
          </AdminEmptyState>
        ) : (
          <ul
            className={`max-h-[540px] divide-y divide-neutral-200/60 overflow-y-auto dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}
          >
            {filteredLogs.map((log) => (
              <li key={log.id} className="px-3 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-semibold">{log.subject}</span>
                  <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {formatAdminDateTime(log.createdAt)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="break-all">To: {log.recipientEmail}</span>
                  <span
                    className={`font-semibold ${
                      /fail|error|bounce|reject/i.test(log.status)
                        ? 'text-red-600 dark:text-red-400'
                        : /sent|deliver/i.test(log.status)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {log.status}
                  </span>
                  {log.previewUrl && (
                    <a
                      href={log.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-red-600 hover:underline dark:text-red-400"
                    >
                      <span>Preview</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">
                  {log.bodyPreview}
                </p>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </AdminLayout>
  );
};
