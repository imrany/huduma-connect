import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {AlertTriangle, Handshake, Trash2} from 'lucide-react';
import React, {useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {ADMIN_ROW_NEUTRAL, adminErrorText} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminGuard} from '../lib/adminHelpers.ts';
import {api} from '../lib/api.ts';
import {tierBadgeClass, tierLabel} from '../lib/sponsorFormConstants.ts';

export const AdminSponsorDeletePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageSettings');
  const {sponsorId: rawSponsorId} = useParams({strict: false}) as {sponsorId?: string};
  const sponsorId = Number(rawSponsorId);
  const validSponsorId = Number.isInteger(sponsorId) && sponsorId > 0;

  const {data, isLoading, isError} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(ready && isOnline && validSponsorId),
    queryFn: () => api.getAdminSponsors(),
  });

  const sponsor = data?.sponsors.find((s) => s.id === sponsorId) ?? null;
  const linkedCampaignCount =
    data?.campaigns.filter((c) => c.sponsorId === sponsorId).length ?? 0;

  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return null;

  const handleConfirmDelete = async () => {
    if (!sponsor) return;
    setError(null);
    setDeleting(true);
    try {
      await api.deleteAdminSponsor(sponsor.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['public-partners']}),
        queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
        queryClient.invalidateQueries({queryKey: ['event-sponsor-options']}),
      ]);
      toast.success(`${sponsor.name} and its ads were deleted.`, {title: 'Partner removed'});
      void navigate({to: '/admin/sponsors'});
    } catch (err) {
      setError(adminErrorText(err, 'Unable to delete partner.'));
    } finally {
      setDeleting(false);
    }
  };

  const breadcrumbs = [
    {label: 'Operations'},
    {label: 'Sponsors & ads', to: '/admin/sponsors'},
    {label: sponsor ? `Remove ${sponsor.name}` : 'Remove partner'},
  ];

  if (!validSponsorId || (!isLoading && (isError || !sponsor))) {
    return (
      <AdminLayout
        title="Partner not found"
        description="The requested partner record could not be loaded."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-2xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <Handshake className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {isError
                ? 'Unable to load partner details right now.'
                : 'This partner may have already been removed.'}
            </p>
            <div className="mt-4">
              <Link to="/admin/sponsors" className={ADMIN_ROW_NEUTRAL}>
                Back to Sponsors &amp; ads
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (isLoading || !sponsor) {
    return (
      <AdminLayout
        title="Remove partner"
        description="Confirm permanent removal of this partner and its associated campaigns."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-2xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
            Loading partner details…
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      title={`Remove ${sponsor.name}?`}
      description="Confirm permanent removal of this partner and its associated campaigns."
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
                Permanently remove {sponsor.name}?
              </h2>
              <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                This permanently deletes <strong>{sponsor.name}</strong> and all of its ad
                campaigns and analytics. This action cannot be undone.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 rounded-lg bg-neutral-50 p-4 dark:bg-neutral-950/60">
            {sponsor.logoUrl ? (
              <img
                src={sponsor.logoUrl}
                alt=""
                className="h-12 w-12 shrink-0 rounded-lg border border-neutral-200 bg-white object-contain p-1 dark:border-neutral-700"
              />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                style={{backgroundColor: sponsor.accentColor || '#059669'}}
              >
                {sponsor.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-black dark:text-white">{sponsor.name}</span>
                <span
                  className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${tierBadgeClass(sponsor.tier)}`}
                >
                  {tierLabel(sponsor.tier)}
                </span>
              </div>
              <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {sponsor.category} · {linkedCampaignCount}{' '}
                {linkedCampaignCount === 1 ? 'campaign' : 'campaigns'} ·{' '}
                {(sponsor.impressions ?? 0).toLocaleString()} views ·{' '}
                {(sponsor.clicks ?? 0).toLocaleString()} clicks
              </p>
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
              <span>{deleting ? 'Removing…' : 'Remove partner'}</span>
            </Button>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};
