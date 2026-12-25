import {
  BILLING_PLAN_PRICING,
  isUltraPlanTier,
  isMaxPlanTier,
  isPerSeatBillingPlan,
  isPremiumPlanTier,
  type BillingPlanTier,
} from './billing-catalog';
import { BILLING_PLAN_CATALOG_VERSION } from './billing-plan-catalog';

export interface ManagedUsageLimit {
  monthlyCredits: number;
  weeklyCredits: number;
  /** The short rolling window's allowance; its length is `shortWindowHours`. */
  fiveHourCredits: number | null;
  dailyCredits: number;
  unlimited: boolean;
  /** Length of the short window in hours; five unless a plan sets it. */
  shortWindowHours?: number;
}

export const DEFAULT_SHORT_WINDOW_HOURS = 5;

export function shortWindowHoursFor(limit: ManagedUsageLimit): number {
  return limit.shortWindowHours ?? DEFAULT_SHORT_WINDOW_HOURS;
}

const NO_MANAGED_USAGE: ManagedUsageLimit = {
  monthlyCredits: 0,
  weeklyCredits: 0,
  fiveHourCredits: 0,
  dailyCredits: 0,
  unlimited: false,
};

/**
 * The share of each paid plan's week that proprietary models may use (see
 * `isFlagshipModel`); past it they run only on usage credits. Owner rule of
 * 2026-12-01: half, on every paid plan.
 */
export const FLAGSHIP_OF_WEEKLY_BUDGET_RATIO = 0.5;

export const ARTIFACT_RUNTIME_SHARE_OF_FIVE_HOUR_BUDGET = 0.25;

const TEAM_PREMIUM_SEAT_USAGE: ManagedUsageLimit = Object.freeze({
  monthlyCredits: 10_000,
  weeklyCredits: 2_500,
  fiveHourCredits: 1_250,
  dailyCredits: 0,
  unlimited: false,
});

/** When Free's larger testing allowance ends (D-2026-12-02-05, D-2026-12-24-06). */
export const FREE_ALLOWANCE_CHANGES_AT = '2027-01-01T00:00:00.000Z';

// While people are testing, Free may use 75% of its month in one day and 90% in
// one week. After it, Free is a fifth of Premium in every window: $2 of AI use
// a month, with a day in place of Premium's five hours.
const FREE_USAGE_WHILE_TESTING: ManagedUsageLimit = Object.freeze({
  monthlyCredits: 2_000,
  weeklyCredits: 1_800,
  fiveHourCredits: 1_500,
  dailyCredits: 0,
  unlimited: false,
  shortWindowHours: 24,
});
const FREE_USAGE: ManagedUsageLimit = Object.freeze({
  monthlyCredits: 400,
  weeklyCredits: 100,
  fiveHourCredits: 50,
  dailyCredits: 0,
  unlimited: false,
  shortWindowHours: 24,
});

/** Free's allowance at a moment. Every reader takes Free's numbers from here. */
export function freeManagedUsageLimit(at: Date = new Date()): ManagedUsageLimit {
  return at.getTime() < Date.parse(FREE_ALLOWANCE_CHANGES_AT)
    ? FREE_USAGE_WHILE_TESTING
    : FREE_USAGE;
}

/**
 * No plan is financially unlimited. An Enterprise member's own allowance is the
 * Team Premium seat's until the owner approves another default; what the whole
 * organization may spend is its contract ceiling, enforced at reservation by
 * organization_spend_ceiling_microusd (0436).
 */
export const MANAGED_USAGE_LIMITS: Readonly<Record<BillingPlanTier, ManagedUsageLimit>> =
  Object.freeze({
    'local-only': NO_MANAGED_USAGE,
    byok: NO_MANAGED_USAGE,
    // Read each time, so a running process and a cached bundle change with the date.
    get free() {
      return freeManagedUsageLimit();
    },
    premium: {
      monthlyCredits: 2_000,
      weeklyCredits: 500,
      fiveHourCredits: 250,
      dailyCredits: 0,
      unlimited: false,
    },
    max: {
      monthlyCredits: 10_000,
      weeklyCredits: 2_500,
      fiveHourCredits: 1_250,
      dailyCredits: 0,
      unlimited: false,
    },
    ultra: {
      monthlyCredits: 20_000,
      weeklyCredits: 5_000,
      fiveHourCredits: null,
      dailyCredits: 0,
      unlimited: false,
    },
    team: {
      monthlyCredits: 2_000,
      weeklyCredits: 500,
      fiveHourCredits: 250,
      dailyCredits: 0,
      unlimited: false,
    },
    team_premium: TEAM_PREMIUM_SEAT_USAGE,
    enterprise: TEAM_PREMIUM_SEAT_USAGE,
  });

export type ManagedUsageLimitTable = Readonly<Record<BillingPlanTier, ManagedUsageLimit>>;

export const MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION: Readonly<
  Record<number, ManagedUsageLimitTable>
> = Object.freeze({
  1: MANAGED_USAGE_LIMITS,
  2: MANAGED_USAGE_LIMITS,
  3: MANAGED_USAGE_LIMITS,
  4: MANAGED_USAGE_LIMITS,
  5: MANAGED_USAGE_LIMITS,
  [BILLING_PLAN_CATALOG_VERSION]: MANAGED_USAGE_LIMITS,
});

export function resolvePlanCatalogVersion(value: unknown): number | null {
  const version = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof version === 'number' &&
    Number.isSafeInteger(version) &&
    Object.prototype.hasOwnProperty.call(MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION, version)
    ? version
    : null;
}

export function managedUsageLimitsForCatalogVersion(
  catalogVersion: number | null | undefined,
): ManagedUsageLimitTable {
  const version = resolvePlanCatalogVersion(catalogVersion);
  return (
    (version === null ? undefined : MANAGED_USAGE_LIMITS_BY_CATALOG_VERSION[version]) ??
    MANAGED_USAGE_LIMITS
  );
}

export interface ManagedUsageWindowMultipliers {
  fiveHour: number;
  weekly: number;
  monthly: number;
}

function managedUsageRatios(
  tier: BillingPlanTier,
  baseline: BillingPlanTier,
): ManagedUsageWindowMultipliers | null {
  const subject = MANAGED_USAGE_LIMITS[tier];
  const against = MANAGED_USAGE_LIMITS[baseline];
  if (!subject || !against || subject.unlimited || against.unlimited) return null;
  if (
    against.monthlyCredits <= 0 ||
    against.weeklyCredits <= 0 ||
    against.fiveHourCredits === null ||
    against.fiveHourCredits <= 0
  ) {
    return null;
  }
  return {
    fiveHour:
      subject.fiveHourCredits === null
        ? Infinity
        : subject.fiveHourCredits / against.fiveHourCredits,
    weekly: subject.weeklyCredits / against.weeklyCredits,
    monthly: subject.monthlyCredits / against.monthlyCredits,
  };
}

export function managedUsageMultipliers(
  tier: BillingPlanTier,
  baseline: BillingPlanTier,
): ManagedUsageWindowMultipliers | null {
  const ratios = managedUsageRatios(tier, baseline);
  if (!ratios) return null;
  const whole = Object.values(ratios).every((ratio) => Number.isInteger(ratio) && ratio >= 1);
  return whole ? ratios : null;
}

export const MANAGED_USAGE_BASELINES: Readonly<Partial<Record<BillingPlanTier, BillingPlanTier>>> =
  Object.freeze({
    premium: 'free',
    max: 'premium',
    ultra: 'premium',
    team: 'premium',
    team_premium: 'team',
  });

export interface ManagedUsageComparison {
  baseline: BillingPlanTier;
  perSeat: boolean;
  factor: number | null;
  session: number | null;
  weekly: number | null;
}

function moreUsageMultiple(ratio: number): number | null {
  return Number.isInteger(ratio) && ratio > 1 ? ratio : null;
}

export function compareManagedUsage(
  tier: BillingPlanTier,
  baseline: BillingPlanTier | undefined = MANAGED_USAGE_BASELINES[tier],
): ManagedUsageComparison | null {
  if (!baseline) return null;
  const ratios = managedUsageRatios(tier, baseline);
  if (!ratios) return null;
  const perSeat = isPerSeatBillingPlan(tier);
  const { fiveHour, weekly, monthly } = ratios;
  if (fiveHour === weekly && weekly === monthly && Number.isInteger(fiveHour) && fiveHour >= 1) {
    return { baseline, perSeat, factor: fiveHour, session: null, weekly: null };
  }
  const session = moreUsageMultiple(fiveHour);
  const weeklyMultiple = moreUsageMultiple(weekly);
  if (session === null && weeklyMultiple === null) return null;
  return { baseline, perSeat, factor: null, session, weekly: weeklyMultiple };
}

export function managedUsageComparisonLines(
  tier: BillingPlanTier,
  baseline?: BillingPlanTier,
): string[] {
  const comparison = compareManagedUsage(tier, baseline);
  if (!comparison) return [];
  const against = BILLING_PLAN_PRICING[comparison.baseline].label;
  const seat = comparison.perSeat ? ' for every seat' : '';
  if (comparison.factor === 1) return [`Same usage as ${against}${seat}`];
  if (comparison.factor !== null)
    return [`${comparison.factor}x more usage than ${against}${seat}`];
  return [
    ...(comparison.session === null
      ? []
      : [`${comparison.session}x more usage per session than ${against}${seat}`]),
    ...(comparison.weekly === null
      ? []
      : [`${comparison.weekly}x more weekly usage than ${against}${seat}`]),
  ];
}

export function managedUsageMultiplier(
  tier: BillingPlanTier,
  baseline: BillingPlanTier,
): number | null {
  const multipliers = managedUsageMultipliers(tier, baseline);
  if (!multipliers) return null;
  const { fiveHour, weekly, monthly } = multipliers;
  return fiveHour === weekly && weekly === monthly ? fiveHour : null;
}

export function managedUsageComparisonLabel(
  tier: BillingPlanTier,
  baseline: BillingPlanTier,
  baselineLabel: string,
): string | null {
  const comparison = compareManagedUsage(tier, baseline);
  if (!comparison) return null;
  const { factor, session, weekly } = comparison;
  if (factor === 1) return `Same usage as ${baselineLabel}`;
  if (factor !== null) return `${factor}x more usage than ${baselineLabel}`;
  if (session !== null && weekly !== null) {
    return `${session}x more usage per session and ${weekly}x more weekly usage than ${baselineLabel}`;
  }
  return session !== null
    ? `${session}x more usage per session than ${baselineLabel}`
    : `${weekly}x more weekly usage than ${baselineLabel}`;
}

export interface PlanCreditAllowance {
  monthly: number;
  weekly: number;
  fiveHour: number;
  flagshipWeekly: number | null;
  unlimited: boolean;
}

/** Every paid plan carries the proprietary share; Free, Local and BYOK do not. */
function hasFlagshipWeeklyAllowance(tier: BillingPlanTier): boolean {
  return (
    isPremiumPlanTier(tier) ||
    isMaxPlanTier(tier) ||
    isUltraPlanTier(tier) ||
    isPerSeatBillingPlan(tier)
  );
}

function buildPlanCreditAllowance(
  tier: BillingPlanTier,
  limits: ManagedUsageLimitTable = MANAGED_USAGE_LIMITS,
): PlanCreditAllowance {
  return planCreditAllowanceFromLimit(tier, limits[tier]);
}

export function planCreditAllowanceFromLimit(
  tier: BillingPlanTier,
  limit: ManagedUsageLimit,
): PlanCreditAllowance {
  if (limit.unlimited) {
    return {
      monthly: Infinity,
      weekly: Infinity,
      fiveHour: Infinity,
      flagshipWeekly: null,
      unlimited: true,
    };
  }
  return {
    monthly: limit.monthlyCredits,
    weekly: limit.weeklyCredits,
    fiveHour: limit.fiveHourCredits ?? Infinity,
    flagshipWeekly: hasFlagshipWeeklyAllowance(tier)
      ? limit.weeklyCredits * FLAGSHIP_OF_WEEKLY_BUDGET_RATIO
      : null,
    unlimited: false,
  };
}

export const PLAN_CREDIT_ALLOWANCES: Readonly<Record<BillingPlanTier, PlanCreditAllowance>> =
  Object.freeze(
    Object.defineProperties(
      {},
      Object.fromEntries(
        (Object.keys(MANAGED_USAGE_LIMITS) as BillingPlanTier[]).map((tier) => [
          tier,
          { enumerable: true, get: () => buildPlanCreditAllowance(tier) },
        ]),
      ),
    ) as Record<BillingPlanTier, PlanCreditAllowance>,
  );

export function getPlanCreditAllowance(
  tier: BillingPlanTier,
  catalogVersion?: number | null,
): PlanCreditAllowance {
  const limits = managedUsageLimitsForCatalogVersion(catalogVersion);
  return limits === MANAGED_USAGE_LIMITS
    ? PLAN_CREDIT_ALLOWANCES[tier]
    : buildPlanCreditAllowance(tier, limits);
}
