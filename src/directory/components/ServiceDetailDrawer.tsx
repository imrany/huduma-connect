import {
  AlertCircle,
  Check,
  CheckSquare,
  Copy,
  Link2,
  MessageCircle,
  MessageSquare,
  Plus,
  Printer,
  Square,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {DepartmentChecklistFeedback} from '../../components/DepartmentChecklistFeedback.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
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
      className="fixed inset-0 z-50 flex justify-end print:static print:block"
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

      {/* Slide-over panel */}
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 print:max-w-none print:border-0 print:shadow-none">
        {/* Sticky drawer header */}
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4 sm:px-6 dark:border-neutral-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-200">
                {service.agencyCode}
              </span>
              <span aria-hidden>·</span>
              <span>{localized.agencyName}</span>
              {counterLabel && (
                <>
                  <span aria-hidden>·</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">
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
              className="mt-1 font-display text-xl font-bold tracking-tight text-neutral-950 sm:text-2xl dark:text-white"
              style={{textWrap: 'balance'}}
            >
              {localized.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white print:hidden"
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
          <dl className="mt-5 grid grid-cols-1 divide-y divide-neutral-200 border-y border-neutral-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-neutral-800 dark:border-neutral-800">
            <div className="py-3 sm:pr-4">
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">
                {t('Official Fee', 'Ada Rasmi')}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                {localized.fee}
              </dd>
            </div>
            <div className="py-3 sm:px-4">
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">
                {t('Charter Timeline', 'Muda wa Huduma')}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                {localized.timeline}
              </dd>
            </div>
            <div className="py-3 sm:pl-4">
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">
                {t('Payment Channel', 'Njia ya Malipo')}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                {localizedChannel}
              </dd>
            </div>
          </dl>

          {/* Primary action row */}
          <div className="mt-5 flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => toggleBagService(service.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                inBag
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-red-600 text-white hover:bg-red-700'
              }`}
            >
              {inBag ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>
                {inBag
                  ? t('Added to Visit Bag', 'Imeongezwa Kwenye Mfuko')
                  : t('Add to Visit Bag', 'Ongeza Kwenye Ziara')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyChecklist()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              {copiedKey === 'checklist' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{t('Copy checklist', 'Nakili orodha')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{t('Print', 'Chapisha')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              {copiedKey === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>{t('Share link', 'Kiungo')}</span>
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              <span>WhatsApp</span>
            </a>
            <a
              href={smsShareUrl}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden />
              <span>SMS</span>
            </a>
            <ReadAloudButton text={readAloudText} className="min-h-[40px]" />
          </div>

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

          {/* Pre-queue Readiness Gate */}
          <div className="mt-6">
            <ReadinessCheck
              compact
              input={{
                needsPoliceAbstract: service.docTags.includes('Police Abstract'),
                needsEcitizenFirst: service.flags.needsCashlessEcitizen || service.flags.needsPrebooking,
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

          {/* Step-by-step walkthrough & common pitfalls */}
          <VisitWalkthrough
            service={service}
            counterLabel={counterLabel}
            floorLabel={floorLabel}
          />

          {/* Practical notes & readiness warnings */}
          {(localized.notes || notices.length > 0) && (
            <section className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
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

          {/* Anonymous 1-tap feedback */}
          <div className="mt-6 print:hidden">
            <DepartmentChecklistFeedback scopeKey={service.id} />
          </div>

          {/* Related services */}
          {related.length > 0 && (
            <section className="mt-7 border-t border-neutral-200 pt-5 dark:border-neutral-800 print:hidden">
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {t('Related services', 'Huduma zinazohusiana')}
              </h3>
              <ul className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800/80">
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
            </section>
          )}
        </div>
      </aside>
    </div>
  );
};
