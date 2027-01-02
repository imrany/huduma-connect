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
  MessageCircle,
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
import {buildWhatsAppShareUrl, copyTextToClipboard} from '../clipboard.ts';
import {ReadAloudButton} from '../components/ReadAloudButton.tsx';
import {
  buildMapsDirectionsUrl,
  classifyDocPrepGroup,
  type DocPrepGroup,
} from '../guidance.ts';
import {
  formatLocalizedVisitChecklistText,
  localizeDeskStatus,
  localizeService,
} from '../localize.ts';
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
  const [groupByPrep, setGroupByPrep] = useState(false);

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

  const handleCopyChecklist = async () => {
    const ok = await copyTextToClipboard(checklistShareText);
    if (ok) {
      setCopied('wa');
      toast.success(t('Visit checklist copied.', 'Orodha ya ziara imenakiliwa.'));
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
      `${t('Documents to carry', 'Nyaraka za kubeba')}:`,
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

  const groupedDocs = useMemo(() => {
    const order: DocPrepGroup[] = ['original', 'photocopy', 'digital', 'other'];
    const labels: Record<DocPrepGroup, string> = {
      original: t('Originals to carry', 'Hati halisi za kubeba'),
      photocopy: t('Photocopies to prepare', 'Fotokopi za kuandaa'),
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
      <div className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-neutral-800">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {state.centreProfile.centerName}
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            {t('Visit Planner', 'Mpango wa Ziara')}
          </p>
          <h1
            className="mt-2 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
            style={{textWrap: 'balance'}}
          >
            {t('Your Visit Checklist', 'Orodha Yako ya Ziara')}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
            {t(
              'Combine multiple services into one checklist. Duplicate documents across desks are merged automatically.',
              'Unganisha huduma nyingi kwenye orodha moja. Nyaraka zinazojirudia zinaunganishwa moja kwa moja.',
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
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 ${FOCUS}`}
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyChecklist()}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {copied === 'wa' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{copied === 'wa' ? t('Copied', 'Imenakiliwa') : t('Copy text', 'Nakili')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {copied === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{copied === 'link' ? t('Link copied', 'Kimenakiliwa') : t('Share link', 'Kiungo')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              <span>{t('Print', 'Chapisha')}</span>
            </button>
            <ReadAloudButton text={readAloudVisitText} className="h-10" />
          </div>
        )}
      </div>

      {/* Incoming shared Visit Plan banner (?items=...) */}
      {sharedItemIds.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between print:hidden dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="text-xs text-emerald-950 dark:text-emerald-100">
            <span className="font-bold">
              {t(
                `Shared Visit Plan (${sharedItemIds.length} services)`,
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
                'Save services from the Directory to build one combined checklist, or start with a pack below.',
                'Hifadhi huduma kutoka kwenye Orodha ili kuunda orodha moja, au anza na kifurushi hapa chini.',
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
              {t('Common multi-service trips', 'Safari za kawaida za huduma nyingi')}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
      ) : (
        /* Active Visit Plan: single unified clean grid */
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left column: Selected Services (with desk overrides) & Fee Summary */}
          <div className="space-y-6 lg:col-span-5">
            <section>
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5 dark:border-neutral-800">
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
                  const override = state.counterOverrides[svc.agencyId];
                  const counterLabel = override?.counterNumber?.trim();
                  const floorWing = override?.floorWing?.trim();
                  const deskStatus =
                    override?.status === 'busy' || override?.status === 'unavailable'
                      ? override.status
                      : 'open';

                  return (
                    <li key={svc.id} className="flex items-start justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                            {svc.agencyCode}
                          </span>
                          <span aria-hidden>·</span>
                          <span>{svc.timeline}</span>
                          {(counterLabel || floorWing) && (
                            <>
                              <span aria-hidden>·</span>
                              <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                                {counterLabel ? `${t('Ctr', 'Knt')} ${counterLabel}` : ''}
                                {counterLabel && floorWing ? ', ' : ''}
                                {floorWing}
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
                        <Link
                          to="/"
                          search={{service: svc.id}}
                          className="mt-0.5 block text-sm font-semibold text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                        >
                          {svc.name}
                        </Link>
                        <div className="mt-0.5 font-mono text-xs text-neutral-600 dark:text-neutral-400">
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

              {/* Add another service (collapsible) */}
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
                      <option value="">{t('Choose a service…', 'Chagua huduma…')}</option>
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

            {/* Accurate Official Fee Summary */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#141417]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  {t('Estimated Official Fees', 'Makadirio ya Ada Rasmi')}
                </h2>
                <div className="text-right">
                  <span className="font-mono text-xl font-bold tabular-nums text-neutral-950 dark:text-white">
                    {plan.knownTotalKsh > 0
                      ? `Ksh ${plan.knownTotalKsh.toLocaleString()}`
                      : plan.hasVariableFees
                        ? t('Varies (check eCitizen)', 'Inabadilika (hakiki eCitizen)')
                        : t('Free', 'Bure')}
                  </span>
                  {plan.knownTotalKsh > 0 && plan.hasVariableFees && (
                    <span className="mt-0.5 block text-xs font-medium text-amber-700 dark:text-amber-400">
                      {t('+ eCitizen schedule fees', '+ ada nyingine za eCitizen')}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                {plan.hasVariableFees
                  ? t(
                      'One or more selected services depend on category/invoice on eCitizen (e.g., passport pages, logbook type, or statutory schedules). Verify your exact invoice before paying.',
                      'Baadhi ya huduma zinategemea aina ya maombi kwenye eCitizen. Hakiki ankara halisi kabla ya kulipa.',
                    )
                  : t(
                      'All official government payments are cashless via ecitizen.go.ke (M-Pesa, card, or authorised bank slip). Reception guidance and queues are free.',
                      'Malipo yote ya serikali ni kupitia ecitizen.go.ke pekee (M-Pesa au benki). Mwongozo na foleni ni bure.',
                    )}
              </p>
            </section>

            {/* Save trip cleanly */}
            <form
              onSubmit={handleSaveTrip}
              className="flex flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center print:hidden dark:border-neutral-800 dark:bg-[#141417]"
            >
              <input
                type="text"
                value={tripName}
                onChange={(e) => setTripName(e.target.value)}
                placeholder={t(
                  'Name this trip to save for later…',
                  'Ipe ziara hii jina uhifadhi…',
                )}
                className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-neutral-400"
              />
              <button
                type="submit"
                className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden />
                <span>{t('Save Trip', 'Hifadhi')}</span>
              </button>
            </form>
          </div>

          {/* Right column: Key Alerts & Combined Document Checklist */}
          <div className="space-y-5 lg:col-span-7">
            {(plan.requiresPoliceAbstract || plan.requiresEcitizenFirst) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {plan.requiresPoliceAbstract && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                    <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="font-semibold">
                        {t('Police Abstract required', 'Police Abstract inahitajika')}
                      </p>
                      <p className="mt-0.5 text-red-800/90 dark:text-red-200/80">
                        {t(
                          'Carry an original Police Abstract for lost document replacements.',
                          'Beba Police Abstract halisi kwa kubadilisha nyaraka zilizopotea.',
                        )}
                      </p>
                    </div>
                  </div>
                )}
                {plan.requiresEcitizenFirst && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-white p-3.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-[#141417] dark:text-neutral-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="font-semibold">
                        {t('Cashless eCitizen only', 'Malipo ni ya eCitizen pekee')}
                      </p>
                      <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                        {t(
                          'Pay on ecitizen.go.ke (M-Pesa/bank). Carry your active phone or printed receipt.',
                          'Lipa kupitia ecitizen.go.ke (M-Pesa/benki). Beba simu yako au risiti.',
                        )}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]">
              <div className="border-b border-neutral-200 p-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
                      {t('Combined Document Checklist', 'Orodha Kuu ya Nyaraka')}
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
                            {t('with photocopies', 'zinahitaji fotokopi')}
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
                        {t('Group by prep', 'Panga kwa aina')}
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
                    className="h-full bg-emerald-700 transition-all duration-200 dark:bg-emerald-500"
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
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-700 dark:border-neutral-600"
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
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-700 dark:border-neutral-600"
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
          </div>
        </div>
      )}

      {/* Saved Trips (always visible if any exist) */}
      {state.savedTrips.length > 0 && (
        <section className="mt-12 border-t border-neutral-200 pt-8 print:hidden dark:border-neutral-800">
          <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
            {t('Saved Trips on This Device', 'Ziara Zilizohifadhiwa Kwenye Kifaa Hiki')}
          </h2>
          <div className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141417]">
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
