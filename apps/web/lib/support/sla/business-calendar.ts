/**
 * The support business calendar: which local days and hours count toward a response
 * commitment, in one IANA time zone, minus holidays. Pure and deterministic so the
 * case service, the messenger's commitment text and the metrics agree on one clock.
 *
 * Business time is elapsed time inside the open window of a business day, measured in
 * real milliseconds: a full-day window on a day that loses an hour to daylight saving
 * time holds 23 business hours, and one that gains an hour holds 25.
 */

export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export const MINUTES_PER_DAY = 1440;

export interface BusinessCalendar {
  readonly timeZone: string;
  readonly businessDays: ReadonlySet<Weekday>;
  /** Minutes after local midnight the working window opens, 0 to 1439. */
  readonly openMinute: number;
  /** Minutes after local midnight the window closes, after `openMinute`, up to 1440. */
  readonly closeMinute: number;
  /** Local dates, `YYYY-MM-DD`, that are not business days whatever their weekday. */
  readonly holidays: ReadonlySet<string>;
}

/** No calendar can hold a commitment longer than this many local days ahead. */
export const MAX_CALENDAR_SCAN_DAYS = 3660;

const MS_PER_MINUTE = 60_000;
const DAY_MS = 86_400_000;
const HALF_DAY_MS = DAY_MS / 2;
const HOLIDAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class InvalidBusinessCalendarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidBusinessCalendarError';
  }
}

export function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** A real calendar date in `YYYY-MM-DD`, so `2026-02-30` is refused. */
export function isCalendarDate(value: string): boolean {
  if (!HOLIDAY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** Refuses a calendar that could never contain business time or would misread dates. */
export function assertBusinessCalendar(calendar: BusinessCalendar): void {
  if (!isValidTimeZone(calendar.timeZone)) {
    throw new InvalidBusinessCalendarError(`${calendar.timeZone} is not a time zone`);
  }
  if (calendar.businessDays.size === 0) {
    throw new InvalidBusinessCalendarError('A calendar needs at least one business day');
  }
  const { openMinute, closeMinute } = calendar;
  if (
    !Number.isInteger(openMinute) ||
    !Number.isInteger(closeMinute) ||
    openMinute < 0 ||
    closeMinute > MINUTES_PER_DAY ||
    openMinute >= closeMinute
  ) {
    throw new InvalidBusinessCalendarError('The working window must open before it closes');
  }
  for (const holiday of calendar.holidays) {
    if (!isCalendarDate(holiday)) {
      throw new InvalidBusinessCalendarError(`${holiday} is not a date`);
    }
  }
}

interface LocalDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

interface WallClock extends LocalDate {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

function wallClock(instantMs: number, timeZone: string): WallClock {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs));
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? Number.NaN);
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  };
}

/** How far the zone's wall clock is ahead of UTC at an instant, in ms. */
function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const wall = wallClock(instantMs, timeZone);
  const wallAsUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );
  const wholeSecond = instantMs - (((instantMs % 1000) + 1000) % 1000);
  return wallAsUtc - wholeSecond;
}

/**
 * The instant a local date and minute of day name in the zone. A minute the autumn
 * change repeats resolves to its first occurrence; a minute the spring change skips is
 * read with the offset in force before the change, so 02:30 on that day becomes 03:30.
 */
export function localMinuteToInstant(
  date: LocalDate,
  minuteOfDay: number,
  timeZone: string,
): number {
  const naive = Date.UTC(date.year, date.month - 1, date.day, 0, minuteOfDay);
  const earlier = naive - zoneOffsetMs(naive - HALF_DAY_MS, timeZone);
  const later = naive - zoneOffsetMs(naive + HALF_DAY_MS, timeZone);
  const exact = [earlier, later].filter(
    (instant) => naive - instant === zoneOffsetMs(instant, timeZone),
  );
  return exact.length > 0 ? Math.min(...exact) : earlier;
}

function localDateOf(instantMs: number, timeZone: string): LocalDate {
  const wall = wallClock(instantMs, timeZone);
  return { year: wall.year, month: wall.month, day: wall.day };
}

function nextLocalDate(date: LocalDate): LocalDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function isoDate(date: LocalDate): string {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(
    date.day,
  ).padStart(2, '0')}`;
}

function weekdayOf(date: LocalDate): Weekday {
  return WEEKDAYS[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()] as Weekday;
}

export function isBusinessDate(date: LocalDate, calendar: BusinessCalendar): boolean {
  return calendar.businessDays.has(weekdayOf(date)) && !calendar.holidays.has(isoDate(date));
}

interface Window {
  readonly start: number;
  readonly end: number;
}

function windowOn(date: LocalDate, calendar: BusinessCalendar): Window {
  const start = localMinuteToInstant(date, calendar.openMinute, calendar.timeZone);
  const end =
    calendar.closeMinute === MINUTES_PER_DAY
      ? localMinuteToInstant(nextLocalDate(date), 0, calendar.timeZone)
      : localMinuteToInstant(date, calendar.closeMinute, calendar.timeZone);
  return { start, end };
}

/** Each business window that ends after `fromMs`, in order, at most the scan limit. */
function* windowsFrom(fromMs: number, calendar: BusinessCalendar): Generator<Window> {
  // Start a day early: a window that opened on the previous local date can still be open.
  let date = localDateOf(fromMs - DAY_MS, calendar.timeZone);
  for (let scanned = 0; scanned < MAX_CALENDAR_SCAN_DAYS; scanned += 1) {
    if (isBusinessDate(date, calendar)) {
      const window = windowOn(date, calendar);
      if (window.end > fromMs) yield window;
    }
    date = nextLocalDate(date);
  }
  throw new InvalidBusinessCalendarError('The calendar holds no business time ahead');
}

/** The instant `hours` of business time after `start`. Zero hours is the next open instant. */
export function addBusinessHours(start: Date, hours: number, calendar: BusinessCalendar): Date {
  if (!Number.isFinite(hours) || hours < 0) {
    throw new RangeError('Business hours must be zero or more');
  }
  let remaining = Math.round(hours * 60) * MS_PER_MINUTE;
  const startMs = start.getTime();
  for (const window of windowsFrom(startMs, calendar)) {
    const from = Math.max(window.start, startMs);
    const available = window.end - from;
    if (remaining <= available) return new Date(from + remaining);
    remaining -= available;
  }
  throw new InvalidBusinessCalendarError('The calendar holds no business time ahead');
}

/** Business time between two instants, in ms; zero when `end` is not after `start`. */
export function businessMsBetween(start: Date, end: Date, calendar: BusinessCalendar): number {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (endMs <= startMs) return 0;
  let total = 0;
  for (const window of windowsFrom(startMs, calendar)) {
    if (window.start >= endMs) break;
    total += Math.min(window.end, endMs) - Math.max(window.start, startMs);
  }
  return total;
}

/** Whether an instant falls inside a business window. */
export function isWithinBusinessHours(at: Date, calendar: BusinessCalendar): boolean {
  const ms = at.getTime();
  for (const window of windowsFrom(ms, calendar)) {
    return window.start <= ms && ms < window.end;
  }
  return false;
}
