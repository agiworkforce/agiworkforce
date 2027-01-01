import { isFreeBillingPlanTier } from './billing-catalog';

export type UrgencyLevel = 'info' | 'warning' | 'critical';

/**
 * The single usage-severity ladder.
 *
 * Exported because every surface was inventing its own: the desktop and mobile
 * meters used their own thresholds, and the web Settings usage bar had none at
 * all, it painted the accent colour at 1% and at 100% alike, so a user about to
 * be cut off saw the same bar as one who had barely started. Import this rather
 * than restating the numbers.
 */
export function getUsageUrgency(usagePercent: number): UrgencyLevel {
  if (usagePercent >= 95) return 'critical';
  if (usagePercent >= 90) return 'warning';
  return 'info';
}

export type ManagedUsageBucket = 'session' | 'weekly' | 'weeklyFlagship' | 'period';

export interface ManagedUsageBucketCopy {
  label: string;
  description: string;
  /** The warning headline; `{percent}` is replaced by the share used, as in "75% used this week". */
  usedHeadline: string;
  /** The warning headline once the whole share is used. */
  reachedHeadline: string;
  /** One short line shown under the usage line, when the bucket needs one. */
  note?: string;
}

export const MANAGED_USAGE_BUCKET_COPY: Readonly<
  Record<ManagedUsageBucket, ManagedUsageBucketCopy>
> = Object.freeze({
  session: {
    label: 'Current session',
    description: 'Refills continuously as earlier usage ages out.',
    usedHeadline: '{percent}% used this session',
    reachedHeadline: "You've reached your limit for now",
  },
  weekly: {
    label: 'This week',
    description: 'Across every model, refilling as the week rolls forward.',
    usedHeadline: '{percent}% used this week',
    reachedHeadline: 'Weekly limit reached',
  },
  // Owner rule of 2026-12-01: proprietary models use at most half of each
  // week; open models and the everyday models Auto uses keep all of it.
  weeklyFlagship: {
    label: 'Proprietary models',
    description: 'Up to half of each week. Open models can use all of it.',
    usedHeadline: '{percent}% of proprietary share used',
    reachedHeadline: 'Proprietary share used up',
    note: "The everyday models Auto uses don't count.",
  },
  period: {
    label: 'This billing period',
    description: 'Resets on your billing date.',
    usedHeadline: '{percent}% used this period',
    reachedHeadline: 'Billing period limit reached',
  },
});

/**
 * A credit amount without its unit word, for copy that supplies its own.
 * One decimal: sub-cent metering means a turn can cost a fraction of a credit,
 * and a whole-number display would report every one of them as zero.
 */
export function creditAmount(credits: number): string {
  return Math.max(0, credits).toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export const MANAGED_USAGE_BUCKET_ORDER: readonly ManagedUsageBucket[] = Object.freeze([
  'session',
  'weekly',
  'weeklyFlagship',
  'period',
]);

export function managedUsageBucketLabel(bucket: ManagedUsageBucket): string {
  return MANAGED_USAGE_BUCKET_COPY[bucket].label;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * How long until a window resets, as parts rather than words, so a surface can
 * word it in the reader's language. `formatUsageResetIn` is the English wording.
 */
export type UsageResetIn =
  | { unit: 'minutes'; minutes: number }
  | { unit: 'hours'; hours: number }
  | { unit: 'hoursMinutes'; hours: number; minutes: number }
  | { unit: 'days'; days: number };

export function describeUsageResetIn(
  resetAt: string | number | Date | null | undefined,
  now: number = Date.now(),
): UsageResetIn | null {
  if (resetAt === null || resetAt === undefined) return null;

  const target = resetAt instanceof Date ? resetAt.getTime() : new Date(resetAt).getTime();
  if (!Number.isFinite(target)) return null;

  const remaining = target - now;
  if (remaining <= 0) return null;

  if (remaining < HOUR_MS) {
    return { unit: 'minutes', minutes: Math.max(1, Math.round(remaining / MINUTE_MS)) };
  }
  if (remaining < DAY_MS) {
    // Hours AND minutes, floored, not hours rounded.
    //
    // Rounding turned 3h54m into "4 hours" and 3h29m into "3 hours", the
    // second understates the wait by half an hour, and someone planning around
    // a quota reset comes back to find it has not happened. Flooring can only
    // understate by under a minute, and the extra precision is what a person
    // deciding whether to wait actually needs.
    const hours = Math.floor(remaining / HOUR_MS);
    const minutes = Math.floor((remaining % HOUR_MS) / MINUTE_MS);
    // Whole hours keep their existing wording so nothing that reads fine today
    // changes; minutes are added only when there are some to report.
    if (minutes === 0) return { unit: 'hours', hours };
    return { unit: 'hoursMinutes', hours, minutes };
  }
  return { unit: 'days', days: Math.round(remaining / DAY_MS) };
}

export function formatUsageResetIn(
  resetAt: string | number | Date | null | undefined,
  now: number = Date.now(),
): string | null {
  const reset = describeUsageResetIn(resetAt, now);
  if (reset === null) return null;
  switch (reset.unit) {
    case 'minutes':
      return `Resets in ${reset.minutes} min`;
    case 'hours':
      return `Resets in ${reset.hours} ${reset.hours === 1 ? 'hour' : 'hours'}`;
    case 'hoursMinutes':
      return `Resets in ${reset.hours} hr ${reset.minutes} min`;
    case 'days':
      return `Resets in ${reset.days} ${reset.days === 1 ? 'day' : 'days'}`;
  }
}

export function formatUsageRemaining(percentRemaining: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percentRemaining)));
  if (clamped === 0) return 'None left';
  return `${clamped}% left`;
}

/**
 * What a plan paid for one thing, as a share of its week; never in credits
 * (owner decision 2026-12-02). 0 is under a percent, and a missing share says
 * only that the plan paid.
 */
export function formatPlanShare(percent: number | null | undefined): string {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0) {
    return 'Uses your plan';
  }
  const whole = Math.floor(percent);
  return whole === 0 ? 'Under 1% of this week' : `About ${whole}% of this week`;
}

export const USAGE_WARNING_REMAINING_PERCENT = 25;

export const USAGE_CRITICAL_REMAINING_PERCENT = 10;

export interface ManagedUsageBucketReading {
  bucket: ManagedUsageBucket;
  percentRemaining: number;
  resetAt?: string | number | Date | null;
}

export interface ManagedUsageWarning {
  bucket: ManagedUsageBucket;
  severity: 'warning' | 'critical';
  percentRemaining: number;
  headline: string;
  /** A short second line, such as replies now drawing on extra usage. */
  note?: string;
  resetLabel: string | null;
}

export interface UsageWarningOptions {
  /** The account's plan. Free is told it reached its limit, never a credit or percentage figure. */
  planTier?: string | null;
  /**
   * Extra usage credits left, when extra usage is on. A used-up window then
   * does not stop replies, so the warning says they now draw on these.
   */
  extraUsageCredits?: number | null;
}

export const FREE_USAGE_LIMIT_REACHED_HEADLINE = "You've reached the Free limit for now";

export const FREE_USAGE_LIMIT_NEAR_HEADLINE = "You're close to the Free limit for now";

export function selectUsageWarning(
  readings: readonly ManagedUsageBucketReading[],
  now: number = Date.now(),
  options: UsageWarningOptions = {},
): ManagedUsageWarning | null {
  let binding: ManagedUsageBucketReading | null = null;
  let bindingRemaining = Number.POSITIVE_INFINITY;

  for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
    const reading = readings.find((candidate) => candidate.bucket === bucket);
    if (!reading || !Number.isFinite(reading.percentRemaining)) continue;
    const remaining = Math.max(0, Math.min(100, reading.percentRemaining));
    if (remaining < bindingRemaining) {
      binding = { ...reading, percentRemaining: remaining };
      bindingRemaining = remaining;
    }
  }

  if (!binding || bindingRemaining > USAGE_WARNING_REMAINING_PERCENT) return null;

  // Only a window with nothing left reads as 100% used; 99.9 is not reached.
  const used = bindingRemaining > 0 ? Math.min(99, Math.round(100 - bindingRemaining)) : 100;
  const extra = options.extraUsageCredits;
  if (
    bindingRemaining <= 0 &&
    !isFreeBillingPlanTier(options.planTier) &&
    typeof extra === 'number' &&
    Number.isFinite(extra) &&
    extra > 0
  ) {
    return {
      bucket: binding.bucket,
      severity: 'warning',
      percentRemaining: bindingRemaining,
      headline: usageWarningHeadline(binding, bindingRemaining, used),
      note: `Now using extra usage, ${creditAmount(extra)} credits left`,
      resetLabel: formatUsageResetIn(binding.resetAt, now),
    };
  }
  return {
    bucket: binding.bucket,
    severity: bindingRemaining <= USAGE_CRITICAL_REMAINING_PERCENT ? 'critical' : 'warning',
    percentRemaining: bindingRemaining,
    headline: isFreeBillingPlanTier(options.planTier)
      ? bindingRemaining <= 0
        ? FREE_USAGE_LIMIT_REACHED_HEADLINE
        : FREE_USAGE_LIMIT_NEAR_HEADLINE
      : usageWarningHeadline(binding, bindingRemaining, used),
    resetLabel: formatUsageResetIn(binding.resetAt, now),
  };
}

function usageWarningHeadline(
  reading: ManagedUsageBucketReading,
  percentRemaining: number,
  usedPercent: number,
): string {
  // A plan's limit is stated as a share, never in credits (owner decision 2026-12-02).
  return percentRemaining <= 0
    ? MANAGED_USAGE_BUCKET_COPY[reading.bucket].reachedHeadline
    : MANAGED_USAGE_BUCKET_COPY[reading.bucket].usedHeadline.replace(
        '{percent}',
        String(usedPercent),
      );
}

export type UsageWarningLevel = 0 | 1 | 2;

export interface UsageWarningDismissal {
  level: UsageWarningLevel;
  until: number;
}

export type UsageWarningDismissals = Partial<Record<ManagedUsageBucket, UsageWarningDismissal>>;

export const USAGE_WARNING_DISMISSAL_FALLBACK_MS = DAY_MS;

export function usageWarningLevel(warning: ManagedUsageWarning): UsageWarningLevel {
  if (warning.percentRemaining <= 0) return 2;
  return warning.severity === 'critical' ? 1 : 0;
}

export function isUsageWarningDismissed(
  dismissals: UsageWarningDismissals,
  warning: ManagedUsageWarning,
  now: number = Date.now(),
): boolean {
  const dismissal = dismissals[warning.bucket];
  return (
    dismissal !== undefined &&
    now < dismissal.until &&
    usageWarningLevel(warning) <= dismissal.level
  );
}

export function dismissUsageWarning(
  dismissals: UsageWarningDismissals,
  warning: ManagedUsageWarning,
  readings: readonly ManagedUsageBucketReading[],
  now: number = Date.now(),
): UsageWarningDismissals {
  const resetAt = readings.find((reading) => reading.bucket === warning.bucket)?.resetAt;
  const resetMs =
    resetAt === null || resetAt === undefined ? Number.NaN : new Date(resetAt).getTime();
  const until =
    Number.isFinite(resetMs) && resetMs > now ? resetMs : now + USAGE_WARNING_DISMISSAL_FALLBACK_MS;
  return { ...dismissals, [warning.bucket]: { level: usageWarningLevel(warning), until } };
}

export function parseUsageWarningDismissals(
  raw: unknown,
  now: number = Date.now(),
): UsageWarningDismissals {
  if (typeof raw !== 'object' || raw === null) return {};
  const parsed: UsageWarningDismissals = {};
  for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
    const entry = (raw as Record<string, unknown>)[bucket];
    if (typeof entry !== 'object' || entry === null) continue;
    const { level, until } = entry as Record<string, unknown>;
    if (level !== 0 && level !== 1 && level !== 2) continue;
    if (typeof until !== 'number' || !Number.isFinite(until) || until <= now) continue;
    parsed[bucket] = { level, until };
  }
  return parsed;
}
