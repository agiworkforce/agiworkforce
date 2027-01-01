const HALF_DAY_MS = 12 * 60 * 60 * 1000;
const SIX_DAYS_MS = 6 * 24 * 60 * 60 * 1000;

const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
const WEEKDAY_TIME: Intl.DateTimeFormatOptions = { weekday: 'short', ...TIME };
const DATE_TIME: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  ...TIME,
};
const DATE: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', ...TIME };

function localeFor(language: string | undefined): string | undefined {
  if (!language) return undefined;
  const regional = new Intl.DateTimeFormat().resolvedOptions().locale;
  return regional.split('-')[0] === language.split('-')[0] ? undefined : language;
}

/**
 * When a usage limit lifts, on the reader's own clock and time zone: the time
 * alone when it is today or under half a day away, the short weekday and time
 * within the coming week, the date beyond it so a reset weeks off never reads
 * as the next such weekday. Null once the time has passed or when it is not a
 * time, so no caller states a moment it cannot stand behind. `brief` is for a
 * line with no room to spare: beyond the coming week it leaves the weekday out.
 * `language` is the one the words around the moment are in; the browser's own
 * regional form is kept when it is the same language.
 *
 * The one formatter for a reset written as a moment (the limit notices, the
 * warning before a limit, Settings > Usage). `formatUsageResetIn` in
 * `@agiworkforce/types` is its relative twin.
 */
export function formatUsageResetMoment(
  resetAt: string | number | Date | null | undefined,
  nowMs: number = Date.now(),
  { brief = false, language }: { brief?: boolean; language?: string | undefined } = {},
): string | null {
  if (resetAt === null || resetAt === undefined) return null;
  const reset = new Date(resetAt);
  const resetMs = reset.getTime();
  if (!Number.isFinite(resetMs) || resetMs <= nowMs) return null;
  const untilMs = resetMs - nowMs;
  const locale = localeFor(language);
  const format = (options: Intl.DateTimeFormatOptions) => reset.toLocaleString(locale, options);
  if (reset.toDateString() === new Date(nowMs).toDateString() || untilMs < HALF_DAY_MS) {
    return format(TIME);
  }
  if (untilMs < SIX_DAYS_MS) return format(WEEKDAY_TIME);
  return format(brief ? DATE : DATE_TIME);
}

/** When a reached limit lifts, in the words every limit notice uses. Null when no time is known. */
export function usageResetNotice(
  resetAt: string | number | Date | null | undefined,
  nowMs: number = Date.now(),
): string | null {
  const moment = formatUsageResetMoment(resetAt, nowMs);
  return moment ? `Resets ${moment}` : null;
}
