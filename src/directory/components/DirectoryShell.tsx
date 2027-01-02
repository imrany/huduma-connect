import {Link, useRouterState} from '@tanstack/react-router';
import {
  Briefcase,
  Building2,
  CircleHelp,
  Compass,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import React, {useState} from 'react';
import {HudumaLogoMark, HudumaWordmark} from '../../components/HudumaLogo.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';
import {useDirectoryState} from '../store.ts';
import {OfflineIndicator} from './OfflineIndicator.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';
import {TextSizeToggle} from './TextSizeToggle.tsx';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const DirectoryShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const {lang, setLang, t} = useLanguage();
  const {state, setThemeMode} = useDirectoryState();
  const [menuOpen, setMenuOpen] = useState(false);

  const bagCount = state.visitBag.length;
  const year = new Date().getFullYear();

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  const isDark =
    state.themeMode === 'dark' || (state.themeMode === 'system' && Boolean(prefersDark));

  // Strictly 4 concise single-line nav links in Zone 2; Visit Checklist CTA is Zone 3
  const navLinks = [
    {to: '/' as const, label: t('Services', 'Huduma'), match: (p: string) => p === '/'},
    {
      to: '/agencies' as const,
      label: t('Agencies', 'Mashirika'),
      match: (p: string) => p.startsWith('/agencies'),
    },
    {
      to: '/charter' as const,
      label: t('Help & Charter', 'Msaada'),
      match: (p: string) => p.startsWith('/charter') || p.startsWith('/help'),
    },
    {
      to: '/qr' as const,
      label: t('QR Posters', 'Mabango ya QR'),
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
      label: t('My Visit', 'Ziara Yangu'),
      icon: Briefcase,
      badge: bagCount,
      match: (p: string) => p.startsWith('/visit'),
    },
    {
      to: '/charter' as const,
      label: t('Help', 'Msaada'),
      icon: CircleHelp,
      match: (p: string) => p.startsWith('/charter') || p.startsWith('/help'),
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F6F3] text-neutral-950 dark:bg-[#0B0B0D] dark:text-neutral-100">
      {/* Strict 3-zone top bar: Wordmark | 4 concise links | 1 Primary Visit Checklist CTA */}
      <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-white/95 backdrop-blur-md print:hidden dark:border-neutral-800 dark:bg-[#111114]/95">
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{
            backgroundImage:
              'linear-gradient(90deg, #171717 0%, #171717 33.3%, #dc2626 33.3%, #dc2626 66.6%, #15803d 66.6%, #15803d 100%)',
          }}
        />
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-8 px-4 sm:h-16 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className={`flex min-h-[44px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md ${FOCUS}`}
          >
            <HudumaLogoMark className="h-7 w-7 shrink-0" />
            <HudumaWordmark className="text-base sm:text-lg" />
          </Link>

          {/* Zone 2: Clean single-line text nav links */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-7 lg:flex">
            {navLinks.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 whitespace-nowrap py-1 text-sm transition-colors ${FOCUS} ${
                    active
                      ? 'border-b-2 border-red-600 font-semibold text-neutral-950 dark:border-red-500 dark:text-white'
                      : 'border-b-2 border-transparent font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Single primary CTA + mobile menu toggle */}
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/visit"
              className={`hidden h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors md:inline-flex ${
                bagCount > 0
                  ? 'bg-red-600 text-white shadow-xs hover:bg-red-700'
                  : 'border border-neutral-200 bg-white text-neutral-900 hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800'
              } ${FOCUS}`}
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {bagCount > 0
                  ? t(`My Visit (${bagCount})`, `Ziara Yangu (${bagCount})`)
                  : t('My Visit', 'Ziara Yangu')}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-neutral-700 transition-colors hover:bg-neutral-100 lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation & preferences sheet */}
        {menuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-neutral-200 bg-white px-4 py-3 shadow-lg lg:hidden dark:border-neutral-800 dark:bg-[#141417]"
          >
            <div className="flex flex-col divide-y divide-neutral-100 dark:divide-neutral-800">
              {navLinks.map((item) => {
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-[44px] items-center justify-between text-sm ${
                      active
                        ? 'font-semibold text-red-600 dark:text-red-400'
                        : 'font-medium text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <Link
                to="/visit"
                onClick={() => setMenuOpen(false)}
                className={`flex min-h-[44px] items-center justify-between text-sm ${
                  pathname.startsWith('/visit')
                    ? 'font-semibold text-red-600 dark:text-red-400'
                    : 'font-medium text-neutral-700 dark:text-neutral-300'
                }`}
              >
                <span>{t('My Visit Checklist', 'Orodha ya Ziara Yangu')}</span>
                {bagCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {bagCount}
                  </span>
                )}
              </Link>
              <Link
                to="/manage"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center text-sm font-medium text-neutral-600 dark:text-neutral-400"
              >
                {t('Centre Admin', 'Usimamizi wa Kituo')}
              </Link>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
                  className="inline-flex h-10 items-center rounded-xl bg-neutral-100 px-3 text-xs font-semibold text-neutral-900 dark:bg-neutral-900 dark:text-white"
                >
                  {lang === 'en' ? 'Kiswahili' : 'English'}
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-xs font-medium text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  <span>{isDark ? t('Light', 'Mwanga') : t('Dark', 'Giza')}</span>
                </button>
              </div>
              <PWAInstallButton compact className="h-10" />
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      <footer className="border-t border-neutral-200/80 bg-white pb-20 md:pb-0 print:hidden dark:border-neutral-800 dark:bg-[#111114]">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-5 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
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
                className="font-mono font-semibold tabular-nums text-neutral-900 hover:underline dark:text-neutral-200"
              >
                {HUDUMA_CONTACT_CHANNELS.helpline}
              </a>
            </span>
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            <span>&copy; {year}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
            <Link to="/" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Services', 'Huduma')}
            </Link>
            <Link to="/agencies" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Agencies', 'Mashirika')}
            </Link>
            <Link to="/charter" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Help & Charter', 'Msaada')}
            </Link>
            <Link to="/qr" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('QR Posters', 'QR')}
            </Link>
            <Link to="/manage" className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white">
              {t('Centre Admin', 'Usimamizi')}
            </Link>
            <a
              href={HUDUMA_CONTACT_CHANNELS.portal}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap hover:text-neutral-950 hover:underline dark:hover:text-white"
            >
              eCitizen
            </a>
            <span className="hidden h-3.5 w-px bg-neutral-200 sm:inline-block dark:bg-neutral-800" aria-hidden />
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
                className="font-mono text-xs font-semibold text-neutral-800 hover:underline dark:text-neutral-200"
              >
                {lang === 'en' ? 'Kiswahili' : 'English'}
              </button>
              <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              <button
                type="button"
                onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
                className="inline-flex items-center gap-1 text-neutral-800 hover:underline dark:text-neutral-200"
              >
                {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{isDark ? t('Light', 'Mwanga') : t('Dark', 'Giza')}</span>
              </button>
            </div>
            <PWAInstallButton compact />
            <TextSizeToggle />
          </div>
        </div>
      </footer>

      {/* Mobile thumb-zone bottom tab bar (< 768px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 border-t border-neutral-200 bg-white/95 backdrop-blur-md md:hidden print:hidden dark:border-neutral-800 dark:bg-[#111114]/95"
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
                <span className="max-w-full truncate text-[11px] font-semibold tracking-tight">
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
