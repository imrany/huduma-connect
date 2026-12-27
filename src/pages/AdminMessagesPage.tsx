import {useNavigate} from '@tanstack/react-router';
import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  globalFilteringFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type SortingState,
} from '@tanstack/react-table';
import {ArrowDown, ArrowUp, ArrowUpDown, Search, Trash2, X} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FOCUS_RING,
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_HEAD,
  ADMIN_TABLE_SURFACE,
  AdminConfirmButton,
  AdminEmptyState,
  AdminSection,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {SkeletonTable} from '../components/ui/skeleton.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  ADMIN_ROLE_LABELS,
  formatAdminDateTime,
  useAdminGuard,
  useAdminOverviewQuery,
} from '../lib/adminHelpers.ts';
import {api, type AdminOverviewData} from '../lib/api.ts';

type CommRow = AdminOverviewData['communications'][number];

const commTableFeatures = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns,
  sortFns,
});
const columnHelper = createColumnHelper<typeof commTableFeatures, CommRow>();
const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400';

export const AdminMessagesPage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const {user, ready, isOnline, canModerateMessages} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);

  const [globalFilter, setGlobalFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sorting, setSorting] = useState<SortingState>([]);

  const filteredComms = useMemo(() => {
    const rows = data?.communications || [];
    return rows.filter((r) => {
      if (channelFilter !== 'all' && r.channelSlug !== channelFilter) return false;
      if (statusFilter !== 'all' && (r.isGeneral || r.status !== statusFilter)) return false;
      return true;
    });
  }, [data?.communications, channelFilter, statusFilter]);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor('createdAt', {
          header: 'Time',
          cell: (info) => (
            <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {formatAdminDateTime(info.getValue())}
            </span>
          ),
        }),
        columnHelper.accessor('channelName', {
          header: 'Room',
          cell: (info) => (
            <button
              type="button"
              onClick={() =>
                void navigate({
                  to: '/channels/$channelId',
                  params: {channelId: info.row.original.channelSlug},
                })
              }
              className={`whitespace-nowrap text-left text-xs font-semibold text-red-600 hover:underline dark:text-red-400 ${ADMIN_FOCUS_RING}`}
            >
              {info.row.original.isGeneral ? '#general' : info.getValue()}
            </button>
          ),
        }),
        columnHelper.accessor('senderName', {
          header: 'Sender',
          cell: (info) => {
            const row = info.row.original;
            const asDept = Boolean(row.sendAsDepartment && row.senderDepartmentName);
            return (
              <div className="min-w-0">
                <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                  {asDept
                    ? `${row.senderDepartmentName} (${row.senderDepartmentShortCode || ''})`
                    : info.getValue()}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  {asDept
                    ? `Department · via ${info.getValue()}`
                    : ADMIN_ROLE_LABELS[row.senderRole] || row.senderRole}
                  {row.citizenName ? ` · Re: ${row.citizenName}` : ''}
                </div>
              </div>
            );
          },
        }),
        columnHelper.accessor('content', {
          header: 'Message',
          cell: (info) => (
            <div className="min-w-[200px] max-w-md">
              <p className="line-clamp-2 text-xs text-neutral-700 dark:text-neutral-300">
                {info.getValue() || '(Attachment only)'}
              </p>
              {info.row.original.attachmentName && (
                <div className="mt-0.5 text-xs text-sky-700 dark:text-sky-400">
                  Attachment: {info.row.original.attachmentName}
                </div>
              )}
            </div>
          ),
        }),
        columnHelper.accessor('status', {
          header: 'Status',
          cell: (info) =>
            info.row.original.isGeneral ? (
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Public</span>
            ) : (
              <span
                className={`whitespace-nowrap text-xs font-semibold ${
                  info.getValue() === 'resolved'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {info.getValue() === 'resolved' ? 'Resolved' : 'Open'}
              </span>
            ),
        }),
        ...(canModerateMessages
          ? [
              columnHelper.display({
                id: 'actions',
                header: () => <span className="sr-only">Actions</span>,
                cell: (info) => {
                  const row = info.row.original;
                  const canRemoveRow = !row.attachmentUrl || row.senderId === user?.id;
                  if (!canRemoveRow) {
                    return (
                      <span
                        title="Only the original sender can delete uploaded media"
                        className="whitespace-nowrap text-xs text-neutral-400"
                      >
                        Sender only
                      </span>
                    );
                  }
                  return (
                    <AdminConfirmButton
                      iconOnly
                      label={
                        row.attachmentUrl
                          ? 'Delete your message and uploaded media'
                          : 'Remove message'
                      }
                      confirmLabel="Delete"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      disabled={!isOnline}
                      onConfirm={async () => {
                        try {
                          await api.deleteMessage(row.id);
                          await refetch();
                          toast.success('Message removed.');
                        } catch (err) {
                          toast.error(adminErrorText(err, 'Unable to remove message'));
                        }
                      }}
                    />
                  );
                },
              }),
            ]
          : []),
      ]),
    [canModerateMessages, isOnline, navigate, refetch, toast, user?.id],
  );

  const table = useTable({
    features: commTableFeatures,
    data: filteredComms,
    columns,
    getRowId: (row) => String(row.id),
    state: {sorting, globalFilter},
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
  });

  if (!ready) return null;

  const hasMessageFilters =
    globalFilter !== '' || channelFilter !== 'all' || statusFilter !== 'all';

  return (
    <AdminLayout
      title="Messages & moderation"
      description="Monitor live inquiries and public lobby discussions across all centre rooms."
      breadcrumbs={[{label: 'Operations'}, {label: 'Messages'}]}
      onRefresh={() => void refetch()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      <AdminSection
        title="Live message log"
        description={
          data
            ? `${table.getRowModel().rows.length} message${table.getRowModel().rows.length === 1 ? '' : 's'} shown`
            : 'Recent activity across all rooms'
        }
      >
        <div className="grid gap-2 py-3 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              aria-label="Search messages"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Search messages or senders"
              className="w-full py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <Select
            aria-label="Filter by room"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-3 py-2 text-xs"
          >
            <option value="all">All rooms</option>
            {[...(data?.departments || []), ...(data?.customChatrooms || [])].map((d) => (
              <option key={d.id} value={d.slug}>
                {d.isGeneral ? '#general' : d.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </Select>
          {hasMessageFilters && (
            <button
              type="button"
              onClick={() => {
                setGlobalFilter('');
                setChannelFilter('all');
                setStatusFilter('all');
              }}
              className={ADMIN_ROW_NEUTRAL}
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {!data ? (
          isLoading ? (
            <SkeletonTable rows={6} columns={4} label="Loading messages" />
          ) : (
            <AdminEmptyState>
              {!isOnline ? 'Reconnect to load messages.' : 'No messages loaded.'}
            </AdminEmptyState>
          )
        ) : table.getRowModel().rows.length === 0 ? (
          <AdminEmptyState>
            {hasMessageFilters ? 'No messages match these filters.' : 'No messages yet.'}
          </AdminEmptyState>
        ) : (
          <div className={`overflow-x-auto ${ADMIN_TABLE_SURFACE}`}>
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead className={ADMIN_TABLE_HEAD}>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((header) => {
                      const sorted = header.column.getIsSorted();
                      const content = flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      );
                      const SortIcon =
                        sorted === 'asc'
                          ? ArrowUp
                          : sorted === 'desc'
                            ? ArrowDown
                            : ArrowUpDown;
                      return (
                        <th
                          key={header.id}
                          aria-sort={
                            sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : undefined
                          }
                          className={TH}
                        >
                          {header.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className={`flex items-center gap-1 hover:text-black dark:hover:text-white ${ADMIN_FOCUS_RING}`}
                            >
                              {content}
                              <SortIcon
                                className={`h-3 w-3 ${sorted ? 'text-red-600' : 'opacity-50'}`}
                              />
                            </button>
                          ) : (
                            content
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition hover:bg-white/45 dark:hover:bg-neutral-900/45"
                  >
                    {row.getAllCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 align-top">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>
    </AdminLayout>
  );
};
