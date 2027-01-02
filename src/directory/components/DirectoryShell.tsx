import {Link, useRouterState} from '@tanstack/react-router';
import {CircleHelp, Building2, Compass, Moon, Sun, Briefcase, Menu, X} from 'lucide-react';
import React, {useState} from 'react';
import {HudumaLogoMark, HudumaWordmark} from '../../components/HudumaLogo.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';
import {useDirectoryState} from '../store.ts';
import {OfflineIndicator} from './OfflineIndicator.tsx';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const DirectoryShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const {lang, setLang, t} = useLanguage();
  const {state, setThemeMode} = useDirectoryState();
  const [menuOpen, setMenuOpen] = useState(false);

  const bagCount = state.visitBag.length;

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  const isDark =
    state.themeMode === 'dark' || (state.themeMode === 'system' && Boolean(prefersDark));

  const navLinks = [
    {to: '/' as const, label: t('Services', 'Huduma'), match: (p: string) => p === '/'},
    {
      to: '/agencies' as const,
      label: t('Agencies', 'Mashirika'),
      match: (p: string) => p.startsWith('/agencies'),
    },
    {
      to: '/visit' as const,
      label: t('My Visit', 'Ziara Yangu'),
      match: (p: string) => p.startsWith('/visit'),
    },
    {
      to: '/help' as const,
      label: t('Help', 'Msaada'),
      match: (p: string) => p.startsWith('/help'),
    },
  ];

  const mobileTabs = [
    {to: '/' as const, label: t('Services', 'Huduma'), icon: Compass, match: (p: string) => p === '/'},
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
      to: '/help' as const,
      label: t('Help', 'Msaada'),
      icon: CircleHelp,
      match: (p: string) => p.startsWith('/help'),
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F6F3] text-neutral-950 dark:bg-[#0B0B0D] dark:text-neutral-100">
      <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-white/95 backdrop-blur-md print:hidden dark:border-neutral-800 dark:bg-[#111114]/95">
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{
            backgroundImage:
              'linear-gradient(90deg, #171717 0%, #171717 33.3%, #dc2626 33.3%, #dc2626 66.6%, #15803d 66.6%, #15803d 100%)',
          }}
        />
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-6 px-4 sm:h-16 sm:px-6 lg:px-8">
          <Link
            to="/"
            className={`flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-md ${FOCUS}`}
          >
            <HudumaLogoMark className="h-7 w-7 shrink-0" />
            <HudumaWordmark className="text-base sm:text-lg" />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            {navLinks.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`whitespace-nowrap py-1 text-sm transition-colors ${FOCUS} ${
                    active
                      ? 'border-b-2 border-red-600 font-semibold text-neutral-950 dark:border-red-500 dark:text-white'
                      : 'border-b-2 border-transparent font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {item.to === '/visit' && bagCount > 0 ? ` (${bagCount})` : ''}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
              aria-label={isDark ? t('Light mode', 'Mwanga') : t('Dark mode', 'Giza')}
              className={`rounded-lg p-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
              className={`whitespace-nowrap text-sm font-semibold text-neutral-700 hover:underline dark:text-neutral-200 ${FOCUS}`}
            >
              {lang === 'en' ? 'Kiswahili' : 'English'}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-neutral-700 hover:bg-neutral-100 md:hidden dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <nav
            aria-label="Mobile menu"
            className="border-t border-neutral-200 bg-white px-4 py-3 md:hidden dark:border-neutral-800 dark:bg-[#141417]"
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
                    {item.to === '/visit' && bagCount > 0 && (
                      <span className="font-mono text-xs tabular-nums text-neutral-500">
                        {bagCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
                className="text-sm font-semibold text-neutral-700 hover:underline dark:text-neutral-200"
              >
                {lang === 'en' ? 'Kiswahili' : 'English'}
              </button>
              <button
                type="button"
                onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-3 py-2 text-xs font-medium dark:bg-neutral-900 dark:text-neutral-300"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {isDark ? t('Light', 'Mwanga') : t('Dark', 'Giza')}
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      <footer className="border-t border-neutral-200/80 bg-white pb-20 md:pb-0 print:hidden dark:border-neutral-800 dark:bg-[#111114]">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-8 text-xs text-neutral-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 dark:text-neutral-400">
          <p>
            <span className="font-semibold text-neutral-950 dark:text-white">Huduma Guide</span>
            <span className="mx-2 text-neutral-300" aria-hidden>
              ·
            </span>
            <span>
              {t('Helpline', 'Msaada')}{' '}
              <a
                href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
                className="font-mono font-medium text-neutral-900 hover:underline dark:text-neutral-200"
              >
                {HUDUMA_CONTACT_CHANNELS.helpline}
              </a>
            </span>
          </p>
          <p>
            {t(
              'An independent guide. Fees and timelines are estimates — confirm with the agency.',
              'Mwongozo huru. Ada na muda ni makadirio — thibitisha na shirika.',
            )}
          </p>
        </div>
      </footer>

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
                  {'badge' in tab && typeof tab.badge === 'number' && tab.badge > 0 && (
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
