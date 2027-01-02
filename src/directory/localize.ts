import type {CharterStandard} from '../data/hudumaServiceCharter.ts';
type Language = 'en' | 'sw';
import type {
  AgencyCategory,
  CombinedVisitPlan,
  DeskStatus,
  DirectoryAgency,
  DirectoryService,
} from './catalog.ts';
import {
  AGENCIES_SW,
  CATEGORY_SW,
  CHARTER_STANDARDS_SW,
  SERVICES_SW,
} from './translationsSw.ts';

export function localizeCategory(category: AgencyCategory, lang: Language): string {
  return lang === 'sw' ? CATEGORY_SW[category] ?? category : category;
}

export function localizeService(svc: DirectoryService, lang: Language): DirectoryService {
  if (lang !== 'sw') return svc;
  const sw = SERVICES_SW[svc.id];
  const agSw = AGENCIES_SW[svc.agencyId];
  if (!sw) return svc;
  return {
    ...svc,
    name: sw.name,
    summary: sw.summary,
    requirements: sw.requirements,
    timeline: sw.timeline,
    fee: sw.fee,
    notes: sw.notes ?? svc.notes,
    agencyName: agSw?.name ?? svc.agencyName,
    typicalHours: agSw?.typicalHours ?? svc.typicalHours,
  };
}

export function localizeAgency(ag: DirectoryAgency, lang: Language): DirectoryAgency {
  if (lang !== 'sw') return ag;
  const sw = AGENCIES_SW[ag.id];
  if (!sw) return ag;
  return {
    ...ag,
    name: sw.name,
    agency: sw.agency,
    summary: sw.summary,
    typicalHours: sw.typicalHours,
  };
}

export function localizeCharterStandard(
  row: CharterStandard,
  lang: Language,
): CharterStandard {
  if (lang !== 'sw') return row;
  return CHARTER_STANDARDS_SW[row.id]
    ? {id: row.id, ...CHARTER_STANDARDS_SW[row.id]}
    : row;
}

export function localizePaymentChannel(channel: string, lang: Language): string {
  if (lang !== 'sw') return channel;
  if (channel === 'Free') return 'Bure';
  if (channel === 'eCitizen (Cashless)') return 'eCitizen (Bila taslimu)';
  if (channel === 'Statutory / eCitizen') return 'Ada ya kisheria / eCitizen';
  if (channel === 'Employer / Statutory') return 'Mwajiri / Kisheria';
  return channel;
}

export function localizeDeskStatus(status: DeskStatus | undefined, lang: Language): string {
  if (status === 'busy') return lang === 'sw' ? 'Foleni kubwa' : 'Busy';
  if (status === 'unavailable') {
    return lang === 'sw' ? 'Imesitishwa kwa muda' : 'Temporarily unavailable';
  }
  return lang === 'sw' ? 'Wazi' : 'Open';
}

export function localizeStageLabel(stageOrder: number, lang: Language): string {
  if (lang === 'sw') {
    if (stageOrder === 0) return 'Anzia hapa';
    if (stageOrder === 1) return 'Kaunta za haraka';
    if (stageOrder === 2) return 'Kaunta za kawaida';
    return 'Alama za vidole / usajili';
  }
  if (stageOrder === 0) return 'Start here';
  if (stageOrder === 1) return 'Quick desks';
  if (stageOrder === 2) return 'Standard desks';
  return 'Biometrics / intake';
}

export function formatLocalizedServiceChecklistText(
  rawService: DirectoryService,
  centreName = 'Huduma Centre',
  counterLabel?: string,
  lang: Language = 'en',
  status?: DeskStatus,
): string {
  const svc = localizeService(rawService, lang);
  const channel = localizePaymentChannel(rawService.paymentChannel, lang);
  const counterText = counterLabel
    ? lang === 'sw'
      ? ` · Kaunta ${counterLabel}`
      : ` · Counter ${counterLabel}`
    : '';
  const statusLine =
    status && status !== 'open'
      ? `${lang === 'sw' ? 'Hali ya kaunta' : 'Desk status'}: ${localizeDeskStatus(status, lang)}`
      : null;

  const lines = [
    `*${svc.name}*`,
    `${svc.agencyName} (${svc.agencyCode})${counterText}`,
    `${lang === 'sw' ? 'Kituo' : 'Centre'}: ${centreName}`,
    ...(statusLine ? [statusLine] : []),
    `${lang === 'sw' ? 'Ada' : 'Fee'}: ${svc.fee} (${channel})`,
    `${lang === 'sw' ? 'Muda' : 'Timeline'}: ${svc.timeline}`,
    '',
    lang === 'sw' ? 'Nyaraka zinazohitajika:' : 'Required documents:',
    ...svc.requirements.map((r) => `- [ ] ${r}`),
  ];
  if (svc.notes) {
    lines.push('', `${lang === 'sw' ? 'Kumbuka' : 'Note'}: ${svc.notes}`);
  }
  lines.push(
    '',
    lang === 'sw'
      ? 'Msaada: 1919 · Tovuti rasmi: ecitizen.go.ke'
      : 'Helpline: 1919 · Official portal: ecitizen.go.ke',
  );
  return lines.join('\n');
}

export function formatLocalizedVisitChecklistText(
  plan: CombinedVisitPlan,
  centreName = 'Huduma Centre',
  lang: Language = 'en',
): string {
  const feeSummary =
    plan.knownTotalKsh > 0
      ? `Ksh ${plan.knownTotalKsh.toLocaleString()}${
          plan.hasVariableFees
            ? lang === 'sw'
              ? ' (+ ada za eCitizen)'
              : ' (+ eCitizen schedule fees)'
            : ''
        }`
      : plan.hasVariableFees
        ? lang === 'sw'
          ? 'Inabadilika (hakiki ankara kwenye eCitizen)'
          : 'Varies (verify exact invoice on eCitizen)'
        : lang === 'sw'
          ? 'Bure'
          : 'Free';

  const mappedCounters = plan.orderedStops.filter(
    (stop) => Boolean(stop.counterLabel) || stop.status !== 'open',
  );

  const lines = [
    lang === 'sw'
      ? `*Huduma Guide — Orodha ya Ziara (${centreName})*`
      : `*Huduma Guide — Visit Checklist (${centreName})*`,
    `${lang === 'sw' ? 'Huduma' : 'Services'} (${plan.services.length}):`,
    ...plan.services.map((rawSvc) => {
      const s = localizeService(rawSvc, lang);
      return `• ${s.name} (${s.agencyCode}) — ${s.fee}`;
    }),
    '',
    `${lang === 'sw' ? 'Makadirio ya ada rasmi' : 'Indicative official fee subtotal'}: ${feeSummary}`,
    '',
    lang === 'sw' ? 'Nyaraka za kubeba:' : 'Documents to carry:',
    ...plan.mergedDocs.map((d) => {
      const sharedNote =
        d.services.length > 1
          ? lang === 'sw'
            ? ` (kwa huduma ${d.services.length})`
            : ` (for ${d.services.length} services)`
          : '';
      return `- [ ] ${d.label}${sharedNote}`;
    }),
  ];

  if (mappedCounters.length > 0) {
    lines.push(
      '',
      lang === 'sw' ? 'Maelezo ya kaunta kituoni:' : 'Desk notes at this centre:',
      ...mappedCounters.map((stop) => {
        const agSw = lang === 'sw' ? AGENCIES_SW[stop.agencyId]?.name : undefined;
        const counterPart = stop.counterLabel
          ? lang === 'sw'
            ? ` — Kaunta ${stop.counterLabel}`
            : ` — Counter ${stop.counterLabel}`
          : '';
        const statusPart =
          stop.status && stop.status !== 'open'
            ? ` [${localizeDeskStatus(stop.status, lang)}]`
            : '';
        return `• ${agSw ?? stop.agencyName}${counterPart}${statusPart}`;
      }),
    );
  }

  lines.push(
    '',
    lang === 'sw'
      ? 'Malipo ni ya mtandao pekee kupitia eCitizen. Msaada: 1919.'
      : 'Payments are cashless via eCitizen. Helpline: 1919.',
  );
  return lines.join('\n');
}
