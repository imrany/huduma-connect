import {Link, Outlet, useNavigate, useRouterState} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  Database,
  Eye,
  FileCheck2,
  Handshake,
  History,
  Info,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageSquare,
  MessagesSquare,
  MoreHorizontal,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useAdminOverviewQuery} from '../lib/adminHelpers.ts';
import {findAdminWorkplaceOrigin, useGoBack} from '../lib/navigationHistory.ts';
import {formatManagerRightsSummary, hasAdminRight} from '../lib/permissions.ts';
import {useHorizontalSwipe} from '../lib/touchGestures.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {ADMIN_FOCUS_RING, ADMIN_ROW_DANGER} from './AdminUiPrimitives.tsx';
import {CategoryHeader} from './chat/CategoryHeader.tsx';
import {IconButton} from './chat/IconButton.tsx';
import {MessageContextMenu, type MenuEntry} from './chat/MessageContextMenu.tsx';
import {RailButton} from './chat/RailButton.tsx';
import {CentreLogo} from './HudumaLogo.tsx';
import {UserAvatar} from './ui/avatar.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu.tsx';

export interface AdminBreadcrumb {
  label: string;
  to?: string;
}

export interface AdminLayoutProps {
  title: string;
  description?: React.ReactNode;
  breadcrumbs?: AdminBreadcrumb[];
  actions?: React.ReactNode;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  updatedAt?: number;
  isError?: boolean;
  errorText?: string;
  onRetry?: () => void;
  managerReadOnlyNote?: string;
  maxWidthClassName?: string;
  children: React.ReactNode;
}

type AdminShellPageConfig = Omit<AdminLayoutProps, 'children'>;

class AdminShellStore {
  private config: AdminShellPageConfig | null = null;
  private ownerId: symbol | null = null;
  private listeners = new Set<() => void>();

  setConfig(ownerId: symbol, next: AdminShellPageConfig) {
    this.ownerId = ownerId;
    this.config = next;
    this.emit();
  }

  clearConfig(ownerId: symbol) {
    if (this.ownerId === ownerId) {
      this.ownerId = null;
      this.config = null;
      this.emit();
    }
  }

  getSnapshot = () => this.config;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

const AdminShellContext = createContext<AdminShellStore | null>(null);

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  badge?: number;
  exact?: boolean;
  matchPrefix?: string[];
}

interface NavGroup {
  id: string;
  heading: string;
  items: NavItem[];
}

function roleLabel(role?: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'manager') return 'Manager';
  if (role === 'department') return 'Dept Officer';
  return 'Citizen';
}

interface AdminChromeFrameProps extends AdminShellPageConfig {
  children: React.ReactNode;
}

interface AdminShellMainRegionProps {
  store: AdminShellStore;
  showAdminChrome: boolean;
  ActiveIcon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  activeGroupHeading?: string;
  adminAttentionCount: number;
  onOpenMobileNav: () => void;
  isOnline: boolean;
  centreName: string;
  isSidebarListedPage: boolean;
  isOverview: boolean;
  workplaceOriginHref: string | null;
  fallbackTitle: string;
  userRole?: string;
  userPermissions?: Parameters<typeof formatManagerRightsSummary>[1];
  isAuthenticated: boolean;
  children: React.ReactNode;
}

const AdminMainArea: React.FC<{
  showAdminChrome: boolean;
  ActiveIcon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  activeGroupHeading?: string;
  adminAttentionCount: number;
  onOpenMobileNav: () => void;
  isOnline: boolean;
  centreName: string;
  isSidebarListedPage: boolean;
  isOverview: boolean;
  workplaceOriginHref: string | null;
  userRole?: string;
  userPermissions?: Parameters<typeof formatManagerRightsSummary>[1];
  isAuthenticated: boolean;
  config: AdminShellPageConfig;
  children: React.ReactNode;
}> = ({
  showAdminChrome,
  ActiveIcon,
  activeGroupHeading,
  adminAttentionCount,
  onOpenMobileNav,
  isOnline,
  centreName,
  isSidebarListedPage,
  isOverview,
  workplaceOriginHref,
  userRole,
  userPermissions,
  isAuthenticated,
  config,
  children,
}) => {
  const navigate = useNavigate();
  const {
    title,
    description,
    breadcrumbs,
    actions,
    onRefresh,
    isRefreshing = false,
    updatedAt = 0,
    isError = false,
    errorText = 'Could not load the latest admin data.',
    onRetry,
    managerReadOnlyNote,
    maxWidthClassName = 'max-w-6xl',
  } = config;

  const fallbackBreadcrumb = useMemo(() => {
    if (!breadcrumbs?.length) return null;
    for (let i = breadcrumbs.length - 1; i >= 0; i -= 1) {
      if (breadcrumbs[i].to) return breadcrumbs[i];
    }
    return null;
  }, [breadcrumbs]);

  const backNav = useGoBack(
    fallbackBreadcrumb?.to || '/admin',
    fallbackBreadcrumb?.label || 'Admin Overview',
    {
      isAuthenticated,
      centreName,
      overrideHref: isSidebarListedPage && !isOverview ? workplaceOriginHref : null,
    },
  );

  return (
    <>
      {showAdminChrome && (
        <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white/90 px-2.5 shadow-[0_1px_0_rgb(0_0_0/0.02)] backdrop-blur-md sm:gap-3 sm:px-3 dark:border-neutral-800 dark:bg-neutral-950/90">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onOpenMobileNav}
              aria-label={
                adminAttentionCount > 0
                  ? `Open admin navigation (${adminAttentionCount} updates need attention)`
                  : 'Open admin navigation'
              }
              className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-100 hover:text-black lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
            >
              <Menu className="h-5 w-5" />
              {adminAttentionCount > 0 && (
                <span
                  aria-hidden
                  className="absolute right-0.5 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[9px] font-bold leading-none text-white tabular-nums ring-2 ring-white dark:ring-neutral-950"
                >
                  {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
                </span>
              )}
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <span className="flex shrink-0 items-center text-neutral-500 dark:text-neutral-400">
                <ActiveIcon className="h-4.5 w-4.5" aria-hidden />
              </span>
              <span className="truncate font-display text-[15px] font-bold text-black sm:hidden dark:text-white">
                {title}
              </span>
              <nav
                aria-label="Admin breadcrumb"
                className="hidden min-w-0 items-center gap-1.5 text-xs font-medium text-neutral-500 sm:flex dark:text-neutral-400"
              >
                <Link
                  to="/admin"
                  className={`shrink-0 whitespace-nowrap rounded-sm transition hover:text-black dark:hover:text-white ${ADMIN_FOCUS_RING}`}
                >
                  Admin console
                </Link>
                {breadcrumbs && breadcrumbs.length > 0 ? (
                  breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={`${crumb.label}-${idx}`}>
                      <span aria-hidden className="text-neutral-300 dark:text-neutral-700">
                        /
                      </span>
                      {crumb.to ? (
                        <Link
                          to={crumb.to as '/admin'}
                          className={`truncate whitespace-nowrap rounded-sm transition hover:text-black dark:hover:text-white ${ADMIN_FOCUS_RING}`}
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                          {crumb.label}
                        </span>
                      )}
                    </React.Fragment>
                  ))
                ) : (
                  <>
                    <span aria-hidden className="text-neutral-300 dark:text-neutral-700">
                      /
                    </span>
                    <span className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                      {isOverview ? 'Overview' : activeGroupHeading || title}
                    </span>
                  </>
                )}
              </nav>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {updatedAt > 0 && (
              <span className="hidden text-xs tabular-nums text-neutral-500 xl:inline dark:text-neutral-400">
                Updated{' '}
                {new Date(updatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing || !isOnline}
                aria-label="Refresh admin data"
                className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100 hover:text-black disabled:opacity-50 sm:inline-flex dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Refresh</span>
              </button>
            )}
            {actions}
            <Link
              to="/channels/$channelId"
              params={{channelId: 'general'}}
              aria-label="Return to workspace"
              className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100 hover:text-black sm:inline-flex dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
            >
              <MessageSquare className="h-4 w-4" aria-hidden />
              <span className="hidden lg:inline">Workspace</span>
            </Link>

            {/* Workplace-style mobile overflow actions menu (< sm) */}
            <div className="sm:hidden">
              <DropdownMenu
                align="right"
                label="Admin console actions"
                menuClassName="w-56"
                trigger={({open, toggle}) => (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    aria-haspopup="menu"
                    aria-label="More console actions"
                    className={`flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${
                      open ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white' : ''
                    } ${ADMIN_FOCUS_RING}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                    <ChevronDown
                      aria-hidden
                      className={`h-3 w-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                )}
              >
                {({close}) => (
                  <>
                    <DropdownMenuLabel>{centreName}</DropdownMenuLabel>
                    {onRefresh && (
                      <DropdownMenuItem
                        icon={
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                          />
                        }
                        disabled={isRefreshing || !isOnline}
                        onClick={() => {
                          close();
                          onRefresh();
                        }}
                      >
                        {isRefreshing ? 'Refreshing…' : 'Refresh data'}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      icon={<MessageSquare className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
                      }}
                    >
                      Workplace chat
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon={<CalendarDays className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        void navigate({to: '/events'});
                      }}
                    >
                      Centre events
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      icon={<Building2 className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        void navigate({to: '/centre'});
                      }}
                    >
                      Huduma Centre directory
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon={<Settings className="h-3.5 w-3.5" />}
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
          </div>
        </header>
      )}

      {/* Main page content */}
      <main
        className={`mx-auto w-full ${maxWidthClassName} flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10`}
      >
        {!showAdminChrome && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={backNav.goBack}
              className={`inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${ADMIN_FOCUS_RING}`}
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{backNav.label}</span>
            </button>
            {(onRefresh || actions) && (
              <div className="flex flex-wrap items-center gap-2">
                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={isRefreshing || !isOnline}
                    aria-label="Refresh admin data"
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100 hover:text-black disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                )}
                {actions}
              </div>
            )}
          </div>
        )}

        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-balance text-neutral-950 sm:text-3xl dark:text-white">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
          )}
        </div>

        {userRole === 'manager' && (
          <div className="flex items-start gap-2.5 rounded-lg bg-neutral-100/80 px-4 py-3 text-xs text-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
            <p>
              <span className="font-semibold text-black dark:text-white">
                Centre manager ({formatManagerRightsSummary(userRole, userPermissions)}).
              </span>{' '}
              {managerReadOnlyNote ||
                'Your enabled rights are active across the workspace and admin tools. Additional rights or manager assignments require an administrator.'}
            </p>
          </div>
        )}

        {isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50/80 px-4 py-3 text-xs font-medium text-red-800 dark:bg-red-950/35 dark:text-red-300"
          >
            <span>{errorText}</span>
            {onRetry && (
              <button type="button" onClick={onRetry} className={ADMIN_ROW_DANGER}>
                Try again
              </button>
            )}
          </div>
        )}

        {children}
      </main>
    </>
  );
};

const AdminShellMainRegion: React.FC<AdminShellMainRegionProps> = ({
  store,
  fallbackTitle,
  children,
  ...chromeProps
}) => {
  const pageConfig = useSyncExternalStore(store.subscribe, store.getSnapshot);

  if (!pageConfig) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>
    );
  }

  return (
    <AdminMainArea
      {...chromeProps}
      config={{
        ...pageConfig,
        title: pageConfig.title || fallbackTitle,
      }}
    >
      {children}
    </AdminMainArea>
  );
};

const AdminChromeScaffold: React.FC<{
  mode: 'shell' | 'standalone';
  standaloneConfig?: AdminShellPageConfig;
  store?: AdminShellStore;
  children: React.ReactNode;
}> = ({mode, standaloneConfig, store, children}) => {
  const {user, isAuthLoading, isOnline, wsConnected} = useHuduma();
  const navigate = useNavigate();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const currentHref = useRouterState({select: (s) => s.location.href});
  const prefersReducedMotion = useReducedMotion();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [adminMenu, setAdminMenu] = useState<{x: number; y: number} | null>(null);

  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';
  const {data} = useAdminOverviewQuery(Boolean(user && hasMonitorAccess));
  const {attention} = useAdminAttention();

  useEffect(() => {
    setMobileNavOpen(false);
    setAdminMenu(null);
  }, [pathname]);

  useLayoutEffect(() => {
    if (mode === 'shell' && typeof window !== 'undefined' && window.scrollY > 0) {
      window.scrollTo({top: 0, behavior: 'auto'});
    }
  }, [mode, pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const leftDrawerSwipe = useHorizontalSwipe({
    enabled: mobileNavOpen,
    allowLeft: true,
    allowRight: false,
    onSwipeLeft: () => setMobileNavOpen(false),
  });

  const canManageDepartments = hasAdminRight(user, 'canManageDepartments');
  const canManageUsers = hasAdminRight(user, 'canManageUsers');
  const canManageSettings = hasAdminRight(user, 'canManageSettings');

  const pendingDepartmentsCount = useMemo(() => {
    if (data?.departments) {
      return data.departments.filter((d) => !d.isGeneral && d.isApproved === false).length;
    }
    return data?.kpis?.pendingDepartments ?? attention?.counts.pendingDepartments ?? 0;
  }, [data, attention]);

  const pendingVerificationsCount = useMemo(() => {
    if (data) {
      const phone = (data.phoneChangeRequests || []).filter((r) => r.status === 'pending').length;
      const nid = (data.nationalIdVerifications || []).filter(
        (v) => v.status === 'pending_review',
      ).length;
      const exportsCount = (data.dataExportRequests || []).filter(
        (r) => r.status === 'pending',
      ).length;
      return phone + nid + exportsCount;
    }
    if (attention) {
      return (
        attention.counts.pendingPhoneChanges +
        attention.counts.pendingNationalIdVerifications +
        attention.counts.pendingDataExports
      );
    }
    return 0;
  }, [data, attention]);

  const adminAttentionCount = pendingDepartmentsCount + pendingVerificationsCount;

  const navGroups = useMemo<NavGroup[]>(() => {
    const groups: NavGroup[] = [
      {
        id: 'operations',
        heading: 'Operations',
        items: [
          {
            to: '/admin/messages',
            label: 'Messages',
            icon: MessageSquare,
          },
          {
            to: '/admin/departments',
            label: 'Service desks',
            icon: Building2,
            badge: pendingDepartmentsCount,
            matchPrefix: ['/admin/departments'],
          },
          {
            to: '/admin/chatrooms',
            label: 'Chatrooms',
            icon: MessagesSquare,
          },
          {
            to: '/admin/events',
            label: 'Events',
            icon: CalendarDays,
          },
          {
            to: '/admin/broadcasts',
            label: 'Broadcasts',
            icon: Megaphone,
          },
          {
            to: '/admin/posters',
            label: 'QR Posters',
            icon: QrCode,
          },
          ...(canManageSettings
            ? [
                {
                  to: '/admin/sponsors',
                  label: 'Sponsors & ads',
                  icon: Handshake,
                  matchPrefix: ['/admin/sponsors'],
                } satisfies NavItem,
              ]
            : []),
        ],
      },
      {
        id: 'members',
        heading: 'Members & Compliance',
        items: [
          {
            to: '/admin/users',
            label: 'Users directory',
            icon: Users,
            matchPrefix: ['/admin/users'],
          },
          {
            to: '/admin/verifications',
            label: 'Verifications & requests',
            icon: FileCheck2,
            badge: pendingVerificationsCount,
          },
          ...(canManageUsers || canManageSettings || hasMonitorAccess
            ? [
                {
                  to: '/admin/audit-log',
                  label: 'Audit trail',
                  icon: History,
                } satisfies NavItem,
              ]
            : []),
        ],
      },
      {
        id: 'configuration',
        heading: 'Configuration',
        items: [
          {
            to: '/admin/settings',
            label: 'Centre & appearance',
            icon: SlidersHorizontal,
            exact: true,
          },
          {
            to: '/admin/settings/delivery',
            label: 'Email & alerts',
            icon: Bell,
            exact: true,
          },
          {
            to: '/admin/settings/privacy',
            label: 'Biometrics & DPA',
            icon: ShieldCheck,
            exact: true,
          },
          ...(user?.role === 'admin'
            ? [
                {
                  to: '/admin/settings/database',
                  label: 'Database & Env',
                  icon: Database,
                  exact: true,
                } satisfies NavItem,
                {
                  to: '/info',
                  label: 'System info',
                  icon: Info,
                  exact: true,
                } satisfies NavItem,
              ]
            : []),
        ],
      },
    ];
    return groups;
  }, [
    user?.role,
    pendingDepartmentsCount,
    pendingVerificationsCount,
    canManageUsers,
    canManageSettings,
    hasMonitorAccess,
  ]);

  const sidebarPaths = useMemo(() => {
    const paths = new Set<string>();
    paths.add('/admin');
    for (const group of navGroups) {
      for (const item of group.items) {
        paths.add(item.to);
      }
    }
    return paths;
  }, [navGroups]);

  const normalizedPathname = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const isOverview = normalizedPathname === '/admin';
  const isSidebarListedPage = sidebarPaths.has(normalizedPathname);
  const workplaceOriginHref = useMemo(
    () => (isOverview ? null : findAdminWorkplaceOrigin(currentHref)),
    [isOverview, currentHref],
  );
  const showAdminChrome =
    (mode === 'standalone' || (!isAuthLoading && hasMonitorAccess)) &&
    isSidebarListedPage &&
    (isOverview || !workplaceOriginHref);

  const mainSwipe = useHorizontalSwipe({
    enabled: showAdminChrome && !mobileNavOpen && !adminMenu,
    allowRight: true,
    allowLeft: false,
    onSwipeRight: () => setMobileNavOpen(true),
  });

  const isNavItemActive = (item: NavItem) => {
    if (item.exact) return normalizedPathname === item.to;
    if (item.matchPrefix?.some((p) => normalizedPathname === p || normalizedPathname.startsWith(`${p}/`))) {
      return true;
    }
    return normalizedPathname === item.to || normalizedPathname.startsWith(`${item.to}/`);
  };

  const activeMatch = useMemo<{group: NavGroup | null; item: NavItem | undefined}>(() => {
    if (isOverview) {
      return {
        group: null,
        item: {
          to: '/admin',
          label: 'Overview',
          icon: LayoutDashboard,
          exact: true,
        },
      };
    }
    for (const group of navGroups) {
      for (const item of group.items) {
        if (isNavItemActive(item)) {
          return {group, item};
        }
      }
    }
    return {group: null, item: undefined};
  }, [navGroups, isOverview, normalizedPathname]);

  const ActiveIcon = isOverview ? LayoutDashboard : activeMatch.item?.icon || LayoutDashboard;
  const centreName = data?.branding?.centerName || 'Huduma Centre';

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({...prev, [id]: !prev[id]}));
  };

  const openHeaderMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (adminMenu) {
      setAdminMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setAdminMenu({x: rect.left, y: rect.bottom + 4});
  };

  const adminHeaderMenuItems = useMemo<MenuEntry[]>(() => {
    const items: MenuEntry[] = [
      {id: 'adm-hdr', heading: centreName},
      {
        id: 'adm-workplace',
        label: 'Workplace chat',
        icon: <MessageSquare />,
        onSelect: () => void navigate({to: '/channels/$channelId', params: {channelId: 'general'}}),
      },
      {
        id: 'adm-events',
        label: 'Centre events',
        icon: <CalendarDays />,
        onSelect: () => void navigate({to: '/events'}),
      },
      {
        id: 'adm-directory',
        label: 'Huduma Centre directory',
        icon: <Building2 />,
        onSelect: () => void navigate({to: '/centre'}),
      },
    ];
    if (canManageDepartments) {
      items.push({
        id: 'adm-desk-settings',
        label: 'Desk settings',
        icon: <Building2 />,
        onSelect: () => void navigate({to: '/department-settings'}),
      });
    }
    items.push(
      {id: 'adm-sep', separator: true},
      ...(user?.role === 'admin'
        ? [
            {
              id: 'adm-info',
              label: 'System info',
              icon: <Info />,
              onSelect: () => void navigate({to: '/info'}),
            } satisfies MenuEntry,
          ]
        : []),
      {
        id: 'adm-account',
        label: 'Account settings',
        icon: <Settings />,
        onSelect: () => void navigate({to: '/settings'}),
      },
    );
    return items;
  }, [centreName, canManageDepartments, user?.role, navigate]);

  const operationsActive = activeMatch.group?.id === 'operations';
  const membersActive = activeMatch.group?.id === 'members';
  const configActive = activeMatch.group?.id === 'configuration';

  const navigateAndClose = (to: string) => {
    setMobileNavOpen(false);
    void navigate({to});
  };

  const sidebarContent = (
    <div className="flex h-full bg-white/95 backdrop-blur-md dark:bg-neutral-950/95">
      {/* Workplace-matching 72px left rail */}
      <nav
        aria-label="Admin domains"
        className="flex w-[72px] shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-100/95 py-3 dark:border-neutral-800 dark:bg-neutral-900/95"
      >
        <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto px-3 pb-2">
          <RailButton
            label={`${centreName} · Return to workplace`}
            accentColor="#059669"
            onClick={() => {
              setMobileNavOpen(false);
              void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
            }}
          >
            <CentreLogo
              logoUrl={data?.branding?.logoUrl}
              centerName={centreName}
              alt={centreName}
              size="md"
              framed={false}
              className="h-full w-full border-0"
            />
          </RailButton>

          <div className="my-1 h-0.5 w-8 rounded-full bg-neutral-300 dark:bg-neutral-700" />

          <RailButton
            label="Overview"
            active={isOverview}
            accentColor="#DC2626"
            onClick={() => navigateAndClose('/admin')}
          >
            <LayoutDashboard className="h-5 w-5" aria-hidden />
          </RailButton>

          <RailButton
            label="Operations"
            active={operationsActive}
            accentColor="#059669"
            badge={pendingDepartmentsCount > 0 ? pendingDepartmentsCount : undefined}
            onClick={() => navigateAndClose('/admin/messages')}
          >
            <Building2 className="h-5 w-5" aria-hidden />
          </RailButton>

          <RailButton
            label="Members & Compliance"
            active={membersActive}
            accentColor="#DC2626"
            badge={pendingVerificationsCount > 0 ? pendingVerificationsCount : undefined}
            onClick={() => navigateAndClose('/admin/users')}
          >
            <Users className="h-5 w-5" aria-hidden />
          </RailButton>

          <RailButton
            label="Configuration"
            active={configActive}
            accentColor="#059669"
            onClick={() => navigateAndClose('/admin/settings')}
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden />
          </RailButton>
        </div>
      </nav>

      {/* Workplace-matching 240px section list */}
      <div className="flex w-60 min-w-0 flex-1 flex-col bg-neutral-50/92 dark:bg-neutral-950/92">
        <button
          type="button"
          data-admin-menu-toggle
          onClick={openHeaderMenu}
          onContextMenu={openHeaderMenu}
          aria-expanded={Boolean(adminMenu)}
          aria-haspopup="menu"
          aria-label="Admin console menu"
          title="Open console menu"
          className={`flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-neutral-200 pl-4 pr-3 text-left select-none transition hover:bg-neutral-100/80 dark:border-neutral-800 dark:hover:bg-neutral-900/80 ${
            adminMenu ? 'bg-neutral-100/90 dark:bg-neutral-900' : ''
          } ${ADMIN_FOCUS_RING}`}
        >
          <span className="min-w-0 truncate font-display text-[15px] font-bold text-black dark:text-white">
            Admin console
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {adminAttentionCount > 0 && (
              <span
                aria-label={`${adminAttentionCount} admin updates need attention`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
              >
                {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
              </span>
            )}
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-150 dark:text-neutral-400 ${
                adminMenu ? 'rotate-180 text-black dark:text-white' : ''
              }`}
            />
          </span>
        </button>

        <nav aria-label="Admin sections" className="flex-1 overflow-y-auto px-2 pb-3">
          {/* Quick workspace switch row mirroring workplace's top Events entry */}
          <div className="pt-2">
            <Link
              to="/admin"
              onClick={() => setMobileNavOpen(false)}
              aria-current={isOverview ? 'page' : undefined}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition [@media(pointer:coarse)]:py-2 ${ADMIN_FOCUS_RING} ${
                isOverview
                  ? 'bg-neutral-200/80 font-semibold text-black dark:bg-neutral-800 dark:text-white'
                  : 'text-neutral-700 hover:bg-neutral-200/50 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800/60 dark:hover:text-white'
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center text-neutral-500 dark:text-neutral-400">
                <LayoutDashboard className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">Overview</span>
            </Link>
          </div>

          {navGroups.map((group) => {
            const collapsed = Boolean(collapsedSections[group.id]);
            return (
              <React.Fragment key={group.id}>
                <CategoryHeader
                  label={group.heading}
                  count={group.items.length}
                  collapsible
                  collapsed={collapsed}
                  onToggle={() => toggleSection(group.id)}
                  controlsId={`admin-nav-${group.id}`}
                />
                {!collapsed && (
                  <div id={`admin-nav-${group.id}`} className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileNavOpen(false)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition [@media(pointer:coarse)]:py-2 ${ADMIN_FOCUS_RING} ${
                            active
                              ? 'bg-neutral-200/80 font-semibold text-black dark:bg-neutral-800 dark:text-white'
                              : 'text-neutral-600 hover:bg-neutral-200/50 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-white'
                          }`}
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center text-neutral-500 dark:text-neutral-400">
                            <Icon aria-hidden className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span
                              aria-label={`${item.badge} pending`}
                              className="font-mono text-[11px] font-bold text-red-600 tabular-nums dark:text-red-400"
                            >
                              {item.badge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Workplace-matching bottom user panel */}
        <div
          data-user-menu-panel
          className="flex shrink-0 items-center gap-1 border-t border-neutral-200 bg-neutral-100/95 px-2 py-2 dark:border-neutral-800 dark:bg-neutral-900/95"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1">
            <UserAvatar
              name={user?.name || 'Admin'}
              color={user?.avatarColor || '#DC2626'}
              src={user?.avatarUrl}
              size="sm"
              online={wsConnected}
            />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-semibold text-black dark:text-white">
                {user?.name || 'Admin'}
              </div>
              <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                {wsConnected
                  ? user?.role === 'manager'
                    ? formatManagerRightsSummary(user.role, user.permissions)
                    : roleLabel(user?.role)
                  : isOnline
                    ? 'Connecting…'
                    : 'Offline'}
              </div>
            </div>
          </div>
          <IconButton
            label="Account settings"
            onClick={() => {
              setMobileNavOpen(false);
              void navigate({to: '/settings'});
            }}
          >
            <Settings className="h-4 w-4" />
          </IconButton>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <div className="flex min-h-screen">
        {showAdminChrome && (
          <>
            {/* Desktop Workplace-style Sidebar */}
            <aside
              aria-label="Admin navigation"
              className="hidden h-dvh shrink-0 lg:sticky lg:top-0 lg:flex"
            >
              {sidebarContent}
            </aside>

            {/* Mobile Drawer (swipe left to close, matching workplace) */}
            <AnimatePresence>
              {mobileNavOpen && (
                <div className="fixed inset-0 z-40 flex lg:hidden">
                  <motion.div
                    initial={prefersReducedMotion ? false : {opacity: 0}}
                    animate={{opacity: 1}}
                    exit={prefersReducedMotion ? undefined : {opacity: 0}}
                    onClick={() => setMobileNavOpen(false)}
                    className="fixed inset-0 bg-black/40 backdrop-blur-xs"
                    aria-hidden
                  />
                  <motion.aside
                    role="dialog"
                    aria-modal="true"
                    aria-label="Mobile admin navigation"
                    initial={prefersReducedMotion ? false : {x: -320}}
                    animate={{x: Math.min(0, leftDrawerSwipe.dragOffsetX)}}
                    exit={prefersReducedMotion ? undefined : {x: -320}}
                    transition={
                      leftDrawerSwipe.dragOffsetX < 0
                        ? {duration: 0}
                        : {type: 'spring', damping: 28, stiffness: 280}
                    }
                    {...leftDrawerSwipe.handlers}
                    className="relative z-10 flex h-dvh max-w-[92vw] shadow-2xl"
                  >
                    {sidebarContent}
                  </motion.aside>
                </div>
              )}
            </AnimatePresence>
          </>
        )}

        {/* Main column (swipe right from content to open mobile nav) */}
        <div {...mainSwipe.handlers} className="flex min-w-0 flex-1 flex-col">
          {mode === 'shell' && store ? (
            <AdminShellMainRegion
              store={store}
              showAdminChrome={showAdminChrome}
              ActiveIcon={ActiveIcon}
              activeGroupHeading={activeMatch.group?.heading}
              adminAttentionCount={adminAttentionCount}
              onOpenMobileNav={() => setMobileNavOpen(true)}
              isOnline={isOnline}
              centreName={centreName}
              isSidebarListedPage={isSidebarListedPage}
              isOverview={isOverview}
              workplaceOriginHref={workplaceOriginHref}
              fallbackTitle={activeMatch.item?.label || 'Admin console'}
              userRole={user?.role}
              userPermissions={user?.permissions}
              isAuthenticated={Boolean(user)}
            >
              {children}
            </AdminShellMainRegion>
          ) : (
            <AdminMainArea
              showAdminChrome={showAdminChrome}
              ActiveIcon={ActiveIcon}
              activeGroupHeading={activeMatch.group?.heading}
              adminAttentionCount={adminAttentionCount}
              onOpenMobileNav={() => setMobileNavOpen(true)}
              isOnline={isOnline}
              centreName={centreName}
              isSidebarListedPage={isSidebarListedPage}
              isOverview={isOverview}
              workplaceOriginHref={workplaceOriginHref}
              userRole={user?.role}
              userPermissions={user?.permissions}
              isAuthenticated={Boolean(user)}
              config={standaloneConfig || {title: 'Admin console'}}
            >
              {children}
            </AdminMainArea>
          )}
        </div>
      </div>

      {adminMenu && (
        <MessageContextMenu
          x={adminMenu.x}
          y={adminMenu.y}
          ariaLabel="Admin console menu"
          ignoreOutsideSelector="[data-admin-menu-toggle]"
          items={adminHeaderMenuItems}
          onClose={() => setAdminMenu(null)}
        />
      )}
    </div>
  );
};

/**
 * Persistent parent route shell for `/admin/*` pages so moving between admin
 * sections never unmounts the sidebar, top bar, or layout chrome.
 */
export const AdminShell: React.FC = () => {
  const storeRef = useRef<AdminShellStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new AdminShellStore();
  }

  return (
    <AdminShellContext.Provider value={storeRef.current}>
      <AdminChromeScaffold mode="shell" store={storeRef.current}>
        <Outlet />
      </AdminChromeScaffold>
    </AdminShellContext.Provider>
  );
};

export const AdminLayout: React.FC<AdminChromeFrameProps> = ({children, ...config}) => {
  const shellStore = useContext(AdminShellContext);
  const ownerIdRef = useRef<symbol>(Symbol('admin-layout-owner'));

  useLayoutEffect(() => {
    if (!shellStore) return;
    const ownerId = ownerIdRef.current;
    shellStore.setConfig(ownerId, config);
  });

  useLayoutEffect(() => {
    if (!shellStore) return;
    const ownerId = ownerIdRef.current;
    return () => {
      shellStore.clearConfig(ownerId);
    };
  }, [shellStore]);

  if (shellStore) {
    return <>{children}</>;
  }

  return (
    <AdminChromeScaffold mode="standalone" standaloneConfig={config}>
      {children}
    </AdminChromeScaffold>
  );
};
