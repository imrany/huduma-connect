import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarDays,
  ChevronDown,
  Eye,
  Globe,
  Hash,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROLE_LABELS,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  ADMIN_ROW_OK,
  ADMIN_ROW_WARN,
  AdminConfirmButton,
  AdminEmptyState,
  AdminEntityBadge,
  AdminField,
  AdminSection,
  AdminStatusText,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '../components/ui/dropdown-menu.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, type CustomChatroom, type RoomMemberItem} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';

export const AdminChatroomsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();
  const backNav = useGoBack('/admin', 'admin console', {
    isAuthenticated: Boolean(user),
  });

  const isPrimaryAdmin = user?.role === 'admin';
  const isReadOnlyManager = user?.role === 'manager';
  const hasMonitorAccess = isPrimaryAdmin || isReadOnlyManager;

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role !== 'admin' && user.role !== 'manager') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, navigate]);

  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminOverview(),
    refetchInterval: 15000,
  });

  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

  const [showChatroomForm, setShowChatroomForm] = useState(false);
  const [editingChatroom, setEditingChatroom] = useState<CustomChatroom | null>(null);
  const [roomSearch, setRoomSearch] = useState('');
  const [chatroomForm, setChatroomForm] = useState({
    name: '',
    shortCode: '',
    description: '',
    rules: '',
    accentColor: '#DC2626',
    isGeneral: false,
    isPublic: false,
  });
  const [chatroomLogo, setChatroomLogo] = useState<File | null>(null);
  const [chatroomLogoPreview, setChatroomLogoPreview] = useState<string | null>(null);
  const [chatroomRemoveLogo, setChatroomRemoveLogo] = useState(false);
  const [chatroomInitialMemberIds, setChatroomInitialMemberIds] = useState<number[]>([]);
  const [chatroomInitialSearch, setChatroomInitialSearch] = useState('');
  const [chatroomFormError, setChatroomFormError] = useState<string | null>(null);
  const [memberMgmtRoom, setMemberMgmtRoom] = useState<CustomChatroom | null>(null);
  const [memberMgmtList, setMemberMgmtList] = useState<RoomMemberItem[]>([]);
  const [memberMgmtLoading, setMemberMgmtLoading] = useState(false);
  const [memberAddSearch, setMemberAddSearch] = useState('');
  const [memberSelectedIds, setMemberSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    if (!chatroomLogo) {
      setChatroomLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(chatroomLogo);
    setChatroomLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chatroomLogo]);

  const refreshAll = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
    ]);
  };

  const runAction = async (
    key: string,
    task: () => Promise<string>,
    fallback: string,
  ) => {
    setBusyKeys((prev) => new Set(prev).add(key));
    try {
      const message = await task();
      if (message) toast.success(message);
      return true;
    } catch (err) {
      toast.error(adminErrorText(err, fallback));
      return false;
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const allUsers = data?.users || [];
  const customChatrooms = data?.customChatrooms || [];
  const generalRoom = useMemo(
    () => customChatrooms.find((r) => r.isGeneral) || null,
    [customChatrooms],
  );

  const filteredChatrooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return customChatrooms;
    return customChatrooms.filter((r) =>
      [r.name, r.shortCode, r.description, r.slug].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [customChatrooms, roomSearch]);

  const roomStats = useMemo(() => {
    let publicCount = 0;
    let privateCount = 0;
    let totalMessages = 0;
    for (const room of customChatrooms) {
      if (room.isPublic) publicCount += 1;
      else privateCount += 1;
      totalMessages += room.messageCount || 0;
    }
    return {
      total: customChatrooms.length,
      publicCount,
      privateCount,
      totalMessages,
    };
  }, [customChatrooms]);

  const activeChatroomUsers = useMemo(
    () => allUsers.filter((u) => !u.isBlocked && u.id !== user?.id),
    [allUsers, user?.id],
  );

  const filteredInitialChatroomUsers = useMemo(() => {
    const q = chatroomInitialSearch.trim().toLowerCase();
    if (!q) return activeChatroomUsers;
    return activeChatroomUsers.filter((u) =>
      [u.name, u.email, u.phone, u.nationalId, ADMIN_ROLE_LABELS[u.role] || u.role].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  }, [activeChatroomUsers, chatroomInitialSearch]);

  const resetChatroomForm = () => {
    setEditingChatroom(null);
    setChatroomForm({
      name: '',
      shortCode: '',
      description: '',
      rules: '',
      accentColor: '#DC2626',
      isGeneral: false,
      isPublic: false,
    });
    setChatroomLogo(null);
    setChatroomRemoveLogo(false);
    setChatroomInitialMemberIds([]);
    setChatroomInitialSearch('');
    setChatroomFormError(null);
  };

  const openCreateChatroom = () => {
    resetChatroomForm();
    setShowChatroomForm(true);
  };

  const openCreateGeneralChatroom = () => {
    setEditingChatroom(null);
    setChatroomForm({
      name: 'General Lobby',
      shortCode: 'GEN',
      description: 'Centre reception lobby for citizens, department officers, and administrators.',
      rules: '',
      accentColor: '#059669',
      isGeneral: true,
      isPublic: true,
    });
    setChatroomLogo(null);
    setChatroomRemoveLogo(false);
    setChatroomInitialMemberIds([]);
    setChatroomInitialSearch('');
    setChatroomFormError(null);
    setShowChatroomForm(true);
  };

  const openEditChatroom = (room: CustomChatroom) => {
    setEditingChatroom(room);
    setChatroomForm({
      name: room.name,
      shortCode: room.shortCode,
      description: room.description,
      rules: room.rules || '',
      accentColor: room.accentColor || (room.isGeneral ? '#059669' : '#DC2626'),
      isGeneral: Boolean(room.isGeneral),
      isPublic: Boolean(room.isPublic),
    });
    setChatroomLogo(null);
    setChatroomRemoveLogo(false);
    setChatroomInitialMemberIds([]);
    setChatroomFormError(null);
    setShowChatroomForm(true);
  };

  const handleSaveChatroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrimaryAdmin) return;
    setChatroomFormError(null);
    const cleanName = chatroomForm.name.trim();
    const cleanDesc = chatroomForm.description.trim();
    if (!cleanName || !cleanDesc) {
      setChatroomFormError('Chatroom name and description are required.');
      return;
    }

    const form = new FormData();
    form.append('name', cleanName);
    if (chatroomForm.shortCode.trim()) form.append('shortCode', chatroomForm.shortCode.trim());
    form.append('description', cleanDesc);
    form.append('rules', chatroomForm.rules);
    form.append('accentColor', chatroomForm.accentColor);
    form.append('isPublic', String(chatroomForm.isPublic));
    if (chatroomLogo) form.append('logo', chatroomLogo);

    if (editingChatroom) {
      if (chatroomRemoveLogo && !chatroomLogo) form.append('removeLogo', 'true');
      const ok = await runAction(
        `chatroom-${editingChatroom.id}`,
        async () => {
          await api.updateChatroom(editingChatroom.id, form);
          await refreshAll();
          return editingChatroom.isGeneral ? '#general chatroom updated.' : 'Chatroom updated.';
        },
        'Failed to update chatroom',
      );
      if (ok) {
        setShowChatroomForm(false);
        resetChatroomForm();
      }
    } else {
      if (chatroomForm.isGeneral) {
        form.append('isGeneral', 'true');
      }
      if (!chatroomForm.isPublic) {
        form.append('memberIds', JSON.stringify(chatroomInitialMemberIds));
      }
      const ok = await runAction(
        'create-chatroom',
        async () => {
          await api.createChatroom(form);
          await refreshAll();
          return chatroomForm.isGeneral ? '#general chatroom created.' : 'Chatroom created.';
        },
        'Failed to create chatroom',
      );
      if (ok) {
        setShowChatroomForm(false);
        resetChatroomForm();
      }
    }
  };

  const handleToggleChatroomBlock = (room: CustomChatroom) =>
    runAction(
      `chatroom-${room.id}`,
      async () => {
        await api.updateChatroom(room.id, {isBlocked: !room.isBlocked});
        await refreshAll();
        return room.isBlocked ? 'Chatroom unblocked.' : 'Chatroom blocked.';
      },
      'Failed to update chatroom status',
    );

  const handleDeleteChatroom = (room: CustomChatroom) =>
    runAction(
      `chatroom-${room.id}`,
      async () => {
        await api.deleteChatroom(room.id);
        if (memberMgmtRoom?.id === room.id) setMemberMgmtRoom(null);
        await refreshAll();
        return 'Chatroom deleted.';
      },
      'Failed to delete chatroom',
    );

  const openMemberManager = async (room: CustomChatroom) => {
    setMemberMgmtRoom(room);
    setMemberMgmtList(room.members || []);
    setMemberAddSearch('');
    setMemberSelectedIds([]);
    if (!isOnline) return;
    setMemberMgmtLoading(true);
    try {
      const res = await api.getChatroomMembers(room.id);
      setMemberMgmtList(res.members);
    } catch (err) {
      toast.error(adminErrorText(err, 'Could not load chatroom members'));
    } finally {
      setMemberMgmtLoading(false);
    }
  };

  const memberIdsInRoom = useMemo(
    () => new Set(memberMgmtList.map((m) => m.id)),
    [memberMgmtList],
  );

  const nonMemberCandidates = useMemo(() => {
    const q = memberAddSearch.trim().toLowerCase();
    return activeChatroomUsers
      .filter((u) => !memberIdsInRoom.has(u.id))
      .filter(
        (u) =>
          !q ||
          [u.name, u.email, u.phone, u.nationalId, ADMIN_ROLE_LABELS[u.role] || u.role].some((v) =>
            v?.toLowerCase().includes(q),
          ),
      );
  }, [activeChatroomUsers, memberIdsInRoom, memberAddSearch]);

  const handleAddMembersToRoom = async (idsToAdd: number[]) => {
    if (!memberMgmtRoom || idsToAdd.length === 0) return;
    await runAction(
      `members-add-${memberMgmtRoom.id}`,
      async () => {
        const res = await api.addChatroomMembers(memberMgmtRoom.id, idsToAdd);
        setMemberMgmtList(res.members);
        setMemberSelectedIds((prev) => prev.filter((id) => !idsToAdd.includes(id)));
        await refreshAll();
        return 'Members added.';
      },
      'Failed to add members',
    );
  };

  const handleRemoveMemberFromRoom = async (userId: number) => {
    if (!memberMgmtRoom) return;
    await runAction(
      `member-rm-${userId}`,
      async () => {
        const res = await api.removeChatroomMember(memberMgmtRoom.id, userId);
        setMemberMgmtList(res.members);
        await refreshAll();
        return 'Member removed.';
      },
      'Failed to remove member',
    );
  };

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  return (
    <div className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <OfflineBanner />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {/* Back button replaces the navbar */}
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>

          <DropdownMenu
            align="right"
            label="Admin navigation"
            menuClassName="w-56"
            trigger={({open, toggle}) => (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label="More admin links"
                className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
              >
                <MoreHorizontal className="h-4 w-4" />
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>
            )}
          >
            {({close}) => (
              <>
                <DropdownMenuLabel>Administration</DropdownMenuLabel>
                <DropdownMenuItem
                  icon={<Shield className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/admin'});
                  }}
                >
                  Admin console
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<CalendarDays className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/admin/events'});
                  }}
                >
                  Centre events
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<Building2 className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/centre'});
                  }}
                >
                  Huduma Centre page
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<Settings className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/settings'});
                  }}
                >
                  Account settings
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenu>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Centre chatrooms</h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              {data?.branding?.centerName || 'Huduma Centre'} · Create and configure #general and
              custom chatrooms
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dataUpdatedAt > 0 && (
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                Updated{' '}
                {new Date(dataUpdatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching || !isOnline}
              className={ADMIN_ROW_NEUTRAL}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void navigate({to: '/admin/events'})}
              className={ADMIN_ROW_NEUTRAL}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>Events</span>
            </button>
          </div>
        </div>

        {isReadOnlyManager && (
          <div className="flex items-start gap-2.5 border-l-2 border-neutral-300 pl-4 text-xs text-neutral-700 dark:border-neutral-700 dark:text-neutral-300">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            <p>
              <span className="font-semibold text-black dark:text-white">Manager view.</span> You
              can inspect public chatrooms and private rooms assigned to you. Creating or editing
              centre chatrooms requires the primary administrator.
            </p>
          </div>
        )}

        {isPrimaryAdmin && data && !generalRoom && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-emerald-600 pl-4 text-xs text-neutral-700 dark:text-neutral-300">
            <div>
              <p className="font-semibold text-black dark:text-white">
                No #general reception chatroom yet
              </p>
              <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                #general is optional and not created automatically. Create it as public for all
                centre users or private for selected members only.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateGeneralChatroom}
              className={`${ADMIN_ROW_BTN} border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700`}
            >
              <Hash className="h-3.5 w-3.5" />
              <span>Create #general chatroom</span>
            </button>
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-red-600 pl-4 text-xs font-medium text-red-800 dark:text-red-400"
          >
            <span>Could not load chatrooms right now.</span>
            <button type="button" onClick={() => void refetch()} className={ADMIN_ROW_DANGER}>
              Try again
            </button>
          </div>
        )}

        <dl className="grid grid-cols-2 gap-y-4 border-y border-neutral-200 py-5 dark:border-neutral-800 sm:grid-cols-4">
          {[
            {label: 'Total chatrooms', value: roomStats.total},
            {label: 'Public rooms', value: roomStats.publicCount},
            {label: 'Private rooms', value: roomStats.privateCount},
            {label: 'Messages', value: roomStats.totalMessages},
          ].map((stat) => (
            <div
              key={stat.label}
              className="px-4 first:pl-0 sm:border-l sm:border-neutral-200 sm:first:border-l-0 dark:sm:border-neutral-800"
            >
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">{stat.label}</dt>
              <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
                {data ? stat.value.toLocaleString() : '—'}
              </dd>
            </div>
          ))}
        </dl>

        <AdminSection
          title="Centre chatrooms"
          description={
            data
              ? `${customChatrooms.length} ${customChatrooms.length === 1 ? 'chatroom' : 'chatrooms'} configured (${roomStats.publicCount} public · ${roomStats.privateCount} private)`
              : 'Public reception and private centre chatrooms'
          }
          actions={
            isPrimaryAdmin && (
              <button
                type="button"
                aria-expanded={showChatroomForm}
                onClick={() => {
                  if (showChatroomForm) {
                    setShowChatroomForm(false);
                    resetChatroomForm();
                  } else {
                    openCreateChatroom();
                  }
                }}
                className={
                  showChatroomForm
                    ? ADMIN_ROW_NEUTRAL
                    : `${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                }
              >
                {showChatroomForm ? (
                  <X className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>{showChatroomForm ? 'Close form' : 'Create chatroom'}</span>
              </button>
            )
          }
        >
          {isPrimaryAdmin && showChatroomForm && (
            <form
              onSubmit={(e) => void handleSaveChatroom(e)}
              className="border-b border-neutral-200 py-6 dark:border-neutral-800"
            >
              <div className="mx-auto max-w-3xl space-y-5">
                <div>
                  <h3 className="font-display text-lg font-bold text-black dark:text-white">
                    {editingChatroom
                      ? editingChatroom.isGeneral
                        ? `Edit #general (${editingChatroom.name})`
                        : `Edit ${editingChatroom.name}`
                      : chatroomForm.isGeneral
                        ? 'Create the #general chatroom'
                        : 'Create a Huduma Hub chatroom'}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                    Choose whether every registered user can participate, or restrict access to
                    members you add.
                  </p>
                </div>

                {!editingChatroom && !generalRoom && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() =>
                        setChatroomForm((p) => ({
                          ...p,
                          isGeneral: false,
                          name: p.isGeneral && p.name === 'General Lobby' ? '' : p.name,
                          shortCode: p.isGeneral && p.shortCode === 'GEN' ? '' : p.shortCode,
                          accentColor:
                            p.isGeneral && p.accentColor === '#059669' ? '#DC2626' : p.accentColor,
                        }))
                      }
                      className={`rounded-xl border px-4 py-3 text-left transition ${
                        !chatroomForm.isGeneral
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                      }`}
                    >
                      <div className="text-xs font-bold text-black dark:text-white">
                        Custom centre chatroom
                      </div>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        Topic room, clinic group, or staff coordination room.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setChatroomForm((p) => ({
                          ...p,
                          isGeneral: true,
                          name: p.name.trim() ? p.name : 'General Lobby',
                          shortCode: p.shortCode.trim() ? p.shortCode : 'GEN',
                          description: p.description.trim()
                            ? p.description
                            : 'Centre reception lobby for citizens, department officers, and administrators.',
                          accentColor: '#059669',
                          isPublic: true,
                        }))
                      }
                      className={`rounded-xl border px-4 py-3 text-left transition ${
                        chatroomForm.isGeneral
                          ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                        <Hash className="h-3.5 w-3.5 text-emerald-600" />
                        <span>#general reception chatroom</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        Main centre reception room (#general) with public or private access.
                      </p>
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Access &amp; visibility *
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                        chatroomForm.isPublic
                          ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="chatroom-visibility"
                        checked={chatroomForm.isPublic}
                        onChange={() => setChatroomForm((p) => ({...p, isPublic: true}))}
                        className="mt-0.5 h-4 w-4 accent-emerald-600"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                          <Globe className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Public for all users</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                          Every registered citizen, department officer, manager, and admin can see
                          and join this chatroom.
                        </p>
                      </div>
                    </label>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                        !chatroomForm.isPublic
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="chatroom-visibility"
                        checked={!chatroomForm.isPublic}
                        onChange={() => setChatroomForm((p) => ({...p, isPublic: false}))}
                        className="mt-0.5 h-4 w-4 accent-red-600"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-bold text-black dark:text-white">
                          <Lock className="h-3.5 w-3.5 text-red-600" />
                          <span>Private (selected users only)</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                          Only you and specific users you add can see and participate in this room.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Chatroom name *">
                    <Input
                      required
                      placeholder={
                        chatroomForm.isGeneral
                          ? 'General Lobby'
                          : 'e.g. Mombasa Youth Clinic Coordinators'
                      }
                      value={chatroomForm.name}
                      onChange={(e) =>
                        setChatroomForm((p) => ({...p, name: e.target.value}))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <div className="grid grid-cols-3 gap-2">
                    <AdminField label="Short code" className="col-span-2">
                      <Input
                        maxLength={6}
                        placeholder="Auto"
                        value={chatroomForm.shortCode}
                        onChange={(e) =>
                          setChatroomForm((p) => ({
                            ...p,
                            shortCode: e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9-]/g, '')
                              .slice(0, 6),
                          }))
                        }
                        className={ADMIN_FIELD}
                      />
                    </AdminField>
                    <AdminField label="Accent">
                      <input
                        type="color"
                        value={chatroomForm.accentColor}
                        onChange={(e) =>
                          setChatroomForm((p) => ({...p, accentColor: e.target.value}))
                        }
                        className="h-10 w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                      />
                    </AdminField>
                  </div>

                  <AdminField label="Purpose / description *" className="sm:col-span-2">
                    <Input
                      required
                      placeholder="What this room is used for"
                      value={chatroomForm.description}
                      onChange={(e) =>
                        setChatroomForm((p) => ({...p, description: e.target.value}))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField label="Room guidelines (optional)" className="sm:col-span-2">
                    <Textarea
                      rows={2}
                      placeholder="Optional room rules or etiquette"
                      value={chatroomForm.rules}
                      onChange={(e) =>
                        setChatroomForm((p) => ({...p, rules: e.target.value}))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <ImagePickerDropzone
                    className="sm:col-span-2"
                    label="Chatroom icon (optional)"
                    file={chatroomLogo}
                    previewUrl={
                      chatroomLogoPreview ||
                      (!chatroomRemoveLogo ? editingChatroom?.logoUrl || null : null)
                    }
                    previewAlt="Chatroom icon preview"
                    emptyTitle="Upload chatroom emblem (optional)"
                    emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP, SVG, ICO under 5 MB)."
                    filledDescription="Click, paste, or drop a new image to replace."
                    onSelectFile={(f) => {
                      setChatroomLogo(f);
                      setChatroomRemoveLogo(false);
                    }}
                    onRemove={() => {
                      setChatroomLogo(null);
                      if (editingChatroom?.logoUrl) setChatroomRemoveLogo(true);
                    }}
                    onError={(msg) => setChatroomFormError(msg)}
                  />
                </div>

                {!editingChatroom && !chatroomForm.isPublic && (
                  <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-black dark:text-white">
                          Initial members ({chatroomInitialMemberIds.length} selected)
                        </div>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Pick citizens, department officers, or managers to grant access right away.
                          You can also add or remove members anytime later.
                        </p>
                      </div>
                      {chatroomInitialMemberIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setChatroomInitialMemberIds([])}
                          className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          Clear selection
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                      <Input
                        type="search"
                        value={chatroomInitialSearch}
                        onChange={(e) => setChatroomInitialSearch(e.target.value)}
                        placeholder="Filter users by name, email, phone, or role"
                        className="w-full py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>

                    <div className="max-h-52 divide-y divide-neutral-200/80 overflow-y-auto rounded-lg border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                      {filteredInitialChatroomUsers.length === 0 ? (
                        <div className="p-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                          No matching active users found.
                        </div>
                      ) : (
                        filteredInitialChatroomUsers.map((u) => {
                          const checked = chatroomInitialMemberIds.includes(u.id);
                          return (
                            <label
                              key={u.id}
                              className="flex cursor-pointer items-center gap-3 px-3 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setChatroomInitialMemberIds((prev) =>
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
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {!editingChatroom && chatroomForm.isPublic && (
                  <p className="border-l-2 border-emerald-600 pl-3 text-xs text-neutral-600 dark:text-neutral-400">
                    All registered users at this Huduma Centre can open and chat in a public room
                    immediately after it is created.
                  </p>
                )}

                {editingChatroom && !chatroomForm.isPublic && (
                  <p className="border-l-2 border-amber-500 pl-3 text-xs text-neutral-600 dark:text-neutral-400">
                    When set to Private, only users added via <strong className="text-black dark:text-white">Members</strong> (and the primary administrator) can access this room.
                  </p>
                )}

                {chatroomFormError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {chatroomFormError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowChatroomForm(false);
                      resetChatroomForm();
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      isBusy('create-chatroom') ||
                      Boolean(editingChatroom && isBusy(`chatroom-${editingChatroom.id}`)) ||
                      !isOnline
                    }
                  >
                    {editingChatroom ? 'Save chatroom' : 'Create chatroom'}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {customChatrooms.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 py-3 dark:border-neutral-800">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <Input
                  type="search"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder="Search chatrooms"
                  className="w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          )}

          {!data ? (
            <AdminEmptyState>
              {isLoading ? 'Loading chatrooms…' : 'Reconnect to load chatrooms.'}
            </AdminEmptyState>
          ) : filteredChatrooms.length === 0 ? (
            <AdminEmptyState>
              {customChatrooms.length === 0
                ? isPrimaryAdmin
                  ? 'No chatrooms created yet. Create #general or a centre chatroom above.'
                  : 'No public chatrooms exist yet and you have not been added to any private chatrooms.'
                : 'No chatrooms match your search.'}
            </AdminEmptyState>
          ) : (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredChatrooms.map((room) => {
                const members = room.members || [];
                return (
                  <li
                    key={room.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <AdminEntityBadge entity={room} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-black dark:text-white">
                            {room.isGeneral ? `#general · ${room.name}` : room.name}
                          </span>
                          <span
                            className="font-mono text-xs font-semibold"
                            style={{color: room.accentColor || '#DC2626'}}
                          >
                            {room.shortCode}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              room.isPublic
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-neutral-600 dark:text-neutral-300'
                            }`}
                          >
                            {room.isPublic ? (
                              <Globe className="h-3 w-3" aria-hidden />
                            ) : (
                              <Lock className="h-3 w-3" aria-hidden />
                            )}
                            <span>{room.isPublic ? 'Public' : 'Private'}</span>
                          </span>
                          <AdminStatusText blocked={room.isBlocked} />
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          {room.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="font-mono tabular-nums">
                            {room.isPublic
                              ? 'All centre users'
                              : `${room.memberCount} ${room.memberCount === 1 ? 'member' : 'members'}`}{' '}
                            · {room.messageCount}{' '}
                            {room.messageCount === 1 ? 'message' : 'messages'}
                          </span>
                          {!room.isPublic && members.length > 0 && (
                            <div className="flex items-center -space-x-1.5">
                              {members.slice(0, 5).map((m) => (
                                <span
                                  key={m.id}
                                  title={m.name}
                                  className="inline-block rounded-full ring-2 ring-white dark:ring-neutral-950"
                                >
                                  <UserAvatar
                                    name={m.name}
                                    color={m.avatarColor}
                                    src={m.avatarUrl}
                                    size="2xs"
                                  />
                                </span>
                              ))}
                              {members.length > 5 && (
                                <span className="pl-2.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                  +{members.length - 5}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isPrimaryAdmin && !room.isPublic && (
                        <button
                          type="button"
                          onClick={() => void openMemberManager(room)}
                          className={ADMIN_ROW_NEUTRAL}
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>Members ({room.memberCount})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void navigate({
                            to: '/channels/$channelId',
                            params: {channelId: room.slug},
                          })
                        }
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Open chat</span>
                      </button>
                      {isPrimaryAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditChatroom(room)}
                            className={ADMIN_ROW_NEUTRAL}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy(`chatroom-${room.id}`) || !isOnline}
                            onClick={() => void handleToggleChatroomBlock(room)}
                            className={room.isBlocked ? ADMIN_ROW_OK : ADMIN_ROW_WARN}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>{room.isBlocked ? 'Unblock' : 'Block'}</span>
                          </button>
                          <AdminConfirmButton
                            label="Delete"
                            confirmLabel="Confirm delete"
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            disabled={isBusy(`chatroom-${room.id}`) || !isOnline}
                            onConfirm={() => handleDeleteChatroom(room)}
                          />
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminSection>
      </main>

      {/* Manage Custom Chatroom Members */}
      <Dialog
        open={Boolean(memberMgmtRoom)}
        onOpenChange={(open) => {
          if (!open) setMemberMgmtRoom(null);
        }}
        maxWidthClassName="max-w-xl"
      >
        {memberMgmtRoom && (
          <>
            <DialogHeader onClose={() => setMemberMgmtRoom(null)}>
              <DialogTitle>Members · {memberMgmtRoom.name}</DialogTitle>
              <DialogDescription>
                Add or remove citizens, department officers, or managers in this chatroom. Centre
                administrators always have access.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    Add people
                  </span>
                  {memberSelectedIds.length > 0 && (
                    <Button
                      size="sm"
                      disabled={isBusy(`members-add-${memberMgmtRoom.id}`) || !isOnline}
                      onClick={() => void handleAddMembersToRoom(memberSelectedIds)}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Add selected ({memberSelectedIds.length})</span>
                    </Button>
                  )}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                  <Input
                    type="search"
                    value={memberAddSearch}
                    onChange={(e) => setMemberAddSearch(e.target.value)}
                    placeholder="Search active users by name, email, phone, or ID"
                    className="w-full py-2 pl-8 pr-3 text-xs"
                  />
                </div>

                <div className="max-h-48 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {nonMemberCandidates.length === 0 ? (
                    <div className="p-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                      {activeChatroomUsers.every((u) => memberIdsInRoom.has(u.id))
                        ? 'All active users are already members of this room.'
                        : 'No matching users available to add.'}
                    </div>
                  ) : (
                    nonMemberCandidates.map((u) => {
                      const selected = memberSelectedIds.includes(u.id);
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
                                setMemberSelectedIds((prev) =>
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
                            disabled={isBusy(`members-add-${memberMgmtRoom.id}`) || !isOnline}
                            onClick={() => void handleAddMembersToRoom([u.id])}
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
                  <span>Current members ({memberMgmtList.length})</span>
                  {memberMgmtLoading && (
                    <span className="text-[11px] font-normal text-neutral-500">Refreshing…</span>
                  )}
                </div>

                {memberMgmtList.length === 0 ? (
                  <p className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    No members added yet. Add citizens or officers above to grant them access.
                  </p>
                ) : (
                  <ul className="max-h-56 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                    {memberMgmtList.map((m) => (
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
                          disabled={isBusy(`member-rm-${m.id}`) || !isOnline}
                          onClick={() => void handleRemoveMemberFromRoom(m.id)}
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
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMemberMgmtRoom(null)}
              >
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};
