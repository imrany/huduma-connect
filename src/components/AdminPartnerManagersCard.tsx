import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Trash2, UserPlus, Users} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {ADMIN_FIELD, adminErrorText} from './AdminUiPrimitives.tsx';
import {UserAvatar} from './ui/avatar.tsx';
import {Button} from './ui/button.tsx';
import {Input, Select} from './ui/input.tsx';
import {Skeleton, SkeletonList} from './ui/skeleton.tsx';

interface AdminPartnerManagersCardProps {
  sponsorId: number;
  sponsorName: string;
  isOnline: boolean;
}

export const AdminPartnerManagersCard: React.FC<AdminPartnerManagersCardProps> = ({
  sponsorId,
  sponsorName,
  isOnline,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [busyId, setBusyId] = useState<number | 'assign' | null>(null);

  const {
    data: managersData,
    isLoading: managersLoading,
    isError: managersError,
  } = useQuery({
    queryKey: ['admin-sponsor-managers', sponsorId],
    enabled: Boolean(isOnline && sponsorId > 0),
    queryFn: () => api.getSponsorManagers(sponsorId),
  });

  const {data: candidatesData, isLoading: candidatesLoading} = useQuery({
    queryKey: ['admin-sponsor-manager-candidates', search.trim()],
    enabled: Boolean(isOnline && sponsorId > 0),
    queryFn: () => api.getSponsorManagerCandidates(search.trim()),
    staleTime: 20_000,
  });

  const managers = managersData?.managers ?? [];
  const assignedIds = useMemo(() => new Set(managers.map((m) => m.userId)), [managers]);
  const availableCandidates = useMemo(
    () => (candidatesData?.users ?? []).filter((u) => !assignedIds.has(u.id)),
    [candidatesData?.users, assignedIds],
  );

  const handleAssign = async () => {
    const userId = Number(selectedUserId);
    if (!Number.isInteger(userId) || userId <= 0) {
      toast.error('Select a user account to assign.');
      return;
    }
    setBusyId('assign');
    try {
      const res = await api.assignSponsorManager(sponsorId, userId);
      setSelectedUserId('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsor-managers', sponsorId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['admin-user-sponsors', userId]}),
      ]);
      toast.success(
        res.alreadyAssigned
          ? `${res.manager.name} already manages ${sponsorName}.`
          : `${res.manager.name} can now manage ${sponsorName} and its campaigns.`,
      );
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to assign partner manager.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (userId: number, userName: string) => {
    setBusyId(userId);
    try {
      await api.removeSponsorManager(sponsorId, userId);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsor-managers', sponsorId]}),
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['admin-user-sponsors', userId]}),
      ]);
      toast.success(`Removed ${userName} from ${sponsorName}.`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to remove partner manager.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-labelledby="partner-managers-heading"
      className="mt-8 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="partner-managers-heading"
            className="flex items-center gap-2 font-display text-sm font-bold text-black dark:text-white"
          >
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span>Partner managers</span>
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-neutral-600 dark:text-neutral-400">
            Assigned users can sign in to the Partner Portal (<span className="font-mono">/partner</span>)
            to update {sponsorName}&apos;s profile and create, edit, pause, or delete its ad campaigns.
            Sponsorship tier, visibility, and rotation priority remain admin-only.
          </p>
        </div>
        <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
          {managers.length} assigned
        </span>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
        <Input
          type="search"
          aria-label="Filter users by name or email"
          placeholder="Search users by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={ADMIN_FIELD}
        />
        {candidatesLoading ? (
          <Skeleton className="h-9 w-full rounded-lg" aria-label="Loading accounts" />
        ) : (
          <Select
            aria-label="Select user to assign as partner manager"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            disabled={!isOnline}
            className={ADMIN_FIELD}
          >
            <option value="">
              {availableCandidates.length === 0
                ? 'No matching unassigned accounts'
                : 'Choose a user account…'}
            </option>
            {availableCandidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </Select>
        )}
        <Button
          type="button"
          size="sm"
          disabled={!selectedUserId || busyId !== null || !isOnline}
          onClick={() => void handleAssign()}
          className="h-9 justify-center"
        >
          <UserPlus className="h-3.5 w-3.5" aria-hidden />
          <span>{busyId === 'assign' ? 'Assigning…' : 'Grant role'}</span>
        </Button>
      </div>

      <div className="mt-4">
        {managersLoading ? (
          <SkeletonList rows={2} withAvatar withAction label="Loading assigned partner managers" />
        ) : managersError ? (
          <p className="py-3 text-xs text-red-600 dark:text-red-400">
            Unable to load partner managers right now.
          </p>
        ) : managers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-200 px-3.5 py-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            No user accounts have been assigned to manage {sponsorName} yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {managers.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar name={m.name} color={m.avatarColor} src={m.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-black dark:text-white">
                        {m.name}
                      </span>
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium capitalize text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {m.role}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {m.email}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busyId !== null || !isOnline}
                  onClick={() => void handleRemove(m.userId, m.name)}
                  className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  <span>{busyId === m.userId ? 'Removing…' : 'Remove'}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
