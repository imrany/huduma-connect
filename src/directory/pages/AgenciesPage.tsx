import {Link} from '@tanstack/react-router';
import {ArrowRight, Clock, Search, X} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {AgencyLogo, getAgencyBrand, getAgencyCardGradient} from '../agencyBranding.tsx';
import {
  ALL_AGENCY_CATEGORIES,
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  type AgencyCategory,
} from '../catalog.ts';
import {localizeAgency, localizeCategory, localizeDeskStatus} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const AgenciesPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const {state} = useDirectoryState();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | AgencyCategory>('all');

  const filteredAgencies = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DIRECTORY_AGENCIES.filter((ag) => {
      if (selectedCategory !== 'all' && ag.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = [
        ag.name,
        ag.code,
        ag.agency,
        ag.summary,
        ag.category,
        ...ag.matchKeywords,
        ...ag.servicesList.map((s) => s.name),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, selectedCategory]);

  const grouped = useMemo(() => {
    return ALL_AGENCY_CATEGORIES.map((category) => ({
      category,
      items: filteredAgencies.filter((a) => a.category === category),
    })).filter((g) => g.items.length > 0);
  }, [filteredAgencies]);

  const totalCountersWithNumbers = useMemo(
    () =>
      Object.values(state.counterOverrides).filter(
        (v) => v && (v.counterNumber.trim() || v.floorWing.trim()),
      ).length,
    [state.counterOverrides],
  );

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Page header */}
      <div className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {state.centreProfile.centerName}
              <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              {t('Agency Counters', 'Kaunta za Mashirika')}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-neutral-950 sm:text-4xl dark:text-white">
              {t('Government Agencies & Desks', 'Mashirika ya Serikali na Kaunta')}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Browse every counter represented under the Huduma Kenya Service Delivery Charter. Select any agency to inspect its required documents, fees, and turnaround times.',
                'Vinjari kila kaunta iliyopo chini ya Mkataba wa Huduma wa Huduma Kenya. Chagua shirika lolote kuona nyaraka, ada na muda wa huduma.',
              )}
            </p>
          </div>
          <div className="flex items-center gap-5 text-xs text-neutral-600 dark:text-neutral-400">
            <div>
              <span className="font-mono text-lg font-bold tabular-nums text-neutral-950 dark:text-white">
                {DIRECTORY_AGENCIES.length}
              </span>
              <span className="ml-1.5">{t('agencies', 'mashirika')}</span>
            </div>
            <span className="h-5 w-px bg-neutral-200 dark:bg-neutral-800" aria-hidden />
            <div>
              <span className="font-mono text-lg font-bold tabular-nums text-neutral-950 dark:text-white">
                {DIRECTORY_SERVICES.length}
              </span>
              <span className="ml-1.5">{t('services', 'huduma')}</span>
            </div>
            {totalCountersWithNumbers > 0 && (
              <>
                <span className="h-5 w-px bg-neutral-200 dark:bg-neutral-800" aria-hidden />
                <div>
                  <span className="font-mono text-lg font-bold tabular-nums text-green-700 dark:text-green-400">
                    {totalCountersWithNumbers}
                  </span>
                  <span className="ml-1.5">{t('mapped locally', 'zimepangwa')}</span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Search + category controls */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                'Search agency, code (NRB, KRA, DCI), or service…',
                'Tafuta shirika, msimbo (NRB, KRA, DCI), au huduma…',
              )}
              className="h-10 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-9 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('Clear search', 'Futa utafutaji')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <button
              type="button"
              aria-pressed={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-md sm:px-2.5 ${FOCUS} ${
                selectedCategory === 'all'
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white'
              }`}
            >
              {t('All', 'Zote')} ({DIRECTORY_AGENCIES.length})
            </button>
            {ALL_AGENCY_CATEGORIES.map((cat) => {
              const count = DIRECTORY_AGENCIES.filter((a) => a.category === cat).length;
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:rounded-md sm:px-2.5 ${FOCUS} ${
                    active
                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {localizeCategory(cat, lang)} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Grouped agencies */}
      {grouped.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
            {t('No agencies match your search.', 'Hakuna shirika linalolingana na utafutaji wako.')}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedCategory('all');
            }}
            className={`mt-3 text-xs font-semibold text-red-600 hover:underline dark:text-red-400 ${FOCUS}`}
          >
            {t('Reset filters', 'Ondoa vichujio')}
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {grouped.map((group) => (
            <section key={group.category} aria-label={group.category}>
              <div className="mb-3 flex items-baseline justify-between border-b border-neutral-200 pb-2 dark:border-neutral-800">
                <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  {localizeCategory(group.category, lang)}
                </h2>
                <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  {group.items.length} {group.items.length === 1 ? 'agency' : 'agencies'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {group.items.map((rawAg) => {
                  const ag = localizeAgency(rawAg, lang);
                  const brand = getAgencyBrand(ag.id);
                  const override = state.counterOverrides[ag.id];
                  const counterLabel = override?.counterNumber?.trim();
                  const floorLabel = override?.floorWing?.trim();
                  const deskStatus =
                    override?.status === 'busy' || override?.status === 'unavailable'
                      ? override.status
                      : 'open';
                  return (
                    <Link
                      key={ag.id}
                      to="/"
                      search={{agency: ag.id}}
                      style={
                        {
                          '--agency-light': brand.hex,
                          '--agency-dark': brand.darkHex,
                        } as React.CSSProperties
                      }
                      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600 ${FOCUS}`}
                    >
                      {/* Left-to-right agency color gradient wash */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{backgroundImage: getAgencyCardGradient(ag.id)}}
                      />

                      {/* Background agency logo */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-2 right-1 transition-transform duration-200 group-hover:scale-105"
                      >
                        <AgencyLogo
                          agencyId={ag.id}
                          className="h-32 w-32 opacity-[0.22] transition-opacity duration-200 group-hover:opacity-[0.34] dark:opacity-[0.28] dark:group-hover:opacity-[0.40]"
                        />
                      </div>

                      <div className="relative z-10 flex flex-1 flex-col">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              aria-hidden="true"
                              className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white/95 shadow-xs dark:border-white/15 dark:bg-neutral-950/90"
                            >
                              <AgencyLogo agencyId={ag.id} className="h-8 w-8" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-600 dark:text-neutral-300">
                                <span className="agency-ink font-mono font-bold">
                                  {ag.code}
                                </span>
                                {(counterLabel || floorLabel) && (
                                  <>
                                    <span aria-hidden>·</span>
                                    <span className="font-mono font-semibold text-green-700 dark:text-green-400">
                                      {counterLabel ? `Counter ${counterLabel}` : ''}
                                      {counterLabel && floorLabel ? ', ' : ''}
                                      {floorLabel}
                                    </span>
                                  </>
                                )}
                                {deskStatus !== 'open' && (
                                  <>
                                    <span aria-hidden>·</span>
                                    <span
                                      className={`font-semibold ${
                                        deskStatus === 'unavailable'
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-amber-700 dark:text-amber-400'
                                      }`}
                                    >
                                      {localizeDeskStatus(deskStatus, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="mt-1 font-display text-base font-bold leading-snug text-neutral-950 group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400">
                                {ag.name}
                              </h3>
                            </div>
                          </div>
                          <ArrowRight
                            className="mt-1 h-4 w-4 shrink-0 text-neutral-500 transition-transform group-hover:translate-x-0.5 group-hover:text-neutral-950 dark:text-neutral-400 dark:group-hover:text-white"
                            aria-hidden
                          />
                        </div>

                        <p className="mt-1.5 pl-12 text-xs text-neutral-600 dark:text-neutral-400">
                          {ag.agency}
                        </p>

                        <p className="mt-3 line-clamp-2 flex-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                          {ag.summary}
                        </p>

                        <div className="mt-4 space-y-2 border-t border-neutral-200/70 pt-3 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {ag.serviceCount} {ag.serviceCount === 1 ? 'service' : 'services'}
                            </span>
                            <span className="text-neutral-400 dark:text-neutral-600" aria-hidden>
                              ·
                            </span>
                            <span>{ag.feeSummary}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {t('Fastest:', 'Haraka zaidi:')}{' '}
                              <span className="font-medium text-neutral-950 dark:text-neutral-100">
                                {ag.fastestTimeline}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                              <Clock className="h-3 w-3" aria-hidden />
                              <span className="truncate">
                                {ag.typicalHours.replace(/^(Mon – Fri|Jumatatu – Ijumaa),\s*/i, '')}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Subtle centre mapping CTA */}
      <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-neutral-200 pt-6 sm:flex-row sm:items-center dark:border-neutral-800">
        <p className="text-xs text-neutral-600 dark:text-neutral-400">
          {t(
            'Operating a Huduma Centre desk? Map your exact local counter numbers and wings for citizens and QR posters.',
            'Unasimamia kituo cha Huduma? Weka namba halisi za kaunta na ghorofa kwa wananchi na mabango ya QR.',
          )}
        </p>
        <Link
          to="/manage"
          search={{tab: 'counters'}}
          className={`shrink-0 text-xs font-semibold text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400 ${FOCUS}`}
        >
          {t('Configure counter numbers', 'Weka namba za kaunta')} →
        </Link>
      </div>
    </div>
  );
};
