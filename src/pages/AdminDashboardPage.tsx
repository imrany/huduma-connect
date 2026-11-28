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
  Ban,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  ImagePlus,
  Info,
  LogOut,
  Mail,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {HudumaLogo, HudumaWordmark} from '../components/HudumaLogo.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '../components/ui/dropdown-menu.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdminOverviewData,
  type DepartmentSignupMode,
  type UserRole,
} from '../lib/api.ts';
import {
  bannerReveal,
  FAST_TRANSITION,
  staggerContainer,
  staggerItem,
} from '../lib/motion.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone} from '../lib/phone.ts';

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
  const {user, isAuthLoading, isOnline, logout} = useHuduma();
  const toast = useToast();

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
  const [staffConfirmPassword, setStaffConfirmPassword] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('department');
  const [staffDeptId, setStaffDeptId] = useState<number | ''>('');

  // Broadcast state
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastEmail, setBroadcastEmail] = useState(true);

  // Inline confirmation & busy states (no window.confirm)
  const [confirmDenyDeptId, setConfirmDenyDeptId] = useState<number | null>(null);
  const [confirmDeleteDeptId, setConfirmDeleteDeptId] = useState<number | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);
  const [busyDeptId, setBusyDeptId] = useState<number | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  // Department Sign-up Policy state (editable by admin & manager)
  const [signupPolicyMode, setSignupPolicyMode] = useState<DepartmentSignupMode>('open');
  const [signupPolicyCode, setSignupPolicyCode] = useState('');
  const [savingSignupPolicy, setSavingSignupPolicy] = useState(false);
  const policySyncedRef = useRef(false);

  // Huduma Centre Public Profile state (editable by primary admin)
  const [centerNameInput, setCenterNameInput] = useState('');
  const [centerLocationInput, setCenterLocationInput] = useState('');
  const [centerEmailInput, setCenterEmailInput] = useState('');
  const [centerPhoneInput, setCenterPhoneInput] = useState('');
  const [centerHoursInput, setCenterHoursInput] = useState('');
  const [centerDescInput, setCenterDescInput] = useState('');
  const [savingCentreProfile, setSavingCentreProfile] = useState(false);
  const centreSyncedRef = useRef(false);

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

  useEffect(() => {
    if (isReadOnlyManager && tab === 'posters') {
      setTab('communications');
    }
  }, [isReadOnlyManager, tab]);

  const {data, isLoading, refetch} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminOverview(),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (!data) return;
    if (!policySyncedRef.current) {
      setSignupPolicyMode(data.departmentSignupMode || 'open');
      setSignupPolicyCode(data.departmentSignupCode || '');
      policySyncedRef.current = true;
    }
    if (!centreSyncedRef.current && data.branding) {
      setCenterNameInput(data.branding.centerName || '');
      setCenterLocationInput(data.branding.centerLocation || '');
      setCenterEmailInput(data.branding.supportEmail || '');
      setCenterPhoneInput(data.branding.supportPhone || '');
      setCenterHoursInput(data.branding.serviceHours || 'Monday – Friday, 8:00 AM – 5:00 PM');
      setCenterDescInput(data.branding.centerDescription || '');
      centreSyncedRef.current = true;
    }
  }, [data]);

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
        ...(isPrimaryAdmin
          ? [
              columnHelper.display({
                id: 'actions',
                header: '',
                cell: (info) => {
                  const row = info.row.original;
                  const canRemoveRow = !row.attachmentUrl || row.senderId === user?.id;
                  if (!canRemoveRow) {
                    return (
                      <span
                        title="Only the original sender can delete uploaded media"
                        className="font-mono text-[10px] text-neutral-400 whitespace-nowrap"
                      >
                        Sender-only media
                      </span>
                    );
                  }
                  return (
                    <button
                      type="button"
                      title={
                        row.attachmentUrl
                          ? 'Delete your message and uploaded media'
                          : 'Remove message'
                      }
                      onClick={async () => {
                        setErrorMsg(null);
                        try {
                          await api.deleteMessage(row.id);
                          await refetch();
                          const msg = 'Message removed from channel.';
                          setFeedback(msg);
                          toast.info(msg);
                        } catch (err) {
                          const msg =
                            err instanceof Error ? err.message : 'Unable to remove message';
                          setErrorMsg(msg);
                          toast.error(msg);
                        }
                      }}
                      className="rounded p-1.5 text-neutral-400 transition hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  );
                },
              }),
            ]
          : []),
      ]),
    [isPrimaryAdmin, navigate, refetch, user?.id],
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

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  const kpis = data?.kpis;
  const nonGeneralDepts = (data?.departments || []).filter((d) => !d.isGeneral);
  const pendingDepts = nonGeneralDepts.filter((d) => d.isApproved === false);
  const approvedDepts = nonGeneralDepts.filter((d) => d.isApproved !== false);
  const pendingApprovalsCount = pendingDepts.length || kpis?.pendingDepartments || 0;

  const handleApproveDepartment = async (dept: (typeof nonGeneralDepts)[number]) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyDeptId(dept.id);
    try {
      await api.approveDepartment(dept.id);
      setConfirmDenyDeptId(null);
      await refetch();
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      const msg = `${dept.name} approved and is now active on Huduma Hub.`;
      setFeedback(msg);
      toast.success(msg, {title: 'Department Approved'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to approve department';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusyDeptId(null);
    }
  };

  const handleDenyDepartment = async (dept: (typeof nonGeneralDepts)[number]) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyDeptId(dept.id);
    try {
      await api.denyDepartment(dept.id);
      setConfirmDenyDeptId(null);
      await refetch();
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      const msg = `Denied and removed pending department ${dept.name}.`;
      setFeedback(msg);
      toast.info(msg, {title: 'Department Removed'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to deny department';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusyDeptId(null);
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    let normalizedDeptPhone = '';
    if (deptPhone.trim()) {
      const phoneCheck = validateKenyanPhone(deptPhone);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number.';
        setErrorMsg(msg);
        toast.warning(msg);
        return;
      }
      normalizedDeptPhone = phoneCheck.normalized;
    }

    try {
      const form = new FormData();
      form.append('name', deptName);
      form.append('shortCode', deptCode);
      form.append('description', deptDesc);
      form.append('companyEmail', deptEmail);
      form.append('companyPhone', normalizedDeptPhone);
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
      const msg = 'New service department room created.';
      setFeedback(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create department';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    const strength = evaluatePasswordStrength(staffPassword);
    if (!strength.valid) {
      const msg = strength.error || 'Please choose a strong password.';
      setErrorMsg(msg);
      toast.warning(msg, {title: 'Weak Password'});
      return;
    }
    if (staffPassword !== staffConfirmPassword) {
      const msg = 'Passwords do not match. Please re-enter the same password.';
      setErrorMsg(msg);
      toast.warning(msg, {title: 'Password Mismatch'});
      return;
    }

    let normalizedStaffPhone = '';
    if (staffPhone.trim()) {
      const phoneCheck = validateKenyanPhone(staffPhone);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number.';
        setErrorMsg(msg);
        toast.warning(msg);
        return;
      }
      normalizedStaffPhone = phoneCheck.normalized;
    }

    try {
      await api.createUser({
        name: staffName,
        email: staffEmail,
        phone: normalizedStaffPhone,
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
      setStaffConfirmPassword('');
      await refetch();
      const msg = 'Account created and credentials logged via Nodemailer.';
      setFeedback(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create user';
      setErrorMsg(msg);
      toast.error(msg);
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
      const msg = `Announcement posted to #general · Web Push sent to ${res.pushSent} subscription(s) · ${res.emailsQueued} email(s) dispatched.`;
      setFeedback(msg);
      toast.success(msg, {title: 'Broadcast Published'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Broadcast failed';
      setErrorMsg(msg);
      toast.error(msg);
    }
  };

  const handleSaveDepartmentSignupPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (signupPolicyMode === 'restricted' && signupPolicyCode.trim().length < 4) {
      const msg = 'Enter an access code of at least 4 characters for Restricted mode.';
      setErrorMsg(msg);
      toast.warning(msg);
      return;
    }
    setSavingSignupPolicy(true);
    try {
      const res = await api.updateDepartmentSignupPolicy({
        mode: signupPolicyMode,
        signupCode: signupPolicyCode.trim(),
      });
      setSignupPolicyMode(res.departmentSignupMode);
      setSignupPolicyCode(res.departmentSignupCode);
      await refetch();
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      const label =
        res.departmentSignupMode === 'disabled'
          ? 'Disabled — Department Desk option is now hidden across sign-in and info pages.'
          : res.departmentSignupMode === 'restricted'
            ? 'Restricted — New Department Desk sign-ups now require the authorization code.'
            : 'Enabled — Department Desk self-sign-up is open.';
      setFeedback(label);
      toast.success(label, {title: 'Sign-Up Policy Updated'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update department sign-up policy';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSavingSignupPolicy(false);
    }
  };

  const handleSaveCentreProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    let normalizedSupportPhone = '';
    if (centerPhoneInput.trim()) {
      const phoneCheck = validateKenyanPhone(centerPhoneInput);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number.';
        setErrorMsg(msg);
        toast.warning(msg);
        return;
      }
      normalizedSupportPhone = phoneCheck.normalized;
    }

    setSavingCentreProfile(true);
    try {
      const res = await api.updateCentreProfile({
        centerName: centerNameInput,
        centerLocation: centerLocationInput,
        supportEmail: centerEmailInput,
        supportPhone: normalizedSupportPhone,
        serviceHours: centerHoursInput,
        centerDescription: centerDescInput,
      });
      setCenterNameInput(res.branding.centerName);
      setCenterLocationInput(res.branding.centerLocation);
      setCenterEmailInput(res.branding.supportEmail);
      setCenterPhoneInput(res.branding.supportPhone);
      setCenterHoursInput(res.branding.serviceHours || '');
      setCenterDescInput(res.branding.centerDescription || '');
      await refetch();
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      const msg = `${res.branding.centerName} public centre details updated.`;
      setFeedback(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update centre profile';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSavingCentreProfile(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      {/* Clean 3-Zone Admin Header with Dropdown Navigation */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          <Link
            to="/admin"
            className="flex min-w-0 items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <HudumaLogo alt="Huduma Hub" size="sm" />
            <HudumaWordmark className="text-sm sm:text-base" />
          </Link>

          <div className="flex items-center gap-2.5 shrink-0">
            <DropdownMenu
              align="right"
              label="Admin console sections"
              menuClassName="w-72"
              trigger={({open, toggle}) => {
                const activeMeta =
                  tab === 'communications'
                    ? {label: 'Communications', icon: <MessageSquare className="h-3.5 w-3.5 text-red-600" />}
                    : tab === 'staff'
                      ? {label: 'Departments & Staff', icon: <Building2 className="h-3.5 w-3.5 text-red-600" />}
                      : tab === 'notifications'
                        ? {label: 'Email & Broadcasts', icon: <Megaphone className="h-3.5 w-3.5 text-red-600" />}
                        : {label: 'QR Posters', icon: <QrCode className="h-3.5 w-3.5 text-red-600" />};

                return (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    aria-haspopup="menu"
                    className="flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-black transition hover:border-neutral-400 focus:outline-none whitespace-nowrap shrink-0"
                  >
                    {activeMeta.icon}
                    <span>{activeMeta.label}</span>
                    {pendingApprovalsCount > 0 && (
                      <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                        {pendingApprovalsCount}
                      </span>
                    )}
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-neutral-400 transition-transform ${
                        open ? 'rotate-180 text-red-600' : ''
                      }`}
                    />
                  </button>
                );
              }}
            >
              {({close}) => (
                <>
                  <DropdownMenuLabel>Console Views</DropdownMenuLabel>
                  <DropdownMenuItem
                    active={tab === 'communications'}
                    icon={<MessageSquare className="h-3.5 w-3.5 text-red-600" />}
                    description="Live inquiry feed across rooms"
                    onClick={() => {
                      setTab('communications');
                      close();
                    }}
                  >
                    Communications
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    active={tab === 'staff'}
                    icon={<Building2 className="h-3.5 w-3.5 text-red-600" />}
                    description="Approvals, desks, users & policy"
                    trailing={
                      pendingApprovalsCount > 0 ? (
                        <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                          {pendingApprovalsCount}
                        </span>
                      ) : undefined
                    }
                    onClick={() => {
                      setTab('staff');
                      close();
                    }}
                  >
                    Departments &amp; Staff
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    active={tab === 'notifications'}
                    icon={<Mail className="h-3.5 w-3.5 text-red-600" />}
                    description="Broadcasts & email dispatch logs"
                    onClick={() => {
                      setTab('notifications');
                      close();
                    }}
                  >
                    Email &amp; Broadcasts
                  </DropdownMenuItem>
                  {isPrimaryAdmin && (
                    <DropdownMenuItem
                      active={tab === 'posters'}
                      icon={<QrCode className="h-3.5 w-3.5 text-red-600" />}
                      description="Entrance & counter QR posters"
                      onClick={() => {
                        setTab('posters');
                        close();
                      }}
                    >
                      QR Posters
                    </DropdownMenuItem>
                  )}
                </>
              )}
            </DropdownMenu>

            <DropdownMenu
              align="right"
              label="Admin quick actions"
              menuClassName="w-56"
              trigger={({open, toggle}) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  aria-label="More admin links"
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 transition hover:border-neutral-400 hover:text-black focus:outline-none whitespace-nowrap shrink-0"
                >
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="hidden md:inline">More</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-neutral-400 transition-transform ${
                      open ? 'rotate-180 text-red-600' : ''
                    }`}
                  />
                </button>
              )}
            >
              {({close}) => (
                <>
                  <DropdownMenuLabel>Workspace &amp; Pages</DropdownMenuLabel>
                  <DropdownMenuItem
                    icon={<Building2 className="h-3.5 w-3.5 text-emerald-700" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/centre'});
                    }}
                  >
                    Huduma Centre Page
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    icon={<Info className="h-3.5 w-3.5 text-neutral-600" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/info'});
                    }}
                  >
                    System Info
                  </DropdownMenuItem>
                  {isPrimaryAdmin && (
                    <DropdownMenuItem
                      icon={<Building2 className="h-3.5 w-3.5 text-red-600" />}
                      onClick={() => {
                        close();
                        void navigate({to: '/department-settings'});
                      }}
                    >
                      Department Desk Settings
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    icon={<Settings className="h-3.5 w-3.5 text-neutral-600" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/settings'});
                    }}
                  >
                    Account Settings
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    danger
                    icon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                    onClick={() => {
                      close();
                      logout();
                      void navigate({to: '/login'});
                    }}
                  >
                    Sign Out
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenu>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
              }
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Back to Chat</span>
              <span className="sm:hidden">Chat</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {isReadOnlyManager && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs text-neutral-800">
            <div className="flex items-center gap-2.5">
              <Eye className="h-4 w-4 shrink-0 text-red-600" />
              <span>
                <span className="font-semibold text-black">Manager Monitor &amp; Desk Approvals</span> · You can
                inspect <span className="font-mono font-semibold text-black">#general</span>, all
                department chats, client threads, and email logs, set the Department Desk sign-up policy,
                and approve or deny newly registered Department Desks. Other changes require the primary
                Centre Administrator.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
              }
              className="font-semibold text-red-600 hover:underline whitespace-nowrap"
            >
              Open #general Lobby &rarr;
            </button>
          </div>
        )}

        <AnimatePresence>
          {feedback && (
            <motion.div
              key="admin-feedback"
              {...bannerReveal}
              className="rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black"
            >
              {feedback}
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              key="admin-error"
              {...bannerReveal}
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Real-Time KPI Strip */}
        <motion.section
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
        >
          {[
            {label: 'Total Messages', value: kpis?.totalMessages ?? 0},
            {label: 'Open Inquiries', value: kpis?.openInquiries ?? 0},
            {label: 'Resolved', value: kpis?.resolvedInquiries ?? 0},
            {label: 'Registered Users', value: kpis?.totalUsers ?? 0},
            {label: 'Emails Dispatched', value: kpis?.emailsSent ?? 0},
            {label: 'Push Subscribers', value: kpis?.pushSubscribers ?? 0},
          ].map((stat) => (
            <motion.div
              key={stat.label}
              variants={staggerItem}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
            >
              <div className="text-xs text-slate-500">{stat.label}</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {stat.value}
              </div>
            </motion.div>
          ))}
        </motion.section>

        <AnimatePresence mode="wait">
          {tab === 'communications' && (
            <motion.section
              key="communications"
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.15}}
              className="rounded-2xl border border-neutral-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-5 py-4">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-red-600" />
                  <h2 className="font-display text-base font-semibold text-black">
                    Live Communications Feed
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                    <Input
                      type="search"
                      value={globalFilter}
                      onChange={(e) => setGlobalFilter(e.target.value)}
                      placeholder="Filter messages or senders..."
                      className="w-auto bg-neutral-50 py-1.5 pr-3 pl-8 text-xs"
                    />
                  </div>

                  <Select
                    value={channelFilter}
                    onChange={(e) => setChannelFilter(e.target.value)}
                    className="w-auto bg-neutral-50 px-3 py-1.5 text-xs"
                  >
                    <option value="all">All Rooms</option>
                    {(data?.departments || []).map((d) => (
                      <option key={d.id} value={d.slug}>
                        {d.isGeneral ? '#general' : d.name}
                      </option>
                    ))}
                  </Select>

                  <Select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-auto bg-neutral-50 px-3 py-1.5 text-xs"
                  >
                    <option value="all">All Statuses</option>
                    <option value="open">Open</option>
                    <option value="resolved">Resolved</option>
                  </Select>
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
                        <td
                          colSpan={columns.length}
                          className="px-4 py-8 text-center text-xs text-slate-500"
                        >
                          Loading communications log...
                        </td>
                      </tr>
                    ) : table.getRowModel().rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={columns.length}
                          className="px-4 py-8 text-center text-xs text-slate-500"
                        >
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
              {/* Pending Department Approvals Queue (Admin & Manager) */}
              {pendingDepts.length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/40 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-amber-700" />
                      <h2 className="font-display text-base font-semibold text-black">
                        Pending Department Desk Approvals
                      </h2>
                    </div>
                    <span className="font-mono text-xs font-semibold text-amber-900 tabular-nums">
                      {pendingDepts.length} awaiting review
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs text-neutral-700">
                    Newly registered Department Desks remain inactive until approved by an
                    Administrator or Manager. Approving activates the service desk and notifies the
                    desk officer; denying permanently removes the registration and pending officer
                    account.
                  </p>

                  <div className="mt-4 space-y-3">
                    {pendingDepts.map((dept) => (
                      <div
                        key={dept.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-white p-4"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          {dept.logoUrl ? (
                            <img
                              src={dept.logoUrl}
                              alt={dept.name}
                              className="h-11 w-11 shrink-0 rounded-lg border border-neutral-200 object-cover"
                            />
                          ) : (
                            <div
                              style={{backgroundColor: dept.accentColor}}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                            >
                              {dept.shortCode}
                            </div>
                          )}

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-black">{dept.name}</span>
                              <span className="font-mono text-xs font-semibold text-red-600">
                                {dept.shortCode}
                              </span>
                              {dept.registrationNumber && (
                                <span className="font-mono text-[11px] text-neutral-500">
                                  Reg: {dept.registrationNumber}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-600">{dept.description}</p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                              <span>
                                Location:{' '}
                                <span className="font-medium text-neutral-800">
                                  {dept.officeLocation || 'Active Huduma Centre'}
                                </span>
                              </span>
                              {dept.counterNumber && (
                                <span>
                                  Counter:{' '}
                                  <span className="font-medium text-neutral-800">
                                    {dept.counterNumber}
                                  </span>
                                </span>
                              )}
                              {dept.companyEmail && <span>{dept.companyEmail}</span>}
                              {dept.companyPhone && (
                                <span className="font-mono">{dept.companyPhone}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyDeptId === dept.id || !isOnline}
                            onClick={() => void handleApproveDepartment(dept)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              {busyDeptId === dept.id ? 'Processing...' : 'Approve & Activate'}
                            </span>
                          </button>

                          {confirmDenyDeptId === dept.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyDeptId === dept.id || !isOnline}
                                onClick={() => void handleDenyDepartment(dept)}
                                className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                              >
                                Confirm Removal
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDenyDeptId(null)}
                                className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyDeptId === dept.id || !isOnline}
                              onClick={() => setConfirmDenyDeptId(dept.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Deny</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Department Desk Sign-Up Access Control (Admin & Manager) */}
              <form
                onSubmit={(e) => void handleSaveDepartmentSignupPolicy(e)}
                className="rounded-2xl border border-neutral-200 bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Department Desk Self-Registration Policy
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-neutral-600">
                    Current:{' '}
                    <span
                      className={
                        signupPolicyMode === 'disabled'
                          ? 'text-red-600'
                          : signupPolicyMode === 'restricted'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }
                    >
                      {signupPolicyMode === 'disabled'
                        ? 'Disabled (Hidden)'
                        : signupPolicyMode === 'restricted'
                          ? 'Restricted (Access Code Required)'
                          : 'Enabled (Open)'}
                    </span>
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-neutral-600">
                  Control whether new Department Desks can register themselves. When set to{' '}
                  <span className="font-semibold text-black">Disabled</span>, the Department Desk
                  tab and links are hidden on sign-in and overview pages and registration requests
                  are blocked.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      {
                        value: 'open',
                        title: 'Enable (Open)',
                        desc: 'Agencies can self-register directly from the portal.',
                      },
                      {
                        value: 'restricted',
                        title: 'Restrict (Access Code)',
                        desc: 'Requires a shared authorization code to register a desk.',
                      },
                      {
                        value: 'disabled',
                        title: 'Disable',
                        desc: 'Hides Department Desk sign-up completely from public pages.',
                      },
                    ] as const
                  ).map((option) => {
                    const selected = signupPolicyMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setSignupPolicyMode(option.value)}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? 'border-red-600 bg-red-50/40'
                            : 'border-neutral-200 bg-white hover:border-neutral-400'
                        }`}
                      >
                        <div className="text-xs font-bold text-black">{option.title}</div>
                        <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                          {option.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {signupPolicyMode === 'restricted' && (
                  <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                    <div className="min-w-[220px] flex-1">
                      <label className="mb-1.5 block text-xs font-semibold text-amber-950">
                        Department Registration Access Code
                      </label>
                      <input
                        type="text"
                        required
                        value={signupPolicyCode}
                        onChange={(e) => setSignupPolicyCode(e.target.value)}
                        placeholder="e.g. HUDUMA-DESK-2026"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const code = `HUDUMA-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
                        setSignupPolicyCode(code);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Generate Code</span>
                    </button>
                  </div>
                )}

                <div className="mt-4 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={savingSignupPolicy}
                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                  >
                    <span>{savingSignupPolicy ? 'Saving Policy...' : 'Save Sign-Up Policy'}</span>
                  </button>
                </div>
              </form>

              {isPrimaryAdmin && (
                <form
                  onSubmit={(e) => void handleSaveCentreProfile(e)}
                  className="rounded-2xl border border-neutral-200 bg-white p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-emerald-700" />
                      <h2 className="font-display text-base font-semibold text-black">
                        Huduma Centre Public Directory Profile
                      </h2>
                    </div>
                    <Link
                      to="/centre"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline"
                    >
                      <span>Open Dedicated Centre Page</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Huduma Centre Name
                      </label>
                      <input
                        type="text"
                        required
                        value={centerNameInput}
                        onChange={(e) => setCenterNameInput(e.target.value)}
                        placeholder="e.g. Huduma Centre GPO Nairobi"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Huduma Centre Location (61 Kenya Centres)
                      </label>
                      <HudumaCentreSelect
                        compact
                        required
                        value={centerLocationInput}
                        onChange={setCenterLocationInput}
                        placeholder="Search & select Huduma Centre..."
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Service Hours
                      </label>
                      <input
                        type="text"
                        value={centerHoursInput}
                        onChange={(e) => setCenterHoursInput(e.target.value)}
                        placeholder="Monday – Friday, 8:00 AM – 5:00 PM"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Support Email
                      </label>
                      <input
                        type="email"
                        value={centerEmailInput}
                        onChange={(e) => setCenterEmailInput(e.target.value)}
                        placeholder="support@hudumacentre.go.ke"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Support Phone
                      </label>
                      <input
                        type="tel"
                        value={centerPhoneInput}
                        onChange={(e) => setCenterPhoneInput(e.target.value)}
                        placeholder="+254 700 000 000"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                        Centre Description
                      </label>
                      <input
                        type="text"
                        value={centerDescInput}
                        onChange={(e) => setCenterDescInput(e.target.value)}
                        placeholder="Short public description for citizens..."
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingCentreProfile}
                      className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
                    >
                      <span>{savingCentreProfile ? 'Saving...' : 'Save Centre Details'}</span>
                    </button>
                  </div>
                </form>
              )}

              {isPrimaryAdmin && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Create Officer / Manager / Citizen */}
                  <form
                    onSubmit={(e) => void handleCreateStaff(e)}
                    className="rounded-2xl border border-slate-200 bg-white p-6"
                  >
                    <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
                      <UserPlus className="h-4 w-4 text-red-600" />
                      <h2 className="font-display text-base font-semibold text-black">
                        Create Manager, Officer, or Citizen Account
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
                        placeholder="+254 7XX XXX XXX"
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={staffNationalId}
                        onChange={(e) => setStaffNationalId(e.target.value)}
                        placeholder="ID / Staff Number"
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as UserRole)}
                        className="sm:col-span-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-800 focus:border-red-600 focus:outline-none"
                      >
                        <option value="department">Department Officer</option>
                        <option value="manager">Other Manager (Read-Only Monitor)</option>
                        <option value="citizen">Citizen</option>
                      </select>
                      <input
                        type="password"
                        required
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Strong password (8+ chars)"
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        value={staffConfirmPassword}
                        onChange={(e) => setStaffConfirmPassword(e.target.value)}
                        placeholder="Confirm password"
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-black focus:border-red-600 focus:outline-none"
                      />
                      <div className="sm:col-span-2">
                        <PasswordStrengthHints
                          password={staffPassword}
                          confirmPassword={staffConfirmPassword}
                        />
                      </div>
                    </div>

                    {staffRole === 'manager' && (
                      <p className="mt-2.5 text-[11px] text-neutral-600">
                        Added managers can monitor #general, all department rooms, client threads,
                        and logs in strict read-only mode.
                      </p>
                    )}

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
                        {approvedDepts.map((d) => (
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
                        placeholder="Kenyan Phone (+254...)"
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
              )}

              {/* Registered Department Desks Table */}
              <div className="rounded-2xl border border-neutral-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-red-600" />
                    <h2 className="font-display text-base font-semibold text-black">
                      Registered Service Desks & Rooms
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-red-600 hover:text-red-600"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-red-600" />
                    <span>Open #general Public Room</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold text-slate-500">
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Counter & Location</th>
                        <th className="px-4 py-3">Clients & Activity</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                      {approvedDepts.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">
                            No active departments registered yet.
                          </td>
                        </tr>
                      ) : (
                        approvedDepts.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() =>
                                  void navigate({
                                    to: '/channels/$channelId',
                                    params: {channelId: d.slug},
                                  })
                                }
                                className="flex items-center gap-2.5 text-left group"
                              >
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
                                  <div className="text-xs font-semibold text-slate-900 group-hover:text-red-600 group-hover:underline">
                                    {d.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    <span className="font-mono">{d.shortCode}</span>
                                    {d.companyEmail ? ` · ${d.companyEmail}` : ''}
                                  </div>
                                </div>
                              </button>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              <div>
                                {d.counterNumber || '—'}
                                {d.floorWing ? ` · ${d.floorWing}` : ''}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {d.officeLocation || 'Main Centre'}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                              <div>
                                {d.clientCount ?? 0} client{(d.clientCount ?? 0) === 1 ? '' : 's'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {d.messageCount ?? 0} msg · {d.openInquiries ?? 0} open
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold">
                              {d.isBlocked ? (
                                <span className="text-red-600">Blocked</span>
                              ) : (
                                <span className="text-emerald-700">Active</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void navigate({
                                      to: '/channels/$channelId',
                                      params: {channelId: d.slug},
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-black hover:border-black"
                                >
                                  <MessageSquare className="h-3 w-3 text-red-600" />
                                  <span>Open Chats</span>
                                </button>
                                <Link
                                  to="/departments/$slug"
                                  params={{slug: d.slug}}
                                  className="rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                                >
                                  Public
                                </Link>
                                {isPrimaryAdmin && (
                                  <>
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
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void navigate({
                                          to: '/department-settings',
                                          search: {dept: d.slug},
                                        })
                                      }
                                      className="rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyDeptId === d.id}
                                        onClick={async () => {
                                          setErrorMsg(null);
                                          setFeedback(null);
                                          setBusyDeptId(d.id);
                                          try {
                                            await api.updateDepartmentBlock(d.id, !d.isBlocked);
                                            await refetch();
                                            await queryClient.invalidateQueries({
                                              queryKey: ['channels'],
                                            });
                                            const msg = !d.isBlocked
                                              ? `${d.name} blocked. Citizens cannot join or send messages.`
                                              : `${d.name} unblocked and active again.`;
                                            setFeedback(msg);
                                            if (!d.isBlocked) {
                                              toast.warning(msg);
                                            } else {
                                              toast.success(msg);
                                            }
                                          } catch (err) {
                                            const msg =
                                              err instanceof Error
                                                ? err.message
                                                : 'Failed to update department status';
                                            setErrorMsg(msg);
                                            toast.error(msg);
                                          } finally {
                                            setBusyDeptId(null);
                                          }
                                        }}
                                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                                          d.isBlocked
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                            : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                                        }`}
                                      >
                                        {d.isBlocked ? (
                                          <CheckCircle2 className="h-3 w-3" />
                                        ) : (
                                          <Ban className="h-3 w-3" />
                                        )}
                                        <span>{d.isBlocked ? 'Unblock' : 'Block'}</span>
                                      </button>
                                      {confirmDeleteDeptId === d.id ? (
                                        <span className="inline-flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={busyDeptId === d.id}
                                            onClick={async () => {
                                              setErrorMsg(null);
                                              setFeedback(null);
                                              setBusyDeptId(d.id);
                                              try {
                                                await api.deleteDepartment(d.id);
                                                setConfirmDeleteDeptId(null);
                                                await refetch();
                                                await queryClient.invalidateQueries({
                                                  queryKey: ['channels'],
                                                });
                                                const msg = `Removed department ${d.name}.`;
                                                setFeedback(msg);
                                                toast.info(msg);
                                              } catch (err) {
                                                const msg =
                                                  err instanceof Error
                                                    ? err.message
                                                    : 'Failed to remove department';
                                                setErrorMsg(msg);
                                                toast.error(msg);
                                              } finally {
                                                setBusyDeptId(null);
                                              }
                                            }}
                                          className="rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteDeptId(null)}
                                          className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteDeptId(d.id)}
                                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span>Remove</span>
                                      </button>
                                    )}
                                  </>
                                )}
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
                    Registered Users, Managers & Department Assignments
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
                        <th className="px-4 py-3">Status</th>
                        {isPrimaryAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                      {(data?.users || []).map((u) => {
                        const isProtectedAdmin = u.id === user.id || u.role === 'admin';
                        const assignedDeptName =
                          nonGeneralDepts.find((d) => d.id === u.departmentId)?.name ||
                          'Unassigned';
                        const roleText =
                          u.role === 'admin'
                            ? 'Primary Admin'
                            : u.role === 'manager'
                              ? 'Manager (Read-Only)'
                              : u.role === 'department'
                                ? 'Department Officer'
                                : 'Citizen';

                        return (
                          <tr key={u.id} className="hover:bg-neutral-50">
                            <td className="px-4 py-3 text-xs font-semibold text-black">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar
                                  name={u.name}
                                  color={u.avatarColor}
                                  src={u.avatarUrl}
                                  size="xs"
                                />
                                <span>{u.name}</span>
                              </div>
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
                              {!isPrimaryAdmin || isProtectedAdmin ? (
                                <span className="text-xs font-medium text-slate-800">
                                  {roleText}
                                </span>
                              ) : (
                                <select
                                  value={u.role}
                                  disabled={busyUserId === u.id}
                                    onChange={async (e) => {
                                      setErrorMsg(null);
                                      setFeedback(null);
                                      setBusyUserId(u.id);
                                      try {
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
                                        const msg = `Updated ${u.name}'s role to ${nextRole}.`;
                                        setFeedback(msg);
                                        toast.success(msg);
                                      } catch (err) {
                                        const msg =
                                          err instanceof Error
                                            ? err.message
                                            : 'Failed to update role';
                                        setErrorMsg(msg);
                                        toast.error(msg);
                                      } finally {
                                        setBusyUserId(null);
                                      }
                                    }}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 disabled:opacity-50"
                                  >
                                    <option value="citizen">Citizen</option>
                                    <option value="department">Department Officer</option>
                                    <option value="manager">Manager (Read-Only)</option>
                                  </select>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {u.role === 'department' ? (
                                  isPrimaryAdmin ? (
                                    <select
                                      value={u.departmentId || ''}
                                      disabled={busyUserId === u.id}
                                      onChange={async (e) => {
                                        setErrorMsg(null);
                                        setFeedback(null);
                                        setBusyUserId(u.id);
                                        try {
                                          await api.updateUserRole(u.id, {
                                            role: 'department',
                                            departmentId: Number(e.target.value),
                                          });
                                          await refetch();
                                          const msg = `Reassigned ${u.name}'s department.`;
                                          setFeedback(msg);
                                          toast.success(msg);
                                        } catch (err) {
                                          const msg =
                                            err instanceof Error
                                              ? err.message
                                              : 'Failed to reassign department';
                                          setErrorMsg(msg);
                                          toast.error(msg);
                                        } finally {
                                          setBusyUserId(null);
                                        }
                                      }}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 disabled:opacity-50"
                                  >
                                    {approvedDepts.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-xs text-slate-700">{assignedDeptName}</span>
                                )
                              ) : (
                                <span className="text-xs text-slate-500">
                                  {u.role === 'admin' || u.role === 'manager'
                                    ? 'All Rooms (Monitoring)'
                                    : 'Public + Private Inquiries'}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold">
                              {u.isBlocked ? (
                                <span className="text-red-600">Blocked</span>
                              ) : (
                                <span className="text-emerald-700">Active</span>
                              )}
                            </td>
                            {isPrimaryAdmin && (
                              <td className="px-4 py-3 text-right">
                                {isProtectedAdmin ? (
                                  <span className="text-[11px] text-neutral-400">Protected</span>
                                ) : (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busyUserId === u.id}
                                      onClick={async () => {
                                        setErrorMsg(null);
                                        setFeedback(null);
                                        setBusyUserId(u.id);
                                        try {
                                          await api.updateUserRole(u.id, {
                                            isBlocked: !u.isBlocked,
                                          });
                                          await refetch();
                                          const msg = !u.isBlocked
                                            ? `${u.name} blocked and disconnected.`
                                            : `${u.name} unblocked.`;
                                          setFeedback(msg);
                                          if (!u.isBlocked) {
                                            toast.warning(msg);
                                          } else {
                                            toast.success(msg);
                                          }
                                        } catch (err) {
                                          const msg =
                                            err instanceof Error
                                              ? err.message
                                              : 'Failed to update user status';
                                          setErrorMsg(msg);
                                          toast.error(msg);
                                        } finally {
                                          setBusyUserId(null);
                                        }
                                      }}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                                        u.isBlocked
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                          : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                                      }`}
                                    >
                                      {u.isBlocked ? (
                                        <CheckCircle2 className="h-3 w-3" />
                                      ) : (
                                        <Ban className="h-3 w-3" />
                                      )}
                                      <span>{u.isBlocked ? 'Unblock' : 'Block'}</span>
                                    </button>
                                    {confirmDeleteUserId === u.id ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={busyUserId === u.id}
                                          onClick={async () => {
                                            setErrorMsg(null);
                                            setFeedback(null);
                                            setBusyUserId(u.id);
                                            try {
                                              await api.deleteUser(u.id);
                                              setConfirmDeleteUserId(null);
                                              await refetch();
                                              const msg = `Deleted account ${u.name}.`;
                                              setFeedback(msg);
                                              toast.info(msg);
                                            } catch (err) {
                                              const msg =
                                                err instanceof Error
                                                  ? err.message
                                                  : 'Failed to delete user';
                                              setErrorMsg(msg);
                                              toast.error(msg);
                                            } finally {
                                              setBusyUserId(null);
                                            }
                                          }}
                                          className="rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteUserId(null)}
                                          className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteUserId(u.id)}
                                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span>Delete</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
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
              {isPrimaryAdmin && (
                <Card className="p-6 lg:col-span-5">
                  <form onSubmit={(e) => void handleBroadcast(e)}>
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
                      <Input
                        type="text"
                        required
                        value={broadcastTitle}
                        onChange={(e) => setBroadcastTitle(e.target.value)}
                        placeholder="Announcement Title"
                        className="px-3 py-2 text-xs"
                      />
                      <Textarea
                        rows={4}
                        required
                        value={broadcastBody}
                        onChange={(e) => setBroadcastBody(e.target.value)}
                        placeholder="Service update, branch hours, or official notice..."
                        className="px-3 py-2 text-xs"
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

                    <Button type="submit" className="mt-4 w-full">
                      Publish & Notify Users
                    </Button>
                  </form>
                </Card>
              )}

              <div
                className={`rounded-2xl border border-neutral-200 bg-white ${
                  isPrimaryAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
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

          {tab === 'posters' && isPrimaryAdmin && (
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
                    {data?.branding?.centerName || 'Huduma Centre'} — Centre Access QR Poster
                  </h2>
                  <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
                    Print and hang this poster at the main Huduma Centre entrance. Citizens scan the
                    large QR code to join the Huduma Hub workspace running at{' '}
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
                    value={`${window.location.origin}/register?mode=citizen`}
                    size={140}
                    className="h-32 w-32 rounded-lg bg-white p-2"
                    ariaLabel="Huduma Centre entrance QR preview"
                  />
                  <span className="mt-2 font-mono text-[11px] text-neutral-600">
                    Joins {data?.branding?.centerName || 'Centre'} Lobby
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

                {approvedDepts.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-neutral-500">
                    No active department desks registered yet. Approve or add a department under
                    Departments &amp; Staff first.
                  </div>
                ) : (
                  <motion.div
                    variants={staggerContainer}
                    initial="hidden"
                    animate="visible"
                    className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {approvedDepts.map((dept) => (
                      <motion.div
                        key={dept.id}
                        variants={staggerItem}
                        whileHover={{y: -2}}
                        transition={FAST_TRANSITION}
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
                          <motion.button
                            type="button"
                            whileTap={{scale: 0.96}}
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
                          </motion.button>
                        </div>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};
