import {Link, useRouterState} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  ChevronRight,
  Eye,
  FileCheck2,
  History,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageSquare,
  MessagesSquare,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useAdminOverviewQuery} from '../lib/adminHelpers.ts';
import {formatManagerRightsSummary, hasAdminRight} from '../lib/permissions.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {ADMIN_FOCUS_RING, ADMIN_ROW_DANGER, ADMIN_ROW_NEUTRAL} from './AdminUiPrimitives.tsx';
import {CentreLogo} from './HudumaLogo.tsx';

export interface AdminBreadcrumb {
  label: string;
  to?: string;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  badge?: number;
  exact?: boolean;
  matchPrefix?: string[];
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

export const AdminLayout: React.FC<{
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
}> = ({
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
  children,
}) => {
  const {user, isOnline} = useHuduma();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';
  const {data} = useAdminOverviewQuery(Boolean(user && hasMonitorAccess));
  const {attention} = useAdminAttention();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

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

  const navGroups = useMemo<NavGroup[]>(() => {
    const groups: NavGroup[] = [
      {
        heading: 'Dashboard',
        items: [
          {
            to: '/admin',
            label: 'Overview',
            icon: LayoutDashboard,
            exact: true,
          },
        ],
      },
      {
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
        ],
      },
      {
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
        ],
      },
    ];
    return groups;
  }, [
    pendingDepartmentsCount,
    pendingVerificationsCount,
    canManageUsers,
    canManageSettings,
    hasMonitorAccess,
  ]);

  const isNavItemActive = (item: NavItem) => {
    if (item.exact) return pathname === item.to;
    if (item.matchPrefix?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      return true;
    }
    return pathname === item.to || pathname.startsWith(`${item.to}/`);
  };

  const centreName = data?.branding?.centerName || 'Huduma Centre';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white/92 backdrop-blur-md dark:bg-neutral-950/90">
      <div className="relative flex h-14 shrink-0 items-center justify-between gap-2 border-b border-neutral-200/80 px-4 dark:border-neutral-800/80">
        <span aria-hidden className="absolute inset-x-0 top-0 flex h-[2.5px]">
          <span className="flex-1 bg-neutral-900 dark:bg-neutral-700" />
          <span className="flex-1 bg-emerald-700" />
          <span className="flex-1 bg-red-600" />
        </span>
        <Link
          to="/admin"
          className={`flex min-w-0 items-center gap-2.5 rounded-md py-1 ${ADMIN_FOCUS_RING}`}
        >
          <CentreLogo logoUrl={data?.branding?.logoUrl} centerName={centreName} size="sm" />
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold tracking-tight text-neutral-950 dark:text-white">
              Admin Console
            </div>
            <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
              {centreName}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className={`rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-black lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Admin sections" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.heading}>
            <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
              {group.heading}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item);
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className={`group flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] transition ${ADMIN_FOCUS_RING} ${
                        active
                          ? 'bg-neutral-100 font-semibold text-neutral-950 dark:bg-neutral-900 dark:text-white'
                          : 'font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900/60 dark:hover:text-neutral-100'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          aria-hidden
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            active
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-neutral-400 group-hover:text-neutral-700 dark:text-neutral-500 dark:group-hover:text-neutral-300'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          aria-label={`${item.badge} pending`}
                          className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-amber-600 px-1.5 font-mono text-[10px] font-bold text-white tabular-nums"
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-neutral-200 p-3 dark:border-neutral-800">
        {canManageDepartments && (
          <Link
            to="/department-settings"
            className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
            <span className="truncate">Desk settings</span>
          </Link>
        )}
        <Link
          to="/settings"
          className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
        >
          <Settings className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
          <span className="truncate">Account settings</span>
        </Link>
        <Link
          to="/channels/$channelId"
          params={{channelId: 'general'}}
          className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-200 dark:hover:bg-neutral-900 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">Return to workspace</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Admin navigation"
          className="hidden w-64 shrink-0 border-r border-neutral-200/80 lg:sticky lg:top-0 lg:block lg:h-screen dark:border-neutral-800/80"
        >
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileNavOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <motion.div
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                exit={{opacity: 0}}
                transition={{duration: 0.15}}
                onClick={() => setMobileNavOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
                aria-hidden
              />
              <motion.aside
                initial={{x: -260}}
                animate={{x: 0}}
                exit={{x: -260}}
                transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
                aria-label="Mobile admin navigation"
                className="relative z-10 h-full w-64 max-w-[82vw] border-r border-neutral-200 shadow-2xl dark:border-neutral-800"
              >
                {sidebarContent}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top sticky bar */}
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-neutral-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 dark:border-neutral-800/80 dark:bg-neutral-950/85">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white/90 text-neutral-700 hover:border-neutral-400 hover:text-black lg:hidden dark:border-neutral-800 dark:bg-neutral-900/90 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-white ${ADMIN_FOCUS_RING}`}
              >
                <Menu className="h-4 w-4" />
              </button>

              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
                <Link
                  to="/admin"
                  className="shrink-0 font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                >
                  Admin
                </Link>
                {(breadcrumbs && breadcrumbs.length > 0 ? breadcrumbs : [{label: title}]).map(
                  (crumb, idx, arr) => {
                    const isLast = idx === arr.length - 1;
                    return (
                      <React.Fragment key={`${crumb.label}-${idx}`}>
                        <ChevronRight
                          className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                          aria-hidden
                        />
                        {crumb.to && !isLast ? (
                          <Link
                            to={crumb.to}
                            className="truncate font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                          >
                            {crumb.label}
                          </Link>
                        ) : (
                          <span className="truncate font-semibold text-neutral-950 dark:text-white">
                            {crumb.label}
                          </span>
                        )}
                      </React.Fragment>
                    );
                  },
                )}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {updatedAt > 0 && (
                <span className="hidden text-xs tabular-nums text-neutral-500 sm:inline dark:text-neutral-400">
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
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
              )}
              {actions}
            </div>
          </header>

          {/* Main page content */}
          <main className={`mx-auto w-full ${maxWidthClassName} flex-1 space-y-8 px-4 py-6 sm:px-6 sm:py-8`}>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
                {title}
              </h1>
              {description && (
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
              )}
            </div>

            {user?.role === 'manager' && (
              <div className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-white/90 px-3.5 py-2.5 text-xs text-neutral-700 backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-900/75 dark:text-neutral-300">
                <Eye className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
                <p>
                  <span className="font-semibold text-black dark:text-white">
                    Centre manager ({formatManagerRightsSummary(user.role, user.permissions)}).
                  </span>{' '}
                  {managerReadOnlyNote ||
                    'Your enabled rights are active across the workspace and admin tools. Additional rights or manager assignments require an administrator.'}
                </p>
              </div>
            )}

            {isError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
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
        </div>
      </div>
    </div>
  );
};
