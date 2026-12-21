import type {
  AdDaypart,
  AdPlacement,
  SponsorCategory,
  SponsorTier,
} from '../src/db/schema.ts';

export const EAT_TIME_ZONE = 'Africa/Nairobi';

export const SPONSOR_CATEGORIES: readonly SponsorCategory[] = [
  'Restaurant & Food',
  'Banking & Finance',
  'Telecom',
  'Health & Pharmacy',
  'Transport & Mobility',
  'Education',
  'Retail',
  'Civic Partner',
  'Other',
];

export const SPONSOR_TIERS: readonly SponsorTier[] = [
  'platinum',
  'gold',
  'silver',
  'community',
];

export const AD_PLACEMENTS: readonly AdPlacement[] = ['banner', 'inline', 'both'];

export const AD_DAYPARTS: readonly AdDaypart[] = [
  'all_day',
  'breakfast',
  'lunch',
  'afternoon',
  'evening',
  'night',
  'custom',
];

export interface DaypartPresetWindow {
  label: string;
  shortLabel: string;
  startMinute: number;
  endMinute: number;
  hoursLabel: string;
}

export const DAYPART_WINDOWS: Record<Exclude<AdDaypart, 'custom'>, DaypartPresetWindow> = {
  all_day: {
    label: 'All day',
    shortLabel: 'Partner',
    startMinute: 0,
    endMinute: 1440,
    hoursLabel: '24 hrs',
  },
  breakfast: {
    label: 'Breakfast',
    shortLabel: 'Morning pick',
    startMinute: 5 * 60 + 30,
    endMinute: 10 * 60 + 30,
    hoursLabel: '05:30–10:30 EAT',
  },
  lunch: {
    label: 'Lunch',
    shortLabel: 'Lunch pick',
    startMinute: 11 * 60 + 30,
    endMinute: 15 * 60,
    hoursLabel: '11:30–15:00 EAT',
  },
  afternoon: {
    label: 'Afternoon',
    shortLabel: 'Afternoon',
    startMinute: 15 * 60,
    endMinute: 17 * 60 + 30,
    hoursLabel: '15:00–17:30 EAT',
  },
  evening: {
    label: 'Evening',
    shortLabel: 'Evening',
    startMinute: 17 * 60 + 30,
    endMinute: 21 * 60 + 30,
    hoursLabel: '17:30–21:30 EAT',
  },
  night: {
    label: 'Late night',
    shortLabel: 'Late night',
    startMinute: 21 * 60 + 30,
    endMinute: 5 * 60 + 30,
    hoursLabel: '21:30–05:30 EAT',
  },
};

export const TIER_SCORE_BOOST: Record<SponsorTier, number> = {
  platinum: 30,
  gold: 20,
  silver: 10,
  community: 5,
};

export interface EatClockContext {
  date: string; // YYYY-MM-DD in Africa/Nairobi
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  minuteOfDay: number; // 0..1439
  timeLabel: string; // HH:MM
  activeDaypart: Exclude<AdDaypart, 'all_day' | 'custom'> | 'all_day';
  activeDaypartLabel: string;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function isMinuteWithinWindow(
  minuteOfDay: number,
  startMinute: number,
  endMinute: number,
): boolean {
  const m = ((Math.trunc(minuteOfDay) % 1440) + 1440) % 1440;
  const start = ((Math.trunc(startMinute) % 1440) + 1440) % 1440;
  const end = Math.trunc(endMinute);
  if (end === 1440 && start === 0) return true;
  const normalizedEnd = ((end % 1440) + 1440) % 1440;
  if (start === normalizedEnd) return true;
  if (start < normalizedEnd) {
    return m >= start && m < normalizedEnd;
  }
  // Overnight wrap-around window (e.g. 21:30 to 05:30)
  return m >= start || m < normalizedEnd;
}

export function formatMinutesToHHMM(totalMinutes: number | null | undefined): string {
  if (totalMinutes === null || totalMinutes === undefined || !Number.isFinite(totalMinutes)) {
    return '00:00';
  }
  const normalized = ((Math.trunc(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function parseHHMMToMinutes(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const val = Math.trunc(raw);
    if (val >= 0 && val <= 1439) return val;
    return null;
  }
  if (typeof raw !== 'string') return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function detectPresetDaypart(
  minuteOfDay: number,
): Exclude<AdDaypart, 'all_day' | 'custom'> | 'all_day' {
  for (const key of ['breakfast', 'lunch', 'afternoon', 'evening', 'night'] as const) {
    const w = DAYPART_WINDOWS[key];
    if (isMinuteWithinWindow(minuteOfDay, w.startMinute, w.endMinute)) {
      return key;
    }
  }
  return 'all_day';
}

export function getEatClockContext(override?: {
  now?: Date;
  timeHHMM?: string | null;
  dayOfWeek?: number | null;
  date?: string | null;
}): EatClockContext {
  const now = override?.now ?? new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: EAT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';

  const year = lookup('year') || '2026';
  const month = lookup('month') || '01';
  const day = lookup('day') || '01';
  const rawHour = Number(lookup('hour')) || 0;
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup('minute')) || 0;
  const weekdayStr = lookup('weekday');

  let date = `${year}-${month}-${day}`;
  if (override?.date && /^\d{4}-\d{2}-\d{2}$/.test(override.date.trim())) {
    date = override.date.trim();
  }

  let dayOfWeek = WEEKDAY_INDEX[weekdayStr] ?? 0;
  if (
    typeof override?.dayOfWeek === 'number' &&
    Number.isInteger(override.dayOfWeek) &&
    override.dayOfWeek >= 0 &&
    override.dayOfWeek <= 6
  ) {
    dayOfWeek = override.dayOfWeek;
  }

  const parsedOverrideMin = override?.timeHHMM ? parseHHMMToMinutes(override.timeHHMM) : null;
  const minuteOfDay = parsedOverrideMin !== null ? parsedOverrideMin : hour * 60 + minute;
  const timeLabel = formatMinutesToHHMM(minuteOfDay);
  const activeDaypart = detectPresetDaypart(minuteOfDay);
  const activeDaypartLabel = DAYPART_WINDOWS[activeDaypart].label;

  return {
    date,
    dayOfWeek,
    minuteOfDay,
    timeLabel,
    activeDaypart,
    activeDaypartLabel,
  };
}

export function normalizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return '';
  // Allow safe internal relative paths starting with single "/"
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeHexAccent(raw: unknown, fallback = '#059669'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function parseDaysOfWeekJson(raw: unknown): number[] {
  let list: unknown[] | null = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = null;
    }
  }
  if (!list) return [0, 1, 2, 3, 4, 5, 6];
  const valid = Array.from(
    new Set(
      list
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
    ),
  ).sort((a, b) => a - b);
  return valid.length > 0 ? valid : [0, 1, 2, 3, 4, 5, 6];
}

export function parseChannelSlugsJson(raw: unknown): string[] {
  let list: unknown[] | null = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (!list) return [];
  return Array.from(
    new Set(
      list
        .map((v) => String(v || '').trim().toLowerCase())
        .filter((s) => /^[a-z0-9-]{1,64}$/.test(s)),
    ),
  ).slice(0, 50);
}

export interface EvaluatableSponsor {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  category: SponsorCategory;
  tier: SponsorTier;
  logoUrl: string | null;
  bannerImageUrl: string | null;
  websiteUrl: string;
  location: string;
  county: string;
  accentColor: string;
  isActive: boolean;
}

export interface EvaluatableCampaign {
  id: number;
  sponsorId: number;
  title: string;
  headline: string;
  body: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string | null;
  placement: AdPlacement;
  daypart: AdDaypart;
  startMinute: number | null;
  endMinute: number | null;
  daysOfWeek: string;
  targetChannelSlugs: string;
  priority: number;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  impressions: number;
  clicks: number;
}

export interface CampaignMatchResult {
  eligible: boolean;
  reason?: string;
  score: number;
  reasons: string[];
  resolvedTargetUrl: string;
  windowLabel: string;
  windowBadge: string;
}

export function getCampaignWindowMeta(campaign: Pick<EvaluatableCampaign, 'daypart' | 'startMinute' | 'endMinute'>): {
  label: string;
  badge: string;
  startMinute: number;
  endMinute: number;
} {
  if (campaign.daypart === 'custom') {
    const start = campaign.startMinute ?? 0;
    const end = campaign.endMinute ?? 1440;
    return {
      label: `${formatMinutesToHHMM(start)}–${formatMinutesToHHMM(end)} EAT`,
      badge: 'Right now',
      startMinute: start,
      endMinute: end,
    };
  }
  const preset = DAYPART_WINDOWS[campaign.daypart] || DAYPART_WINDOWS.all_day;
  return {
    label: preset.hoursLabel,
    badge: preset.shortLabel,
    startMinute: preset.startMinute,
    endMinute: preset.endMinute,
  };
}

export function evaluateCampaignEligibility(
  campaign: EvaluatableCampaign,
  sponsor: EvaluatableSponsor,
  options: {
    clock: EatClockContext;
    placement: 'banner' | 'inline';
    channelSlug?: string | null;
  },
): CampaignMatchResult {
  const windowMeta = getCampaignWindowMeta(campaign);
  const resolvedTargetUrl =
    normalizeSafeUrl(campaign.targetUrl) || `/partners/${encodeURIComponent(sponsor.slug)}`;

  if (!sponsor.isActive) {
    return {eligible: false, reason: 'Sponsor is paused', score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }
  if (!campaign.isActive) {
    return {eligible: false, reason: 'Campaign is paused', score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }
  if (campaign.placement !== 'both' && campaign.placement !== options.placement) {
    return {eligible: false, reason: `Placement is ${campaign.placement}`, score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }
  if (campaign.startDate && campaign.startDate > options.clock.date) {
    return {eligible: false, reason: `Starts ${campaign.startDate}`, score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }
  if (campaign.endDate && campaign.endDate < options.clock.date) {
    return {eligible: false, reason: `Ended ${campaign.endDate}`, score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }

  const allowedDays = parseDaysOfWeekJson(campaign.daysOfWeek);
  if (!allowedDays.includes(options.clock.dayOfWeek)) {
    return {eligible: false, reason: 'Not scheduled for this day', score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }

  const inTimeWindow =
    campaign.daypart === 'all_day' ||
    isMinuteWithinWindow(options.clock.minuteOfDay, windowMeta.startMinute, windowMeta.endMinute);

  if (!inTimeWindow) {
    return {eligible: false, reason: `Runs ${windowMeta.label}`, score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
  }

  const targetChannels = parseChannelSlugsJson(campaign.targetChannelSlugs);
  const normalizedChannel = (options.channelSlug || '').trim().toLowerCase();
  const isChannelTargeted = targetChannels.length > 0;

  if (isChannelTargeted) {
    if (!normalizedChannel || !targetChannels.includes(normalizedChannel)) {
      return {eligible: false, reason: 'Targeted to other chatrooms', score: 0, reasons: [], resolvedTargetUrl, windowLabel: windowMeta.label, windowBadge: windowMeta.badge};
    }
  }

  const reasons: string[] = [];
  let score = Math.max(1, Math.min(100, Number(campaign.priority) || 50));

  if (campaign.daypart !== 'all_day') {
    score += 40;
    reasons.push(
      campaign.daypart === 'custom'
        ? `Matches custom window (${windowMeta.label})`
        : `Matches ${DAYPART_WINDOWS[campaign.daypart].label.toLowerCase()} window`,
    );
  } else {
    reasons.push('All-day active campaign');
  }

  if (isChannelTargeted) {
    score += 35;
    reasons.push(`Targeted to #${normalizedChannel}`);
  } else {
    reasons.push('Eligible across all chatrooms');
  }

  const tierBoost = TIER_SCORE_BOOST[sponsor.tier] ?? 5;
  score += tierBoost;
  reasons.push(`${sponsor.tier} tier (+${tierBoost})`);

  // Soft fairness tweak: give slightly less-served campaigns a tiny nudge when scores tie.
  const impressionTieBreak = Math.max(0, 8 - Math.log10((campaign.impressions || 0) + 10));
  score += impressionTieBreak;

  return {
    eligible: true,
    score: Math.round(score * 10) / 10,
    reasons,
    resolvedTargetUrl,
    windowLabel: windowMeta.label,
    windowBadge: windowMeta.badge,
  };
}

export interface ServedAdCandidate {
  campaign: EvaluatableCampaign;
  sponsor: EvaluatableSponsor;
  match: CampaignMatchResult;
}

/**
 * Picks the best matching ad using weighted top-tier rotation so time-targeted
 * and higher-priority campaigns win appropriately without showing only one sponsor.
 */
export function selectBestAdCandidate(
  candidates: ServedAdCandidate[],
  excludeCampaignIds: ReadonlySet<number> = new Set(),
): ServedAdCandidate | null {
  if (candidates.length === 0) return null;

  const nonExcluded = candidates.filter((c) => !excludeCampaignIds.has(c.campaign.id));
  const pool = nonExcluded.length > 0 ? nonExcluded : candidates;

  const sorted = [...pool].sort((a, b) => b.match.score - a.match.score);
  const topScore = sorted[0].match.score;

  // Rotate among campaigns within 25 points of the top score (weighted by score).
  const contenders = sorted.filter((c) => c.match.score >= topScore - 25);
  if (contenders.length === 1) return contenders[0];

  const totalWeight = contenders.reduce((sum, c) => sum + Math.max(1, c.match.score), 0);
  let pick = Math.random() * totalWeight;
  for (const contender of contenders) {
    pick -= Math.max(1, contender.match.score);
    if (pick <= 0) return contender;
  }
  return contenders[0];
}
