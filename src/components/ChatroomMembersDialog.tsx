import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Globe, Search, UserMinus, UserPlus} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type RoomMemberItem,
  type UserProfile,
} from '../lib/api.ts';
import {
  ADMIN_ROLE_LABELS,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  adminErrorText,
} from './AdminUiPrimitives.tsx';
import {UserAvatar} from './ui/avatar.tsx';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';
import {Input} from './ui/input.tsx';

export interface ChatroomMembersTarget {
  id: number;
  name: string;
  isGeneral?: boolean;
  isPublic?: boolean;
}

interface ChatroomMembersDialogProps {
  room: ChatroomMembersTarget | null;
  onClose: () => void;
  isOnline: boolean;
  currentUserId?: number;
  users?: UserProfile[];
  initialMembers?: RoomMemberItem[];
  onMembersChanged?: () => Promise<void> | void;
}

export const ChatroomMembersDialog: React.FC<ChatroomMembersDialogProps> = ({
  room,
  onClose,
  isOnline,
  currentUserId,
  users: usersProp,
  initialMembers,
  onMembersChanged,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [members, setMembers] = useState<RoomMemberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const {data: overviewData} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(room && !usersProp && isOnline),
    queryFn: () => api.getAdminOverview(),
  });

  const allUsers = usersProp ?? overviewData?.users ?? [];

  const activeUsers = useMemo(
    () => allUsers.filter((u) => !u.isBlocked && u.id !== currentUserId),
    [allUsers, currentUserId],
  );

  useEffect(() => {
    if (!room) return;
    setMembers(initialMembers || []);
    setSearch('');
    setSelectedIds([]);
    if (!isOnline) return;
    let cancelled = false;
    setLoading(true);
    void api
      .getChatroomMembers(room.id)
      .then((res) => {
        if (!cancelled) setMembers(res.members);
      })
      .catch((err) => {
        if (!cancelled) toast.error(adminErrorText(err, 'Could not load chatroom members'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [room?.id, isOnline]);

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

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
    ]);
    await onMembersChanged?.();
  };

  const handleAddMembers = async (idsToAdd: number[]) => {
    if (!room || idsToAdd.length === 0) return;
    setBusyAction('add');
    try {
      const res = await api.addChatroomMembers(room.id, idsToAdd);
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

  const handleRemoveMember = async (userId: number) => {
    if (!room) return;
    setBusyAction(`rm-${userId}`);
    try {
      const res = await api.removeChatroomMember(room.id, userId);
      setMembers(res.members);
      toast.success('Member removed.');
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Failed to remove member'));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Dialog
      open={Boolean(room)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClassName="max-w-xl"
    >
      {room && (
        <>
          <DialogHeader onClose={onClose}>
            <DialogTitle>
              Members · {room.isGeneral ? '#general' : `#${room.name}`}
            </DialogTitle>
            <DialogDescription>
              Add or remove citizens, department officers, or managers in this chatroom. Centre
              administrators always have access.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {room.isPublic && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  This chatroom is currently <strong>Public</strong>, so all centre users already have
                  access. Members managed here apply automatically if you switch it to Private.
                </span>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-black dark:text-white">
                  Add people
                </span>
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

              <div className="max-h-48 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {nonMemberCandidates.length === 0 ? (
                  <div className="p-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    {activeUsers.length === 0 && !usersProp && !overviewData
                      ? 'Loading users…'
                      : activeUsers.every((u) => memberIdsInRoom.has(u.id))
                        ? 'All active users are already members of this room.'
                        : 'No matching users available to add.'}
                  </div>
                ) : (
                  nonMemberCandidates.map((u) => {
                    const selected = selectedIds.includes(u.id);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900"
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
            </div>

            <div className="space-y-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <div className="flex items-center justify-between text-xs font-semibold text-black dark:text-white">
                <span>Current members ({members.length})</span>
                {loading && (
                  <span className="text-[11px] font-normal text-neutral-500">Refreshing…</span>
                )}
              </div>

              {members.length === 0 ? (
                <p className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  No members added yet. Add citizens or officers above to grant them access.
                </p>
              ) : (
                <ul className="max-h-56 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {members.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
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
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Done
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
};
