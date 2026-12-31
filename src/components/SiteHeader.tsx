import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronDown,
  Compass,
  Handshake,
  Info,
  LogOut,
  Settings,
  Shield,
} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useLanguage} from '../context/LanguageContext.tsx';
import {api, type AppBranding} from '../lib/api.ts';
import {formatManagerRightsSummary} from '../lib/permissions.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {HudumaLogo, HudumaWordmark} from './HudumaLogo.tsx';
import {UserAvatar} from './ui/avatar.tsx';
import {Button} from './ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from './ui/dropdown-menu.tsx';

export type NavTabKey =
  | 'login'
  | 'citizen'
  | 'department'
  | 'info'
  | 'centre'
  | 'charter'
  | 'none';

interface SiteHeaderProps {
  branding?: AppBranding;
  activeTab?: NavTabKey;
  isFirstRunSetup?: boolean;
  joinSlug?: string;
  /**
   * Float over the page (e.g. a hero image): transparent with light text at the top,
   * then a frosted, sticky bar once the page scrolls.
   */
  overlay?: boolean;
  /**
   * Float fixed over a standard light/dark page surface: transparent and borderless at the top
   * with surface-contrast text, then a frosted bar once the page scrolls.
   */
  floating?: boolean;
  /** Hide the Explore dropdown button from the navigation bar. */
  hideExplore?: boolean;
  /** Hide the middle primary navigation links. */
  hideNav?: boolean;
}

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  activeTab = 'none',
  isFirstRunSetup = false,
  joinSlug,
  overlay = false,
  floating = false,
  hideExplore = false,
  hideNav = false,
}) => {
  const navigate = useNavigate();
  const {user, logout} = useHuduma();
  const {lang, setLang, t} = useLanguage();
  const {attentionCount: adminAttentionCount} = useAdminAttention();
  const scrolled = useScrolled();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const {data: partnerOverview} = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyPartnerOverview(),
    staleTime: 60_000,
    retry: false,
  });

  const isPartnerManager = Boolean(partnerOverview?.isPartnerManager);

  const centreIsConfigured = Boolean(bootstrap?.hasAdmin);
  const effectiveFirstRunSetup = isFirstRunSetup || Boolean(bootstrap && !bootstrap.hasAdmin);

  const isFixedHeader = overlay || floating;
  // "Light" = white text over a dark hero. Only while overlaying a dark hero and not yet scrolled.
  const light = overlay && !scrolled;
  const transparentAtTop = isFixedHeader && !scrolled;

  const linkClass = (active: boolean) =>
    `relative whitespace-nowrap py-1 transition-colors ${FOCUS_RING} ${
      light
        ? active
          ? 'font-semibold text-white'
          : 'text-white/80 hover:text-white'
        : active
          ? 'font-semibold text-black dark:text-white'
          : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
    } ${
      active
        ? `after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:rounded-full ${
            light ? 'after:bg-white' : 'after:bg-red-600'
          }`
        : ''
    }`;

  const renderPrimaryControl = () => {
    if (user) {
      const roleTitle =
        user.role === 'admin'
          ? 'Administrator'
          : user.role === 'manager'
            ? `Manager · ${formatManagerRightsSummary(user.role, user.permissions)}`
            : user.role === 'department'
              ? 'Department officer'
              : 'Citizen account';

      return (
        <DropdownMenu
          align="right"
          label="Account actions"
          menuClassName="w-60"
          trigger={({open, toggle}) => (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label={`Account menu for ${user.name}`}
              className={`flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border pl-1.5 pr-2.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                light
                  ? 'border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20'
                  : 'border-neutral-200 bg-white text-black hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-neutral-500'
              }`}
            >
              <UserAvatar name={user.name} color={user.avatarColor} src={user.avatarUrl} size="xs" />
              <span className="hidden max-w-[120px] truncate sm:inline">{user.name}</span>
              <span className="sm:hidden">Account</span>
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
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  open ? 'rotate-180' : ''
                } ${light ? 'text-white/80' : open ? 'text-red-600' : 'text-neutral-500 dark:text-neutral-400'}`}
              />
            </button>
          )}
        >
          {({close}) => (
            <>
              <div className="border-b border-neutral-100 px-3.5 py-2.5 dark:border-neutral-800">
                <div className="truncate text-xs font-bold text-black dark:text-white">{user.name}</div>
                <div className="mt-0.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">{roleTitle}</div>
              </div>

              <DropdownMenuItem
                icon={<Compass className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                onClick={() => {
                  close();
                  void navigate({to: '/centre'});
                }}
              >
                Service directory
              </DropdownMenuItem>

              {centreIsConfigured && (
                <>
                  <DropdownMenuItem
                    icon={<Building2 className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/departments'});
                    }}
                  >
                    Service desks
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    icon={<CalendarDays className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                    onClick={() => {
                      close();
                      void navigate({to: '/events'});
                    }}
                  >
                    Centre events
                  </DropdownMenuItem>
                </>
              )}

              {(user.role === 'admin' || user.role === 'manager') && (
                <DropdownMenuItem
                  icon={<Shield className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                  description={
                    adminAttentionCount > 0
                      ? `${adminAttentionCount} ${adminAttentionCount === 1 ? 'update needs' : 'updates need'} attention`
                      : undefined
                  }
                  trailing={
                    adminAttentionCount > 0 ? (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-[11px] font-bold text-white tabular-nums">
                        {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
                      </span>
                    ) : undefined
                  }
                  onClick={() => {
                    close();
                    void navigate({to: '/admin'});
                  }}
                >
                  Admin console
                </DropdownMenuItem>
              )}

              {user.role === 'department' && (
                <DropdownMenuItem
                  icon={<Building2 className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/department-settings'});
                  }}
                >
                  Desk settings
                </DropdownMenuItem>
              )}

              {isPartnerManager && (
                <DropdownMenuItem
                  icon={<Handshake className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />}
                  onClick={() => {
                    close();
                    void navigate({to: '/partner'});
                  }}
                >
                  Partner portal
                </DropdownMenuItem>
              )}

              <DropdownMenuItem
                icon={<Settings className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />}
                onClick={() => {
                  close();
                  void navigate({to: '/settings'});
                }}
              >
                Account settings
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                danger
                icon={<LogOut className="h-3.5 w-3.5" />}
                onClick={() => {
                  close();
                  logout();
                  void navigate({to: '/login'});
                }}
              >
                Sign out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenu>
      );
    }

    // The login page already is the sign-in screen.
    if (activeTab === 'login') return null;

    if (effectiveFirstRunSetup) {
      return (
        <Button size="sm" onClick={() => void navigate({to: '/login'})}>
          <span>Start setup</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      );
    }

    return (
      <Button
        size="sm"
        onClick={() =>
          void navigate({to: '/login', search: joinSlug ? {join: joinSlug} : undefined})
        }
      >
        <span>Sign in</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    );
  };

  const brand = (
    <>
      <HudumaLogo alt="" size="sm" />
      <span
        className={`hidden min-[440px]:inline ${light ? '[&_*]:!text-white' : ''}`}
      >
        <HudumaWordmark className="text-base sm:text-lg" />
      </span>
    </>
  );
  const brandClass = `flex min-w-0 shrink-0 items-center gap-2 whitespace-nowrap rounded-md ${FOCUS_RING}`;

  return (
    <header
      className={`${isFixedHeader ? 'fixed inset-x-0' : 'sticky'} top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-300 motion-reduce:transition-none ${
        transparentAtTop
          ? 'border-transparent bg-transparent'
          : 'border-neutral-200/70 bg-white/75 shadow-sm backdrop-blur-xl backdrop-saturate-150 supports-[not(backdrop-filter)]:bg-white/95 dark:border-neutral-800/80 dark:bg-neutral-950/80 dark:supports-[not(backdrop-filter)]:bg-neutral-950/95'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-8 sm:px-6">
        <Link
          to={centreIsConfigured ? '/centre' : '/info'}
          aria-label="Huduma Guide service directory"
          className={brandClass}
        >
          {brand}
        </Link>

        {centreIsConfigured && !hideNav && (
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-3 text-xs font-medium sm:gap-6 sm:text-sm"
          >
            <Link
              to="/centre"
              aria-current={activeTab === 'centre' ? 'page' : undefined}
              className={`${hideExplore ? 'inline' : 'hidden sm:inline'} shrink-0 ${linkClass(activeTab === 'centre')}`}
            >
              {t('Directory', 'Orodha')}
            </Link>

            <Link
              to="/charter"
              aria-current={activeTab === 'charter' ? 'page' : undefined}
              className={`${hideExplore ? 'inline' : 'hidden sm:inline'} shrink-0 ${linkClass(activeTab === 'charter')}`}
            >
              {t('Service Charter', 'Mkataba')}
            </Link>

            {!hideExplore && (
              <Link
                to="/events"
                className={`hidden shrink-0 md:inline ${linkClass(false)}`}
              >
                {t('Events', 'Matukio')}
              </Link>
            )}

            <Link
              to="/info"
              aria-current={activeTab === 'info' ? 'page' : undefined}
              className={`${hideExplore ? 'inline' : 'hidden md:inline'} shrink-0 ${linkClass(activeTab === 'info')}`}
            >
              {t('About', 'Kuhusu')}
            </Link>

            {!hideExplore && (
              <div className="md:hidden">
                <DropdownMenu
                  align="left"
                  label="Explore Huduma Guide"
                  menuClassName="w-56"
                  trigger={({open, toggle}) => (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-expanded={open}
                      aria-haspopup="menu"
                      className={`inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors [@media(pointer:coarse)]:min-h-[40px] ${FOCUS_RING} ${
                        light
                          ? 'text-white/85 hover:bg-white/10 hover:text-white'
                          : 'text-neutral-700 hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <Compass aria-hidden className="h-3.5 w-3.5 sm:hidden" />
                      <span>Explore</span>
                      <ChevronDown
                        aria-hidden
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                >
                  {({close}) => (
                    <>
                      <DropdownMenuLabel>Huduma Guide directory</DropdownMenuLabel>
                      <DropdownMenuItem
                        icon={<Building2 className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/centre'});
                        }}
                      >
                        Service directory
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={<Compass className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/charter'});
                        }}
                      >
                        Service Charter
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
                      <DropdownMenuItem
                        icon={<Info className="h-3.5 w-3.5" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/info'});
                        }}
                      >
                        About Huduma Guide
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenu>
              </div>
            )}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div
            role="group"
            aria-label="Language"
            className={`inline-flex h-8 shrink-0 items-center rounded-md border p-0.5 font-mono text-[11px] font-semibold ${
              light
                ? 'border-white/25 bg-white/10 text-white backdrop-blur'
                : 'border-neutral-200 bg-neutral-100/80 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400'
            }`}
          >
            {(['en', 'sw'] as const).map((code) => {
              const active = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-pressed={active}
                  title={code === 'en' ? 'English' : 'Kiswahili'}
                  className={`rounded px-1.5 py-0.5 uppercase transition ${
                    active
                      ? light
                        ? 'bg-white text-black'
                        : 'bg-white text-black shadow-2xs dark:bg-neutral-700 dark:text-white'
                      : light
                        ? 'text-white/75 hover:text-white'
                        : 'hover:text-black dark:hover:text-white'
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>
          {renderPrimaryControl()}
        </div>
      </div>
    </header>
  );
};