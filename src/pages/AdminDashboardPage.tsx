import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useBlocker, useNavigate, useSearch} from '@tanstack/react-router';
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
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bell,
  Building2,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Info,
  KeyRound,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  MoreHorizontal,
  Palette,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Scale,
  ScanFace,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  ADMIN_ROW_SOLID_DANGER,
  AdminConfirmButton,
  AdminContextMenu,
  AdminEmptyState,
  AdminEntityBadge,
  AdminField,
  AdminMenuChevronTrigger,
  AdminSection,
  AdminStatusText,
  adminErrorText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {KenyaLocationPicker, LocationSourceBadge} from '../components/KenyaLocationPicker.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {NumberedTitle, StepProgressHeader} from '../components/StepProgressHeader.tsx';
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
import {validateKenyanLocationInput} from '../data/kenyaLocations.ts';
import {
  api,
  maskValue,
  type AdminConfig,
  type AdminOverviewData,
  type DataExportRequestItem,
  type DepartmentDataAccessRequestItem,
  type DepartmentSignupMode,
  type FaceVerificationMode,
  type LookupUserCandidate,
  type NationalIdVerificationItem,
  type PhoneChangeRequestItem,
  type ThemeMode,
  type UserRole,
} from '../lib/api.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';
import {
  formatKenyanNationalIdKind,
  validateKenyanNationalId,
} from '../lib/nationalId.ts';
import {describeRouteLabel, useGoBack} from '../lib/navigationHistory.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {
  DEFAULT_MANAGER_PERMISSIONS,
  MANAGER_PERMISSION_ITEMS,
  MANAGER_PERMISSION_PRESETS,
  countGrantedRights,
  formatManagerRightsSummary,
  hasAdminRight,
  parsePermissions,
  type ManagerPermissionKey,
  type ManagerPermissions,
} from '../lib/permissions.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {deriveDepartmentShortCode} from '../lib/shortCode.ts';
import {usePasswordVisibility, usePersistedInput} from '../lib/usePersistedInput.ts';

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
type AdminUserRow = AdminOverviewData['users'][number];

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
  admin: 'Administrator',
  manager: 'Centre manager',
  department: 'Department officer',
  citizen: 'Citizen',
};

function permissionsMatchPreset(
  perms: ManagerPermissions,
  preset: ManagerPermissions,
): boolean {
  return (Object.keys(preset) as ManagerPermissionKey[]).every(
    (k) => Boolean(perms[k]) === Boolean(preset[k]),
  );
}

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
  officeLocation: '',
  counterNumber: '',
  floorWing: '',
  serviceHours: '',
  servicesOffered: '',
  rules: '',
  accentColor: '#059669',
  requiresFaceVerification: false,
};

const EMPTY_DEPT_MANAGER_NEW = {
  name: '',
  email: '',
  phone: '',
  nationalId: '',
  password: '',
  confirmPassword: '',
};

function readSessionJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return {...fallback, ...(JSON.parse(raw) as Partial<T>)};
  } catch {
    return fallback;
  }
}

const EMPTY_STAFF = {
  name: '',
  email: '',
  phone: '',
  nationalId: '',
  location: '',
  password: '',
  confirmPassword: '',
  passcode: '',
  role: 'department' as UserRole,
  departmentId: '',
  permissions: {...DEFAULT_MANAGER_PERMISSIONS} as ManagerPermissions,
};

const FOCUS_RING = ADMIN_FOCUS_RING;
const ROW_BTN = ADMIN_ROW_BTN;
const ROW_NEUTRAL = ADMIN_ROW_NEUTRAL;
const ROW_DANGER = ADMIN_ROW_DANGER;
const ROW_SOLID_DANGER = ADMIN_ROW_SOLID_DANGER;
const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400';
const FIELD = ADMIN_FIELD;

const errorText = adminErrorText;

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

const Section = AdminSection;
const Field = AdminField;

const DeptStepHeader: React.FC<{
  n: string;
  title: string;
  description: React.ReactNode;
  step: 1 | 2 | 3;
  onGo?: (step: 1 | 2 | 3) => void;
}> = ({n, title, description, step, onGo}) => (
  <StepProgressHeader
    headingAs="h3"
    headingClassName="font-display text-lg font-bold text-black dark:text-white"
    descriptionClassName="mt-1 text-xs text-neutral-600 dark:text-neutral-400"
    navClassName="flex shrink-0 items-center gap-1.5 pt-2"
    dotFocusRingClassName={FOCUS_RING}
    progressLabel="Add department progress"
    title={<NumberedTitle n={n}>{title}</NumberedTitle>}
    description={description}
    step={step}
    total={3}
    onGo={onGo ? (s) => onGo(s as 1 | 2 | 3) : undefined}
  />
);

const EmptyState = AdminEmptyState;
const StatusText = AdminStatusText;
const DeptBadge: React.FC<{dept: Dept}> = ({dept}) => <AdminEntityBadge entity={dept} />;
const ConfirmButton = AdminConfirmButton;

/** Underline tabs; arrow keys move between them, and they scroll sideways on small screens. */
const AdminTabs: React.FC<{
  value: AdminTab;
  onChange: (tab: AdminTab) => void;
  pendingCount: number;
  pendingPhoneCount?: number;
  pendingNationalIdCount?: number;
  pendingDataExportCount?: number;
}> = ({
  value,
  onChange,
  pendingCount,
  pendingPhoneCount = 0,
  pendingNationalIdCount = 0,
  pendingDataExportCount = 0,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    const count = ADMIN_TABS.length;
    const next =
      e.key === 'ArrowRight'
        ? (index + 1) % count
        : e.key === 'ArrowLeft'
          ? (index - 1 + count) % count
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? count - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    onChange(ADMIN_TABS[next].id);
    document.getElementById(`admin-tab-${ADMIN_TABS[next].id}`)?.focus();
  };

  const activeTabDef = ADMIN_TABS.find((t) => t.id === value) ?? ADMIN_TABS[0];
  const ActiveTabIcon = activeTabDef.icon;
  const usersBadgeCount =
    pendingPhoneCount + pendingNationalIdCount + pendingDataExportCount;

  const badgeForTab = (id: AdminTab) =>
    id === 'departments' ? pendingCount : id === 'users' ? usersBadgeCount : 0;

  return (
    <div>
      <div className="mb-3 sm:hidden">
        <DropdownMenu
          align="left"
          label="Switch admin section"
          menuClassName="w-60"
          trigger={({open, toggle}) => {
            const activeBadge = badgeForTab(activeTabDef.id);
            return (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-haspopup="menu"
                className={`flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-semibold text-black transition hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white ${FOCUS_RING}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ActiveTabIcon className="h-4 w-4 shrink-0 text-red-600" aria-hidden />
                  <span className="truncate">{activeTabDef.label}</span>
                  {activeBadge > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {activeBadge}
                    </span>
                  )}
                </span>
                <ChevronDown
                  aria-hidden
                  className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-150 ${
                    open ? 'rotate-180' : ''
                  }`}
                />
              </button>
            );
          }}
        >
          {({close}) => (
            <>
              <DropdownMenuLabel>Console sections</DropdownMenuLabel>
              {ADMIN_TABS.map(({id, label, icon: Icon}) => {
                const badge = badgeForTab(id);
                return (
                  <DropdownMenuItem
                    key={id}
                    icon={<Icon className="h-3.5 w-3.5" />}
                    onClick={() => {
                      close();
                      onChange(id);
                    }}
                  >
                    <span className="flex flex-1 items-center justify-between gap-2">
                      <span>{label}</span>
                      {badge > 0 && (
                        <span className="font-mono text-[11px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                          {badge}
                        </span>
                      )}
                    </span>
                  </DropdownMenuItem>
                );
              })}
            </>
          )}
        </DropdownMenu>
      </div>

      <div
        role="tablist"
        aria-label="Admin console sections"
        className="hidden gap-6 overflow-x-auto border-b border-neutral-200 dark:border-neutral-800 sm:flex"
      >
        {ADMIN_TABS.map(({id, label, icon: Icon}, index) => {
          const active = value === id;
          const badge = badgeForTab(id);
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
                  ? 'border-red-600 text-black dark:text-white'
                  : 'border-transparent text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              <span>{label}</span>
              {badge > 0 && (
                <span
                  aria-label={`${badge} pending items`}
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/admin'});
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline, emailSupported, developerEmail} = useHuduma();
  const toast = useToast();
  const backNav = useGoBack('/channels/general', 'chat', {
    isAuthenticated: Boolean(user),
  });

  // Remember the open section, so coming back from a poster or chat doesn't reset it.
  const [tabRaw, setTab] = usePersistedInput('communications', {storageKey: 'admin-tab'});
  const tab: AdminTab = ADMIN_TABS.find((t) => t.id === tabRaw)?.id ?? 'communications';

  // Messages
  const [globalFilter, setGlobalFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sorting, setSorting] = useState<SortingState>([]);

  // Desks + attached officer (persisted across reloads, excluding passwords and files)
  const [showDeptFormRaw, setShowDeptFormRaw] = usePersistedInput('', {
    storageKey: 'admin-add-dept-open',
    debounceMs: 50,
  });
  const showDeptForm = showDeptFormRaw === '1';
  const setShowDeptForm = (next: boolean | ((prev: boolean) => boolean)) => {
    setShowDeptFormRaw((prev) => {
      const prevBool = prev === '1';
      const resolved = typeof next === 'function' ? next(prevBool) : next;
      return resolved ? '1' : '';
    });
  };
  const [deptForm, setDeptForm] = useState(() => readSessionJson('admin-add-dept-form', EMPTY_DEPT));
  const [deptCreateStepRaw, setDeptCreateStepRaw] = usePersistedInput('1', {
    storageKey: 'admin-add-dept-step',
    debounceMs: 50,
  });
  const adminDeptStep1Ready = Boolean(
    deptForm.name.trim() &&
      deptForm.shortCode.trim() &&
      deptForm.shortCode.trim().toUpperCase() !== 'GEN' &&
      deptForm.description.trim(),
  );
  const adminDeptStep2Ready = Boolean(
    adminDeptStep1Ready &&
      (!deptForm.companyEmail.trim() || deptForm.companyEmail.trim().includes('@')) &&
      (!deptForm.companyPhone.trim() || validateKenyanSupportPhone(deptForm.companyPhone).valid),
  );
  const deptCreateStep: 1 | 2 | 3 =
    deptCreateStepRaw === '3' && adminDeptStep2Ready
      ? 3
      : (deptCreateStepRaw === '2' || deptCreateStepRaw === '3') && adminDeptStep1Ready
        ? 2
        : 1;
  const goToDeptCreateStep = (step: 1 | 2 | 3) => {
    setDeptCreateStepRaw(String(step));
    setDeptFormError(null);
  };
  const [deptLogo, setDeptLogo] = useState<File | null>(null);
  const [deptLogoPreview, setDeptLogoPreview] = useState<string | null>(null);
  const [deptManagerModeRaw, setDeptManagerModeRaw] = usePersistedInput('existing', {
    storageKey: 'admin-add-dept-mgr-mode',
    debounceMs: 50,
  });
  const deptManagerMode: 'existing' | 'new' = deptManagerModeRaw === 'new' ? 'new' : 'existing';
  const setDeptManagerMode = (m: 'existing' | 'new') => setDeptManagerModeRaw(m);
  const [deptManagerIdentifier, setDeptManagerIdentifier] = usePersistedInput('', {
    storageKey: 'admin-add-dept-mgr-ident',
  });
  const [deptManagerCandidate, setDeptManagerCandidate] = useState<LookupUserCandidate | null>(null);
  const [deptManagerLookupError, setDeptManagerLookupError] = useState('');
  const [deptManagerLookupBusy, setDeptManagerLookupBusy] = useState(false);
  const [deptManagerNew, setDeptManagerNew] = useState(() => ({
    ...EMPTY_DEPT_MANAGER_NEW,
    ...readSessionJson('admin-add-dept-mgr-new', {
      name: '',
      email: '',
      phone: '',
      nationalId: '',
    }),
  }));
  const deptManagerPasswordVis = usePasswordVisibility();
  const deptManagerConfirmVis = usePasswordVisibility();
  const [deptFormError, setDeptFormError] = useState<string | null>(null);
  const [deptRecoveryNotice, setDeptRecoveryNotice] = useState<{
    deptName: string;
    officerEmail: string;
    codes: string[];
  } | null>(null);
  const [copiedDeptCodes, setCopiedDeptCodes] = useState(false);
  const deptFormRef = useRef<HTMLFormElement | null>(null);
  const deptNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('admin-add-dept-form', JSON.stringify(deptForm));
    } catch {
      // ignore quota errors
    }
  }, [deptForm]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        'admin-add-dept-mgr-new',
        JSON.stringify({
          name: deptManagerNew.name,
          email: deptManagerNew.email,
          phone: deptManagerNew.phone,
          nationalId: deptManagerNew.nationalId,
        }),
      );
    } catch {
      // ignore quota errors
    }
  }, [
    deptManagerNew.name,
    deptManagerNew.email,
    deptManagerNew.phone,
    deptManagerNew.nationalId,
  ]);

  useEffect(() => {
    if (!deptLogo) {
      setDeptLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(deptLogo);
    setDeptLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [deptLogo]);

  // Users
  const staffFormRef = useRef<HTMLFormElement | null>(null);
  const staffNameInputRef = useRef<HTMLInputElement | null>(null);
  const staffLocationTouchedRef = useRef(false);
  const deptCodeTouchedRef = useRef(false);
  const handledSearchParamRef = useRef<string | null>(null);
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pendingRole, setPendingRole] = useState<{userId: number; role: UserRole} | null>(null);
  const [userToDelete, setUserToDelete] = useState<{id: number; name: string} | null>(null);
  const [userToDeverify, setUserToDeverify] = useState<{id: number; name: string} | null>(null);
  const [deverifyReason, setDeverifyReason] = useState('');
  const [deptToDelete, setDeptToDelete] = useState<Dept | null>(null);
  const [deptToDeny, setDeptToDeny] = useState<Dept | null>(null);
  const [deskMenu, setDeskMenu] = useState<{
    dept: Dept;
    kind: 'approved' | 'pending';
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [userMenu, setUserMenu] = useState<{
    target: AdminUserRow;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [revealedUserIds, setRevealedUserIds] = useState<ReadonlySet<number>>(new Set());
  const [revealedPhoneRequestIds, setRevealedPhoneRequestIds] = useState<ReadonlySet<number>>(new Set());
  const [revealedNationalIdItemIds, setRevealedNationalIdItemIds] = useState<ReadonlySet<number>>(new Set());
  const [nidReviewNotes, setNidReviewNotes] = useState<Record<number, string>>({});
  const [revealedDataExportIds, setRevealedDataExportIds] = useState<ReadonlySet<number>>(new Set());
  const [dataExportReviewNotes, setDataExportReviewNotes] = useState<Record<number, string>>({});
  const centreLogoInputRef = useRef<HTMLInputElement | null>(null);
  const [centreEmblemDragging, setCentreEmblemDragging] = useState(false);

  // Broadcast
  const [broadcast, setBroadcast] = useState({title: '', content: '', sendEmail: true});
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);

  // Settings: a draft only exists while there are unsaved edits.
  const [policyDraft, setPolicyDraft] = useState<{mode: DepartmentSignupMode; code: string} | null>(
    null,
  );
  const [mediaLimitDraft, setMediaLimitDraft] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<{
    centerName: string;
    centerLocation: string;
    supportEmail: string;
    supportPhone: string;
    serviceHours: string;
    centerDescription: string;
  } | null>(null);
  const [configDraft, setConfigDraft] = useState<
    (Partial<AdminConfig> & {smtpPass?: string; clearSmtpPass?: boolean}) | null
  >(null);
  const [nationalIdPolicyDraft, setNationalIdPolicyDraft] = useState<boolean | null>(null);

  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

  const isAdminAccount = user?.role === 'admin';
  const canModerateMessages = hasAdminRight(user, 'canModerateMessages');
  const canManageDepartments = hasAdminRight(user, 'canManageDepartments');
  const canManageUsers = hasAdminRight(user, 'canManageUsers');
  const canSendBroadcasts = hasAdminRight(user, 'canSendBroadcasts');
  const canManageSettings = hasAdminRight(user, 'canManageSettings');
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

  const adminConfigQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(user && canManageSettings && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const complianceAuditQuery = useQuery({
    queryKey: ['compliance-audit'],
    enabled: Boolean(user && (canManageUsers || canManageSettings) && tab === 'settings' && isOnline),
    queryFn: () => api.getComplianceAuditLogs(80),
  });

  const refreshAll = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
      queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
      ...(canManageSettings ? [queryClient.invalidateQueries({queryKey: ['admin-config']})] : []),
      ...(canManageUsers || canManageSettings
        ? [queryClient.invalidateQueries({queryKey: ['compliance-audit']})]
        : []),
    ]);
  };

  /** Shared busy state and error toasts for changes made from this page. */
  const runAction = async (
    key: string,
    task: () => Promise<string>,
    fallback: string,
    _tone: 'success' | 'info' | 'warning' = 'success',
  ) => {
    setBusyKeys((prev) => new Set(prev).add(key));
    try {
      await task();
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

  const checkSupportPhone = (value: string) => {
    if (!value.trim()) return '';
    const result = validateKenyanSupportPhone(value);
    if (!result.valid) {
      toast.warning(result.error || 'Enter a valid Kenyan phone number or 4-digit support code.');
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
            <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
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
              className={`whitespace-nowrap text-left text-xs font-semibold text-red-600 hover:underline dark:text-red-400 ${FOCUS_RING}`}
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
                    : ROLE_LABELS[row.senderRole] || row.senderRole}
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
    [canModerateMessages, isOnline, navigate, refetch, user?.id],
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

  const allUsers = data?.users || [];
  const eligibleExistingUsers = useMemo(
    () => allUsers.filter((u) => u.role !== 'admin' && !u.isBlocked),
    [allUsers],
  );

  const matchingExistingUsers = useMemo(() => {
    const q = deptManagerIdentifier.trim().toLowerCase();
    const list = q
      ? eligibleExistingUsers.filter((u) =>
          [u.name, u.email, u.phone, u.nationalId].some((v) =>
            v?.toLowerCase().includes(q),
          ),
        )
      : eligibleExistingUsers;
    return list.slice(0, 6);
  }, [eligibleExistingUsers, deptManagerIdentifier]);

  const openDeptFormPanel = () => {
    setDeptFormError(null);
    if (!showDeptForm && eligibleExistingUsers.length === 0) {
      setDeptManagerMode('new');
    }
    const configuredLocation = data?.branding?.centerLocation?.trim() || '';
    if (configuredLocation) {
      setDeptForm((prev) =>
        prev.officeLocation === configuredLocation
          ? prev
          : {...prev, officeLocation: configuredLocation},
      );
    }
    setShowDeptForm(true);
    window.setTimeout(() => {
      deptFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      deptNameInputRef.current?.focus({preventScroll: true});
    }, 60);
  };

  const openStaffFormPanel = () => {
    const configuredLocation = data?.branding?.centerLocation?.trim() || '';
    staffLocationTouchedRef.current = false;
    if (configuredLocation) {
      setStaffForm((prev) =>
        prev.location.trim() ? prev : {...prev, location: configuredLocation},
      );
    }
    setShowStaffForm(true);
    window.setTimeout(() => {
      staffFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      staffNameInputRef.current?.focus({preventScroll: true});
    }, 60);
  };

  useEffect(() => {
    const configuredLocation = data?.branding?.centerLocation?.trim() || '';
    if (configuredLocation) {
      setDeptForm((prev) =>
        prev.officeLocation === configuredLocation
          ? prev
          : {...prev, officeLocation: configuredLocation},
      );
      if (showStaffForm && !staffLocationTouchedRef.current) {
        setStaffForm((prev) =>
          prev.location.trim() ? prev : {...prev, location: configuredLocation},
        );
      }
    }
    if (showDeptForm && !deptCodeTouchedRef.current && deptForm.name.trim() && !deptForm.shortCode.trim()) {
      const derived = deriveDepartmentShortCode(deptForm.name);
      if (derived) {
        setDeptForm((prev) => (prev.shortCode.trim() ? prev : {...prev, shortCode: derived}));
      }
    }
  }, [data?.branding?.centerLocation, showStaffForm, showDeptForm, deptForm.name, deptForm.shortCode]);

  useEffect(() => {
    if (isAuthLoading || !user || !hasMonitorAccess) return;
    const key = `${search.tab || ''}:${search.create || ''}`;
    if (key === ':' || handledSearchParamRef.current === key) return;
    handledSearchParamRef.current = key;

    if (search.create === 'department' && canManageDepartments) {
      setTab('departments');
      openDeptFormPanel();
    } else if (search.create === 'user' && canManageUsers) {
      setTab('users');
      openStaffFormPanel();
    } else if (search.tab) {
      setTab(search.tab);
    }
    void navigate({to: '/admin', search: {}, replace: true});
  }, [
    isAuthLoading,
    user,
    hasMonitorAccess,
    canManageDepartments,
    canManageUsers,
    search.tab,
    search.create,
    navigate,
  ]);

  const savedPolicy = {
    mode: data?.departmentSignupMode || 'open',
    code: data?.departmentSignupCode || '',
  };
  const policy = policyDraft ?? savedPolicy;
  const policyDirty = policy.mode !== savedPolicy.mode || policy.code !== savedPolicy.code;

  const savedMediaLimitMb =
    typeof data?.maxMessageMediaMb === 'number' && data.maxMessageMediaMb >= 1
      ? data.maxMessageMediaMb
      : 5;
  const mediaLimitInput = mediaLimitDraft ?? String(savedMediaLimitMb);
  const parsedMediaLimitMb = Number(mediaLimitInput.trim());
  const mediaLimitValid =
    Number.isInteger(parsedMediaLimitMb) &&
    parsedMediaLimitMb >= 1 &&
    parsedMediaLimitMb <= 100;
  const mediaLimitDirty =
    mediaLimitDraft !== null && mediaLimitDraft.trim() !== String(savedMediaLimitMb);

  const savedProfile = {
    centerName: data?.branding?.centerName || '',
    centerLocation: data?.branding?.centerLocation || '',
    supportEmail: data?.branding?.supportEmail || '',
    supportPhone: data?.branding?.supportPhone || '',
    serviceHours: data?.branding?.serviceHours || DEFAULT_HOURS,
    centerDescription: data?.branding?.centerDescription || '',
  };
  const profile = profileDraft ?? savedProfile;
  const profileDirty = Boolean(
    profileDraft &&
      (profileDraft.centerName !== savedProfile.centerName ||
        profileDraft.centerLocation !== savedProfile.centerLocation ||
        profileDraft.supportEmail !== savedProfile.supportEmail ||
        profileDraft.supportPhone !== savedProfile.supportPhone ||
        profileDraft.serviceHours !== savedProfile.serviceHours ||
        profileDraft.centerDescription !== savedProfile.centerDescription),
  );
  const locationLocked = Boolean(savedProfile.centerLocation.trim());

  const savedConfig = adminConfigQuery.data;
  const configForm = savedConfig ? {...savedConfig, ...configDraft} : null;
  const configDirty = Boolean(
    configDraft &&
      savedConfig &&
      ((configDraft.smtpHost !== undefined && configDraft.smtpHost !== savedConfig.smtpHost) ||
        (configDraft.smtpPort !== undefined && configDraft.smtpPort !== savedConfig.smtpPort) ||
        (configDraft.smtpUser !== undefined && configDraft.smtpUser !== savedConfig.smtpUser) ||
        Boolean(configDraft.smtpPass && configDraft.smtpPass.length > 0) ||
        Boolean(configDraft.clearSmtpPass) ||
        (configDraft.smtpFrom !== undefined && configDraft.smtpFrom !== savedConfig.smtpFrom) ||
        (configDraft.smtpSecure !== undefined && configDraft.smtpSecure !== savedConfig.smtpSecure) ||
        (configDraft.emailEnabled !== undefined && configDraft.emailEnabled !== savedConfig.emailEnabled) ||
        (configDraft.webpushEnabled !== undefined &&
          configDraft.webpushEnabled !== savedConfig.webpushEnabled) ||
        (configDraft.vapidSubject !== undefined && configDraft.vapidSubject !== savedConfig.vapidSubject) ||
        (configDraft.themeMode !== undefined && configDraft.themeMode !== savedConfig.themeMode) ||
        (configDraft.themeForced !== undefined && configDraft.themeForced !== savedConfig.themeForced) ||
        (configDraft.faceVerificationMode !== undefined &&
          configDraft.faceVerificationMode !== (savedConfig.faceVerificationMode ?? 'auto')) ||
        (configDraft.faceAuthEnabled !== undefined &&
          configDraft.faceAuthEnabled !== (savedConfig.faceAuthEnabled !== false)) ||
        (configDraft.dpoName !== undefined && configDraft.dpoName !== (savedConfig.dpoName || '')) ||
        (configDraft.dpoEmail !== undefined &&
          configDraft.dpoEmail !== (savedConfig.dpoEmail || '')) ||
        (configDraft.dpoPhone !== undefined &&
          configDraft.dpoPhone !== (savedConfig.dpoPhone || '')) ||
        (configDraft.odpcRegistrationNumber !== undefined &&
          configDraft.odpcRegistrationNumber !== (savedConfig.odpcRegistrationNumber || ''))),
  );

  const savedMandatoryNationalId = Boolean(savedConfig?.mandatoryNationalIdVerification);
  const mandatoryNationalIdValue =
    nationalIdPolicyDraft !== null ? nationalIdPolicyDraft : savedMandatoryNationalId;
  const nationalIdPolicyDirty =
    savedConfig !== undefined &&
    nationalIdPolicyDraft !== null &&
    nationalIdPolicyDraft !== savedMandatoryNationalId;

  const unsavedSettingSections = [
    policyDirty ? 'Department desk sign-up policy' : null,
    mediaLimitDirty ? 'Chat media upload limit' : null,
    profileDirty ? 'Centre public profile' : null,
    nationalIdPolicyDirty ? 'National ID verification policy' : null,
    configDirty ? 'Platform settings' : null,
  ].filter((item): item is string => Boolean(item));

  const hasUnsavedSettings = Boolean(
    canManageSettings && tab === 'settings' && unsavedSettingSections.length > 0,
  );

  const [pendingTab, setPendingTab] = useState<AdminTab | null>(null);
  const [navGuardSaving, setNavGuardSaving] = useState(false);
  const [navGuardError, setNavGuardError] = useState<string | null>(null);
  const allowRouterNavRef = useRef(false);
  const hasUnsavedSettingsRef = useRef(false);
  const canGuardNavRef = useRef(false);
  canGuardNavRef.current = Boolean(!isAuthLoading && user && hasMonitorAccess);
  hasUnsavedSettingsRef.current = hasUnsavedSettings;

  useEffect(() => {
    if (!hasUnsavedSettings) {
      setNavGuardError(null);
    }
  }, [hasUnsavedSettings]);

  const navBlocker = useBlocker({
    withResolver: true,
    enableBeforeUnload: () => canGuardNavRef.current && hasUnsavedSettingsRef.current,
    shouldBlockFn: ({current, next}) => {
      if (allowRouterNavRef.current) return false;
      if (!canGuardNavRef.current || !hasUnsavedSettingsRef.current) return false;
      return current.pathname === '/admin' && next.pathname !== '/admin';
    },
  });

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  const kpis = data?.kpis;
  const nonGeneralDepts = (data?.departments || []).filter((d) => !d.isGeneral);
  const pendingDepts = nonGeneralDepts.filter((d) => d.isApproved === false);
  const approvedDepts = nonGeneralDepts.filter((d) => d.isApproved !== false);
  const pendingApprovalsCount = pendingDepts.length || kpis?.pendingDepartments || 0;

  const allPhoneRequests = data?.phoneChangeRequests || [];
  const pendingPhoneRequests = allPhoneRequests.filter((r) => r.status === 'pending');
  const pendingPhoneCount = pendingPhoneRequests.length || kpis?.pendingPhoneChanges || 0;

  const allNationalIdVerifications = data?.nationalIdVerifications || [];
  const pendingNationalIdVerifications = allNationalIdVerifications.filter(
    (v) => v.status === 'pending_review',
  );
  const resolvedNationalIdVerifications = allNationalIdVerifications
    .filter((v) => v.status !== 'pending_review')
    .slice(0, 6);
  const pendingNationalIdCount =
    pendingNationalIdVerifications.length || kpis?.pendingNationalIdVerifications || 0;

  const allDataExportRequests = data?.dataExportRequests || [];
  const pendingDataExportRequests = allDataExportRequests.filter((r) => r.status === 'pending');
  const resolvedDataExportRequests = allDataExportRequests
    .filter((r) => r.status !== 'pending')
    .slice(0, 6);
  const pendingDataExportCount =
    pendingDataExportRequests.length || kpis?.pendingDataExports || 0;

  const allDeptDataAccessRequests = data?.departmentDataAccessRequests || [];
  const activeDeptDataAccessCount = allDeptDataAccessRequests.filter((r) => r.isActive).length;

  const userQuery = userSearch.trim().toLowerCase();
  const visibleUsers = allUsers.filter(
    (u) =>
      (roleFilter === 'all' || u.role === roleFilter) &&
      (!userQuery ||
        [u.name, u.email, u.phone, u.nationalId].some((v) =>
          v?.toLowerCase().includes(userQuery),
        )),
  );

  const editProfile = (patch: Partial<typeof savedProfile>) =>
    setProfileDraft({...profile, ...patch});

  const editDept = (patch: Partial<typeof EMPTY_DEPT>) => {
    setDeptFormError(null);
    setDeptForm((prev) => ({...prev, ...patch}));
  };
  const editStaff = (patch: Partial<typeof EMPTY_STAFF>) =>
    setStaffForm((prev) => ({...prev, ...patch}));
  const editBroadcast = (patch: Partial<typeof broadcast>) => {
    setBroadcast((prev) => ({...prev, ...patch}));
    setConfirmBroadcast(false);
  };

  const selectExistingManager = (u: {
    id: number;
    name: string;
    email: string;
    phone: string;
    nationalId: string;
    role: UserRole;
    departmentId: number | null;
    departmentName?: string | null;
  }) => {
    const deptName =
      u.departmentName ??
      (u.departmentId ? nonGeneralDepts.find((d) => d.id === u.departmentId)?.name ?? null : null);
    setDeptManagerCandidate({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      nationalId: u.nationalId,
      role: u.role,
      departmentId: u.departmentId,
      departmentName: deptName,
    });
    setDeptManagerIdentifier(u.email);
    setDeptManagerLookupError('');
    setDeptFormError(null);
  };

  const resetDeptFormDraft = () => {
    deptCodeTouchedRef.current = false;
    setDeptForm(EMPTY_DEPT);
    setDeptCreateStepRaw('1');
    setDeptLogo(null);
    setDeptManagerMode(eligibleExistingUsers.length > 0 ? 'existing' : 'new');
    setDeptManagerIdentifier('');
    setDeptManagerCandidate(null);
    setDeptManagerLookupError('');
    setDeptManagerNew(EMPTY_DEPT_MANAGER_NEW);
    setDeptFormError(null);
    try {
      window.sessionStorage.removeItem('admin-add-dept-form');
      window.sessionStorage.removeItem('admin-add-dept-step');
      window.sessionStorage.removeItem('admin-add-dept-mgr-new');
      window.sessionStorage.removeItem('admin-add-dept-mgr-ident');
    } catch {
      // ignore
    }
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

  const handleLookupDeptManager = async () => {
    const q = deptManagerIdentifier.trim();
    if (!q) {
      setDeptManagerLookupError('Enter a name, email, phone number, or National ID.');
      return;
    }

    const ql = q.toLowerCase();
    const localExact = eligibleExistingUsers.find(
      (u) =>
        u.email.toLowerCase() === ql ||
        u.phone === q ||
        u.nationalId === q ||
        u.name.toLowerCase() === ql,
    );
    if (localExact) {
      selectExistingManager(localExact);
      return;
    }

    setDeptManagerLookupBusy(true);
    setDeptManagerLookupError('');
    setDeptManagerCandidate(null);
    try {
      const res = await api.lookupUser(q);
      if (res.user.role === 'admin') {
        setDeptManagerLookupError('Primary administrators cannot be assigned as desk officers.');
        return;
      }
      selectExistingManager(res.user);
    } catch (err) {
      if (matchingExistingUsers.length === 1) {
        selectExistingManager(matchingExistingUsers[0]);
        return;
      }
      setDeptManagerLookupError(errorText(err, 'No matching active user found.'));
    } finally {
      setDeptManagerLookupBusy(false);
    }
  };

  const handleDeptLogoFile = (file: File) => {
    setDeptFormError(null);
    setDeptLogo(file);
  };

  const handleNextAdminDeptStep = () => {
    setDeptFormError(null);
    const failStep = (msg: string) => {
      setDeptFormError(msg);
      toast.warning(msg);
    };

    if (deptCreateStep === 1) {
      const cleanName = deptForm.name.trim();
      const cleanCode =
        deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) ||
        deriveDepartmentShortCode(cleanName);
      const cleanDesc = deptForm.description.trim();
      if (!cleanName || !cleanCode || !cleanDesc) {
        failStep('Department name, short code, and description are required.');
        return;
      }
      if (cleanCode === 'GEN') {
        failStep('Short code GEN is reserved for the #general lobby.');
        return;
      }
      goToDeptCreateStep(2);
      return;
    }

    if (deptCreateStep === 2) {
      const cleanCompanyEmail = deptForm.companyEmail.trim();
      if (cleanCompanyEmail && !cleanCompanyEmail.includes('@')) {
        failStep('Enter a valid official department email address.');
        return;
      }
      const phone = checkSupportPhone(deptForm.companyPhone);
      if (phone === null) {
        setDeptFormError('Enter a valid Kenyan phone number or 4-digit support code (or leave blank).');
        return;
      }
      if (phone) {
        editDept({companyPhone: phone});
      }
      goToDeptCreateStep(3);
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (deptCreateStep < 3) {
      handleNextAdminDeptStep();
      return;
    }
    setDeptFormError(null);

    const fail = (msg: string, step?: 1 | 2 | 3) => {
      if (step) setDeptCreateStepRaw(String(step));
      setDeptFormError(msg);
      toast.warning(msg);
    };

    const cleanName = deptForm.name.trim();
    const cleanCode =
      deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) ||
      deriveDepartmentShortCode(cleanName);
    const cleanDesc = deptForm.description.trim();
    if (!cleanName || !cleanCode || !cleanDesc) {
      fail('Department name, short code, and description are required.', 1);
      return;
    }
    if (cleanCode === 'GEN') {
      fail('Short code GEN is reserved for the #general lobby.', 1);
      return;
    }
    const cleanCompanyEmail = deptForm.companyEmail.trim();
    if (cleanCompanyEmail && !cleanCompanyEmail.includes('@')) {
      fail('Enter a valid official department email address.', 2);
      return;
    }
    const phone = checkSupportPhone(deptForm.companyPhone);
    if (phone === null) {
      setDeptCreateStepRaw('2');
      setDeptFormError('Enter a valid Kenyan phone number or 4-digit support code (or leave blank).');
      return;
    }

    let managerPhoneNormalized = '';
    let resolvedCandidate = deptManagerCandidate;
    if (deptManagerMode === 'existing') {
      if (!resolvedCandidate && matchingExistingUsers.length === 1) {
        resolvedCandidate = matchingExistingUsers[0];
        selectExistingManager(resolvedCandidate);
      }
      if (!resolvedCandidate && !deptManagerIdentifier.trim()) {
        fail('Select an existing user or enter their email, phone, or ID to attach as desk manager.');
        return;
      }
    } else if (deptManagerMode === 'new') {
      if (
        !deptManagerNew.name.trim() ||
        !deptManagerNew.email.trim() ||
        !deptManagerNew.phone.trim() ||
        !deptManagerNew.nationalId.trim()
      ) {
        fail('Fill in all desk manager account fields.');
        return;
      }
      if (!deptManagerNew.email.trim().includes('@')) {
        fail('Enter a valid email address for the desk manager.');
        return;
      }
      const checkedManagerPhone = checkPhone(deptManagerNew.phone);
      if (!checkedManagerPhone) {
        if (checkedManagerPhone === '') {
          fail('Enter the desk manager’s phone number.');
        } else {
          setDeptFormError('Enter a valid Kenyan phone number for the desk manager.');
        }
        return;
      }
      managerPhoneNormalized = checkedManagerPhone;
      const mgrIdCheck = validateKenyanNationalId(deptManagerNew.nationalId);
      if (!mgrIdCheck.valid) {
        fail(
          mgrIdCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits) for the desk manager.',
        );
        return;
      }
      const strength = evaluatePasswordStrength(deptManagerNew.password);
      if (!strength.valid) {
        fail(strength.error || 'Choose a stronger password for the desk manager.');
        return;
      }
      if (deptManagerNew.password !== deptManagerNew.confirmPassword) {
        fail('Desk manager passwords do not match.');
        return;
      }
    }

    setBusyKeys((prev) => new Set(prev).add('create-dept'));
    try {
      const form = new FormData();
      form.append('name', cleanName);
      form.append('shortCode', cleanCode);
      form.append('description', cleanDesc);
      form.append('companyEmail', cleanCompanyEmail);
      form.append('companyPhone', phone);
      form.append(
        'officeLocation',
        data?.branding?.centerLocation?.trim() || deptForm.officeLocation.trim() || '',
      );
      form.append('counterNumber', deptForm.counterNumber.trim());
      form.append('floorWing', deptForm.floorWing.trim());
      form.append(
        'serviceHours',
        deptForm.serviceHours.trim() || data?.branding?.serviceHours || '',
      );
      form.append('servicesOffered', deptForm.servicesOffered.trim());
      form.append('rules', deptForm.rules.trim());
      form.append('accentColor', deptForm.accentColor);
      form.append(
        'requiresFaceVerification',
        deptForm.requiresFaceVerification ? 'true' : 'false',
      );
      form.append('managerMode', deptManagerMode);

      if (deptManagerMode === 'existing') {
        if (resolvedCandidate) {
          form.append('managerUserId', String(resolvedCandidate.id));
          form.append('managerIdentifier', resolvedCandidate.email);
        } else {
          form.append('managerIdentifier', deptManagerIdentifier.trim());
        }
      } else if (deptManagerMode === 'new') {
        form.append('managerName', deptManagerNew.name.trim());
        form.append('managerEmail', deptManagerNew.email.trim());
        form.append('managerPhone', managerPhoneNormalized);
        form.append(
          'managerNationalId',
          validateKenyanNationalId(deptManagerNew.nationalId).normalized ||
            deptManagerNew.nationalId.trim(),
        );
        form.append('managerPassword', deptManagerNew.password);
      }
      if (deptLogo) form.append('logo', deptLogo);

      const res = await api.createDepartment(form);
      const createdDeptName = res.department?.name || cleanName;
      const createdOfficerEmail =
        deptManagerMode === 'new' ? deptManagerNew.email.trim() : resolvedCandidate?.email || '';

      resetDeptFormDraft();
      setShowDeptForm(false);
      await refreshAll();

      if (res.recoveryCodes && res.recoveryCodes.length > 0 && createdOfficerEmail) {
        setCopiedDeptCodes(false);
        setDeptRecoveryNotice({
          deptName: createdDeptName,
          officerEmail: createdOfficerEmail,
          codes: res.recoveryCodes,
        });
      }
    } catch (err) {
      const message = errorText(err, 'Failed to create department');
      setDeptFormError(message);
      toast.error(message);
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete('create-dept');
        return next;
      });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;
    if ((staffForm.role === 'admin' || staffForm.role === 'manager') && !isAdminAccount) {
      toast.warning('Only administrators can create manager or administrator accounts.');
      return;
    }
    if (staffForm.role === 'department' && !Number(staffForm.departmentId)) {
      toast.warning('Choose a department for this officer account.');
      return;
    }
    if (!staffForm.nationalId.trim()) {
      toast.warning('National ID is required.');
      return;
    }
    const staffIdCheck = validateKenyanNationalId(staffForm.nationalId);
    if (!staffIdCheck.valid) {
      toast.warning(
        staffIdCheck.error ||
          'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
      );
      return;
    }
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
    const cleanPasscode = staffForm.passcode.trim();
    if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
      toast.warning('Quick-login passcode must be between 4 and 12 characters or digits.', {
        title: 'Invalid passcode',
      });
      return;
    }

    const configuredLocation = data?.branding?.centerLocation?.trim() || '';
    const resolvedStaffLocation =
      staffForm.role !== 'citizen' && configuredLocation
        ? configuredLocation
        : staffForm.location.trim() || configuredLocation;

    let locationPayload: {location: string; county?: string; subCounty?: string} = {
      location: resolvedStaffLocation,
    };
    if (staffForm.role === 'citizen') {
      const locCheck = validateKenyanLocationInput(
        {location: staffForm.location},
        {requireSubCounty: true},
      );
      if (!locCheck.valid) {
        toast.warning(locCheck.error);
        return;
      }
      locationPayload = {
        location: locCheck.formatted,
        county: locCheck.county,
        subCounty: locCheck.subCounty,
      };
    }

    await runAction(
      'create-user',
      async () => {
        await api.createUser({
          name: staffForm.name.trim(),
          email: staffForm.email.trim(),
          phone,
          nationalId: staffIdCheck.normalized,
          ...locationPayload,
          password: staffForm.password,
          passcode: cleanPasscode || undefined,
          role: staffForm.role,
          departmentId: staffForm.role === 'department' ? Number(staffForm.departmentId) : null,
          permissions: staffForm.role === 'manager' ? staffForm.permissions : undefined,
        });
        staffLocationTouchedRef.current = false;
        setStaffForm({...EMPTY_STAFF, location: configuredLocation});
        setShowStaffForm(false);
        await refreshAll();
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

  const handleDeverifyUser = async () => {
    if (!userToDeverify) return;
    const target = userToDeverify;
    const ok = await runAction(
      'user-deverify',
      async () => {
        await api.deverifyUserNationalId(target.id, deverifyReason.trim() || undefined);
        await refreshAll();
        return `De-verified ${target.name}’s National ID. They will be prompted to verify again.`;
      },
      'Failed to de-verify National ID',
      'info',
    );
    if (ok) {
      setUserToDeverify(null);
      setDeverifyReason('');
    }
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
        const res = await api.broadcastAnnouncement({
          ...broadcast,
          sendEmail: emailSupported && broadcast.sendEmail,
        });
        setBroadcast({title: '', content: '', sendEmail: true});
        setConfirmBroadcast(false);
        await refetch();
        return res.message
          ? `Posted to #general. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`
          : `Announcement sent. Push sent to ${res.pushSent} subscriber(s), ${res.emailsQueued} email(s) sent.`;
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

  const handleSaveMediaLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaLimitValid) {
      toast.warning('Enter a whole number between 1 and 100 MB.');
      return;
    }
    await runAction(
      'media-limit',
      async () => {
        const res = await api.updateMessageMediaLimit(parsedMediaLimitMb);
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, maxMessageMediaMb: res.maxMessageMediaMb} : old,
        );
        setMediaLimitDraft(null);
        await refreshAll();
        return `Chat media upload limit set to ${res.maxMessageMediaMb} MB.`;
      },
      'Failed to update chat media upload limit',
    );
  };

  const handleApprovePhoneRequest = (reqItem: PhoneChangeRequestItem) =>
    runAction(
      `phone-req-${reqItem.id}`,
      async () => {
        await api.approvePhoneChangeRequest(reqItem.id);
        await refreshAll();
        return `Approved phone change for ${reqItem.userName || 'citizen'}.`;
      },
      'Failed to approve phone change request',
    );

  const handleDenyPhoneRequest = (reqItem: PhoneChangeRequestItem) =>
    runAction(
      `phone-req-${reqItem.id}`,
      async () => {
        await api.denyPhoneChangeRequest(reqItem.id);
        await refreshAll();
        return `Declined phone change request for ${reqItem.userName || 'citizen'}.`;
      },
      'Failed to decline phone change request',
      'info',
    );

  const toggleRevealPhoneRequest = (id: number) => {
    setRevealedPhoneRequestIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRevealNationalIdItem = (id: number) => {
    setRevealedNationalIdItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApproveNationalId = (item: NationalIdVerificationItem) =>
    runAction(
      `nid-verify-${item.id}`,
      async () => {
        const note = (nidReviewNotes[item.id] || '').trim() || undefined;
        await api.approveNationalIdVerification(item.id, note);
        setNidReviewNotes((prev) => {
          const next = {...prev};
          delete next[item.id];
          return next;
        });
        await refreshAll();
        toast.success(`Verified ${item.userName || 'user'}’s National ID. Encrypted ID photo retained on account.`);
        return `Approved National ID for ${item.userName || 'user'}.`;
      },
      'Failed to approve National ID verification',
    );

  const handleRejectNationalId = (item: NationalIdVerificationItem) =>
    runAction(
      `nid-verify-${item.id}`,
      async () => {
        const note = (nidReviewNotes[item.id] || '').trim() || undefined;
        await api.rejectNationalIdVerification(item.id, note);
        setNidReviewNotes((prev) => {
          const next = {...prev};
          delete next[item.id];
          return next;
        });
        await refreshAll();
        toast.info(`Rejected National ID for ${item.userName || 'user'}. Encrypted record retained.`);
        return `Rejected National ID verification for ${item.userName || 'user'}.`;
      },
      'Failed to reject National ID verification',
      'info',
    );

  const toggleRevealDataExport = (id: number) => {
    setRevealedDataExportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApproveDataExport = (item: DataExportRequestItem) =>
    runAction(
      `data-export-${item.id}`,
      async () => {
        const note = (dataExportReviewNotes[item.id] || '').trim() || undefined;
        await api.approveDataExportRequest(item.id, note);
        setDataExportReviewNotes((prev) => {
          const next = {...prev};
          delete next[item.id];
          return next;
        });
        await refreshAll();
        toast.success(`Approved a one-time data download for ${item.userName || 'user'}.`);
        return `Approved one-time data download for ${item.userName || 'user'}.`;
      },
      'Failed to approve data download request',
    );

  const handleRejectDataExport = (item: DataExportRequestItem) =>
    runAction(
      `data-export-${item.id}`,
      async () => {
        const note = (dataExportReviewNotes[item.id] || '').trim() || undefined;
        await api.rejectDataExportRequest(item.id, note);
        setDataExportReviewNotes((prev) => {
          const next = {...prev};
          delete next[item.id];
          return next;
        });
        await refreshAll();
        toast.info(`Declined data download request for ${item.userName || 'user'}.`);
        return `Declined data download request for ${item.userName || 'user'}.`;
      },
      'Failed to decline data download request',
      'info',
    );

  const handleRevokeDeptDataAccess = (item: DepartmentDataAccessRequestItem) =>
    runAction(
      `dept-data-access-${item.id}`,
      async () => {
        await api.revokeAdminDepartmentDataAccess(item.id);
        await refreshAll();
        toast.info(
          `Revoked ${item.channelShortCode || 'department'} access to ${item.citizenName || 'citizen'}'s ${item.scope.replace(/_/g, ' ')}.`,
        );
        return `Revoked ${item.channelShortCode || 'department'} temporary access for ${item.citizenName || 'citizen'}.`;
      },
      'Failed to revoke department data access',
      'info',
    );

  const handleUploadCentreLogo = async (file: File | undefined) => {
    if (!file || isBusy('centre-logo') || !isOnline) return;
    const lowerName = file.name.toLowerCase();
    const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico'];
    const hasAllowedExt = allowedExts.some((ext) => lowerName.endsWith(ext));
    const lowerType = (file.type || '').toLowerCase();
    const isIcoFallback =
      lowerName.endsWith('.ico') &&
      (!lowerType ||
        lowerType === 'application/octet-stream' ||
        lowerType === 'application/ico' ||
        lowerType === 'application/x-icon');
    if (!hasAllowedExt || (lowerType && !lowerType.startsWith('image/') && !isIcoFallback)) {
      toast.warning('Choose a PNG, JPG, WEBP, SVG, or ICO emblem image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.warning('Choose a centre emblem under 5 MB.');
      return;
    }
    await runAction(
      'centre-logo',
      async () => {
        const res = await api.uploadCentreLogo(file);
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, branding: {...old.branding, ...res.branding}} : old,
        );
        await refreshAll();
        return 'Huduma Centre emblem updated.';
      },
      'Failed to upload centre emblem',
    );
  };

  const handleRemoveCentreLogo = () =>
    runAction(
      'centre-logo',
      async () => {
        const res = await api.removeCentreLogo();
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, branding: {...old.branding, ...res.branding}} : old,
        );
        await refreshAll();
        return 'Huduma Centre custom emblem removed.';
      },
      'Failed to remove centre emblem',
      'info',
    );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const supportPhone = checkSupportPhone(profile.supportPhone);
    if (supportPhone === null) return;

    await runAction(
      'profile',
      async () => {
        const payload = {
          centerName: profile.centerName,
          ...(locationLocked ? {} : {centerLocation: profile.centerLocation}),
          supportEmail: profile.supportEmail,
          supportPhone,
          serviceHours: profile.serviceHours,
          centerDescription: profile.centerDescription,
        };
        const res = await api.updateCentreProfile(payload);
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

  const editConfig = (
    patch: Partial<AdminConfig> & {smtpPass?: string; clearSmtpPass?: boolean},
  ) => {
    setConfigDraft((prev) => ({...(prev || {}), ...patch}));
  };

  const validateVapidContactInput = (subjectRaw: string, enabled: boolean, keySource?: string): string | null => {
    const cleanSub = subjectRaw.trim();
    if (cleanSub) {
      if (cleanSub.startsWith('mailto:')) {
        const email = cleanSub.slice('mailto:'.length).trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return 'Enter a valid email address after mailto: for the notification contact.';
        }
      } else if (cleanSub.startsWith('https://')) {
        try {
          const parsed = new URL(cleanSub);
          if (parsed.protocol !== 'https:' || !parsed.hostname) {
            return 'Enter a valid https:// link for the notification contact.';
          }
        } catch {
          return 'Enter a valid https:// link for the notification contact.';
        }
      } else {
        return 'Notification contact must start with mailto: or https://.';
      }
    } else if (enabled && keySource !== 'env') {
      return 'Enter a notification contact (mailto: or https://) before enabling browser alerts.';
    }
    return null;
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configForm || !configDirty) return;
    const vapidErr = validateVapidContactInput(
      configForm.vapidSubject || '',
      configForm.webpushEnabled,
      configForm.vapidKeySource,
    );
    if (vapidErr) {
      toast.warning(vapidErr);
      return;
    }
    const rawDpoPhone = (configForm.dpoPhone || '').trim();
    let cleanDpoPhone = '';
    if (rawDpoPhone) {
      const check = validateKenyanSupportPhone(rawDpoPhone);
      if (!check.valid) {
        toast.warning(check.error || 'Enter a valid Kenyan phone number for the DPO contact.');
        return;
      }
      cleanDpoPhone = check.normalized;
    }
    await runAction(
      'admin-config',
      async () => {
        const updated = await api.updateAdminConfig({
          smtpHost: configForm.smtpHost,
          smtpPort: configForm.smtpPort,
          smtpUser: configForm.smtpUser,
          ...(configDraft?.smtpPass ? {smtpPass: configDraft.smtpPass} : {}),
          ...(configDraft?.clearSmtpPass ? {clearSmtpPass: true} : {}),
          smtpFrom: configForm.smtpFrom,
          smtpSecure: configForm.smtpSecure,
          emailEnabled: configForm.emailEnabled,
          webpushEnabled: configForm.webpushEnabled,
          vapidSubject: configForm.vapidSubject.trim(),
          themeMode: configForm.themeMode,
          themeForced: configForm.themeForced,
          faceVerificationMode: configForm.faceVerificationMode ?? 'auto',
          faceAuthEnabled: configForm.faceAuthEnabled !== false,
          dpoName: (configForm.dpoName || '').trim(),
          dpoEmail: (configForm.dpoEmail || '').trim(),
          dpoPhone: cleanDpoPhone,
          odpcRegistrationNumber: (configForm.odpcRegistrationNumber || '').trim(),
        });
        queryClient.setQueryData(['admin-config'], updated);
        setConfigDraft(null);
        await Promise.all([
          queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
          queryClient.refetchQueries({queryKey: ['bootstrap-status'], type: 'active'}),
          queryClient.invalidateQueries({queryKey: ['compliance-audit']}),
        ]);
        toast.success('Platform settings saved.');
        return 'Platform settings updated.';
      },
      'Failed to save platform settings',
    );
  };

  const handleSaveNationalIdPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nationalIdPolicyDirty || !savedConfig) return;
    await runAction(
      'national-id-policy',
      async () => {
        const updated = await api.updateAdminConfig({
          mandatoryNationalIdVerification: mandatoryNationalIdValue,
        });
        queryClient.setQueryData(['admin-config'], updated);
        setNationalIdPolicyDraft(null);
        await Promise.all([
          queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
          queryClient.refetchQueries({queryKey: ['bootstrap-status'], type: 'active'}),
          queryClient.invalidateQueries({queryKey: ['compliance-audit']}),
        ]);
        toast.success(
          updated.mandatoryNationalIdVerification
            ? 'Mandatory National ID photo verification enabled.'
            : 'Mandatory National ID photo verification turned off.',
        );
        return 'National ID verification policy updated.';
      },
      'Failed to save National ID verification policy',
    );
  };

  const discardAllSettingsDrafts = () => {
    setPolicyDraft(null);
    setMediaLimitDraft(null);
    setProfileDraft(null);
    setNationalIdPolicyDraft(null);
    setConfigDraft(null);
    setNavGuardError(null);
  };

  const proceedBlockedNavigation = () => {
    allowRouterNavRef.current = true;
    hasUnsavedSettingsRef.current = false;
    if (pendingTab) {
      const next = pendingTab;
      setPendingTab(null);
      setTab(next);
    } else if (navBlocker.status === 'blocked') {
      navBlocker.proceed();
    }
    window.setTimeout(() => {
      allowRouterNavRef.current = false;
    }, 250);
  };

  const handleIgnoreUnsavedAndContinue = () => {
    discardAllSettingsDrafts();
    proceedBlockedNavigation();
  };

  const handleStayOnSettings = () => {
    if (navGuardSaving) return;
    setNavGuardError(null);
    if (pendingTab) setPendingTab(null);
    if (navBlocker.status === 'blocked') navBlocker.reset();
  };

  const handleSaveAllDirtyAndContinue = async () => {
    if (!isOnline || navGuardSaving) return;
    setNavGuardError(null);

    if (policyDirty && policy.mode === 'restricted' && policy.code.trim().length < 4) {
      const msg = 'Enter a department access code of at least 4 characters.';
      setNavGuardError(msg);
      toast.warning(msg);
      return;
    }
    if (mediaLimitDirty && !mediaLimitValid) {
      const msg = 'Chat media upload limit must be a whole number between 1 and 100 MB.';
      setNavGuardError(msg);
      toast.warning(msg);
      return;
    }
    let validatedSupportPhone = '';
    if (profileDirty) {
      if (!profile.centerName.trim()) {
        const msg = 'Centre name is required.';
        setNavGuardError(msg);
        toast.warning(msg);
        return;
      }
      if (!locationLocked && !profile.centerLocation.trim()) {
        const msg = 'Centre location is required.';
        setNavGuardError(msg);
        toast.warning(msg);
        return;
      }
      if (profile.supportPhone.trim()) {
        const res = validateKenyanSupportPhone(profile.supportPhone);
        if (!res.valid) {
          const msg = res.error || 'Enter a valid Kenyan phone number or 4-digit support code.';
          setNavGuardError(msg);
          toast.warning(msg);
          return;
        }
        validatedSupportPhone = res.normalized;
      }
    }
    if (configDirty && configForm) {
      const portStr = (configForm.smtpPort || '').trim();
      if (portStr) {
        const portNum = Number(portStr);
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
          const msg = 'SMTP port must be a number between 1 and 65535.';
          setNavGuardError(msg);
          toast.warning(msg);
          return;
        }
      }
      const vapidErr = validateVapidContactInput(
        configForm.vapidSubject || '',
        configForm.webpushEnabled,
        configForm.vapidKeySource,
      );
      if (vapidErr) {
        setNavGuardError(vapidErr);
        toast.warning(vapidErr);
        return;
      }
    }

    setNavGuardSaving(true);
    try {
      if (policyDirty) {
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
      }

      if (mediaLimitDirty) {
        const res = await api.updateMessageMediaLimit(parsedMediaLimitMb);
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, maxMessageMediaMb: res.maxMessageMediaMb} : old,
        );
        setMediaLimitDraft(null);
      }

      if (profileDirty) {
        const res = await api.updateCentreProfile({
          centerName: profile.centerName,
          ...(locationLocked ? {} : {centerLocation: profile.centerLocation}),
          supportEmail: profile.supportEmail,
          supportPhone: validatedSupportPhone,
          serviceHours: profile.serviceHours,
          centerDescription: profile.centerDescription,
        });
        queryClient.setQueryData<AdminOverviewData>(['admin-overview'], (old) =>
          old ? {...old, branding: {...old.branding, ...res.branding}} : old,
        );
        setProfileDraft(null);
      }

      if (nationalIdPolicyDirty) {
        const updatedPolicy = await api.updateAdminConfig({
          mandatoryNationalIdVerification: mandatoryNationalIdValue,
        });
        queryClient.setQueryData(['admin-config'], updatedPolicy);
        setNationalIdPolicyDraft(null);
      }

      if (configDirty && configForm) {
        const rawDpoPhone = (configForm.dpoPhone || '').trim();
        let cleanDpoPhone = '';
        if (rawDpoPhone) {
          const check = validateKenyanSupportPhone(rawDpoPhone);
          if (!check.valid) {
            const msg = check.error || 'Enter a valid Kenyan phone number for the DPO contact.';
            setNavGuardError(msg);
            toast.warning(msg);
            return;
          }
          cleanDpoPhone = check.normalized;
        }
        const updated = await api.updateAdminConfig({
          smtpHost: configForm.smtpHost,
          smtpPort: configForm.smtpPort,
          smtpUser: configForm.smtpUser,
          ...(configDraft?.smtpPass ? {smtpPass: configDraft.smtpPass} : {}),
          ...(configDraft?.clearSmtpPass ? {clearSmtpPass: true} : {}),
          smtpFrom: configForm.smtpFrom,
          smtpSecure: configForm.smtpSecure,
          emailEnabled: configForm.emailEnabled,
          webpushEnabled: configForm.webpushEnabled,
          vapidSubject: configForm.vapidSubject.trim(),
          themeMode: configForm.themeMode,
          themeForced: configForm.themeForced,
          faceVerificationMode: configForm.faceVerificationMode ?? 'auto',
          faceAuthEnabled: configForm.faceAuthEnabled !== false,
          dpoName: (configForm.dpoName || '').trim(),
          dpoEmail: (configForm.dpoEmail || '').trim(),
          dpoPhone: cleanDpoPhone,
          odpcRegistrationNumber: (configForm.odpcRegistrationNumber || '').trim(),
        });
        queryClient.setQueryData(['admin-config'], updated);
        setConfigDraft(null);
      }

      await refreshAll();
      toast.success('Admin settings saved.');
      proceedBlockedNavigation();
    } catch (err) {
      const message = errorText(err, 'Failed to save changes');
      setNavGuardError(message);
      toast.error(message);
    } finally {
      setNavGuardSaving(false);
    }
  };

  const requestTabChange = (nextTab: AdminTab) => {
    if (nextTab === tab) return;
    if (hasUnsavedSettings) {
      setNavGuardError(null);
      setPendingTab(nextTab);
      return;
    }
    setTab(nextTab);
  };

  const toggleRevealUser = (userId: number) => {
    setRevealedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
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
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {/* Back button replaces the navbar */}
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>

          <DropdownMenu
            align="right"
            label="Manage tools & pages"
            menuClassName="w-60"
            trigger={({open, toggle}) => (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label="Manage tools and pages"
                className={`flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-semibold text-neutral-700 transition hover:border-neutral-400 hover:text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-white ${FOCUS_RING}`}
              >
                <MoreHorizontal className="h-4 w-4" />
                <span>Manage</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
                />
              </button>
            )}
          >
            {({close}) => (
              <>
                <DropdownMenuLabel>Standalone management</DropdownMenuLabel>
                <DropdownMenuItem
                  icon={<MessagesSquare className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/admin/chatrooms'});
                  }}
                >
                  Centre chatrooms
                  {typeof kpis?.totalCustomChatrooms === 'number'
                    ? ` (${kpis.totalCustomChatrooms})`
                    : ''}
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<CalendarDays className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/admin/events'});
                  }}
                >
                  Centre events
                  {typeof kpis?.totalEvents === 'number' ? ` (${kpis.totalEvents})` : ''}
                </DropdownMenuItem>
                <DropdownMenuLabel>Workspace &amp; pages</DropdownMenuLabel>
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
                  icon={<Info className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/info'});
                  }}
                >
                  About system
                </DropdownMenuItem>
                <DropdownMenuItem
                  icon={<Mail className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                  onClick={() => {
                    close();
                    window.location.href = `mailto:${developerEmail}`;
                  }}
                >
                  Contact developer
                </DropdownMenuItem>
                {canManageDepartments && (
                  <DropdownMenuItem
                    icon={<Building2 className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/department-settings'});
                    }}
                  >
                    Department desk settings
                  </DropdownMenuItem>
                )}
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
            <h1 className="font-display text-2xl font-bold tracking-tight">Admin console</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
              <span>{data?.branding?.centerName || 'Huduma Centre'}</span>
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
              onClick={() => void navigate({to: '/admin/chatrooms'})}
              className={`hidden sm:inline-flex ${ROW_NEUTRAL}`}
            >
              <MessagesSquare className="h-3.5 w-3.5" />
              <span>
                Chatrooms
                {typeof kpis?.totalCustomChatrooms === 'number'
                  ? ` (${kpis.totalCustomChatrooms})`
                  : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void navigate({to: '/admin/events'})}
              className={`hidden sm:inline-flex ${ROW_NEUTRAL}`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>
                Events
                {typeof kpis?.totalEvents === 'number' ? ` (${kpis.totalEvents})` : ''}
              </span>
            </button>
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

        {user?.role === 'manager' && (
          <div className="flex items-start gap-2.5 border-l-2 border-neutral-300 pl-4 text-xs text-neutral-700 dark:border-neutral-700 dark:text-neutral-300">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            <p>
              <span className="font-semibold text-black dark:text-white">
                Centre manager ({formatManagerRightsSummary(user.role, user.permissions)}).
              </span>{' '}
              {countGrantedRights(user.permissions) === 0
                ? 'You can view accessible rooms, events, and console logs in read-only mode. Ask an administrator to grant operational rights.'
                : 'Your enabled rights are active across the workspace and admin tools. Additional rights or manager assignments require an administrator.'}
            </p>
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-red-600 pl-4 text-xs font-medium text-red-800 dark:text-red-400"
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
          className="grid grid-cols-2 gap-y-5 border-y border-neutral-200 py-5 dark:border-neutral-800 sm:grid-cols-3 lg:grid-cols-6"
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
              className="px-4 first:pl-0 lg:border-l lg:border-neutral-200 lg:first:border-l-0 dark:lg:border-neutral-800"
            >
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">{stat.label}</dt>
              <dd className="mt-0.5 text-2xl font-bold tabular-nums">
                {stat.value?.toLocaleString() ?? '—'}
              </dd>
            </motion.div>
          ))}
        </motion.dl>

        <AdminTabs
          value={tab}
          onChange={requestTabChange}
          pendingCount={pendingApprovalsCount}
          pendingPhoneCount={pendingPhoneCount}
          pendingNationalIdCount={pendingNationalIdCount}
          pendingDataExportCount={pendingDataExportCount}
        />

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
                    <div className="max-h-[560px] overflow-auto border-t border-neutral-200 dark:border-neutral-800">
                      <table className="w-full min-w-[720px] border-collapse text-left">
                        <thead className="sticky top-0 z-10 bg-white dark:bg-neutral-950">
                          {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id} className="border-b border-neutral-200 dark:border-neutral-800">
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
                                        className={`flex items-center gap-1 hover:text-black dark:hover:text-white ${FOCUS_RING}`}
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
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                          {table.getRowModel().rows.map((row) => (
                            <tr key={row.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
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
                      <Clock className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden />
                      <span>Waiting for approval ({pendingDepts.length})</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      Approving activates the desk and notifies its officer. Denying permanently
                      removes the registration and the pending officer account.
                    </p>
                    <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                      {pendingDepts.map((dept) => {
                        const menuOpen =
                          deskMenu?.kind === 'pending' && deskMenu.dept.id === dept.id;
                        return (
                          <li
                            key={dept.id}
                            onContextMenu={
                              canManageDepartments
                                ? (e) => {
                                    e.preventDefault();
                                    setUserMenu(null);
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
                            className={`flex items-center justify-between gap-4 rounded-lg px-2 py-4 transition sm:px-3 ${
                              menuOpen
                                ? 'bg-neutral-100/80 dark:bg-neutral-900/80'
                                : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                            }`}
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <DeptBadge dept={dept} />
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
                                  setUserMenu(null);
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

                <Section
                  title="Active service desks"
                  description={data ? `${approvedDepts.length} registered` : undefined}
                  actions={
                    canManageDepartments && (
                      <button
                        type="button"
                        aria-expanded={showDeptForm}
                        onClick={() => {
                          if (showDeptForm) {
                            setShowDeptForm(false);
                            setDeptFormError(null);
                          } else {
                            openDeptFormPanel();
                          }
                        }}
                        className={showDeptForm ? ROW_NEUTRAL : `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
                      >
                        {showDeptForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{showDeptForm ? 'Close form' : 'Add department'}</span>
                      </button>
                    )
                  }
                >
                  {canManageDepartments && showDeptForm && (
                    <form
                      ref={deptFormRef}
                      onSubmit={(e) => void handleCreateDepartment(e)}
                      className="border-b border-neutral-200 py-6 dark:border-neutral-800"
                    >
                      <div className="mx-auto max-w-2xl">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                          <span>
                            Add a department room · Step {deptCreateStep} of 3
                          </span>
                          <button
                            type="button"
                            onClick={resetDeptFormDraft}
                            className="font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
                          >
                            Reset draft
                          </button>
                        </div>

                        <AnimatePresence mode="wait">
                          {deptCreateStep === 1 && (
                            <motion.div
                              key="admin-dept-step-1"
                              initial={{opacity: 0, x: 10}}
                              animate={{opacity: 1, x: 0}}
                              exit={{opacity: 0, x: -10}}
                              transition={FAST_TRANSITION}
                              className="space-y-5"
                            >
                              <DeptStepHeader
                                n="01"
                                title="Department identity"
                                description="Set which agency this room represents. Creating it opens the live desk, public page, and QR poster immediately."
                                step={1}
                              />

                              <div className="grid gap-4 sm:grid-cols-2">
                                <Field label="Department / company name *">
                                  <Input
                                    ref={deptNameInputRef}
                                    required
                                    placeholder="e.g. Kenya Revenue Authority"
                                    value={deptForm.name}
                                    onChange={(e) => {
                                      const nextName = e.target.value;
                                      const patch: Partial<typeof EMPTY_DEPT> = {name: nextName};
                                      if (!deptCodeTouchedRef.current || !deptForm.shortCode.trim()) {
                                        patch.shortCode = deriveDepartmentShortCode(nextName);
                                      }
                                      editDept(patch);
                                    }}
                                    className={FIELD}
                                  />
                                </Field>

                                <div className="grid grid-cols-3 gap-2">
                                  <Field
                                    label={
                                      deptForm.shortCode &&
                                      deptForm.shortCode === deriveDepartmentShortCode(deptForm.name)
                                        ? 'Short code * (Auto)'
                                        : 'Short code *'
                                    }
                                    className="col-span-2"
                                  >
                                    <Input
                                      required
                                      maxLength={6}
                                      placeholder="KRA"
                                      value={deptForm.shortCode}
                                      onChange={(e) => {
                                        const nextCode = e.target.value
                                          .toUpperCase()
                                          .replace(/[^A-Z0-9-]/g, '')
                                          .slice(0, 6);
                                        deptCodeTouchedRef.current =
                                          Boolean(nextCode) &&
                                          nextCode !== deriveDepartmentShortCode(deptForm.name);
                                        editDept({shortCode: nextCode});
                                      }}
                                      className={FIELD}
                                    />
                                  </Field>
                                  <Field label="Accent">
                                    <input
                                      type="color"
                                      value={deptForm.accentColor}
                                      onChange={(e) => editDept({accentColor: e.target.value})}
                                      className="h-10 w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                                    />
                                  </Field>
                                </div>

                                <Field label="Services description *" className="sm:col-span-2">
                                  <Input
                                    required
                                    placeholder="Describe the citizen services handled in this room"
                                    value={deptForm.description}
                                    onChange={(e) => editDept({description: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>

                                <ImagePickerDropzone
                                  className="sm:col-span-2"
                                  label="Department / company logo (optional)"
                                  file={deptLogo}
                                  previewUrl={deptLogoPreview}
                                  previewAlt="Selected department logo"
                                  emptyTitle="Upload official department logo (optional)"
                                  emptyDescription="Drag & drop an image, paste, or click to browse (PNG, JPG, WEBP, SVG, ICO under 5 MB)."
                                  filledDescription="Click, paste, or drag & drop a new image to replace."
                                  onSelectFile={handleDeptLogoFile}
                                  onRemove={() => setDeptLogo(null)}
                                  onError={(msg) => {
                                    setDeptFormError(msg);
                                    toast.warning(msg);
                                  }}
                                />
                              </div>

                              {deptFormError && (
                                <div
                                  role="alert"
                                  className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                >
                                  {deptFormError}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDeptForm(false);
                                    setDeptFormError(null);
                                  }}
                                  className={ROW_NEUTRAL}
                                >
                                  Cancel
                                </button>
                                <Button type="button" onClick={handleNextAdminDeptStep}>
                                  <span>Continue to contact &amp; counter</span>
                                  <ArrowRight className="h-4 w-4" />
                                </Button>
                              </div>
                            </motion.div>
                          )}

                          {deptCreateStep === 2 && (
                            <motion.div
                              key="admin-dept-step-2"
                              initial={{opacity: 0, x: 10}}
                              animate={{opacity: 1, x: 0}}
                              exit={{opacity: 0, x: -10}}
                              transition={FAST_TRANSITION}
                              className="space-y-5"
                            >
                              <DeptStepHeader
                                n="02"
                                title="Contact & counter"
                                description={`How citizens and the centre reach ${deptForm.name.trim() || 'this desk'}, where to find it, and room guidelines.`}
                                step={2}
                                onGo={goToDeptCreateStep}
                              />

                              <div className="grid gap-4 sm:grid-cols-2">
                                <Field label="Official department email (optional)">
                                  <Input
                                    type="email"
                                    placeholder="desk@agency.go.ke"
                                    value={deptForm.companyEmail}
                                    onChange={(e) => editDept({companyEmail: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="Department phone line (optional)">
                                  <Input
                                    type="tel"
                                    placeholder="+254 712 345 678 or 1919"
                                    value={deptForm.companyPhone}
                                    onChange={(e) => editDept({companyPhone: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>

                                {data?.branding?.centerLocation ? (
                                  <div className="sm:col-span-2">
                                    <div className="mb-1 flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300">
                                      <label htmlFor="admin-dept-office-location">Huduma Centre location</label>
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                        <Lock className="h-3 w-3" aria-hidden />
                                        <span>Auto-filled</span>
                                      </span>
                                    </div>
                                    <input
                                      id="admin-dept-office-location"
                                      type="text"
                                      readOnly
                                      value={data.branding.centerLocation}
                                      className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-sm font-medium text-neutral-700 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                                    />
                                  </div>
                                ) : (
                                  <Field label="Huduma Centre location (optional)" className="sm:col-span-2">
                                    <Input
                                      placeholder="Main Huduma Centre"
                                      value={deptForm.officeLocation}
                                      onChange={(e) => editDept({officeLocation: e.target.value})}
                                      className={FIELD}
                                    />
                                  </Field>
                                )}

                                <Field label="Counter number (optional)">
                                  <Input
                                    placeholder="e.g. Counter 14"
                                    value={deptForm.counterNumber}
                                    onChange={(e) => editDept({counterNumber: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="Floor / wing (optional)">
                                  <Input
                                    placeholder="e.g. Ground floor, East wing"
                                    value={deptForm.floorWing}
                                    onChange={(e) => editDept({floorWing: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="Service hours (optional)">
                                  <Input
                                    placeholder={data?.branding?.serviceHours || DEFAULT_HOURS}
                                    value={deptForm.serviceHours}
                                    onChange={(e) => editDept({serviceHours: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="Services offered (optional)">
                                  <Input
                                    placeholder="e.g. PIN registration, Tax compliance, Returns"
                                    value={deptForm.servicesOffered}
                                    onChange={(e) => editDept({servicesOffered: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="Room rules (optional)" className="sm:col-span-2">
                                  <Textarea
                                    rows={2}
                                    placeholder="Guidelines citizens see when viewing this room's rules & description"
                                    value={deptForm.rules}
                                    onChange={(e) => editDept({rules: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>

                                <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60">
                                  <input
                                    type="checkbox"
                                    checked={deptForm.requiresFaceVerification}
                                    onChange={(e) =>
                                      editDept({requiresFaceVerification: e.target.checked})
                                    }
                                    className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600 dark:border-neutral-700"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 font-semibold text-black dark:text-white">
                                      <ScanFace className="h-3.5 w-3.5 text-red-600" aria-hidden />
                                      <span>Require citizen face verification before messaging</span>
                                    </div>
                                    <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                                      Citizens verify against their account face ID (or enroll and verify on the spot if not set up yet).
                                    </p>
                                  </div>
                                </label>
                              </div>

                              {deptFormError && (
                                <div
                                  role="alert"
                                  className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                >
                                  {deptFormError}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => goToDeptCreateStep(1)}
                                  className={ROW_NEUTRAL}
                                >
                                  <ArrowLeft className="h-3.5 w-3.5" />
                                  <span>Back</span>
                                </button>
                                <Button type="button" onClick={handleNextAdminDeptStep}>
                                  <span>Continue to officer account</span>
                                  <ArrowRight className="h-4 w-4" />
                                </Button>
                              </div>
                            </motion.div>
                          )}

                          {deptCreateStep === 3 && (
                            <motion.div
                              key="admin-dept-step-3"
                              initial={{opacity: 0, x: 10}}
                              animate={{opacity: 1, x: 0}}
                              exit={{opacity: 0, x: -10}}
                              transition={FAST_TRANSITION}
                              className="space-y-5"
                            >
                              <DeptStepHeader
                                n="03"
                                title="Attach desk officer account"
                                description={`Every department desk must be linked to an officer account for ${deptForm.name.trim() || 'this desk'}${deptForm.shortCode.trim() ? ` (${deptForm.shortCode.trim()})` : ''}. You can add extra desk managers later in Department Settings.`}
                                step={3}
                                onGo={goToDeptCreateStep}
                              />

                              <div
                                role="tablist"
                                aria-label="Officer account option"
                                className="grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900"
                              >
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={deptManagerMode === 'existing'}
                                  onClick={() => {
                                    setDeptManagerMode('existing');
                                    setDeptManagerLookupError('');
                                    setDeptFormError(null);
                                  }}
                                  className={`rounded-md px-3 py-2 text-xs font-semibold transition ${FOCUS_RING} ${
                                    deptManagerMode === 'existing'
                                      ? 'bg-red-600 text-white'
                                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                                  }`}
                                >
                                  Link existing user ({eligibleExistingUsers.length})
                                </button>
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={deptManagerMode === 'new'}
                                  onClick={() => {
                                    setDeptManagerMode('new');
                                    setDeptManagerLookupError('');
                                    setDeptFormError(null);
                                  }}
                                  className={`rounded-md px-3 py-2 text-xs font-semibold transition ${FOCUS_RING} ${
                                    deptManagerMode === 'new'
                                      ? 'bg-red-600 text-white'
                                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                                  }`}
                                >
                                  Create new officer account
                                </button>
                              </div>

                              {deptManagerMode === 'existing' ? (
                                deptManagerCandidate ? (
                                  <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                                      <div className="flex items-center gap-3">
                                        <UserAvatar name={deptManagerCandidate.name} size="md" />
                                        <div>
                                          <div className="flex items-center gap-1.5 text-sm font-semibold text-black dark:text-white">
                                            <span>{deptManagerCandidate.name}</span>
                                            <UserCheck className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                                          </div>
                                          <div className="text-xs text-neutral-500 dark:text-neutral-400">
                                            Assigned as lead desk manager for {deptForm.name.trim() || 'this room'}
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDeptManagerCandidate(null);
                                          setDeptManagerIdentifier('');
                                        }}
                                        className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                                      >
                                        Use a different account
                                      </button>
                                    </div>

                                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                                      <div>
                                        <dt className="text-neutral-500 dark:text-neutral-400">Officer email</dt>
                                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                          {maskValue(deptManagerCandidate.email, 'email')}
                                        </dd>
                                      </div>
                                      <div>
                                        <dt className="text-neutral-500 dark:text-neutral-400">Officer phone</dt>
                                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                          {deptManagerCandidate.phone
                                            ? maskValue(deptManagerCandidate.phone, 'phone')
                                            : 'Not set'}
                                        </dd>
                                      </div>
                                      <div>
                                        <dt className="text-neutral-500 dark:text-neutral-400">National ID</dt>
                                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                          {deptManagerCandidate.nationalId || 'Not set'}
                                        </dd>
                                      </div>
                                      <div>
                                        <dt className="text-neutral-500 dark:text-neutral-400">Current role</dt>
                                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                                          {ROLE_LABELS[deptManagerCandidate.role] || deptManagerCandidate.role}
                                        </dd>
                                      </div>
                                    </dl>

                                    {deptManagerCandidate.departmentId && (
                                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                                        Currently assigned to{' '}
                                        {deptManagerCandidate.departmentName || 'another department'} — adding this room will reassign them here.
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                                    {eligibleExistingUsers.length === 0 ? (
                                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-700 dark:text-neutral-300">
                                        <span>
                                          No citizen or officer accounts exist yet to attach. Create a new officer account for this desk instead.
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDeptManagerMode('new');
                                            setDeptFormError(null);
                                          }}
                                          className={ROW_NEUTRAL}
                                        >
                                          Switch to Create new officer account
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                                          Select or search an existing user by name, email, phone number, or National ID to assign as officer for {deptForm.name.trim() || 'this desk'}.
                                        </p>

                                        <div className="flex flex-wrap items-end gap-2">
                                          <Field label="Account email, phone, name, or National ID" className="min-w-[220px] flex-1">
                                            <Input
                                              value={deptManagerIdentifier}
                                              onChange={(e) => {
                                                setDeptManagerIdentifier(e.target.value);
                                                setDeptManagerCandidate(null);
                                                setDeptManagerLookupError('');
                                                setDeptFormError(null);
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  void handleLookupDeptManager();
                                                }
                                              }}
                                              placeholder="officer@agency.go.ke, +254..., or ID"
                                              className={FIELD}
                                            />
                                          </Field>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            disabled={deptManagerLookupBusy || !isOnline}
                                            onClick={() => void handleLookupDeptManager()}
                                          >
                                            {deptManagerLookupBusy ? 'Searching…' : 'Find user'}
                                          </Button>
                                        </div>

                                        {deptManagerLookupError && (
                                          <p className="text-xs font-medium text-red-600 dark:text-red-400">
                                            {deptManagerLookupError}
                                          </p>
                                        )}

                                        {matchingExistingUsers.length > 0 && (
                                          <div className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
                                            <div className="py-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                              {deptManagerIdentifier.trim()
                                                ? `Matching accounts (${matchingExistingUsers.length})`
                                                : `Available accounts (${eligibleExistingUsers.length}) — click to assign`}
                                            </div>
                                            <ul className="max-h-48 divide-y divide-neutral-200/80 overflow-y-auto dark:divide-neutral-800">
                                              {matchingExistingUsers.map((candidate) => {
                                                const currentDeptName = candidate.departmentId
                                                  ? nonGeneralDepts.find((d) => d.id === candidate.departmentId)?.name
                                                  : null;
                                                return (
                                                  <li key={candidate.id}>
                                                    <button
                                                      type="button"
                                                      onClick={() => selectExistingManager(candidate)}
                                                      className={`flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition hover:bg-white dark:hover:bg-neutral-900 ${FOCUS_RING}`}
                                                    >
                                                      <div className="min-w-0">
                                                        <div className="truncate font-semibold text-black dark:text-white">
                                                          {candidate.name}
                                                        </div>
                                                        <div className="truncate text-neutral-500 dark:text-neutral-400">
                                                          {candidate.email}
                                                          {candidate.phone ? ` · ${candidate.phone}` : ''}
                                                          {` · ${ROLE_LABELS[candidate.role] || candidate.role}`}
                                                          {currentDeptName ? ` (${currentDeptName})` : ''}
                                                        </div>
                                                      </div>
                                                      <span className="shrink-0 font-semibold text-red-600 dark:text-red-400">
                                                        Select
                                                      </span>
                                                    </button>
                                                  </li>
                                                );
                                              })}
                                            </ul>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )
                              ) : (
                                <div className="grid gap-4 sm:grid-cols-2">
                                  <Field label="Officer full name *">
                                    <Input
                                      required
                                      autoComplete="off"
                                      placeholder="Officer full name"
                                      value={deptManagerNew.name}
                                      onChange={(e) => {
                                        setDeptFormError(null);
                                        setDeptManagerNew((p) => ({...p, name: e.target.value}));
                                      }}
                                      className={FIELD}
                                    />
                                  </Field>
                                  <Field label="Officer login email *">
                                    <Input
                                      type="email"
                                      required
                                      autoComplete="off"
                                      placeholder="officer@agency.go.ke"
                                      value={deptManagerNew.email}
                                      onChange={(e) => {
                                        setDeptFormError(null);
                                        setDeptManagerNew((p) => ({...p, email: e.target.value}));
                                      }}
                                      className={FIELD}
                                    />
                                  </Field>
                                  <Field label="Officer phone (+254) *">
                                    <Input
                                      type="tel"
                                      required
                                      placeholder="+254 7XX XXX XXX"
                                      value={deptManagerNew.phone}
                                      onChange={(e) => {
                                        setDeptFormError(null);
                                        setDeptManagerNew((p) => ({...p, phone: e.target.value}));
                                      }}
                                      className={FIELD}
                                    />
                                  </Field>
                                  <Field label="Officer National ID *">
                                    <Input
                                      required
                                      placeholder="e.g. 34567890"
                                      value={deptManagerNew.nationalId}
                                      onChange={(e) => {
                                        setDeptFormError(null);
                                        setDeptManagerNew((p) => ({...p, nationalId: e.target.value}));
                                      }}
                                      className={FIELD}
                                    />
                                  </Field>
                                  <Field label="Officer password *">
                                    <div className="relative">
                                      <Input
                                        type={deptManagerPasswordVis.type}
                                        required
                                        autoComplete="new-password"
                                        value={deptManagerNew.password}
                                        onChange={(e) => {
                                          setDeptFormError(null);
                                          setDeptManagerNew((p) => ({...p, password: e.target.value}));
                                        }}
                                        className={`${FIELD} pr-10`}
                                      />
                                      <button
                                        type="button"
                                        onClick={deptManagerPasswordVis.toggle}
                                        aria-label={deptManagerPasswordVis.visible ? 'Hide password' : 'Show password'}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
                                      >
                                        {deptManagerPasswordVis.visible ? (
                                          <EyeOff className="h-4 w-4" />
                                        ) : (
                                          <Eye className="h-4 w-4" />
                                        )}
                                      </button>
                                    </div>
                                  </Field>
                                  <Field label="Confirm password *">
                                    <div className="relative">
                                      <Input
                                        type={deptManagerConfirmVis.type}
                                        required
                                        autoComplete="new-password"
                                        value={deptManagerNew.confirmPassword}
                                        onChange={(e) => {
                                          setDeptFormError(null);
                                          setDeptManagerNew((p) => ({...p, confirmPassword: e.target.value}));
                                        }}
                                        className={`${FIELD} pr-10`}
                                      />
                                      <button
                                        type="button"
                                        onClick={deptManagerConfirmVis.toggle}
                                        aria-label={deptManagerConfirmVis.visible ? 'Hide confirm password' : 'Show confirm password'}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
                                      >
                                        {deptManagerConfirmVis.visible ? (
                                          <EyeOff className="h-4 w-4" />
                                        ) : (
                                          <Eye className="h-4 w-4" />
                                        )}
                                      </button>
                                    </div>
                                  </Field>
                                  {deptManagerNew.password && (
                                    <div className="sm:col-span-2">
                                      <PasswordStrengthHints
                                        password={deptManagerNew.password}
                                        confirmPassword={deptManagerNew.confirmPassword}
                                      />
                                    </div>
                                  )}
                                </div>
                              )}

                              {deptFormError && (
                                <div
                                  role="alert"
                                  className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                >
                                  {deptFormError}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                                <button
                                  type="button"
                                  disabled={isBusy('create-dept')}
                                  onClick={() => goToDeptCreateStep(2)}
                                  className={ROW_NEUTRAL}
                                >
                                  <ArrowLeft className="h-3.5 w-3.5" />
                                  <span>Back</span>
                                </button>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy('create-dept')}
                                    onClick={() => {
                                      setShowDeptForm(false);
                                      setDeptFormError(null);
                                    }}
                                    className={ROW_NEUTRAL}
                                  >
                                    Cancel
                                  </button>
                                  <Button type="submit" disabled={isBusy('create-dept') || !isOnline}>
                                    <span>{isBusy('create-dept') ? 'Adding room…' : 'Add room'}</span>
                                    {!isBusy('create-dept') && <ArrowRight className="h-4 w-4" />}
                                  </Button>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </form>
                  )}

                  {loadingOr(
                    approvedDepts.length === 0 ? (
                      <EmptyState>
                        <p>No active departments yet.</p>
                        {canManageDepartments && !showDeptForm && (
                          <button
                            type="button"
                            onClick={openDeptFormPanel}
                            className={`mt-3 ${ROW_NEUTRAL}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add department room</span>
                          </button>
                        )}
                      </EmptyState>
                    ) : (
                      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                        {approvedDepts.map((d) => {
                          const menuOpen =
                            deskMenu?.kind === 'approved' && deskMenu.dept.id === d.id;
                          return (
                            <li
                              key={d.id}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setUserMenu(null);
                                setDeskMenu({
                                  dept: d,
                                  kind: 'approved',
                                  x: e.clientX,
                                  y: e.clientY,
                                  viaButton: false,
                                });
                              }}
                              className={`flex items-start justify-between gap-4 rounded-lg px-2 py-4 transition sm:px-3 ${
                                menuOpen
                                  ? 'bg-neutral-100/80 dark:bg-neutral-900/80'
                                  : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                              }`}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-3">
                                <DeptBadge dept={d} />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold">{d.name}</span>
                                    <StatusText blocked={d.isBlocked} />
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
                                  setUserMenu(null);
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
                    ),
                  )}
                </Section>
              </>
            )}

            {tab === 'users' && (
              <>
                {pendingPhoneRequests.length > 0 && (
                  <section className="border-l-2 border-amber-500 pl-4">
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
                      <Phone className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden />
                      <span>Phone number change requests ({pendingPhoneRequests.length})</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      Citizens cannot update verified phone numbers on their own. Approving updates the citizen’s active phone number immediately.
                    </p>
                    <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                      {pendingPhoneRequests.map((reqItem) => {
                        const revealed = revealedPhoneRequestIds.has(reqItem.id);
                        const reqBusy = isBusy(`phone-req-${reqItem.id}`) || !isOnline;
                        return (
                          <li
                            key={reqItem.id}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <UserAvatar
                                name={reqItem.userName || 'Citizen'}
                                color={reqItem.userAvatarColor || '#059669'}
                                src={reqItem.userAvatarUrl}
                                size="sm"
                              />
                              <div className="min-w-0 space-y-1 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-black dark:text-white">
                                    {reqItem.userName || 'Citizen'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleRevealPhoneRequest(reqItem.id)}
                                    className="inline-flex items-center gap-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                  >
                                    {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                    <span>{revealed ? 'Mask' : 'Reveal'}</span>
                                  </button>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-mono text-neutral-700 dark:text-neutral-300">
                                  <span>
                                    Current:{' '}
                                    {reqItem.currentPhone
                                      ? revealed
                                        ? reqItem.currentPhone
                                        : maskValue(reqItem.currentPhone, 'phone')
                                      : 'Not set'}
                                  </span>
                                  <span aria-hidden>→</span>
                                  <span className="font-semibold text-black dark:text-white">
                                    New:{' '}
                                    {revealed
                                      ? reqItem.newPhone
                                      : maskValue(reqItem.newPhone, 'phone')}
                                  </span>
                                </div>
                                {reqItem.reason && (
                                  <p className="text-neutral-600 dark:text-neutral-400">
                                    Reason: {reqItem.reason}
                                  </p>
                                )}
                                {(reqItem.faceVerificationSnapshotUrl || reqItem.userFaceReferenceUrl) && (() => {
                                  const isPhoneFaceMatched = reqItem.faceVerificationStatus === 'verified';
                                  return (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900">
                                      {reqItem.userFaceReferenceUrl && (
                                        <div className="flex items-center gap-1.5">
                                          <div
                                            className="relative h-9 w-9 overflow-hidden rounded border border-neutral-300 dark:border-neutral-700"
                                            title={isPhoneFaceMatched ? 'Blurred for security after match' : undefined}
                                          >
                                            <MediaImage
                                              src={reqItem.userFaceReferenceUrl}
                                              alt={
                                                isPhoneFaceMatched
                                                  ? 'Enrolled account face (blurred for security)'
                                                  : 'Enrolled account face'
                                              }
                                              draggable={!isPhoneFaceMatched}
                                              wrapperClassName={`h-full w-full ${
                                                isPhoneFaceMatched ? 'pointer-events-none select-none' : ''
                                              }`}
                                              className={`h-full w-full object-cover ${
                                                isPhoneFaceMatched
                                                  ? 'scale-110 blur-sm pointer-events-none select-none'
                                                  : ''
                                              }`}
                                            />
                                            {isPhoneFaceMatched && (
                                              <span
                                                aria-hidden
                                                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/90"
                                              >
                                                <Lock className="h-3 w-3 drop-shadow" />
                                              </span>
                                            )}
                                          </div>
                                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                            Enrolled
                                          </span>
                                        </div>
                                      )}
                                      {reqItem.faceVerificationSnapshotUrl && (
                                        <div className="flex items-center gap-1.5">
                                          <div
                                            className="relative h-9 w-9 overflow-hidden rounded border border-neutral-300 dark:border-neutral-700"
                                            title={isPhoneFaceMatched ? 'Blurred for security after match' : undefined}
                                          >
                                            <MediaImage
                                              src={reqItem.faceVerificationSnapshotUrl}
                                              alt={
                                                isPhoneFaceMatched
                                                  ? 'Live face check (blurred for security)'
                                                  : 'Live face check'
                                              }
                                              draggable={!isPhoneFaceMatched}
                                              wrapperClassName={`h-full w-full ${
                                                isPhoneFaceMatched ? 'pointer-events-none select-none' : ''
                                              }`}
                                              className={`h-full w-full object-cover ${
                                                isPhoneFaceMatched
                                                  ? 'scale-110 blur-sm pointer-events-none select-none'
                                                  : ''
                                              }`}
                                            />
                                            {isPhoneFaceMatched && (
                                              <span
                                                aria-hidden
                                                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/90"
                                              >
                                                <Lock className="h-3 w-3 drop-shadow" />
                                              </span>
                                            )}
                                          </div>
                                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                            Live check
                                          </span>
                                        </div>
                                      )}
                                      {reqItem.faceVerificationStatus && (
                                        <span
                                          className={`text-[11px] font-semibold uppercase tracking-wide ${
                                            isPhoneFaceMatched
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : reqItem.faceVerificationStatus === 'mismatch'
                                                ? 'text-red-700 dark:text-red-400'
                                                : 'text-amber-700 dark:text-amber-400'
                                          }`}
                                        >
                                          {isPhoneFaceMatched
                                            ? 'Matched'
                                            : reqItem.faceVerificationStatus.replace(/_/g, ' ')}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                                <p className="text-neutral-500 dark:text-neutral-400">
                                  {reqItem.userEmail
                                    ? `${revealed ? reqItem.userEmail : maskValue(reqItem.userEmail, 'email')} · `
                                    : ''}
                                  Requested {new Date(reqItem.createdAt).toLocaleString()}
                                </p>
                              </div>
                            </div>
                            {canManageUsers ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={reqBusy}
                                  onClick={() => void handleApprovePhoneRequest(reqItem)}
                                  className={`${ROW_BTN} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>{isBusy(`phone-req-${reqItem.id}`) ? 'Working…' : 'Approve'}</span>
                                </button>
                                <ConfirmButton
                                  label="Deny"
                                  confirmLabel="Decline request"
                                  disabled={reqBusy}
                                  onConfirm={() => handleDenyPhoneRequest(reqItem)}
                                />
                              </div>
                            ) : (
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                User management right required
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {allNationalIdVerifications.length > 0 && (
                  <section
                    className={`border-l-2 pl-4 ${
                      pendingNationalIdVerifications.length > 0
                        ? 'border-amber-500'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
                      <CreditCard
                        className={`h-4 w-4 ${
                          pendingNationalIdVerifications.length > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                        aria-hidden
                      />
                      <span>
                        National ID verification queue ({pendingNationalIdVerifications.length} pending)
                      </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      Unclear or borderline ID card submissions appear here for confirmation. ID photos and live selfies stay encrypted on the account for future Huduma services and requests.
                    </p>

                    {pendingNationalIdVerifications.length > 0 && (
                      <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                        {pendingNationalIdVerifications.map((item) => {
                          const revealed = revealedNationalIdItemIds.has(item.id);
                          const itemBusy = isBusy(`nid-verify-${item.id}`) || !isOnline;
                          return (
                            <li key={item.id} className="space-y-3 py-4">
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="flex min-w-0 items-start gap-3">
                                  <UserAvatar
                                    name={item.userName || 'User'}
                                    color={item.userAvatarColor || '#DC2626'}
                                    src={item.userAvatarUrl}
                                    size="sm"
                                  />
                                  <div className="min-w-0 space-y-1 text-xs">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-bold text-black dark:text-white">
                                        {item.userName || 'Citizen'}
                                      </span>
                                      <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                        {formatKenyanNationalIdKind(item.idKind)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => toggleRevealNationalIdItem(item.id)}
                                        className="inline-flex items-center gap-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                      >
                                        {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                        <span>{revealed ? 'Mask' : 'Reveal'}</span>
                                      </button>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 font-mono text-neutral-800 dark:text-neutral-200">
                                      <span>
                                        ID:{' '}
                                        {revealed
                                          ? item.nationalIdNumber
                                          : maskValue(item.nationalIdNumber, 'id')}
                                      </span>
                                      <span
                                        className={
                                          item.idFaceDetected
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-amber-700 dark:text-amber-400'
                                        }
                                      >
                                        {item.idFaceDetected ? 'ID portrait detected' : 'No clear ID portrait'}
                                      </span>
                                      <span
                                        className={
                                          item.livenessPassed
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-red-700 dark:text-red-400'
                                        }
                                      >
                                        {item.livenessPassed ? 'Live check passed' : 'Live check flagged'}
                                      </span>
                                    </div>
                                    <p className="text-neutral-700 dark:text-neutral-300">
                                      {item.summary}
                                    </p>
                                    <p className="text-neutral-500 dark:text-neutral-400">
                                      {item.userEmail
                                        ? `${revealed ? item.userEmail : maskValue(item.userEmail, 'email')} · `
                                        : ''}
                                      Submitted {new Date(item.createdAt).toLocaleString()} · Encrypted
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {(item.idCardImageUrl || item.selfieSnapshotUrl) && (
                                <div className="grid max-w-xl gap-3 sm:grid-cols-2">
                                  {item.idCardImageUrl && (
                                    <div className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-950 dark:border-neutral-800">
                                      <MediaImage
                                        src={item.idCardImageUrl}
                                        alt="Uploaded physical Kenyan ID front"
                                        wrapperClassName="aspect-[16/10] w-full"
                                        className="h-full w-full object-contain"
                                      />
                                      <div className="flex items-center gap-1 border-t border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                                        <Lock className="h-3 w-3 shrink-0" />
                                        <span>Encrypted ID card front</span>
                                      </div>
                                    </div>
                                  )}
                                  {item.selfieSnapshotUrl && (
                                    <div className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-950 dark:border-neutral-800">
                                      <MediaImage
                                        src={item.selfieSnapshotUrl}
                                        alt="Live selfie capture"
                                        wrapperClassName="aspect-[16/10] w-full"
                                        className="h-full w-full object-cover"
                                      />
                                      <div className="flex items-center gap-1 border-t border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                                        <Lock className="h-3 w-3 shrink-0" />
                                        <span>Encrypted live selfie</span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}

                              {canManageUsers ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    type="text"
                                    maxLength={200}
                                    placeholder="Optional review note (e.g. Verified clear ID photo)"
                                    value={nidReviewNotes[item.id] || ''}
                                    disabled={itemBusy}
                                    onChange={(e) =>
                                      setNidReviewNotes((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    className="max-w-xs px-2.5 py-1.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={itemBusy}
                                    onClick={() => void handleApproveNationalId(item)}
                                    className={`${ROW_BTN} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>{isBusy(`nid-verify-${item.id}`) ? 'Working…' : 'Approve verification'}</span>
                                  </button>
                                  <ConfirmButton
                                    label="Reject"
                                    confirmLabel="Confirm reject"
                                    disabled={itemBusy}
                                    onConfirm={() => handleRejectNationalId(item)}
                                  />
                                </div>
                              ) : (
                                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                  User management right required
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {resolvedNationalIdVerifications.length > 0 && (
                      <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                          Recent National ID decisions
                        </p>
                        <ul className="divide-y divide-neutral-100 text-xs dark:divide-neutral-800/80">
                          {resolvedNationalIdVerifications.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-black dark:text-white">
                                  {item.userName || 'User'}
                                </span>{' '}
                                <span className="text-neutral-500 dark:text-neutral-400">
                                  · {formatKenyanNationalIdKind(item.idKind)} ({maskValue(item.nationalIdNumber, 'id')})
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    item.status === 'verified'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : item.status === 'cancelled'
                                        ? 'text-neutral-500 dark:text-neutral-400'
                                        : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {item.decisionMode === 'auto_verified'
                                    ? 'Auto-verified'
                                    : item.decisionMode === 'admin_approved'
                                      ? 'Admin approved'
                                      : item.decisionMode === 'admin_rejected'
                                        ? 'Admin rejected'
                                        : item.decisionMode === 'auto_rejected'
                                          ? 'Face did not match'
                                          : 'Cancelled'}
                                </span>
                                {item.idCardImageUrl && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                                    <Lock className="h-3 w-3" />
                                    <span>Encrypted ID retained</span>
                                  </span>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}

                {allDataExportRequests.length > 0 && (
                  <section
                    className={`border-l-2 pl-4 ${
                      pendingDataExportRequests.length > 0
                        ? 'border-amber-500'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
                      <Download
                        className={`h-4 w-4 ${
                          pendingDataExportRequests.length > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                        aria-hidden
                      />
                      <span>
                        Personal data download requests ({pendingDataExportRequests.length} pending)
                      </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      Users request to export their account data under the Data Protection Act, 2019. Each approval grants a single one-time download.
                    </p>

                    {pendingDataExportRequests.length > 0 && (
                      <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                        {pendingDataExportRequests.map((item) => {
                          const revealed = revealedDataExportIds.has(item.id);
                          const itemBusy = isBusy(`data-export-${item.id}`) || !isOnline;
                          return (
                            <li key={item.id} className="space-y-3 py-4">
                              <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="flex min-w-0 items-start gap-3">
                                  <UserAvatar
                                    name={item.userName || 'User'}
                                    color={item.userAvatarColor || '#DC2626'}
                                    src={item.userAvatarUrl}
                                    size="sm"
                                  />
                                  <div className="min-w-0 space-y-1 text-xs">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-bold text-black dark:text-white">
                                        {item.userName || 'Account holder'}
                                      </span>
                                      {item.userRole && (
                                        <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
                                          {item.userRole}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => toggleRevealDataExport(item.id)}
                                        className="inline-flex items-center gap-1 text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                      >
                                        {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                        <span>{revealed ? 'Mask' : 'Reveal'}</span>
                                      </button>
                                    </div>
                                    {item.reason && (
                                      <p className="text-neutral-700 dark:text-neutral-300">
                                        Reason: {item.reason}
                                      </p>
                                    )}
                                    <p className="text-neutral-500 dark:text-neutral-400">
                                      {item.userEmail
                                        ? `${revealed ? item.userEmail : maskValue(item.userEmail, 'email')} · `
                                        : ''}
                                      Requested {new Date(item.createdAt).toLocaleString()}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {canManageUsers ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    type="text"
                                    maxLength={200}
                                    placeholder="Optional review note (e.g. Approved for personal backup)"
                                    value={dataExportReviewNotes[item.id] || ''}
                                    disabled={itemBusy}
                                    onChange={(e) =>
                                      setDataExportReviewNotes((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    className="max-w-xs px-2.5 py-1.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={itemBusy}
                                    onClick={() => void handleApproveDataExport(item)}
                                    className={`${ROW_BTN} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>{isBusy(`data-export-${item.id}`) ? 'Working…' : 'Approve (1 download)'}</span>
                                  </button>
                                  <ConfirmButton
                                    label="Decline"
                                    confirmLabel="Confirm decline"
                                    disabled={itemBusy}
                                    onConfirm={() => handleRejectDataExport(item)}
                                  />
                                </div>
                              ) : (
                                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                                  User management right required
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {resolvedDataExportRequests.length > 0 && (
                      <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                          Recent data export decisions
                        </p>
                        <ul className="divide-y divide-neutral-100 text-xs dark:divide-neutral-800/80">
                          {resolvedDataExportRequests.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-black dark:text-white">
                                  {item.userName || 'User'}
                                </span>{' '}
                                {item.reviewerName && (
                                  <span className="text-neutral-500 dark:text-neutral-400">
                                    · Reviewed by {item.reviewerName}
                                  </span>
                                )}
                                {item.reviewNote && (
                                  <span className="text-neutral-500 dark:text-neutral-400">
                                    {' '}
                                    ({item.reviewNote})
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    item.status === 'downloaded'
                                      ? 'text-neutral-700 dark:text-neutral-300'
                                      : item.status === 'approved'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {item.status === 'downloaded'
                                    ? `Downloaded (1/1 used)${
                                        item.downloadedAt
                                          ? ` · ${new Date(item.downloadedAt).toLocaleString()}`
                                          : ''
                                      }`
                                    : item.status === 'approved'
                                      ? 'Approved · Awaiting user download'
                                      : 'Declined'}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}

                {allDeptDataAccessRequests.length > 0 && (
                  <section
                    className={`border-l-2 pl-4 ${
                      activeDeptDataAccessCount > 0
                        ? 'border-emerald-600'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold">
                      <KeyRound
                        className={`h-4 w-4 ${
                          activeDeptDataAccessCount > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                        aria-hidden
                      />
                      <span>
                        Department data access log ({activeDeptDataAccessCount} active ·{' '}
                        {allDeptDataAccessRequests.length} logged)
                      </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      Admins retain direct access to citizen records. Department desks submit automated, purpose-bound requests (National ID, face photos, or contact records) that expire after 4 hours and are permanently recorded.
                    </p>

                    <ul className="mt-3 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                      {allDeptDataAccessRequests.slice(0, 20).map((item) => {
                        const itemBusy = isBusy(`dept-data-access-${item.id}`) || !isOnline;
                        const scopeLabel =
                          item.scope === 'national_id'
                            ? 'National ID'
                            : item.scope === 'face'
                              ? 'Face Photos'
                              : item.scope === 'contact'
                                ? 'Contact'
                                : 'Full Record';
                        const isExpired =
                          item.status === 'approved' &&
                          !item.isActive &&
                          !item.revokedAt &&
                          new Date(item.expiresAt).getTime() <= Date.now();
                        const statusLabel = item.isActive
                          ? 'Auto-approved · Active'
                          : item.status === 'denied'
                            ? 'Auto-denied'
                            : item.status === 'revoked'
                              ? 'Revoked'
                              : isExpired
                                ? 'Expired'
                                : 'Approved';
                        const statusTone = item.isActive
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : item.status === 'denied'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';

                        return (
                          <li key={item.id} className="space-y-2 py-3 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex min-w-0 items-start gap-2.5">
                                <UserAvatar
                                  name={item.citizenName || 'Citizen'}
                                  color={item.citizenAvatarColor || '#0F766E'}
                                  src={item.citizenAvatarUrl}
                                  size="sm"
                                />
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-black dark:text-white">
                                      {item.citizenName || `Citizen #${item.citizenId}`}
                                    </span>
                                    <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
                                      {item.channelShortCode || item.channelName || 'DEPT'}
                                    </span>
                                    <span className="rounded border border-neutral-300 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neutral-700 dark:border-neutral-700 dark:text-neutral-300">
                                      {scopeLabel}
                                    </span>
                                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusTone}`}>
                                      {statusLabel}
                                    </span>
                                  </div>
                                  <p className="text-neutral-700 dark:text-neutral-300">
                                    Requested by{' '}
                                    <span className="font-semibold text-black dark:text-white">
                                      {item.requestedByName || `Staff #${item.requestedById}`}
                                    </span>{' '}
                                    · Purpose:{' '}
                                    <span className="font-medium">
                                      {item.purpose.replace(/_/g, ' ')}
                                    </span>
                                    {item.accessCount > 0 && (
                                      <span className="text-neutral-500 dark:text-neutral-400">
                                        {' '}
                                        · {item.accessCount} view/action{item.accessCount === 1 ? '' : 's'}
                                      </span>
                                    )}
                                  </p>
                                  {item.reason && (
                                    <p className="text-neutral-600 dark:text-neutral-400">
                                      Reason: &ldquo;{item.reason}&rdquo;
                                    </p>
                                  )}
                                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                    Logged {new Date(item.createdAt).toLocaleString()}
                                    {item.status === 'approved' && (
                                      <> · Window ends {new Date(item.expiresAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}</>
                                    )}
                                    {item.revokedAt && (
                                      <>
                                        {' '}
                                        · Revoked {new Date(item.revokedAt).toLocaleString()}
                                        {item.revokedByName ? ` by ${item.revokedByName}` : ''}
                                      </>
                                    )}
                                  </p>
                                </div>
                              </div>
                              {canManageUsers && item.isActive && (
                                <ConfirmButton
                                  label="Revoke access"
                                  confirmLabel="Confirm revoke"
                                  disabled={itemBusy}
                                  onConfirm={() => handleRevokeDeptDataAccess(item)}
                                />
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {canManageUsers && showStaffForm && (
                  <Section title="Create an account" description="Create citizens, desk officers, or centre managers and administrators.">
                    <form ref={staffFormRef} onSubmit={(e) => void handleCreateStaff(e)} className="space-y-5 pt-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Role">
                          <Select
                            value={staffForm.role}
                            onChange={(e) =>
                              editStaff({
                                role: e.target.value as UserRole,
                              })
                            }
                            className={FIELD}
                          >
                            <option value="department">Department officer</option>
                            {isAdminAccount && <option value="manager">Centre manager</option>}
                            {isAdminAccount && <option value="admin">Administrator</option>}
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
                          <p className="self-end pb-2 text-xs text-neutral-600 dark:text-neutral-400">
                            {staffForm.role === 'admin'
                              ? 'Administrators hold full platform, user, and manager-rights control.'
                              : staffForm.role === 'manager'
                                ? 'Centre managers can monitor rooms and use whichever operational rights you grant below.'
                                : 'Citizens use the public lobby and private desk inquiries.'}
                          </p>
                        )}
                        <Field label="Full name">
                          <Input ref={staffNameInputRef} required autoComplete="off" value={staffForm.name} onChange={(e) => editStaff({name: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Email address">
                          <Input type="email" required autoComplete="off" value={staffForm.email} onChange={(e) => editStaff({email: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="Phone (optional)">
                          <Input type="tel" placeholder="+254 7XX XXX XXX" value={staffForm.phone} onChange={(e) => editStaff({phone: e.target.value})} className={FIELD} />
                        </Field>
                        <Field label="National ID">
                          <Input required placeholder="e.g. 34567890" value={staffForm.nationalId} onChange={(e) => editStaff({nationalId: e.target.value})} className={FIELD} />
                        </Field>
                        {staffForm.role !== 'citizen' && data?.branding?.centerLocation ? (
                          <div className="sm:col-span-2">
                            <div className="mb-1 flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300">
                              <label htmlFor="admin-staff-branch-location">Branch location</label>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                <Lock className="h-3 w-3" aria-hidden />
                                <span>Auto-filled</span>
                              </span>
                            </div>
                            <input
                              id="admin-staff-branch-location"
                              type="text"
                              readOnly
                              value={data.branding.centerLocation}
                              className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-sm font-medium text-neutral-700 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                            />
                          </div>
                        ) : staffForm.role === 'citizen' ? (
                          <Field label="County / residence" className="sm:col-span-2">
                            <KenyaLocationPicker
                              compact
                              value={staffForm.location}
                              required
                              showGpsButton={false}
                              idPrefix="admin-staff-citizen-location"
                              onChange={(next) => {
                                staffLocationTouchedRef.current = true;
                                editStaff({location: next.location});
                              }}
                            />
                          </Field>
                        ) : (
                          <Field label="County / branch location (optional)" className="sm:col-span-2">
                            <Input
                              placeholder="e.g. Nairobi, Mombasa, Nakuru"
                              value={staffForm.location}
                              onChange={(e) => {
                                staffLocationTouchedRef.current = true;
                                editStaff({location: e.target.value});
                              }}
                              className={FIELD}
                            />
                          </Field>
                        )}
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
                        <Field label="Quick-login passcode (optional)" hint="4–12 letters or digits for fast sign-in." className="sm:col-span-2">
                          <Input type="password" minLength={4} maxLength={12} autoComplete="off" placeholder="e.g. 2580" value={staffForm.passcode} onChange={(e) => editStaff({passcode: e.target.value})} className={`${FIELD} font-mono`} />
                        </Field>
                      </div>

                      {isAdminAccount && staffForm.role === 'manager' && (
                        <div className="space-y-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-semibold text-black dark:text-white">
                                Manager rights
                              </h3>
                              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                                Choose a quick profile or toggle individual capabilities.
                              </p>
                            </div>
                            <span className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                              {countGrantedRights(staffForm.permissions)} of {MANAGER_PERMISSION_ITEMS.length} enabled
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {MANAGER_PERMISSION_PRESETS.map((preset) => {
                              const active = permissionsMatchPreset(
                                staffForm.permissions,
                                preset.permissions,
                              );
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    editStaff({permissions: {...preset.permissions}})
                                  }
                                  className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${FOCUS_RING} ${
                                    active
                                      ? 'border-red-600 bg-red-600 text-white'
                                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            {MANAGER_PERMISSION_ITEMS.map((item) => {
                              const checked = Boolean(staffForm.permissions[item.key]);
                              return (
                                <label
                                  key={item.key}
                                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition ${
                                    checked
                                      ? 'border-red-300 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/20'
                                      : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-700'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      editStaff({
                                        permissions: {
                                          ...staffForm.permissions,
                                          [item.key]: e.target.checked,
                                        },
                                      })
                                    }
                                    className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                                  />
                                  <span className="min-w-0">
                                    <span className="block font-semibold text-black dark:text-white">
                                      {item.label}
                                    </span>
                                    <span className="mt-0.5 block text-neutral-600 dark:text-neutral-400">
                                      {item.description}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setStaffForm(EMPTY_STAFF);
                            setShowStaffForm(false);
                          }}
                        >
                          Cancel
                        </Button>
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
                    canManageUsers && (
                      <button
                        type="button"
                        aria-expanded={showStaffForm}
                        onClick={() => {
                          if (showStaffForm) {
                            setShowStaffForm(false);
                          } else {
                            openStaffFormPanel();
                          }
                        }}
                        className={showStaffForm ? ROW_NEUTRAL : `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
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
                      <div className="overflow-x-auto border-t border-neutral-200 dark:border-neutral-800">
                        <table className="w-full min-w-[780px] border-collapse text-left">
                          <thead>
                            <tr className="border-b border-neutral-200 dark:border-neutral-800">
                              <th className={TH}>User</th>
                              <th className={TH}>ID &amp; location</th>
                              <th className={TH}>Role &amp; rights</th>
                              <th className={TH}>Department</th>
                              <th className={TH}>Status</th>
                              {canManageUsers && <th className={`${TH} text-right`}>Actions</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                            {visibleUsers.map((u) => {
                              const isTargetPrimaryAdmin = Boolean(u.isPrimaryAdmin);
                              const isSelf = u.id === user.id;
                              const requiresFullAdmin =
                                u.role === 'admin' || u.role === 'manager';
                              const isProtected =
                                isTargetPrimaryAdmin ||
                                isSelf ||
                                (!isAdminAccount && requiresFullAdmin);
                              const canEditRow = canManageUsers && !isProtected;
                              const key = `user-${u.id}`;
                              const disabled = isBusy(key) || !isOnline;
                              const nextRole = pendingRole?.userId === u.id ? pendingRole.role : null;
                              const currentDept = approvedDepts.find((d) => d.id === u.departmentId);
                              const targetDept = currentDept ?? approvedDepts[0];
                              const revealed = revealedUserIds.has(u.id);
                              const managerSummary =
                                u.role === 'manager'
                                  ? formatManagerRightsSummary(u.role, u.permissions)
                                  : null;
                              const menuOpen = userMenu?.target.id === u.id;

                              return (
                                <tr
                                  key={u.id}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    setDeskMenu(null);
                                    setUserMenu({
                                      target: u,
                                      x: e.clientX,
                                      y: e.clientY,
                                      viaButton: false,
                                    });
                                  }}
                                  className={`align-top transition ${
                                    menuOpen
                                      ? 'bg-neutral-100/80 dark:bg-neutral-900/80'
                                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                                  }`}
                                >
                                  <td className="px-4 py-3">
                                    <div className="flex items-start gap-2.5">
                                      <UserAvatar name={u.name} color={u.avatarColor} src={u.avatarUrl} size="xs" />
                                      <div className="min-w-0 text-xs">
                                        <div className="flex items-center gap-1.5 font-semibold">
                                          <span>{u.name}</span>
                                          <button
                                            type="button"
                                            onClick={() => toggleRevealUser(u.id)}
                                            aria-label={revealed ? `Hide ${u.name} details` : `Reveal ${u.name} details`}
                                            title={revealed ? 'Hide contact details' : 'Reveal contact details'}
                                            className={`inline-flex h-5 w-5 items-center justify-center rounded text-neutral-400 transition hover:bg-neutral-200 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                                          >
                                            {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                          </button>
                                        </div>
                                        <div className="text-neutral-600 dark:text-neutral-400">
                                          {revealed ? u.email : maskValue(u.email, 'email')}
                                        </div>
                                        {u.phone && (
                                          <div className="text-neutral-500 dark:text-neutral-400">
                                            {revealed ? u.phone : maskValue(u.phone, 'phone')}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                                    <div className="font-mono">
                                      {u.nationalId
                                        ? revealed
                                          ? u.nationalId
                                          : maskValue(u.nationalId, 'id')
                                        : '—'}
                                    </div>
                                    {u.nationalIdStatus && u.nationalIdStatus !== 'unverified' && (
                                      <div
                                        className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold ${
                                          u.nationalIdStatus === 'verified'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : u.nationalIdStatus === 'pending_review'
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-red-700 dark:text-red-400'
                                        }`}
                                      >
                                        {u.nationalIdStatus === 'verified'
                                          ? 'ID verified'
                                          : u.nationalIdStatus === 'pending_review'
                                            ? 'ID pending review'
                                            : 'ID rejected'}
                                      </div>
                                    )}
                                    {u.location && (
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
                                        <span>{u.location}</span>
                                        <LocationSourceBadge source={u.locationSource} compact />
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-xs">
                                    {!canEditRow ? (
                                      <div>
                                        <span className="font-medium text-black dark:text-white">
                                          {isTargetPrimaryAdmin
                                            ? 'Primary administrator'
                                            : ROLE_LABELS[u.role] || u.role}
                                        </span>
                                        {managerSummary && (
                                          <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                            {managerSummary}
                                          </div>
                                        )}
                                      </div>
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
                                          {isAdminAccount && (
                                            <option value="manager">Centre manager</option>
                                          )}
                                          {isAdminAccount && (
                                            <option value="admin">Administrator</option>
                                          )}
                                        </Select>
                                        {managerSummary && !nextRole && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void navigate({
                                                to: '/admin/users/$userId/edit',
                                                params: {userId: String(u.id)},
                                              })
                                            }
                                            className="block text-left text-[11px] font-medium text-red-600 hover:underline dark:text-red-400"
                                          >
                                            {managerSummary} · Configure
                                          </button>
                                        )}
                                        {nextRole && (
                                          <div className="space-y-1.5">
                                            {nextRole === 'department' && targetDept && (
                                              <p className="text-neutral-600 dark:text-neutral-400">
                                                Assigns to {targetDept.name}
                                              </p>
                                            )}
                                            {nextRole === 'manager' && (
                                              <p className="text-neutral-600 dark:text-neutral-400">
                                                Opens manager access; use Edit to adjust rights
                                              </p>
                                            )}
                                            {nextRole === 'admin' && (
                                              <p className="text-red-700 dark:text-red-400">
                                                Grants full administrator access
                                              </p>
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
                                                      await refreshAll();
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
                                  <td className="px-4 py-3 text-xs text-neutral-700 dark:text-neutral-300">
                                    {u.role !== 'department' ? (
                                      <span className="text-neutral-500 dark:text-neutral-400">
                                        {u.role === 'citizen' ? 'Public + private inquiries' : 'All rooms'}
                                      </span>
                                    ) : canEditRow ? (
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
                                              await refreshAll();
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
                                    <StatusText blocked={u.isBlocked} locked={u.isLocked} />
                                  </td>
                                  {canManageUsers && (
                                    <td className="px-4 py-3 text-right">
                                      {isProtected ? (
                                        <span className="text-xs text-neutral-400">
                                          {isTargetPrimaryAdmin
                                            ? 'Primary admin'
                                            : isSelf
                                              ? 'You'
                                              : 'Admin only'}
                                        </span>
                                      ) : (
                                        <AdminMenuChevronTrigger
                                          open={menuOpen}
                                          disabled={disabled}
                                          ariaLabel={`Actions for ${u.name}`}
                                          onTriggerClick={(e) => {
                                            e.stopPropagation();
                                            setDeskMenu(null);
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
                {canSendBroadcasts && (() => {
                  const generalChatroom = (data?.customChatrooms || []).find((r) => r.isGeneral);
                  return (
                  <Section
                    title="New announcement"
                    description={
                      generalChatroom
                        ? 'Posts to #general and sends push or email notifications.'
                        : 'Sends push or email notifications. Create #general under Chatrooms to post announcements in-app.'
                    }
                    className="lg:col-span-5"
                  >
                    <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-4 pt-5">
                      {!generalChatroom && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-500 pl-3 text-xs text-neutral-700 dark:text-neutral-300">
                          <span>
                            No <strong className="text-black dark:text-white">#general</strong> room
                            exists yet.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void navigate({
                                to: '/admin/chatrooms',
                                search: {create: 'general'},
                              })
                            }
                            className="font-semibold text-red-600 hover:underline dark:text-red-400"
                          >
                            Create #general &rarr;
                          </button>
                        </div>
                      )}
                      <Field label="Title">
                        <Input required value={broadcast.title} onChange={(e) => editBroadcast({title: e.target.value})} className={FIELD} />
                      </Field>
                      <Field label="Message">
                        <Textarea rows={5} required value={broadcast.content} onChange={(e) => editBroadcast({content: e.target.value})} placeholder="Service update, branch hours or official notice" className={FIELD} />
                      </Field>
                      <div className="space-y-1">
                        <label
                          className={`flex items-center gap-2 text-sm ${
                            emailSupported
                              ? 'text-neutral-700 dark:text-neutral-300'
                              : 'cursor-not-allowed text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!emailSupported}
                            checked={emailSupported && broadcast.sendEmail}
                            onChange={(e) => editBroadcast({sendEmail: e.target.checked})}
                            className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>Also send by email</span>
                        </label>
                        {!emailSupported && (
                          <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            Email delivery is off because SMTP is not configured in Settings.
                          </p>
                        )}
                      </div>

                      {confirmBroadcast && (
                        <p role="alert" className="border-l-2 border-amber-500 pl-3 text-xs text-amber-950 dark:text-amber-300">
                          This goes out to users immediately
                          {emailSupported && broadcast.sendEmail ? ', including by email' : ''}. Send it?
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
                  );
                })()}

                <Section title="Email log" className={canSendBroadcasts ? 'lg:col-span-7' : 'lg:col-span-12'}>
                  {loadingOr(
                    (data?.emailLogs || []).length === 0 ? (
                      <EmptyState>No emails sent yet.</EmptyState>
                    ) : (
                      <ul className="max-h-[520px] divide-y divide-neutral-200 overflow-y-auto dark:divide-neutral-800">
                        {(data?.emailLogs || []).map((log) => (
                          <li key={log.id} className="py-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <span className="min-w-0 truncate text-sm font-semibold">{log.subject}</span>
                              <span className="whitespace-nowrap text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="break-all">To: {log.recipientEmail}</span>
                              <span
                                className={`font-semibold ${
                                  /fail|error|bounce|reject/i.test(log.status)
                                    ? 'text-red-600 dark:text-red-400'
                                    : /sent|deliver/i.test(log.status)
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-neutral-700 dark:text-neutral-300'
                                }`}
                              >
                                {log.status}
                              </span>
                              {log.previewUrl && (
                                <a href={log.previewUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-red-600 hover:underline dark:text-red-400">
                                  <span>Preview</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">{log.bodyPreview}</p>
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
                    <p className="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Print this for the entrance. Citizens scan the QR code to join Huduma Hub at{' '}
                      <span className="font-semibold text-black dark:text-white">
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
                        className="divide-y divide-neutral-200 dark:divide-neutral-800"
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
                                <div className="text-xs text-neutral-600 dark:text-neutral-400">
                                  {dept.shortCode}
                                  {dept.counterNumber
                                    ? ` · Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                                    : ''}
                                </div>
                                <p className="mt-1 line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">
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
                      <fieldset disabled={!canManageSettings}>
                        <legend className="sr-only">Sign-up mode</legend>
                        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                          {SIGNUP_OPTIONS.map((option) => {
                            const selected = policy.mode === option.value;
                            return (
                              <label
                                key={option.value}
                                className={`flex items-start gap-3 py-3.5 ${canManageSettings ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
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
                                      <span className="ml-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">Current</span>
                                    )}
                                  </span>
                                  <span className="mt-0.5 block text-xs text-neutral-600 dark:text-neutral-400">{option.desc}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {canManageSettings && policy.mode === 'restricted' && (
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

                      {canManageSettings && (
                        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                          {policyDirty && (
                            <>
                              <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Unsaved changes</span>
                              <Button type="button" variant="outline" onClick={() => setPolicyDraft(null)}>
                                Discard
                              </Button>
                            </>
                          )}
                          <Button type="submit" disabled={!policyDirty || isBusy('policy') || !isOnline}>
                            {isBusy('policy') ? 'Saving…' : 'Save policy'}
                          </Button>
                        </div>
                      )}
                    </form>,
                  )}
                </Section>

                <Section
                  title="Chat media upload limit"
                  description="Maximum combined size for photos, videos, voice notes, and documents in a single message. Default is 5 MB."
                >
                  {loadingOr(
                    <form onSubmit={(e) => void handleSaveMediaLimit(e)} className="space-y-4 pt-5">
                      <fieldset disabled={!canManageSettings} className="flex flex-wrap items-end gap-3">
                        <Field
                          label="Maximum total per message (MB)"
                          hint="Whole number between 1 and 100 MB. Applies to up to 10 attachments per message."
                          className="min-w-[240px] flex-1 max-w-sm"
                        >
                          <div className="flex items-center gap-2">
                            <Input
                              type="number"
                              min={1}
                              max={100}
                              step={1}
                              required
                              value={mediaLimitInput}
                              onChange={(e) => setMediaLimitDraft(e.target.value)}
                              className={`${FIELD} font-mono tabular-nums`}
                            />
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                              MB
                            </span>
                          </div>
                        </Field>
                        {canManageSettings && parsedMediaLimitMb !== 5 && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setMediaLimitDraft('5')}
                          >
                            Reset to 5 MB default
                          </Button>
                        )}
                      </fieldset>

                      {canManageSettings && (
                        <div className="flex flex-wrap items-center justify-end gap-3">
                          {mediaLimitDirty && (
                            <>
                              <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Unsaved changes</span>
                              <Button type="button" variant="outline" onClick={() => setMediaLimitDraft(null)}>
                                Discard
                              </Button>
                            </>
                          )}
                          <Button
                            type="submit"
                            disabled={!mediaLimitDirty || !mediaLimitValid || isBusy('media-limit') || !isOnline}
                          >
                            {isBusy('media-limit') ? 'Saving…' : 'Save upload limit'}
                          </Button>
                        </div>
                      )}
                    </form>,
                  )}
                </Section>

                {canManageSettings && (
                  <Section
                    title="Centre public profile"
                    description="Shown on the centre page and #general chatroom."
                    actions={
                      <Link to="/centre" className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400">
                        <span>Open centre page</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    }
                  >
                    {loadingOr(
                      <div className="space-y-6 pt-5">
                        {/* Huduma Centre emblem (powers #general chatroom and centre page) */}
                        <div className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
                          <div className="flex flex-wrap items-center gap-4">
                            <input
                              ref={centreLogoInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,.png,.jpg,.jpeg,.webp,.svg,.ico"
                              onChange={(e) => {
                                const chosen = e.target.files?.[0];
                                e.target.value = '';
                                void handleUploadCentreLogo(chosen);
                              }}
                              className="sr-only"
                              aria-label="Upload Huduma Centre emblem"
                            />
                            <button
                              type="button"
                              disabled={isBusy('centre-logo') || !isOnline}
                              onClick={() => centreLogoInputRef.current?.click()}
                              onDragEnter={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!isBusy('centre-logo') && isOnline) setCentreEmblemDragging(true);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!isBusy('centre-logo') && isOnline && !centreEmblemDragging) {
                                  setCentreEmblemDragging(true);
                                }
                              }}
                              onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                  setCentreEmblemDragging(false);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setCentreEmblemDragging(false);
                                if (isBusy('centre-logo') || !isOnline) return;
                                void handleUploadCentreLogo(e.dataTransfer.files?.[0]);
                              }}
                              aria-label={
                                data?.branding?.logoUrl
                                  ? 'Change Huduma Centre emblem (click or drop an image)'
                                  : 'Upload Huduma Centre emblem (click or drop an image)'
                              }
                              className={`group relative rounded-2xl transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/40 disabled:cursor-not-allowed disabled:opacity-60 ${
                                centreEmblemDragging
                                  ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-white dark:ring-offset-neutral-950'
                                  : ''
                              }`}
                            >
                              <CentreLogo
                                logoUrl={data?.branding?.logoUrl}
                                centerName={profile.centerName}
                                size="lg"
                                framed
                              />
                              <span
                                aria-hidden
                                className={`absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 text-white transition ${
                                  isBusy('centre-logo') || centreEmblemDragging
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                <Camera className="h-4 w-4" />
                              </span>
                              <span
                                aria-hidden
                                className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-xs transition group-hover:border-red-500 group-hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:group-hover:border-red-500 dark:group-hover:text-red-400"
                              >
                                <Camera className="h-2.5 w-2.5" />
                              </span>
                            </button>

                            <div className="min-w-0 flex-1 basis-52">
                              <div className="text-sm font-semibold text-black dark:text-white">
                                Huduma Centre emblem
                              </div>
                              <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                                Displayed on the public centre page, #general chatroom, and centre QR posters.
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                                <span>
                                  {isBusy('centre-logo')
                                    ? 'Uploading emblem…'
                                    : 'Click or drop an image on the emblem to update'}
                                </span>
                                {data?.branding?.logoUrl && (
                                  <button
                                    type="button"
                                    disabled={isBusy('centre-logo') || !isOnline}
                                    onClick={() => void handleRemoveCentreLogo()}
                                    className="font-medium text-neutral-600 underline decoration-neutral-300 underline-offset-2 hover:text-red-600 disabled:opacity-50 dark:text-neutral-400 dark:decoration-neutral-700 dark:hover:text-red-400"
                                  >
                                    Remove emblem
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        <form onSubmit={(e) => void handleSaveProfile(e)}>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Centre name">
                              <Input required value={profile.centerName} onChange={(e) => editProfile({centerName: e.target.value})} className={FIELD} />
                            </Field>
                            <div className="min-w-0">
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <span className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                                  Centre location
                                </span>
                                {locationLocked && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                    <Lock className="h-3 w-3" />
                                    <span>Locked</span>
                                  </span>
                                )}
                              </div>
                              {locationLocked ? (
                                <>
                                  <Input
                                    readOnly
                                    value={profile.centerLocation}
                                    className={`${FIELD} cursor-not-allowed bg-neutral-50 text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300`}
                                  />
                                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                                    Locked after initial setup — branch location cannot be changed.
                                  </p>
                                </>
                              ) : (
                                <HudumaCentreSelect
                                  compact
                                  required
                                  value={profile.centerLocation}
                                  onChange={(value: string) => editProfile({centerLocation: value})}
                                  placeholder="Search and select a Huduma Centre"
                                />
                              )}
                            </div>
                            <Field label="Support email">
                              <Input type="email" value={profile.supportEmail} onChange={(e) => editProfile({supportEmail: e.target.value})} className={FIELD} />
                            </Field>
                            <Field label="Support phone">
                              <Input type="tel" placeholder="+254 700 000 000 or 1919" value={profile.supportPhone} onChange={(e) => editProfile({supportPhone: e.target.value})} className={FIELD} />
                            </Field>
                            <Field label="Service hours" className="sm:col-span-2">
                              <Input value={profile.serviceHours} onChange={(e) => editProfile({serviceHours: e.target.value})} className={FIELD} />
                            </Field>
                            <div className="min-w-0 sm:col-span-2">
                              <div className="mb-1.5 flex items-center justify-between gap-2">
                                <label
                                  htmlFor="admin-centre-description-input"
                                  className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
                                >
                                  Public description
                                </label>
                                <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                                  {profile.centerDescription.length}/400
                                </span>
                              </div>
                              <Textarea
                                id="admin-centre-description-input"
                                rows={3}
                                maxLength={400}
                                value={profile.centerDescription}
                                onChange={(e) => editProfile({centerDescription: e.target.value})}
                                placeholder={`Describe ${profile.centerName.trim() || 'your Huduma Centre'}, key citizen services, and reception support for visitors.`}
                                className="font-sans leading-relaxed"
                              />
                              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                                Displayed on the public Huduma Centre directory page, QR posters, and search link previews.
                              </p>
                            </div>
                          </div>
                          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                            {profileDirty && (
                              <>
                                <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Unsaved changes</span>
                                <Button type="button" variant="outline" onClick={() => setProfileDraft(null)}>
                                  Discard
                                </Button>
                              </>
                            )}
                            <Button type="submit" disabled={!profileDirty || isBusy('profile') || !isOnline}>
                              {isBusy('profile') ? 'Saving…' : 'Save details'}
                            </Button>
                          </div>
                        </form>
                      </div>,
                    )}
                  </Section>
                )}

                {canManageSettings && savedConfig && (
                  <Section
                    title="National ID verification policy"
                    description="Control whether new registrants must capture or upload a front National ID photo during registration."
                    actions={
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          mandatoryNationalIdValue
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                        }`}
                      >
                        <CreditCard className="h-3 w-3" aria-hidden />
                        <span>{mandatoryNationalIdValue ? 'Mandatory photo' : 'Optional photo'}</span>
                      </span>
                    }
                  >
                    <form onSubmit={(e) => void handleSaveNationalIdPolicy(e)} className="space-y-4 pt-5">
                      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                        <input
                          type="checkbox"
                          checked={mandatoryNationalIdValue}
                          onChange={(e) => setNationalIdPolicyDraft(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                        />
                        <span className="min-w-0">
                          <span className="block font-semibold text-black dark:text-white">
                            Require front National ID photo capture during registration
                          </span>
                          <span className="mt-0.5 block leading-relaxed text-neutral-600 dark:text-neutral-400">
                            When enabled, registrants must capture or upload a clear photo of their front National ID card during citizen and department officer signup. The ID number is read from the card and locked against manual edits unless retaken or removed.
                          </span>
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center justify-end gap-3">
                        {nationalIdPolicyDirty && (
                          <>
                            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                              Unsaved policy change
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setNationalIdPolicyDraft(null)}
                            >
                              Discard
                            </Button>
                          </>
                        )}
                        <Button
                          type="submit"
                          disabled={!nationalIdPolicyDirty || isBusy('national-id-policy') || !isOnline}
                        >
                          {isBusy('national-id-policy') ? 'Saving…' : 'Save ID policy'}
                        </Button>
                      </div>
                    </form>
                  </Section>
                )}

                {canManageSettings && configForm && (
                  <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-10">
                    {/* 1. Theme & Appearance */}
                    <Section
                      title="Theme & appearance"
                      description="Choose the default colour theme or lock a single theme across the platform."
                      actions={
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
                          <Palette className="h-3.5 w-3.5 text-red-600" aria-hidden />
                          <span>{configForm.themeForced ? 'Forced globally' : 'User selectable'}</span>
                        </span>
                      }
                    >
                      <div className="space-y-4 pt-5">
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Platform theme mode">
                          {(
                            [
                              {value: 'light', label: 'Light'},
                              {value: 'dark', label: 'Dark'},
                              {value: 'system', label: 'System'},
                            ] as ReadonlyArray<{value: ThemeMode; label: string}>
                          ).map((opt) => {
                            const active = configForm.themeMode === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => editConfig({themeMode: opt.value})}
                                className={`rounded-md border px-3.5 py-2 text-xs font-semibold transition ${FOCUS_RING} ${
                                  active
                                    ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
                                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                          <input
                            type="checkbox"
                            checked={configForm.themeForced}
                            onChange={(e) => editConfig({themeForced: e.target.checked})}
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>
                            <span className="block font-medium text-black dark:text-white">
                              Force this theme for all users
                            </span>
                            <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                              When unchecked, citizens and officers can switch between Light, Dark, and System independently.
                            </span>
                          </span>
                        </label>
                      </div>
                    </Section>

                    {/* 2. Email / SMTP Delivery */}
                    <Section
                      title="Email & SMTP delivery"
                      description="Configure outgoing SMTP mail for password resets, broadcasts, and alerts. Leave off to disable email sending."
                      actions={
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            configForm.emailSupported
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          <Mail className="h-3 w-3" aria-hidden />
                          <span>{configForm.emailSupported ? 'SMTP ready' : 'Not configured'}</span>
                        </span>
                      }
                    >
                      <div className="space-y-4 pt-5">
                        <label className="flex items-center gap-2.5 text-sm font-medium text-black dark:text-white">
                          <input
                            type="checkbox"
                            checked={configForm.emailEnabled}
                            onChange={(e) => editConfig({emailEnabled: e.target.checked})}
                            className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>Enable email delivery</span>
                        </label>

                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          <Field label="SMTP host">
                            <Input
                              value={configForm.smtpHost}
                              onChange={(e) => editConfig({smtpHost: e.target.value})}
                              placeholder="smtp.example.go.ke"
                              className={FIELD}
                            />
                          </Field>
                          <Field label="SMTP port">
                            <Input
                              type="number"
                              min={1}
                              max={65535}
                              value={configForm.smtpPort}
                              onChange={(e) => editConfig({smtpPort: e.target.value})}
                              placeholder="587"
                              className={FIELD}
                            />
                          </Field>
                          <Field label="From address">
                            <Input
                              type="email"
                              value={configForm.smtpFrom}
                              onChange={(e) => editConfig({smtpFrom: e.target.value})}
                              placeholder="noreply@huduma.go.ke"
                              className={FIELD}
                            />
                          </Field>
                          <Field label="SMTP username">
                            <Input
                              autoComplete="off"
                              value={configForm.smtpUser}
                              onChange={(e) => editConfig({smtpUser: e.target.value})}
                              placeholder="Optional auth user"
                              className={FIELD}
                            />
                          </Field>
                          <Field label="SMTP password" className="sm:col-span-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                type="password"
                                autoComplete="new-password"
                                value={configDraft?.smtpPass ?? ''}
                                onChange={(e) => editConfig({smtpPass: e.target.value, clearSmtpPass: false})}
                                placeholder={
                                  configForm.hasSmtpPassword && !configDraft?.clearSmtpPass
                                    ? 'Password saved — leave blank to keep'
                                    : 'Enter SMTP password'
                                }
                                className={`${FIELD} min-w-[200px] flex-1`}
                              />
                              {configForm.hasSmtpPassword && !configDraft?.clearSmtpPass && (
                                <button
                                  type="button"
                                  onClick={() => editConfig({smtpPass: '', clearSmtpPass: true})}
                                  className={ROW_DANGER}
                                >
                                  Clear saved
                                </button>
                              )}
                            </div>
                          </Field>
                        </div>

                        <label className="flex items-center gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                          <input
                            type="checkbox"
                            checked={configForm.smtpSecure}
                            onChange={(e) => editConfig({smtpSecure: e.target.checked})}
                            className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>Use TLS / SSL immediately (typically port 465)</span>
                        </label>
                      </div>
                    </Section>

                    {/* 3. Browser Alerts */}
                    <Section
                      title="Browser notifications"
                      description="Send instant browser alerts for new desk messages and announcements."
                      actions={
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            configForm.webpushSupported
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          <Bell className="h-3 w-3" aria-hidden />
                          <span>{configForm.webpushSupported ? 'Alerts ready' : 'Off'}</span>
                        </span>
                      }
                    >
                      <div className="space-y-4 pt-5">
                        <label className="flex items-center gap-2.5 text-sm font-medium text-black dark:text-white">
                          <input
                            type="checkbox"
                            checked={configForm.webpushEnabled}
                            onChange={(e) => editConfig({webpushEnabled: e.target.checked})}
                            className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>Enable browser notifications</span>
                        </label>

                        <Field
                          label="Notification contact (mailto: or https://)"
                          hint="Required for browser alerts. Server notification keys are created and saved automatically."
                        >
                          <Input
                            value={configForm.vapidSubject}
                            onChange={(e) => editConfig({vapidSubject: e.target.value})}
                            placeholder="mailto:admin@hudumacentre.go.ke"
                            className={`${FIELD} max-w-lg`}
                          />
                        </Field>

                        {configForm.webpushSupported ? (
                          <p className="flex items-start gap-2 border-l-2 border-emerald-500 pl-3 text-xs text-emerald-800 dark:text-emerald-300">
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              Browser notifications are active and set up automatically on the server.
                            </span>
                          </p>
                        ) : (
                          <p className="flex items-start gap-2 border-l-2 border-neutral-300 pl-3 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                            <span>
                              Turn on browser notifications above, enter a <code className="font-mono">mailto:</code> or{' '}
                              <code className="font-mono">https://</code> contact, and save settings. Everything else is configured automatically.
                            </span>
                          </p>
                        )}
                      </div>
                    </Section>

                    {/* 4. Face Verification Mode */}
                    <Section
                      title="Face verification mode"
                      description="Choose whether live face checks are verified automatically in real time or queued for manual officer and admin review."
                      actions={
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            (configForm.faceVerificationMode ?? 'auto') === 'auto'
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          <ScanFace className="h-3 w-3" aria-hidden />
                          <span>
                            {(configForm.faceVerificationMode ?? 'auto') === 'auto'
                              ? 'Automated'
                              : 'Manual review'}
                          </span>
                        </span>
                      }
                    >
                      <div className="space-y-3 pt-5">
                        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Face verification mode">
                          {(
                            [
                              {
                                value: 'auto',
                                label: 'Automated (Recommended)',
                                detail:
                                  'Matches live face photos directly on our server without sending anything to external services.',
                              },
                              {
                                value: 'manual',
                                label: 'Manual review',
                                detail:
                                  'Records live captures and queues every verification check for desk officer or admin visual confirmation.',
                              },
                            ] as ReadonlyArray<{value: FaceVerificationMode; label: string; detail: string}>
                          ).map((opt) => {
                            const active = (configForm.faceVerificationMode ?? 'auto') === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => editConfig({faceVerificationMode: opt.value})}
                                className={`rounded-lg border p-3.5 text-left transition ${FOCUS_RING} ${
                                  active
                                    ? 'border-black bg-neutral-50 dark:border-white dark:bg-neutral-900'
                                    : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-black dark:text-white">
                                    {opt.label}
                                  </span>
                                  {active && (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                  )}
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                                  {opt.detail}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                          <input
                            type="checkbox"
                            checked={configForm.faceAuthEnabled !== false}
                            onChange={(e) => editConfig({faceAuthEnabled: e.target.checked})}
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span className="min-w-0">
                            <span className="block font-semibold text-black dark:text-white">
                              Allow face verification for sign-in, unlocking, recovery &amp; device linking
                            </span>
                            <span className="mt-0.5 block leading-relaxed text-neutral-600 dark:text-neutral-400">
                              When enabled, users who enrolled a face reference photo can use live face verification on the login screen to sign in, unlock locked accounts, recover passwords, and approve single-device sign-in switches.
                            </span>
                          </span>
                        </label>
                      </div>
                    </Section>

                    {/* 5. Kenya Data Protection Act Compliance & DPO */}
                    <Section
                      title="Data protection & Kenya DPA governance"
                      description="Publish your designated Data Protection Officer (DPO) contact and ODPC registration details on the public Privacy Policy and data exports."
                      actions={
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
                          <Scale className="h-3.5 w-3.5 text-red-600" aria-hidden />
                          <span>Kenya DPA 2019</span>
                        </span>
                      }
                    >
                      <div className="grid gap-4 pt-5 sm:grid-cols-2">
                        <Field label="Data Protection Officer (DPO) name">
                          <Input
                            value={configForm.dpoName || ''}
                            onChange={(e) => editConfig({dpoName: e.target.value})}
                            placeholder="e.g. Jane Wanjiku (Centre DPO)"
                            className={FIELD}
                          />
                        </Field>
                        <Field label="DPO official email">
                          <Input
                            type="email"
                            value={configForm.dpoEmail || ''}
                            onChange={(e) => editConfig({dpoEmail: e.target.value})}
                            placeholder="dpo@hudumacentre.go.ke"
                            className={FIELD}
                          />
                        </Field>
                        <Field label="DPO contact phone">
                          <Input
                            type="tel"
                            value={configForm.dpoPhone || ''}
                            onChange={(e) => editConfig({dpoPhone: e.target.value})}
                            placeholder="+254 700 000 000 or 1919"
                            className={FIELD}
                          />
                        </Field>
                        <Field label="ODPC registration number (optional)">
                          <Input
                            value={configForm.odpcRegistrationNumber || ''}
                            onChange={(e) => editConfig({odpcRegistrationNumber: e.target.value})}
                            placeholder="e.g. ODPC-DC-00000"
                            className={FIELD}
                          />
                        </Field>
                      </div>
                    </Section>

                    {/* 6. Contact Developer */}
                    <Section
                      title="Contact developer"
                      description="Reach the Huduma Hub developer directly for technical support, custom deployments, bug reports, or feature requests."
                    >
                      <div className="pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-neutral-200 bg-neutral-50/70 px-4 py-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                          <div>
                            <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                              Developer email
                            </div>
                            <div className="mt-1 font-mono text-sm font-semibold text-black dark:text-white">
                              {developerEmail}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                void navigator.clipboard
                                  .writeText(developerEmail)
                                  .then(() => toast.success('Developer email copied.'))
                                  .catch(() => toast.info(developerEmail));
                              }}
                            >
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy email</span>
                            </Button>
                            <a href={`mailto:${developerEmail}`}>
                              <Button type="button" size="sm">
                                <Mail className="h-3.5 w-3.5" />
                                <span>Email developer</span>
                              </Button>
                            </a>
                          </div>
                        </div>
                      </div>
                    </Section>

                    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                      {configDirty && (
                        <>
                          <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            Unsaved platform settings
                          </span>
                          <Button type="button" variant="outline" onClick={() => setConfigDraft(null)}>
                            Discard
                          </Button>
                        </>
                      )}
                      <Button type="submit" disabled={!configDirty || isBusy('admin-config') || !isOnline}>
                        {isBusy('admin-config') ? 'Saving…' : 'Save platform settings'}
                      </Button>
                    </div>
                  </form>
                )}

                {(canManageUsers || canManageSettings) && (
                  <Section
                    title="Privacy & security audit trail"
                    description="Immutable compliance log recording ID/portrait views by staff, consent events, data exports, account locks, and permanent erasures."
                    actions={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={complianceAuditQuery.isFetching || !isOnline}
                        onClick={() => void complianceAuditQuery.refetch()}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${complianceAuditQuery.isFetching ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </Button>
                    }
                  >
                    <div className="pt-4">
                      {complianceAuditQuery.isLoading ? (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Loading compliance audit log…
                        </p>
                      ) : (complianceAuditQuery.data?.logs || []).length === 0 ? (
                        <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                          No compliance events logged yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                          {(complianceAuditQuery.data?.logs || []).slice(0, 30).map((entry) => (
                            <li
                              key={entry.id}
                              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                                    <History className="h-3 w-3" aria-hidden />
                                    {entry.category.replace(/_/g, ' ')}
                                  </span>
                                  <span className="font-semibold text-neutral-900 dark:text-white">
                                    {entry.action.replace(/_/g, ' ')}
                                  </span>
                                  <span className="text-neutral-500 dark:text-neutral-400">
                                    by {entry.actorName}
                                    {entry.targetName ? ` → ${entry.targetName}` : ''}
                                  </span>
                                </div>
                                <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                                  {entry.summary}
                                </p>
                              </div>
                              <div className="shrink-0 text-right tabular-nums text-neutral-500 dark:text-neutral-400">
                                <div>{formatDateTime(entry.createdAt)}</div>
                                {entry.ipAddress && (
                                  <div className="mt-0.5 font-mono text-[10px]">{entry.ipAddress}</div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </Section>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Desk row context menu (right-click or chevron-down) */}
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
                  onSelect: () => openRoom(d.slug),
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
                        onSelect: () => openDeptPoster(d.slug),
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

      {/* User row context menu (right-click or chevron-down) */}
      {userMenu && (() => {
        const target = userMenu.target;
        const isTargetPrimaryAdmin = Boolean(target.isPrimaryAdmin);
        const isSelf = target.id === user.id;
        const requiresFullAdmin = target.role === 'admin' || target.role === 'manager';
        const isProtected =
          isTargetPrimaryAdmin || isSelf || (!isAdminAccount && requiresFullAdmin);
        const canEditTarget = canManageUsers && !isProtected;
        const targetRevealed = revealedUserIds.has(target.id);
        const key = `user-${target.id}`;
        const busy = isBusy(key) || !isOnline;

        const items: AdminMenuEntry[] = [
          {id: 'hdr-user', heading: target.name},
          {
            id: 'user-reveal',
            label: targetRevealed ? 'Hide contact details' : 'Reveal contact details',
            icon: targetRevealed ? <EyeOff /> : <Eye />,
            onSelect: () => toggleRevealUser(target.id),
          },
          ...(isSelf
            ? ([
                {
                  id: 'user-self-settings',
                  label: 'Account settings',
                  icon: <Settings />,
                  onSelect: () => void navigate({to: '/settings'}),
                },
              ] satisfies AdminMenuEntry[])
            : []),
          ...(canEditTarget
            ? ([
                {id: 'sep-manage', separator: true},
                {
                  id: 'user-edit',
                  label: 'Edit details, role & rights…',
                  icon: <Pencil />,
                  disabled: busy,
                  onSelect: () =>
                    void navigate({
                      to: '/admin/users/$userId/edit',
                      params: {userId: String(target.id)},
                    }),
                },
                ...(target.isLocked
                  ? ([
                      {
                        id: 'user-unlock',
                        label: 'Unlock account',
                        icon: <ShieldCheck />,
                        disabled: busy,
                        onSelect: () =>
                          void runAction(
                            key,
                            async () => {
                              await api.updateUserRole(target.id, {unlockAccount: true});
                              await refreshAll();
                              return `${target.name} unlocked.`;
                            },
                            'Failed to unlock user account',
                            'success',
                          ),
                      },
                    ] satisfies AdminMenuEntry[])
                  : []),
                ...(target.nationalIdStatus === 'verified' ||
                target.nationalIdStatus === 'pending_review'
                  ? ([
                      {
                        id: 'user-deverify-nid',
                        label: 'De-verify National ID…',
                        icon: <CreditCard />,
                        disabled: busy,
                        onSelect: () => {
                          setDeverifyReason('');
                          setUserToDeverify({id: target.id, name: target.name});
                        },
                      },
                    ] satisfies AdminMenuEntry[])
                  : []),
                {
                  id: 'user-block',
                  label: target.isBlocked ? 'Unblock user' : 'Block user',
                  icon: target.isBlocked ? <CheckCircle2 /> : <Ban />,
                  disabled: busy,
                  onSelect: () =>
                    void runAction(
                      key,
                      async () => {
                        await api.updateUserRole(target.id, {isBlocked: !target.isBlocked});
                        await refreshAll();
                        return target.isBlocked
                          ? `${target.name} unblocked.`
                          : `${target.name} blocked and disconnected.`;
                      },
                      'Failed to update user status',
                      target.isBlocked ? 'success' : 'warning',
                    ),
                },
                {id: 'sep-danger', separator: true},
                {
                  id: 'user-delete',
                  label: 'Delete account…',
                  icon: <Trash2 />,
                  danger: true,
                  disabled: busy,
                  onSelect: () => setUserToDelete({id: target.id, name: target.name}),
                },
              ] satisfies AdminMenuEntry[])
            : []),
        ];

        return (
          <AdminContextMenu
            x={userMenu.x}
            y={userMenu.y}
            ariaLabel={`Actions for ${target.name}`}
            items={items}
            onClose={() => setUserMenu(null)}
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
                This permanently removes the service desk and its chatroom history. This cannot be
                undone.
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
                      await api.deleteDepartment(target.id);
                      await refreshAll();
                      return `Removed ${target.name}.`;
                    },
                    'Failed to remove department',
                    'info',
                  );
                  if (ok) setDeptToDelete(null);
                }}
                className={ROW_SOLID_DANGER}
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
                className={ROW_SOLID_DANGER}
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
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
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

      {/* De-verify National ID confirmation */}
      <Dialog
        open={Boolean(userToDeverify)}
        onOpenChange={(open) => {
          if (!open && !isBusy('user-deverify')) {
            setUserToDeverify(null);
            setDeverifyReason('');
          }
        }}
        maxWidthClassName="max-w-md"
      >
        {userToDeverify && (
          <>
            <DialogHeader
              onClose={() => {
                if (!isBusy('user-deverify')) {
                  setUserToDeverify(null);
                  setDeverifyReason('');
                }
              }}
            >
              <DialogTitle>De-verify {userToDeverify.name}’s National ID?</DialogTitle>
              <DialogDescription>
                This resets their National ID verification status to unverified, deletes saved ID card photos, and prompts them to verify their National ID again.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Field label="Reason (optional)" hint="Shown in the compliance audit trail.">
                <Input
                  value={deverifyReason}
                  maxLength={240}
                  onChange={(e) => setDeverifyReason(e.target.value)}
                  placeholder="e.g. Blurry card photo or document update required"
                  className={FIELD}
                />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy('user-deverify')}
                onClick={() => {
                  setUserToDeverify(null);
                  setDeverifyReason('');
                }}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isBusy('user-deverify') || !isOnline}
                onClick={() => void handleDeverifyUser()}
                className={ROW_SOLID_DANGER}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{isBusy('user-deverify') ? 'De-verifying…' : 'De-verify National ID'}</span>
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* Officer recovery codes after creating a new desk manager */}
      <Dialog
        open={Boolean(deptRecoveryNotice)}
        onOpenChange={(open) => {
          if (!open) setDeptRecoveryNotice(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {deptRecoveryNotice && (
          <>
            <DialogHeader onClose={() => setDeptRecoveryNotice(null)}>
              <DialogTitle>{deptRecoveryNotice.deptName} desk created</DialogTitle>
              <DialogDescription>
                One-time recovery codes for the new officer account ({deptRecoveryNotice.officerEmail}). Save or share securely.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
                {deptRecoveryNotice.codes.map((code) => (
                  <div key={code} className="select-all rounded bg-white px-2 py-1 text-center dark:bg-neutral-950">
                    {code}
                  </div>
                ))}
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(deptRecoveryNotice.codes.join('\n')).then(() => {
                    setCopiedDeptCodes(true);
                  });
                }}
              >
                {copiedDeptCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedDeptCodes ? 'Copied' : 'Copy codes'}</span>
              </Button>
              <Button type="button" size="sm" onClick={() => setDeptRecoveryNotice(null)}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* Unsaved Admin Settings navigation guard */}
      <Dialog
        open={navBlocker.status === 'blocked' || pendingTab !== null}
        onOpenChange={(open) => {
          if (!open) handleStayOnSettings();
        }}
        maxWidthClassName="max-w-md"
      >
        {(navBlocker.status === 'blocked' || pendingTab !== null) && (() => {
          const targetDestination =
            pendingTab !== null
              ? ADMIN_TABS.find((t) => t.id === pendingTab)?.label || 'another section'
              : navBlocker.status === 'blocked'
                ? describeRouteLabel(navBlocker.next.pathname, {
                    centreName: data?.branding?.centerName,
                    channels: data?.departments,
                  })
                : 'the clicked link';

          return (
            <>
              <DialogHeader onClose={handleStayOnSettings}>
                <DialogTitle>Save unsaved changes?</DialogTitle>
                <DialogDescription>
                  You have unsaved changes in Admin Settings. Save your changes or ignore them before continuing to {targetDestination}.
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="space-y-3">
                {unsavedSettingSections.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
                    <div className="font-semibold">Unsaved sections:</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {unsavedSettingSections.map((sectionName) => (
                        <li key={sectionName}>{sectionName}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {navGuardError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {navGuardError}
                  </div>
                )}
                {!isOnline && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    You are currently offline. Reconnect to save, or ignore your edits to continue.
                  </p>
                )}
              </DialogBody>
              <DialogFooter className="flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={navGuardSaving}
                  onClick={handleStayOnSettings}
                >
                  Stay on Settings
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={navGuardSaving}
                  onClick={handleIgnoreUnsavedAndContinue}
                >
                  Ignore &amp; continue
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={navGuardSaving || !isOnline}
                  onClick={() => void handleSaveAllDirtyAndContinue()}
                >
                  {navGuardSaving ? 'Saving…' : 'Save & continue'}
                </Button>
              </DialogFooter>
            </>
          );
        })()}
      </Dialog>
    </div>
  );
};