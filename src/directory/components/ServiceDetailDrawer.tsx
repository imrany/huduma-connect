import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Link2,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  Share2,
  Square,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {DepartmentChecklistFeedback} from '../../components/DepartmentChecklistFeedback.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {AgencyLogo} from '../agencyBranding.tsx';
import {
  DIRECTORY_SERVICES,
  type DirectoryService,
} from '../catalog.ts';
import {
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  copyTextToClipboard,
} from '../clipboard.ts';
import {
  formatLocalizedServiceChecklistText,
  localizeDeskStatus,
  localizePaymentChannel,
  localizeService,
} from '../localize.ts';
import {getServicePrerequisites} from '../guidance.ts';
import {useDirectoryState} from '../store.ts';
import {ReadAloudButton} from './ReadAloudButton.tsx';
import {ReadinessCheck} from './ReadinessCheck.tsx';
import {VisitWalkthrough} from './VisitWalkthrough.tsx';

interface ServiceDetailDrawerProps {
  service: DirectoryService | null;
  onClose: () => void;
  onSelectService: (serviceId: string) => void;
}

export const ServiceDetailDrawer: React.FC<ServiceDetailDrawerProps> = ({
  service,
  onClose,
  onSelectService,
}) => {
  const {lang, t} = useLanguage();
  const toast = useToast();
  const {state, toggleBagService, toggleDocChecked, clearCheckedScope} = useDirectoryState();
  const [copiedKey, setCopiedKey] = useState<'checklist' | 'link' | null>(null);
  const [showShareMenu, setShowShareMenu] = useState(false);

  useEffect(() => {
    setShowShareMenu(false);
  }, [service?.id]);

  useEffect(() => {
    if (!service) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [service, onClose]);

  const related = useMemo(() => {
    if (!service) return [];
    const sameAgency = DIRECTORY_SERVICES.filter(
      (s) => s.agencyId === service.agencyId && s.id !== service.id,
    );
    if (sameAgency.length >= 3) return sameAgency.slice(0, 4);
    const sameCategory = DIRECTORY_SERVICES.filter(
      (s) =>
        s.agencyCategory === service.agencyCategory &&
        s.agencyId !== service.agencyId &&
        s.id !== service.id,
    );
    return [...sameAgency, ...sameCategory].slice(0, 4);
  }, [service]);

  if (!service) return null;

  const localized = localizeService(service, lang);
  const localizedChannel = localizePaymentChannel(service.paymentChannel, lang);
  const readAloudText = [
    localized.name,
    localized.agencyName,
    `${t('Official Fee', 'Ada Rasmi')}: ${localized.fee}`,
    `${t('Timeline', 'Muda')}: ${localized.timeline}`,
    `${t('Required documents', 'Nyaraka zinazohitajika')}:`,
    ...localized.requirements,
    ...(localized.notes ? [localized.notes] : []),
  ].join('. ');

  const scopeKey = `svc:${service.id}`;
  const checkedList = state.checkedDocs[scopeKey] ?? [];
  const inBag = state.visitBag.includes(service.id);
  const override = state.counterOverrides[service.agencyId];
  const counterLabel = override?.counterNumber?.trim() || '';
  const floorLabel = override?.floorWing?.trim() || '';
  const deskStatus =
    override?.status === 'busy' || override?.status === 'unavailable'
      ? override.status
      : 'open';
  const checkedCount = localized.requirements.filter((_, i) =>
    checkedList.includes(`r:${i}`),
  ).length;
  const pct =
    service.requirements.length > 0
      ? Math.round((checkedCount / service.requirements.length) * 100)
      : 0;

  const shareChecklistText = formatLocalizedServiceChecklistText(
    service,
    state.centreProfile.centerName,
    counterLabel,
    lang,
    deskStatus,
  );
  const whatsappShareUrl = buildWhatsAppShareUrl(shareChecklistText);
  const smsShareUrl = buildSmsShareUrl(shareChecklistText);

  const handleCopyChecklist = async () => {
    const ok = await copyTextToClipboard(shareChecklistText);
    if (ok) {
      setCopiedKey('checklist');
      toast.success(t('Checklist copied for WhatsApp.', 'Orodha imenakiliwa.'));
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      toast.error(t('Could not copy checklist.', 'Imeshindwa kunakili.'));
    }
  };

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/?service=${encodeURIComponent(service.id)}`;
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedKey('link');
      toast.success(t('Direct link copied.', 'Kiungo kimenakiliwa.'));
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      toast.error(t('Could not copy link.', 'Imeshindwa kunakili kiungo.'));
    }
  };

  const notices: string[] = [];
  if (service.flags.needsCashlessEcitizen) {
    notices.push(
      t(
        'Cashless payment only via eCitizen (M-Pesa / bank). No cash accepted at counters.',
        'Malipo ni ya mtandao pekee kupitia eCitizen (M-Pesa / benki). Hakuna fedha taslimu.',
      ),
    );
  }
  if (service.flags.needsPrebooking) {
    notices.push(
      t(
        'Apply or print your eCitizen form/appointment slip before visiting.',
        'Jaza au chapisha fomu ya eCitizen kabla ya kufika kituoni.',
      ),
    );
  }
  if (service.flags.needsPhotocopy) {
    notices.push(
      t(
        'Carry clear photocopies of supporting IDs/certificates to save queueing time.',
        'Beba nakala (photocopy) zilizo wazi za nyaraka muhimu.',
      ),
    );
  }
  if (service.flags.needsBiometrics) {
    notices.push(
      t(
        'Requires in-person fingerprint / photo biometric capture.',
        'Inahitaji kufika binafsi kwa alama za vidole na picha.',
      ),
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch print:static print:block"
      role="dialog"
      aria-modal="true"
      aria-label={service.name}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close service details"
        onClick={onClose}
        className="fixed inset-0 bg-neutral-950/45 backdrop-blur-[1px] transition-opacity print:hidden"
      />

      {/* Bottom sheet on mobile / Slide-over drawer on desktop */}
      <aside className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-neutral-200 bg-white shadow-2xl sm:h-full sm:max-h-none sm:max-w-2xl sm:rounded-none sm:border-l sm:border-t-0 dark:border-neutral-800 dark:bg-[#141417] print:max-w-none print:border-0 print:shadow-none">
        <div
          className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-neutral-300 sm:hidden dark:bg-neutral-700 print:hidden"
          aria-hidden
        />
        {/* Sticky drawer header */}
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4 sm:px-6 dark:border-neutral-800">
          <div className="flex min-w-0 items-start gap-3">
            <AgencyLogo agencyId={service.agencyId} className="mt-0.5 h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="font-mono font-bold text-neutral-900 dark:text-neutral-100">
                  {service.agencyCode}
                </span>
                <span aria-hidden>·</span>
                <span>{localized.agencyName}</span>
                {counterLabel && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      {t('Counter', 'Kaunta')} {counterLabel}
                      {floorLabel ? ` (${floorLabel})` : ''}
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
              <h2
                className="mt-1 font-display text-lg font-bold tracking-tight text-neutral-950 sm:text-2xl dark:text-white"
                style={{textWrap: 'balance'}}
              >
                {localized.name}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 sm:h-9 sm:w-9 sm:rounded-lg dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white print:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            {localized.summary}
          </p>

          {/* Spec ledger */}
          <dl className="mt-5 grid grid-cols-1 divide-y divide-neutral-200/80 rounded-xl bg-[#F6F6F3] px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:bg-neutral-900">
            <div className="py-3 sm:pr-4">
              <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t('Official Fee', 'Ada Rasmi')}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold tabular-nums text-neutral-950 dark:text-white">
                {localized.fee}
              </dd>
            </div>
            <div className="py-3 sm:px-4">
              <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t('Charter Timeline', 'Muda wa Huduma')}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                {localized.timeline}
              </dd>
            </div>
            <div className="py-3 sm:pl-4">
              <dt className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {t('Payment Channel', 'Njia ya Malipo')}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                {localizedChannel}
              </dd>
            </div>
          </dl>

          {/* Primary action row: 2 clear choices (44px+ mobile touch target) */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5 print:hidden">
            <button
              type="button"
              onClick={() => toggleBagService(service.id)}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-none sm:rounded-lg ${
                inBag
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-red-600 text-white hover:bg-red-700'
              }`}
            >
              {inBag ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>
                {inBag
                  ? t('Added to Visit Bag', 'Imeongezwa Kwenye Mfuko')
                  : t('Add to Visit Bag', 'Ongeza Kwenye Ziara')}
              </span>
            </button>
            <button
              type="button"
              aria-expanded={showShareMenu}
              onClick={() => setShowShareMenu((v) => !v)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors sm:rounded-lg ${
                showShareMenu
                  ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                  : 'border-neutral-200 text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900'
              }`}
            >
              <Share2 className="h-4 w-4" aria-hidden />
              <span>{t('Share / Print', 'Shiriki / Chapisha')}</span>
            </button>
          </div>

          {showShareMenu && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/80 p-3 print:hidden dark:border-neutral-800 dark:bg-neutral-900/60">
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                <span>WhatsApp</span>
              </a>
              <a
                href={smsShareUrl}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                <span>SMS</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden />
                <span>{t('Print', 'Chapisha')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyChecklist()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                {copiedKey === 'checklist' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                )}
                <span>{t('Copy checklist', 'Nakili orodha')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                {copiedKey === 'link' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                ) : (
                  <Link2 className="h-3.5 w-3.5" aria-hidden />
                )}
                <span>{t('Share link', 'Kiungo')}</span>
              </button>
              <ReadAloudButton text={readAloudText} className="min-h-[38px]" />
            </div>
          )}

          {/* "Do This First" prerequisite hints */}
          {(() => {
            const prereqs = getServicePrerequisites(service.id);
            if (prereqs.length === 0) return null;
            return (
              <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  {t('Do this first', 'Fanya hili kwanza')}
                </p>
                <ul className="mt-2 space-y-2">
                  {prereqs.map((pre) => (
                    <li
                      key={pre.labelEn}
                      className="flex flex-wrap items-start justify-between gap-2 text-xs text-amber-950 dark:text-amber-100"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold">
                          {lang === 'sw' ? pre.labelSw : pre.labelEn}
                        </span>
                        <p className="mt-0.5 text-amber-900/85 dark:text-amber-200/80">
                          {lang === 'sw' ? pre.reasonSw : pre.reasonEn}
                        </p>
                      </div>
                      {pre.serviceId && pre.serviceId !== service.id && (
                        <button
                          type="button"
                          onClick={() => onSelectService(pre.serviceId!)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-800 dark:bg-neutral-900 dark:text-amber-200"
                        >
                          <span>{t('View guide', 'Angalia')}</span>
                          <ArrowRight className="h-3 w-3" aria-hidden />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })()}

          {/* Interactive required documents checklist */}
          <section className="mt-7">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  {t('Required documents', 'Nyaraka zinazohitajika')}
                </h3>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {t(
                    'Tick items as you pack them. Saved automatically on this device.',
                    'Weka alama unapopakia. Inahifadhiwa moja kwa moja kwenye kifaa hiki.',
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs">
                <span className="font-mono font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                  {checkedCount}/{service.requirements.length}
                </span>
                {checkedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => clearCheckedScope(scopeKey)}
                    className="font-medium text-neutral-500 hover:text-neutral-950 hover:underline dark:text-neutral-400 dark:hover:text-white print:hidden"
                  >
                    {t('Reset', 'Futa')}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className="h-full bg-emerald-600 transition-transform duration-200 origin-left"
                style={{transform: `scaleX(${pct / 100})`}}
              />
            </div>

            <ul className="mt-3 divide-y divide-neutral-200/80 border-b border-neutral-200/80 dark:divide-neutral-800 dark:border-neutral-800">
              {localized.requirements.map((req, idx) => {
                const docKey = `r:${idx}`;
                const checked = checkedList.includes(docKey);
                return (
                  <li key={docKey}>
                    <button
                      type="button"
                      onClick={() => toggleDocChecked(scopeKey, docKey)}
                      aria-pressed={checked}
                      className="flex min-h-[44px] w-full items-start gap-3 py-3 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                    >
                      {checked ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
                      )}
                      <span
                        className={`text-sm leading-relaxed ${
                          checked
                            ? 'text-neutral-400 line-through dark:text-neutral-500'
                            : 'text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        {req}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Collapsible secondary guidance sections (progressive disclosure) */}
          <div className="mt-7 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {/* 1. Walkthrough & notes */}
            <details className="group">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                <span>
                  {t(
                    'Step-by-step visit guide & notes',
                    'Mwongozo wa hatua kwa hatua na maelezo',
                  )}
                </span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="pb-5">
                <VisitWalkthrough
                  service={service}
                  counterLabel={counterLabel}
                  floorLabel={floorLabel}
                />
                {(localized.notes || notices.length > 0) && (
                  <section className="mt-5 rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                    <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      <AlertCircle
                        className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400"
                        aria-hidden
                      />
                      <span>{t('Before you leave home', 'Kabla ya kuondoka nyumbani')}</span>
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                      {localized.notes && <li>· {localized.notes}</li>}
                      {notices.map((n) => (
                        <li key={n}>· {n}</li>
                      ))}
                      <li>
                        · {t('Typical hours:', 'Saa za kazi:')} {localized.typicalHours}
                      </li>
                    </ul>
                  </section>
                )}
              </div>
            </details>

            {/* 2. Pre-queue readiness check */}
            <details className="group">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                <span>
                  {t('Am I ready to queue? (self-check)', 'Niko tayari kwa foleni? (ukaguzi)')}
                </span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="pb-5">
                <ReadinessCheck
                  compact
                  scopeKey={`svc:${service.id}`}
                  input={{
                    needsPoliceAbstract: service.docTags.includes('Police Abstract'),
                    needsEcitizenFirst:
                      service.flags.needsCashlessEcitizen || service.flags.needsPrebooking,
                    needsOriginalId:
                      service.docTags.includes('Original ID') ||
                      service.docTags.includes('Birth Certificate'),
                    needsPhotocopy: service.flags.needsPhotocopy,
                    needsPhoneEmail: service.docTags.includes('Phone / Email'),
                    needsBiometrics: service.flags.needsBiometrics,
                    noDocsNeeded: service.id === 'care-inquiry',
                  }}
                />
              </div>
            </details>

            {/* 3. Report missing item or outdated fee */}
            <details className="group print:hidden">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                <span>
                  {t(
                    'Report a missing item or outdated fee',
                    'Ripoti kitu kilichokosekana au ada ya zamani',
                  )}
                </span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="pb-5">
                <DepartmentChecklistFeedback scopeKey={service.id} />
              </div>
            </details>

            {/* 4. Related services */}
            {related.length > 0 && (
              <details className="group print:hidden">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                  <span>
                    {t('Related services', 'Huduma zinazohusiana')}{' '}
                    <span className="ml-1 font-mono text-xs font-normal text-neutral-500">
                      ({related.length})
                    </span>
                  </span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <ul className="divide-y divide-neutral-100 pb-3 dark:divide-neutral-800/80">
                  {related.map((rawItem) => {
                    const item = localizeService(rawItem, lang);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelectService(item.id)}
                          className="flex min-h-[42px] w-full items-center justify-between gap-3 py-2 text-left text-sm transition-colors hover:text-red-600 dark:hover:text-red-400"
                        >
                          <span className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                            {item.name}
                          </span>
                          <span className="shrink-0 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                            {item.fee}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
