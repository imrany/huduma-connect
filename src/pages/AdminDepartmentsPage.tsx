import {Link, useNavigate} from '@tanstack/react-router';
import {
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  Pencil,
  Plus,
  QrCode,
  ScanFace,
  Search,
  Trash2,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_BTN,
  ADMIN_ROW_SOLID_DANGER,
  ADMIN_TABLE_SURFACE,
  AdminContextMenu,
  AdminEmptyState,
  AdminEntityBadge,
  AdminMenuChevronTrigger,
  AdminSection,
  AdminStatusText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input} from '../components/ui/input.tsx';
import {SkeletonTable} from '../components/ui/skeleton.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type AdminOverviewData} from '../lib/api.ts';

type Dept = AdminOverviewData['departments'][number];

export const AdminDepartmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const {ready, isOnline, canManageDepartments} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const [deskSearch, setDeskSearch] = useState('');
  const [deskMenu, setDeskMenu] = useState<{
    dept: Dept;
    kind: 'approved' | 'pending';
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [deptToDelete, setDeptToDelete] = useState<Dept | null>(null);
  const [deptToDeny, setDeptToDeny] = useState<Dept | null>(null);

  const nonGeneralDepts = useMemo(
    () => (data?.departments || []).filter((d) => !d.isGeneral),
    [data?.departments],
  );
  const pendingDepts = useMemo(
    () => nonGeneralDepts.filter((d) => d.isApproved === false),
    [nonGeneralDepts],
  );
  const approvedDepts = useMemo(
    () => nonGeneralDepts.filter((d) => d.isApproved !== false),
    [nonGeneralDepts],
  );

  const filteredApprovedDepts = useMemo(() => {
    const q = deskSearch.trim().toLowerCase();
    if (!q) return approvedDepts;
    return approvedDepts.filter((d) =>
      [d.name, d.shortCode, d.description, d.counterNumber, d.floorWing, d.companyEmail].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  }, [approvedDepts, deskSearch]);

  if (!ready) return null;

  const handleApproveDepartment = (dept: Dept) =>
    runAction(
      `dept-${dept.id}`,
      async () => {
        await api.approveDepartment(dept.id);
        await refreshAll();
        return `${dept.name} approved and now active.`;
      },
      'Failed to approve department',
    );

  const handleDenyDepartment = (dept: Dept) =>
    runAction(
      `dept-${dept.id}`,
      async () => {
        await api.denyDepartment(dept.id);
        await refreshAll();
        return `Denied and removed ${dept.name}.`;
      },
      'Failed to deny department',
      'info',
    );

  return (
    <AdminLayout
      title="Service desks"
      description="Approve incoming agency registrations, manage active desks, and configure citizen face checks."
      breadcrumbs={[{label: 'Operations'}, {label: 'Service desks'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      {pendingDepts.length > 0 && (
        <section className="border-t border-amber-300/80 pt-6 dark:border-amber-900/60">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-black dark:text-white">
            <Clock className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden />
            <span>Waiting for approval ({pendingDepts.length})</span>
          </h2>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            Approving activates the desk and notifies its officer. Denying permanently removes the
            registration and the pending officer account.
          </p>
          <ul className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
            {pendingDepts.map((dept) => {
              const menuOpen = deskMenu?.kind === 'pending' && deskMenu.dept.id === dept.id;
              return (
                <li
                  key={dept.id}
                  onContextMenu={
                    canManageDepartments
                      ? (e) => {
                          e.preventDefault();
                          setDeskMenu({
                            dept,
                            kind: 'pending',
                            x: e.clientX,
                            y: e.clientY,
                            viaButton: false,
                          });
                        }
                      : undefined
                  }
                  className={`flex items-center justify-between gap-4 px-2 py-4 transition sm:px-3 ${
                    menuOpen
                      ? 'bg-amber-50/75 dark:bg-amber-950/35'
                      : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <AdminEntityBadge entity={dept} />
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-bold">
                        {dept.name}{' '}
                        <span className="font-mono text-xs text-red-600 dark:text-red-400">
                          {dept.shortCode}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        {dept.description}
                      </p>
                      <p className="break-words text-xs text-neutral-500 dark:text-neutral-400">
                        {[
                          dept.officeLocation,
                          dept.counterNumber && `Counter: ${dept.counterNumber}`,
                          dept.companyEmail,
                          dept.companyPhone,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  {canManageDepartments ? (
                    <AdminMenuChevronTrigger
                      open={menuOpen}
                      disabled={isBusy(`dept-${dept.id}`) || !isOnline}
                      ariaLabel={`Actions for ${dept.name}`}
                      onTriggerClick={(e) => {
                        e.stopPropagation();
                        if (menuOpen && deskMenu.viaButton) {
                          setDeskMenu(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        setDeskMenu({
                          dept,
                          kind: 'pending',
                          x: rect.right - 240,
                          y: rect.bottom + 6,
                          viaButton: true,
                        });
                      }}
                    />
                  ) : (
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      Desk approval right required
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AdminSection
        title="Active service desks"
        description={
          data
            ? `${approvedDepts.length} registered · Right-click any row or click its chevron for actions`
            : undefined
        }
        actions={
          canManageDepartments && (
            <Link
              to="/admin/departments/new"
              className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add department</span>
            </Link>
          )
        }
      >
        {approvedDepts.length > 0 && (
          <div className="py-3">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <Input
                type="search"
                aria-label="Filter service desks"
                value={deskSearch}
                onChange={(e) => setDeskSearch(e.target.value)}
                placeholder="Search desks by name, code, counter, or email"
                className="w-full py-2 pl-8 pr-3 text-xs"
              />
            </div>
          </div>
        )}

        {!data ? (
          isLoading ? (
            <SkeletonTable rows={5} columns={4} label="Loading service desks" />
          ) : (
            <AdminEmptyState>No service desk data loaded.</AdminEmptyState>
          )
        ) : filteredApprovedDepts.length === 0 ? (
          <AdminEmptyState>
            <p>{deskSearch.trim() ? 'No desks match your search.' : 'No active departments yet.'}</p>
            {canManageDepartments && !deskSearch.trim() && (
              <Link
                to="/admin/departments/new"
                className={`${ADMIN_ROW_BTN} mt-3 border-neutral-200 bg-white text-neutral-800 hover:border-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add department room</span>
              </Link>
            )}
          </AdminEmptyState>
        ) : (
          <ul className={`divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
            {filteredApprovedDepts.map((d) => {
              const menuOpen = deskMenu?.kind === 'approved' && deskMenu.dept.id === d.id;
              return (
                <li
                  key={d.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setDeskMenu({
                      dept: d,
                      kind: 'approved',
                      x: e.clientX,
                      y: e.clientY,
                      viaButton: false,
                    });
                  }}
                  className={`flex items-start justify-between gap-4 px-2 py-4 transition sm:px-3 ${
                    menuOpen
                      ? 'bg-white/65 dark:bg-neutral-900/75'
                      : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <AdminEntityBadge entity={d} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-black dark:text-white">
                          {d.name}
                        </span>
                        <AdminStatusText blocked={d.isBlocked} />
                        {d.requiresFaceVerification && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <ScanFace className="h-3 w-3" aria-hidden />
                            <span>Face ID required</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 break-words text-xs text-neutral-600 dark:text-neutral-400">
                        {[
                          d.shortCode,
                          d.counterNumber,
                          d.floorWing,
                          d.officeLocation || 'Main Centre',
                          d.companyEmail,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                        {d.clientCount ?? 0} client{(d.clientCount ?? 0) === 1 ? '' : 's'} ·{' '}
                        {d.messageCount ?? 0} messages · {d.openInquiries ?? 0} open
                      </p>
                    </div>
                  </div>

                  <AdminMenuChevronTrigger
                    open={menuOpen}
                    ariaLabel={`Actions for ${d.name}`}
                    onTriggerClick={(e) => {
                      e.stopPropagation();
                      if (menuOpen && deskMenu.viaButton) {
                        setDeskMenu(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      setDeskMenu({
                        dept: d,
                        kind: 'approved',
                        x: rect.right - 240,
                        y: rect.bottom + 6,
                        viaButton: true,
                      });
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </AdminSection>

      {deskMenu && (() => {
        const d = deskMenu.dept;
        const busy = isBusy(`dept-${d.id}`) || !isOnline;
        const items: AdminMenuEntry[] =
          deskMenu.kind === 'pending'
            ? [
                {id: 'hdr-desk', heading: d.name},
                {
                  id: 'approve-desk',
                  label: isBusy(`dept-${d.id}`) ? 'Approving…' : 'Approve desk',
                  icon: <CheckCircle2 />,
                  disabled: busy,
                  onSelect: () => void handleApproveDepartment(d),
                },
                {id: 'sep-danger', separator: true},
                {
                  id: 'deny-desk',
                  label: 'Deny & remove…',
                  icon: <Trash2 />,
                  danger: true,
                  disabled: busy,
                  onSelect: () => setDeptToDeny(d),
                },
              ]
            : [
                {id: 'hdr-desk', heading: d.name},
                {
                  id: 'desk-chats',
                  label: 'Open desk chats',
                  icon: <MessageSquare />,
                  onSelect: () =>
                    void navigate({to: '/channels/$channelId', params: {channelId: d.slug}}),
                },
                {
                  id: 'desk-public',
                  label: 'View public page',
                  icon: <ExternalLink />,
                  onSelect: () =>
                    void navigate({to: '/departments/$slug', params: {slug: d.slug}}),
                },
                ...(canManageDepartments
                  ? ([
                      {id: 'sep-manage', separator: true},
                      {
                        id: 'desk-poster',
                        label: 'Desk poster & QR',
                        icon: <QrCode />,
                        onSelect: () =>
                          void navigate({
                            to: '/poster',
                            search: {type: 'department', dept: d.slug},
                          }),
                      },
                      {
                        id: 'desk-edit',
                        label: 'Edit desk settings',
                        icon: <Pencil />,
                        onSelect: () =>
                          void navigate({
                            to: '/department-settings',
                            search: {dept: d.slug},
                          }),
                      },
                      {
                        id: 'desk-face-req',
                        label: d.requiresFaceVerification
                          ? 'Disable required face check'
                          : 'Require citizen face check',
                        icon: <ScanFace />,
                        disabled: busy,
                        onSelect: () =>
                          void runAction(
                            `dept-${d.id}`,
                            async () => {
                              await api.updateDepartmentVerificationRequirement(
                                d.id,
                                !d.requiresFaceVerification,
                              );
                              await refreshAll();
                              return d.requiresFaceVerification
                                ? `${d.name} no longer requires citizen face verification before messaging.`
                                : `${d.name} now requires citizen face verification before messaging.`;
                            },
                            'Failed to update face verification requirement',
                          ),
                      },
                      {
                        id: 'desk-block',
                        label: d.isBlocked ? 'Unblock desk' : 'Block desk',
                        icon: d.isBlocked ? <CheckCircle2 /> : <Ban />,
                        disabled: busy,
                        onSelect: () =>
                          void runAction(
                            `dept-${d.id}`,
                            async () => {
                              await api.updateDepartmentBlock(d.id, !d.isBlocked);
                              await refreshAll();
                              return d.isBlocked
                                ? `${d.name} unblocked.`
                                : `${d.name} blocked. Citizens cannot join or send messages.`;
                            },
                            'Failed to update department status',
                            d.isBlocked ? 'success' : 'warning',
                          ),
                      },
                      {id: 'sep-danger', separator: true},
                      {
                        id: 'desk-remove',
                        label: 'Remove desk…',
                        icon: <Trash2 />,
                        danger: true,
                        disabled: busy,
                        onSelect: () => setDeptToDelete(d),
                      },
                    ] satisfies AdminMenuEntry[])
                  : []),
              ];

        return (
          <AdminContextMenu
            x={deskMenu.x}
            y={deskMenu.y}
            ariaLabel={`Actions for ${d.name}`}
            items={items}
            onClose={() => setDeskMenu(null)}
          />
        );
      })()}

      {/* Remove active desk confirmation */}
      <Dialog
        open={Boolean(deptToDelete)}
        onOpenChange={(open) => {
          if (!open && deptToDelete && !isBusy(`dept-${deptToDelete.id}`)) {
            setDeptToDelete(null);
          }
        }}
        maxWidthClassName="max-w-md"
      >
        {deptToDelete && (
          <>
            <DialogHeader
              onClose={() => !isBusy(`dept-${deptToDelete.id}`) && setDeptToDelete(null)}
            >
              <DialogTitle>Remove {deptToDelete.name}?</DialogTitle>
              <DialogDescription>
                This permanently removes the service desk and its chatroom history, and
                automatically demotes any managing officer accounts assigned to it to citizen
                accounts. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy(`dept-${deptToDelete.id}`)}
                onClick={() => setDeptToDelete(null)}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isBusy(`dept-${deptToDelete.id}`) || !isOnline}
                onClick={async () => {
                  const target = deptToDelete;
                  const ok = await runAction(
                    `dept-${target.id}`,
                    async () => {
                      const res = await api.deleteDepartment(target.id);
                      await refreshAll();
                      const count = res.demotedCount ?? 0;
                      return count > 0
                        ? `Removed ${target.name} and demoted ${count} managing officer account${count === 1 ? '' : 's'} to citizen.`
                        : `Removed ${target.name}.`;
                    },
                    'Failed to remove department',
                    'info',
                  );
                  if (ok) setDeptToDelete(null);
                }}
                className={ADMIN_ROW_SOLID_DANGER}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isBusy(`dept-${deptToDelete.id}`) ? 'Removing…' : 'Remove desk'}</span>
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* Deny pending desk confirmation */}
      <Dialog
        open={Boolean(deptToDeny)}
        onOpenChange={(open) => {
          if (!open && deptToDeny && !isBusy(`dept-${deptToDeny.id}`)) {
            setDeptToDeny(null);
          }
        }}
        maxWidthClassName="max-w-md"
      >
        {deptToDeny && (
          <>
            <DialogHeader
              onClose={() => !isBusy(`dept-${deptToDeny.id}`) && setDeptToDeny(null)}
            >
              <DialogTitle>Deny {deptToDeny.name}?</DialogTitle>
              <DialogDescription>
                This permanently removes the registration and its pending officer account.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy(`dept-${deptToDeny.id}`)}
                onClick={() => setDeptToDeny(null)}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isBusy(`dept-${deptToDeny.id}`) || !isOnline}
                onClick={async () => {
                  const target = deptToDeny;
                  const ok = await handleDenyDepartment(target);
                  if (ok) setDeptToDeny(null);
                }}
                className={ADMIN_ROW_SOLID_DANGER}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {isBusy(`dept-${deptToDeny.id}`) ? 'Removing…' : 'Deny & remove'}
                </span>
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </AdminLayout>
  );
};
