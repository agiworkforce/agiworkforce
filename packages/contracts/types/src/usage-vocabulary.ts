import { isFreeBillingPlanTier } from './billing-catalog';
import { formatCredits } from './credits';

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
  limitPhrase: string;
  /**
   * The window a credit figure belongs to, so a limit can be stated as an
   * amount rather than a share: "your 25 credits for this 5-hour window".
   */
  creditWindowPhrase: string;
  /** One short line shown under the usage line, when the bucket needs one. */
  note?: string;
}

export const MANAGED_USAGE_BUCKET_COPY: Readonly<
  Record<ManagedUsageBucket, ManagedUsageBucketCopy>
> = Object.freeze({
  session: {
    label: 'Current session',
    description: 'Refills continuously as earlier usage ages out.',
    limitPhrase: 'your current session limit',
    creditWindowPhrase: 'for this 5-hour window',
  },
  weekly: {
    label: 'This week',
    description: 'Across every model, refilling as the week rolls forward.',
    limitPhrase: 'your weekly limit',
    creditWindowPhrase: 'for this week',
  },
  // Owner rule of 2026-12-01: proprietary models use at most half of each
  // week; open models and the everyday models Auto uses keep all of it.
  weeklyFlagship: {
    label: 'Proprietary models',
    description: 'Up to half of each week. Open models can use all of it.',
    limitPhrase: "this week's share for proprietary models",
    creditWindowPhrase: 'for proprietary models this week',
    note: "The everyday models Auto uses don't count.",
  },
  period: {
    label: 'This billing period',
    description: 'Resets on your billing date.',
    limitPhrase: 'your limit for this billing period',
    creditWindowPhrase: 'for this billing period',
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

export function formatCreditWindowUsage(used: number, allowance: number): string {
  const remaining = Math.max(0, allowance - used);
  return `Used ${creditAmount(used)} of ${creditAmount(allowance)} credits · ${creditAmount(remaining)} left`;
}

export function managedUsageCreditLimitPhrase(
  bucket: ManagedUsageBucket,
  allowance: number,
): string {
  return `your ${formatCredits(allowance)} ${MANAGED_USAGE_BUCKET_COPY[bucket].creditWindowPhrase}`;
}

export function formatPlanCreditAllowanceLine(
  planLabel: string,
  allowance: { monthly: number; weekly: number; fiveHour: number | null },
): string {
  return [
    planLabel,
    `${creditAmount(allowance.monthly)} credits/month`,
    `${creditAmount(allowance.weekly)} credits/week`,
    ...(allowance.fiveHour === null
      ? []
      : [`${creditAmount(allowance.fiveHour)} credits per 5 hours`]),
  ].join(' · ');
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

export function formatUsageResetIn(
  resetAt: string | number | Date | null | undefined,
  now: number = Date.now(),
): string | null {
  if (resetAt === null || resetAt === undefined) return null;

  const target = resetAt instanceof Date ? resetAt.getTime() : new Date(resetAt).getTime();
  if (!Number.isFinite(target)) return null;

  const remaining = target - now;
  if (remaining <= 0) return null;

  if (remaining < HOUR_MS) {
    const minutes = Math.max(1, Math.round(remaining / MINUTE_MS));
    return `Resets in ${minutes} min`;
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
    if (minutes === 0) return `Resets in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    return `Resets in ${hours} hr ${minutes} min`;
  }
  const days = Math.round(remaining / DAY_MS);
  return `Resets in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export function formatUsageRemaining(percentRemaining: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percentRemaining)));
  if (clamped === 0) return 'None left';
  return `${clamped}% left`;
}

export const USAGE_WARNING_REMAINING_PERCENT = 25;

export const USAGE_CRITICAL_REMAINING_PERCENT = 10;

export interface ManagedUsageBucketReading {
  bucket: ManagedUsageBucket;
  percentRemaining: number;
  resetAt?: string | number | Date | null;
  /**
   * Present once the server states the window in credits. The percentage stays
   * the selector's input, so a server that cannot name an allowance still
   * produces a warning, in the older share-based wording.
   */
  allowanceCredits?: number;
  usedCredits?: number;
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

  const used = Math.round(100 - bindingRemaining);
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
      note: `Now using extra usage · ${creditAmount(extra)} credits left`,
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
  const allowance = reading.allowanceCredits;
  if (typeof allowance === 'number' && Number.isFinite(allowance) && allowance > 0) {
    const limit = managedUsageCreditLimitPhrase(reading.bucket, allowance);
    if (percentRemaining <= 0) return `You have used ${limit}`;
    const usedCredits = reading.usedCredits;
    const consumed =
      typeof usedCredits === 'number' && Number.isFinite(usedCredits)
        ? usedCredits
        : (allowance * usedPercent) / 100;
    return `You have used ${creditAmount(consumed)} of ${limit}`;
  }
  return percentRemaining <= 0
    ? `You've used all of ${MANAGED_USAGE_BUCKET_COPY[reading.bucket].limitPhrase}`
    : `You've used ${usedPercent}% of ${MANAGED_USAGE_BUCKET_COPY[reading.bucket].limitPhrase}`;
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
