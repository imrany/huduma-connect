import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  Globe,
  MessageSquare,
  Pencil,
  Search,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {
  ADMIN_ROLE_LABELS,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, type RoomMemberItem} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';

export const ChatroomMembersPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {roomId} = useParams({strict: false}) as {roomId?: string};
  const numericRoomId = Number(roomId);
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');

  const backNav = useGoBack('/admin/chatrooms', 'Centre Chatrooms', {
    isAuthenticated: Boolean(user),
  });

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!canManageChatrooms) {
      toast.warning('You do not have permission to manage chatroom members.');
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, canManageChatrooms, navigate, toast]);

  const {data: overviewData, isLoading: loadingOverview} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && canManageChatrooms && isOnline),
    queryFn: () => api.getAdminOverview(),
  });

  const {data: channelsData} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user && canManageChatrooms),
    queryFn: () => api.getChannels(),
  });

  const [members, setMembers] = useState<RoomMemberItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const roomMeta = useMemo(() => {
    const fromOverview = (overviewData?.customChatrooms || []).find(
      (r) => r.id === numericRoomId,
    );
    if (fromOverview) {
      return {
        id: fromOverview.id,
        name: fromOverview.name,
        slug: fromOverview.slug,
        isGeneral: Boolean(fromOverview.isGeneral),
        isPublic: fromOverview.isPublic !== false,
      };
    }
    const fromChannels = (channelsData?.channels || []).find((c) => c.id === numericRoomId);
    if (fromChannels) {
      return {
        id: fromChannels.id,
        name: fromChannels.name,
        slug: fromChannels.slug,
        isGeneral: Boolean(fromChannels.isGeneral),
        isPublic: fromChannels.isPublic !== false,
      };
    }
    return null;
  }, [overviewData, channelsData, numericRoomId]);

  useEffect(() => {
    if (!user || !canManageChatrooms || !Number.isFinite(numericRoomId) || numericRoomId <= 0) {
      return;
    }
    if (!isOnline) return;
    let cancelled = false;
    setLoadingMembers(true);
    setMembersError(null);
    void api
      .getChatroomMembers(numericRoomId)
      .then((res) => {
        if (!cancelled) setMembers(res.members);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = adminErrorText(err, 'Could not load chatroom members');
          setMembersError(msg);
          toast.error(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMembers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [numericRoomId, user, canManageChatrooms, isOnline, toast]);

  const allUsers = overviewData?.users || [];
  const activeUsers = useMemo(
    () => allUsers.filter((u) => !u.isBlocked && u.id !== user?.id),
    [allUsers, user?.id],
  );
  const memberIdsInRoom = useMemo(() => new Set(members.map((m) => m.id)), [members]);

  const nonMemberCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeUsers
      .filter((u) => !memberIdsInRoom.has(u.id))
      .filter(
        (u) =>
          !q ||
          [u.name, u.email, u.phone, u.nationalId, ADMIN_ROLE_LABELS[u.role] || u.role].some(
            (v) => v?.toLowerCase().includes(q),
          ),
      );
  }, [activeUsers, memberIdsInRoom, search]);

  if (isAuthLoading || !user || !canManageChatrooms) return null;

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
      ...(roomMeta?.slug
        ? [queryClient.invalidateQueries({queryKey: ['channel-rules', roomMeta.slug]})]
        : []),
    ]);
  };

  const handleAddMembers = async (idsToAdd: number[]) => {
    if (!Number.isFinite(numericRoomId) || idsToAdd.length === 0) return;
    setBusyAction('add');
    try {
      const res = await api.addChatroomMembers(numericRoomId, idsToAdd);
      setMembers(res.members);
      setSelectedIds((prev) => prev.filter((id) => !idsToAdd.includes(id)));
      toast.success(idsToAdd.length === 1 ? 'Member added.' : 'Members added.');
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Failed to add members'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (memberUserId: number) => {
    if (!Number.isFinite(numericRoomId)) return;
    setBusyAction(`rm-${memberUserId}`);
    try {
      const res = await api.removeChatroomMember(numericRoomId, memberUserId);
      setMembers(res.members);
      toast.success('Member removed.');
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Failed to remove member'));
    } finally {
      setBusyAction(null);
    }
  };

  const roomLabel = roomMeta
    ? roomMeta.isGeneral
      ? '#general'
      : `#${roomMeta.name}`
    : `Room #${numericRoomId}`;

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>

          {roomMeta?.slug && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/channels/$channelId/rules"
                params={{channelId: roomMeta.slug}}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-black hover:text-black dark:border-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit room rules</span>
              </Link>
              <Link
                to="/channels/$channelId"
                params={{channelId: roomMeta.slug}}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-black hover:text-black dark:border-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-white"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Open chat</span>
              </Link>
            </div>
          )}
        </div>

        <header className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-red-600 dark:text-red-400" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              Members · {roomLabel}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            Add or remove citizens, department officers, or managers in this chatroom. Centre administrators always have access.
          </p>
        </header>

        {membersError ? (
          <div className="space-y-4 rounded-xl border border-red-200 bg-red-50/70 p-5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
            <p>{membersError}</p>
            <Button type="button" variant="outline" size="sm" onClick={backNav.goBack}>
              Go back
            </Button>
          </div>
        ) : (
          <>
            {roomMeta?.isPublic && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  This chatroom is currently <strong>Public</strong>, so all centre users already have access. Members managed here apply automatically if you switch it to Private.
                </span>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Add people */}
              <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-black dark:text-white">
                    Add people
                  </h2>
                  {selectedIds.length > 0 && (
                    <Button
                      size="sm"
                      disabled={busyAction !== null || !isOnline}
                      onClick={() => void handleAddMembers(selectedIds)}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Add selected ({selectedIds.length})</span>
                    </Button>
                  )}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search active users by name, email, phone, or ID"
                    className="w-full py-2 pl-8 pr-3 text-xs"
                  />
                </div>

                <div className="max-h-[540px] divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {loadingOverview && allUsers.length === 0 ? (
                    <SkeletonList rows={5} withAvatar withAction bordered={false} label="Loading users" />
                  ) : nonMemberCandidates.length === 0 ? (
                    <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                      {activeUsers.every((u) => memberIdsInRoom.has(u.id))
                        ? 'All active users are already members of this room.'
                        : 'No matching users available to add.'}
                    </div>
                  ) : (
                    nonMemberCandidates.map((u) => {
                      const selected = selectedIds.includes(u.id);
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(u.id)
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id],
                                )
                              }
                              className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                            />
                            <UserAvatar
                              name={u.name}
                              color={u.avatarColor}
                              src={u.avatarUrl}
                              size="xs"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-black dark:text-white">
                                {u.name}
                              </div>
                              <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                                {ADMIN_ROLE_LABELS[u.role] || u.role} · {u.email}
                              </div>
                            </div>
                          </label>
                          <button
                            type="button"
                            disabled={busyAction !== null || !isOnline}
                            onClick={() => void handleAddMembers([u.id])}
                            className={ADMIN_ROW_NEUTRAL}
                          >
                            <UserPlus className="h-3 w-3" />
                            <span>Add</span>
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Right: Current members */}
              <section className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800 lg:col-span-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-black dark:text-white">
                    Current members ({members.length})
                  </h2>
                  {loadingMembers && (
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      Refreshing…
                    </span>
                  )}
                </div>

                {members.length === 0 ? (
                  loadingMembers ? (
                    <SkeletonList rows={4} withAvatar withAction label="Loading room members" />
                  ) : (
                    <div className="rounded-lg border border-dashed border-neutral-200 p-8 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                      No members added yet. Add citizens or officers on the left to grant them access.
                    </div>
                  )
                ) : (
                  <ul className="max-h-[580px] divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                    {members.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={m.name}
                            color={m.avatarColor}
                            src={m.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-black dark:text-white">
                              {m.name}
                            </div>
                            <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                              {ADMIN_ROLE_LABELS[m.role] || m.role} · {m.email}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction !== null || !isOnline}
                          onClick={() => void handleRemoveMember(m.id)}
                          className={ADMIN_ROW_DANGER}
                        >
                          <UserMinus className="h-3 w-3" />
                          <span>Remove</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
