import { getNextExecutionAt, type ScheduleTiming } from '@/lib/schedules/schedule-time';
import type { ScheduleTask } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_IN_WEEK = 7;
const LOOKAHEAD_MS = DAYS_IN_WEEK * DAY_MS;
const SAMPLE_LIMIT = 8;

export function upcomingRuns(schedule: ScheduleTask, now: Date = new Date()): Date[] {
  if (!schedule.isEnabled || !schedule.nextExecutionAt || schedule.scheduleType === 'event') {
    return [];
  }
  const first = new Date(schedule.nextExecutionAt);
  if (!Number.isFinite(first.getTime())) return [];
  const runs = [first];
  if (schedule.scheduleType === 'once') return runs;

  const timing: ScheduleTiming = {
    scheduleType: schedule.scheduleType,
    cronExpression: schedule.cronExpression,
    executeAt: schedule.executeAt,
    intervalMs: schedule.intervalMs,
    recurrenceRule: schedule.recurrenceRule,
    dayparts: schedule.dayparts,
    timezone: schedule.timezone,
  };
  const horizon = now.getTime() + LOOKAHEAD_MS;
  let cursor = first;
  while (runs.length < SAMPLE_LIMIT) {
    let next: Date;
    try {
      next = getNextExecutionAt(timing, cursor, now);
    } catch {
      break;
    }
    if (next.getTime() <= cursor.getTime() || next.getTime() > horizon) break;
    runs.push(next);
    cursor = next;
  }
  return runs;
}

function zoneOrOwn(timezone: string): string | undefined {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: timezone }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** The day a moment falls on in a time zone, as midnight UTC, so that days can be counted. */
function calendarDay(moment: Date, timeZone: string | undefined): Date {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone,
  }).formatToParts(moment);
  const part = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
}

function isWithinWeek(run: Date, timeZone: string | undefined, now: Date): boolean {
  const daysAway =
    (calendarDay(run, timeZone).getTime() - calendarDay(now, timeZone).getTime()) / DAY_MS;
  return daysAway >= 0 && daysAway < DAYS_IN_WEEK;
}

/** The day, with the year when it is another one. */
function dateParts(run: Date, timeZone: string | undefined, now: Date): Intl.DateTimeFormatOptions {
  const isThisYear =
    calendarDay(run, timeZone).getUTCFullYear() === calendarDay(now, timeZone).getUTCFullYear();
  return { month: 'short', day: 'numeric', ...(isThisYear ? {} : { year: 'numeric' }) };
}

/** A weekday names one day only within the coming week; any other day is said as a date. */
export function formatUpcomingRun(run: Date, timezone: string, now: Date = new Date()): string {
  const timeZone = zoneOrOwn(timezone);
  return new Intl.DateTimeFormat(undefined, {
    ...(isWithinWeek(run, timeZone, now) ? { weekday: 'short' } : dateParts(run, timeZone, now)),
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(run);
}

/** The same where there is little room: a date goes without its hour, which nobody waits for yet. */
export function formatUpcomingRunBriefly(
  run: Date,
  timezone: string,
  now: Date = new Date(),
): string {
  const timeZone = zoneOrOwn(timezone);
  return isWithinWeek(run, timeZone, now)
    ? formatUpcomingRun(run, timezone, now)
    : new Intl.DateTimeFormat(undefined, { ...dateParts(run, timeZone, now), timeZone }).format(
        run,
      );
}
