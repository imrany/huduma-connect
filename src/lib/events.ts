import type {CentreEvent} from './api.ts';

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEventCalendarParts(eventDate: string): {
  monthShort: string;
  dayNum: string;
  weekday: string;
  fullDate: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(eventDate.trim());
  if (!match) {
    return {monthShort: 'TBD', dayNum: '—', weekday: '', fullDate: eventDate};
  }
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const dateObj = new Date(y, m, d);
  return {
    monthShort: dateObj.toLocaleDateString([], {month: 'short'}).toUpperCase(),
    dayNum: String(d).padStart(2, '0'),
    weekday: dateObj.toLocaleDateString([], {weekday: 'short'}),
    fullDate: dateObj.toLocaleDateString([], {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  };
}

export function formatEventTimeWindow(
  event: Pick<CentreEvent, 'isAllDay' | 'startTime' | 'endTime'>,
): string {
  if (event.isAllDay) return 'All day';
  const start = (event.startTime || '').trim();
  const end = (event.endTime || '').trim();
  if (start && end) return `${formatTime12h(start)} – ${formatTime12h(end)}`;
  if (start) return `Starts ${formatTime12h(start)}`;
  return 'Time TBA';
}

function formatTime12h(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return hhmm;
  const d = new Date(2026, 0, 1, hours, mins);
  return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
}

export function getEventScheduleState(
  event: Pick<CentreEvent, 'eventDate' | 'isCancelled'>,
): 'cancelled' | 'today' | 'upcoming' | 'past' {
  if (event.isCancelled) return 'cancelled';
  const today = todayIsoDate();
  if (event.eventDate === today) return 'today';
  if (event.eventDate > today) return 'upcoming';
  return 'past';
}

export function downloadEventIcs(
  event: Pick<
    CentreEvent,
    'id' | 'title' | 'summary' | 'location' | 'eventDate' | 'startTime' | 'endTime' | 'isAllDay' | 'requirements'
  >,
  centreName?: string,
) {
  const dateDigits = event.eventDate.replace(/-/g, '');
  if (!/^\d{8}$/.test(dateDigits)) return;

  const esc = (val: string) =>
    val
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');

  let dtStart = '';
  let dtEnd = '';
  if (event.isAllDay || !event.startTime) {
    const [y, m, d] = event.eventDate.split('-').map(Number);
    const nextDay = new Date(y, m - 1, d + 1);
    const nextStr = `${nextDay.getFullYear()}${String(nextDay.getMonth() + 1).padStart(2, '0')}${String(nextDay.getDate()).padStart(2, '0')}`;
    dtStart = `DTSTART;VALUE=DATE:${dateDigits}`;
    dtEnd = `DTEND;VALUE=DATE:${nextStr}`;
  } else {
    const cleanStart = event.startTime.replace(':', '').slice(0, 4).padEnd(4, '0');
    const cleanEnd = event.endTime
      ? event.endTime.replace(':', '').slice(0, 4).padEnd(4, '0')
      : cleanStart;
    dtStart = `DTSTART:${dateDigits}T${cleanStart}00`;
    dtEnd = `DTEND:${dateDigits}T${cleanEnd}00`;
  }

  const descParts = [
    event.summary,
    event.requirements ? `What to bring: ${event.requirements}` : '',
    centreName ? `Host: ${centreName}` : '',
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Huduma Guide//Centre Events//EN',
    'BEGIN:VEVENT',
    `UID:huduma-event-${event.id}@huduma.hub`,
    dtStart,
    dtEnd,
    `SUMMARY:${esc(event.title)}`,
    event.location ? `LOCATION:${esc(event.location)}` : '',
    descParts.length > 0 ? `DESCRIPTION:${esc(descParts.join('\n\n'))}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], {type: 'text/calendar;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'huduma-event'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
