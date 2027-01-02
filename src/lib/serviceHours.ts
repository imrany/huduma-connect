export interface DeskOpenStatus {
  /** true = open now, false = closed now, null = custom/unparseable hours string */
  isOpen: boolean | null;
  /** Short human label, e.g. "Open now" or "Closed now" */
  label: string;
  /** Helpful timing detail, e.g. "Closes 5:00 PM EAT" or "Opens Mon 8:00 AM EAT" */
  detail: string;
}

interface TimeRange {
  startMinutes: number;
  endMinutes: number;
}

interface DayRule {
  days: Set<number>; // 0 = Sun, 1 = Mon, ... 6 = Sat
  range: TimeRange;
}

const DAY_INDEX: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const SHORT_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseClockMinutes(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const meridiem = m[3] || '';
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return null;
  }
  if (meridiem === 'pm') {
    if (hour < 1 || hour > 12) return null;
    if (hour !== 12) hour += 12;
  } else if (meridiem === 'am') {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else {
    if (hour < 0 || hour > 24) return null;
    if (hour === 24 && minute > 0) return null;
  }
  return hour * 60 + minute;
}

function formatMinutes12h(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return mins === 0 ? `${h12}:00 ${suffix}` : `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

function expandDayToken(token: string): number[] | null {
  const cleaned = token.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'daily' || cleaned === 'every day' || cleaned === 'everyday') {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  if (cleaned === 'weekdays' || cleaned === 'weekday') {
    return [1, 2, 3, 4, 5];
  }
  if (cleaned === 'weekends' || cleaned === 'weekend') {
    return [0, 6];
  }

  const rangeMatch = cleaned.match(/^([a-z]+)\s*(?:–|—|-|\bto\b|\bthrough\b|\bthru\b)\s*([a-z]+)$/);
  if (rangeMatch) {
    const start = DAY_INDEX[rangeMatch[1]];
    const end = DAY_INDEX[rangeMatch[2]];
    if (start === undefined || end === undefined) return null;
    const out: number[] = [];
    let d = start;
    for (let i = 0; i < 7; i++) {
      out.push(d);
      if (d === end) break;
      d = (d + 1) % 7;
    }
    return out;
  }

  const single = DAY_INDEX[cleaned];
  if (single !== undefined) return [single];
  return null;
}

function parseDayRules(rawHours: string): DayRule[] | '24_7' | null {
  const normalized = rawHours
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;
  if (/\b24\s*\/\s*7\b|\b24\s*hours?\b|\bopen\s+24\b/i.test(normalized)) {
    return '24_7';
  }

  // Split multi-part schedules separated by semicolons or pipes first; also handle
  // ", Sat 9am-1pm" without splitting "Monday - Friday, 8:00 AM - 5:00 PM".
  const segments = normalized
    .split(/\s*[;|]\s*|\s*,\s*(?=(?:mon|tue|wed|thu|fri|sat|sun|daily|weekday|weekend))/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const rules: DayRule[] = [];
  for (const segment of segments) {
    const timeMatch = segment.match(
      /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i,
    );
    if (!timeMatch) continue;
    const startMinutes = parseClockMinutes(timeMatch[1]);
    const endMinutes = parseClockMinutes(timeMatch[2]);
    if (startMinutes === null || endMinutes === null || startMinutes === endMinutes) continue;

    // Infer meridiem on common shorthand like "8 - 5 PM" where end has PM and start omits it.
    let resolvedStart = startMinutes;
    if (
      !/am|pm/i.test(timeMatch[1]) &&
      /pm/i.test(timeMatch[2]) &&
      resolvedStart > 0 &&
      resolvedStart < 12 * 60 &&
      resolvedStart > endMinutes - 12 * 60
    ) {
      // Keep morning values like "8 - 5 PM" as 8:00 AM -> 5:00 PM
    } else if (
      !/am|pm/i.test(timeMatch[1]) &&
      /pm/i.test(timeMatch[2]) &&
      resolvedStart < 7 * 60 &&
      endMinutes >= 12 * 60
    ) {
      resolvedStart += 12 * 60;
    }

    const dayPart = segment
      .slice(0, timeMatch.index)
      .replace(/[,:\s]+$/, '')
      .trim();

    const daySet = new Set<number>();
    if (!dayPart) {
      // No days specified — assume Mon-Fri (standard Huduma Centre default)
      [1, 2, 3, 4, 5].forEach((d) => daySet.add(d));
    } else {
      const pieces = dayPart
        .split(/\s*(?:,|&|\band\b)\s*/i)
        .map((p) => p.trim())
        .filter(Boolean);
      let matchedAny = false;
      for (const piece of pieces) {
        const expanded = expandDayToken(piece);
        if (expanded) {
          expanded.forEach((d) => daySet.add(d));
          matchedAny = true;
        }
      }
      if (!matchedAny) continue;
    }

    rules.push({
      days: daySet,
      range: {startMinutes: resolvedStart, endMinutes},
    });
  }

  return rules.length > 0 ? rules : null;
}

function getEatNowParts(now: Date): {day: number; minutes: number} {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Nairobi',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const weekdayRaw = parts.find((p) => p.type === 'weekday')?.value.toLowerCase() || 'mon';
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const minuteRaw = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    const day = DAY_INDEX[weekdayRaw.slice(0, 3)] ?? now.getDay();
    const hour = hourRaw === 24 ? 0 : hourRaw;
    return {day, minutes: hour * 60 + minuteRaw};
  } catch {
    // Fallback to fixed UTC+3
    const eatMs = now.getTime() + 3 * 60 * 60 * 1000;
    const eatDate = new Date(eatMs);
    return {
      day: eatDate.getUTCDay(),
      minutes: eatDate.getUTCHours() * 60 + eatDate.getUTCMinutes(),
    };
  }
}

/**
 * Computes whether a Huduma service desk is currently open based on its configured
 * serviceHours string evaluated in East Africa Time (Africa/Nairobi).
 */
export function getDeskOpenStatus(
  serviceHours: string | null | undefined,
  now: Date = new Date(),
): DeskOpenStatus {
  const raw = (serviceHours || '').trim();
  if (!raw) {
    return {isOpen: null, label: '', detail: ''};
  }

  const parsed = parseDayRules(raw);
  if (parsed === '24_7') {
    return {isOpen: true, label: 'Open now', detail: 'Open 24 hours'};
  }
  if (!parsed) {
    return {isOpen: null, label: '', detail: raw};
  }

  const {day, minutes} = getEatNowParts(now);

  for (const rule of parsed) {
    if (!rule.days.has(day)) continue;
    const {startMinutes, endMinutes} = rule.range;
    const isWithin =
      endMinutes > startMinutes
        ? minutes >= startMinutes && minutes < endMinutes
        : minutes >= startMinutes || minutes < endMinutes;
    if (isWithin) {
      return {
        isOpen: true,
        label: 'Open now',
        detail: `Closes ${formatMinutes12h(endMinutes)} EAT`,
      };
    }
  }

  // Find the next opening time within the next 7 days
  for (let offset = 0; offset < 7; offset++) {
    const checkDay = (day + offset) % 7;
    const candidates = parsed
      .filter((r) => r.days.has(checkDay))
      .map((r) => r.range.startMinutes)
      .filter((start) => (offset === 0 ? start > minutes : true))
      .sort((a, b) => a - b);

    if (candidates.length > 0) {
      const nextStart = candidates[0];
      const dayLabel =
        offset === 0
          ? 'today'
          : offset === 1
            ? 'tomorrow'
            : SHORT_DAY_NAMES[checkDay];
      return {
        isOpen: false,
        label: 'Closed now',
        detail: `Opens ${dayLabel} ${formatMinutes12h(nextStart)} EAT`,
      };
    }
  }

  return {isOpen: false, label: 'Closed now', detail: raw};
}
