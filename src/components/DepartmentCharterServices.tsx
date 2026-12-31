import {Link} from '@tanstack/react-router';
import {Check, ChevronDown, ChevronRight, Printer, Search, X} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {useLanguage} from '../context/LanguageContext.tsx';
import {
  HUDUMA_CHARTER_STANDARDS,
  HUDUMA_CONTACT_CHANNELS,
  type ResolvedServiceRequirement,
} from '../data/hudumaServiceCharter.ts';
import {DepartmentChecklistFeedback} from './DepartmentChecklistFeedback.tsx';

const CHECKLIST_STORAGE_PREFIX = 'huduma-charter-checks:';

function readCheckedMap(storageKey: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeCheckedMap(storageKey: string, next: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export interface DepartmentCharterServicesProps {
  scopeKey: string;
  entries: ResolvedServiceRequirement[];
  accentColor?: string;
  compact?: boolean;
  defaultExpandAll?: boolean;
  showSearch?: boolean;
  showCharterLink?: boolean;
  heading?: string;
  subheading?: string;
}

export const DepartmentCharterServices: React.FC<DepartmentCharterServicesProps> = ({
  scopeKey,
  entries,
  accentColor = '#DC2626',
  compact = false,
  defaultExpandAll = false,
  showSearch = true,
  showCharterLink = true,
  heading = 'Services & Requirements',
  subheading = 'Every service offered at this counter with its required documents, Service Charter timeline, and statutory fee. Tick items to prepare before visiting.',
}) => {
  const {t} = useLanguage();
  const storageKey = `${CHECKLIST_STORAGE_PREFIX}${scopeKey}`;
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() =>
    readCheckedMap(storageKey),
  );
  const [search, setSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (defaultExpandAll) {
      entries.forEach((e, idx) => {
        initial[`${idx}-${e.serviceName}`] = true;
      });
    } else if (entries.length > 0 && !compact) {
      initial[`0-${entries[0].serviceName}`] = true;
    }
    return initial;
  });

  useEffect(() => {
    setCheckedMap(readCheckedMap(storageKey));
  }, [storageKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries.map((entry, idx) => ({entry, key: `${idx}-${entry.serviceName}`}));
    return entries
      .map((entry, idx) => ({entry, key: `${idx}-${entry.serviceName}`}))
      .filter(
        ({entry}) =>
          entry.serviceName.toLowerCase().includes(q) ||
          (entry.summary || '').toLowerCase().includes(q) ||
          entry.requirements.some((r) => r.toLowerCase().includes(q)),
      );
  }, [entries, search]);

  const toggleExpanded = (key: string) => {
    setExpandedKeys((prev) => ({...prev, [key]: !prev[key]}));
  };

  const toggleRequirement = (itemKey: string) => {
    setCheckedMap((prev) => {
      const next = {...prev, [itemKey]: !prev[itemKey]};
      writeCheckedMap(storageKey, next);
      return next;
    });
  };

  const resetServiceChecks = (serviceKey: string, reqCount: number) => {
    setCheckedMap((prev) => {
      const next = {...prev};
      for (let i = 0; i < reqCount; i += 1) {
        delete next[`${serviceKey}::${i}`];
      }
      writeCheckedMap(storageKey, next);
      return next;
    });
  };

  const allVisibleExpanded =
    filtered.length > 0 && filtered.every(({key}) => Boolean(expandedKeys[key]));

  const toggleAllVisible = () => {
    if (allVisibleExpanded) {
      setExpandedKeys({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const item of filtered) {
      next[item.key] = true;
    }
    setExpandedKeys(next);
  };

  const readinessSummary = useMemo(() => {
    let totalReqs = 0;
    let totalChecked = 0;
    let copyMentions = 0;
    let hasPaidService = false;
    entries.forEach((entry, idx) => {
      const key = `${idx}-${entry.serviceName}`;
      if (entry.paymentChannel !== 'Free' && !/^free\b/i.test(entry.fee.trim())) {
        hasPaidService = true;
      }
      entry.requirements.forEach((req, rIdx) => {
        totalReqs += 1;
        if (checkedMap[`${key}::${rIdx}`]) totalChecked += 1;
        if (/copy|copies|photocopy|nakala/i.test(req)) copyMentions += 1;
      });
    });
    return {totalReqs, totalChecked, copyMentions, hasPaidService};
  }, [entries, checkedMap]);

  if (entries.length === 0) return null;

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-5'}>
      {!compact && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl">
              {heading}
            </h2>
            {subheading && (
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                {subheading}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
              {entries.length}{' '}
              {entries.length === 1 ? t('service', 'huduma') : t('services', 'huduma')}
            </span>
            {filtered.length > 1 && (
              <button
                type="button"
                onClick={toggleAllVisible}
                className="font-semibold text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                {allVisibleExpanded
                  ? t('Collapse all', 'Funga zote')
                  : t('Expand all', 'Fungua zote')}
              </button>
            )}
            {showCharterLink && (
              <Link
                to="/charter"
                className="font-semibold hover:underline whitespace-nowrap shrink-0"
                style={{color: accentColor}}
              >
                {t('Full charter', 'Mkataba wote')}
              </Link>
            )}
          </div>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-neutral-700 dark:text-neutral-300">
            <span className="font-semibold text-black dark:text-white">
              {t('Before you leave home:', 'Kabla ya kuondoka nyumbani:')}
            </span>
            <span className="font-mono font-semibold tabular-nums" style={{color: accentColor}}>
              {readinessSummary.totalChecked}/{readinessSummary.totalReqs}{' '}
              {t('items ticked', 'vimewekwa tiki')}
            </span>
            {readinessSummary.copyMentions > 0 && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span className="tabular-nums">
                  {t(
                    `${readinessSummary.copyMentions} photocopy item(s)`,
                    `Nakala ${readinessSummary.copyMentions} zinahitajika`,
                  )}
                </span>
              </>
            )}
            {readinessSummary.hasPaidService && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span>
                  {t('Cashless via eCitizen only', 'Malipo kwa eCitizen pekee (bila taslimu)')}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="print:hidden inline-flex items-center gap-1.5 font-semibold text-neutral-800 hover:text-black hover:underline dark:text-neutral-200 dark:hover:text-white whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden />
            <span>{t('Print checklist', 'Chapisha orodha')}</span>
          </button>
        </div>
      )}

      {!compact && showSearch && entries.length >= 4 && (
        <div className="relative max-w-md">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter services or required documents..."
            aria-label="Filter counter services and requirements"
            className="h-10 w-full rounded-lg border border-neutral-200 bg-white pl-9 pr-9 text-sm text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500 dark:focus:border-red-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear filter"
              className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-neutral-400 hover:text-black dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="border-t border-b border-neutral-200 py-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          No services match &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 border-t border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {filtered.map(({entry, key}) => {
            const expanded = Boolean(expandedKeys[key]);
            const checkedCount = entry.requirements.reduce(
              (acc, _, rIdx) => acc + (checkedMap[`${key}::${rIdx}`] ? 1 : 0),
              0,
            );
            const allChecked =
              entry.requirements.length > 0 && checkedCount === entry.requirements.length;

            return (
              <div key={key} className={compact ? 'py-2.5' : 'py-4'}>
                <button
                  type="button"
                  onClick={() => toggleExpanded(key)}
                  aria-expanded={expanded}
                  className="group flex w-full min-h-[40px] items-start justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 rounded"
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-semibold text-black group-hover:underline dark:text-white ${
                        compact ? 'text-xs' : 'text-[15px]'
                      }`}
                    >
                      {entry.serviceName}
                    </div>
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-neutral-600 dark:text-neutral-400 ${
                        compact ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      <span className="tabular-nums">{entry.timeline}</span>
                      <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                        ·
                      </span>
                      <span className="font-medium text-neutral-900 tabular-nums dark:text-neutral-200">
                        {entry.fee}
                      </span>
                      <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {checkedCount}/{entry.requirements.length} ready
                      </span>
                      {allChecked && (
                        <>
                          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                            ·
                          </span>
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            Checklist complete
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="mt-1 shrink-0 text-neutral-400 transition group-hover:text-black dark:group-hover:text-white">
                    {expanded ? (
                      <ChevronDown className="h-4 w-4" aria-hidden />
                    ) : (
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                </button>

                {expanded && (
                  <div className={compact ? 'mt-2.5 pl-0.5 space-y-2.5' : 'mt-4 space-y-3.5'}>
                    {entry.summary && !compact && (
                      <p className="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {entry.summary}
                      </p>
                    )}

                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold text-neutral-900 dark:text-neutral-100 ${
                            compact ? 'text-[11px]' : 'text-xs'
                          }`}
                        >
                          Requirements to bring
                        </span>
                        {checkedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => resetServiceChecks(key, entry.requirements.length)}
                            className="text-[11px] font-medium text-neutral-500 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white"
                          >
                            Reset ticks
                          </button>
                        )}
                      </div>
                      <ul className="space-y-1.5">
                        {entry.requirements.map((req, rIdx) => {
                          const itemKey = `${key}::${rIdx}`;
                          const isChecked = Boolean(checkedMap[itemKey]);
                          return (
                            <li key={itemKey}>
                              <label
                                className={`flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-1 transition hover:bg-neutral-100/80 dark:hover:bg-neutral-900/70 ${
                                  compact ? 'text-xs' : 'text-sm'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleRequirement(itemKey)}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                    isChecked
                                      ? 'border-transparent text-white'
                                      : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-900'
                                  }`}
                                  style={isChecked ? {backgroundColor: accentColor} : undefined}
                                >
                                  {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                                </span>
                                <span
                                  className={`leading-snug ${
                                    isChecked
                                      ? 'text-neutral-500 line-through dark:text-neutral-500'
                                      : 'text-neutral-800 dark:text-neutral-200'
                                  }`}
                                >
                                  {req}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div
                      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-neutral-500 dark:text-neutral-400 ${
                        compact ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      <span>Payment: {entry.paymentChannel}</span>
                      {entry.matchedFromCharter && (
                        <>
                          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                            ·
                          </span>
                          <span>Huduma Kenya Service Charter</span>
                        </>
                      )}
                      {entry.notes && (
                        <>
                          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                            ·
                          </span>
                          <span>{entry.notes}</span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!compact && (
        <>
          <DepartmentChecklistFeedback scopeKey={scopeKey} accentColor={accentColor} />
          <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
            {t(
              'Huduma Centres operate cashless statutory payments through eCitizen. Statutory fees and turnaround times follow the Huduma Kenya Service Delivery Charter; if any unauthorized fee is requested, report via Helpline ',
              'Vituo vya Huduma vinapokea malipo rasmi kupitia eCitizen pekee. Ada na muda wa huduma unafuata Mkataba wa Huduma wa Huduma Kenya; ikiwa ada isiyo rasmi itaombwa, piga simu ',
            )}
            <span className="font-mono font-medium text-neutral-800 tabular-nums dark:text-neutral-200">
              {HUDUMA_CONTACT_CHANNELS.helpline}
            </span>{' '}
            {t('or WhatsApp ', 'au WhatsApp ')}
            <span className="font-mono font-medium text-neutral-800 tabular-nums dark:text-neutral-200">
              {HUDUMA_CONTACT_CHANNELS.whatsapp}
            </span>
            .
          </p>
        </>
      )}
    </div>
  );
};

export const HudumaCharterStandardsTable: React.FC<{
  showPrint?: boolean;
}> = ({showPrint = false}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="font-display text-lg font-bold text-black dark:text-white">
          Huduma Kenya Customer Service Standards
        </h3>
        <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
          Published response commitments for inquiries, correspondence, and grievances · Hours:{' '}
          {HUDUMA_CONTACT_CHANNELS.hours}.
        </p>
      </div>
      {showPrint && (
        <button
          type="button"
          onClick={() => window.print()}
          className="print:hidden inline-flex h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden />
          <span>Print / Save PDF</span>
        </button>
      )}
    </div>

    <div className="overflow-x-auto border-t border-b border-neutral-200 dark:border-neutral-800">
      <table className="w-full min-w-[600px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            <th className="py-3 pr-4">Service category</th>
            <th className="py-3 pr-4">Requirement</th>
            <th className="py-3 pr-4">Target timeline</th>
            <th className="py-3">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200/80 dark:divide-neutral-800/80">
          {HUDUMA_CHARTER_STANDARDS.map((row) => (
            <tr key={row.id} className="align-top">
              <td className="py-3 pr-4 font-medium text-black dark:text-white">
                {row.category}
              </td>
              <td className="py-3 pr-4 text-neutral-600 dark:text-neutral-400">
                {row.requirement}
              </td>
              <td className="py-3 pr-4 font-mono text-xs text-neutral-900 tabular-nums dark:text-neutral-200">
                {row.timeline}
              </td>
              <td className="py-3 text-neutral-800 tabular-nums dark:text-neutral-200">
                {row.fee}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);
