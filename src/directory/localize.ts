import type {CharterStandard} from '../data/hudumaServiceCharter.ts';
type Language = 'en' | 'sw';
import type {AgencyCategory, DirectoryAgency, DirectoryService} from './catalog.ts';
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
