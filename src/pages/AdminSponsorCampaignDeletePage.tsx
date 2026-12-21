import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {AlertTriangle, Megaphone, Trash2} from 'lucide-react';
import React, {useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {ADMIN_ROW_NEUTRAL, adminErrorText} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminGuard} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';
import {formatDayList} from '../lib/sponsorFormConstants.ts';

export const AdminSponsorCampaignDeletePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageSettings');
  const {campaignId: rawCampaignId} = useParams({strict: false}) as {campaignId?: string};
  const campaignId = Number(rawCampaignId);
  const validCampaignId = Number.isInteger(campaignId) && campaignId > 0;

  const {data, isLoading, isError} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(ready && isOnline && validCampaignId),
    queryFn: () => api.getAdminSponsors(),
  });

  const campaign = data?.campaigns.find((c) => c.id === campaignId) ?? null;

  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return null;

  const handleConfirmDelete = async () => {
    if (!campaign) return;
    setError(null);
    setDeleting(true);
    try {
      await api.deleteAdminAdCampaign(campaign.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['public-partners']}),
        queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
      ]);
      toast.success(`${campaign.title} was removed.`, {title: 'Campaign deleted'});
      void navigate({to: '/admin/sponsors', search: {tab: 'campaigns'}});
    } catch (err) {
      setError(adminErrorText(err, 'Unable to delete campaign.'));
    } finally {
      setDeleting(false);
    }
  };

  const breadcrumbs = [
    {label: 'Operations'},
    {label: 'Sponsors & ads', to: '/admin/sponsors'},
    {label: campaign ? `Delete ${campaign.title}` : 'Delete campaign'},
  ];

  if (!validCampaignId || (!isLoading && (isError || !campaign))) {
    return (
      <AdminLayout
        title="Campaign not found"
        description="The requested ad campaign could not be loaded."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-2xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <Megaphone className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {isError
                ? 'Unable to load campaign details right now.'
                : 'This ad campaign may have already been deleted.'}
            </p>
            <div className="mt-4">
              <Link
                to="/admin/sponsors"
                search={{tab: 'campaigns'}}
                className={ADMIN_ROW_NEUTRAL}
              >
                Back to Ad campaigns
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (isLoading || !campaign) {
    return (
      <AdminLayout
        title="Delete campaign"
        description="Confirm permanent removal of this ad campaign and its analytics."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-2xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
            Loading campaign details…
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      title={`Delete ${campaign.title}?`}
      description="Confirm permanent removal of this ad campaign and its analytics."
      breadcrumbs={breadcrumbs}
      maxWidthClassName="max-w-2xl"
    >
      <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <div className="space-y-5 rounded-xl border border-red-200 bg-white p-6 dark:border-red-900/60 dark:bg-neutral-900">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
              <AlertTriangle className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-display text-lg font-bold text-black dark:text-white">
                Permanently delete {campaign.title}?
              </h2>
              <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                This permanently deletes <strong>{campaign.title}</strong> and its stats. This
                action cannot be undone.
              </p>
            </div>
          </div>

          <div className="space-y-1 rounded-lg bg-neutral-50 p-4 dark:bg-neutral-950/60">
            <div className="font-semibold text-black dark:text-white">{campaign.headline}</div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              Partner: {campaign.sponsorName || '—'} · {campaign.windowLabel} ·{' '}
              {formatDayList(campaign.daysOfWeek)}
            </div>
            <div className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
              {campaign.impressions.toLocaleString()} views · {campaign.clicks.toLocaleString()}{' '}
              clicks · {campaign.ctr}% CTR
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 pt-5 sm:flex-row sm:items-center sm:justify-end dark:border-neutral-800">
            <Link
              to="/admin/sponsors"
              search={{tab: 'campaigns'}}
              className={`${ADMIN_ROW_NEUTRAL} w-full justify-center sm:w-auto`}
            >
              Cancel
            </Link>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting || !isOnline}
              onClick={() => void handleConfirmDelete()}
              className="w-full justify-center sm:w-auto"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deleting ? 'Deleting…' : 'Delete campaign'}</span>
            </Button>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};
