import {Link, useNavigate, useRouterState} from '@tanstack/react-router';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Compass,
  Menu,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {HudumaLogoMark, HudumaWordmark} from '../../components/HudumaLogo.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS, searchDirectoryServices} from '../catalog.ts';
import {localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';
import {OfflineIndicator} from './OfflineIndicator.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {TextSizeToggle} from './TextSizeToggle.tsx';

interface DirectoryShellProps {
  children: React.ReactNode;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const DirectoryShell: React.FC<DirectoryShellProps> = ({children}) => {
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const navigate = useNavigate();
  const {lang, t} = useLanguage();
  const {state, recordSearch} = useDirectoryState();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState('');
  const [headerFocused, setHeaderFocused] = useState(false);

  const bagCount = state.visitBag.length;
  const year = new Date().getFullYear();

  const headerSuggestions = useMemo(() => {
    if (!headerQuery.trim()) return [];
    return searchDirectoryServices(headerQuery).slice(0, 5);
  }, [headerQuery]);

  const submitHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerQuery.trim();
    if (q.length >= 2) recordSearch(q);
    setHeaderFocused(false);
    setMobileSearchOpen(false);
    void navigate({
      to: '/',
      search: q ? {q} : {},
    });
  };

  const navLinks = [
    {to: '/' as const, label: t('Services', 'Huduma'), match: (p: string) => p === '/'},
    {
      to: '/agencies' as const,
      label: t('Agencies', 'Mashirika'),
      match: (p: string) => p.startsWith('/agencies'),
    },
    {
      to: '/visit' as const,
      label: t('Visit Planner', 'Mpango wa Ziara'),
      match: (p: string) => p.startsWith('/visit'),
    },
    {
      to: '/charter' as const,
      label: t('Charter', 'Mkataba'),
      match: (p: string) => p.startsWith('/charter'),
    },
    {
      to: '/qr' as const,
      label: t('QR Pack', 'QR'),
      match: (p: string) => p.startsWith('/qr'),
    },
  ];

  const mobileTabs = [
    {
      to: '/' as const,
      label: t('Services', 'Huduma'),
      icon: Compass,
      match: (p: string) => p === '/',
    },
    {
      to: '/agencies' as const,
      label: t('Agencies', 'Mashirika'),
      icon: Building2,
      match: (p: string) => p.startsWith('/agencies'),
    },
    {
      to: '/visit' as const,
      label: t('Visit Bag', 'Mfuko'),
      icon: Briefcase,
      badge: bagCount,
      match: (p: string) => p.startsWith('/visit'),
    },
    {
      to: '/charter' as const,
      label: t('Charter', 'Mkataba'),
      icon: ShieldCheck,
      match: (p: string) => p.startsWith('/charter'),
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-950 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Clean top bar: Brand — Nav links — Global Search & Visit Bag CTA */}
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/95 print:hidden">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 px-4 sm:h-16 sm:gap-4 sm:px-6 lg:gap-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            onClick={() => setHeaderQuery('')}
            className={`flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-md ${FOCUS}`}
          >
            <HudumaLogoMark className="h-7 w-7 shrink-0" />
            <HudumaWordmark className="text-base sm:text-lg" />
          </Link>

          {/* Zone 2: Primary nav (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-5 lg:flex"
          >
            {navLinks.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 whitespace-nowrap py-1 text-sm font-medium transition-colors ${FOCUS} ${
                    active
                      ? 'border-b-2 border-red-600 text-neutral-950 dark:text-white'
                      : 'border-b-2 border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-950 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Quick global search + Visit Bag + mobile controls */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Desktop quick search bar (works from every page) */}
            <form
              onSubmit={submitHeaderSearch}
              role="search"
              className="relative hidden md:block"
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                aria-hidden
              />
              <input
                type="search"
                value={headerQuery}
                onFocus={() => setHeaderFocused(true)}
                onBlur={() => window.setTimeout(() => setHeaderFocused(false), 160)}
                onChange={(e) => setHeaderQuery(e.target.value)}
                placeholder={t('Search services…', 'Tafuta huduma…')}
                aria-label={t('Search Huduma services', 'Tafuta huduma za Huduma')}
                className="h-9 w-52 rounded-lg border border-neutral-300 bg-neutral-50 pl-8 pr-8 text-xs text-neutral-950 placeholder:text-neutral-500 transition-colors focus:w-64 focus:border-red-600 focus:bg-white focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-400 dark:focus:bg-neutral-950 [&::-webkit-search-cancel-button]:hidden"
              />
              {headerQuery && (
                <button
                  type="button"
                  onClick={() => setHeaderQuery('')}
                  aria-label={t('Clear search', 'Futa')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}

              {headerFocused && headerSuggestions.length > 0 && (
                <div className="absolute right-0 top-full z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
                  <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {headerSuggestions.map((rawSvc) => {
                      const svc = localizeService(rawSvc, lang);
                      return (
                        <li key={svc.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setHeaderFocused(false);
                              setHeaderQuery('');
                              void navigate({to: '/', search: {service: svc.id}});
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-neutral-950 dark:text-white">
                                {svc.name}
                              </p>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                {svc.agencyCode} · {svc.fee}
                              </p>
                            </div>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </form>

            {/* Mobile search trigger (>= 44x44px hit target) */}
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen((v) => !v);
                setMobileMenuOpen(false);
              }}
              aria-expanded={mobileSearchOpen}
              aria-label={t('Search services', 'Tafuta huduma')}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 transition-colors hover:bg-neutral-100 md:hidden dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900 ${FOCUS}`}
            >
              {mobileSearchOpen ? (
                <X className="h-4 w-4" aria-hidden />
              ) : (
                <Search className="h-4 w-4" aria-hidden />
              )}
            </button>

            {/* Visit Bag button (desktop/tablet top bar; on mobile Visit Bag lives in bottom tab bar) */}
            <Link
              to="/visit"
              className={`hidden h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-neutral-950 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 md:inline-flex dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {bagCount > 0
                  ? t(`Visit Bag (${bagCount})`, `Mfuko (${bagCount})`)
                  : t('Visit Bag', 'Mfuko wa Ziara')}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((v) => !v);
                setMobileSearchOpen(false);
              }}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 transition-colors hover:bg-neutral-100 lg:hidden dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900 ${FOCUS}`}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile quick search drawer */}
        {mobileSearchOpen && (
          <div className="border-t border-neutral-200 bg-neutral-50 px-4 py-3 md:hidden dark:border-neutral-800 dark:bg-neutral-900">
            <form onSubmit={submitHeaderSearch} role="search" className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                  aria-hidden
                />
                <input
                  type="search"
                  autoFocus
                  value={headerQuery}
                  onChange={(e) => setHeaderQuery(e.target.value)}
                  placeholder={t('Search ID, Good Conduct, KRA PIN…', 'Tafuta kitambulisho, KRA PIN…')}
                  className="h-11 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-10 text-base text-neutral-950 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                />
                {headerQuery && (
                  <button
                    type="button"
                    onClick={() => setHeaderQuery('')}
                    aria-label={t('Clear search', 'Futa')}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="h-11 shrink-0 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700"
              >
                {t('Search', 'Tafuta')}
              </button>
            </form>
            {headerSuggestions.length > 0 && (
              <ul className="mt-2 max-h-[55vh] divide-y divide-neutral-200 overflow-y-auto rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                {headerSuggestions.map((rawSvc) => {
                  const svc = localizeService(rawSvc, lang);
                  return (
                    <li key={svc.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileSearchOpen(false);
                          setHeaderQuery('');
                          void navigate({to: '/', search: {service: svc.id}});
                        }}
                        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                      >
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-neutral-950 dark:text-white">
                            {svc.name}
                          </span>
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {svc.agencyCode}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                          {svc.fee}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Mobile / tablet navigation sheet (secondary routes & overview) */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-neutral-200 bg-white px-4 py-3 shadow-sm lg:hidden dark:border-neutral-800 dark:bg-neutral-950"
          >
            <div className="flex flex-col divide-y divide-neutral-100 dark:divide-neutral-800">
              {navLinks.map((item) => {
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center justify-between text-sm font-medium ${
                      active
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.to === '/visit' && bagCount > 0 && (
                      <span className="font-mono text-xs tabular-nums text-neutral-500">
                        {bagCount}
                      </span>
                    )}
                  </Link>
                );
              })}
              <Link
                to="/manage"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center text-sm font-medium text-neutral-600 dark:text-neutral-400"
              >
                {t('Manage Centre', 'Simamia Kituo')}
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      <footer className="border-t border-neutral-200 bg-neutral-50/70 pb-20 md:pb-0 dark:border-neutral-800 dark:bg-neutral-950 print:hidden">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            <span className="font-semibold text-neutral-950 dark:text-white">Huduma Guide</span>
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            <span>{state.centreProfile.centerName}</span>
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            <span>
              {t('Helpline', 'Namba ya Msaada')}{' '}
              <a
                href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
                className="font-mono tabular-nums font-medium text-neutral-900 hover:underline dark:text-neutral-200"
              >
                {HUDUMA_CONTACT_CHANNELS.helpline}
              </a>
            </span>
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            <span>&copy; {year}</span>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-neutral-600 dark:text-neutral-400"
          >
            <Link to="/" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Directory', 'Orodha')}
            </Link>
            <Link to="/agencies" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Agencies', 'Mashirika')}
            </Link>
            <Link to="/charter" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Service Charter', 'Mkataba')}
            </Link>
            <Link to="/qr" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('QR Pack', 'Misimbo ya QR')}
            </Link>
            <Link to="/manage" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Manage Centre', 'Simamia Kituo')}
            </Link>
            <a
              href={HUDUMA_CONTACT_CHANNELS.portal}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white"
            >
              eCitizen
            </a>
            <PWAInstallButton compact />
            <TextSizeToggle />
          </nav>
        </div>
      </footer>

      {/* Mobile thumb-zone bottom tab bar (< 768px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 border-t border-neutral-200 bg-white/95 backdrop-blur-md md:hidden dark:border-neutral-800 dark:bg-neutral-950/95 print:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.match(pathname);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${FOCUS} ${
                  active
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="h-5 w-5 shrink-0" aria-hidden />
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold leading-none tabular-nums text-white">
                      {tab.badge}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate text-[10px] font-semibold tracking-tight">
                  {tab.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
};
