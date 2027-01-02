import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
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
import {AgencyLogo} from '../agencyBranding.tsx';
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

  const feeSummaryLabel =
    plan.knownTotalKsh > 0
      ? `Ksh ${plan.knownTotalKsh.toLocaleString()}${plan.hasVariableFees ? ' +' : ''}`
      : plan.hasVariableFees
        ? t('Varies', 'Inabadilika')
        : t('Free', 'Bure');

  const renderDocButton = (doc: (typeof plan.mergedDocs)[number]) => {
    const checked = checkedList.includes(doc.key);
    return (
      <li key={doc.key}>
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={() => toggleDocChecked(MASTER_SCOPE, doc.key)}
          className={`flex min-h-[52px] w-full items-start gap-3.5 px-5 py-3.5 text-left transition-colors ${FOCUS} ${
            checked
              ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
              : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
          }`}
        >
          <span
            aria-hidden
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
              checked
                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-950'
            }`}
          >
            {checked && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
          </span>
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
        </button>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Friendly Editorial Header */}
      <div className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-neutral-800">
        <div>
          <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
            {state.centreProfile.centerName}
            <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
              ·
            </span>
            {t('Visit planner', 'Mpango wa ziara')}
          </p>
          <h1
            className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
            style={{textWrap: 'balance'}}
          >
            {t('Your Visit Checklist', 'Orodha Yako ya Ziara')}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
            {t(
              'See everything you need to pack in one place. Duplicate IDs or copies across services are automatically combined.',
              'Ona kila kitu unachohitaji kubeba mahali pamoja. Nyaraka zinazojirudia zimeunganishwa.',
            )}
          </p>
          {(state.centreProfile.centerLocation || state.centreProfile.serviceHours) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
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
              className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 ${FOCUS}`}
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyChecklist()}
              className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {copied === 'wa' ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden />
              )}
              <span>{copied === 'wa' ? t('Copied', 'Imenakiliwa') : t('Copy text', 'Nakili')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
            >
              {copied === 'link' ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              )}
              <span>{copied === 'link' ? t('Link copied', 'Kimenakiliwa') : t('Share link', 'Kiungo')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-neutral-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
            >
              <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{t('Print', 'Chapisha')}</span>
            </button>
            <ReadAloudButton text={readAloudVisitText} className="min-h-[42px]" />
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
              className={`min-h-[38px] rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 ${FOCUS}`}
            >
              {t('Load Plan', 'Pakia Mpango')}
            </button>
            <button
              type="button"
              onClick={() => {
                addBagServices(sharedItemIds);
                void navigate({to: '/visit', search: {}, replace: true});
                toast.success(t('Added to your visit.', 'Zimeongezwa kwenye ziara.'));
              }}
              className={`min-h-[38px] rounded-xl border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-neutral-900 dark:text-emerald-200 ${FOCUS}`}
            >
              {t('Add to Visit', 'Ongeza')}
            </button>
          </div>
        </div>
      )}

      {/* Empty state with friendly quick starter packs */}
      {plan.services.length === 0 ? (
        <div className="py-10">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center shadow-xs sm:p-10 dark:border-neutral-800 dark:bg-[#141417]">
            <h2 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
              {t('Nothing saved for your visit yet', 'Bado hujahifadhi huduma ya ziara')}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              {t(
                'Pick any service from the Directory to build a single packing list, or load a popular multi-service trip below.',
                'Chagua huduma kutoka kwenye Orodha ili kuunda orodha moja ya maandalizi, au tumia kifurushi cha kawaida hapa chini.',
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-700 ${FOCUS}`}
              >
                <span>{t('Browse Services', 'Vinjari Huduma')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="mt-10">
            <h3 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              {t('Popular multi-service trips', 'Safari za kawaida za huduma nyingi')}
            </h3>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'One tap loads all matching services and merges their documents.',
                'Bonyeza mara moja kuweka huduma zinazoendana pamoja.',
              )}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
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
                  className={`group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 text-left transition-all hover:border-red-300 hover:shadow-sm dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-red-800 ${FOCUS}`}
                >
                  <div>
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-neutral-950 group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400">
                        {lang === 'sw' ? bundle.titleSw : bundle.titleEn}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                        {bundle.serviceIds.length}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {lang === 'sw' ? bundle.subtitleSw : bundle.subtitleEn}
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-neutral-900 group-hover:text-red-600 dark:text-neutral-200 dark:group-hover:text-red-400">
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    <span>{t('Load trip checklist', 'Weka kwenye orodha')}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Active Visit Plan */
        <div className="mt-7 space-y-7">
          {/* Calm 3-metric overview strip */}
          <dl className="grid grid-cols-1 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141417]">
            <div className="px-5 py-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('Services planned', 'Huduma zilizopangwa')}
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                {plan.services.length}
              </dd>
            </div>
            <div className="px-5 py-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('Estimated official fees', 'Makadirio ya ada rasmi')}
              </dt>
              <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                {feeSummaryLabel}
              </dd>
            </div>
            <div className="px-5 py-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('Items packed', 'Vitu vilivyoandaliwa')}
              </dt>
              <dd className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                  {checkedCount}/{totalDocs}
                </span>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  ({progressPct}%)
                </span>
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left column: Selected Services, Add Service & Fee Guidance */}
            <div className="space-y-6 lg:col-span-5">
              <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]">
                <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
                  <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                    {t('Your services', 'Huduma zako')}{' '}
                    <span className="font-mono text-sm font-normal tabular-nums text-neutral-500">
                      ({plan.services.length})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      clearBag();
                      toast.info(t('Cleared saved services.', 'Huduma zilizohifadhiwa zimefutwa.'));
                    }}
                    className={`text-xs font-medium text-neutral-500 hover:text-red-600 print:hidden dark:text-neutral-400 dark:hover:text-red-400 ${FOCUS}`}
                  >
                    {t('Clear all', 'Futa zote')}
                  </button>
                </div>

                <ul className="divide-y divide-neutral-200/80 dark:divide-neutral-800">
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
                      <li key={svc.id} className="flex items-start justify-between gap-3 px-5 py-4">
                        <div className="flex min-w-0 items-start gap-3">
                          <AgencyLogo
                            agencyId={svc.agencyId}
                            className="mt-0.5 h-9 w-9 shrink-0"
                          />
                          <div className="min-w-0">
                            <Link
                              to="/"
                              search={{service: svc.id}}
                              className="block text-sm font-semibold leading-snug text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                            >
                              {svc.name}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                                {svc.agencyCode}
                              </span>
                              <span aria-hidden>·</span>
                              <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                                {svc.fee}
                              </span>
                              <span aria-hidden>·</span>
                              <span>{svc.timeline}</span>
                              {(counterLabel || floorWing) && (
                                <>
                                  <span aria-hidden>·</span>
                                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                    {counterLabel ? `${t('Counter', 'Kaunta')} ${counterLabel}` : ''}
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
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleBagService(svc.id)}
                          aria-label={`${t('Remove', 'Ondoa')} ${svc.name}`}
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-red-600 print:hidden dark:hover:bg-neutral-800 dark:hover:text-red-400 ${FOCUS}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* Friendly inline Quick-add service */}
                {remainingServices.length > 0 && (
                  <div className="border-t border-neutral-200 bg-neutral-50/70 px-5 py-3.5 print:hidden dark:border-neutral-800 dark:bg-neutral-900/40">
                    <label
                      htmlFor="visit-quick-add"
                      className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                    >
                      {t('Need to add another service?', 'Ongeza huduma nyingine?')}
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <select
                        id="visit-quick-add"
                        value={quickPickId}
                        onChange={(e) => setQuickPickId(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 text-xs text-neutral-900 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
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
                        className={`inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-neutral-950 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden />
                        <span>{t('Add', 'Ongeza')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Fee breakdown & guidance */}
              <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#141417]">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-bold text-neutral-950 dark:text-white">
                    {t('Payment & fee notes', 'Maelezo ya ada na malipo')}
                  </h2>
                  {plan.knownTotalKsh > 0 && plan.hasVariableFees && (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      {t('+ eCitizen schedule fees', '+ ada za eCitizen')}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {plan.hasVariableFees
                    ? t(
                        'One or more selected services depend on category or invoice on eCitizen (for example passport pages or vehicle class). Confirm your exact invoice inside eCitizen before paying.',
                        'Baadhi ya huduma zinategemea aina ya maombi kwenye eCitizen. Hakiki ankara halisi ndani ya eCitizen kabla ya kulipa.',
                      )
                    : t(
                        'All official government payments are cashless via ecitizen.go.ke (M-Pesa, card, or authorised bank slip). Reception guidance and queues are always free.',
                        'Malipo yote ya serikali ni kupitia ecitizen.go.ke pekee (M-Pesa au benki). Mwongozo na foleni ni bure.',
                      )}
                </p>
              </section>

              {/* Save trip for future visits */}
              <form
                onSubmit={handleSaveTrip}
                className="flex flex-col gap-2.5 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center print:hidden dark:border-neutral-800 dark:bg-[#141417]"
              >
                <input
                  type="text"
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  placeholder={t(
                    'Name this checklist to reuse later…',
                    'Ipe orodha hii jina uhifadhi…',
                  )}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-500"
                />
                <button
                  type="submit"
                  className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-neutral-200 bg-neutral-50 px-4 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-400 hover:bg-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  <Bookmark className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('Save Checklist', 'Hifadhi Orodha')}</span>
                </button>
              </form>
            </div>

            {/* Right column: Key Reminders & Combined Document Checklist */}
            <div className="space-y-5 lg:col-span-7">
              {(plan.requiresPoliceAbstract || plan.requiresEcitizenFirst) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {plan.requiresPoliceAbstract && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                      <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <div>
                        <p className="font-semibold">
                          {t('Police Abstract required', 'Police Abstract inahitajika')}
                        </p>
                        <p className="mt-0.5 leading-relaxed text-red-800/90 dark:text-red-200/80">
                          {t(
                            'Carry an original Police Abstract for lost document replacements.',
                            'Beba Police Abstract halisi kwa kubadilisha nyaraka zilizopotea.',
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                  {plan.requiresEcitizenFirst && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-[#141417] dark:text-neutral-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <p className="font-semibold">
                          {t('Cashless eCitizen only', 'Malipo ni ya eCitizen pekee')}
                        </p>
                        <p className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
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

              <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]">
                <div className="border-b border-neutral-200 p-5 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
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
                        className="inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs font-semibold print:hidden dark:border-neutral-700 dark:bg-neutral-900"
                      >
                        <button
                          type="button"
                          aria-pressed={!groupByPrep}
                          onClick={() => setGroupByPrep(false)}
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            !groupByPrep
                              ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                              : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {t('All items', 'Zote')}
                        </button>
                        <button
                          type="button"
                          aria-pressed={groupByPrep}
                          onClick={() => setGroupByPrep(true)}
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            groupByPrep
                              ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                              : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {t('By type', 'Kwa aina')}
                        </button>
                      </div>
                      {checkedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => clearCheckedScope(MASTER_SCOPE)}
                          className={`inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-950 print:hidden dark:text-neutral-400 dark:hover:text-white ${FOCUS}`}
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{t('Reset', 'Weka upya')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Hairline progress bar */}
                  <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-200 dark:bg-emerald-500"
                      style={{width: `${progressPct}%`}}
                    />
                  </div>
                </div>

                {groupByPrep ? (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {groupedDocs.map((group) => (
                      <div key={group.key}>
                        <div className="bg-neutral-50/90 px-5 py-2.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300">
                          {group.title}{' '}
                          <span className="ml-1 font-mono font-normal text-neutral-500">
                            ({group.docs.length})
                          </span>
                        </div>
                        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                          {group.docs.map(renderDocButton)}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {plan.mergedDocs.map(renderDocButton)}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Saved Trips (always visible if any exist) */}
      {state.savedTrips.length > 0 && (
        <section className="mt-12 border-t border-neutral-200 pt-8 print:hidden dark:border-neutral-800">
          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {t('Saved checklists on this device', 'Orodha zilizohifadhiwa kwenye kifaa hiki')}
          </h2>
          <div className="mt-4 divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141417]">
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
                    className={`min-h-[38px] rounded-xl border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                  >
                    {t('Load checklist', 'Pakia orodha')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteTrip(trip.id)}
                    aria-label={`${t('Delete', 'Futa')} ${trip.label}`}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800 dark:hover:text-red-400 ${FOCUS}`}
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
