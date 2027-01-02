import {Check, Copy, MessageCircle, MessageSquare, Phone} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {DIRECTORY_SERVICES, HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';
import {
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  copyTextToClipboard,
} from '../clipboard.ts';
import {localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

type IssueType = 'delayed' | 'turned-away' | 'overcharged' | 'system-down';

const ISSUE_LABELS: Record<IssueType, {en: string; sw: string}> = {
  delayed: {
    en: 'Delayed past Charter timeline',
    sw: 'Imechelewa zaidi ya muda wa mkataba',
  },
  'turned-away': {
    en: 'Turned away / unclear requirement',
    sw: 'Nimerudishwa / maelezo hayakuwa wazi',
  },
  overcharged: {
    en: 'Asked for cash or extra fee',
    sw: 'Nimeombwa pesa taslimu au ada ya ziada',
  },
  'system-down': {
    en: 'System / counter unavailable',
    sw: 'Mfumo / kaunta haifanyi kazi',
  },
};

export const EscalationHelper: React.FC = () => {
  const {lang, t} = useLanguage();
  const toast = useToast();
  const {state} = useDirectoryState();

  const [serviceId, setServiceId] = useState(DIRECTORY_SERVICES[0]?.id ?? 'nrb-new-id');
  const [issue, setIssue] = useState<IssueType>('delayed');
  const [dateApplied, setDateApplied] = useState('');
  const [reference, setReference] = useState('');
  const [copied, setCopied] = useState(false);

  const selectedService = useMemo(() => {
    const raw = DIRECTORY_SERVICES.find((s) => s.id === serviceId) ?? DIRECTORY_SERVICES[0];
    return raw ? localizeService(raw, lang) : null;
  }, [lang, serviceId]);

  const summaryText = useMemo(() => {
    const sw = lang === 'sw';
    const issueLabel = sw ? ISSUE_LABELS[issue].sw : ISSUE_LABELS[issue].en;
    const lines = [
      sw ? 'Huduma Kenya — Ombi la Ufuatiliaji' : 'Huduma Kenya — Follow-Up / Escalation Note',
      `${sw ? 'Kituo' : 'Centre'}: ${state.centreProfile.centerName}`,
      ...(selectedService
        ? [
            `${sw ? 'Huduma' : 'Service'}: ${selectedService.name} (${selectedService.agencyCode})`,
            `${sw ? 'Muda wa mkataba' : 'Charter timeline'}: ${selectedService.timeline}`,
            `${sw ? 'Ada rasmi' : 'Official fee'}: ${selectedService.fee}`,
          ]
        : []),
      `${sw ? 'Tatizo' : 'Issue'}: ${issueLabel}`,
      ...(dateApplied ? [`${sw ? 'Tarehe ya maombi' : 'Date applied'}: ${dateApplied}`] : []),
      ...(reference.trim()
        ? [`${sw ? 'Namba ya kumbukumbu' : 'Reference / Tracking #'}: ${reference.trim()}`]
        : []),
      '',
      sw
        ? 'Tafadhali naomba msaada wa kufuatilia au ufafanuzi rasmi.'
        : 'Kindly assist with a status update or official guidance.',
    ];
    return lines.join('\n');
  }, [dateApplied, issue, lang, reference, selectedService, state.centreProfile.centerName]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(summaryText);
    if (ok) {
      setCopied(true);
      toast.success(t('Follow-up note copied.', 'Ujumbe wa ufuatiliaji umenakiliwa.'));
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error(t('Could not copy message.', 'Imeshindwa kunakili ujumbe.'));
    }
  };

  return (
    <section className="mt-10 rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="max-w-3xl">
        <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
          {t('Follow-Up & Escalation Helper', 'Msaidizi wa Ufuatiliaji na Malalamiko')}
        </h2>
        <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
          {t(
            'If a service is delayed, a desk is down, or you were asked for an unclear fee, fill this in to create a clear note for Customer Care or helpline 1919. Nothing is uploaded — it stays on your phone.',
            'Ikiwa huduma imechelewa, kaunta haifanyi kazi, au umeombwa ada isiyo wazi, jaza hapa kupata ujumbe wazi wa kuonyesha Customer Care au piga 1919. Hakuna kinachotumwa kwenye mtandao.',
          )}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('Service', 'Huduma')}
            </span>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {DIRECTORY_SERVICES.map((raw) => {
                const s = localizeService(raw, lang);
                return (
                  <option key={s.id} value={s.id}>
                    {s.agencyCode} — {s.name}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('What happened?', 'Nini kimetokea?')}
            </span>
            <select
              value={issue}
              onChange={(e) => setIssue(e.target.value as IssueType)}
              className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {(Object.keys(ISSUE_LABELS) as IssueType[]).map((key) => (
                <option key={key} value={key}>
                  {lang === 'sw' ? ISSUE_LABELS[key].sw : ISSUE_LABELS[key].en}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('Date applied / visited (optional)', 'Tarehe ya maombi (si lazima)')}
            </span>
            <input
              type="date"
              value={dateApplied}
              onChange={(e) => setDateApplied(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              {t('Reference / waiting card # (optional)', 'Namba ya kumbukumbu (si lazima)')}
            </span>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={t('e.g. ECZ-123456 or Waiting Card #', 'k.m. Namba ya risiti')}
              className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
          </label>
        </div>

        <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 font-mono text-xs leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200">
          {summaryText}
        </pre>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? t('Copied', 'Imenakiliwa') : t('Copy note', 'Nakili ujumbe')}</span>
          </button>
          <a
            href={buildWhatsAppShareUrl(summaryText)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            <span>WhatsApp</span>
          </a>
          <a
            href={buildSmsShareUrl(summaryText)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            <span>SMS</span>
          </a>
          <a
            href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden />
            <span>
              {t('Call', 'Piga')} {HUDUMA_CONTACT_CHANNELS.helpline}
            </span>
          </a>
        </div>
      </div>
    </section>
  );
};
