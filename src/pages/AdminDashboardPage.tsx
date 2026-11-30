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
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  MapPin,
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
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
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
  maskValue,
  type AdminConfig,
  type AdminOverviewData,
  type CentreEvent,
  type CustomChatroom,
  type DepartmentSignupMode,
  type EventCategory,
  type LookupUserCandidate,
  type PhoneChangeRequestItem,
  type RoomMemberItem,
  type ThemeMode,
  type UserRole,
} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {usePasswordVisibility, usePersistedInput} from '../lib/usePersistedInput.ts';

const ADMIN_TABS = [
  {id: 'communications', label: 'Messages', icon: MessageSquare},
  {id: 'departments', label: 'Desks', icon: Building2},
  {id: 'chatrooms', label: 'Chatrooms', icon: MessagesSquare},
  {id: 'events', label: 'Events', icon: CalendarDays},
  {id: 'users', label: 'Users', icon: Users},
  {id: 'broadcasts', label: 'Broadcasts', icon: Megaphone},
  {id: 'posters', label: 'Posters', icon: QrCode},
  {id: 'settings', label: 'Settings', icon: Settings},
] as const;

const EVENT_CATEGORIES: ReadonlyArray<EventCategory> = [
  'Service Clinic',
  'Outreach',
  'Town Hall',
  'Mobile Desk',
  'Announcement',
];

const ACCENT_SWATCHES = ['#DC2626', '#059669', '#0284C7', '#D97706', '#7C3AED', '#0F172A'] as const;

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
  officeLocation: '',
  counterNumber: '',
  floorWing: '',
  serviceHours: '',
  servicesOffered: '',
  rules: '',
  accentColor: '#059669',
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
  password: '',
  confirmPassword: '',
  passcode: '',
  role: 'department' as UserRole,
  departmentId: '',
};

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';
const ROW_BTN = `inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
const ROW_NEUTRAL = `${ROW_BTN} border-neutral-200 bg-white text-neutral-800 hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-500 dark:hover:text-white`;
const ROW_DANGER = `${ROW_BTN} border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50`;
const ROW_SOLID_DANGER = `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`;
const ROW_WARN = `${ROW_BTN} border-amber-300 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:bg-neutral-900 dark:text-amber-300 dark:hover:bg-amber-950/50`;
const ROW_OK = `${ROW_BTN} border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950`;
const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400';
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
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
      <div className="min-w-0">
        <h2 className="font-display text-base font-semibold text-black dark:text-white">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </section>
);

const Field: React.FC<{label: string; hint?: string; className?: string; children: React.ReactNode}> = ({
  label,
  hint,
  className = '',
  children,
}) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">{hint}</span>}
  </label>
);

const DeptStepHeader: React.FC<{
  n: string;
  title: string;
  description: React.ReactNode;
  step: 1 | 2 | 3;
  onGo?: (step: 1 | 2 | 3) => void;
}> = ({n, title, description, step, onGo}) => (
  <div>
    <div className="flex items-start justify-between gap-4">
      <h3 className="font-display text-lg font-bold text-black dark:text-white" style={{textWrap: 'balance'}}>
        <span className="text-red-600 dark:text-red-400">{n}.</span> {title}
      </h3>
      <nav aria-label="Add department progress" className="flex shrink-0 items-center gap-1.5 pt-2">
        {([1, 2, 3] as const).map((s) => (
          <button
            key={s}
            type="button"
            disabled={!onGo || s >= step}
            onClick={() => onGo?.(s)}
            aria-label={`Step ${s} of 3${onGo && s < step ? ', go back' : ''}`}
            aria-current={s === step ? 'step' : undefined}
            className={`h-2 rounded-full transition-all ${FOCUS_RING} ${
              s === step
                ? 'w-8 bg-red-600'
                : s < step
                  ? `w-4 bg-red-200 dark:bg-red-900 ${onGo ? 'cursor-pointer hover:bg-red-300 dark:hover:bg-red-800' : 'cursor-default'}`
                  : 'w-4 cursor-default bg-neutral-200 dark:bg-neutral-800'
            }`}
          />
        ))}
      </nav>
    </div>
    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{description}</p>
  </div>
);

const EmptyState: React.FC<{children: React.ReactNode}> = ({children}) => (
  <div className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">{children}</div>
);

const StatusText: React.FC<{blocked?: boolean | null}> = ({blocked}) => (
  <span
    className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
      blocked
        ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400'
        : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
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
      className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover dark:border-neutral-800"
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
  pendingPhoneCount?: number;
}> = ({value, onChange, pendingCount, pendingPhoneCount = 0}) => {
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
      className="-mx-4 flex gap-6 overflow-x-auto border-b border-neutral-200 px-4 dark:border-neutral-800 sm:mx-0 sm:px-0"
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
                ? 'border-red-600 text-black dark:text-white'
                : 'border-transparent text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white'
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
            {id === 'users' && pendingPhoneCount > 0 && (
              <span
                aria-label={`${pendingPhoneCount} pending phone change request`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
              >
                {pendingPhoneCount}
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
  const {user, isAuthLoading, isOnline, emailSupported} = useHuduma();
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
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pendingRole, setPendingRole] = useState<{userId: number; role: UserRole} | null>(null);
  const [userToDelete, setUserToDelete] = useState<{id: number; name: string} | null>(null);
  const [revealedUserIds, setRevealedUserIds] = useState<ReadonlySet<number>>(new Set());
  const [revealedPhoneRequestIds, setRevealedPhoneRequestIds] = useState<ReadonlySet<number>>(new Set());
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

  // Custom Chatrooms state
  const [showChatroomForm, setShowChatroomForm] = useState(false);
  const [editingChatroom, setEditingChatroom] = useState<CustomChatroom | null>(null);
  const [chatroomForm, setChatroomForm] = useState({
    name: '',
    shortCode: '',
    description: '',
    rules: '',
    accentColor: '#DC2626',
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

  // Centre Events state
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CentreEvent | null>(null);
  const [eventFilter, setEventFilter] = useState<'all' | 'upcoming' | 'past' | 'cancelled'>('all');
  const [eventSearch, setEventSearch] = useState('');
  const [eventForm, setEventForm] = useState({
    title: '',
    summary: '',
    category: 'Service Clinic' as EventCategory,
    location: '',
    eventDate: todayIsoDate(),
    startTime: '09:00',
    endTime: '15:00',
    isAllDay: false,
    requirements: '',
    accentColor: '#DC2626',
    capacity: '',
    linkedChannelId: '',
    isPublished: true,
    announceInGeneral: false,
  });
  const [eventCoverFile, setEventCoverFile] = useState<File | null>(null);
  const [eventCoverPreview, setEventCoverPreview] = useState<string | null>(null);
  const [eventRemoveCover, setEventRemoveCover] = useState(false);
  const [eventFormError, setEventFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventCoverFile) {
      setEventCoverPreview(null);
      return;
    }
    const url = URL.createObjectURL(eventCoverFile);
    setEventCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [eventCoverFile]);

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

  const adminConfigQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(user && isPrimaryAdmin && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const adminEventsQuery = useQuery({
    queryKey: ['admin-events'],
    enabled: Boolean(user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminEvents(),
    refetchInterval: 15000,
  });

  const refreshAll = async () => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({queryKey: ['channels']}),
      queryClient.invalidateQueries({queryKey: ['participants']}),
      queryClient.invalidateQueries({queryKey: ['events']}),
      queryClient.invalidateQueries({queryKey: ['admin-events']}),
      queryClient.invalidateQueries({queryKey: ['bootstrap-status']}),
      ...(isPrimaryAdmin ? [queryClient.invalidateQueries({queryKey: ['admin-config']})] : []),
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

  const allPhoneRequests = data?.phoneChangeRequests || [];
  const pendingPhoneRequests = allPhoneRequests.filter((r) => r.status === 'pending');
  const pendingPhoneCount = pendingPhoneRequests.length || kpis?.pendingPhoneChanges || 0;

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
    mediaLimitDraft !== null && parsedMediaLimitMb !== savedMediaLimitMb;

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

  const openDeptFormPanel = () => {
    setDeptFormError(null);
    if (!showDeptForm && eligibleExistingUsers.length === 0) {
      setDeptManagerMode('new');
    }
    setShowDeptForm(true);
    window.setTimeout(() => {
      deptFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      deptNameInputRef.current?.focus({preventScroll: true});
    }, 60);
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
      const cleanCode = deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6);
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
    const cleanCode = deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6);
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
        deptForm.officeLocation.trim() || data?.branding?.centerLocation || '',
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
        form.append('managerNationalId', deptManagerNew.nationalId.trim());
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

    await runAction(
      'create-user',
      async () => {
        await api.createUser({
          name: staffForm.name,
          email: staffForm.email,
          phone,
          nationalId: staffForm.nationalId,
          password: staffForm.password,
          passcode: cleanPasscode || undefined,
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
        const res = await api.broadcastAnnouncement({
          ...broadcast,
          sendEmail: emailSupported && broadcast.sendEmail,
        });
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

  const locationLocked = Boolean(savedProfile.centerLocation.trim());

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

  const savedConfig = adminConfigQuery.data;
  const configForm = savedConfig ? {...savedConfig, ...configDraft} : null;
  const configDirty = Boolean(
    configDraft &&
      savedConfig &&
      (configDraft.smtpHost !== undefined ||
        configDraft.smtpPort !== undefined ||
        configDraft.smtpUser !== undefined ||
        (configDraft.smtpPass && configDraft.smtpPass.length > 0) ||
        configDraft.clearSmtpPass ||
        configDraft.smtpFrom !== undefined ||
        configDraft.smtpSecure !== undefined ||
        configDraft.emailEnabled !== undefined ||
        configDraft.webpushEnabled !== undefined ||
        configDraft.vapidSubject !== undefined ||
        configDraft.themeMode !== undefined ||
        configDraft.themeForced !== undefined),
  );

  const editConfig = (
    patch: Partial<AdminConfig> & {smtpPass?: string; clearSmtpPass?: boolean},
  ) => {
    setConfigDraft((prev) => ({...(prev || {}), ...patch}));
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configForm || !configDirty) return;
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
          vapidSubject: configForm.vapidSubject,
          themeMode: configForm.themeMode,
          themeForced: configForm.themeForced,
        });
        queryClient.setQueryData(['admin-config'], updated);
        setConfigDraft(null);
        await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
        return 'Platform settings updated.';
      },
      'Failed to save platform settings',
    );
  };

  const toggleRevealUser = (userId: number) => {
    setRevealedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  // Custom Chatroom & Member Management handlers
  const customChatrooms = data?.customChatrooms || [];
  const activeChatroomUsers = useMemo(
    () => allUsers.filter((u) => !u.isBlocked && u.id !== user?.id),
    [allUsers, user?.id],
  );
  const filteredInitialChatroomUsers = useMemo(() => {
    const q = chatroomInitialSearch.trim().toLowerCase();
    if (!q) return activeChatroomUsers;
    return activeChatroomUsers.filter((u) =>
      [u.name, u.email, u.phone, u.nationalId, ROLE_LABELS[u.role] || u.role].some((v) =>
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

  const openEditChatroom = (room: CustomChatroom) => {
    setEditingChatroom(room);
    setChatroomForm({
      name: room.name,
      shortCode: room.shortCode,
      description: room.description,
      rules: room.rules || '',
      accentColor: room.accentColor || '#DC2626',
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
    if (chatroomLogo) form.append('logo', chatroomLogo);

    if (editingChatroom) {
      if (chatroomRemoveLogo && !chatroomLogo) form.append('removeLogo', 'true');
      const ok = await runAction(
        `chatroom-${editingChatroom.id}`,
        async () => {
          await api.updateChatroom(editingChatroom.id, form);
          await refreshAll();
          return 'Chatroom updated.';
        },
        'Failed to update chatroom',
      );
      if (ok) {
        setShowChatroomForm(false);
        resetChatroomForm();
      }
    } else {
      form.append('memberIds', JSON.stringify(chatroomInitialMemberIds));
      const ok = await runAction(
        'create-chatroom',
        async () => {
          await api.createChatroom(form);
          await refreshAll();
          return 'Chatroom created.';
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
      toast.error(errorText(err, 'Could not load chatroom members'));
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
          [u.name, u.email, u.phone, u.nationalId, ROLE_LABELS[u.role] || u.role].some((v) =>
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

  // Centre Events handlers
  const allAdminEvents = adminEventsQuery.data?.events || [];
  const eventCounts = useMemo(() => {
    let upcoming = 0;
    let today = 0;
    let cancelled = 0;
    let rsvps = 0;
    for (const ev of allAdminEvents) {
      rsvps += ev.rsvpCount;
      const state = getEventScheduleState(ev);
      if (state === 'cancelled') cancelled += 1;
      else if (state === 'today') {
        today += 1;
        upcoming += 1;
      } else if (state === 'upcoming') {
        upcoming += 1;
      }
    }
    return {upcoming, today, cancelled, rsvps};
  }, [allAdminEvents]);

  const filteredAdminEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return allAdminEvents.filter((ev) => {
      const state = getEventScheduleState(ev);
      if (eventFilter === 'upcoming' && state !== 'upcoming' && state !== 'today') return false;
      if (eventFilter === 'past' && state !== 'past') return false;
      if (eventFilter === 'cancelled' && state !== 'cancelled') return false;
      if (!q) return true;
      return [ev.title, ev.summary, ev.category, ev.location, ev.requirements].some((v) =>
        v?.toLowerCase().includes(q),
      );
    });
  }, [allAdminEvents, eventFilter, eventSearch]);

  const linkableChannels = useMemo(
    () => [
      ...(data?.departments || []).filter((d) => d.isApproved !== false && !d.isBlocked),
      ...customChatrooms.filter((r) => !r.isBlocked),
    ],
    [data?.departments, customChatrooms],
  );

  const resetEventForm = () => {
    setEditingEvent(null);
    setEventForm({
      title: '',
      summary: '',
      category: 'Service Clinic',
      location: data?.branding?.centerLocation || data?.branding?.centerName || '',
      eventDate: todayIsoDate(),
      startTime: '09:00',
      endTime: '15:00',
      isAllDay: false,
      requirements: '',
      accentColor: '#DC2626',
      capacity: '',
      linkedChannelId: '',
      isPublished: true,
      announceInGeneral: false,
    });
    setEventCoverFile(null);
    setEventRemoveCover(false);
    setEventFormError(null);
  };

  const openCreateEvent = () => {
    resetEventForm();
    setShowEventForm(true);
  };

  const openEditEvent = (ev: CentreEvent) => {
    setEditingEvent(ev);
    setEventForm({
      title: ev.title,
      summary: ev.summary,
      category: ev.category,
      location: ev.location,
      eventDate: ev.eventDate,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '15:00',
      isAllDay: ev.isAllDay,
      requirements: ev.requirements || '',
      accentColor: ev.accentColor || '#DC2626',
      capacity: ev.capacity ? String(ev.capacity) : '',
      linkedChannelId: ev.linkedChannelId ? String(ev.linkedChannelId) : '',
      isPublished: ev.isPublished,
      announceInGeneral: false,
    });
    setEventCoverFile(null);
    setEventRemoveCover(false);
    setEventFormError(null);
    setShowEventForm(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrimaryAdmin) return;
    setEventFormError(null);

    if (!eventForm.title.trim()) {
      setEventFormError('Event title is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventForm.eventDate)) {
      setEventFormError('Select a valid event date.');
      return;
    }
    if (eventForm.capacity.trim()) {
      const cap = Number(eventForm.capacity.trim());
      if (!Number.isInteger(cap) || cap < 1) {
        setEventFormError('Capacity must be a positive whole number.');
        return;
      }
    }

    const form = new FormData();
    form.append('title', eventForm.title.trim());
    form.append('summary', eventForm.summary.trim());
    form.append('category', eventForm.category);
    form.append('location', eventForm.location.trim());
    form.append('eventDate', eventForm.eventDate);
    form.append('isAllDay', String(eventForm.isAllDay));
    if (!eventForm.isAllDay) {
      form.append('startTime', eventForm.startTime);
      form.append('endTime', eventForm.endTime);
    }
    form.append('requirements', eventForm.requirements.trim());
    form.append('accentColor', eventForm.accentColor);
    form.append('capacity', eventForm.capacity.trim());
    form.append('linkedChannelId', eventForm.linkedChannelId);
    form.append('isPublished', String(eventForm.isPublished));
    if (eventCoverFile) form.append('coverImage', eventCoverFile);

    if (editingEvent) {
      if (eventRemoveCover && !eventCoverFile) form.append('removeCoverImage', 'true');
      const ok = await runAction(
        `event-${editingEvent.id}`,
        async () => {
          await api.updateEvent(editingEvent.id, form);
          await refreshAll();
          return 'Event updated.';
        },
        'Failed to update event',
      );
      if (ok) {
        setShowEventForm(false);
        resetEventForm();
      }
    } else {
      form.append('announceInGeneral', String(eventForm.announceInGeneral));
      const ok = await runAction(
        'create-event',
        async () => {
          await api.createEvent(form);
          await refreshAll();
          return 'Event created.';
        },
        'Failed to create event',
      );
      if (ok) {
        setShowEventForm(false);
        resetEventForm();
      }
    }
  };

  const handleToggleEventCancelled = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.updateEvent(ev.id, {isCancelled: !ev.isCancelled});
        await refreshAll();
        return ev.isCancelled ? 'Event restored.' : 'Event cancelled.';
      },
      'Failed to update event status',
    );

  const handleToggleEventPublished = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.updateEvent(ev.id, {isPublished: !ev.isPublished});
        await refreshAll();
        return ev.isPublished ? 'Event moved to draft.' : 'Event published.';
      },
      'Failed to update event visibility',
    );

  const handleDeleteEvent = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.deleteEvent(ev.id);
        if (editingEvent?.id === ev.id) {
          setShowEventForm(false);
          resetEventForm();
        }
        await refreshAll();
        return 'Event deleted.';
      },
      'Failed to delete event',
    );

  const loadingOr = (content: React.ReactNode) =>
    data ? (
      content
    ) : (
      <EmptyState>
        {isLoading ? 'Loading…' : !isOnline ? 'Reconnect to load this section.' : 'No data loaded.'}
      </EmptyState>
    );

  return (
    <div className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <OfflineBanner />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {/* Back button replaces the navbar */}
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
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
                className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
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
                {isPrimaryAdmin && (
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
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              {data?.branding?.centerName || 'Huduma Centre'}
            </p>
          </div>
          <div className="flex items-center gap-3">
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
              className={ROW_NEUTRAL}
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
              <span className="font-semibold text-black dark:text-white">Manager access.</span> You can view all
              rooms and logs, set the desk sign-up policy and chat upload limit, and approve or deny new desks. Other
              changes need the primary administrator.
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
          onChange={setTab}
          pendingCount={pendingApprovalsCount}
          pendingPhoneCount={pendingPhoneCount}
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
                                <span className="font-mono text-xs text-red-600 dark:text-red-400">
                                  {dept.shortCode}
                                </span>
                              </div>
                              <p className="text-xs text-neutral-600 dark:text-neutral-400">{dept.description}</p>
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

                <Section
                  title="Active service desks"
                  description={data ? `${approvedDepts.length} registered` : undefined}
                  actions={
                    isPrimaryAdmin && (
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
                  {isPrimaryAdmin && showDeptForm && (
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
                                    onChange={(e) => editDept({name: e.target.value})}
                                    className={FIELD}
                                  />
                                </Field>

                                <div className="grid grid-cols-3 gap-2">
                                  <Field label="Short code *" className="col-span-2">
                                    <Input
                                      required
                                      maxLength={6}
                                      placeholder="KRA"
                                      value={deptForm.shortCode}
                                      onChange={(e) =>
                                        editDept({
                                          shortCode: e.target.value
                                            .toUpperCase()
                                            .replace(/[^A-Z0-9-]/g, '')
                                            .slice(0, 6),
                                        })
                                      }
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
                                      value={deptForm.officeLocation || data.branding.centerLocation}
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
                                        <dt className="text-neutral-500 dark:text-neutral-400">Staff / National ID</dt>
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
                                  <Field label="Officer National / Staff ID *">
                                    <Input
                                      required
                                      placeholder="Staff or ID number"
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
                        {isPrimaryAdmin && !showDeptForm && (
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
                                <p className="text-neutral-500 dark:text-neutral-400">
                                  {reqItem.userEmail
                                    ? `${revealed ? reqItem.userEmail : maskValue(reqItem.userEmail, 'email')} · `
                                    : ''}
                                  Requested {new Date(reqItem.createdAt).toLocaleString()}
                                </p>
                              </div>
                            </div>
                            {isPrimaryAdmin ? (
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
                                Primary admin required
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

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
                        <Field label="Quick-login passcode (optional)" hint="4–12 letters or digits for fast sign-in." className="sm:col-span-2">
                          <Input type="password" minLength={4} maxLength={12} autoComplete="off" placeholder="e.g. 2580" value={staffForm.passcode} onChange={(e) => editStaff({passcode: e.target.value})} className={`${FIELD} font-mono`} />
                        </Field>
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
                      <div className="overflow-x-auto border-t border-neutral-200 dark:border-neutral-800">
                        <table className="w-full min-w-[760px] border-collapse text-left">
                          <thead>
                            <tr className="border-b border-neutral-200 dark:border-neutral-800">
                              <th className={TH}>User</th>
                              <th className={TH}>ID &amp; location</th>
                              <th className={TH}>Role</th>
                              <th className={TH}>Department</th>
                              <th className={TH}>Status</th>
                              {isPrimaryAdmin && <th className={`${TH} text-right`}>Actions</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                            {visibleUsers.map((u) => {
                              const isProtected = u.id === user.id || u.role === 'admin';
                              const canEdit = isPrimaryAdmin && !isProtected;
                              const key = `user-${u.id}`;
                              const disabled = isBusy(key) || !isOnline;
                              const nextRole = pendingRole?.userId === u.id ? pendingRole.role : null;
                              const currentDept = approvedDepts.find((d) => d.id === u.departmentId);
                              const targetDept = currentDept ?? approvedDepts[0];
                              const revealed = revealedUserIds.has(u.id);

                              return (
                                <tr key={u.id} className="align-top hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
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
                                    {u.location && <div className="text-neutral-500 dark:text-neutral-400">{u.location}</div>}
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
                                                className={`flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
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

            {tab === 'chatrooms' && (
              <Section
                title="Centre chatrooms"
                description={
                  data
                    ? `${customChatrooms.length} private or curated centre ${customChatrooms.length === 1 ? 'chatroom' : 'chatrooms'}`
                    : 'Private rooms curated for specific groups'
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
                          ? ROW_NEUTRAL
                          : `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                      }
                    >
                      {showChatroomForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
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
                          {editingChatroom ? `Edit ${editingChatroom.name}` : 'Create a Huduma Hub chatroom'}
                        </h3>
                        <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                          Only you and the members you add can see and participate in this room.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Chatroom name *">
                          <Input
                            required
                            placeholder="e.g. Mombasa Youth Clinic Coordinators"
                            value={chatroomForm.name}
                            onChange={(e) =>
                              setChatroomForm((p) => ({...p, name: e.target.value}))
                            }
                            className={FIELD}
                          />
                        </Field>
                        <div className="grid grid-cols-3 gap-2">
                          <Field label="Short code" className="col-span-2">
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
                              className={FIELD}
                            />
                          </Field>
                          <Field label="Accent">
                            <input
                              type="color"
                              value={chatroomForm.accentColor}
                              onChange={(e) =>
                                setChatroomForm((p) => ({...p, accentColor: e.target.value}))
                              }
                              className="h-10 w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                            />
                          </Field>
                        </div>

                        <Field label="Purpose / description *" className="sm:col-span-2">
                          <Input
                            required
                            placeholder="What this room is used for"
                            value={chatroomForm.description}
                            onChange={(e) =>
                              setChatroomForm((p) => ({...p, description: e.target.value}))
                            }
                            className={FIELD}
                          />
                        </Field>

                        <Field label="Room guidelines (optional)" className="sm:col-span-2">
                          <Textarea
                            rows={2}
                            placeholder="Optional room rules or etiquette"
                            value={chatroomForm.rules}
                            onChange={(e) =>
                              setChatroomForm((p) => ({...p, rules: e.target.value}))
                            }
                            className={FIELD}
                          />
                        </Field>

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

                      {!editingChatroom && (
                        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-black dark:text-white">
                                Initial members ({chatroomInitialMemberIds.length} selected)
                              </div>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                Pick citizens, department officers, or managers to add right away. You can also add or remove members anytime later.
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
                                        {ROLE_LABELS[u.role] || u.role} · {u.email}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </div>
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

                {loadingOr(
                  customChatrooms.length === 0 ? (
                    <EmptyState>
                      {isPrimaryAdmin
                        ? 'No custom chatrooms yet. Create a chatroom to collaborate with selected citizens or staff.'
                        : 'You have not been added to any custom centre chatrooms.'}
                    </EmptyState>
                  ) : (
                    <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {customChatrooms.map((room) => {
                        const members = room.members || [];
                        return (
                          <li
                            key={room.id}
                            className="flex flex-wrap items-center justify-between gap-4 py-4"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                              <DeptBadge dept={room} />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-black dark:text-white">
                                    {room.name}
                                  </span>
                                  <span
                                    className="font-mono text-xs font-semibold"
                                    style={{color: room.accentColor || '#DC2626'}}
                                  >
                                    {room.shortCode}
                                  </span>
                                  <StatusText blocked={room.isBlocked} />
                                </div>
                                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                                  {room.description}
                                </p>
                                <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                                  <span className="font-mono tabular-nums">
                                    {room.memberCount} {room.memberCount === 1 ? 'member' : 'members'} ·{' '}
                                    {room.messageCount} {room.messageCount === 1 ? 'message' : 'messages'}
                                  </span>
                                  {members.length > 0 && (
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
                              {isPrimaryAdmin && (
                                <button
                                  type="button"
                                  onClick={() => void openMemberManager(room)}
                                  className={ROW_NEUTRAL}
                                >
                                  <Users className="h-3.5 w-3.5" />
                                  <span>Members ({room.memberCount})</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openRoom(room.slug)}
                                className={ROW_NEUTRAL}
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                <span>Open chat</span>
                              </button>
                              {isPrimaryAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditChatroom(room)}
                                    className={ROW_NEUTRAL}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy(`chatroom-${room.id}`) || !isOnline}
                                    onClick={() => void handleToggleChatroomBlock(room)}
                                    className={room.isBlocked ? ROW_OK : ROW_WARN}
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    <span>{room.isBlocked ? 'Unblock' : 'Block'}</span>
                                  </button>
                                  <ConfirmButton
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
                  ),
                )}
              </Section>
            )}

            {tab === 'events' && (
              <>
                <dl className="grid grid-cols-2 gap-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800 sm:grid-cols-4">
                  {[
                    {label: 'Upcoming', value: eventCounts.upcoming},
                    {label: 'Today', value: eventCounts.today},
                    {label: 'Total RSVPs', value: eventCounts.rsvps},
                    {label: 'Cancelled', value: eventCounts.cancelled},
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="px-4 first:pl-0 sm:border-l sm:border-neutral-200 sm:first:border-l-0 dark:sm:border-neutral-800"
                    >
                      <dt className="text-xs text-neutral-500 dark:text-neutral-400">{item.label}</dt>
                      <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
                        {item.value.toLocaleString()}
                      </dd>
                    </div>
                  ))}
                </dl>

                <Section
                  title="Huduma Centre events"
                  description="Create outreach clinics, town halls, mobile desks, and service notices displayed on the centre page and workspace."
                  actions={
                    isPrimaryAdmin && (
                      <button
                        type="button"
                        aria-expanded={showEventForm}
                        onClick={() => {
                          if (showEventForm) {
                            setShowEventForm(false);
                            resetEventForm();
                          } else {
                            openCreateEvent();
                          }
                        }}
                        className={
                          showEventForm
                            ? ROW_NEUTRAL
                            : `${ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                        }
                      >
                        {showEventForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{showEventForm ? 'Close composer' : 'Create event'}</span>
                      </button>
                    )
                  }
                >
                  {isPrimaryAdmin && showEventForm && (
                    <form
                      onSubmit={(e) => void handleSaveEvent(e)}
                      className="border-b border-neutral-200 py-6 dark:border-neutral-800"
                    >
                      <div className="grid items-start gap-8 lg:grid-cols-12">
                        {/* Composer column */}
                        <div className="space-y-4 lg:col-span-7">
                          <div>
                            <h3 className="font-display text-lg font-bold text-black dark:text-white">
                              {editingEvent ? `Edit event: ${editingEvent.title}` : 'New Huduma Centre event'}
                            </h3>
                            <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                              Preview how citizens will see this event live on the right as you type.
                            </p>
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Event title *" className="sm:col-span-2">
                              <Input
                                required
                                placeholder="e.g. Saturday Huduma Mashinani Passport & ID Clinic"
                                value={eventForm.title}
                                onChange={(e) => setEventForm((p) => ({...p, title: e.target.value}))}
                                className={FIELD}
                              />
                            </Field>

                            <Field label="Category">
                              <Select
                                value={eventForm.category}
                                onChange={(e) =>
                                  setEventForm((p) => ({
                                    ...p,
                                    category: e.target.value as EventCategory,
                                  }))
                                }
                                className={FIELD}
                              >
                                {EVENT_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <Field label="Event date *">
                              <Input
                                type="date"
                                required
                                value={eventForm.eventDate}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, eventDate: e.target.value}))
                                }
                                className={FIELD}
                              />
                            </Field>

                            <div className="sm:col-span-2">
                              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                                <input
                                  type="checkbox"
                                  checked={eventForm.isAllDay}
                                  onChange={(e) =>
                                    setEventForm((p) => ({...p, isAllDay: e.target.checked}))
                                  }
                                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                                />
                                <span>All-day event (no fixed start/end time)</span>
                              </label>
                            </div>

                            {!eventForm.isAllDay && (
                              <>
                                <Field label="Start time">
                                  <Input
                                    type="time"
                                    value={eventForm.startTime}
                                    onChange={(e) =>
                                      setEventForm((p) => ({...p, startTime: e.target.value}))
                                    }
                                    className={FIELD}
                                  />
                                </Field>
                                <Field label="End time">
                                  <Input
                                    type="time"
                                    value={eventForm.endTime}
                                    onChange={(e) =>
                                      setEventForm((p) => ({...p, endTime: e.target.value}))
                                    }
                                    className={FIELD}
                                  />
                                </Field>
                              </>
                            )}

                            <Field label="Venue / location" className="sm:col-span-2">
                              <Input
                                placeholder={
                                  data?.branding?.centerLocation || 'Main Huduma Centre Courtyard'
                                }
                                value={eventForm.location}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, location: e.target.value}))
                                }
                                className={FIELD}
                              />
                            </Field>

                            <Field label="Linked service room (optional)">
                              <Select
                                value={eventForm.linkedChannelId}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, linkedChannelId: e.target.value}))
                                }
                                className={FIELD}
                              >
                                <option value="">None</option>
                                {linkableChannels.map((ch) => (
                                  <option key={ch.id} value={String(ch.id)}>
                                    {ch.isGeneral ? '#general' : `${ch.name} (${ch.shortCode})`}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <Field label="Attendance capacity (optional)">
                              <Input
                                type="number"
                                min={1}
                                max={50000}
                                placeholder="Unlimited"
                                value={eventForm.capacity}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, capacity: e.target.value}))
                                }
                                className={FIELD}
                              />
                            </Field>

                            <Field label="Event description / details" className="sm:col-span-2">
                              <Textarea
                                rows={3}
                                placeholder="Explain what services or briefings will happen during this event."
                                value={eventForm.summary}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, summary: e.target.value}))
                                }
                                className={FIELD}
                              />
                            </Field>

                            <Field
                              label="What citizens should bring (optional)"
                              hint="Separate multiple items with commas or short phrases."
                              className="sm:col-span-2"
                            >
                              <Input
                                placeholder="Original National ID, KRA PIN certificate, birth certificate copy"
                                value={eventForm.requirements}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, requirements: e.target.value}))
                                }
                                className={FIELD}
                              />
                            </Field>

                            <div className="sm:col-span-2">
                              <span className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                                Accent color
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {ACCENT_SWATCHES.map((swatch) => (
                                  <button
                                    key={swatch}
                                    type="button"
                                    onClick={() =>
                                      setEventForm((p) => ({...p, accentColor: swatch}))
                                    }
                                    aria-label={`Select accent color ${swatch}`}
                                    style={{backgroundColor: swatch}}
                                    className={`h-7 w-7 rounded-md transition ${
                                      eventForm.accentColor.toLowerCase() === swatch.toLowerCase()
                                        ? 'ring-2 ring-black ring-offset-2 dark:ring-white dark:ring-offset-neutral-950'
                                        : 'opacity-80 hover:opacity-100'
                                    }`}
                                  />
                                ))}
                                <input
                                  type="color"
                                  aria-label="Custom event accent color"
                                  value={eventForm.accentColor}
                                  onChange={(e) =>
                                    setEventForm((p) => ({...p, accentColor: e.target.value}))
                                  }
                                  className="h-7 w-10 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-900"
                                />
                              </div>
                            </div>

                            <ImagePickerDropzone
                              className="sm:col-span-2"
                              label="Cover photo or poster banner (optional)"
                              file={eventCoverFile}
                              previewUrl={
                                eventCoverPreview ||
                                (!eventRemoveCover ? editingEvent?.coverImageUrl || null : null)
                              }
                              previewAlt="Event cover preview"
                              emptyTitle="Upload event cover image (optional)"
                              emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP under 5 MB)."
                              filledDescription="Click, paste, or drop a new image to replace."
                              onSelectFile={(f) => {
                                setEventCoverFile(f);
                                setEventRemoveCover(false);
                              }}
                              onRemove={() => {
                                setEventCoverFile(null);
                                if (editingEvent?.coverImageUrl) setEventRemoveCover(true);
                              }}
                              onError={(msg) => setEventFormError(msg)}
                            />
                          </div>

                          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                              <input
                                type="checkbox"
                                checked={eventForm.isPublished}
                                onChange={(e) =>
                                  setEventForm((p) => ({...p, isPublished: e.target.checked}))
                                }
                                className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                              />
                              <span>Published on Huduma Centre page</span>
                            </label>
                            {!editingEvent && eventForm.isPublished && (
                              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                                <input
                                  type="checkbox"
                                  checked={eventForm.announceInGeneral}
                                  onChange={(e) =>
                                    setEventForm((p) => ({
                                      ...p,
                                      announceInGeneral: e.target.checked,
                                    }))
                                  }
                                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                                />
                                <span>Also announce in #general lobby</span>
                              </label>
                            )}
                          </div>

                          {eventFormError && (
                            <div
                              role="alert"
                              className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                            >
                              {eventFormError}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setShowEventForm(false);
                                resetEventForm();
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="submit"
                              disabled={
                                isBusy('create-event') ||
                                Boolean(editingEvent && isBusy(`event-${editingEvent.id}`)) ||
                                !isOnline
                              }
                            >
                              {editingEvent ? 'Save changes' : 'Create event'}
                            </Button>
                          </div>
                        </div>

                        {/* Live citizen preview */}
                        <div className="lg:col-span-5">
                          <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                            Citizen preview
                          </div>
                          {(() => {
                            const cal = getEventCalendarParts(eventForm.eventDate);
                            const previewCover =
                              eventCoverPreview ||
                              (!eventRemoveCover ? editingEvent?.coverImageUrl || null : null);
                            const timeLabel = formatEventTimeWindow({
                              isAllDay: eventForm.isAllDay,
                              startTime: eventForm.startTime,
                              endTime: eventForm.endTime,
                            });
                            return (
                              <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                                <div
                                  className="h-1 w-full"
                                  style={{backgroundColor: eventForm.accentColor}}
                                />
                                {previewCover && (
                                  <img
                                    src={previewCover}
                                    alt=""
                                    className="aspect-[16/9] w-full border-b border-neutral-200 object-cover dark:border-neutral-800"
                                  />
                                )}
                                <div className="p-5">
                                  <div className="flex items-start gap-4">
                                    <div className="flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-center dark:border-neutral-700 dark:bg-neutral-800">
                                      <span
                                        className="font-mono text-[10px] font-bold tracking-wider"
                                        style={{color: eventForm.accentColor}}
                                      >
                                        {cal.monthShort}
                                      </span>
                                      <span className="font-display text-lg font-bold leading-none text-black tabular-nums dark:text-white">
                                        {cal.dayNum}
                                      </span>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                                        <span style={{color: eventForm.accentColor}}>
                                          {eventForm.category}
                                        </span>
                                        {' · '}
                                        <span className="tabular-nums">{timeLabel}</span>
                                        {!eventForm.isPublished ? ' · Draft' : ''}
                                      </div>
                                      <h4
                                        className="mt-1 font-display text-base font-bold text-black dark:text-white"
                                        style={{textWrap: 'balance'}}
                                      >
                                        {eventForm.title.trim() || 'Untitled centre event'}
                                      </h4>
                                      {(eventForm.location.trim() || data?.branding?.centerLocation) && (
                                        <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                          <span>
                                            {eventForm.location.trim() || data?.branding?.centerLocation}
                                          </span>
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  {eventForm.summary.trim() && (
                                    <p className="mt-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                                      {eventForm.summary.trim()}
                                    </p>
                                  )}
                                  {eventForm.requirements.trim() && (
                                    <p className="mt-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                                      <span className="font-semibold text-black dark:text-white">
                                        Bring:
                                      </span>{' '}
                                      {eventForm.requirements.trim()}
                                    </p>
                                  )}
                                  <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                                    <span className="font-mono tabular-nums">
                                      0 attending
                                      {eventForm.capacity.trim()
                                        ? ` / ${eventForm.capacity.trim()} seats`
                                        : ''}
                                    </span>
                                    <span className="font-semibold text-black dark:text-white">
                                      Going · .ics
                                    </span>
                                  </div>
                                </div>
                              </article>
                            );
                          })()}
                        </div>
                      </div>
                    </form>
                  )}

                  {/* Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 py-3 dark:border-neutral-800">
                    <div
                      role="group"
                      aria-label="Filter events"
                      className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
                    >
                      {(
                        [
                          {id: 'all', label: 'All'},
                          {id: 'upcoming', label: 'Upcoming'},
                          {id: 'past', label: 'Past'},
                          {id: 'cancelled', label: 'Cancelled'},
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEventFilter(opt.id)}
                          className={`rounded-md px-3 py-1 text-xs font-semibold transition ${FOCUS_RING} ${
                            eventFilter === opt.id
                              ? 'bg-white text-black shadow-2xs dark:bg-neutral-800 dark:text-white'
                              : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                      <Input
                        type="search"
                        value={eventSearch}
                        onChange={(e) => setEventSearch(e.target.value)}
                        placeholder="Search events or venues"
                        className="w-full py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>
                  </div>

                  {adminEventsQuery.isLoading ? (
                    <EmptyState>Loading events…</EmptyState>
                  ) : filteredAdminEvents.length === 0 ? (
                    <EmptyState>
                      {allAdminEvents.length === 0
                        ? 'No centre events scheduled yet.'
                        : 'No events match your current filter.'}
                    </EmptyState>
                  ) : (
                    <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {filteredAdminEvents.map((ev) => {
                        const cal = getEventCalendarParts(ev.eventDate);
                        const schedState = getEventScheduleState(ev);
                        const timeLabel = formatEventTimeWindow(ev);
                        return (
                          <li
                            key={ev.id}
                            className="flex flex-wrap items-start justify-between gap-4 py-4"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-3.5">
                              <div className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-center dark:border-neutral-800 dark:bg-neutral-900">
                                <span
                                  className="font-mono text-[10px] font-bold"
                                  style={{color: ev.accentColor || '#DC2626'}}
                                >
                                  {cal.monthShort}
                                </span>
                                <span className="font-display text-base font-bold leading-none tabular-nums text-black dark:text-white">
                                  {cal.dayNum}
                                </span>
                              </div>
                              {ev.coverImageUrl && (
                                <img
                                  src={ev.coverImageUrl}
                                  alt=""
                                  className="hidden h-12 w-20 shrink-0 rounded-lg border border-neutral-200 object-cover dark:border-neutral-800 sm:block"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span
                                    className={`text-sm font-bold ${
                                      ev.isCancelled
                                        ? 'text-neutral-500 line-through dark:text-neutral-400'
                                        : 'text-black dark:text-white'
                                    }`}
                                  >
                                    {ev.title}
                                  </span>
                                  <span
                                    className={`text-xs font-semibold ${
                                      schedState === 'cancelled'
                                        ? 'text-red-600 dark:text-red-400'
                                        : !ev.isPublished
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : schedState === 'today'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : schedState === 'past'
                                              ? 'text-neutral-500 dark:text-neutral-400'
                                              : 'text-sky-700 dark:text-sky-400'
                                    }`}
                                  >
                                    {schedState === 'cancelled'
                                      ? 'Cancelled'
                                      : !ev.isPublished
                                        ? 'Draft'
                                        : schedState === 'today'
                                          ? 'Today'
                                          : schedState === 'past'
                                            ? 'Completed'
                                            : 'Upcoming'}
                                  </span>
                                </div>
                                <div className="text-xs text-neutral-600 dark:text-neutral-400">
                                  {[
                                    ev.category,
                                    cal.fullDate,
                                    timeLabel,
                                    ev.location,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                                {ev.summary && (
                                  <p className="line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">
                                    {ev.summary}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                                  <span>
                                    {ev.rsvpCount} {ev.rsvpCount === 1 ? 'RSVP' : 'RSVPs'}
                                    {ev.capacity ? ` / ${ev.capacity} max` : ''}
                                  </span>
                                  {ev.linkedChannelName && (
                                    <span className="font-sans">
                                      Linked: {ev.linkedChannelName}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => downloadEventIcs(ev, data?.branding?.centerName)}
                                className={ROW_NEUTRAL}
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>.ics</span>
                              </button>
                              {isPrimaryAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditEvent(ev)}
                                    className={ROW_NEUTRAL}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy(`event-${ev.id}`) || !isOnline}
                                    onClick={() => void handleToggleEventPublished(ev)}
                                    className={ROW_NEUTRAL}
                                  >
                                    {ev.isPublished ? 'Unpublish' : 'Publish'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy(`event-${ev.id}`) || !isOnline}
                                    onClick={() => void handleToggleEventCancelled(ev)}
                                    className={ev.isCancelled ? ROW_OK : ROW_WARN}
                                  >
                                    {ev.isCancelled ? (
                                      <>
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        <span>Restore</span>
                                      </>
                                    ) : (
                                      <>
                                        <Ban className="h-3.5 w-3.5" />
                                        <span>Cancel</span>
                                      </>
                                    )}
                                  </button>
                                  <ConfirmButton
                                    label="Delete"
                                    confirmLabel="Confirm delete"
                                    icon={<Trash2 className="h-3.5 w-3.5" />}
                                    disabled={isBusy(`event-${ev.id}`) || !isOnline}
                                    onConfirm={() => handleDeleteEvent(ev)}
                                  />
                                </>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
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
                )}

                <Section title="Email log" className={isPrimaryAdmin ? 'lg:col-span-7' : 'lg:col-span-12'}>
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
                      <fieldset>
                        <legend className="sr-only">Sign-up mode</legend>
                        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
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
                    </form>,
                  )}
                </Section>

                <Section
                  title="Chat media upload limit"
                  description="Maximum combined size for photos, videos, voice notes, and documents in a single message. Default is 5 MB."
                >
                  {loadingOr(
                    <form onSubmit={(e) => void handleSaveMediaLimit(e)} className="space-y-4 pt-5">
                      <div className="flex flex-wrap items-end gap-3">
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
                        {parsedMediaLimitMb !== 5 && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setMediaLimitDraft('5')}
                          >
                            Reset to 5 MB default
                          </Button>
                        )}
                      </div>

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
                    </form>,
                  )}
                </Section>

                {isPrimaryAdmin && (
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
                            <Field label="Public description" className="sm:col-span-2">
                              <Textarea rows={3} value={profile.centerDescription} onChange={(e) => editProfile({centerDescription: e.target.value})} className={FIELD} />
                            </Field>
                          </div>
                          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                            {profileDraft && (
                              <>
                                <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Unsaved changes</span>
                                <Button type="button" variant="outline" onClick={() => setProfileDraft(null)}>
                                  Discard
                                </Button>
                              </>
                            )}
                            <Button type="submit" disabled={!profileDraft || isBusy('profile') || !isOnline}>
                              {isBusy('profile') ? 'Saving…' : 'Save details'}
                            </Button>
                          </div>
                        </form>
                      </div>,
                    )}
                  </Section>
                )}

                {isPrimaryAdmin && configForm && (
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

                    {/* 3. Web Push Notifications */}
                    <Section
                      title="Web Push notifications"
                      description="Browser push alerts for new desk messages and announcements."
                      actions={
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            configForm.webpushSupported
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          <Bell className="h-3 w-3" aria-hidden />
                          <span>{configForm.webpushSupported ? 'Push ready' : 'Unavailable'}</span>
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
                          <span>Enable browser Web Push notifications</span>
                        </label>

                        <Field label="VAPID contact (mailto: or https://)">
                          <Input
                            value={configForm.vapidSubject}
                            onChange={(e) => editConfig({vapidSubject: e.target.value})}
                            placeholder="mailto:admin@hudumacentre.go.ke"
                            className={`${FIELD} max-w-lg`}
                          />
                        </Field>

                        {!configForm.webpushSupported && (
                          <p className="flex items-start gap-2 border-l-2 border-neutral-300 pl-3 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                            <span>
                              Web Push stays hidden from users until enabled above and both{' '}
                              <code className="font-mono">VAPID_PUBLIC_KEY</code> and{' '}
                              <code className="font-mono">VAPID_PRIVATE_KEY</code> are configured in the server environment.
                            </span>
                          </p>
                        )}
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
                Add or remove citizens, department officers, or managers in this chatroom. Centre administrators always have access.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-5">
              {/* Add users */}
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
                                {ROLE_LABELS[u.role] || u.role} · {u.email}
                              </div>
                            </div>
                          </label>
                          <button
                            type="button"
                            disabled={isBusy(`members-add-${memberMgmtRoom.id}`) || !isOnline}
                            onClick={() => void handleAddMembersToRoom([u.id])}
                            className={ROW_NEUTRAL}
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

              {/* Current members */}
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
                              {ROLE_LABELS[m.role] || m.role} · {m.email}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy(`member-rm-${m.id}`) || !isOnline}
                          onClick={() => void handleRemoveMemberFromRoom(m.id)}
                          className={ROW_DANGER}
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
              <Button type="button" variant="outline" size="sm" onClick={() => setMemberMgmtRoom(null)}>
                Done
              </Button>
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
    </div>
  );
};