import {and, eq, isNull, ne, or} from 'drizzle-orm';
import {db} from '../src/db/index.ts';
import {centreEvents, eventRsvps} from '../src/db/schema.ts';
import {isWebPushConfigured, sendPushToUsersWithReport} from './notifications.ts';

export const EVENT_REMINDER_LEAD_MS = 3 * 60 * 60 * 1000;
const DEFAULT_ALL_DAY_START_TIME = '08:00';
const DEFAULT_POLL_INTERVAL_MS = 60_000;
const INITIAL_DELAY_MS = 5_000;

export interface ParsedEventStart {
  startMs: number;
  startIso: string;
  isAllDayFallback: boolean;
  displayTime: string;
}

export interface EventReminderSweepResult {
  eventsChecked: number;
  eventsDue: number;
  rsvpsClaimed: number;
  pushesSent: number;
  skippedReason?: 'already_running' | 'webpush_not_configured';
}

function normalizeStartTimeHHMM(rawTime: string | null | undefined): string | null {
  const cleaned = String(rawTime || '').trim();
  if (!cleaned) return null;

  const ampmMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)$/i.exec(cleaned);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const min = Number(ampmMatch[2]);
    const suffix = ampmMatch[3].toLowerCase();
    if (hour < 1 || hour > 12 || min < 0 || min > 59) return null;
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  const h24Match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(cleaned);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const min = Number(h24Match[2]);
    if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
    return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  return null;
}

function formatDisplayTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Parses an event's start instant in East Africa Time (+03:00, Africa/Nairobi),
 * matching the app's canonical event timezone in SEO/structured data.
 */
export function parseEventStartEAT(event: {
  eventDate: string;
  startTime?: string | null;
  isAllDay?: boolean;
}): ParsedEventStart | null {
  const dateStr = String(event.eventDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;

  const parsedTime = event.isAllDay ? null : normalizeStartTimeHHMM(event.startTime);
  const isAllDayFallback = Boolean(event.isAllDay || !parsedTime);
  const hhmm = parsedTime || DEFAULT_ALL_DAY_START_TIME;
  const startIso = `${dateStr}T${hhmm}:00+03:00`;
  const startMs = Date.parse(startIso);
  if (!Number.isFinite(startMs)) return null;

  return {
    startMs,
    startIso,
    isAllDayFallback,
    displayTime: isAllDayFallback
      ? `All day (from ${formatDisplayTime12h(hhmm)} EAT)`
      : `${formatDisplayTime12h(hhmm)} EAT`,
  };
}

export function formatReminderLeadCopy(msUntilStart: number): string {
  const totalMinutes = Math.max(1, Math.round(msUntilStart / 60_000));
  if (totalMinutes >= 165) {
    return 'in about 3 hours';
  }
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (mins === 0) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    return `in ${hours}h ${mins}m`;
  }
  return `in ${totalMinutes} ${totalMinutes === 1 ? 'minute' : 'minutes'}`;
}

let isSweepRunning = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let initialTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Checks published, non-cancelled events starting within the next 3 hours and sends
 * at-most-once Web Push reminders to every RSVP'd user for the current start instant.
 */
export async function processDueEventReminders(
  nowMs: number = Date.now(),
): Promise<EventReminderSweepResult> {
  if (isSweepRunning) {
    return {
      eventsChecked: 0,
      eventsDue: 0,
      rsvpsClaimed: 0,
      pushesSent: 0,
      skippedReason: 'already_running',
    };
  }

  isSweepRunning = true;
  try {
    if (!(await isWebPushConfigured())) {
      return {
        eventsChecked: 0,
        eventsDue: 0,
        rsvpsClaimed: 0,
        pushesSent: 0,
        skippedReason: 'webpush_not_configured',
      };
    }

    const events = await db
      .select({
        id: centreEvents.id,
        title: centreEvents.title,
        location: centreEvents.location,
        eventDate: centreEvents.eventDate,
        startTime: centreEvents.startTime,
        isAllDay: centreEvents.isAllDay,
      })
      .from(centreEvents)
      .where(and(eq(centreEvents.isPublished, true), eq(centreEvents.isCancelled, false)));

    let eventsDue = 0;
    let rsvpsClaimed = 0;
    let pushesSent = 0;
    const nowIso = new Date(nowMs).toISOString();

    for (const ev of events) {
      const parsed = parseEventStartEAT(ev);
      if (!parsed) continue;

      const msUntilStart = parsed.startMs - nowMs;
      if (msUntilStart <= 0 || msUntilStart > EVENT_REMINDER_LEAD_MS) {
        continue;
      }

      eventsDue += 1;

      const pendingRsvps = await db
        .select({
          id: eventRsvps.id,
          userId: eventRsvps.userId,
        })
        .from(eventRsvps)
        .where(
          and(
            eq(eventRsvps.eventId, ev.id),
            or(
              isNull(eventRsvps.reminder3hForStart),
              ne(eventRsvps.reminder3hForStart, parsed.startIso),
            ),
          ),
        );

      if (pendingRsvps.length === 0) continue;

      // Atomically claim each RSVP row before sending so concurrent sweeps cannot duplicate alerts.
      const claimedUserIds: number[] = [];
      for (const rsvp of pendingRsvps) {
        const claimed = await db
          .update(eventRsvps)
          .set({
            reminder3hSentAt: nowIso,
            reminder3hForStart: parsed.startIso,
          })
          .where(
            and(
              eq(eventRsvps.id, rsvp.id),
              or(
                isNull(eventRsvps.reminder3hForStart),
                ne(eventRsvps.reminder3hForStart, parsed.startIso),
              ),
            ),
          )
          .returning({userId: eventRsvps.userId});

        if (claimed[0]) {
          claimedUserIds.push(claimed[0].userId);
        }
      }

      if (claimedUserIds.length === 0) continue;
      rsvpsClaimed += claimedUserIds.length;

      const leadPhrase = formatReminderLeadCopy(msUntilStart);
      const locationPart = ev.location?.trim() ? ` at ${ev.location.trim()}` : '';
      const body = `Starts ${leadPhrase} (${parsed.displayTime})${locationPart}.`;
      const tagTime = parsed.startIso.replace(/[^0-9]/g, '').slice(0, 12);

      const report = await sendPushToUsersWithReport(
        claimedUserIds,
        {
          title: `Event Reminder: ${ev.title}`,
          body,
          url: `/events/${ev.id}`,
          tag: `event-reminder-3h-${ev.id}-${tagTime}`,
        },
        {
          skipIfActive: false,
          alwaysShow: true,
        },
      );
      pushesSent += report.sent;
    }

    return {
      eventsChecked: events.length,
      eventsDue,
      rsvpsClaimed,
      pushesSent,
    };
  } catch (err) {
    console.warn(
      'Event reminder sweep failed:',
      err instanceof Error ? err.message : err,
    );
    return {
      eventsChecked: 0,
      eventsDue: 0,
      rsvpsClaimed: 0,
      pushesSent: 0,
    };
  } finally {
    isSweepRunning = false;
  }
}

export function startEventReminderScheduler(intervalMs: number = DEFAULT_POLL_INTERVAL_MS): void {
  if (schedulerTimer || initialTimer) return;

  initialTimer = setTimeout(() => {
    initialTimer = null;
    void processDueEventReminders();
  }, INITIAL_DELAY_MS);
  initialTimer.unref?.();

  schedulerTimer = setInterval(() => {
    void processDueEventReminders();
  }, intervalMs);
  schedulerTimer.unref?.();
}

export function stopEventReminderScheduler(): void {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
