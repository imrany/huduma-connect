import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ExternalLink, Handshake, Plus, Trash2} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {ADMIN_FIELD, AdminSettingsSection, adminErrorText} from './AdminUiPrimitives.tsx';
import {Button} from './ui/button.tsx';
import {Select} from './ui/input.tsx';
import {Skeleton, SkeletonList} from './ui/skeleton.tsx';

interface AdminUserPartnershipsSectionProps {
  userId: number;
  userName: string;
  isOnline: boolean;
}

export const AdminUserPartnershipsSection: React.FC<AdminUserPartnershipsSectionProps> = ({
  userId,
  userName,
  isOnline,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selectedSponsorId, setSelectedSponsorId] = useState('');
  const [busyId, setBusyId] = useState<number | 'assign' | null>(null);

  const {data, isLoading, isError} = useQuery({
    queryKey: ['admin-user-sponsors', userId],
    enabled: Boolean(isOnline && userId > 0),
    queryFn: () => api.getUserManagedSponsors(userId),
  });

  const assigned = data?.assignedSponsors ?? [];
  const allSponsors = data?.allSponsors ?? [];
  const assignedIds = useMemo(() => new Set(assigned.map((s) => s.sponsorId)), [assigned]);
  const unassignedSponsors = useMemo(
    () => allSponsors.filter((s) => !assignedIds.has(s.id)),
    [allSponsors, assignedIds],
  );

  const handleAssign = async () => {
    const sponsorId = Number(selectedSponsorId);
    if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
      toast.error('Select a partnership to assign.');
      return;
    }
    setBusyId('assign');
    try {
      await api.assignSponsorManager(sponsorId, userId);
      setSelectedSponsorId('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-user-sponsors', userId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsor-managers', sponsorId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
      ]);
      toast.success(`Granted ${userName} partnership manager access.`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to assign partnership role.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (sponsorId: number, sponsorName: string) => {
    setBusyId(sponsorId);
    try {
      await api.removeSponsorManager(sponsorId, userId);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-user-sponsors', userId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsor-managers', sponsorId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
      ]);
      toast.success(`Revoked ${sponsorName} access from ${userName}.`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to revoke partnership role.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminSettingsSection
      id="edit-partnerships"
      icon={<Handshake className="h-4 w-4" />}
      title="Partnership roles"
      description="Grant this user access to manage specific Huduma partnerships and their ad campaigns via /partner. Changes save immediately."
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          {isLoading ? (
            <Skeleton className="h-9 flex-1 rounded-lg" aria-label="Loading partnerships" />
          ) : (
            <Select
              aria-label="Choose partnership to assign"
              value={selectedSponsorId}
              onChange={(e) => setSelectedSponsorId(e.target.value)}
              disabled={!isOnline}
              className={`${ADMIN_FIELD} flex-1`}
            >
              <option value="">
                {unassignedSponsors.length === 0
                  ? allSponsors.length === 0
                    ? 'No partners created yet'
                    : 'All partnerships already assigned'
                  : 'Choose a partnership to grant…'}
              </option>
              {unassignedSponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.category})
                </option>
              ))}
            </Select>
          )}
          <Button
            type="button"
            size="sm"
            disabled={!selectedSponsorId || busyId !== null || !isOnline}
            onClick={() => void handleAssign()}
            className="h-9 shrink-0 justify-center"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            <span>{busyId === 'assign' ? 'Granting…' : 'Grant partnership'}</span>
          </Button>
        </div>

        {isLoading ? (
          <SkeletonList rows={2} withAvatar={false} withAction label="Loading assigned partnerships" />
        ) : isError ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            Unable to load assigned partnerships right now.
          </p>
        ) : assigned.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-200 px-3.5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            {userName} does not currently manage any partnerships.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {assigned.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-semibold text-black dark:text-white">
                      {s.name}
                    </span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium capitalize text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      Partner manager
                    </span>
                    {!s.isActive && (
                      <span className="text-[10px] font-medium text-neutral-500">Paused</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {s.category}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Link
                    to="/partners/$slug"
                    params={{slug: s.slug}}
                    className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden />
                    <span>View</span>
                  </Link>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyId !== null || !isOnline}
                    onClick={() => void handleRemove(s.sponsorId, s.name)}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    <span>{busyId === s.sponsorId ? 'Removing…' : 'Revoke'}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AdminSettingsSection>
  );
};
