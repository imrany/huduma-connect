import {Link, useNavigate} from '@tanstack/react-router';
import {Megaphone} from 'lucide-react';
import React, {useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {ADMIN_ROW_NEUTRAL, AdminField} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';

export const AdminBroadcastCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const {ready, isOnline, emailSupported} = useAdminGuard('canSendBroadcasts');
  const {data} = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const [broadcast, setBroadcast] = useState({title: '', content: '', sendEmail: true});
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);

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
    const ok = await runAction(
      'broadcast',
      async () => {
        const res = await api.broadcastAnnouncement({
          ...broadcast,
          sendEmail: emailSupported && broadcast.sendEmail,
        });
        await refreshAll();
        return res.message
          ? `Posted to #general. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`
          : `Announcement sent. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`;
      },
      'Broadcast failed',
    );
    if (ok) {
      void navigate({to: '/admin/broadcasts'});
    }
  };

  return (
    <AdminLayout
      title="New announcement"
      description={
        generalChatroom
          ? 'Posts to #general and sends push or email notifications to registered centre users.'
          : 'Sends push or email notifications. Create #general under Chatrooms to post announcements in-app.'
      }
      breadcrumbs={[
        {label: 'Operations'},
        {label: 'Broadcasts', to: '/admin/broadcasts'},
        {label: 'New announcement'},
      ]}
      maxWidthClassName="max-w-3xl"
    >
      <form
        onSubmit={(e) => void handleBroadcast(e)}
        className="space-y-5 border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        {!generalChatroom && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/35 dark:text-amber-200">
            <span>
              No <strong className="font-semibold">#general</strong> room exists yet.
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

        <AdminField label="Title">
          <Input
            required
            value={broadcast.title}
            onChange={(e) => editBroadcast({title: e.target.value})}
            placeholder="Service update, branch hours, or official notice"
            className="w-full px-3 py-2 text-sm"
          />
        </AdminField>

        <AdminField label="Message">
          <Textarea
            rows={6}
            required
            value={broadcast.content}
            onChange={(e) => editBroadcast({content: e.target.value})}
            placeholder="Write the official announcement for citizens and department officers"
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
            className="rounded-lg bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-950 dark:bg-amber-950/35 dark:text-amber-200"
          >
            This goes out to users immediately
            {emailSupported && broadcast.sendEmail ? ', including by email' : ''}. Send it?
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-5 dark:border-neutral-800">
          {confirmBroadcast ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmBroadcast(false)}
              disabled={isBusy('broadcast')}
            >
              Cancel
            </Button>
          ) : (
            <Link to="/admin/broadcasts" className={ADMIN_ROW_NEUTRAL}>
              Cancel
            </Link>
          )}
          <Button type="submit" size="sm" disabled={isBusy('broadcast') || !isOnline}>
            <Megaphone className="h-3.5 w-3.5" />
            <span>
              {isBusy('broadcast')
                ? 'Sending…'
                : confirmBroadcast
                  ? 'Yes, send now'
                  : 'Review and send'}
            </span>
          </Button>
        </div>
      </form>
    </AdminLayout>
  );
};
