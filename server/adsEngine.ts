import type {
  AdDaypart,
  AdPlacement,
  EventCategory,
  RoomType,
  SponsorCategory,
  SponsorTier,
} from '../src/db/schema.ts';
import {
  AD_MOMENT_KEYS,
  HOLIDAY_BY_KEY,
  KENYAN_HOLIDAY_CATALOG,
  MOMENT_LABELS,
  diffDaysIsoDate,
  getDayOfWeekForIsoDate,
  getKenyanCalendarContext,
  getUpcomingKenyanHolidays,
  type KenyanCalendarContext,
  type KenyanHolidayKey,
  type KenyanMomentKey,
} from './kenyanCalendar.ts';

export {
  AD_MOMENT_KEYS,
  HOLIDAY_BY_KEY,
  KENYAN_HOLIDAY_CATALOG,
  MOMENT_LABELS,
  getKenyanCalendarContext,
  getUpcomingKenyanHolidays,
  type KenyanCalendarContext,
  type KenyanHolidayKey,
  type KenyanMomentKey,
};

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

export type AdDateMode =
  | 'any'
  | 'weekdays_only'
  | 'weekends_only'
  | 'holidays_only'
  | 'non_holidays_only'
  | 'specific_dates';

export const AD_DATE_MODES: readonly AdDateMode[] = [
  'any',
  'weekdays_only',
  'weekends_only',
  'holidays_only',
  'non_holidays_only',
  'specific_dates',
];

export type AdAudienceSegment =
  | 'guest'
  | 'citizen'
  | 'staff'
  | 'verified_id'
  | 'unverified_id'
  | 'mobile'
  | 'desktop';

export const AD_AUDIENCE_SEGMENTS: readonly AdAudienceSegment[] = [
  'guest',
  'citizen',
  'staff',
  'verified_id',
  'unverified_id',
  'mobile',
  'desktop',
];

export const AD_AUDIENCE_LABELS: Record<AdAudienceSegment, {label: string; group: 'account' | 'verification' | 'device'}> = {
  guest: {label: 'Guests (signed out)', group: 'account'},
  citizen: {label: 'Citizens (signed in)', group: 'account'},
  staff: {label: 'Staff & managers', group: 'account'},
  verified_id: {label: 'Verified ID', group: 'verification'},
  unverified_id: {label: 'Unverified ID', group: 'verification'},
  mobile: {label: 'Mobile devices', group: 'device'},
  desktop: {label: 'Desktop & laptop', group: 'device'},
};

export type AdEventMode = 'any' | 'during_event' | 'event_partner_only' | 'specific_events';

export const AD_EVENT_MODES: readonly AdEventMode[] = [
  'any',
  'during_event',
  'event_partner_only',
  'specific_events',
];

export const AD_ROOM_TYPES: readonly RoomType[] = ['general', 'department', 'custom'];

export const AD_EVENT_CATEGORIES: readonly EventCategory[] = [
  'Service Clinic',
  'Outreach',
  'Town Hall',
  'Mobile Desk',
  'Announcement',
];

export type AdContextTag = 'custom' | 'holiday' | 'event' | 'moment' | 'daypart' | 'audience' | 'general';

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
  calendar: KenyanCalendarContext;
}

export interface AdAudienceContext {
  isAuthenticated: boolean;
  role: 'guest' | 'citizen' | 'staff';
  isVerifiedId: boolean;
  countyHint: string; // normalized lowercase or raw location string
  device: 'mobile' | 'desktop' | 'unknown';
}

export interface ActiveEventContext {
  id: number;
  title: string;
  category: string;
  eventDate: string;
  daysUntil: number; // 0 = happening today, 1..7 = upcoming within week
  sponsorIds: number[];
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
  let hasExplicitDate = false;
  if (override?.date && /^\d{4}-\d{2}-\d{2}$/.test(override.date.trim())) {
    date = override.date.trim();
    hasExplicitDate = true;
  }

  let dayOfWeek = hasExplicitDate
    ? (getDayOfWeekForIsoDate(date) ?? WEEKDAY_INDEX[weekdayStr] ?? 0)
    : (WEEKDAY_INDEX[weekdayStr] ?? 0);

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
  const calendar = getKenyanCalendarContext(date, minuteOfDay, dayOfWeek);

  return {
    date,
    dayOfWeek,
    minuteOfDay,
    timeLabel,
    activeDaypart,
    activeDaypartLabel,
    calendar,
  };
}

export function normalizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return '';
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

export function normalizeAdDateMode(raw: unknown): AdDateMode {
  const val = String(raw || '').trim().toLowerCase() as AdDateMode;
  return AD_DATE_MODES.includes(val) ? val : 'any';
}

export function normalizeAdEventMode(raw: unknown): AdEventMode {
  const val = String(raw || '').trim().toLowerCase() as AdEventMode;
  return AD_EVENT_MODES.includes(val) ? val : 'any';
}

function parseGenericStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
        }
      } catch {
        // Fall through to comma splitting
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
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
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.toLowerCase())
        .filter((s) => /^[a-z0-9-]{1,64}$/.test(s)),
    ),
  ).slice(0, 50);
}

export function parseHolidayKeysJson(raw: unknown): KenyanHolidayKey[] {
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.toLowerCase() as KenyanHolidayKey)
        .filter((k) => HOLIDAY_BY_KEY.has(k)),
    ),
  );
}

export function parseMomentKeysJson(raw: unknown): KenyanMomentKey[] {
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.toLowerCase() as KenyanMomentKey)
        .filter((k) => k in MOMENT_LABELS),
    ),
  );
}

export function parseSpecificDatesJson(raw: unknown): string[] {
  return Array.from(
    new Set(
      parseGenericStringList(raw).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)),
    ),
  )
    .sort()
    .slice(0, 60);
}

export function parseAudienceSegmentsJson(raw: unknown): AdAudienceSegment[] {
  const allowed = new Set<string>(AD_AUDIENCE_SEGMENTS);
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.toLowerCase())
        .filter((s): s is AdAudienceSegment => allowed.has(s)),
    ),
  );
}

export function parseCountiesJson(raw: unknown): string[] {
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.replace(/\s+county$/i, '').trim().slice(0, 60))
        .filter(Boolean),
    ),
  ).slice(0, 47);
}

export function parseRoomTypesJson(raw: unknown): RoomType[] {
  const allowed = new Set<string>(AD_ROOM_TYPES);
  return Array.from(
    new Set(
      parseGenericStringList(raw)
        .map((s) => s.toLowerCase())
        .filter((s): s is RoomType => allowed.has(s)),
    ),
  );
}

export function parseEventIdsJson(raw: unknown): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of parseGenericStringList(raw)) {
    const num = Number(item);
    if (!Number.isInteger(num) || num <= 0 || seen.has(num)) continue;
    seen.add(num);
    out.push(num);
    if (out.length >= 40) break;
  }
  return out;
}

export function parseEventCategoriesJson(raw: unknown): string[] {
  const allowed = new Set<string>(AD_EVENT_CATEGORIES);
  return Array.from(
    new Set(
      parseGenericStringList(raw).filter((s) => allowed.has(s)),
    ),
  );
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
  dateMode?: string | null;
  targetHolidayKeys?: string | null;
  targetMoments?: string | null;
  includeHolidayEve?: boolean | number | null;
  specificDates?: string | null;
  targetAudiences?: string | null;
  targetCounties?: string | null;
  targetRoomTypes?: string | null;
  targetEventMode?: string | null;
  targetEventIds?: string | null;
  targetEventCategories?: string | null;
  boostWhenEventPartner?: boolean | number | null;
  rotationWeight?: number | null;
  dailyImpressionCap?: number | null;
  contextNote?: string | null;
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
  contextBadge: string;
  contextTag: AdContextTag;
  matchedEventTitle: string | null;
  matchedHolidayName: string | null;
  rotationWeight: number;
}

export function getCampaignWindowMeta(
  campaign: Pick<EvaluatableCampaign, 'daypart' | 'startMinute' | 'endMinute'>,
): {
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
      badge: 'Timed pick',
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

function skipResult(
  reason: string,
  resolvedTargetUrl: string,
  windowMeta: {label: string; badge: string},
): CampaignMatchResult {
  return {
    eligible: false,
    reason,
    score: 0,
    reasons: [],
    resolvedTargetUrl,
    windowLabel: windowMeta.label,
    windowBadge: windowMeta.badge,
    contextBadge: windowMeta.badge,
    contextTag: 'general',
    matchedEventTitle: null,
    matchedHolidayName: null,
    rotationWeight: 1,
  };
}

export function evaluateCampaignEligibility(
  campaign: EvaluatableCampaign,
  sponsor: EvaluatableSponsor,
  options: {
    clock: EatClockContext;
    placement: 'banner' | 'inline';
    channelSlug?: string | null;
    roomType?: RoomType | string | null;
    audience?: AdAudienceContext | null;
    activeEvents?: ActiveEventContext[];
    todayImpressions?: number;
  },
): CampaignMatchResult {
  const windowMeta = getCampaignWindowMeta(campaign);
  const resolvedTargetUrl =
    normalizeSafeUrl(campaign.targetUrl) || `/partners/${encodeURIComponent(sponsor.slug)}`;
  const calendar = options.clock.calendar;
  const audience: AdAudienceContext = options.audience ?? {
    isAuthenticated: false,
    role: 'guest',
    isVerifiedId: false,
    countyHint: '',
    device: 'unknown',
  };
  const activeEvents = options.activeEvents ?? [];
  const todayImpressions = options.todayImpressions ?? 0;
  const rotationWeight = Math.max(1, Math.min(10, Math.trunc(Number(campaign.rotationWeight) || 1)));

  // 1. Core active, placement, date range, and daily impression cap checks
  if (!sponsor.isActive) {
    return skipResult('Sponsor is paused', resolvedTargetUrl, windowMeta);
  }
  if (!campaign.isActive) {
    return skipResult('Campaign is paused', resolvedTargetUrl, windowMeta);
  }
  if (campaign.placement !== 'both' && campaign.placement !== options.placement) {
    return skipResult(`Placement is ${campaign.placement}`, resolvedTargetUrl, windowMeta);
  }
  if (campaign.startDate && campaign.startDate > options.clock.date) {
    return skipResult(`Starts ${campaign.startDate}`, resolvedTargetUrl, windowMeta);
  }
  if (campaign.endDate && campaign.endDate < options.clock.date) {
    return skipResult(`Ended ${campaign.endDate}`, resolvedTargetUrl, windowMeta);
  }
  if (
    typeof campaign.dailyImpressionCap === 'number' &&
    campaign.dailyImpressionCap > 0 &&
    todayImpressions >= campaign.dailyImpressionCap
  ) {
    return skipResult(
      `Daily cap reached (${todayImpressions}/${campaign.dailyImpressionCap})`,
      resolvedTargetUrl,
      windowMeta,
    );
  }

  // 2. Public date & Kenyan holiday rules
  const dateMode = normalizeAdDateMode(campaign.dateMode);
  const targetHolidays = parseHolidayKeysJson(campaign.targetHolidayKeys);
  const includeHolidayEve = Boolean(campaign.includeHolidayEve);
  const specificDates = parseSpecificDatesJson(campaign.specificDates);
  const targetMoments = parseMomentKeysJson(campaign.targetMoments);

  if (dateMode === 'weekdays_only' && (calendar.isWeekend || calendar.isPublicHoliday)) {
    return skipResult('Runs on working weekdays only', resolvedTargetUrl, windowMeta);
  }
  if (dateMode === 'weekends_only' && !calendar.isWeekend) {
    return skipResult('Runs on weekends only', resolvedTargetUrl, windowMeta);
  }
  if (dateMode === 'non_holidays_only' && calendar.isPublicHoliday) {
    return skipResult(`Paused on ${calendar.holiday?.shortLabel || 'public holidays'}`, resolvedTargetUrl, windowMeta);
  }
  if (dateMode === 'specific_dates') {
    if (!specificDates.includes(options.clock.date)) {
      return skipResult('Scheduled for specific dates', resolvedTargetUrl, windowMeta);
    }
  }

  let matchedHolidayName: string | null = null;
  let holidayBoost = 0;

  if (dateMode === 'holidays_only') {
    const exactMatch =
      calendar.isPublicHoliday &&
      calendar.holiday &&
      (targetHolidays.length === 0 || targetHolidays.includes(calendar.holiday.key));
    const eveMatch =
      includeHolidayEve &&
      calendar.isHolidayEve &&
      calendar.upcomingHoliday &&
      (targetHolidays.length === 0 || targetHolidays.includes(calendar.upcomingHoliday.key));

    if (!exactMatch && !eveMatch) {
      const targetNames = targetHolidays
        .map((k) => HOLIDAY_BY_KEY.get(k)?.shortLabel || k)
        .join(', ');
      return skipResult(
        targetNames ? `Runs on ${targetNames}` : 'Runs on Kenyan public holidays',
        resolvedTargetUrl,
        windowMeta,
      );
    }
    if (exactMatch && calendar.holiday) {
      matchedHolidayName = calendar.holiday.shortLabel;
      holidayBoost = 55;
    } else if (eveMatch && calendar.upcomingHoliday) {
      matchedHolidayName = `${calendar.upcomingHoliday.shortLabel} eve`;
      holidayBoost = 35;
    }
  } else if (targetHolidays.length > 0) {
    // When specific holidays are selected with dateMode='any', require matching holiday (or eve).
    const exactMatch =
      calendar.isPublicHoliday && calendar.holiday && targetHolidays.includes(calendar.holiday.key);
    const eveMatch =
      includeHolidayEve &&
      calendar.isHolidayEve &&
      calendar.upcomingHoliday &&
      targetHolidays.includes(calendar.upcomingHoliday.key);
    if (!exactMatch && !eveMatch) {
      const targetNames = targetHolidays
        .map((k) => HOLIDAY_BY_KEY.get(k)?.shortLabel || k)
        .join(', ');
      return skipResult(`Targets ${targetNames}`, resolvedTargetUrl, windowMeta);
    }
    if (exactMatch && calendar.holiday) {
      matchedHolidayName = calendar.holiday.shortLabel;
      holidayBoost = 55;
    } else if (eveMatch && calendar.upcomingHoliday) {
      matchedHolidayName = `${calendar.upcomingHoliday.shortLabel} eve`;
      holidayBoost = 35;
    }
  }

  // Moment / seasonal targeting (e.g. month-end payday, tax season, back to school)
  let matchedMoment: KenyanMomentKey | null = null;
  if (targetMoments.length > 0) {
    matchedMoment = targetMoments.find((m) => calendar.moments.includes(m)) ?? null;
    if (!matchedMoment) {
      const labels = targetMoments.slice(0, 2).map((m) => MOMENT_LABELS[m].shortLabel).join(' / ');
      return skipResult(`Targets ${labels}`, resolvedTargetUrl, windowMeta);
    }
  }

  // 3. Weekday & EAT time window checks
  const allowedDays = parseDaysOfWeekJson(campaign.daysOfWeek);
  if (!allowedDays.includes(options.clock.dayOfWeek)) {
    return skipResult('Not scheduled for this weekday', resolvedTargetUrl, windowMeta);
  }

  const inTimeWindow =
    campaign.daypart === 'all_day' ||
    isMinuteWithinWindow(options.clock.minuteOfDay, windowMeta.startMinute, windowMeta.endMinute);

  if (!inTimeWindow) {
    return skipResult(`Runs ${windowMeta.label}`, resolvedTargetUrl, windowMeta);
  }

  // 4. Audience targeting (grouped by dimension: account, verification, device)
  const targetAudiences = parseAudienceSegmentsJson(campaign.targetAudiences);
  const accountTargets = targetAudiences.filter((a) => AD_AUDIENCE_LABELS[a].group === 'account');
  const verifyTargets = targetAudiences.filter((a) => AD_AUDIENCE_LABELS[a].group === 'verification');
  const deviceTargets = targetAudiences.filter((a) => AD_AUDIENCE_LABELS[a].group === 'device');

  if (accountTargets.length > 0 && !accountTargets.includes(audience.role)) {
    return skipResult(`Targets ${accountTargets.join('/')} audience`, resolvedTargetUrl, windowMeta);
  }
  if (verifyTargets.length > 0) {
    const idTag: AdAudienceSegment = audience.isVerifiedId ? 'verified_id' : 'unverified_id';
    if (!verifyTargets.includes(idTag)) {
      return skipResult(
        verifyTargets.includes('verified_id') ? 'Targets verified ID citizens' : 'Targets unverified ID users',
        resolvedTargetUrl,
        windowMeta,
      );
    }
  }
  if (deviceTargets.length > 0) {
    if (audience.device === 'unknown' || !deviceTargets.includes(audience.device)) {
      return skipResult(`Targets ${deviceTargets.join('/')} devices`, resolvedTargetUrl, windowMeta);
    }
  }

  // County / location targeting
  const targetCounties = parseCountiesJson(campaign.targetCounties);
  let matchedCounty: string | null = null;
  if (targetCounties.length > 0) {
    const userLoc = (audience.countyHint || '').trim().toLowerCase();
    matchedCounty =
      targetCounties.find((c) => userLoc && userLoc.includes(c.toLowerCase())) ?? null;
    if (!matchedCounty) {
      return skipResult(`Targets ${targetCounties.slice(0, 3).join(', ')}`, resolvedTargetUrl, windowMeta);
    }
  }

  // 5. Chatroom & room type targeting
  const targetChannels = parseChannelSlugsJson(campaign.targetChannelSlugs);
  const normalizedChannel = (options.channelSlug || '').trim().toLowerCase();
  const isChannelTargeted = targetChannels.length > 0;
  if (isChannelTargeted) {
    if (!normalizedChannel || !targetChannels.includes(normalizedChannel)) {
      return skipResult('Targeted to other chatrooms', resolvedTargetUrl, windowMeta);
    }
  }

  const targetRoomTypes = parseRoomTypesJson(campaign.targetRoomTypes);
  const normalizedRoomType = String(options.roomType || '').trim().toLowerCase() as RoomType;
  if (targetRoomTypes.length > 0) {
    if (!normalizedRoomType || !targetRoomTypes.includes(normalizedRoomType)) {
      return skipResult(`Targets ${targetRoomTypes.join('/')} rooms`, resolvedTargetUrl, windowMeta);
    }
  }

  // 6. Event awareness
  const eventMode = normalizeAdEventMode(campaign.targetEventMode);
  const targetEventIds = parseEventIdsJson(campaign.targetEventIds);
  const targetEventCategories = parseEventCategoriesJson(campaign.targetEventCategories);
  const boostWhenPartner =
    campaign.boostWhenEventPartner === undefined || campaign.boostWhenEventPartner === null
      ? true
      : Boolean(campaign.boostWhenEventPartner);

  const matchingCategoryEvents =
    targetEventCategories.length > 0
      ? activeEvents.filter((ev) => targetEventCategories.includes(ev.category))
      : activeEvents;
  const todayEvents = matchingCategoryEvents.filter((ev) => ev.daysUntil === 0);
  const partnerEvents = matchingCategoryEvents.filter((ev) => ev.sponsorIds.includes(sponsor.id));
  const partnerEventToday = partnerEvents.find((ev) => ev.daysUntil === 0) ?? null;
  const partnerEventUpcoming = partnerEvents.find((ev) => ev.daysUntil > 0 && ev.daysUntil <= 7) ?? null;

  let matchedEventTitle: string | null = null;
  let eventBoost = 0;

  if (eventMode === 'during_event') {
    if (todayEvents.length === 0) {
      return skipResult(
        targetEventCategories.length > 0
          ? `Runs during ${targetEventCategories.join('/')} events`
          : 'Runs when a centre event is happening today',
        resolvedTargetUrl,
        windowMeta,
      );
    }
    matchedEventTitle = todayEvents[0].title;
    eventBoost = 40;
  } else if (eventMode === 'event_partner_only') {
    const ev = partnerEventToday || partnerEventUpcoming;
    if (!ev) {
      return skipResult('Runs when sponsor backs a current/upcoming event', resolvedTargetUrl, windowMeta);
    }
    matchedEventTitle = ev.title;
    eventBoost = ev.daysUntil === 0 ? 50 : 30;
  } else if (eventMode === 'specific_events') {
    const matched = activeEvents.find((ev) => targetEventIds.includes(ev.id));
    if (!matched) {
      return skipResult('Targeted to specific upcoming events', resolvedTargetUrl, windowMeta);
    }
    matchedEventTitle = matched.title;
    eventBoost = matched.daysUntil === 0 ? 55 : 35;
  } else if (boostWhenPartner) {
    // Automatic boost whenever a sponsor is funding a live or upcoming Huduma event!
    if (partnerEventToday) {
      matchedEventTitle = partnerEventToday.title;
      eventBoost = 45;
    } else if (partnerEventUpcoming) {
      matchedEventTitle = partnerEventUpcoming.title;
      eventBoost = 25;
    }
  }

  // 7. Compute transparent multi-signal relevance score
  const reasons: string[] = [];
  let score = Math.max(1, Math.min(100, Number(campaign.priority) || 50));
  reasons.push(`Priority ${Math.round(score)}`);

  if (campaign.daypart !== 'all_day') {
    score += 40;
    reasons.push(
      campaign.daypart === 'custom'
        ? `Custom window (${windowMeta.label}) +40`
        : `${DAYPART_WINDOWS[campaign.daypart].label} window +40`,
    );
  } else {
    reasons.push('All-day');
  }

  if (holidayBoost > 0 && matchedHolidayName) {
    score += holidayBoost;
    reasons.push(`${matchedHolidayName} +${holidayBoost}`);
  } else if (dateMode === 'specific_dates') {
    score += 40;
    reasons.push('Exact date match +40');
  } else if (dateMode === 'weekdays_only' || dateMode === 'weekends_only') {
    score += 12;
    reasons.push(dateMode === 'weekends_only' ? 'Weekend match +12' : 'Weekday match +12');
  }

  if (matchedMoment) {
    score += 25;
    reasons.push(`${MOMENT_LABELS[matchedMoment].shortLabel} +25`);
  }

  if (eventBoost > 0 && matchedEventTitle) {
    score += eventBoost;
    reasons.push(
      partnerEventToday
        ? `Event partner today (${matchedEventTitle}) +${eventBoost}`
        : `Event match (${matchedEventTitle}) +${eventBoost}`,
    );
  }

  if (targetAudiences.length > 0) {
    score += 20;
    reasons.push(`Audience match +20`);
  }
  if (matchedCounty) {
    score += 25;
    reasons.push(`County: ${matchedCounty} +25`);
  }

  if (isChannelTargeted) {
    score += 35;
    reasons.push(`#${normalizedChannel} +35`);
  }
  if (targetRoomTypes.length > 0 && normalizedRoomType) {
    score += 15;
    reasons.push(`${normalizedRoomType} room +15`);
  }

  // Urgency nudge: campaigns ending within 48 hours get a small boost so paid flights deliver.
  if (campaign.endDate) {
    const daysLeft = diffDaysIsoDate(options.clock.date, campaign.endDate);
    if (daysLeft >= 0 && daysLeft <= 2) {
      score += 15;
      reasons.push(daysLeft === 0 ? 'Ends today +15' : `Ends in ${daysLeft}d +15`);
    }
  }

  const tierBoost = TIER_SCORE_BOOST[sponsor.tier] ?? 5;
  score += tierBoost;
  reasons.push(`${sponsor.tier} tier +${tierBoost}`);

  // Freshness / pacing nudge based on today's impressions so fresh ads get fair exposure.
  const pacingBoost = Math.max(0, 8 - Math.log10(todayImpressions + 10));
  score += pacingBoost;

  // Choose the most meaningful short badge for the citizen-facing ad unit.
  const customNote = String(campaign.contextNote || '').trim().slice(0, 40);
  let contextBadge = windowMeta.badge;
  let contextTag: AdContextTag = campaign.daypart !== 'all_day' ? 'daypart' : 'general';

  if (customNote) {
    contextBadge = customNote;
    contextTag = 'custom';
  } else if (matchedHolidayName) {
    contextBadge = matchedHolidayName;
    contextTag = 'holiday';
  } else if (matchedEventTitle && eventBoost >= 25) {
    contextBadge = partnerEventToday ? 'Event partner today' : 'Event partner';
    contextTag = 'event';
  } else if (matchedMoment) {
    contextBadge = MOMENT_LABELS[matchedMoment].shortLabel;
    contextTag = 'moment';
  } else if (matchedCounty) {
    contextBadge = matchedCounty;
    contextTag = 'audience';
  }

  return {
    eligible: true,
    score: Math.round(score * 10) / 10,
    reasons,
    resolvedTargetUrl,
    windowLabel: windowMeta.label,
    windowBadge: windowMeta.badge,
    contextBadge,
    contextTag,
    matchedEventTitle,
    matchedHolidayName,
    rotationWeight,
  };
}

export interface ServedAdCandidate {
  campaign: EvaluatableCampaign;
  sponsor: EvaluatableSponsor;
  match: CampaignMatchResult;
}

export interface AdSelectionOptions {
  /** Prefer candidates from sponsors not in this set (falls back to same sponsor if none left). */
  excludeSponsorIds?: ReadonlySet<number>;
  /** When true, return null if every eligible campaign is excluded instead of recycling them. */
  strictExclude?: boolean;
}

function pickWeightedCandidate(items: ServedAdCandidate[]): ServedAdCandidate {
  if (items.length === 1) return items[0];
  const totalWeight = items.reduce(
    (sum, c) => sum + Math.max(1, c.match.score) * (c.match.rotationWeight || 1),
    0,
  );
  let pick = Math.random() * totalWeight;
  for (const item of items) {
    pick -= Math.max(1, item.match.score) * (item.match.rotationWeight || 1);
    if (pick <= 0) return item;
  }
  return items[0];
}

/**
 * Picks the best matching ad using partner-balanced weighted top-tier rotation:
 * 1. Filters out excluded campaign IDs (returning null when strictExclude is set).
 * 2. Prefers partners not in excludeSponsorIds (for banner/inline deduplication).
 * 3. Within 25 points of the top score, picks a partner weighted by its strongest
 *    eligible contender (so extra campaigns from one partner cannot crowd out others),
 *    then picks a campaign within that partner weighted by score × rotationWeight.
 */
export function selectBestAdCandidate(
  candidates: ServedAdCandidate[],
  excludeCampaignIds: ReadonlySet<number> = new Set(),
  options: AdSelectionOptions = {},
): ServedAdCandidate | null {
  if (candidates.length === 0) return null;

  const nonExcludedCampaigns = candidates.filter(
    (c) => !excludeCampaignIds.has(c.campaign.id),
  );
  if (nonExcludedCampaigns.length === 0 && options.strictExclude) {
    return null;
  }

  const basePool =
    nonExcludedCampaigns.length > 0 ? nonExcludedCampaigns : candidates;

  const excludeSponsorIds = options.excludeSponsorIds;
  const partnerDiversePool =
    excludeSponsorIds && excludeSponsorIds.size > 0
      ? basePool.filter((c) => !excludeSponsorIds.has(c.sponsor.id))
      : basePool;
  const pool = partnerDiversePool.length > 0 ? partnerDiversePool : basePool;

  const sorted = [...pool].sort((a, b) => b.match.score - a.match.score);
  const topScore = sorted[0].match.score;

  const contenders = sorted.filter((c) => c.match.score >= topScore - 25);
  if (contenders.length === 1) return contenders[0];

  const byPartner = new Map<number, ServedAdCandidate[]>();
  for (const contender of contenders) {
    const existing = byPartner.get(contender.sponsor.id);
    if (existing) {
      existing.push(contender);
    } else {
      byPartner.set(contender.sponsor.id, [contender]);
    }
  }

  if (byPartner.size === 1) {
    return pickWeightedCandidate(contenders);
  }

  // Stage 1: choose a partner anchored to its strongest contender's weight.
  const partnerGroups = Array.from(byPartner.values()).map((items) => ({
    items,
    groupWeight: Math.max(
      ...items.map((c) => Math.max(1, c.match.score) * (c.match.rotationWeight || 1)),
    ),
  }));
  const totalPartnerWeight = partnerGroups.reduce((sum, g) => sum + g.groupWeight, 0);
  let pick = Math.random() * totalPartnerWeight;
  let winningGroup = partnerGroups[0];
  for (const group of partnerGroups) {
    pick -= group.groupWeight;
    if (pick <= 0) {
      winningGroup = group;
      break;
    }
  }

  // Stage 2: choose a campaign within the winning partner.
  return pickWeightedCandidate(winningGroup.items);
}
