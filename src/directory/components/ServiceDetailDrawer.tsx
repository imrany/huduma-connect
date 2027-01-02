import {Link} from '@tanstack/react-router';
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Info,
  Link2,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  Share2,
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
import {useDirectoryState} from '../store.ts';
import {ReadAloudButton} from './ReadAloudButton.tsx';

interface ServiceDetailDrawerProps {
  service: DirectoryService | null;
  onClose: () => void;
  onSelectService: (serviceId: string) => void;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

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
        'Cashless payment only via eCitizen (M-Pesa / bank). No cash is accepted at counters.',
        'Malipo ni ya mtandao pekee kupitia eCitizen (M-Pesa / benki). Hakuna fedha taslimu.',
      ),
    );
  }
  if (service.flags.needsPrebooking) {
    notices.push(
      t(
        'Apply or print your eCitizen form or appointment slip before visiting.',
        'Jaza au chapisha fomu ya eCitizen kabla ya kufika kituoni.',
      ),
    );
  }
  if (service.flags.needsPhotocopy) {
    notices.push(
      t(
        'Carry clear photocopies of supporting IDs or certificates to save queueing time.',
        'Beba nakala (photocopy) zilizo wazi za nyaraka muhimu.',
      ),
    );
  }
  if (service.flags.needsBiometrics) {
    notices.push(
      t(
        'Requires in-person fingerprint and photo biometric capture.',
        'Inahitaji kufika binafsi kwa alama za vidole na picha.',
      ),
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch print:static print:block"
      role="dialog"
      aria-modal="true"
      aria-label={localized.name}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label={t('Close service details', 'Funga maelezo ya huduma')}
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
            <AgencyLogo agencyId={service.agencyId} className="mt-0.5 h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {localized.agencyName}
                </span>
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
            aria-label={t('Close', 'Funga')}
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 sm:h-10 sm:w-10 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white print:hidden ${FOCUS}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            {localized.summary}
          </p>

          {/* Warm facts grid */}
          <dl className="mt-5 grid grid-cols-1 divide-y divide-neutral-200/80 rounded-xl border border-neutral-200/70 bg-[#F7F7F5] px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="py-3.5 sm:pr-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('Official fee', 'Ada rasmi')}
              </dt>
              <dd className="mt-1 font-mono text-sm font-bold tabular-nums text-neutral-950 dark:text-white">
                {localized.fee}
              </dd>
            </div>
            <div className="py-3.5 sm:px-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('Expected wait / timeline', 'Muda wa huduma')}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">
                {localized.timeline}
              </dd>
            </div>
            <div className="py-3.5 sm:pl-4">
              <dt className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {t('How you pay', 'Njia ya malipo')}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">
                {localizedChannel}
              </dd>
            </div>
          </dl>

          {/* Interactive required documents checklist */}
          <section className="mt-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  {t('What to carry with you', 'Vitu vya kubeba')}
                </h3>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {t(
                    'Tap each item as you pack it. Your progress stays saved on this device.',
                    'Gusa kila kipengele unapopakia. Maendeleo yako yanahifadhiwa kwenye kifaa hiki.',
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
                    className={`font-medium text-neutral-500 hover:text-neutral-950 hover:underline dark:text-neutral-400 dark:hover:text-white print:hidden ${FOCUS}`}
                  >
                    {t('Reset', 'Futa')}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className="h-full origin-left bg-emerald-600 transition-transform duration-200"
                style={{transform: `scaleX(${pct / 100})`}}
              />
            </div>

            <ul className="mt-3 space-y-2">
              {localized.requirements.map((req, idx) => {
                const docKey = `r:${idx}`;
                const checked = checkedList.includes(docKey);
                return (
                  <li key={docKey}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleDocChecked(scopeKey, docKey)}
                      className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${FOCUS} ${
                        checked
                          ? 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                          : 'border-neutral-200/80 bg-white hover:border-neutral-300 hover:bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-900/40 dark:hover:border-neutral-700'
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
                      <span
                        className={`text-sm leading-relaxed ${
                          checked
                            ? 'text-neutral-500 line-through dark:text-neutral-500'
                            : 'font-medium text-neutral-900 dark:text-neutral-100'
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

          {/* Practical notes + collapsible tools */}
          <div className="mt-7 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            <section className="py-4">
              <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-neutral-100">
                <Info
                  className="h-4 w-4 text-amber-600 dark:text-amber-400"
                  aria-hidden
                />
                <span>{t('Good to know before you go', 'Muhimu kujua kabla ya kuondoka')}</span>
              </div>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                {counterLabel && (
                  <li className="font-medium text-emerald-700 dark:text-emerald-400">
                    · {t('Desk location:', 'Mahali pa kaunta:')}{' '}
                    {t('Counter', 'Kaunta')} {counterLabel}
                    {floorLabel ? ` (${floorLabel})` : ''}
                  </li>
                )}
                {localized.notes && <li>· {localized.notes}</li>}
                {notices.map((n) => (
                  <li key={n}>· {n}</li>
                ))}
                <li>
                  · {t('Typical counter hours:', 'Saa za kawaida za kaunta:')} {localized.typicalHours}
                </li>
              </ul>
            </section>

            {/* Report missing item or outdated fee */}
            <details className="group print:hidden">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                <span>
                  {t(
                    'Notice a wrong fee or missing document?',
                    'Umeona ada isiyo sahihi au hati inayokosekana?',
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

            {/* Related services */}
            {related.length > 0 && (
              <details className="group print:hidden">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
                  <span>
                    {t('Related services citizens also check', 'Huduma zinazohusiana')}{' '}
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
                          className={`flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-sm transition-colors hover:text-red-600 dark:hover:text-red-400 ${FOCUS}`}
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

        {/* Sticky bottom thumb-zone action bar */}
        <div className="border-t border-neutral-200 bg-white/95 px-5 py-3.5 sm:px-6 dark:border-neutral-800 dark:bg-[#141417]/95 print:hidden">
          {showShareMenu && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/90 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/70">
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 ${FOCUS}`}
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>WhatsApp</span>
              </a>
              <a
                href={smsShareUrl}
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>SMS</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
              >
                <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{t('Print', 'Chapisha')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyChecklist()}
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
              >
                {copiedKey === 'checklist' ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <span>{t('Copy list', 'Nakili')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
              >
                {copiedKey === 'link' ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                ) : (
                  <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                )}
                <span>{t('Copy link', 'Kiungo')}</span>
              </button>
              <ReadAloudButton text={readAloudText} className="min-h-[38px]" />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => toggleBagService(service.id)}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${FOCUS} ${
                inBag
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-red-600 text-white hover:bg-red-700'
              }`}
            >
              {inBag ? (
                <Bookmark className="h-4 w-4 shrink-0 fill-current" />
              ) : (
                <Plus className="h-4 w-4 shrink-0" />
              )}
              <span>
                {inBag
                  ? t('Saved in My Visit', 'Imehifadhiwa Kwenye Ziara')
                  : t('Save to My Visit', 'Hifadhi Kwenye Ziara')}
              </span>
            </button>

            {inBag && (
              <Link
                to="/visit"
                onClick={onClose}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-neutral-950 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
              >
                <span>{t('Open My Visit', 'Fungua Ziara')}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
            )}

            <button
              type="button"
              aria-expanded={showShareMenu}
              onClick={() => setShowShareMenu((v) => !v)}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${FOCUS} ${
                showShareMenu
                  ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                  : 'border-neutral-200 text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900'
              }`}
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t('Share', 'Shiriki')}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
