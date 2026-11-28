import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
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
import {
  ArrowLeft,
  ArrowUpDown,
  Building2,
  ExternalLink,
  ImagePlus,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type AdminOverviewData, type UserRole} from '../lib/api.ts';

type AdminTab = 'communications' | 'staff' | 'notifications' | 'posters';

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

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isOnline} = useHuduma();

  const [tab, setTab] = useState<AdminTab>('communications');
  const [globalFilter, setGlobalFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create department state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [deptEmail, setDeptEmail] = useState('');
  const [deptPhone, setDeptPhone] = useState('');
  const [deptReg, setDeptReg] = useState('');
  const [deptLoc, setDeptLoc] = useState('');
  const [deptCounter, setDeptCounter] = useState('');
  const [deptColor, setDeptColor] = useState('#059669');
  const [deptLogo, setDeptLogo] = useState<File | null>(null);

  // Create officer / user state
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffNationalId, setStaffNationalId] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('department');
  const [staffDeptId, setStaffDeptId] = useState<number | ''>('');

  // Broadcast state
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastEmail, setBroadcastEmail] = useState(true);

  useEffect(() => {
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role !== 'admin') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, navigate]);

  const {data, isLoading, refetch} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && user.role === 'admin' && isOnline),
    queryFn: () => api.getAdminOverview(),
    refetchInterval: 15000,
  });

  const filteredComms = useMemo(() => {
    const rows = data?.communications || [];
    return rows.filter((r) => {
      if (channelFilter !== 'all' && r.channelSlug !== channelFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [data?.communications, channelFilter, statusFilter]);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor('createdAt', {
          header: 'Timestamp',
          cell: (info) => {
            const d = new Date(info.getValue());
            return (
              <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {d.toLocaleDateString()}{' '}
                {d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
              </span>
            );
          },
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
              className="text-left text-xs font-semibold text-red-600 hover:underline whitespace-nowrap"
            >
              {info.row.original.isGeneral ? '#general' : info.getValue()}
            </button>
          ),
        }),
        columnHelper.accessor('senderName', {
          header: 'Sender',
          cell: (info) => (
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-slate-900">
                {info.getValue()}
              </div>
              <div className="text-[11px] text-slate-500">
                {info.row.original.senderRole}
                {info.row.original.citizenName ? ` · Re: ${info.row.original.citizenName}` : ''}
              </div>
            </div>
          ),
        }),
        columnHelper.accessor('content', {
          header: 'Message',
          cell: (info) => (
            <div className="max-w-md">
              <p className="line-clamp-2 text-xs text-slate-700">
                {info.getValue() || '(Attachment only)'}
              </p>
              {info.row.original.attachmentName && (
                <div className="mt-0.5 text-[11px] text-sky-700">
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
              <span className="text-xs text-neutral-500">Public</span>
            ) : (
              <span
                className={`text-xs font-semibold ${
                  info.getValue() === 'resolved' ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {info.getValue() === 'resolved' ? 'Resolved' : 'Open Inquiry'}
              </span>
            ),
        }),
        columnHelper.display({
          id: 'actions',
          header: '',
          cell: (info) => (
            <button
              type="button"
              title="Remove message"
              onClick={async () => {
                await api.deleteMessage(info.row.original.id);
                await refetch();
                setFeedback('Message removed from channel.');
              }}
              className="rounded p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ),
        }),
      ]),
    [navigate, refetch],
  );

  const table = useTable({
    features: commTableFeatures,
    data: filteredComms,
    columns,
    state: {
      sorting,
      globalFilter,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
  });

  if (!user || user.role !== 'admin') return null;

  const kpis = data?.kpis;
  const nonGeneralDepts = (data?.departments || []).filter((d) => !d.isGeneral);

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append('name', deptName);
      form.append('shortCode', deptCode);
      form.append('description', deptDesc);
      form.append('companyEmail', deptEmail);
      form.append('companyPhone', deptPhone);
      form.append('registrationNumber', deptReg);
      form.append('officeLocation', deptLoc);
      form.append('counterNumber', deptCounter);
      form.append('accentColor', deptColor);
      if (deptLogo) form.append('logo', deptLogo);

      await api.createDepartment(form);
      setDeptName('');
      setDeptCode('');
      setDeptDesc('');
      setDeptEmail('');
      setDeptPhone('');
      setDeptReg('');
      setDeptLoc('');
      setDeptCounter('');
      setDeptLogo(null);
      await refetch();
      await queryClient.invalidateQueries({queryKey: ['channels']});
      setFeedback('New service department room created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create department');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      await api.createUser({
        name: staffName,
        email: staffEmail,
        phone: staffPhone,
        nationalId: staffNationalId,
        password: staffPassword,
        role: staffRole,
        departmentId: staffRole === 'department' ? Number(staffDeptId) : null,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffNationalId('');
      setStaffPassword('');
      await refetch();
      setFeedback('Account created and credentials logged via Nodemailer.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create user');
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await api.broadcastAnnouncement({
        title: broadcastTitle,
        content: broadcastBody,
        sendEmail: broadcastEmail,
      });
      setBroadcastTitle('');
      setBroadcastBody('');
      await refetch();
      setFeedback(
        `Announcement posted to #general · Web Push sent to ${res.pushSent} subscription(s) · ${res.emailsQueued} email(s) dispatched.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Broadcast failed');
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      {/* Clean 3-Zone Top Bar */}
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-4 shrink-0">
            <span className="font-display text-base font-bold text-black whitespace-nowrap">
              {data?.branding?.appName || 'Administrator Monitor'}
            </span>
          </div>

          <nav className="hidden items-center gap-6 md:flex">
            <button
              type="button"
              onClick={() => setTab('communications')}
              className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                tab === 'communications'
                  ? 'border-red-600 text-black'
                  : 'border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              Communications
            </button>
            <button
              type="button"
              onClick={() => setTab('staff')}
              className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                tab === 'staff'
                  ? 'border-red-600 text-black'
                  : 'border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              Departments & Staff
            </button>
            <button
              type="button"
              onClick={() => setTab('notifications')}
              className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                tab === 'notifications'
                  ? 'border-red-600 text-black'
                  : 'border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              Email & Broadcasts
            </button>
            <button
              type="button"
              onClick={() => setTab('posters')}
              className={`border-b-2 py-1 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                tab === 'posters'
                  ? 'border-red-600 text-black'
                  : 'border-transparent text-neutral-600 hover:text-black'
              }`}
            >
              QR Posters
            </button>
          </nav>

          <button
            type="button"
            onClick={() =>
              void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
            }
            className="flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-neutral-50 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Chat</span>
          </button>
        </div>

        <div className="flex items-center gap-6 overflow-x-auto border-t border-neutral-100 px-6 py-2.5 md:hidden">
          {(['communications', 'staff', 'notifications', 'posters'] as AdminTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`text-xs font-semibold capitalize whitespace-nowrap ${
                tab === t ? 'text-red-600' : 'text-neutral-600'
              }`}
            >
              {t === 'staff'
                ? 'Departments & Staff'
                : t === 'notifications'
                  ? 'Email & Broadcasts'
                  : t === 'posters'
                    ? 'QR Posters'
                    : 'Communications'}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {feedback && (
          <div className="rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {errorMsg}
          </div>
        )}

        {/* Real-Time KPI Strip */}
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {label: 'Total Messages', value: kpis?.totalMessages ?? 0},
            {label: 'Open Inquiries', value: kpis?.openInquiries ?? 0},
            {label: 'Resolved', value: kpis?.resolvedInquiries ?? 0},
            {label: 'Registered Users', value: kpis?.totalUsers ?? 0},
            {label: 'Emails Dispatched', value: kpis?.emailsSent ?? 0},
            {label: 'Push Subscribers', value: kpis?.pushSubscribers ?? 0},
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
            >
              <div className="text-xs text-slate-500">{stat.label}</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {stat.value}
              </div>
            </div>
          ))}
        </section>

        <AnimatePresence mode="wait">
          {tab === 'communications' && (
            <motion.section
              key="communications"
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.15}}
              className="rounded-2xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-red-600" />
                  <h2 className="font-display text-base font-semibold text-black">
                    Live Communications Feed
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="search"
                      value={globalFilter}
                      onChange={(e) => setGlobalFilter(e.target.value)}
                      placeholder="Filter messages or senders..."
                      className="rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 pr-3 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <select
                    value={channelFilter}
                    onChange={(e) => setChannelFilter(e.target.value)}
                    className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-800 focus:border-red-600 focus:outline-none"
                  >
                    <option value="all">All Rooms</option>
                    {(data?.departments || []).map((d) => (
                      <option key={d.id} value={d.slug}>
                        {d.isGeneral ? '#general' : d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-800 focus:border-red-600 focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    <option value="open">Open</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    {table.getHeaderGroups().map((hg) => (
                      <tr
                        key={hg.id}
                        className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold tracking-wider text-slate-500"
                      >
                        {hg.headers.map((header) => (
                          <th key={header.id} className="px-4 py-3">
                            {header.isPlaceholder ? null : (
                              <button
                                type="button"
                                onClick={header.column.getToggleSortingHandler()}
                                className="flex items-center gap-1 hover:text-slate-900"
                              >
                                {flexRender(
                                  header.column.columnDef.header,
                                  header.getContext(),
                                )}
                                {header.column.getCanSort() && (
                                  <ArrowUpDown className="h-3 w-3 opacity-60" />
                                )}
                              </button>
                            )}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                          Loading communications log...
                        </td>
                      </tr>
                    ) : table.getRowModel().rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                          No communications recorded yet.
                        </td>
                      </tr>
                    ) : (
                      table.getRowModel().rows.map((row) => (
                        <tr key={row.id} className="transition hover:bg-slate-50">
                          {row.getAllCells().map((cell) => (
                            <td key={cell.id} className="px-4 py-3 align-top">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}

          {tab === 'staff' && (
            <motion.section
              key="staff"
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.15}}
              className="space-y-6"
            >
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Create Officer / User */}
                <form
                  onSubmit={(e) => void handleCreateStaff(e)}
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                >
                  <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
                    <UserPlus className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Create Officer or Citizen Account
                    </h2>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Full Name"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="Email Address"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="Phone Number"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={staffNationalId}
                      onChange={(e) => setStaffNationalId(e.target.value)}
                      placeholder="ID / Staff Number"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Password (min 6 chars)"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as UserRole)}
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-800 focus:border-red-600 focus:outline-none"
                    >
                      <option value="department">Department Officer</option>
                      <option value="admin">Administrator</option>
                      <option value="citizen">Citizen</option>
                    </select>
                  </div>

                  {staffRole === 'department' && (
                    <select
                      required
                      value={staffDeptId}
                      onChange={(e) =>
                        setStaffDeptId(e.target.value ? Number(e.target.value) : '')
                      }
                      className="mt-3 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-800 focus:border-red-600 focus:outline-none"
                    >
                      <option value="">Assign Department...</option>
                      {nonGeneralDepts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.shortCode})
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="submit"
                    className="mt-4 flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Create Account</span>
                  </button>
                </form>

                {/* Create Department Channel */}
                <form
                  onSubmit={(e) => void handleCreateDepartment(e)}
                  className="rounded-2xl border border-neutral-200 bg-white p-6"
                >
                  <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
                    <Building2 className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Add Department Room
                    </h2>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={deptName}
                      onChange={(e) => setDeptName(e.target.value)}
                      placeholder="Department Name"
                      className="sm:col-span-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={deptCode}
                      onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                      placeholder="Code (KRA)"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="email"
                      value={deptEmail}
                      onChange={(e) => setDeptEmail(e.target.value)}
                      placeholder="Official Email"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={deptPhone}
                      onChange={(e) => setDeptPhone(e.target.value)}
                      placeholder="Office Phone"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={deptReg}
                      onChange={(e) => setDeptReg(e.target.value)}
                      placeholder="Agency Reg Code"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-4">
                    <input
                      type="text"
                      required
                      value={deptDesc}
                      onChange={(e) => setDeptDesc(e.target.value)}
                      placeholder="Service desk description..."
                      className="sm:col-span-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={deptCounter}
                      onChange={(e) => setDeptCounter(e.target.value)}
                      placeholder="Counter #"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={deptLoc}
                      onChange={(e) => setDeptLoc(e.target.value)}
                      placeholder="Branch / Location"
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-xs text-neutral-600 hover:border-red-500">
                      <ImagePlus className="h-4 w-4 text-neutral-400" />
                      <span className="truncate">
                        {deptLogo ? deptLogo.name : 'Upload Department Logo (optional)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setDeptLogo(e.target.files?.[0] || null)}
                      />
                    </label>
                    <input
                      type="color"
                      value={deptColor}
                      onChange={(e) => setDeptColor(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-neutral-300 bg-white p-1"
                    />
                  </div>
                  <button
                    type="submit"
                    className="mt-4 flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Service Room</span>
                  </button>
                </form>
              </div>

              {/* Registered Department Desks Table */}
              <div className="rounded-2xl border border-neutral-200 bg-white">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-200 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Registered Service Desks
                    </h2>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold text-slate-500">
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Counter & Floor</th>
                        <th className="px-4 py-3">Location & Hours</th>
                        <th className="px-4 py-3">Contact</th>
                        <th className="px-4 py-3 text-right">Settings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                      {nonGeneralDepts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">
                            No departments registered yet.
                          </td>
                        </tr>
                      ) : (
                        nonGeneralDepts.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                {d.logoUrl ? (
                                  <img
                                    src={d.logoUrl}
                                    alt={d.name}
                                    className="h-7 w-7 rounded border border-slate-200 object-cover shrink-0"
                                  />
                                ) : (
                                  <div
                                    style={{backgroundColor: d.accentColor}}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white"
                                  >
                                    {d.shortCode}
                                  </div>
                                )}
                                <div>
                                  <div className="text-xs font-semibold text-slate-900">
                                    {d.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">{d.shortCode}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              <div>{d.counterNumber || '—'}</div>
                              {d.floorWing && (
                                <div className="text-[11px] text-slate-500">{d.floorWing}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              <div>{d.officeLocation || '—'}</div>
                              {d.serviceHours && (
                                <div className="text-[11px] text-slate-500">{d.serviceHours}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              <div>{d.companyEmail || '—'}</div>
                              {d.companyPhone && (
                                <div className="font-mono text-[11px] text-slate-500">
                                  {d.companyPhone}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void navigate({
                                      to: '/poster',
                                      search: {type: 'department', dept: d.slug},
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-black hover:border-red-600 hover:text-red-600"
                                >
                                  <QrCode className="h-3 w-3" />
                                  <span>Poster</span>
                                </button>
                                <Link
                                  to="/departments/$slug"
                                  params={{slug: d.slug}}
                                  className="rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                                >
                                  Public Page
                                </Link>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void navigate({
                                      to: '/department-settings',
                                      search: {dept: d.slug},
                                    })
                                  }
                                  className="rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:border-red-600 hover:bg-red-50"
                                >
                                  Edit Desk
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* User & Citizen Directory Table */}
              <div className="rounded-2xl border border-neutral-200 bg-white">
                <div className="flex items-center gap-2 border-b border-neutral-200 px-5 py-4">
                  <Users className="h-4 w-4 text-red-600" />
                  <h2 className="font-display text-base font-semibold text-black">
                    Registered Users & Department Assignments
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold text-slate-500">
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email & Phone</th>
                        <th className="px-4 py-3">ID & Location</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Department</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                      {(data?.users || []).map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 text-xs font-semibold text-slate-900">
                            {u.name}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div>{u.email}</div>
                            {u.phone && (
                              <div className="font-mono text-[11px] text-slate-500">{u.phone}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div className="font-mono text-[11px]">{u.nationalId || '—'}</div>
                            {u.location && (
                              <div className="text-[11px] text-slate-500">{u.location}</div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={u.role}
                              disabled={u.id === user.id}
                              onChange={async (e) => {
                                const nextRole = e.target.value as UserRole;
                                const fallbackDept =
                                  nextRole === 'department'
                                    ? u.departmentId || nonGeneralDepts[0]?.id || null
                                    : null;
                                await api.updateUserRole(u.id, {
                                  role: nextRole,
                                  departmentId: fallbackDept,
                                });
                                await refetch();
                                setFeedback(`Updated ${u.name}'s role to ${nextRole}.`);
                              }}
                              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 disabled:opacity-50"
                            >
                              <option value="citizen">Citizen</option>
                              <option value="department">Department Officer</option>
                              <option value="admin">Administrator</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            {u.role === 'department' ? (
                              <select
                                value={u.departmentId || ''}
                                onChange={async (e) => {
                                  await api.updateUserRole(u.id, {
                                    role: 'department',
                                    departmentId: Number(e.target.value),
                                  });
                                  await refetch();
                                  setFeedback(`Reassigned ${u.name}'s department.`);
                                }}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                              >
                                {nonGeneralDepts.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-500">
                                {u.role === 'admin' ? 'All Departments' : 'Public + Private Inquiries'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.section>
          )}

          {tab === 'notifications' && (
            <motion.section
              key="notifications"
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.15}}
              className="grid gap-6 lg:grid-cols-12"
            >
              <form
                onSubmit={(e) => void handleBroadcast(e)}
                className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5"
              >
                <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
                  <Megaphone className="h-4 w-4 text-red-600" />
                  <h2 className="font-display text-base font-semibold text-black">
                    Broadcast Announcement
                  </h2>
                </div>
                <p className="mt-2 text-xs text-neutral-600">
                  Publishes to #general, triggers Web Push alerts, and optionally sends emails via
                  Nodemailer.
                </p>

                <div className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    placeholder="Announcement Title"
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                  />
                  <textarea
                    rows={4}
                    required
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    placeholder="Service update, branch hours, or official notice..."
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                  />
                  <label className="flex items-center gap-2 text-xs text-neutral-700">
                    <input
                      type="checkbox"
                      checked={broadcastEmail}
                      onChange={(e) => setBroadcastEmail(e.target.checked)}
                      className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Also dispatch email blast via Nodemailer</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="mt-4 w-full rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Publish & Notify Users
                </button>
              </form>

              <div className="rounded-2xl border border-neutral-200 bg-white lg:col-span-7">
                <div className="flex items-center gap-2 border-b border-neutral-200 px-5 py-4">
                  <Mail className="h-4 w-4 text-red-600" />
                  <h2 className="font-display text-base font-semibold text-black">
                    Nodemailer Email Dispatch Log
                  </h2>
                </div>
                <div className="max-h-[420px] divide-y divide-neutral-200 overflow-y-auto">
                  {(data?.emailLogs || []).length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-neutral-500">
                      No emails dispatched yet.
                    </div>
                  ) : (
                    (data?.emailLogs || []).map((log) => (
                      <div key={log.id} className="px-5 py-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-black">
                            {log.subject}
                          </span>
                          <span className="font-mono text-[11px] text-neutral-400 tabular-nums whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                          <span>To: {log.recipientEmail}</span>
                          <span>·</span>
                          <span className="font-medium text-emerald-700">{log.status}</span>
                          {log.previewUrl && (
                            <>
                              <span>·</span>
                              <a
                                href={log.previewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-red-600 hover:underline"
                              >
                                <span>Ethereal Preview</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs text-neutral-600">
                          {log.bodyPreview}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </motion.section>
          )}

          {tab === 'posters' && (
            <motion.section
              key="posters"
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.15}}
              className="space-y-6"
            >
              {/* Huduma Centre Entrance Poster Card */}
              <div className="grid gap-6 rounded-2xl border border-neutral-200 bg-white p-6 lg:grid-cols-12 lg:items-center">
                <div className="space-y-3 lg:col-span-8">
                  <div className="font-mono text-xs font-semibold text-red-600">
                    MAIN ENTRANCE POSTER
                  </div>
                  <h2 className="font-display text-xl font-bold text-black">
                    {data?.branding?.appName || 'Huduma Centre'} — Centre Access QR Poster
                  </h2>
                  <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
                    Print and hang this poster at the main Huduma Centre entrance. Citizens scan the
                    large QR code to join the digital service hub running at{' '}
                    <span className="font-semibold text-black">
                      {data?.branding?.centerLocation || 'this Huduma Centre'}
                    </span>
                    .
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        void navigate({to: '/poster', search: {type: 'centre'}})
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-red-700"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Customize & Print Entrance Poster</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 p-4 lg:col-span-4">
                  <QrCodeSvg
                    value={`${window.location.origin}/login?mode=citizen`}
                    size={140}
                    className="h-32 w-32 rounded-lg bg-white p-2"
                    ariaLabel="Huduma Centre entrance QR preview"
                  />
                  <span className="mt-2 font-mono text-[11px] text-neutral-600">
                    Joins {data?.branding?.appName || 'Centre'} Lobby
                  </span>
                </div>
              </div>

              {/* Department Counter Posters */}
              <div className="rounded-2xl border border-neutral-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Department Counter QR Posters
                    </h2>
                  </div>
                  <span className="text-xs text-neutral-500">
                    Each QR code joins citizens directly to that department&apos;s private chat room
                  </span>
                </div>

                {nonGeneralDepts.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-neutral-500">
                    No department desks registered yet. Add a department under Departments &amp;
                    Staff first.
                  </div>
                ) : (
                  <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                    {nonGeneralDepts.map((dept) => (
                      <div
                        key={dept.id}
                        className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4"
                      >
                        <div className="flex items-start gap-3">
                          {dept.logoUrl ? (
                            <img
                              src={dept.logoUrl}
                              alt={dept.name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-600 text-xs font-bold text-white">
                              {dept.shortCode}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-bold text-black">
                              {dept.name}
                            </div>
                            <div className="text-xs text-neutral-600">
                              <span className="font-mono font-semibold text-red-600">
                                {dept.shortCode}
                              </span>
                              {dept.counterNumber
                                ? ` · Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                                : ''}
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs text-neutral-600">
                              {dept.description}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3">
                          <span className="font-mono text-[11px] text-neutral-500">
                            /channels/{dept.slug}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void navigate({
                                to: '/poster',
                                search: {type: 'department', dept: dept.slug},
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>Request Poster</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};
