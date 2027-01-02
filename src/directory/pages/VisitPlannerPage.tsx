import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileWarning,
  Link2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  DIRECTORY_SERVICES,
  LIFE_EVENT_BUNDLES,
  buildCombinedVisitPlan,
  buildVisitShareUrl,
  parseSharedServiceIds,
} from '../catalog.ts';
import {
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  copyTextToClipboard,
} from '../clipboard.ts';
import {ReadAloudButton} from '../components/ReadAloudButton.tsx';
import {ReadinessCheck} from '../components/ReadinessCheck.tsx';
import {
  buildMapsDirectionsUrl,
  classifyDocPrepGroup,
  getServicePrerequisites,
  type DocPrepGroup,
} from '../guidance.ts';
import {
  formatLocalizedVisitChecklistText,
  localizeDeskStatus,
  localizeService,
  localizeStageLabel,
} from '../localize.ts';
import {AGENCIES_SW} from '../translationsSw.ts';
import {useDirectoryState} from '../store.ts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';
const MASTER_SCOPE = 'visit-master';

export const VisitPlannerPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({strict: false}) as {items?: string};
  const {
    state,
    toggleBagService,
    addBagServices,
    setBagServices,
    clearBag,
    toggleDocChecked,
    clearCheckedScope,
    saveTrip,
    deleteTrip,
  } = useDirectoryState();

  const [tripName, setTripName] = useState('');
  const [quickPickId, setQuickPickId] = useState('');
  const [copied, setCopied] = useState<'wa' | 'link' | null>(null);
  const [compactView, setCompactView] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [groupByPrep, setGroupByPrep] = useState(false);
  const [readinessStatus, setReadinessStatus] = useState<{readyCount: number; total: number}>({
    readyCount: 0,
    total: 0,
  });

  const sharedItemIds = useMemo(() => parseSharedServiceIds(search.items), [search.items]);

  const plan = useMemo(
    () => buildCombinedVisitPlan(state.visitBag, state.counterOverrides),
    [state.visitBag, state.counterOverrides],
  );

  const checkedList = state.checkedDocs[MASTER_SCOPE] ?? [];
  const checkedCount = plan.mergedDocs.filter((d) => checkedList.includes(d.key)).length;
  const totalDocs = plan.mergedDocs.length;
  const progressPct = totalDocs > 0 ? Math.round((checkedCount / totalDocs) * 100) : 0;

  const remainingServices = useMemo(
    () =>
      DIRECTORY_SERVICES.filter((s) => !state.visitBag.includes(s.id)).sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [state.visitBag],
  );

  const checklistShareText = useMemo(
    () => formatLocalizedVisitChecklistText(plan, state.centreProfile.centerName, lang),
    [plan, state.centreProfile.centerName, lang],
  );
  const whatsappShareUrl = useMemo(
    () => buildWhatsAppShareUrl(checklistShareText),
    [checklistShareText],
  );
  const smsShareUrl = useMemo(
    () => buildSmsShareUrl(checklistShareText),
    [checklistShareText],
  );

  const handleCopyWhatsApp = async () => {
    const ok = await copyTextToClipboard(checklistShareText);
    if (ok) {
      setCopied('wa');
      toast.success(t('Visit checklist copied for WhatsApp.', 'Orodha ya ziara imenakiliwa.'));
      setTimeout(() => setCopied(null), 2000);
    } else {
      toast.error(t('Could not copy to clipboard.', 'Imeshindwa kunakili.'));
    }
  };

  const handleCopyShareLink = async () => {
    const url = buildVisitShareUrl(state.visitBag);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopied('link');
      toast.success(
        t('Shareable Visit Plan link copied.', 'Kiungo cha mpango wa ziara kimenakiliwa.'),
      );
      setTimeout(() => setCopied(null), 2000);
    } else {
      toast.error(t('Could not copy share link.', 'Imeshindwa kunakili kiungo.'));
    }
  };

  const readAloudVisitText = useMemo(() => {
    if (plan.services.length === 0) return '';
    return [
      `${t('Visit Checklist', 'Orodha ya Ziara')}: ${state.centreProfile.centerName}`,
      `${t('Services', 'Huduma')}:`,
      ...plan.services.map((s) => localizeService(s, lang).name),
      `${t('Master documents to carry', 'Nyaraka kuu za kubeba')}:`,
      ...plan.mergedDocs.map((d) => d.label),
    ].join('. ');
  }, [lang, plan.mergedDocs, plan.services, state.centreProfile.centerName, t]);

  const mapsDirectionsUrl = useMemo(
    () =>
      buildMapsDirectionsUrl(
        state.centreProfile.centerName,
        state.centreProfile.centerLocation || '',
      ),
    [state.centreProfile.centerName, state.centreProfile.centerLocation],
  );

  const planPrereqHints = useMemo(() => {
    const bagSet = new Set(state.visitBag);
    const seen = new Set<string>();
    const items: Array<{
      forService: string;
      label: string;
      reason: string;
      serviceId?: string;
      alreadyInBag: boolean;
    }> = [];
    for (const svc of plan.services) {
      const hints = getServicePrerequisites(svc.id);
      for (const h of hints) {
        const key = h.serviceId || h.labelEn;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          forService: localizeService(svc, lang).name,
          label: lang === 'sw' ? h.labelSw : h.labelEn,
          reason: lang === 'sw' ? h.reasonSw : h.reasonEn,
          serviceId: h.serviceId,
          alreadyInBag: Boolean(h.serviceId && bagSet.has(h.serviceId)),
        });
      }
    }
    return items;
  }, [lang, plan.services, state.visitBag]);

  const groupedDocs = useMemo(() => {
    const order: DocPrepGroup[] = ['original', 'photocopy', 'digital', 'other'];
    const labels: Record<DocPrepGroup, string> = {
      original: t('Originals to carry', 'Hati halisi za kubeba'),
      photocopy: t('Photocopies to make before queuing', 'Fotokopi za kuandaa mapema'),
      digital: t('Phone, eCitizen & receipts', 'Simu, eCitizen na risiti'),
      other: t('Other supporting items', 'Vitu vingine vinavyohitajika'),
    };
    const buckets: Record<DocPrepGroup, typeof plan.mergedDocs> = {
      original: [],
      photocopy: [],
      digital: [],
      other: [],
    };
    for (const doc of plan.mergedDocs) {
      buckets[classifyDocPrepGroup(doc.label)].push(doc);
    }
    return order
      .filter((k) => buckets[k].length > 0)
      .map((k) => ({key: k, title: labels[k], docs: buckets[k]}));
  }, [plan.mergedDocs, t]);

  const uncheckedReadinessCount =
    readinessStatus.total > 0 ? readinessStatus.total - readinessStatus.readyCount : 0;

  const handleSaveTrip = (e: React.FormEvent) => {
    e.preventDefault();
    if (plan.services.length === 0) return;
    const saved = saveTrip(tripName, state.visitBag);
    setTripName('');
    toast.success(
      t(`Saved trip "${saved.label}".`, `Ziara "${saved.label}" imehifadhiwa.`),
    );
  };

  const handleQuickAdd = () => {
    if (!quickPickId) return;
    addBagServices([quickPickId]);
    setQuickPickId('');
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Open Editorial Header */}
      <div className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-neutral-800">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {state.centreProfile.centerName}
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            {t('Smart Visit Planner', 'Mpango wa Ziara')}
          </p>
          <h1
            className="mt-2 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
            style={{textWrap: 'balance'}}
          >
            {t('One Visit, One Master Checklist', 'Ziara Moja, Orodha Moja')}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
            {t(
              'Combine multiple government services into a single Huduma Centre trip. Duplicate documents are merged automatically and counters are ordered to save you queue time.',
              'Unganisha huduma nyingi za serikali kwenye ziara moja. Nyaraka zinazojirudia zinaunganishwa na kaunta zinapangwa kukupunguzia muda wa foleni.',
            )}
          </p>
          {(state.centreProfile.centerLocation || state.centreProfile.serviceHours) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {state.centreProfile.centerLocation && (
                <span>{state.centreProfile.centerLocation}</span>
              )}
              {state.centreProfile.centerLocation && state.centreProfile.serviceHours && (
                <span aria-hidden>·</span>
              )}
              {state.centreProfile.serviceHours && (
                <span>{state.centreProfile.serviceHours}</span>
              )}
              <span aria-hidden>·</span>
              <a
                href={mapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-neutral-800 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400"
              >
                <span>{t('Directions', 'Maelekezo')}</span>
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </div>
          )}
        </div>

        {plan.services.length > 0 && (
          <div className="flex flex-col items-start gap-2 sm:items-end print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={compactView}
                onClick={() => setCompactView((v) => !v)}
                className={`inline-flex h-11 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors sm:h-10 ${
                  compactView
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                    : 'border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800'
                } ${FOCUS}`}
              >
                {compactView ? (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden />
                )}
                <span>
                  {compactView
                    ? t('Full view', 'Mwonekano kamili')
                    : t('Compact summary', 'Muhtasari mfupi')}
                </span>
              </button>
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex h-11 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:h-10 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 ${FOCUS}`}
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                <span>WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className={`inline-flex h-11 items-center gap-2 rounded-lg bg-neutral-950 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 sm:h-10 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
              >
                <Printer className="h-3.5 w-3.5" aria-hidden />
                <span>{t('Print', 'Chapisha')}</span>
              </button>
              <button
                type="button"
                aria-expanded={showMoreActions}
                onClick={() => setShowMoreActions((v) => !v)}
                className={`inline-flex h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors sm:h-10 ${
                  showMoreActions
                    ? 'border-neutral-950 bg-neutral-100 text-neutral-950 dark:border-neutral-500 dark:bg-neutral-800 dark:text-white'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                } ${FOCUS}`}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden />
                <span>{t('More', 'Zaidi')}</span>
              </button>
            </div>

            {showMoreActions && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/90 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/80">
                <ReadAloudButton text={readAloudVisitText} className="h-11 sm:h-9" />
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className={`inline-flex h-11 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 sm:h-9 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  {copied === 'link' ? (
                    <Check className="h-3.5 w-3.5 text-green-600" aria-hidden />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" aria-hidden />
                  )}
                  <span>
                    {copied === 'link'
                      ? t('Link copied', 'Kiungo kimenakiliwa')
                      : t('Copy Share Link', 'Nakili Kiungo')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyWhatsApp()}
                  className={`inline-flex h-11 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 sm:h-9 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  {copied === 'wa' ? (
                    <Check className="h-3.5 w-3.5 text-green-600" aria-hidden />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                  )}
                  <span>
                    {copied === 'wa'
                      ? t('Copied', 'Imenakiliwa')
                      : t('Copy for WhatsApp', 'Nakili kwa WhatsApp')}
                  </span>
                </button>
                <a
                  href={smsShareUrl}
                  className={`inline-flex h-11 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 sm:h-9 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                  <span>SMS</span>
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Incoming shared Visit Plan banner (?items=...) */}
      {sharedItemIds.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between print:hidden dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="text-xs text-emerald-950 dark:text-emerald-100">
            <span className="font-bold">
              {t(
                `Shared Visit Plan detected (${sharedItemIds.length} services)`,
                `Mpango wa ziara ulioshirikiwa (${sharedItemIds.length} huduma)`,
              )}
            </span>
            <p className="mt-0.5 text-emerald-900/80 dark:text-emerald-200/80">
              {sharedItemIds
                .map((id) => {
                  const s = DIRECTORY_SERVICES.find((item) => item.id === id);
                  return s ? localizeService(s, lang).name : id;
                })
                .join(' · ')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBagServices(sharedItemIds);
                void navigate({to: '/visit', search: {}, replace: true});
                toast.success(
                  t(
                    `Loaded ${sharedItemIds.length} shared services.`,
                    `Huduma ${sharedItemIds.length} zimewekwa.`,
                  ),
                );
              }}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {t('Load Plan', 'Pakia Mpango')}
            </button>
            <button
              type="button"
              onClick={() => {
                addBagServices(sharedItemIds);
                void navigate({to: '/visit', search: {}, replace: true});
                toast.success(t('Added to your bag.', 'Zimeongezwa kwenye mfuko.'));
              }}
              className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-neutral-900 dark:text-emerald-200"
            >
              {t('Add to Bag', 'Ongeza')}
            </button>
          </div>
        </div>
      )}

      {/* Empty state with 1-click bundles */}
      {plan.services.length === 0 ? (
        <div className="py-10">
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
            <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              {t('Your Visit Bag is empty', 'Mfuko wako wa ziara hauna huduma')}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Pick services from the Directory, or start with a common multi-service starter pack below.',
                'Chagua huduma kutoka kwenye Orodha, au anza na kifurushi cha huduma hapa chini.',
              )}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/"
                className={`inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
              >
                <span>{t('Browse Service Directory', 'Vinjari Orodha ya Huduma')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-10">
            <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              {t('Quick-start bundles', 'Vifurushi vya kuanzia haraka')}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {LIFE_EVENT_BUNDLES.map((bundle) => (
                <button
                  key={bundle.id}
                  type="button"
                  onClick={() => {
                    addBagServices(bundle.serviceIds);
                    toast.success(
                      t(
                        `Loaded ${bundle.serviceIds.length} services.`,
                        `Huduma ${bundle.serviceIds.length} zimewekwa.`,
                      ),
                    );
                  }}
                  className={`flex flex-col items-start rounded-xl border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-600 ${FOCUS}`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                      {lang === 'sw' ? bundle.titleSw : bundle.titleEn}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                      {bundle.serviceIds.length}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {lang === 'sw' ? bundle.subtitleSw : bundle.subtitleEn}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : compactView ? (
        /* Compact screenshot / single-sheet summary mode */
        <section className="mx-auto mt-6 max-w-2xl rounded-xl border border-neutral-300 bg-white p-5 sm:p-6 dark:border-neutral-700 dark:bg-neutral-950">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {new Date().toLocaleDateString()} · {plan.services.length}{' '}
                {plan.services.length === 1 ? t('service', 'huduma') : t('services', 'huduma')}
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-neutral-950 dark:text-white">
                {state.centreProfile.centerName}
              </h2>
              {state.centreProfile.centerLocation && (
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {state.centreProfile.centerLocation}
                  {state.centreProfile.serviceHours ? ` · ${state.centreProfile.serviceHours}` : ''}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t('Fee Subtotal', 'Jumla ya Ada')}
              </p>
              <p className="font-mono text-xl font-bold tabular-nums text-neutral-950 dark:text-white">
                {plan.knownTotalKsh > 0
                  ? `Ksh ${plan.knownTotalKsh.toLocaleString()}`
                  : t('Free', 'Bure')}
              </p>
              {plan.hasVariableFees && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  {t('+ variable eCitizen fee', '+ ada ya eCitizen')}
                </p>
              )}
            </div>
          </div>

          {/* Counter stops */}
          <div className="mt-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {t('Counter Stops (in order)', 'Mpangilio wa Kaunta')}
            </h3>
            <ol className="mt-2.5 space-y-1.5">
              {plan.orderedStops.map((stop, idx) => (
                <li
                  key={stop.agencyId}
                  className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <span className="mr-2 font-mono text-xs font-bold tabular-nums text-neutral-500 dark:text-neutral-400">
                      {idx + 1}.
                    </span>
                    <span className="font-mono text-xs font-bold text-neutral-950 dark:text-white">
                      {stop.agencyCode}
                    </span>
                    <span className="ml-2 text-xs text-neutral-600 dark:text-neutral-400">
                      {stop.services.map((s) => localizeService(s, lang).name).join(' · ')}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-xs">
                    {(stop.counterLabel || stop.floorWing) && (
                      <span className="font-semibold text-green-700 dark:text-green-400">
                        {stop.counterLabel
                          ? `${t('Counter', 'Kaunta')} ${stop.counterLabel}`
                          : ''}
                        {stop.counterLabel && stop.floorWing ? ', ' : ''}
                        {stop.floorWing}
                      </span>
                    )}
                    {stop.status !== 'open' && (
                      <span
                        className={`font-sans text-[11px] font-semibold ${
                          stop.status === 'unavailable'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {localizeDeskStatus(stop.status, lang)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Master tick-boxes */}
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t('Documents to Carry', 'Nyaraka za Kubeba')}
              </h3>
              <span className="font-mono text-xs font-bold tabular-nums text-neutral-950 dark:text-white">
                {checkedCount}/{totalDocs}
              </span>
            </div>
            <ul className="mt-2.5 divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {plan.mergedDocs.map((doc) => {
                const checked = checkedList.includes(doc.key);
                return (
                  <li key={doc.key}>
                    <label className="flex cursor-pointer items-start gap-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocChecked(MASTER_SCOPE, doc.key)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-green-700 dark:border-neutral-600"
                      />
                      <span
                        className={`text-sm leading-snug ${
                          checked
                            ? 'text-neutral-400 line-through dark:text-neutral-500'
                            : 'font-medium text-neutral-900 dark:text-neutral-100'
                        }`}
                      >
                        {doc.label}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="mt-4 border-t border-neutral-200 pt-3 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            {t(
              'Pay statutory fees cashless inside ecitizen.go.ke only · Helpline: 1919',
              'Lipa ada rasmi kupitia ecitizen.go.ke pekee · Msaada: 1919',
            )}
          </p>
        </section>
      ) : (
        /* Active Visit Plan */
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left column: Services, Counter Order, Cost */}
          <div className="space-y-8 lg:col-span-5">
            {/* Selected services */}
            <section>
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2 dark:border-neutral-800">
                <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  {t('Selected Services', 'Huduma Zilizochaguliwa')}{' '}
                  <span className="font-mono text-sm font-normal tabular-nums text-neutral-500">
                    ({plan.services.length})
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    clearBag();
                    toast.info(t('Cleared Visit Bag.', 'Mfuko wa ziara umefutwa.'));
                  }}
                  className="text-xs font-medium text-neutral-500 hover:text-red-600 print:hidden dark:text-neutral-400 dark:hover:text-red-400"
                >
                  {t('Clear bag', 'Futa zote')}
                </button>
              </div>

              <ul className="divide-y divide-neutral-200 border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {plan.services.map((rawSvc) => {
                  const svc = localizeService(rawSvc, lang);
                  return (
                    <li key={svc.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                          {svc.agencyCode}
                          <span className="mx-1.5 text-neutral-300 dark:text-neutral-700" aria-hidden>
                            ·
                          </span>
                          <span className="font-sans font-normal">{svc.timeline}</span>
                        </div>
                        <Link
                          to="/"
                          search={{service: svc.id}}
                          className="mt-0.5 block text-sm font-semibold text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                        >
                          {svc.name}
                        </Link>
                        <div className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                          {svc.fee}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleBagService(svc.id)}
                        aria-label={`Remove ${svc.name}`}
                        className="mt-1 shrink-0 rounded-md p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 print:hidden dark:hover:bg-neutral-800 dark:hover:text-red-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Quick add another service (collapsible to keep list clean) */}
              {remainingServices.length > 0 && (
                <details className="group mt-3 print:hidden">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white">
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    <span>{t('Add another service', 'Ongeza huduma nyingine')}</span>
                    <ChevronDown
                      className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <div className="mt-2 flex items-center gap-2">
                    <select
                      value={quickPickId}
                      onChange={(e) => setQuickPickId(e.target.value)}
                      aria-label={t('Add another service', 'Ongeza huduma nyingine')}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-neutral-400"
                    >
                      <option value="">
                        {t('Choose a service…', 'Chagua huduma…')}
                      </option>
                      {remainingServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.agencyCode} — {s.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleQuickAdd}
                      disabled={!quickPickId}
                      className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      <span>{t('Add', 'Ongeza')}</span>
                    </button>
                  </div>
                </details>
              )}
            </section>

            {/* Recommended Counter Sequence */}
            <section>
              <h2 className="border-b border-neutral-200 pb-2 font-display text-base font-bold text-neutral-950 dark:border-neutral-800 dark:text-white">
                {t('Recommended Counter Sequence', 'Mpangilio Bora wa Kaunta')}
              </h2>
              <ol className="mt-3 space-y-2.5">
                {plan.orderedStops.map((stop, idx) => (
                  <li
                    key={stop.agencyId}
                    className="flex items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/60 p-3 dark:border-neutral-800 dark:bg-neutral-900/50"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-950 font-mono text-xs font-bold tabular-nums text-white dark:bg-white dark:text-neutral-950">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                          {stop.agencyCode}
                        </span>
                        <span className="text-neutral-400" aria-hidden>
                          ·
                        </span>
                        <span className="text-neutral-600 dark:text-neutral-400">
                          {localizeStageLabel(stop.stageOrder, lang)}
                        </span>
                        {(stop.counterLabel || stop.floorWing) && (
                          <>
                            <span className="text-neutral-400" aria-hidden>
                              ·
                            </span>
                            <span className="font-mono font-semibold text-green-700 dark:text-green-400">
                              {stop.counterLabel
                                ? `${t('Counter', 'Kaunta')} ${stop.counterLabel}`
                                : ''}
                              {stop.counterLabel && stop.floorWing ? ', ' : ''}
                              {stop.floorWing}
                            </span>
                          </>
                        )}
                        {stop.status !== 'open' && (
                          <>
                            <span className="text-neutral-400" aria-hidden>
                              ·
                            </span>
                            <span
                              className={`font-semibold ${
                                stop.status === 'unavailable'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {localizeDeskStatus(stop.status, lang)}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                        {lang === 'sw'
                          ? AGENCIES_SW[stop.agencyId]?.name ?? stop.agencyName
                          : stop.agencyName}
                      </p>
                      <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                        {stop.services.map((s) => localizeService(s, lang).name).join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Estimated Official Cost */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/60">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  {t('Official Fee Subtotal', 'Jumla ya Ada Rasmi')}
                </h2>
                <span className="font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                  {plan.knownTotalKsh > 0
                    ? `Ksh ${plan.knownTotalKsh.toLocaleString()}`
                    : t('Free', 'Bure')}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                {plan.hasVariableFees
                  ? t(
                      'Some selected services use variable eCitizen schedules (e.g., passport pages, logbook type, or statutory fees). Verify the exact invoice on eCitizen before visiting.',
                      'Baadhi ya huduma zina ada zinazobadilika kulingana na aina ya maombi kwenye eCitizen. Hakiki ankara kabla ya kufika kituoni.',
                    )
                  : t(
                      'Based on published Huduma Kenya Service Delivery Charter fees. All government payments are strictly cashless via eCitizen.',
                      'Kulingana na Mkataba wa Huduma wa Huduma Kenya. Malipo yote ni ya mtandao kupitia eCitizen.',
                    )}
              </p>
            </section>

            {/* Day-of-Visit Coach (collapsible) */}
            <details className="group rounded-xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-900/40">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-neutral-700 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white">
                <span>{t('Day-of-Visit Coach (tips)', 'Mwongozo wa Siku ya Ziara')}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <ul className="space-y-2.5 px-5 pb-5 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                <li>
                  <span className="font-semibold text-neutral-950 dark:text-white">
                    {t('Arrive early:', 'Fika mapema:')}{' '}
                  </span>
                  {plan.services.some((s) => s.flags.needsBiometrics)
                    ? t(
                        'Your plan includes a biometrics/photo desk — arriving before 9:00 AM helps avoid long intake queues.',
                        'Mpango wako una kaunta ya alama za vidole / picha — kufika kabla ya saa 3 asubuhi kunakusaidia kuepuka foleni ndefu.',
                      )
                    : t(
                        'Standard weekday hours are Mon–Fri, 8:00 AM – 5:00 PM. Mid-morning is usually steadier after the opening rush.',
                        'Saa za kazi ni Jumatatu–Ijumaa, saa 2 asubuhi – saa 11 jioni. Katikati ya asubuhi mara nyingi kuna nafuu kidogo.',
                      )}
                </li>
                <li>
                  <span className="font-semibold text-neutral-950 dark:text-white">
                    {t('Follow stop order:', 'Fuata mpangilio wa kaunta:')}{' '}
                  </span>
                  {t(
                    'Finish quick receipt/verification desks first, then move to longer or biometric counters.',
                    'Maliza kaunta za haraka kwanza, kisha nenda kwenye kaunta za alama za vidole au huduma ndefu.',
                  )}
                </li>
                <li>
                  <span className="font-semibold text-neutral-950 dark:text-white">
                    {t('Avoid brokers & cash:', 'Epuka madalali na pesa taslimu:')}{' '}
                  </span>
                  {t(
                    'Pay official fees only inside ecitizen.go.ke via M-Pesa/bank. Never pay anyone outside a counter — report issues to 1919.',
                    'Lipa ada rasmi pekee kupitia ecitizen.go.ke (M-Pesa/benki). Usilipe mtu yeyote nje ya kaunta — piga 1919 ukihitaji msaada.',
                  )}
                </li>
              </ul>
            </details>
          </div>

          {/* Right column: Prerequisites, Alerts, Master Checklist first, then collapsible extras */}
          <div className="space-y-6 lg:col-span-7">

            {/* "Do This First" prerequisite hints across selected services */}
            {planPrereqHints.length > 0 && (
              <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  {t('Do this first (prerequisites)', 'Fanya hivi kwanza (sharti za awali)')}
                </p>
                <ul className="mt-2 space-y-2">
                  {planPrereqHints.map((item) => (
                    <li
                      key={`${item.forService}-${item.label}`}
                      className="flex flex-wrap items-start justify-between gap-2 text-xs text-amber-950 dark:text-amber-100"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold">{item.label}</span>
                        <span className="ml-1.5 text-amber-800/80 dark:text-amber-300/80">
                          ({t('before', 'kabla ya')} {item.forService})
                        </span>
                        <p className="mt-0.5 text-amber-900/85 dark:text-amber-200/80">
                          {item.reason}
                        </p>
                      </div>
                      {item.alreadyInBag ? (
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {t('In bag ✓', 'Kwenye mfuko ✓')}
                        </span>
                      ) : item.serviceId ? (
                        <button
                          type="button"
                          onClick={() => addBagServices([item.serviceId!])}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 print:hidden dark:border-amber-800 dark:bg-neutral-900 dark:text-amber-200"
                        >
                          <Plus className="h-3 w-3" aria-hidden />
                          <span>{t('Add first', 'Ongeza')}</span>
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Smart readiness alerts */}
            {(plan.requiresPoliceAbstract || plan.requiresEcitizenFirst || plan.photocopyDocCount > 0) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {plan.requiresPoliceAbstract && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                    <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="font-semibold">
                        {t('Get Police Abstract first', 'Pata Police Abstract kwanza')}
                      </p>
                      <p className="mt-0.5 text-red-800/90 dark:text-red-200/80">
                        {t(
                          'Required for lost document replacements before queuing at the counter.',
                          'Inahitajika kwa ubadilishaji wa nyaraka zilizopotea kabla ya kupanga foleni.',
                        )}
                      </p>
                    </div>
                  </div>
                )}
                {plan.requiresEcitizenFirst && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600 dark:text-neutral-400" />
                    <div>
                      <p className="font-semibold">
                        {t('Cashless eCitizen payments only', 'Malipo ni ya eCitizen pekee')}
                      </p>
                      <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                        {t(
                          'Do not pay cash at counters. Carry your M-Pesa phone or printed eCitizen receipt.',
                          'Usilipe pesa taslimu kaunta. Beba simu yenye M-Pesa au risiti ya eCitizen.',
                        )}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Deduplicated checklist card */}
            <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60">
              <div className="border-b border-neutral-200 p-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
                      {t('Master Document Checklist', 'Orodha Kuu ya Nyaraka')}
                    </h2>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {t(
                        `${totalDocs} unique items merged across ${plan.services.length} services`,
                        `Nyaraka ${totalDocs} zimeunganishwa kwa huduma ${plan.services.length}`,
                      )}
                      {plan.photocopyDocCount > 0 && (
                        <>
                          <span className="mx-1.5 text-neutral-300 dark:text-neutral-700" aria-hidden>
                            ·
                          </span>
                          <span>
                            {plan.photocopyDocCount}{' '}
                            {t('need photocopies', 'zinahitaji fotokopi')}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      role="group"
                      aria-label={t('Checklist view', 'Mpangilio wa orodha')}
                      className="inline-flex h-8 items-center rounded-md border border-neutral-200 bg-neutral-50 p-0.5 text-[11px] font-semibold print:hidden dark:border-neutral-700 dark:bg-neutral-900"
                    >
                      <button
                        type="button"
                        aria-pressed={!groupByPrep}
                        onClick={() => setGroupByPrep(false)}
                        className={`rounded px-2 py-1 transition-colors ${
                          !groupByPrep
                            ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                            : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {t('All', 'Zote')}
                      </button>
                      <button
                        type="button"
                        aria-pressed={groupByPrep}
                        onClick={() => setGroupByPrep(true)}
                        className={`rounded px-2 py-1 transition-colors ${
                          groupByPrep
                            ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                            : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {t('Group by prep', 'Panga kwa maandalizi')}
                      </button>
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums text-neutral-950 dark:text-white">
                      {checkedCount}/{totalDocs}
                    </span>
                    {checkedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => clearCheckedScope(MASTER_SCOPE)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-950 print:hidden dark:text-neutral-400 dark:hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{t('Reset', 'Weka upya')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Hairline progress bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                  <div
                    className="h-full bg-green-700 transition-all duration-200 dark:bg-green-500"
                    style={{width: `${progressPct}%`}}
                  />
                </div>
              </div>

              {groupByPrep ? (
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {groupedDocs.map((group) => (
                    <div key={group.key}>
                      <div className="bg-neutral-50/80 px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:bg-neutral-900/70 dark:text-neutral-400">
                        {group.title}{' '}
                        <span className="ml-1 font-mono font-normal">({group.docs.length})</span>
                      </div>
                      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                        {group.docs.map((doc) => {
                          const checked = checkedList.includes(doc.key);
                          return (
                            <li key={doc.key}>
                              <label className="flex cursor-pointer items-start gap-3 px-5 py-3 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDocChecked(MASTER_SCOPE, doc.key)}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-green-700 dark:border-neutral-600"
                                />
                                <div className="min-w-0 flex-1">
                                  <span
                                    className={`block text-sm font-medium leading-snug ${
                                      checked
                                        ? 'text-neutral-400 line-through dark:text-neutral-500'
                                        : 'text-neutral-900 dark:text-neutral-100'
                                    }`}
                                  >
                                    {doc.label}
                                  </span>
                                  <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">
                                    {doc.services.length > 1
                                      ? `${t('Needed for', 'Inahitajika kwa')} ${doc.services.length} ${t('services', 'huduma')}: `
                                      : ''}
                                    {doc.services.map((s) => s.agencyCode).join(' · ')}
                                  </span>
                                </div>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {plan.mergedDocs.map((doc) => {
                    const checked = checkedList.includes(doc.key);
                    return (
                      <li key={doc.key}>
                        <label className="flex cursor-pointer items-start gap-3 px-5 py-3.5 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDocChecked(MASTER_SCOPE, doc.key)}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-green-700 dark:border-neutral-600"
                          />
                          <div className="min-w-0 flex-1">
                            <span
                              className={`block text-sm font-medium leading-snug ${
                                checked
                                  ? 'text-neutral-400 line-through dark:text-neutral-500'
                                  : 'text-neutral-900 dark:text-neutral-100'
                              }`}
                            >
                              {doc.label}
                            </span>
                            <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">
                              {doc.services.length > 1
                                ? `${t('Needed for', 'Inahitajika kwa')} ${doc.services.length} ${t('services', 'huduma')}: `
                                : ''}
                              {doc.services.map((s) => s.agencyCode).join(' · ')}
                            </span>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Collapsible secondary tools: Readiness self-check & Save trip */}
            <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white print:hidden dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/50">
              <details className="group">
                <summary className="flex min-h-[50px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      {t('Am I ready to queue? (self-check)', 'Niko tayari kwa foleni? (ukaguzi)')}
                    </span>
                    {uncheckedReadinessCount > 0 && (
                      <span className="font-mono text-xs font-medium text-amber-700 dark:text-amber-400">
                        · {uncheckedReadinessCount}{' '}
                        {t('to check', 'za kuhakiki')}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <div className="px-4 pb-4">
                  <ReadinessCheck
                    scopeKey="visit-master"
                    onStatusChange={setReadinessStatus}
                    input={{
                      needsPoliceAbstract: plan.requiresPoliceAbstract,
                      needsEcitizenFirst: plan.requiresEcitizenFirst,
                      needsOriginalId: plan.services.some(
                        (s) =>
                          s.docTags.includes('Original ID') ||
                          s.docTags.includes('Birth Certificate'),
                      ),
                      needsPhotocopy: plan.photocopyDocCount > 0,
                      needsPhoneEmail: plan.services.some((s) =>
                        s.docTags.includes('Phone / Email'),
                      ),
                      needsBiometrics: plan.services.some((s) => s.flags.needsBiometrics),
                      noDocsNeeded: plan.services.every((s) => s.id === 'care-inquiry'),
                    }}
                  />
                </div>
              </details>

              <details className="group">
                <summary className="flex min-h-[50px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                  <span>{t('Save this trip for later', 'Hifadhi ziara hii kwa baadaye')}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <form
                  onSubmit={handleSaveTrip}
                  className="flex flex-col gap-2 px-5 pb-4 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    value={tripName}
                    onChange={(e) => setTripName(e.target.value)}
                    placeholder={t(
                      'Name this trip (e.g., Monday Nairobi visit)…',
                      'Ipe ziara hii jina (k.m., Ziara ya Jumatatu)…',
                    )}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
                  />
                  <button
                    type="submit"
                    className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
                  >
                    <Bookmark className="h-3.5 w-3.5" aria-hidden />
                    <span>{t('Save Trip', 'Hifadhi Ziara')}</span>
                  </button>
                </form>
              </details>
            </div>
          </div>
        </div>
      )}

      {/* Saved Trips (always visible if any exist) */}
      {state.savedTrips.length > 0 && (
        <section className="mt-12 border-t border-neutral-200 pt-8 print:hidden dark:border-neutral-800">
          <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
            {t('Saved Trips on This Device', 'Ziara Zilizohifadhiwa Kwenye Kifaa Hiki')}
          </h2>
          <div className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/60">
            {state.savedTrips.map((trip) => (
              <div
                key={trip.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-neutral-950 dark:text-white">
                    {trip.label}
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {trip.serviceIds.length}{' '}
                    {trip.serviceIds.length === 1 ? 'service' : 'services'}
                    <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
                      ·
                    </span>
                    {new Date(trip.savedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBagServices(trip.serviceIds);
                      toast.success(
                        t(`Loaded "${trip.label}".`, `"${trip.label}" imepakiwa.`),
                      );
                    }}
                    className={`rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                  >
                    {t('Load into Bag', 'Weka kwenye Mfuko')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteTrip(trip.id)}
                    aria-label={`Delete ${trip.label}`}
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
