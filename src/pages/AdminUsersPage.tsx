import {Link, useNavigate} from '@tanstack/react-router';
import {
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  LockOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_BTN,
  ADMIN_ROW_NEUTRAL,
  ADMIN_ROW_OK,
  ADMIN_ROW_SOLID_DANGER,
  ADMIN_TABLE_HEAD,
  ADMIN_TABLE_SURFACE,
  AdminContextMenu,
  AdminEmptyState,
  AdminMenuChevronTrigger,
  AdminSection,
  AdminStatusText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {SkeletonTable} from '../components/ui/skeleton.tsx';
import {
  ADMIN_ROLE_LABELS,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, maskValue, type AdminOverviewData, type UserRole} from '../lib/api.ts';
import {formatKenyanNationalIdKind} from '../lib/nationalId.ts';
import {formatManagerRightsSummary} from '../lib/permissions.ts';

type AdminUserRow = AdminOverviewData['users'][number];

const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400';

export const AdminUsersPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    user: currentUser,
    ready,
    isOnline,
    isAdminAccount,
    canManageUsers,
  } = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [revealedUserIds, setRevealedUserIds] = useState<Record<number, boolean>>({});
  const [pendingRoleChanges, setPendingRoleChanges] = useState<Record<number, UserRole>>({});
  const [userMenu, setUserMenu] = useState<{
    target: AdminUserRow;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [userToDelete, setUserToDelete] = useState<AdminUserRow | null>(null);

  const approvedDepts = useMemo(
    () => (data?.departments || []).filter((d) => !d.isGeneral && d.isApproved !== false),
    [data?.departments],
  );

  const deptMap = useMemo(
    () => new Map((data?.departments || []).map((d) => [d.id, d])),
    [data?.departments],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return (data?.users || []).filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return [u.name, u.email, u.phone, u.nationalId, u.location].some((v) =>
        v?.toLowerCase().includes(q),
      );
    });
  }, [data?.users, userSearch, roleFilter]);

  if (!ready) return null;

  const isRowRevealed = (userId: number) => Boolean(revealedUserIds[userId]);
  const toggleRevealUser = (userId: number) => {
    setRevealedUserIds((prev) => ({...prev, [userId]: !prev[userId]}));
  };

  return (
    <AdminLayout
      title="Users directory"
      description="Manage citizen, department officer, manager, and administrator accounts across the centre."
      breadcrumbs={[{label: 'Members & Compliance'}, {label: 'Users directory'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      <AdminSection
        title="Accounts"
        description={
          data
            ? `${filteredUsers.length} of ${(data.users || []).length} account${(data.users || []).length === 1 ? '' : 's'} shown · Contact details masked by default`
            : undefined
        }
        actions={
          canManageUsers && (
            <Link
              to="/admin/users/new"
              className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create account</span>
            </Link>
          )
        }
      >
        <div className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              aria-label="Search users"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, email, phone, National ID, or county"
              className="w-full py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <Select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-xs"
          >
            <option value="all">All roles</option>
            <option value="admin">Administrators</option>
            <option value="manager">Centre managers</option>
            <option value="department">Department officers</option>
            <option value="citizen">Citizens</option>
          </Select>
        </div>

        {!data ? (
          isLoading ? (
            <SkeletonTable rows={6} columns={5} label="Loading users" />
          ) : (
            <AdminEmptyState>
              {!isOnline ? 'Reconnect to load user directory.' : 'No user data loaded.'}
            </AdminEmptyState>
          )
        ) : filteredUsers.length === 0 ? (
          <AdminEmptyState>No users match your search.</AdminEmptyState>
        ) : (
          <div className={`overflow-x-auto ${ADMIN_TABLE_SURFACE}`}>
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead className={ADMIN_TABLE_HEAD}>
                <tr>
                  <th className={TH}>User</th>
                  <th className={TH}>ID &amp; location</th>
                  <th className={TH}>Role &amp; rights</th>
                  <th className={TH}>Department</th>
                  <th className={TH}>Status</th>
                  <th className={`${TH} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60">
                {filteredUsers.map((u) => {
                  const isTargetPrimaryAdmin = Boolean(u.isPrimaryAdmin);
                  const isSelf = Boolean(currentUser && u.id === currentUser.id);
                  const requiresFullAdmin = u.role === 'admin' || u.role === 'manager';
                  const isProtected =
                    isTargetPrimaryAdmin || isSelf || (!isAdminAccount && requiresFullAdmin);
                  const busy = isBusy(`user-${u.id}`) || !isOnline;
                  const revealed = isRowRevealed(u.id);
                  const pendingRole = pendingRoleChanges[u.id];
                  const menuOpen = userMenu?.target.id === u.id;
                  const assignedDept = u.departmentId ? deptMap.get(u.departmentId) : undefined;

                  return (
                    <tr
                      key={u.id}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setUserMenu({
                          target: u,
                          x: e.clientX,
                          y: e.clientY,
                          viaButton: false,
                        });
                      }}
                      className={`transition ${
                        menuOpen
                          ? 'bg-white/65 dark:bg-neutral-900/75'
                          : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                      }`}
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-start gap-2.5">
                          <UserAvatar
                            name={u.name}
                            color={u.avatarColor}
                            src={u.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-neutral-950 dark:text-white">
                              <span>{u.name}</span>
                              {u.isPrimaryAdmin && (
                                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                  · Primary
                                </span>
                              )}
                              {isSelf && (
                                <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                  · You
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                              {revealed ? u.email : maskValue(u.email, 'email')}
                            </div>
                            {u.phone && (
                              <div className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                                {revealed ? u.phone : maskValue(u.phone, 'phone')}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleRevealUser(u.id)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                            >
                              {revealed ? (
                                <>
                                  <EyeOff className="h-3 w-3" aria-hidden />
                                  <span>Hide details</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" aria-hidden />
                                  <span>Reveal</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top text-xs">
                        <div className="font-mono text-neutral-800 tabular-nums dark:text-neutral-200">
                          {u.nationalId
                            ? revealed
                              ? u.nationalId
                              : maskValue(u.nationalId, 'id')
                            : 'No ID'}
                        </div>
                        {u.nationalIdStatus && (
                          <div
                            className={`mt-0.5 text-[11px] font-semibold ${
                              u.nationalIdStatus === 'verified'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : u.nationalIdStatus === 'pending_review'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : u.nationalIdStatus === 'rejected'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {u.nationalIdStatus === 'verified'
                              ? `Verified ${formatKenyanNationalIdKind(u.nationalIdKind)}`
                              : u.nationalIdStatus === 'pending_review'
                                ? 'ID pending review'
                                : u.nationalIdStatus === 'rejected'
                                  ? 'ID rejected'
                                  : 'ID unverified'}
                          </div>
                        )}
                        {u.location && (
                          <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            {u.location}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-xs">
                        {canManageUsers && !isProtected ? (
                          <div className="space-y-1.5">
                            <Select
                              aria-label={`Role for ${u.name}`}
                              disabled={busy}
                              value={pendingRole ?? u.role}
                              onChange={(e) => {
                                const nextRole = e.target.value as UserRole;
                                if (nextRole === u.role) {
                                  setPendingRoleChanges((prev) => {
                                    const next = {...prev};
                                    delete next[u.id];
                                    return next;
                                  });
                                } else {
                                  setPendingRoleChanges((prev) => ({...prev, [u.id]: nextRole}));
                                }
                              }}
                              className="px-2 py-1 text-xs"
                            >
                              <option value="citizen">Citizen</option>
                              <option value="department">Department officer</option>
                              {isAdminAccount && <option value="manager">Centre manager</option>}
                              {isAdminAccount && <option value="admin">Administrator</option>}
                            </Select>

                            {pendingRole && pendingRole !== u.role && (
                              <div className="space-y-1.5 rounded-lg bg-amber-50/80 p-2 dark:bg-amber-950/35">
                                <p className="text-[11px] text-amber-900 dark:text-amber-200">
                                  Change to {ADMIN_ROLE_LABELS[pendingRole] || pendingRole}?
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      const ok = await runAction(
                                        `user-${u.id}`,
                                        async () => {
                                          await api.updateUserRole(u.id, {
                                            role: pendingRole,
                                            departmentId:
                                              pendingRole === 'department'
                                                ? u.departmentId || approvedDepts[0]?.id || null
                                                : null,
                                          });
                                          await refreshAll();
                                          return `Updated ${u.name}'s role to ${ADMIN_ROLE_LABELS[pendingRole] || pendingRole}.`;
                                        },
                                        'Failed to update role',
                                      );
                                      if (ok) {
                                        setPendingRoleChanges((prev) => {
                                          const next = {...prev};
                                          delete next[u.id];
                                          return next;
                                        });
                                      }
                                    }}
                                    className={ADMIN_ROW_OK}
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      setPendingRoleChanges((prev) => {
                                        const next = {...prev};
                                        delete next[u.id];
                                        return next;
                                      })
                                    }
                                    className={ADMIN_ROW_NEUTRAL}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {u.role === 'manager' && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span>{formatManagerRightsSummary(u.role, u.permissions)}</span>
                                {isAdminAccount && (
                                  <Link
                                    to="/admin/users/$userId/edit"
                                    params={{userId: String(u.id)}}
                                    className="font-semibold text-red-600 hover:underline dark:text-red-400"
                                  >
                                    Configure
                                  </Link>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-neutral-900 dark:text-neutral-100">
                              {ADMIN_ROLE_LABELS[u.role] || u.role}
                            </div>
                            {u.role === 'manager' && (
                              <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {formatManagerRightsSummary(u.role, u.permissions)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-xs">
                        {u.role === 'department' ? (
                          canManageUsers && !isProtected ? (
                            <Select
                              aria-label={`Department for ${u.name}`}
                              disabled={busy}
                              value={u.departmentId ? String(u.departmentId) : ''}
                              onChange={(e) => {
                                const nextDeptId = Number(e.target.value);
                                if (!nextDeptId) return;
                                void runAction(
                                  `user-${u.id}`,
                                  async () => {
                                    await api.updateUserRole(u.id, {
                                      role: 'department',
                                      departmentId: nextDeptId,
                                    });
                                    await refreshAll();
                                    return `Reassigned ${u.name}'s department desk.`;
                                  },
                                  'Failed to reassign department',
                                );
                              }}
                              className="px-2 py-1 text-xs"
                            >
                              <option value="">Select desk…</option>
                              {approvedDepts.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} ({d.shortCode})
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <span className="text-neutral-700 dark:text-neutral-300">
                              {assignedDept ? `${assignedDept.name} (${assignedDept.shortCode})` : 'Unassigned'}
                            </span>
                          )
                        ) : (
                          <span className="text-neutral-400 dark:text-neutral-500">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <AdminStatusText blocked={u.isBlocked} locked={u.isLocked} />
                        {u.isLocked && u.lockReason && (
                          <div className="mt-1 max-w-[160px] truncate text-[11px] text-amber-700 dark:text-amber-400">
                            {u.lockReason}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        <AdminMenuChevronTrigger
                          open={menuOpen}
                          disabled={busy}
                          ariaLabel={`Actions for ${u.name}`}
                          onTriggerClick={(e) => {
                            e.stopPropagation();
                            if (menuOpen && userMenu.viaButton) {
                              setUserMenu(null);
                              return;
                            }
                            const rect = e.currentTarget.getBoundingClientRect();
                            setUserMenu({
                              target: u,
                              x: rect.right - 240,
                              y: rect.bottom + 6,
                              viaButton: true,
                            });
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      {userMenu && (() => {
        const u = userMenu.target;
        const isTargetPrimaryAdmin = Boolean(u.isPrimaryAdmin);
        const isSelf = Boolean(currentUser && u.id === currentUser.id);
        const requiresFullAdmin = u.role === 'admin' || u.role === 'manager';
        const isProtected =
          isTargetPrimaryAdmin || isSelf || (!isAdminAccount && requiresFullAdmin);
        const busy = isBusy(`user-${u.id}`) || !isOnline;
        const revealed = isRowRevealed(u.id);

        const items: AdminMenuEntry[] = [
          {id: 'hdr-user', heading: u.name},
          {
            id: 'reveal-contact',
            label: revealed ? 'Mask contact details' : 'Reveal contact details',
            icon: revealed ? <EyeOff /> : <Eye />,
            onSelect: () => toggleRevealUser(u.id),
          },
          ...(isSelf
            ? [
                {
                  id: 'self-settings',
                  label: 'Open account settings',
                  icon: <Settings />,
                  onSelect: () => void navigate({to: '/settings'}),
                } satisfies AdminMenuEntry,
              ]
            : []),
          ...(canManageUsers && !isProtected
            ? ([
                {
                  id: 'edit-user',
                  label: u.role === 'manager' ? 'Edit details & rights' : 'Edit account & status',
                  icon: u.role === 'manager' ? <ShieldCheck /> : <Pencil />,
                  onSelect: () =>
                    void navigate({
                      to: '/admin/users/$userId/edit',
                      params: {userId: String(u.id)},
                    }),
                },
                ...(u.isLocked
                  ? [
                      {
                        id: 'unlock-user',
                        label: 'Unlock account',
                        icon: <LockOpen />,
                        disabled: busy,
                        onSelect: () =>
                          void runAction(
                            `user-${u.id}`,
                            async () => {
                              await api.updateUserRole(u.id, {unlockAccount: true});
                              await refreshAll();
                              return `Unlocked ${u.name}'s account.`;
                            },
                            'Failed to unlock account',
                          ),
                      } satisfies AdminMenuEntry,
                    ]
                  : []),
                {
                  id: 'block-user',
                  label: u.isBlocked ? 'Unblock account' : 'Block account',
                  icon: u.isBlocked ? <CheckCircle2 /> : <Ban />,
                  disabled: busy,
                  onSelect: () =>
                    void runAction(
                      `user-${u.id}`,
                      async () => {
                        await api.updateUserRole(u.id, {isBlocked: !u.isBlocked});
                        await refreshAll();
                        return u.isBlocked
                          ? `Unblocked ${u.name}.`
                          : `Blocked ${u.name}'s sign-in access.`;
                      },
                      'Failed to update account status',
                      u.isBlocked ? 'success' : 'warning',
                    ),
                },
                {id: 'sep-danger', separator: true},
                {
                  id: 'delete-user',
                  label: 'Delete account…',
                  icon: <Trash2 />,
                  danger: true,
                  disabled: busy,
                  onSelect: () => setUserToDelete(u),
                },
              ] satisfies AdminMenuEntry[])
            : []),
        ];

        return (
          <AdminContextMenu
            x={userMenu.x}
            y={userMenu.y}
            ariaLabel={`Actions for ${u.name}`}
            items={items}
            onClose={() => setUserMenu(null)}
          />
        );
      })()}

      <Dialog
        open={Boolean(userToDelete)}
        onOpenChange={(open) => {
          if (!open && userToDelete && !isBusy(`user-${userToDelete.id}`)) {
            setUserToDelete(null);
          }
        }}
        maxWidthClassName="max-w-md"
      >
        {userToDelete && (
          <>
            <DialogHeader
              onClose={() => !isBusy(`user-${userToDelete.id}`) && setUserToDelete(null)}
            >
              <DialogTitle>Delete {userToDelete.name}?</DialogTitle>
              <DialogDescription>
                This permanently removes the account and associated messages for{' '}
                {userToDelete.email}. This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy(`user-${userToDelete.id}`)}
                onClick={() => setUserToDelete(null)}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isBusy(`user-${userToDelete.id}`) || !isOnline}
                onClick={async () => {
                  const target = userToDelete;
                  const ok = await runAction(
                    `user-${target.id}`,
                    async () => {
                      await api.deleteUser(target.id);
                      await refreshAll();
                      return `Deleted ${target.name}.`;
                    },
                    'Failed to delete user',
                    'info',
                  );
                  if (ok) setUserToDelete(null);
                }}
                className={ADMIN_ROW_SOLID_DANGER}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isBusy(`user-${userToDelete.id}`) ? 'Deleting…' : 'Delete account'}</span>
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </AdminLayout>
  );
};
