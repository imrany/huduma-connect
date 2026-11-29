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
  ArrowDown,
  ArrowLeft,
  ArrowUp,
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
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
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
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdminOverviewData,
  type DepartmentSignupMode,
  type UserRole,
} from '../lib/api.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone} from '../lib/phone.ts';
import {usePersistedInput} from '../lib/usePersistedInput.ts';

const ADMIN_TABS = [
  {id: 'communications', label: 'Messages', icon: MessageSquare},
  {id: 'departments', label: 'Desks', icon: Building2},
  {id: 'users', label: 'Users', icon: Users},
  {id: 'broadcasts', label: 'Broadcasts', icon: Megaphone},
  {id: 'posters', label: 'Posters', icon: QrCode},
  {id: 'settings', label: 'Settings', icon: Settings},
] as const;

type AdminTab = (typeof ADMIN_TABS)[number]['id'];
type Dept = AdminOverviewData['departments'][number];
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

const ROLE_LABELS: Record<string, string> = {
  admin: 'Primary admin',
  manager: 'Manager (read-only)',
  department: 'Department officer',
  citizen: 'Citizen',
};

const SIGNUP_OPTIONS: ReadonlyArray<{value: DepartmentSignupMode; title: string; desc: string}> = [
  {value: 'open', title: 'Open', desc: 'Agencies can register a desk from the portal.'},
  {value: 'restricted', title: 'Access code', desc: 'A shared code is needed to register a desk.'},
  {value: 'disabled', title: 'Disabled', desc: 'Desk sign-up is hidden and blocked.'},
];

const DEFAULT_HOURS = 'Monday – Friday, 8:00 AM – 5:00 PM';

const EMPTY_DEPT = {
  name: '',
  shortCode: '',
  description: '',
  companyEmail: '',
  companyPhone: '',
  registrationNumber: '',
  officeLocation: '',
  counterNumber: '',
  accentColor: '#059669',
};

const EMPTY_STAFF = {
  name: '',
  email: '',
  phone: '',
  nationalId: '',
  password: '',
  confirmPassword: '',
  role: 'department' as UserRole,
  departmentId: '',
};

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';
const ROW_BTN = `inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
const ROW_NEUTRAL = `${ROW_BTN} border-neutral-200 bg-white text-neutral-800 hover:border-black hover:text-black`;
const ROW_DANGER = `${ROW_BTN} border-red-200 bg-white text-red-700 hover:bg-red-50`;
const ROW_SOLID_DANGER = `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`;
const ROW_WARN = `${ROW_BTN} border-amber-300 bg-white text-amber-800 hover:bg-amber-50`;
const ROW_OK = `${ROW_BTN} border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`;
const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600';
const FIELD = 'w-full px-3 py-2 text-sm';

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

const formatDateTime = (value: string | number | Date) =>
  new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function generateAccessCode() {
  // Skips look-alike characters (0/O, 1/I) so the code is easy to read out.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars = Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (n) => alphabet[n % alphabet.length],
  ).join('');
  return `HUDUMA-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** A flat section: a heading row with a hairline under it, then content. No box around it. */
const Section: React.FC<{
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({title, description, actions, className = '', children}) => (
  <section className={`min-w-0 ${className}`}>
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-3">
      <div className="min-w-0">
        <h2 className="font-display text-base font-semibold text-black">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-neutral-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </section>
);

const Field: React.FC<{label: string; className?: string; children: React.ReactNode}> = ({
  label,
  className = '',
  children,
}) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="mb-1 block text-xs font-medium text-neutral-700">{label}</span>
    {children}
  </label>
);

const EmptyState: React.FC<{children: React.ReactNode}> = ({children}) => (
  <div className="py-10 text-center text-sm text-neutral-500">{children}</div>
);

const StatusText: React.FC<{blocked?: boolean | null}> = ({blocked}) => (
  <span
    className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
      blocked ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
    }`}
  >
    {blocked ? 'Blocked' : 'Active'}
  </span>
);

const DeptBadge: React.FC<{dept: Dept}> = ({dept}) =>
  dept.logoUrl ? (
    <img
      src={dept.logoUrl}
      alt=""
      className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover"
    />
  ) : (
    <span
      aria-hidden
      style={{backgroundColor: dept.accentColor || '#DC2626'}}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
    >
      {dept.shortCode}
    </span>
  );

/** A destructive action that needs a second, explicit click. */
const ConfirmButton: React.FC<{
  label: string;
  confirmLabel: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
}> = ({label, confirmLabel, icon, iconOnly, disabled, onConfirm}) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!armed) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setArmed(true)}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        className={ROW_DANGER}
      >
        {icon}
        {!iconOnly && <span>{label}</span>}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={async () => {
          setBusy(true);
          await onConfirm();
          setBusy(false);
          setArmed(false);
        }}
        className={ROW_SOLID_DANGER}
      >
        {busy ? 'Working…' : confirmLabel}
      </button>
      <button
        type="button"
        autoFocus
        disabled={busy}
        onClick={() => setArmed(false)}
        className={ROW_NEUTRAL}
      >
        Cancel
      </button>
    </span>
  );
};

/** Underline tabs; arrow keys move between them, and they scroll sideways on small screens. */
const AdminTabs: React.FC<{
  value: AdminTab;
  onChange: (tab: AdminTab) => void;
  pendingCount: number;
}> = ({value, onChange, pendingCount}) => {
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    const count = ADMIN_TABS.length;
    const next =
      e.key === 'ArrowRight'
        ? (index + 1) % count
        : e.key === 'ArrowLeft'
          ? (index - 1 + count) % count
          : null;
    if (next === null) return;
    e.preventDefault();
    onChange(ADMIN_TABS[next].id);
    document.getElementById(`admin-tab-${ADMIN_TABS[next].id}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Admin console sections"
      className="-mx-4 flex gap-6 overflow-x-auto border-b border-neutral-200 px-4 sm:mx-0 sm:px-0"
    >
      {ADMIN_TABS.map(({id, label, icon: Icon}, index) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`admin-tab-${id}`}
            aria-selected={active}
            aria-controls="admin-panel"
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-3 text-sm font-semibold transition ${FOCUS_RING} ${
              active
                ? 'border-red-600 text-black'
                : 'border-transparent text-neutral-500 hover:text-black'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            <span>{label}</span>
            {id === 'departments' && pendingCount > 0 && (
              <span
                aria-label={`${pendingCount} awaiting approval`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
              >
                {pendingCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  // Remember the open section, so coming back from a poster or chat doesn't reset it.
  const [tabRaw, setTab] = usePersistedInput('communications', {storageKey: 'admin-tab'});
  const tab: AdminTab = ADMIN_TABS.find((t) => t.id === tabRaw)?.id ?? 'communications';

  // Messages
  const [globalFilter, setGlobalFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sorting, setSorting] = useState<SortingState>([]);

  // Desks
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [deptForm, setDeptForm] = useState(EMPTY_DEPT);
  const [deptLogo, setDeptLogo] = useState<File | null>(null);

  // Users
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pendingRole, setPendingRole] = useState<{userId: number; role: UserRole} | null>(null);
  const [userToDelete, setUserToDelete] = useState<{id: number; name: string} | null>(null);

  // Broadcast
  const [broadcast, setBroadcast] = useState({title: '', content: '', sendEmail: true});
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);

  // Settings: a draft only exists while there are unsaved edits.
  const [policyDraft, setPolicyDraft] = useState<{mode: DepartmentSignupMode; code: string} | null>(
    null,
  );
  const [profileDraft, setProfileDraft] = useState<{
    centerName: string;
    centerLocation: string;
    supportEmail: string;
    supportPhone: string;
    serviceHours: string;
    centerDescription: string;
  } | null>(null);

  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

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

  const refreshAll = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
    ]);
  };

  /** Shared busy state and toasts for every change made from this page. */
  const runAction = async (
    key: string,
    task: () => Promise<string>,
    fallback: string,
    tone: 'success' | 'info' | 'warning' = 'success',
  ) => {
    setBusyKeys((prev) => new Set(prev).add(key));
    try {
      const message = await task();
      toast[tone](message);
      return true;
    } catch (err) {
      toast.error(errorText(err, fallback));
      return false;
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  /** Returns the normalised number, '' if left blank, or null (with a warning) if invalid. */
  const checkPhone = (value: string) => {
    if (!value.trim()) return '';
    const result = validateKenyanPhone(value);
    if (!result.valid) {
      toast.warning(result.error || 'Enter a valid Kenyan phone number.');
      return null;
    }
    return result.normalized;
  };

  const filteredComms = useMemo(() => {
    const rows = data?.communications || [];
    return rows.filter((r) => {
      if (channelFilter !== 'all' && r.channelSlug !== channelFilter) return false;
      // Public lobby messages have no open/resolved state.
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
            <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500">
              {formatDateTime(info.getValue())}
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
              className={`whitespace-nowrap text-left text-xs font-semibold text-red-600 hover:underline ${FOCUS_RING}`}
            >
              {info.row.original.isGeneral ? '#general' : info.getValue()}
            </button>
          ),
        }),
        columnHelper.accessor('senderName', {
          header: 'Sender',
          cell: (info) => (
            <div className="min-w-0">
              <div className="text-xs font-medium text-neutral-900">{info.getValue()}</div>
              <div className="text-xs text-neutral-500">
                {ROLE_LABELS[info.row.original.senderRole] || info.row.original.senderRole}
                {info.row.original.citizenName ? ` · Re: ${info.row.original.citizenName}` : ''}
              </div>
            </div>
          ),
        }),
        columnHelper.accessor('content', {
          header: 'Message',
          cell: (info) => (
            <div className="min-w-[200px] max-w-md">
              <p className="line-clamp-2 text-xs text-neutral-700">
                {info.getValue() || '(Attachment only)'}
              </p>
              {info.row.original.attachmentName && (
                <div className="mt-0.5 text-xs text-sky-700">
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
                className={`whitespace-nowrap text-xs font-semibold ${
                  info.getValue() === 'resolved' ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {info.getValue() === 'resolved' ? 'Resolved' : 'Open'}
              </span>
            ),
        }),
        ...(isPrimaryAdmin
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
                    <ConfirmButton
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
                          toast.info('Message removed.');
                        } catch (err) {
                          toast.error(errorText(err, 'Unable to remove message'));
                        }
                      }}
                    />
                  );
                },
              }),
            ]
          : []),
      ]),
    // `toast` is left out on purpose: new column definitions would remount the cells.
    [isPrimaryAdmin, isOnline, navigate, refetch, user?.id],
  );

  const table = useTable({
    features: commTableFeatures,
    data: filteredComms,
    columns,
    // Keeps a pending delete confirmation on its own message when new ones arrive.
    getRowId: (row) => String(row.id),
    state: {sorting, globalFilter},
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
  });

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  const kpis = data?.kpis;
  const nonGeneralDepts = (data?.departments || []).filter((d) => !d.isGeneral);
  const pendingDepts = nonGeneralDepts.filter((d) => d.isApproved === false);
  const approvedDepts = nonGeneralDepts.filter((d) => d.isApproved !== false);
  const pendingApprovalsCount = pendingDepts.length || kpis?.pendingDepartments || 0;

  const allUsers = data?.users || [];
  const userQuery = userSearch.trim().toLowerCase();
  const visibleUsers = allUsers.filter(
    (u) =>
      (roleFilter === 'all' || u.role === roleFilter) &&
      (!userQuery ||
        [u.name, u.email, u.phone, u.nationalId].some((v) =>
          v?.toLowerCase().includes(userQuery),
        )),
  );

  const savedPolicy = {
    mode: data?.departmentSignupMode || 'open',
    code: data?.departmentSignupCode || '',
  };
  const policy = policyDraft ?? savedPolicy;
  const policyDirty = policy.mode !== savedPolicy.mode || policy.code !== savedPolicy.code;

  const savedProfile = {
    centerName: data?.branding?.centerName || '',
    centerLocation: data?.branding?.centerLocation || '',
    supportEmail: data?.branding?.supportEmail || '',
    supportPhone: data?.branding?.supportPhone || '',
    serviceHours: data?.branding?.serviceHours || DEFAULT_HOURS,
    centerDescription: data?.branding?.centerDescription || '',
  };
  const profile = profileDraft ?? savedProfile;
  const editProfile = (patch: Partial<typeof savedProfile>) =>
    setProfileDraft({...profile, ...patch});

  const editDept = (patch: Partial<typeof EMPTY_DEPT>) =>
    setDeptForm((prev) => ({...prev, ...patch}));
  const editStaff = (patch: Partial<typeof EMPTY_STAFF>) =>
    setStaffForm((prev) => ({...prev, ...patch}));
  const editBroadcast = (patch: Partial<typeof broadcast>) => {
    setBroadcast((prev) => ({...prev, ...patch}));
    setConfirmBroadcast(false);
  };

  const openRoom = (slug: string) =>
    void navigate({to: '/channels/$channelId', params: {channelId: slug}});
  const openDeptPoster = (slug: string) =>
    void navigate({to: '/poster', search: {type: 'department', dept: slug}});

  const clearMessageFilters = () => {
    setGlobalFilter('');
    setChannelFilter('all');
    setStatusFilter('all');
  };
  const hasMessageFilters =
    globalFilter !== '' || channelFilter !== 'all' || statusFilter !== 'all';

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

  const handleCreateDepartment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formElement = e.currentTarget;
    const phone = checkPhone(deptForm.companyPhone);
    if (phone === null) return;

    await runAction(
      'create-dept',
      async () => {
        const form = new FormData();
        Object.entries({...deptForm, companyPhone: phone}).forEach(([key, value]) =>
          form.append(key, value),
        );
        if (deptLogo) form.append('logo', deptLogo);
        await api.createDepartment(form);
        setDeptForm(EMPTY_DEPT);
        setDeptLogo(null);
        formElement.reset(); // also clears the file input
        setShowDeptForm(false);
        await refreshAll();
        return 'New department room created.';
      },
      'Failed to create department',
    );
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const strength = evaluatePasswordStrength(staffForm.password);
    if (!strength.valid) {
      toast.warning(strength.error || 'Please choose a strong password.', {title: 'Weak password'});
      return;
    }
    if (staffForm.password !== staffForm.confirmPassword) {
      toast.warning('Passwords do not match.', {title: 'Password mismatch'});
      return;
    }
    const phone = checkPhone(staffForm.phone);
    if (phone === null) return;

    await runAction(
      'create-user',
      async () => {
        await api.createUser({
          name: staffForm.name,
          email: staffForm.email,
          phone,
          nationalId: staffForm.nationalId,
          password: staffForm.password,
          role: staffForm.role,
          departmentId: staffForm.role === 'department' ? Number(staffForm.departmentId) : null,
        });
        setStaffForm(EMPTY_STAFF);
        setShowStaffForm(false);
        await refetch();
        return 'Account created. Sign-in details are recorded in the email log.';
      },
      'Failed to create user',
    );
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    const target = userToDelete;
    const ok = await runAction(
      'user-delete',
      async () => {
        await api.deleteUser(target.id);
        await refetch();
        return `Deleted ${target.name}’s account.`;
      },
      'Failed to delete user',
      'info',
    );
    if (ok) setUserToDelete(null);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    // First submit asks for confirmation; the second one sends.
    if (!confirmBroadcast) {
      setConfirmBroadcast(true);
      return;
    }
    await runAction(
      'broadcast',
      async () => {
        const res = await api.broadcastAnnouncement(broadcast);
        setBroadcast({title: '', content: '', sendEmail: true});
        setConfirmBroadcast(false);
        await refetch();
        return `Posted to #general. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`;
      },
      'Broadcast failed',
    );
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (policy.mode === 'restricted' && policy.code.trim().length < 4) {
      toast.warning('Enter an access code of at least 4 characters.');
      return;
    }
    await runAction(
      'policy',
      async () => {
        const res = await api.updateDepartmentSignupPolicy({
          mode: policy.mode,
          signupCode: policy.code.trim(),
        });
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old
            ? {
                ...old,
                departmentSignupMode: res.departmentSignupMode,
                departmentSignupCode: res.departmentSignupCode,
              }
            : old,
        );
        setPolicyDraft(null);
        await refreshAll();
        return 'Desk sign-up policy updated.';
      },
      'Failed to update department sign-up policy',
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const supportPhone = checkPhone(profile.supportPhone);
    if (supportPhone === null) return;

    await runAction(
      'profile',
      async () => {
        const res = await api.updateCentreProfile({...profile, supportPhone});
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, branding: {...old.branding, ...res.branding}} : old,
        );
        setProfileDraft(null);
        await refreshAll();
        return `${res.branding.centerName} details updated.`;
      },
      'Failed to update centre profile',
    );
  };

  const loadingOr = (content: React.ReactNode) =>
    data ? (
      content
    ) : (
      <EmptyState>
        {isLoading ? 'Loading…' : !isOnline ? 'Reconnect to load this section.' : 'No data loaded.'}
      </EmptyState>
    );

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {/* Back button replaces the navbar */}
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => openRoom('general')}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back to chat</span>
          </Button>

          <DropdownMenu
            align="right"
            label="More admin links"
            menuClassName="w-56"
            trigger={({open, toggle}) => (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label="More links"
                className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-neutral-600 transition hover:bg-neutral-100 hover:text-black ${FOCUS_RING}`}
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
                <DropdownMenuLabel>Workspace &amp; pages</DropdownMenuLabel>
                <DropdownMenuItem
                  icon={<Building2 className="h-3.5 w-3.5 text-neutral-600" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/centre'});
                  }}
                >
                  Huduma Centre page
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<Info className="h-3.5 w-3.5 text-neutral-600" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/info'});
                  }}
                >
                  About system
                </DropdownMenuItem>
                {isPrimaryAdmin && (
                  <DropdownMenuItem
                    icon={<Building2 className="h-3.5 w-3.5 text-neutral-600" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/department-settings'});
                    }}
                  >
                    Department desk settings
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  icon={<Settings className="h-3.5 w-3.5 text-neutral-600" />}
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
            <h1 className="font-display text-2xl font-bold tracking-tight">Admin console</h1>
            <p className="mt-1 text-sm text-neutral-600">
              {data?.branding?.centerName || 'Huduma Centre'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {dataUpdatedAt > 0 && (
              <span className="text-xs text-neutral-500">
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
              className={ROW_NEUTRAL}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {isReadOnlyManager && (
          <div className="flex items-start gap-2.5 border-l-2 border-neutral-300 pl-4 text-xs text-neutral-700">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            <p>
              <span className="font-semibold text-black">Manager access.</span> You can view all
              rooms and logs, set the desk sign-up policy, and approve or deny new desks. Other
              changes need the primary administrator.
            </p>
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-red-600 pl-4 text-xs font-medium text-red-800"
          >
            <span>
              {data
                ? 'Could not refresh. You may be seeing older information.'
                : 'Could not load the admin data.'}
            </span>
            <button type="button" onClick={() => void refetch()} className={ROW_DANGER}>
              Try again
            </button>
          </div>
        )}

        {/* Key figures: one line of numbers with hairline dividers, no tiles */}
        <motion.dl
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 gap-y-5 border-y border-neutral-200 py-5 sm:grid-cols-3 lg:grid-cols-6"
        >
          {[
            {label: 'Messages', value: kpis?.totalMessages},
            {label: 'Open inquiries', value: kpis?.openInquiries},
            {label: 'Resolved', value: kpis?.resolvedInquiries},
            {label: 'Users', value: kpis?.totalUsers},
            {label: 'Emails sent', value: kpis?.emailsSent},
            {label: 'Push subscribers', value: kpis?.pushSubscribers},
          ].map((stat) => (
            <motion.div
              key={stat.label}
              variants={staggerItem}
              className="px-4 first:pl-0 lg:border-l lg:border-neutral-200 lg:first:border-l-0"
            >
              <dt className="text-xs text-neutral-500">{stat.label}</dt>
              <dd className="mt-0.5 text-2xl font-bold tabular-nums">
                {stat.value?.toLocaleString() ?? '—'}
              </dd>
            </motion.div>
          ))}
        </motion.dl>

        <AdminTabs value={tab} onChange={setTab} pendingCount={pendingApprovalsCount} />

        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            id="admin-panel"
            role="tabpanel"
            aria-labelledby={`admin-tab-${tab}`}
            initial={{opacity: 0, y: 6}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -6}}
            transition={{duration: 0.15}}
            className="space-y-10"
          >
            {tab === 'communications' && (
              <Section
                title="Live messages"
                description={
                  data ? `${table.getRowModel().rows.length} shown` : 'Recent activity in all rooms'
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
                    {(data?.departments || []).map((d) => (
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
                    <button type="button" onClick={clearMessageFilters} className={ROW_NEUTRAL}>
                      <X className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                {loadingOr(
                  table.getRowModel().rows.length === 0 ? (
                    <EmptyState>
                      {hasMessageFilters ? 'No messages match these filters.' : 'No messages yet.'}
                    </EmptyState>
                  ) : (
                    <div className="max-h-[560px] overflow-auto border-t border-neutral-200">
                      <table className="w-full min-w-[720px] border-collapse text-left">
                        <thead className="sticky top-0 z-10 bg-white">
                          {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id} className="border-b border-neutral-200">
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
                                        className={`flex items-center gap-1 hover:text-black ${FOCUS_RING}`}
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
                        <tbody className="divide-y divide-neutral-100">
                          {table.getRowModel().rows.map((row) => (
                            <tr key={row.id} className="hover:bg-neutral-50">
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
                  ),
                )}
              </Section>
            )}

            {tab === 'departments' && (
              <>
                {pendingDepts.length > 0 && (
                  <section className="border-l-2 border-amber-500 pl-4">
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
                      <Clock className="h-4 w-4 text-amber-700" aria-hidden />
                      <span>Waiting for approval ({pendingDepts.length})</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700">
                      Approving activates the desk and notifies its officer. Denying permanently
                      removes the registration and the pending officer account.
                    </p>
                    <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200">
                      {pendingDepts.map((dept) => (
                        <li
                          key={dept.id}
                          className="flex flex-wrap items-center justify-between gap-4 py-4"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <DeptBadge dept={dept} />
                            <div className="min-w-0 space-y-1">
                              <div className="text-sm font-bold">
                                {dept.name}{' '}
                                <span className="font-mono text-xs text-red-600">
                                  {dept.shortCode}
                                </span>
                              </div>
                              <p className="text-xs text-neutral-600">{dept.description}</p>
                              <p className="break-words text-xs text-neutral-500">
                                {[
                                  dept.registrationNumber && `Reg: ${dept.registrationNumber}`,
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
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy(`dept-${dept.id}`) || !isOnline}
                              onClick={() => void handleApproveDepartment(dept)}
                              className={`${ROW_BTN} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{isBusy(`dept-${dept.id}`) ? 'Working…' : 'Approve'}</span>
                            </button>
                            <ConfirmButton
                              label="Deny"
                              confirmLabel="Confirm removal"
                              disabled={isBusy(`dept-${dept.id}`) || !isOnline}
                              onConfirm={() => handleDenyDepartment(dept)}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {isPrimaryAdmin && showDeptForm && (
                  <Section title="Add a department room">
                    <form onSubmit={(e) => void handleCreateDepartment(e)} className="pt-5">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label="Department name" className="lg:col-span-3">
                          <Input required value={deptForm.name} onChange={(e) => editDept({name: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Short code">
                          <Input required maxLength={6} placeholder="e.g. KRA" value={deptForm.shortCode} onChange={(e) => editDept({shortCode: e.target.value.toUpperCase()})} className={FIELD} />
                        </Field>
                        <Field label="Description" className="sm:col-span-2 lg:col-span-4">
                          <Input required value={deptForm.description} onChange={(e) => editDept({description: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Official email (optional)" className="lg:col-span-2">
                          <Input type="email" value={deptForm.companyEmail} onChange={(e) => editDept({companyEmail: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Phone (optional)">
                          <Input type="tel" placeholder="+254 7XX XXX XXX" value={deptForm.companyPhone} onChange={(e) => editDept({companyPhone: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Agency reg code (optional)">
                          <Input value={deptForm.registrationNumber} onChange={(e) => editDept({registrationNumber: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Counter number (optional)">
                          <Input value={deptForm.counterNumber} onChange={(e) => editDept({counterNumber: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Branch / location (optional)" className="lg:col-span-2">
                          <Input value={deptForm.officeLocation} onChange={(e) => editDept({officeLocation: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Accent colour">
                          <input type="color" value={deptForm.accentColor} onChange={(e) => editDept({accentColor: e.target.value})} className="h-10 w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1" />
                        </Field>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-3 text-xs text-neutral-600 focus-within:border-red-600 hover:border-red-500 sm:col-span-2 lg:col-span-4">
                          <ImagePlus className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                          <span className="truncate">
                            {deptLogo ? deptLogo.name : 'Upload department logo (optional)'}
                          </span>
                          <input type="file" accept="image/*" className="sr-only" onChange={(e) => setDeptLogo(e.target.files?.[0] || null)} />
                        </label>
                      </div>
                      <div className="mt-4 flex justify-end">
                        <Button type="submit" disabled={isBusy('create-dept') || !isOnline}>
                          {isBusy('create-dept') ? 'Adding…' : 'Add room'}
                        </Button>
                      </div>
                    </form>
                  </Section>
                )}

                <Section
                  title="Active service desks"
                  description={data ? `${approvedDepts.length} registered` : undefined}
                  actions={
                    isPrimaryAdmin && (
                      <button
                        type="button"
                        aria-expanded={showDeptForm}
                        onClick={() => setShowDeptForm((v) => !v)}
                        className={ROW_NEUTRAL}
                      >
                        {showDeptForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{showDeptForm ? 'Close form' : 'Add department'}</span>
                      </button>
                    )
                  }
                >
                  {loadingOr(
                    approvedDepts.length === 0 ? (
                      <EmptyState>No active departments yet.</EmptyState>
                    ) : (
                      <ul className="divide-y divide-neutral-200">
                        {approvedDepts.map((d) => (
                          <li
                            key={d.id}
                            className="flex flex-col gap-3 py-4 xl:flex-row xl:items-center xl:justify-between"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <DeptBadge dept={d} />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold">{d.name}</span>
                                  <StatusText blocked={d.isBlocked} />
                                </div>
                                <p className="mt-0.5 break-words text-xs text-neutral-600">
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
                                <p className="mt-0.5 text-xs tabular-nums text-neutral-500">
                                  {d.clientCount ?? 0} client{(d.clientCount ?? 0) === 1 ? '' : 's'} ·{' '}
                                  {d.messageCount ?? 0} messages · {d.openInquiries ?? 0} open
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 xl:justify-end">
                              <button type="button" onClick={() => openRoom(d.slug)} className={ROW_NEUTRAL}>
                                <MessageSquare className="h-3 w-3" />
                                <span>Chats</span>
                              </button>
                              <Link to="/departments/$slug" params={{slug: d.slug}} className={ROW_NEUTRAL}>
                                Public page
                              </Link>
                              {isPrimaryAdmin && (
                                <>
                                  <button type="button" onClick={() => openDeptPoster(d.slug)} className={ROW_NEUTRAL}>
                                    <QrCode className="h-3 w-3" />
                                    <span>Poster</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void navigate({to: '/department-settings', search: {dept: d.slug}})
                                    }
                                    className={ROW_NEUTRAL}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy(`dept-${d.id}`) || !isOnline}
                                    onClick={() =>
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
                                      )
                                    }
                                    className={d.isBlocked ? ROW_OK : ROW_WARN}
                                  >
                                    {d.isBlocked ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                                    <span>{d.isBlocked ? 'Unblock' : 'Block'}</span>
                                  </button>
                                  <ConfirmButton
                                    label="Remove"
                                    confirmLabel="Remove desk"
                                    icon={<Trash2 className="h-3 w-3" />}
                                    disabled={isBusy(`dept-${d.id}`) || !isOnline}
                                    onConfirm={() =>
                                      runAction(
                                        `dept-${d.id}`,
                                        async () => {
                                          await api.deleteDepartment(d.id);
                                          await refreshAll();
                                          return `Removed ${d.name}.`;
                                        },
                                        'Failed to remove department',
                                        'info',
                                      )
                                    }
                                  />
                                </>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ),
                  )}
                </Section>
              </>
            )}

            {tab === 'users' && (
              <>
                {isPrimaryAdmin && showStaffForm && (
                  <Section title="Create an account">
                    <form onSubmit={(e) => void handleCreateStaff(e)} className="pt-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Role">
                          <Select value={staffForm.role} onChange={(e) => editStaff({role: e.target.value as UserRole})} className={FIELD}>
                            <option value="department">Department officer</option>
                            <option value="manager">Manager (read-only)</option>
                            <option value="citizen">Citizen</option>
                          </Select>
                        </Field>
                        {staffForm.role === 'department' ? (
                          <Field label="Department">
                            <Select required value={staffForm.departmentId} onChange={(e) => editStaff({departmentId: e.target.value})} className={FIELD}>
                              <option value="">Choose a department</option>
                              {approvedDepts.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} ({d.shortCode})
                                </option>
                              ))}
                            </Select>
                          </Field>
                        ) : (
                          <p className="self-end pb-2 text-xs text-neutral-600">
                            {staffForm.role === 'manager'
                              ? 'Managers can view every room, client thread and log.'
                              : 'Citizens use the public lobby and private inquiries.'}
                          </p>
                        )}
                        <Field label="Full name">
                          <Input required autoComplete="off" value={staffForm.name} onChange={(e) => editStaff({name: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Email address">
                          <Input type="email" required autoComplete="off" value={staffForm.email} onChange={(e) => editStaff({email: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Phone (optional)">
                          <Input type="tel" placeholder="+254 7XX XXX XXX" value={staffForm.phone} onChange={(e) => editStaff({phone: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="ID / staff number (optional)">
                          <Input value={staffForm.nationalId} onChange={(e) => editStaff({nationalId: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Password">
                          <Input type="password" required autoComplete="new-password" value={staffForm.password} onChange={(e) => editStaff({password: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Confirm password">
                          <Input type="password" required autoComplete="new-password" value={staffForm.confirmPassword} onChange={(e) => editStaff({confirmPassword: e.target.value})} className={FIELD} />
                        </Field>
                        {staffForm.password && (
                          <div className="sm:col-span-2">
                            <PasswordStrengthHints password={staffForm.password} confirmPassword={staffForm.confirmPassword} />
                          </div>
                        )}
                      </div>
                      <div className="mt-4 flex justify-end">
                        <Button type="submit" disabled={isBusy('create-user') || !isOnline}>
                          {isBusy('create-user') ? 'Creating…' : 'Create account'}
                        </Button>
                      </div>
                    </form>
                  </Section>
                )}

                <Section
                  title="Users"
                  description={data ? `${visibleUsers.length} of ${allUsers.length} shown` : undefined}
                  actions={
                    isPrimaryAdmin && (
                      <button
                        type="button"
                        aria-expanded={showStaffForm}
                        onClick={() => setShowStaffForm((v) => !v)}
                        className={ROW_NEUTRAL}
                      >
                        {showStaffForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{showStaffForm ? 'Close form' : 'Create account'}</span>
                      </button>
                    )
                  }
                >
                  <div className="grid gap-2 py-3 sm:grid-cols-[1fr_auto]">
                    <Input
                      type="search"
                      aria-label="Search users"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search name, email, phone or ID"
                      className="w-full px-3 py-2 text-xs"
                    />
                    <Select
                      aria-label="Filter by role"
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="px-3 py-2 text-xs"
                    >
                      <option value="all">All roles</option>
                      {Object.entries(ROLE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {loadingOr(
                    visibleUsers.length === 0 ? (
                      <EmptyState>
                        {allUsers.length === 0 ? 'No users yet.' : 'No users match your search.'}
                      </EmptyState>
                    ) : (
                      <div className="overflow-x-auto border-t border-neutral-200">
                        <table className="w-full min-w-[760px] border-collapse text-left">
                          <thead>
                            <tr className="border-b border-neutral-200">
                              <th className={TH}>User</th>
                              <th className={TH}>ID &amp; location</th>
                              <th className={TH}>Role</th>
                              <th className={TH}>Department</th>
                              <th className={TH}>Status</th>
                              {isPrimaryAdmin && <th className={`${TH} text-right`}>Actions</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {visibleUsers.map((u) => {
                              const isProtected = u.id === user.id || u.role === 'admin';
                              const canEdit = isPrimaryAdmin && !isProtected;
                              const key = `user-${u.id}`;
                              const disabled = isBusy(key) || !isOnline;
                              const nextRole = pendingRole?.userId === u.id ? pendingRole.role : null;
                              const currentDept = approvedDepts.find((d) => d.id === u.departmentId);
                              const targetDept = currentDept ?? approvedDepts[0];

                              return (
                                <tr key={u.id} className="align-top hover:bg-neutral-50">
                                  <td className="px-4 py-3">
                                    <div className="flex items-start gap-2.5">
                                      <UserAvatar name={u.name} color={u.avatarColor} src={u.avatarUrl} size="xs" />
                                      <div className="min-w-0 text-xs">
                                        <div className="font-semibold">{u.name}</div>
                                        <div className="text-neutral-600">{u.email}</div>
                                        {u.phone && <div className="text-neutral-500">{u.phone}</div>}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-neutral-600">
                                    <div className="font-mono">{u.nationalId || '—'}</div>
                                    {u.location && <div className="text-neutral-500">{u.location}</div>}
                                  </td>
                                  <td className="px-4 py-3 text-xs">
                                    {!canEdit ? (
                                      <span className="font-medium">{ROLE_LABELS[u.role] || u.role}</span>
                                    ) : (
                                      <div className="space-y-1.5">
                                        <Select
                                          aria-label={`Role for ${u.name}`}
                                          value={nextRole ?? u.role}
                                          disabled={disabled}
                                          onChange={(e) => {
                                            const role = e.target.value as UserRole;
                                            if (role === 'department' && !targetDept) {
                                              toast.warning('Add or approve a department first.');
                                              return;
                                            }
                                            setPendingRole(role === u.role ? null : {userId: u.id, role});
                                          }}
                                          className="px-2 py-1.5 text-xs"
                                        >
                                          <option value="citizen">Citizen</option>
                                          <option value="department">Department officer</option>
                                          <option value="manager">Manager (read-only)</option>
                                        </Select>
                                        {nextRole && (
                                          <div className="space-y-1.5">
                                            {nextRole === 'department' && targetDept && (
                                              <p className="text-neutral-600">Assigns to {targetDept.name}</p>
                                            )}
                                            {nextRole === 'manager' && (
                                              <p className="text-neutral-600">Can view all private threads</p>
                                            )}
                                            <div className="flex gap-1">
                                              <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() =>
                                                  void runAction(
                                                    key,
                                                    async () => {
                                                      await api.updateUserRole(u.id, {
                                                        role: nextRole,
                                                        departmentId:
                                                          nextRole === 'department'
                                                            ? (targetDept?.id ?? null)
                                                            : null,
                                                      });
                                                      await refetch();
                                                      setPendingRole(null);
                                                      return `${u.name} is now: ${ROLE_LABELS[nextRole]}.`;
                                                    },
                                                    'Failed to update role',
                                                  )
                                                }
                                                className={ROW_SOLID_DANGER}
                                              >
                                                Confirm
                                              </button>
                                              <button type="button" onClick={() => setPendingRole(null)} className={ROW_NEUTRAL}>
                                                Cancel
                                              </button>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-neutral-700">
                                    {u.role !== 'department' ? (
                                      <span className="text-neutral-500">
                                        {u.role === 'citizen' ? 'Public + private inquiries' : 'All rooms'}
                                      </span>
                                    ) : canEdit ? (
                                      <Select
                                        aria-label={`Department for ${u.name}`}
                                        value={currentDept?.id ?? ''}
                                        disabled={disabled}
                                        onChange={(e) => {
                                          const departmentId = Number(e.target.value);
                                          if (!departmentId) return;
                                          void runAction(
                                            key,
                                            async () => {
                                              await api.updateUserRole(u.id, {role: 'department', departmentId});
                                              await refetch();
                                              return `Reassigned ${u.name}.`;
                                            },
                                            'Failed to reassign department',
                                          );
                                        }}
                                        className="max-w-[200px] px-2 py-1.5 text-xs"
                                      >
                                        {!currentDept && <option value="">Unassigned</option>}
                                        {approvedDepts.map((d) => (
                                          <option key={d.id} value={d.id}>
                                            {d.name}
                                          </option>
                                        ))}
                                      </Select>
                                    ) : (
                                      nonGeneralDepts.find((d) => d.id === u.departmentId)?.name || 'Unassigned'
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <StatusText blocked={u.isBlocked} />
                                  </td>
                                  {isPrimaryAdmin && (
                                    <td className="px-4 py-3 text-right">
                                      {isProtected ? (
                                        <span className="text-xs text-neutral-400">Protected</span>
                                      ) : (
                                        <div className="inline-flex items-center justify-end gap-1.5">
                                          <button
                                            type="button"
                                            disabled={disabled}
                                            onClick={() =>
                                              void runAction(
                                                key,
                                                async () => {
                                                  await api.updateUserRole(u.id, {isBlocked: !u.isBlocked});
                                                  await refetch();
                                                  return u.isBlocked
                                                    ? `${u.name} unblocked.`
                                                    : `${u.name} blocked and disconnected.`;
                                                },
                                                'Failed to update user status',
                                                u.isBlocked ? 'success' : 'warning',
                                              )
                                            }
                                            className={u.isBlocked ? ROW_OK : ROW_WARN}
                                          >
                                            {u.isBlocked ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                                            <span>{u.isBlocked ? 'Unblock' : 'Block'}</span>
                                          </button>
                                          {/* Deleting an account sits behind a menu and a confirm dialog */}
                                          <DropdownMenu
                                            align="right"
                                            label={`More actions for ${u.name}`}
                                            menuClassName="w-48"
                                            trigger={({open, toggle}) => (
                                              <button
                                                type="button"
                                                onClick={toggle}
                                                aria-expanded={open}
                                                aria-haspopup="menu"
                                                aria-label={`More actions for ${u.name}`}
                                                disabled={disabled}
                                                className={`flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-black disabled:opacity-50 ${FOCUS_RING}`}
                                              >
                                                <MoreHorizontal className="h-4 w-4" />
                                              </button>
                                            )}
                                          >
                                            {({close}) => (
                                              <DropdownMenuItem
                                                danger
                                                icon={<Trash2 className="h-3.5 w-3.5 text-red-600" />}
                                                onClick={() => {
                                                  close();
                                                  setUserToDelete({id: u.id, name: u.name});
                                                }}
                                              >
                                                Delete account…
                                              </DropdownMenuItem>
                                            )}
                                          </DropdownMenu>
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
                    ),
                  )}
                </Section>
              </>
            )}

            {tab === 'broadcasts' && (
              <div className="grid items-start gap-10 lg:grid-cols-12">
                {isPrimaryAdmin && (
                  <Section
                    title="New announcement"
                    description="Posts to #general and sends push notifications."
                    className="lg:col-span-5"
                  >
                    <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-4 pt-5">
                      <Field label="Title">
                        <Input required value={broadcast.title} onChange={(e) => editBroadcast({title: e.target.value})} className={FIELD} />
                      </Field>
                      <Field label="Message">
                        <Textarea rows={5} required value={broadcast.content} onChange={(e) => editBroadcast({content: e.target.value})} placeholder="Service update, branch hours or official notice" className={FIELD} />
                      </Field>
                      <label className="flex items-center gap-2 text-sm text-neutral-700">
                        <input type="checkbox" checked={broadcast.sendEmail} onChange={(e) => editBroadcast({sendEmail: e.target.checked})} className="h-4 w-4 rounded border-neutral-300 accent-red-600" />
                        <span>Also send by email</span>
                      </label>

                      {confirmBroadcast && (
                        <p role="alert" className="border-l-2 border-amber-500 pl-3 text-xs text-amber-950">
                          This goes out to users immediately
                          {broadcast.sendEmail ? ', including by email' : ''}. Send it?
                        </p>
                      )}

                      <div className="flex gap-2">
                        {confirmBroadcast && (
                          <Button type="button" variant="outline" onClick={() => setConfirmBroadcast(false)} disabled={isBusy('broadcast')}>
                            Cancel
                          </Button>
                        )}
                        <Button type="submit" className="flex-1" disabled={isBusy('broadcast') || !isOnline}>
                          {isBusy('broadcast')
                            ? 'Sending…'
                            : confirmBroadcast
                              ? 'Yes, send now'
                              : 'Review and send'}
                        </Button>
                      </div>
                    </form>
                  </Section>
                )}

                <Section title="Email log" className={isPrimaryAdmin ? 'lg:col-span-7' : 'lg:col-span-12'}>
                  {loadingOr(
                    (data?.emailLogs || []).length === 0 ? (
                      <EmptyState>No emails sent yet.</EmptyState>
                    ) : (
                      <ul className="max-h-[520px] divide-y divide-neutral-200 overflow-y-auto">
                        {(data?.emailLogs || []).map((log) => (
                          <li key={log.id} className="py-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <span className="min-w-0 truncate text-sm font-semibold">{log.subject}</span>
                              <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                              <span className="break-all">To: {log.recipientEmail}</span>
                              <span
                                className={`font-semibold ${
                                  /fail|error|bounce|reject/i.test(log.status)
                                    ? 'text-red-600'
                                    : /sent|deliver/i.test(log.status)
                                      ? 'text-emerald-700'
                                      : 'text-neutral-700'
                                }`}
                              >
                                {log.status}
                              </span>
                              {log.previewUrl && (
                                <a href={log.previewUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-red-600 hover:underline">
                                  <span>Preview</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs text-neutral-600">{log.bodyPreview}</p>
                          </li>
                        ))}
                      </ul>
                    ),
                  )}
                </Section>
              </div>
            )}

            {tab === 'posters' && (
              <>
                <section className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
                  <div className="space-y-3">
                    <h2 className="font-display text-xl font-bold">Main entrance poster</h2>
                    <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
                      Print this for the entrance. Citizens scan the QR code to join Huduma Hub at{' '}
                      <span className="font-semibold text-black">
                        {data?.branding?.centerLocation || 'this Huduma Centre'}
                      </span>
                      .
                    </p>
                    <Button onClick={() => void navigate({to: '/poster', search: {type: 'centre'}})}>
                      <Printer className="h-3.5 w-3.5" />
                      <span>Customise and print</span>
                    </Button>
                  </div>
                  <QrCodeSvg
                    value={`${window.location.origin}/register?mode=citizen`}
                    size={140}
                    className="h-32 w-32 rounded-lg bg-white p-2"
                    ariaLabel="Huduma Centre entrance QR preview"
                  />
                </section>

                <Section
                  title="Department counter posters"
                  description="Each QR code joins citizens to that department’s private chat."
                >
                  {loadingOr(
                    approvedDepts.length === 0 ? (
                      <EmptyState>Approve or add a department under Desks first.</EmptyState>
                    ) : (
                      <motion.ul
                        variants={staggerContainer}
                        initial="hidden"
                        animate="visible"
                        className="divide-y divide-neutral-200"
                      >
                        {approvedDepts.map((dept) => (
                          <motion.li
                            key={dept.id}
                            variants={staggerItem}
                            transition={FAST_TRANSITION}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <DeptBadge dept={dept} />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-bold">{dept.name}</div>
                                <div className="text-xs text-neutral-600">
                                  {dept.shortCode}
                                  {dept.counterNumber
                                    ? ` · Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                                    : ''}
                                </div>
                                <p className="mt-1 line-clamp-1 text-xs text-neutral-500">
                                  {dept.description}
                                </p>
                              </div>
                            </div>
                            <button type="button" onClick={() => openDeptPoster(dept.slug)} className={ROW_NEUTRAL}>
                              <QrCode className="h-3.5 w-3.5" />
                              <span>Open poster</span>
                            </button>
                          </motion.li>
                        ))}
                      </motion.ul>
                    ),
                  )}
                </Section>
              </>
            )}

            {tab === 'settings' && (
              <>
                <Section
                  title="Department desk sign-up"
                  description="Controls whether new desks can register themselves."
                >
                  {loadingOr(
                    <form onSubmit={(e) => void handleSavePolicy(e)} className="pt-2">
                      <fieldset>
                        <legend className="sr-only">Sign-up mode</legend>
                        <div className="divide-y divide-neutral-200">
                          {SIGNUP_OPTIONS.map((option) => {
                            const selected = policy.mode === option.value;
                            return (
                              <label
                                key={option.value}
                                className="flex cursor-pointer items-start gap-3 py-3.5"
                              >
                                <input
                                  type="radio"
                                  name="signup-mode"
                                  checked={selected}
                                  onChange={() => setPolicyDraft({...policy, mode: option.value})}
                                  className="mt-0.5 accent-red-600"
                                />
                                <span>
                                  <span className="block text-sm font-semibold">
                                    {option.title}
                                    {savedPolicy.mode === option.value && (
                                      <span className="ml-2 text-xs font-medium text-neutral-500">Current</span>
                                    )}
                                  </span>
                                  <span className="mt-0.5 block text-xs text-neutral-600">{option.desc}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {policy.mode === 'restricted' && (
                        <div className="mt-2 flex flex-wrap items-end gap-3">
                          <Field label="Registration access code" className="min-w-[220px] flex-1">
                            <Input
                              required
                              value={policy.code}
                              onChange={(e) => setPolicyDraft({...policy, code: e.target.value})}
                              placeholder="At least 4 characters"
                              className="w-full px-3 py-2 font-mono text-sm"
                            />
                          </Field>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPolicyDraft({...policy, code: generateAccessCode()})}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Generate</span>
                          </Button>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                        {policyDirty && (
                          <>
                            <span className="text-xs font-medium text-amber-800">Unsaved changes</span>
                            <Button type="button" variant="outline" onClick={() => setPolicyDraft(null)}>
                              Discard
                            </Button>
                          </>
                        )}
                        <Button type="submit" disabled={!policyDirty || isBusy('policy') || !isOnline}>
                          {isBusy('policy') ? 'Saving…' : 'Save policy'}
                        </Button>
                      </div>
                    </form>,
                  )}
                </Section>

                {isPrimaryAdmin && (
                  <Section
                    title="Centre public profile"
                    description="Shown to citizens on the centre page."
                    actions={
                      <Link to="/centre" className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline">
                        <span>Open centre page</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    }
                  >
                    {loadingOr(
                      <form onSubmit={(e) => void handleSaveProfile(e)} className="pt-5">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Centre name">
                            <Input required value={profile.centerName} onChange={(e) => editProfile({centerName: e.target.value})} className={FIELD} />
                          </Field>
                          <div className="min-w-0">
                            <span className="mb-1 block text-xs font-medium text-neutral-700">Centre location</span>
                            <HudumaCentreSelect
                              compact
                              required
                              value={profile.centerLocation}
                              onChange={(value: string) => editProfile({centerLocation: value})}
                              placeholder="Search and select a Huduma Centre"
                            />
                          </div>
                          <Field label="Support email">
                            <Input type="email" value={profile.supportEmail} onChange={(e) => editProfile({supportEmail: e.target.value})} className={FIELD} />
                          </Field>
                          <Field label="Support phone">
                            <Input type="tel" placeholder="+254 700 000 000" value={profile.supportPhone} onChange={(e) => editProfile({supportPhone: e.target.value})} className={FIELD} />
                          </Field>
                          <Field label="Service hours" className="sm:col-span-2">
                            <Input value={profile.serviceHours} onChange={(e) => editProfile({serviceHours: e.target.value})} className={FIELD} />
                          </Field>
                          <Field label="Public description" className="sm:col-span-2">
                            <Textarea rows={3} value={profile.centerDescription} onChange={(e) => editProfile({centerDescription: e.target.value})} className={FIELD} />
                          </Field>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                          {profileDraft && (
                            <>
                              <span className="text-xs font-medium text-amber-800">Unsaved changes</span>
                              <Button type="button" variant="outline" onClick={() => setProfileDraft(null)}>
                                Discard
                              </Button>
                            </>
                          )}
                          <Button type="submit" disabled={!profileDraft || isBusy('profile') || !isOnline}>
                            {isBusy('profile') ? 'Saving…' : 'Save details'}
                          </Button>
                        </div>
                      </form>,
                    )}
                  </Section>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Delete account confirmation */}
      <Dialog
        open={Boolean(userToDelete)}
        onOpenChange={(open) => {
          if (!open && !isBusy('user-delete')) setUserToDelete(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {userToDelete && (
          <>
            <DialogHeader onClose={() => !isBusy('user-delete') && setUserToDelete(null)}>
              <DialogTitle>Delete {userToDelete.name}’s account?</DialogTitle>
              <DialogDescription>
                This permanently removes the account and its access. It can’t be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-neutral-600">
                To stop someone signing in without losing their history, block them instead.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                disabled={isBusy('user-delete')}
                onClick={() => setUserToDelete(null)}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isBusy('user-delete') || !isOnline}
                onClick={() => void handleDeleteUser()}
                className={ROW_SOLID_DANGER}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isBusy('user-delete') ? 'Deleting…' : 'Delete account'}</span>
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};