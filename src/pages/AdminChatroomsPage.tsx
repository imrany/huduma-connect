import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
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
  Users,
  X,
} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROLE_LABELS,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  AdminField,
  AdminSection,
  AdminStatusText,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {ChatroomMembersDialog} from '../components/ChatroomMembersDialog.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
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
import {api, type CustomChatroom} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';

type RoomMenuEntry =
  | {
      id: string;
      label: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | {id: string; heading: string}
  | {id: string; separator: true};

const RoomContextMenu: React.FC<{
  x: number;
  y: number;
  ariaLabel: string;
  items: RoomMenuEntry[];
  onClose: () => void;
}> = ({x, y, ariaLabel, items, onClose}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [pos, setPos] = useState({left: x, top: y});

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const {width, height} = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.max(pad, Math.min(x, window.innerWidth - width - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - height - pad)),
    });
  }, [x, y]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({
      preventScroll: true,
    });
  }, []);

  useEffect(() => {
    const close = () => onCloseRef.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const els = Array.from(
        ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
      );
      if (els.length === 0) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
      els[next].focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest('[data-room-menu-trigger]')) return;
      if (!ref.current?.contains(target)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      style={{left: pos.left, top: pos.top}}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[70] w-56 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
    >
      {items.map((item) =>
        'separator' in item ? (
          <div
            key={item.id}
            role="separator"
            className="mx-2 my-1 h-px bg-neutral-200 dark:bg-neutral-800"
          />
        ) : 'heading' in item ? (
          <div
            key={item.id}
            className="truncate px-3 py-1 text-[11px] font-semibold tracking-wide text-neutral-400 dark:text-neutral-500"
          >
            {item.heading}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={`mx-1.5 flex w-[calc(100%-12px)] items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-[13px] font-medium focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
              item.danger
                ? 'text-red-600 hover:bg-red-600 hover:text-white focus:bg-red-600 focus:text-white dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white'
                : 'text-neutral-800 hover:bg-neutral-900 hover:text-white focus:bg-neutral-900 focus:text-white dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus:bg-neutral-800'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
          </button>
        ),
      )}
    </div>
  );
};

export const AdminChatroomsPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/admin/chatrooms'});
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();
  const backNav = useGoBack('/admin', 'admin console', {
    isAuthenticated: Boolean(user),
  });

  const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');
  const isReadOnlyManager = user?.role === 'manager' && !canManageChatrooms;
  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';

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

  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const handledCreateSearchRef = useRef<string | null>(null);
  const [showChatroomForm, setShowChatroomForm] = useState(false);
  const [editingChatroom, setEditingChatroom] = useState<CustomChatroom | null>(null);
  const [roomSearch, setRoomSearch] = useState('');
  const [chatroomForm, setChatroomForm] = useState({
    name: '',
    description: '',
    rules: '',
    isGeneral: false,
    isPublic: false,
  });
  const [chatroomInitialMemberIds, setChatroomInitialMemberIds] = useState<number[]>([]);
  const [chatroomInitialSearch, setChatroomInitialSearch] = useState('');
  const [chatroomFormError, setChatroomFormError] = useState<string | null>(null);
  const [memberMgmtRoom, setMemberMgmtRoom] = useState<CustomChatroom | null>(null);
  const [roomMenu, setRoomMenu] = useState<{
    room: CustomChatroom;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [deleteConfirmRoom, setDeleteConfirmRoom] = useState<CustomChatroom | null>(null);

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
      description: '',
      rules: '',
      isGeneral: false,
      isPublic: false,
    });
    setChatroomInitialMemberIds([]);
    setChatroomInitialSearch('');
    setChatroomFormError(null);
  };

  const focusChatroomForm = () => {
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      nameInputRef.current?.focus({preventScroll: true});
    }, 60);
  };

  const openCreateChatroom = () => {
    resetChatroomForm();
    setShowChatroomForm(true);
    focusChatroomForm();
  };

  const openCreateGeneralChatroom = () => {
    setEditingChatroom(null);
    setChatroomForm({
      name: 'General Lobby',
      description: 'Centre reception lobby for citizens, department officers, and administrators.',
      rules: '',
      isGeneral: true,
      isPublic: true,
    });
    setChatroomInitialMemberIds([]);
    setChatroomInitialSearch('');
    setChatroomFormError(null);
    setShowChatroomForm(true);
    focusChatroomForm();
  };

  const openEditChatroom = (room: CustomChatroom) => {
    setEditingChatroom(room);
    setChatroomForm({
      name: room.name,
      description: room.description,
      rules: room.rules || '',
      isGeneral: Boolean(room.isGeneral),
      isPublic: Boolean(room.isPublic),
    });
    setChatroomInitialMemberIds([]);
    setChatroomFormError(null);
    setShowChatroomForm(true);
    focusChatroomForm();
  };

  useEffect(() => {
    if (isAuthLoading || !canManageChatrooms || !search.create) return;
    if (handledCreateSearchRef.current === search.create) return;
    handledCreateSearchRef.current = search.create;
    if (search.create === 'general') {
      openCreateGeneralChatroom();
    } else {
      openCreateChatroom();
    }
    void navigate({to: '/admin/chatrooms', search: {}, replace: true});
  }, [isAuthLoading, canManageChatrooms, search.create, navigate]);

  const handleSaveChatroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageChatrooms) return;
    setChatroomFormError(null);
    const cleanName = chatroomForm.name.trim().replace(/^#+/, '').trim();
    const cleanDesc = chatroomForm.description.trim();
    if (!cleanName || !cleanDesc) {
      setChatroomFormError('Chatroom name and description are required.');
      return;
    }

    const form = new FormData();
    form.append('name', cleanName);
    form.append('description', cleanDesc);
    form.append('rules', chatroomForm.rules);
    form.append('isPublic', String(chatroomForm.isPublic));

    if (editingChatroom) {
      if (editingChatroom.logoUrl) form.append('removeLogo', 'true');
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

  const openMemberManager = (room: CustomChatroom) => {
    setMemberMgmtRoom(room);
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

        {canManageChatrooms && data && !generalRoom && (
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
          title="Chatrooms"
          description={
            data
              ? `${customChatrooms.length} ${customChatrooms.length === 1 ? 'chatroom' : 'chatrooms'} (${roomStats.publicCount} public · ${roomStats.privateCount} private) · Right-click any row or click its chevron for options`
              : 'Public reception and private centre chatrooms'
          }
          actions={
            canManageChatrooms && (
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
          {canManageChatrooms && showChatroomForm && (
            <form
              ref={formRef}
              onSubmit={(e) => void handleSaveChatroom(e)}
              className="border-b border-neutral-200 py-6 dark:border-neutral-800"
            >
              <div className="mx-auto max-w-3xl space-y-5">
                <div>
                  <h3 className="font-display text-lg font-bold text-black dark:text-white">
                    {editingChatroom
                      ? editingChatroom.isGeneral
                        ? `Edit #general (${editingChatroom.name})`
                        : `Edit #${editingChatroom.name}`
                      : chatroomForm.isGeneral
                        ? 'Create #general chatroom'
                        : 'Create a chatroom'}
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
                        }))
                      }
                      className={`rounded-xl border px-4 py-3 text-left transition ${
                        !chatroomForm.isGeneral
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/30'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                        <Hash className="h-3.5 w-3.5 text-red-600" />
                        <span>Custom chatroom</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        Topic room, clinic group, or staff coordination channel.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setChatroomForm((p) => ({
                          ...p,
                          isGeneral: true,
                          name: p.name.trim() ? p.name : 'General Lobby',
                          description: p.description.trim()
                            ? p.description
                            : 'Centre reception lobby for citizens, department officers, and administrators.',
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

                <div className="grid gap-4">
                  <AdminField label="Chatroom name *">
                    <div className="relative">
                      <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                      <Input
                        ref={nameInputRef}
                        required
                        placeholder={
                          chatroomForm.isGeneral
                            ? 'general'
                            : 'e.g. youth-clinic-coordinators'
                        }
                        value={chatroomForm.name}
                        onChange={(e) =>
                          setChatroomForm((p) => ({...p, name: e.target.value}))
                        }
                        className="w-full py-2 pl-8 pr-3 text-sm"
                      />
                    </div>
                  </AdminField>

                  <AdminField label="Purpose / description *">
                    <Input
                      required
                      placeholder="What this channel is used for"
                      value={chatroomForm.description}
                      onChange={(e) =>
                        setChatroomForm((p) => ({...p, description: e.target.value}))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField label="Room guidelines (optional)">
                    <Textarea
                      rows={2}
                      placeholder="Optional channel rules or etiquette"
                      value={chatroomForm.rules}
                      onChange={(e) =>
                        setChatroomForm((p) => ({...p, rules: e.target.value}))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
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
              {customChatrooms.length === 0 ? (
                canManageChatrooms ? (
                  <div className="space-y-3">
                    <p>No chatrooms created yet.</p>
                    {!showChatroomForm && (
                      <button
                        type="button"
                        onClick={openCreateChatroom}
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Create chatroom</span>
                      </button>
                    )}
                  </div>
                ) : (
                  'No public chatrooms exist yet and you have not been added to any private chatrooms.'
                )
              ) : (
                'No chatrooms match your search.'
              )}
            </AdminEmptyState>
          ) : (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredChatrooms.map((room) => {
                const members = room.members || [];
                const menuOpen = roomMenu?.room.id === room.id;
                const roomDisplayTitle = room.isGeneral ? '#general' : `#${room.name}`;
                return (
                  <li
                    key={room.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setRoomMenu({
                        room,
                        x: e.clientX,
                        y: e.clientY,
                        viaButton: false,
                      });
                    }}
                    className={`flex items-center justify-between gap-4 rounded-lg px-2 py-3.5 transition sm:px-3 ${
                      menuOpen
                        ? 'bg-neutral-100/80 dark:bg-neutral-900/80'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        aria-hidden
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        <Hash className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-black dark:text-white">
                            {roomDisplayTitle}
                          </span>
                          {room.isGeneral &&
                            room.name.trim() &&
                            room.name.trim().toLowerCase() !== 'general' && (
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                · {room.name}
                              </span>
                            )}
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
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
                          {room.isBlocked && <AdminStatusText blocked />}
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

                    <button
                      type="button"
                      data-room-menu-trigger={room.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (menuOpen && roomMenu.viaButton) {
                          setRoomMenu(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        setRoomMenu({
                          room,
                          x: rect.right - 224,
                          y: rect.bottom + 6,
                          viaButton: true,
                        });
                      }}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      aria-label={`Actions for ${roomDisplayTitle}`}
                      title="Actions (or right-click row)"
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${ADMIN_FOCUS_RING} ${
                        menuOpen
                          ? 'border-neutral-400 bg-neutral-200 text-black dark:border-neutral-600 dark:bg-neutral-800 dark:text-white'
                          : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-white'
                      }`}
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-150 ${
                          menuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminSection>
      </main>

      {/* Manage Custom Chatroom Members */}
      <ChatroomMembersDialog
        room={memberMgmtRoom}
        onClose={() => setMemberMgmtRoom(null)}
        isOnline={isOnline}
        currentUserId={user.id}
        users={allUsers}
        initialMembers={memberMgmtRoom?.members}
        onMembersChanged={refreshAll}
      />

      {/* Chatroom row context menu (right-click or chevron-down) */}
      {roomMenu && (() => {
        const room = roomMenu.room;
        const roomLabel = room.isGeneral ? '#general' : `#${room.name}`;
        const busy = isBusy(`chatroom-${room.id}`);
        const items: RoomMenuEntry[] = [
          {id: 'hdr-room', heading: roomLabel},
          {
            id: 'open-chat',
            label: 'Open chat',
            icon: <MessageSquare />,
            onSelect: () =>
              void navigate({
                to: '/channels/$channelId',
                params: {channelId: room.slug},
              }),
          },
        ];

        if (canManageChatrooms) {
          items.push(
            {
              id: 'manage-members',
              label: room.isPublic
                ? 'Manage members'
                : `Manage members (${room.memberCount})`,
              icon: <Users />,
              onSelect: () => openMemberManager(room),
            },
            {
              id: 'edit-room',
              label: 'Edit chatroom',
              icon: <Pencil />,
              onSelect: () => openEditChatroom(room),
            },
            {
              id: 'toggle-block',
              label: room.isBlocked ? 'Unblock chatroom' : 'Block chatroom',
              icon: <Ban />,
              disabled: busy || !isOnline,
              onSelect: () => void handleToggleChatroomBlock(room),
            },
            {id: 'sep-danger', separator: true},
            {
              id: 'delete-room',
              label: 'Delete chatroom',
              icon: <Trash2 />,
              danger: true,
              disabled: busy || !isOnline,
              onSelect: () => setDeleteConfirmRoom(room),
            },
          );
        }

        return (
          <RoomContextMenu
            x={roomMenu.x}
            y={roomMenu.y}
            ariaLabel={`Actions for ${roomLabel}`}
            items={items}
            onClose={() => setRoomMenu(null)}
          />
        );
      })()}

      {/* Delete chatroom confirmation */}
      <Dialog
        open={Boolean(deleteConfirmRoom)}
        onOpenChange={(open) => {
          if (!open) setDeleteConfirmRoom(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {deleteConfirmRoom && (
          <>
            <DialogHeader onClose={() => setDeleteConfirmRoom(null)}>
              <DialogTitle>
                Delete {deleteConfirmRoom.isGeneral ? '#general' : `#${deleteConfirmRoom.name}`}?
              </DialogTitle>
              <DialogDescription>
                This permanently removes the chatroom, its member list, and all messages in it.
                This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteConfirmRoom(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={isBusy(`chatroom-${deleteConfirmRoom.id}`) || !isOnline}
                onClick={() => {
                  const target = deleteConfirmRoom;
                  setDeleteConfirmRoom(null);
                  void handleDeleteChatroom(target);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete chatroom</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};
