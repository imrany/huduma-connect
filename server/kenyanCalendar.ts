/**
 * Kenyan Public Holiday, Observed Holiday (Cap 110), and Civic/Seasonal Moment Engine.
 * All date math operates in calendar YYYY-MM-DD strings representing Africa/Nairobi (EAT).
 */

export type KenyanHolidayKey =
  | 'new_years_day'
  | 'good_friday'
  | 'easter_monday'
  | 'eid_al_fitr'
  | 'labour_day'
  | 'madaraka_day'
  | 'eid_al_adha'
  | 'mazingira_day'
  | 'mashujaa_day'
  | 'jamhuri_day'
  | 'christmas_day'
  | 'boxing_day';

export type KenyanMomentKey =
  | 'holiday_eve'
  | 'holiday_week'
  | 'weekend'
  | 'weekday'
  | 'business_hours'
  | 'after_hours'
  | 'month_end_payday'
  | 'early_month_bills'
  | 'tax_season'
  | 'back_to_school'
  | 'festive_season';

export interface KenyanHolidayDefinition {
  key: KenyanHolidayKey;
  name: string;
  shortLabel: string;
  category: 'national' | 'religious';
  approxNote?: string;
}

export const KENYAN_HOLIDAY_CATALOG: readonly KenyanHolidayDefinition[] = [
  {key: 'new_years_day', name: "New Year's Day", shortLabel: 'New Year', category: 'national'},
  {key: 'good_friday', name: 'Good Friday', shortLabel: 'Good Friday', category: 'religious'},
  {key: 'easter_monday', name: 'Easter Monday', shortLabel: 'Easter Mon', category: 'religious'},
  {
    key: 'eid_al_fitr',
    name: 'Eid al-Fitr',
    shortLabel: 'Eid al-Fitr',
    category: 'religious',
    approxNote: 'Lunar estimate (Gazette confirmed)',
  },
  {key: 'labour_day', name: 'Labour Day', shortLabel: 'Labour Day', category: 'national'},
  {key: 'madaraka_day', name: 'Madaraka Day', shortLabel: 'Madaraka Day', category: 'national'},
  {
    key: 'eid_al_adha',
    name: 'Eid al-Adha',
    shortLabel: 'Eid al-Adha',
    category: 'religious',
    approxNote: 'Lunar estimate (Gazette confirmed)',
  },
  {key: 'mazingira_day', name: 'Mazingira Day', shortLabel: 'Mazingira Day', category: 'national'},
  {key: 'mashujaa_day', name: 'Mashujaa Day', shortLabel: 'Mashujaa Day', category: 'national'},
  {key: 'jamhuri_day', name: 'Jamhuri Day', shortLabel: 'Jamhuri Day', category: 'national'},
  {key: 'christmas_day', name: 'Christmas Day', shortLabel: 'Christmas', category: 'religious'},
  {
    key: 'boxing_day',
    name: 'Boxing Day / Utamaduni Day',
    shortLabel: 'Boxing Day',
    category: 'national',
  },
];

export const HOLIDAY_BY_KEY = new Map<KenyanHolidayKey, KenyanHolidayDefinition>(
  KENYAN_HOLIDAY_CATALOG.map((h) => [h.key, h]),
);

export const MOMENT_LABELS: Record<KenyanMomentKey, {label: string; shortLabel: string; hint: string}> = {
  holiday_eve: {
    label: 'Holiday eve',
    shortLabel: 'Holiday eve',
    hint: 'Day before an official Kenyan public holiday',
  },
  holiday_week: {
    label: 'Pre-holiday window',
    shortLabel: 'Holiday soon',
    hint: '1–3 days before an official Kenyan public holiday',
  },
  weekend: {
    label: 'Weekend',
    shortLabel: 'Weekend',
    hint: 'Saturday or Sunday (EAT)',
  },
  weekday: {
    label: 'Weekday',
    shortLabel: 'Weekday',
    hint: 'Monday through Friday (EAT)',
  },
  business_hours: {
    label: 'Huduma business hours',
    shortLabel: 'Open hours',
    hint: 'Mon–Fri 08:00–17:00 EAT',
  },
  after_hours: {
    label: 'After hours',
    shortLabel: 'After hours',
    hint: 'Outside Mon–Fri 08:00–17:00 EAT',
  },
  month_end_payday: {
    label: 'Month-end payday',
    shortLabel: 'Payday week',
    hint: '25th to the end of the month',
  },
  early_month_bills: {
    label: 'Early-month bills',
    shortLabel: 'Start of month',
    hint: '1st to 5th of the month',
  },
  tax_season: {
    label: 'KRA tax filing season',
    shortLabel: 'Tax season',
    hint: 'May 1 to June 30 peak returns period',
  },
  back_to_school: {
    label: 'Back to school',
    shortLabel: 'Back to school',
    hint: 'Kenya school opening windows (Jan, late Apr/May, late Aug/Sep)',
  },
  festive_season: {
    label: 'December festive season',
    shortLabel: 'Festive',
    hint: 'December 1 through January 2',
  },
};

export const AD_MOMENT_KEYS = Object.keys(MOMENT_LABELS) as KenyanMomentKey[];

export interface KenyanHolidayInstance {
  key: KenyanHolidayKey;
  name: string;
  shortLabel: string;
  date: string; // YYYY-MM-DD (actual or observed)
  actualDate: string; // YYYY-MM-DD
  isObserved: boolean;
  category: 'national' | 'religious';
}

export interface KenyanCalendarContext {
  date: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  month: number; // 1..12
  dayOfMonth: number; // 1..31
  isPublicHoliday: boolean;
  holiday: KenyanHolidayInstance | null;
  isHolidayEve: boolean;
  upcomingHoliday: (KenyanHolidayInstance & {daysUntil: number}) | null;
  isWeekend: boolean;
  isBusinessHours: boolean;
  dayType: 'public_holiday' | 'weekend' | 'weekday';
  moments: KenyanMomentKey[];
  momentLabels: string[];
  summaryLabel: string;
}

// Well-known lunar holiday dates for Kenya (subject to official Kenya Gazette confirmation).
const ISLAMIC_HOLIDAYS_BY_YEAR: Record<number, {eidAlFitr: string; eidAlAdha: string}> = {
  2024: {eidAlFitr: '2024-04-10', eidAlAdha: '2024-06-17'},
  2025: {eidAlFitr: '2025-03-31', eidAlAdha: '2025-06-07'},
  2026: {eidAlFitr: '2026-03-20', eidAlAdha: '2026-05-27'},
  2027: {eidAlFitr: '2027-03-10', eidAlAdha: '2027-05-17'},
  2028: {eidAlFitr: '2028-02-27', eidAlAdha: '2028-05-05'},
  2029: {eidAlFitr: '2029-02-15', eidAlAdha: '2029-04-24'},
  2030: {eidAlFitr: '2030-02-05', eidAlAdha: '2030-04-14'},
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseIsoDateParts(dateStr: string): {year: number; month: number; day: number} | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return {year, month, day};
}

export function getDayOfWeekForIsoDate(dateStr: string): number | null {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return null;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getUTCDay();
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return dateStr;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + days);
  return toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDaysIsoDate(fromDate: string, toDate: string): number {
  const a = parseIsoDateParts(fromDate);
  const b = parseIsoDateParts(toDate);
  if (!a || !b) return 9999;
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday.
 */
function computeEasterSundayIso(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIsoDate(year, month, day);
}

const yearHolidaysCache = new Map<number, KenyanHolidayInstance[]>();

/**
 * Returns all official Kenyan public holidays for a given year, including
 * Monday observed dates under the Public Holidays Act (Cap 110) when a holiday falls on Sunday.
 */
export function getKenyanHolidaysForYear(year: number): KenyanHolidayInstance[] {
  const cached = yearHolidaysCache.get(year);
  if (cached) return cached;

  const easterSunday = computeEasterSundayIso(year);
  const rawEntries: Array<{key: KenyanHolidayKey; date: string; observeSunday?: boolean}> = [
    {key: 'new_years_day', date: toIsoDate(year, 1, 1), observeSunday: true},
    {key: 'good_friday', date: addDaysToIsoDate(easterSunday, -2), observeSunday: false},
    {key: 'easter_monday', date: addDaysToIsoDate(easterSunday, 1), observeSunday: false},
    {key: 'labour_day', date: toIsoDate(year, 5, 1), observeSunday: true},
    {key: 'madaraka_day', date: toIsoDate(year, 6, 1), observeSunday: true},
    {key: 'mazingira_day', date: toIsoDate(year, 10, 10), observeSunday: true},
    {key: 'mashujaa_day', date: toIsoDate(year, 10, 20), observeSunday: true},
    {key: 'jamhuri_day', date: toIsoDate(year, 12, 12), observeSunday: true},
    {key: 'christmas_day', date: toIsoDate(year, 12, 25), observeSunday: true},
    {key: 'boxing_day', date: toIsoDate(year, 12, 26), observeSunday: true},
  ];

  const islamic = ISLAMIC_HOLIDAYS_BY_YEAR[year];
  if (islamic) {
    rawEntries.push({key: 'eid_al_fitr', date: islamic.eidAlFitr, observeSunday: false});
    rawEntries.push({key: 'eid_al_adha', date: islamic.eidAlAdha, observeSunday: false});
  }

  const occupied = new Set(rawEntries.map((e) => e.date));
  const results: KenyanHolidayInstance[] = [];

  for (const entry of rawEntries) {
    const def = HOLIDAY_BY_KEY.get(entry.key)!;
    results.push({
      key: entry.key,
      name: def.name,
      shortLabel: def.shortLabel,
      date: entry.date,
      actualDate: entry.date,
      isObserved: false,
      category: def.category,
    });

    if (entry.observeSunday && getDayOfWeekForIsoDate(entry.date) === 0) {
      let observed = addDaysToIsoDate(entry.date, 1);
      // Avoid colliding with another holiday (e.g. Christmas on Sunday pushes Boxing Day).
      while (occupied.has(observed)) {
        observed = addDaysToIsoDate(observed, 1);
      }
      occupied.add(observed);
      results.push({
        key: entry.key,
        name: `${def.name} (Observed)`,
        shortLabel: def.shortLabel,
        date: observed,
        actualDate: entry.date,
        isObserved: true,
        category: def.category,
      });
    }
  }

  results.sort((a, b) => a.date.localeCompare(b.date));
  yearHolidaysCache.set(year, results);
  return results;
}

export function getUpcomingKenyanHolidays(
  fromDate: string,
  daysAhead = 180,
): Array<KenyanHolidayInstance & {daysUntil: number}> {
  const parts = parseIsoDateParts(fromDate);
  if (!parts) return [];
  const all = [
    ...getKenyanHolidaysForYear(parts.year),
    ...getKenyanHolidaysForYear(parts.year + 1),
  ];
  return all
    .map((h) => ({...h, daysUntil: diffDaysIsoDate(fromDate, h.date)}))
    .filter((h) => h.daysUntil >= 0 && h.daysUntil <= daysAhead)
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

export function getKenyanCalendarContext(
  dateStr: string,
  minuteOfDay: number,
  explicitDayOfWeek?: number | null,
): KenyanCalendarContext {
  const parts = parseIsoDateParts(dateStr) ?? {year: 2026, month: 1, day: 1};
  const derivedDow = getDayOfWeekForIsoDate(dateStr);
  const dayOfWeek =
    typeof explicitDayOfWeek === 'number' &&
    Number.isInteger(explicitDayOfWeek) &&
    explicitDayOfWeek >= 0 &&
    explicitDayOfWeek <= 6
      ? explicitDayOfWeek
      : (derivedDow ?? 0);

  const yearHolidays = [
    ...getKenyanHolidaysForYear(parts.year),
    ...getKenyanHolidaysForYear(parts.year + 1),
  ];
  const holiday = yearHolidays.find((h) => h.date === dateStr) ?? null;
  const isPublicHoliday = Boolean(holiday);

  const futureHolidays = yearHolidays
    .map((h) => ({...h, daysUntil: diffDaysIsoDate(dateStr, h.date)}))
    .filter((h) => h.daysUntil > 0 && h.daysUntil <= 45)
    .sort((a, b) => a.daysUntil - b.daysUntil);
  const upcomingHoliday = futureHolidays[0] ?? null;
  const isHolidayEve = Boolean(upcomingHoliday && upcomingHoliday.daysUntil === 1);
  const isHolidayWeek = Boolean(upcomingHoliday && upcomingHoliday.daysUntil <= 3);

  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const isBusinessHours = !isPublicHoliday && !isWeekend && minuteOfDay >= 8 * 60 && minuteOfDay < 17 * 60;
  const dayType: KenyanCalendarContext['dayType'] = isPublicHoliday
    ? 'public_holiday'
    : isWeekend
      ? 'weekend'
      : 'weekday';

  const moments: KenyanMomentKey[] = [];
  if (isHolidayEve) moments.push('holiday_eve');
  if (isHolidayWeek) moments.push('holiday_week');
  moments.push(isWeekend ? 'weekend' : 'weekday');
  moments.push(isBusinessHours ? 'business_hours' : 'after_hours');

  if (parts.day >= 25) moments.push('month_end_payday');
  if (parts.day <= 5) moments.push('early_month_bills');
  if (parts.month === 5 || parts.month === 6) moments.push('tax_season');

  const isBackToSchool =
    (parts.month === 1 && parts.day <= 20) ||
    (parts.month === 4 && parts.day >= 20) ||
    (parts.month === 5 && parts.day <= 5) ||
    (parts.month === 8 && parts.day >= 20) ||
    (parts.month === 9 && parts.day <= 5);
  if (isBackToSchool) moments.push('back_to_school');

  if (parts.month === 12 || (parts.month === 1 && parts.day <= 2)) {
    moments.push('festive_season');
  }

  const momentLabels = moments.map((k) => MOMENT_LABELS[k].shortLabel);

  let summaryLabel = isWeekend ? 'Weekend' : 'Weekday';
  if (holiday) {
    summaryLabel = holiday.name;
  } else if (isHolidayEve && upcomingHoliday) {
    summaryLabel = `${upcomingHoliday.shortLabel} eve`;
  } else if (moments.includes('month_end_payday')) {
    summaryLabel = `${summaryLabel} · Payday week`;
  } else if (moments.includes('festive_season')) {
    summaryLabel = `${summaryLabel} · Festive season`;
  } else if (moments.includes('tax_season')) {
    summaryLabel = `${summaryLabel} · Tax season`;
  }

  return {
    date: dateStr,
    dayOfWeek,
    month: parts.month,
    dayOfMonth: parts.day,
    isPublicHoliday,
    holiday,
    isHolidayEve,
    upcomingHoliday,
    isWeekend,
    isBusinessHours,
    dayType,
    moments,
    momentLabels,
    summaryLabel,
  };
}
