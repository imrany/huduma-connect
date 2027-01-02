import {
  HUDUMA_CHARTER_DEPARTMENTS,
  HUDUMA_CHARTER_STANDARDS,
  HUDUMA_CONTACT_CHANNELS,
  type CharterDepartment,
  type CharterServiceItem,
} from '../data/hudumaServiceCharter.ts';

export {HUDUMA_CHARTER_DEPARTMENTS, HUDUMA_CHARTER_STANDARDS, HUDUMA_CONTACT_CHANNELS};

export type AgencyCategory =
  | 'Identity & Civil'
  | 'Tax & Business'
  | 'Transport & Travel'
  | 'Health & Social'
  | 'Clearance & Legal'
  | 'Land & Assets'
  | 'Employment & Care';

export type FeeKind = 'free' | 'cashless' | 'statutory';
export type SpeedBucket = 'instant' | 'days' | 'weeks';

export type DocTag =
  | 'Original ID'
  | 'Birth Certificate'
  | 'Police Abstract'
  | 'eCitizen Receipt'
  | 'KRA PIN'
  | 'Photocopy'
  | 'Passport Photo'
  | 'Phone / Email'
  | 'Logbook / Title'
  | 'School / Chief Letter';

export interface DirectoryService {
  id: string;
  name: string;
  summary: string;
  requirements: string[];
  timeline: string;
  fee: string;
  paymentChannel: CharterServiceItem['paymentChannel'];
  notes?: string;
  keywords: string[];
  agencyId: string;
  agencyCode: string;
  agencyName: string;
  agencyShort: string;
  agencyCategory: AgencyCategory;
  typicalHours: string;
  feeKind: FeeKind;
  feeMinKsh: number | null;
  feeIsVariable: boolean;
  speedBucket: SpeedBucket;
  minDays: number;
  docTags: DocTag[];
  flags: {
    needsPhotocopy: boolean;
    needsCashlessEcitizen: boolean;
    needsBiometrics: boolean;
    needsPrebooking: boolean;
  };
  searchText: string;
  popularityRank: number;
}

export interface DirectoryAgency extends CharterDepartment {
  category: AgencyCategory;
  serviceCount: number;
  freeCount: number;
  fastestTimeline: string;
  feeSummary: string;
  servicesList: DirectoryService[];
}

export interface LifeEventBundle {
  id: string;
  titleEn: string;
  titleSw: string;
  subtitleEn: string;
  subtitleSw: string;
  serviceIds: string[];
}

export type DeskStatus = 'open' | 'busy' | 'unavailable';

export interface CounterOverride {
  counterNumber: string;
  floorWing: string;
  status?: DeskStatus;
}

export interface MergedDocumentItem {
  key: string;
  label: string;
  services: Array<{id: string; name: string; agencyCode: string}>;
  needsCopy: boolean;
}

export interface CombinedVisitPlan {
  services: DirectoryService[];
  orderedStops: Array<{
    agencyId: string;
    agencyCode: string;
    agencyName: string;
    counterLabel: string;
    floorWing: string;
    status: DeskStatus;
    stageLabel: string;
    stageOrder: number;
    services: DirectoryService[];
  }>;
  mergedDocs: MergedDocumentItem[];
  knownTotalKsh: number;
  hasVariableFees: boolean;
  requiresPoliceAbstract: boolean;
  requiresEcitizenFirst: boolean;
  photocopyDocCount: number;
}

const AGENCY_CATEGORY_MAP: Record<string, AgencyCategory> = {
  nrb: 'Identity & Civil',
  crs: 'Identity & Civil',
  immigration: 'Transport & Travel',
  kra: 'Tax & Business',
  ntsa: 'Transport & Travel',
  sha: 'Health & Social',
  nssf: 'Health & Social',
  dci: 'Clearance & Legal',
  helb: 'Tax & Business',
  brs: 'Tax & Business',
  ufaa: 'Land & Assets',
  nea: 'Employment & Care',
  lands: 'Land & Assets',
  'customer-care': 'Employment & Care',
};

const POPULARITY_ORDER: string[] = [
  'nrb-new-id',
  'nrb-replacement',
  'nrb-collection',
  'kra-pin-new',
  'dci-good-conduct',
  'crs-birth',
  'imm-new-passport',
  'ntsa-dl-renewal',
  'sha-register',
  'kra-tcc',
  'kra-pin-reset',
  'nssf-employee',
  'imm-renewal',
  'crs-death',
  'helb-clearance',
  'brs-name-search',
  'lands-search',
  'ntsa-vehicle-search',
  'ntsa-transfer',
];

const SWAHILI_KEYWORDS: Record<string, string> = {
  nrb: 'kitambulisho kipya kupotea kubadilisha kuchukua maisha card',
  crs: 'cheti cha kuzaliwa kifo marekebisho mtoto',
  immigration: 'pasipoti kusafiri uhamiaji kibali',
  kra: 'ushuru kodi itax kurejesha pin',
  ntsa: 'leseni ya kuendesha gari logbook gari usafiri',
  sha: 'afya bima matibabu hospitali familia shif nhif',
  nssf: 'malipo ya uzeeni pensheni akiba mfanyakazi',
  dci: 'cheti cha maadili alama za vidole polisi',
  helb: 'mkopo wa elimu chuo kikuu',
  brs: 'biashara kampuni ndoa kusajili',
  ufaa: 'mali isiyodaiwa benki hisa',
  nea: 'kazi ajira cv mwombaji',
  lands: 'shamba ardhi hati miliki',
  'customer-care': 'msaada mapokezi malalamiko kaunta',
};

function parseFee(fee: string, channel: CharterServiceItem['paymentChannel']): {
  feeKind: FeeKind;
  feeMinKsh: number | null;
  feeIsVariable: boolean;
} {
  const lower = fee.toLowerCase();
  const isFree = channel === 'Free' || lower.startsWith('free');
  const kshMatches = [...fee.matchAll(/ksh\s*([\d,]+)/gi)].map((m) =>
    Number(m[1].replace(/,/g, '')),
  );
  const feeMinKsh = kshMatches.length > 0 ? Math.min(...kshMatches) : isFree ? 0 : null;
  const feeIsVariable =
    lower.includes('per ') ||
    lower.includes('from ') ||
    lower.includes('schedule') ||
    lower.includes('–') ||
    lower.includes('-') ||
    lower.includes('portal fees') ||
    kshMatches.length > 1;

  if (isFree && !lower.includes('renewal:')) {
    return {feeKind: 'free', feeMinKsh: 0, feeIsVariable: lower.includes('portal fees')};
  }
  if (channel === 'eCitizen (Cashless)') {
    return {feeKind: 'cashless', feeMinKsh, feeIsVariable};
  }
  return {feeKind: 'statutory', feeMinKsh, feeIsVariable};
}

function parseSpeed(timeline: string): {speedBucket: SpeedBucket; minDays: number} {
  const lower = timeline.toLowerCase();
  if (
    lower.includes('immediate') ||
    lower.includes('instant') ||
    lower.includes('same day') ||
    lower.includes('minutes')
  ) {
    return {speedBucket: 'instant', minDays: 0};
  }
  const numMatch = lower.match(/(\d+)/);
  const firstNum = numMatch ? Number(numMatch[1]) : 5;
  if (lower.includes('week')) {
    return {speedBucket: 'weeks', minDays: firstNum * 7};
  }
  if (firstNum <= 5) {
    return {speedBucket: 'days', minDays: firstNum};
  }
  return {speedBucket: 'weeks', minDays: firstNum};
}

function extractDocTags(reqs: string[]): DocTag[] {
  const joined = reqs.join(' ').toLowerCase();
  const tags: DocTag[] = [];
  if (joined.includes('national id') || joined.includes('original id')) tags.push('Original ID');
  if (joined.includes('birth cert') || joined.includes('birth notif')) tags.push('Birth Certificate');
  if (joined.includes('police abstract')) tags.push('Police Abstract');
  if (joined.includes('ecitizen') && (joined.includes('receipt') || joined.includes('invoice') || joined.includes('slip') || joined.includes('form'))) {
    tags.push('eCitizen Receipt');
  }
  if (joined.includes('kra pin')) tags.push('KRA PIN');
  if (joined.includes('photocopy') || joined.includes('copy of') || joined.includes('copies of')) {
    tags.push('Photocopy');
  }
  if (joined.includes('passport-size') || joined.includes('coloured passport')) {
    tags.push('Passport Photo');
  }
  if (joined.includes('mobile') || joined.includes('email')) tags.push('Phone / Email');
  if (joined.includes('logbook') || joined.includes('title deed') || joined.includes('parcel')) {
    tags.push('Logbook / Title');
  }
  if (joined.includes('school') || joined.includes('chief')) tags.push('School / Chief Letter');
  return tags;
}

export const ALL_DOC_TAGS: readonly DocTag[] = [
  'Original ID',
  'Birth Certificate',
  'Police Abstract',
  'eCitizen Receipt',
  'KRA PIN',
  'Photocopy',
  'Phone / Email',
  'School / Chief Letter',
  'Logbook / Title',
  'Passport Photo',
];

export const ALL_AGENCY_CATEGORIES: readonly AgencyCategory[] = [
  'Identity & Civil',
  'Tax & Business',
  'Transport & Travel',
  'Health & Social',
  'Clearance & Legal',
  'Land & Assets',
  'Employment & Care',
];

export const DIRECTORY_SERVICES: readonly DirectoryService[] = HUDUMA_CHARTER_DEPARTMENTS.flatMap(
  (dept) =>
    dept.services.map((svc) => {
      const {feeKind, feeMinKsh, feeIsVariable} = parseFee(svc.fee, svc.paymentChannel);
      const {speedBucket, minDays} = parseSpeed(svc.timeline);
      const docTags = extractDocTags(svc.requirements);
      const reqText = svc.requirements.join(' ').toLowerCase();
      const noteText = (svc.notes || '').toLowerCase();
      const rankIdx = POPULARITY_ORDER.indexOf(svc.id);
      const agencyCategory = AGENCY_CATEGORY_MAP[dept.id] ?? 'Employment & Care';

      const flags = {
        needsPhotocopy: docTags.includes('Photocopy'),
        needsCashlessEcitizen:
          svc.paymentChannel !== 'Free' &&
          (svc.fee.toLowerCase().includes('ksh') ||
            svc.paymentChannel === 'eCitizen (Cashless)' ||
            reqText.includes('ecitizen') ||
            noteText.includes('cashless')),
        needsBiometrics:
          reqText.includes('biometric') ||
          reqText.includes('fingerprint') ||
          svc.summary.toLowerCase().includes('biometric') ||
          svc.summary.toLowerCase().includes('fingerprint'),
        needsPrebooking:
          reqText.includes('appointment') ||
          reqText.includes('printed ecitizen') ||
          svc.summary.toLowerCase().includes('after ecitizen'),
      };

      const searchText = [
        svc.name,
        svc.summary,
        dept.name,
        dept.code,
        dept.agency,
        agencyCategory,
        svc.fee,
        svc.timeline,
        svc.notes || '',
        ...svc.keywords,
        ...svc.requirements,
        SWAHILI_KEYWORDS[dept.id] || '',
      ]
        .join(' ')
        .toLowerCase();

      return {
        ...svc,
        agencyId: dept.id,
        agencyCode: dept.code,
        agencyName: dept.name,
        agencyShort: dept.code.split('/')[0].trim(),
        agencyCategory,
        typicalHours: dept.typicalHours,
        feeKind,
        feeMinKsh,
        feeIsVariable,
        speedBucket,
        minDays,
        docTags,
        flags,
        searchText,
        popularityRank: rankIdx === -1 ? 999 : rankIdx,
      };
    }),
);

export const DIRECTORY_AGENCIES: readonly DirectoryAgency[] = HUDUMA_CHARTER_DEPARTMENTS.map(
  (dept) => {
    const servicesList = DIRECTORY_SERVICES.filter((s) => s.agencyId === dept.id);
    const freeCount = servicesList.filter((s) => s.feeKind === 'free').length;
    const fastest = [...servicesList].sort((a, b) => a.minDays - b.minDays)[0];
    const hasFree = freeCount > 0;
    const hasPaid = freeCount < servicesList.length;
    const feeSummary =
      hasFree && !hasPaid
        ? 'All free'
        : !hasFree
          ? 'Cashless eCitizen fees'
          : `${freeCount} free · ${servicesList.length - freeCount} paid`;

    return {
      ...dept,
      category: AGENCY_CATEGORY_MAP[dept.id] ?? 'Employment & Care',
      serviceCount: servicesList.length,
      freeCount,
      fastestTimeline: fastest?.timeline ?? 'Varies',
      feeSummary,
      servicesList,
    };
  },
);

export const LIFE_EVENT_BUNDLES: readonly LifeEventBundle[] = [
  {
    id: 'turned-18',
    titleEn: 'Turned 18 Starter Pack',
    titleSw: 'Kifurushi cha Miaka 18',
    subtitleEn: 'First National ID, KRA PIN, SHA health cover & NSSF registration',
    subtitleSw: 'Kitambulisho cha kwanza, KRA PIN, SHA na NSSF',
    serviceIds: ['nrb-new-id', 'kra-pin-new', 'sha-register', 'nssf-employee'],
  },
  {
    id: 'lost-wallet',
    titleEn: 'Lost Wallet Recovery',
    titleSw: 'Kurejesha Nyaraka Zilizopotea',
    subtitleEn: 'Replace lost National ID, duplicate Driving Licence & KRA PIN retrieval',
    subtitleSw: 'Kitambulisho mbadala, leseni mbadala na kurejesha KRA PIN',
    serviceIds: ['nrb-replacement', 'ntsa-duplicate-dl', 'kra-pin-reset'],
  },
  {
    id: 'new-job',
    titleEn: 'New Job Onboarding',
    titleSw: 'Kuanza Kazi Mpya',
    subtitleEn: 'Good Conduct, KRA TCC, HELB clearance, NSSF & SHA registration',
    subtitleSw: 'Cheti cha maadili, KRA TCC, HELB, NSSF na SHA',
    serviceIds: ['dci-good-conduct', 'kra-tcc', 'helb-clearance', 'nssf-employee', 'sha-register'],
  },
  {
    id: 'start-business',
    titleEn: 'Start a Business',
    titleSw: 'Kuanzisha Biashara',
    subtitleEn: 'Business name registration, KRA PIN & Tax Compliance Certificate',
    subtitleSw: 'Usajili wa biashara, KRA PIN na Tax Compliance',
    serviceIds: ['brs-name-search', 'kra-pin-new', 'kra-tcc'],
  },
  {
    id: 'family-health',
    titleEn: 'Newborn & Family Pack',
    titleSw: 'Familia na Mtoto Mchanga',
    subtitleEn: 'Birth Certificate application & adding dependents on SHA',
    subtitleSw: 'Cheti cha kuzaliwa na kuongeza tegemezi SHA',
    serviceIds: ['crs-birth', 'sha-dependents'],
  },
  {
    id: 'vehicle-travel',
    titleEn: 'Vehicle & Travel Ready',
    titleSw: 'Gari na Safari',
    subtitleEn: 'e-Passport application, Smart DL renewal & motor vehicle search',
    subtitleSw: 'Pasipoti, leseni mpya na ukaguzi wa gari',
    serviceIds: ['imm-new-passport', 'ntsa-dl-renewal', 'ntsa-vehicle-search'],
  },
];

export function getServiceById(id: string | null | undefined): DirectoryService | undefined {
  if (!id) return undefined;
  return DIRECTORY_SERVICES.find((s) => s.id === id);
}

export function getAgencyById(id: string | null | undefined): DirectoryAgency | undefined {
  if (!id) return undefined;
  return DIRECTORY_AGENCIES.find((a) => a.id === id);
}

function canonicalizeDoc(raw: string): {key: string; display: string; needsCopy: boolean} {
  const lower = raw.toLowerCase();
  const needsCopy = lower.includes('photocopy') || lower.includes('copy of') || lower.includes('copies of');

  if (lower.includes('original national id') && !lower.includes('deceased') && !lower.includes('parent') && !lower.includes('spouse') && !lower.includes('recommender') && !lower.includes('seller')) {
    return {
      key: 'doc:national-id',
      display: needsCopy
        ? 'Original National ID card (plus clear photocopies)'
        : 'Original National ID card',
      needsCopy,
    };
  }
  if (lower.includes('birth certificate') && !lower.includes('children')) {
    return {
      key: 'doc:birth-cert',
      display: needsCopy
        ? 'Original Birth Certificate (plus photocopy)'
        : 'Original Birth Certificate',
      needsCopy,
    };
  }
  if (lower.includes('police abstract')) {
    return {key: 'doc:police-abstract', display: 'Original Police Abstract', needsCopy: false};
  }
  if (lower.includes('kra pin') && !lower.includes('password') && !lower.includes('seller')) {
    return {key: 'doc:kra-pin', display: 'Active KRA PIN', needsCopy};
  }
  if (lower.includes('mobile') && (lower.includes('number') || lower.includes('otp'))) {
    return {key: 'doc:mobile-number', display: 'Active Kenyan mobile number (for OTP / SMS updates)', needsCopy: false};
  }
  if (lower.includes('email address') && !lower.includes('changing')) {
    return {key: 'doc:email', display: 'Valid active email address', needsCopy: false};
  }
  if (lower.includes('ecitizen payment receipt') || lower.includes('ecitizen payment invoice')) {
    return {
      key: 'doc:ecitizen-receipt',
      display: 'Printed / digital eCitizen payment receipt (paid cashless)',
      needsCopy: false,
    };
  }
  const key = lower.replace(/[^a-z0-9]+/g, ' ').trim();
  return {key: `doc:${key}`, display: raw, needsCopy};
}

export function buildCombinedVisitPlan(
  serviceIds: string[],
  counterOverrides: Record<string, CounterOverride> = {},
): CombinedVisitPlan {
  const uniqueIds = [...new Set(serviceIds)];
  const services = uniqueIds
    .map((id) => getServiceById(id))
    .filter((s): s is DirectoryService => Boolean(s));

  const docMap = new Map<string, MergedDocumentItem>();
  let knownTotalKsh = 0;
  let hasVariableFees = false;
  let requiresPoliceAbstract = false;
  let requiresEcitizenFirst = false;

  for (const svc of services) {
    if (svc.feeKind === 'free') {
      // 0 added
    } else if (svc.feeMinKsh !== null) {
      knownTotalKsh += svc.feeMinKsh;
      if (svc.feeIsVariable) hasVariableFees = true;
    } else {
      hasVariableFees = true;
    }

    if (svc.docTags.includes('Police Abstract')) requiresPoliceAbstract = true;
    if (svc.flags.needsPrebooking || svc.flags.needsCashlessEcitizen) {
      requiresEcitizenFirst = true;
    }

    for (const rawDoc of svc.requirements) {
      const canon = canonicalizeDoc(rawDoc);
      const existing = docMap.get(canon.key);
      if (existing) {
        if (!existing.services.some((x) => x.id === svc.id)) {
          existing.services.push({id: svc.id, name: svc.name, agencyCode: svc.agencyCode});
        }
        if (canon.needsCopy) {
          existing.needsCopy = true;
          if (!existing.label.toLowerCase().includes('photocop')) {
            existing.label = `${existing.label} (bring photocopies)`;
          }
        }
      } else {
        docMap.set(canon.key, {
          key: canon.key,
          label: canon.display,
          services: [{id: svc.id, name: svc.name, agencyCode: svc.agencyCode}],
          needsCopy: canon.needsCopy,
        });
      }
    }
  }

  // Group into ordered counter stops: Reception/fast desks first, then biometric/longer desks
  const agencyGroups = new Map<string, DirectoryService[]>();
  for (const svc of services) {
    const arr = agencyGroups.get(svc.agencyId) ?? [];
    arr.push(svc);
    agencyGroups.set(svc.agencyId, arr);
  }

  const orderedStops = [...agencyGroups.entries()]
    .map(([agencyId, list]) => {
      const first = list[0];
      const override = counterOverrides[agencyId];
      const hasBio = list.some((s) => s.flags.needsBiometrics);
      const isCare = agencyId === 'customer-care';
      const isFast = list.every((s) => s.speedBucket === 'instant');
      const stageOrder = isCare ? 0 : isFast && !hasBio ? 1 : hasBio ? 3 : 2;
      const stageLabel =
        stageOrder === 0
          ? 'Start here'
          : stageOrder === 1
            ? 'Quick desks'
            : stageOrder === 2
              ? 'Standard desks'
              : 'Biometrics / intake';
      return {
        agencyId,
        agencyCode: first.agencyCode,
        agencyName: first.agencyName,
        counterLabel: override?.counterNumber?.trim() || '',
        floorWing: override?.floorWing?.trim() || '',
        status: (override?.status === 'busy' || override?.status === 'unavailable'
          ? override.status
          : 'open') as DeskStatus,
        stageLabel,
        stageOrder,
        services: list,
      };
    })
    .sort((a, b) => a.stageOrder - b.stageOrder || a.agencyName.localeCompare(b.agencyName));

  const mergedDocs = [...docMap.values()].sort(
    (a, b) => b.services.length - a.services.length || a.label.localeCompare(b.label),
  );

  return {
    services,
    orderedStops,
    mergedDocs,
    knownTotalKsh,
    hasVariableFees,
    requiresPoliceAbstract,
    requiresEcitizenFirst,
    photocopyDocCount: mergedDocs.filter((d) => d.needsCopy).length,
  };
}

export function formatServiceChecklistText(
  svc: DirectoryService,
  centreName = 'Huduma Centre',
  counterLabel?: string,
): string {
  const lines = [
    `*${svc.name}*`,
    `${svc.agencyName} (${svc.agencyCode})${counterLabel ? ` · Counter ${counterLabel}` : ''}`,
    `Centre: ${centreName}`,
    `Fee: ${svc.fee} (${svc.paymentChannel})`,
    `Timeline: ${svc.timeline}`,
    '',
    'Required documents:',
    ...svc.requirements.map((r) => `- [ ] ${r}`),
  ];
  if (svc.notes) {
    lines.push('', `Note: ${svc.notes}`);
  }
  lines.push('', 'Helpline: 1919 · Official portal: ecitizen.go.ke');
  return lines.join('\n');
}

export function formatVisitChecklistText(
  plan: CombinedVisitPlan,
  centreName = 'Huduma Centre',
): string {
  const lines = [
    `*Huduma Guide — Visit Checklist (${centreName})*`,
    `Services (${plan.services.length}):`,
    ...plan.services.map((s) => `• ${s.name} (${s.agencyCode}) — ${s.fee}`),
    '',
    `Known official fee subtotal: ${plan.knownTotalKsh > 0 ? `Ksh ${plan.knownTotalKsh.toLocaleString()}` : 'Free'}${plan.hasVariableFees ? ' (+ variable eCitizen fees)' : ''}`,
    '',
    'Master documents to carry:',
    ...plan.mergedDocs.map(
      (d) => `- [ ] ${d.label}${d.services.length > 1 ? ` (for ${d.services.length} services)` : ''}`,
    ),
    '',
    'Suggested counter order:',
    ...plan.orderedStops.map(
      (stop, idx) =>
        `${idx + 1}. ${stop.agencyName}${stop.counterLabel ? ` — Counter ${stop.counterLabel}` : ''}`,
    ),
    '',
    'Payments are cashless via eCitizen. Helpline: 1919.',
  ];
  return lines.join('\n');
}

export function buildVisitShareUrl(serviceIds: string[], origin?: string): string {
  const cleanIds = [...new Set(serviceIds.filter((id) => Boolean(getServiceById(id))))];
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  if (cleanIds.length === 0) return `${base}/visit`;
  return `${base}/visit?items=${encodeURIComponent(cleanIds.join(','))}`;
}

export function parseSharedServiceIds(raw: string | undefined | null): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const valid = new Set(DIRECTORY_SERVICES.map((s) => s.id));
  return [
    ...new Set(
      raw
        .split(',')
        .map((id) => id.trim())
        .filter((id) => valid.has(id)),
    ),
  ];
}

const SEARCH_SYNONYMS: Record<string, string[]> = {
  license: ['licence', 'dl', 'ntsa'],
  licence: ['license', 'dl', 'ntsa'],
  dl: ['driving', 'licence', 'license', 'ntsa'],
  nhif: ['sha', 'shif', 'health', 'hospitali'],
  shif: ['sha', 'nhif', 'health', 'hospitali'],
  sha: ['shif', 'nhif', 'health', 'afya'],
  pcc: ['good', 'conduct', 'dci', 'police'],
  clearance: ['good', 'conduct', 'tcc', 'helb', 'dci'],
  cert: ['certificate', 'cheti'],
  certs: ['certificate', 'cheti'],
  kitambulisho: ['national', 'id', 'nrb'],
  pasipoti: ['passport', 'immigration'],
  leseni: ['driving', 'licence', 'ntsa'],
  kra: ['pin', 'itax', 'tcc', 'tax'],
  itax: ['kra', 'pin', 'tcc'],
  huduma: ['nrb', 'maisha', 'national', 'id'],
  maisha: ['national', 'id', 'nrb'],
};

/**
 * Matches and ranks services for a free-text citizen search query,
 * expanding common Kenyan abbreviations/synonyms and prioritising title & keyword matches.
 */
export function searchDirectoryServices(
  rawQuery: string,
  services: readonly DirectoryService[] = DIRECTORY_SERVICES,
): DirectoryService[] {
  const clean = rawQuery.trim().toLowerCase();
  if (!clean) return [...services];
  const tokens = clean.split(/\s+/).filter(Boolean);

  const scored: Array<{svc: DirectoryService; score: number}> = [];

  for (const svc of services) {
    const nameLower = svc.name.toLowerCase();
    const codeLower = svc.agencyCode.toLowerCase();
    const keywordsLower = svc.keywords.join(' ').toLowerCase();
    const summaryLower = svc.summary.toLowerCase();

    let allMatched = true;
    let score = 0;

    for (const tok of tokens) {
      const variants = [tok, ...(SEARCH_SYNONYMS[tok] ?? [])];
      const matchedInText = variants.some((v) => svc.searchText.includes(v));
      if (!matchedInText) {
        allMatched = false;
        break;
      }

      if (variants.some((v) => nameLower.includes(v))) {
        score += nameLower.startsWith(tok) ? 140 : 100;
      } else if (variants.some((v) => codeLower.includes(v) || keywordsLower.includes(v))) {
        score += 45;
      } else if (variants.some((v) => summaryLower.includes(v))) {
        score += 18;
      } else {
        score += 5;
      }
    }

    if (allMatched) {
      if (nameLower.includes(clean)) score += 60;
      scored.push({svc, score});
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.svc.popularityRank - b.svc.popularityRank)
    .map((item) => item.svc);
}


