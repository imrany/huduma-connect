import {useNavigate} from '@tanstack/react-router';
import {ExternalLink, Search} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {AdminEmptyState, AdminField, AdminSection} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {
  formatAdminDateTime,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';

export const AdminBroadcastsPage: React.FC = () => {
  const navigate = useNavigate();
  const {ready, isOnline, emailSupported, canSendBroadcasts} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const [broadcast, setBroadcast] = useState({title: '', content: '', sendEmail: true});
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);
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

  const editBroadcast = (patch: Partial<typeof broadcast>) => {
    setBroadcast((prev) => ({...prev, ...patch}));
    setConfirmBroadcast(false);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmBroadcast) {
      setConfirmBroadcast(true);
      return;
    }
    await runAction(
      'broadcast',
      async () => {
        const res = await api.broadcastAnnouncement({
          ...broadcast,
          sendEmail: emailSupported && broadcast.sendEmail,
        });
        setBroadcast({title: '', content: '', sendEmail: true});
        setConfirmBroadcast(false);
        await refreshAll();
        return res.message
          ? `Posted to #general. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`
          : `Announcement sent. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`;
      },
      'Broadcast failed',
    );
  };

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
      <div className="grid items-start gap-8 lg:grid-cols-12">
        {canSendBroadcasts && (
          <AdminSection
            title="New announcement"
            description={
              generalChatroom
                ? 'Posts to #general and sends push or email notifications.'
                : 'Sends push or email notifications. Create #general under Chatrooms to post announcements in-app.'
            }
            className="rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] lg:col-span-5 dark:border-neutral-800 dark:bg-neutral-900/75"
          >
            <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-4 pt-4">
              {!generalChatroom && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <span>
                    No <strong className="font-semibold">#general</strong> room exists yet.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void navigate({
                        to: '/admin/chatrooms',
                        search: {create: 'general'},
                      })
                    }
                    className="font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    Create #general &rarr;
                  </button>
                </div>
              )}

              <AdminField label="Title">
                <Input
                  required
                  value={broadcast.title}
                  onChange={(e) => editBroadcast({title: e.target.value})}
                  className="w-full px-3 py-2 text-sm"
                />
              </AdminField>

              <AdminField label="Message">
                <Textarea
                  rows={5}
                  required
                  value={broadcast.content}
                  onChange={(e) => editBroadcast({content: e.target.value})}
                  placeholder="Service update, branch hours or official notice"
                  className="w-full px-3 py-2 text-sm"
                />
              </AdminField>

              <div className="space-y-1">
                <label
                  className={`flex items-center gap-2 text-sm ${
                    emailSupported
                      ? 'text-neutral-700 dark:text-neutral-300'
                      : 'cursor-not-allowed text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!emailSupported}
                    checked={emailSupported && broadcast.sendEmail}
                    onChange={(e) => editBroadcast({sendEmail: e.target.checked})}
                    className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                  />
                  <span>Also send by email</span>
                </label>
                {!emailSupported && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Email delivery is off because SMTP is not configured in Email &amp; alerts settings.
                  </p>
                )}
              </div>

              {confirmBroadcast && (
                <p
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  This goes out to users immediately
                  {emailSupported && broadcast.sendEmail ? ', including by email' : ''}. Send it?
                </p>
              )}

              <div className="flex gap-2">
                {confirmBroadcast && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmBroadcast(false)}
                    disabled={isBusy('broadcast')}
                  >
                    Cancel
                  </Button>
                )}
                <Button type="submit" className="flex-1" disabled={isBusy('broadcast') || !isOnline}>
                  {isBusy('broadcast')
                    ? 'Sending…'
                    : confirmBroadcast
                      ? 'Yes, send now'
                      : 'Review and send'}
                </Button>
              </div>
            </form>
          </AdminSection>
        )}

        <AdminSection
          title="Email delivery log"
          description={data ? `${filteredLogs.length} email${filteredLogs.length === 1 ? '' : 's'} shown` : undefined}
          className={`rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-900/75 ${
            canSendBroadcasts ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          {(data?.emailLogs || []).length > 0 && (
            <div className="py-3">
              <div className="relative">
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
            <AdminEmptyState>{isLoading ? 'Loading email log…' : 'No data loaded.'}</AdminEmptyState>
          ) : filteredLogs.length === 0 ? (
            <AdminEmptyState>
              {logSearch.trim() ? 'No emails match your search.' : 'No emails sent yet.'}
            </AdminEmptyState>
          ) : (
            <ul className="max-h-[540px] divide-y divide-neutral-200 overflow-y-auto dark:divide-neutral-800">
              {filteredLogs.map((log) => (
                <li key={log.id} className="py-3.5">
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
      </div>
    </AdminLayout>
  );
};
