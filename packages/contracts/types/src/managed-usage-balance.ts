import { isFreeBillingPlanTier, isTeamSeatType, type TeamSeatType } from './billing-catalog';
import { effectivePlanTier } from './subscription-entitlement';
import type { ManagedUsageBucket } from './usage-vocabulary';
import {
  parseUsageLimitPromotionState,
  type UsageLimitPromotionState,
} from './usage-limit-promotions';

export interface ManagedUsageBalance {
  usage_percentage: number | null;
  reset_at: string | null;
  seconds_until_reset: number;
  has_usage_remaining: boolean;
  usage_visible: boolean;
  usage_allocation?: 'provisioned' | 'pending';
}

export interface ManagedUsageSubscription {
  plan_tier: string;
  seat_type?: TeamSeatType;
  status: string;
  current_period_end: string | null;
}

export interface ManagedUsageBalanceResponse {
  object: 'credit_balance';
  subscription: ManagedUsageSubscription;
  credits: ManagedUsageBalance;
}

/**
 * One usage window stated in the single unit a customer ever sees. Fractional
 * throughout: a sub-cent turn still costs a fraction of a credit, and rounding
 * it away at the contract would make small usage invisible.
 */
export interface ManagedUsageCreditWindow {
  allowance: number;
  used: number;
  remaining: number;
  reset_at: string | null;
}

export interface ManagedUsagePurchasedCredits {
  /** Null when the balance lookup failed: unknown, which is not the same as none. */
  remaining: number | null;
  overage_enabled: boolean;
  /**
   * Billed by Stripe or an app store, so the account holder buys credits and
   * switches them on in Settings > Billing. False when whoever manages the plan
   * does; absent on older servers.
   */
  self_serve?: boolean;
  /** On Free: bought credits pay now for what Free does not include. */
  pays_on_free?: boolean;
  /** A purchase is under review, so the balance pays for nothing until it is cleared. */
  on_hold?: boolean;
}

export interface ManagedUsageBonusCredits {
  remaining: number;
  next_expiry_at: string | null;
}

export interface ManagedUsagePurchaseExpiry {
  expiring_credits: number;
  next_expiry_at: string | null;
}

/**
 * The only credits a customer is shown: what they bought, what they were
 * given, and when bought credits expire. A plan's own allowance is never
 * stated in credits to a client, only as a percentage used and a reset time
 * (owner decision 2026-12-02; docs/product/definition.md, Billing and Usage).
 */
export interface ManagedUsagePrepaidCredits {
  purchased: ManagedUsagePurchasedCredits;
  bonus: ManagedUsageBonusCredits | null;
  purchase_expiry: ManagedUsagePurchaseExpiry | null;
}

/**
 * The plan windows in credits. Retired from the wire: servers stop sending it,
 * and no client may read its windows; `prepaidCreditsOfUsageSummary` takes only
 * the bought and given balances from an older server's copy.
 */
export interface ManagedUsageCredits {
  monthly: ManagedUsageCreditWindow;
  weekly: ManagedUsageCreditWindow;
  /** Null means this plan has no five-hour cap, not a zero allowance. */
  five_hour: ManagedUsageCreditWindow | null;
  flagship_weekly: ManagedUsageCreditWindow | null;
  purchased: ManagedUsagePurchasedCredits;
  bonus?: ManagedUsageBonusCredits | null;
  purchase_expiry?: ManagedUsagePurchaseExpiry | null;
}

export interface ManagedUsageSummaryResponse {
  plan_tier: string;
  /** The tier the account is entitled to now, as /api/me's plan.effective_tier; absent on older servers. */
  effective_plan_tier?: string;
  seat_type?: TeamSeatType;
  usage_percentage: number;
  usage_reset_at: string | null;
  has_usage_remaining: boolean;
  period_start: string | null;
  period_end: string | null;
  subscription_status: string;
  session_usage_percentage: number;
  session_reset_at: string | null;
  weekly_usage_percentage: number;
  weekly_reset_at: string | null;
  flagship_weekly_usage_percentage: number;
  flagship_weekly_reset_at: string | null;
  credit_balance_cents?: number | null;
  overage_enabled?: boolean;
  /**
   * Distinguishes an allocation that was spent from one that was never granted.
   * `toPublicUsagePercentage` returns 0 for both, so without this a subscriber
   * whose credit account has not been provisioned reads as 0% used and out of
   * budget at the same time.
   */
  usage_allocation?: 'provisioned' | 'pending';
  /**
   * Absent for a plan with no managed allowance to state (BYOK, local-only,
   * uncapped) and on any server older than this field. Every reader falls back
   * to the percentages above rather than printing a zero allowance.
   */
  credits?: ManagedUsageCredits;
  /** Bought and given credits; absent on servers older than this field, which send them inside `credits`. */
  prepaid_credits?: ManagedUsagePrepaidCredits;
  /**
   * The usage windows this plan has, so a client shows a meter for each and
   * no other; absent on older servers (see `usageWindowsOfSummary`).
   */
  usage_windows?: ManagedUsageBucket[];
  /** Absent while usage promotions are switched off, and on any server older than this field. */
  limit_promotions?: UsageLimitPromotionState;
  /**
   * A Free program stop that refuses this account's next turn although its own windows have room,
   * such as the shared daily Free budget. Present only while it holds, and then
   * `has_usage_remaining` is false; absent on paid plans and on older servers.
   */
  program_stop?: ManagedUsageProgramStop;
}

export interface ManagedUsageProgramStop {
  /** The Free program's refusal reason, as a turn refused for it carries in `reason`. */
  reason: string;
  /** The sentence a turn refused now would show. */
  message: string;
  /** When the stop lifts by itself; null when it does not. */
  resets_at: string | null;
}

export function normalizeUsagePercentage(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${key} must be a non-empty string`);
  }
  return value;
}

function readNullableTimestamp(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new TypeError(`${key} must be an ISO timestamp or null`);
  }
  return value;
}

function readPercentage(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new TypeError(`${key} must be a percentage from 0 to 100`);
  }
  return value;
}

function readNullableCents(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new TypeError(`${key} must be a non-negative whole number of cents or null`);
  }
  return value;
}

function readCredits(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${key} must be a non-negative credit amount`);
  }
  return value;
}

function readCreditWindow(value: unknown, key: string): ManagedUsageCreditWindow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${key} must be a credit window object`);
  }
  const record = value as Record<string, unknown>;
  return {
    allowance: readCredits(record, 'allowance'),
    used: readCredits(record, 'used'),
    remaining: readCredits(record, 'remaining'),
    reset_at: readNullableTimestamp(record, 'reset_at'),
  };
}

function readBonusCredits(value: unknown): ManagedUsageBonusCredits | null {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('credits.bonus must be an object or null');
  }
  const record = value as Record<string, unknown>;
  return {
    remaining: readCredits(record, 'remaining'),
    next_expiry_at: readNullableTimestamp(record, 'next_expiry_at'),
  };
}

function readPurchaseExpiry(value: unknown): ManagedUsagePurchaseExpiry | null {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('credits.purchase_expiry must be an object or null');
  }
  const record = value as Record<string, unknown>;
  return {
    expiring_credits: readCredits(record, 'expiring_credits'),
    next_expiry_at: readNullableTimestamp(record, 'next_expiry_at'),
  };
}

function readPurchasedCredits(value: unknown, key: string): ManagedUsagePurchasedCredits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${key} must be an object`);
  }
  const record = value as Record<string, unknown>;
  return {
    remaining: record['remaining'] === null ? null : readCredits(record, 'remaining'),
    overage_enabled: record['overage_enabled'] === true,
    ...(record['self_serve'] === undefined ? {} : { self_serve: record['self_serve'] === true }),
    ...(record['pays_on_free'] === true ? { pays_on_free: true } : {}),
    ...(record['on_hold'] === true ? { on_hold: true } : {}),
  };
}

function readPrepaidCredits(value: unknown): ManagedUsagePrepaidCredits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('prepaid_credits must be an object');
  }
  const record = value as Record<string, unknown>;
  return {
    purchased: readPurchasedCredits(record['purchased'], 'prepaid_credits.purchased'),
    bonus: record['bonus'] === undefined ? null : readBonusCredits(record['bonus']),
    purchase_expiry:
      record['purchase_expiry'] === undefined
        ? null
        : readPurchaseExpiry(record['purchase_expiry']),
  };
}

const USAGE_WINDOW_BUCKETS: readonly ManagedUsageBucket[] = [
  'session',
  'weekly',
  'weeklyFlagship',
  'period',
];

function readUsageWindows(value: unknown): { usage_windows?: ManagedUsageBucket[] } {
  if (!Array.isArray(value)) return {};
  return {
    usage_windows: USAGE_WINDOW_BUCKETS.filter((bucket) => value.includes(bucket)),
  };
}

/**
 * Which windows the plan has: the server's list, or on an older server which
 * windows its `credits` block names (never their amounts), or null when
 * neither says, so the caller shows every window.
 */
export function usageWindowsOfSummary(
  summary: Pick<ManagedUsageSummaryResponse, 'usage_windows' | 'credits'>,
): readonly ManagedUsageBucket[] | null {
  if (summary.usage_windows) return summary.usage_windows;
  if (!summary.credits) return null;
  return USAGE_WINDOW_BUCKETS.filter(
    (bucket) =>
      (bucket !== 'session' || summary.credits?.five_hour !== null) &&
      (bucket !== 'weeklyFlagship' || summary.credits?.flagship_weekly !== null),
  );
}

/**
 * The bought and given credits of a usage summary, from `prepaid_credits` or,
 * on an older server, from inside `credits`; never the plan's windows.
 */
export function prepaidCreditsOfUsageSummary(
  summary: Pick<ManagedUsageSummaryResponse, 'prepaid_credits' | 'credits'>,
): ManagedUsagePrepaidCredits | null {
  if (summary.prepaid_credits) return summary.prepaid_credits;
  if (!summary.credits) return null;
  return {
    purchased: summary.credits.purchased,
    bonus: summary.credits.bonus ?? null,
    purchase_expiry: summary.credits.purchase_expiry ?? null,
  };
}

/** Bought credits a reached limit may spend while extra usage is on; null otherwise. */
export function extraUsageCreditsOf(
  summary: Pick<ManagedUsageSummaryResponse, 'prepaid_credits' | 'credits'> | null,
): number | null {
  const prepaid = summary ? prepaidCreditsOfUsageSummary(summary) : null;
  return prepaid?.purchased.overage_enabled ? prepaid.purchased.remaining : null;
}

function readManagedUsageCredits(value: unknown): ManagedUsageCredits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('credits must be an object');
  }
  const record = value as Record<string, unknown>;
  const purchased = record['purchased'];
  if (!purchased || typeof purchased !== 'object' || Array.isArray(purchased)) {
    throw new TypeError('credits.purchased must be an object');
  }
  const purchasedRecord = purchased as Record<string, unknown>;
  return {
    monthly: readCreditWindow(record['monthly'], 'credits.monthly'),
    weekly: readCreditWindow(record['weekly'], 'credits.weekly'),
    five_hour:
      record['five_hour'] === null
        ? null
        : readCreditWindow(record['five_hour'], 'credits.five_hour'),
    flagship_weekly:
      record['flagship_weekly'] === null || record['flagship_weekly'] === undefined
        ? null
        : readCreditWindow(record['flagship_weekly'], 'credits.flagship_weekly'),
    purchased: {
      remaining:
        purchasedRecord['remaining'] === null ? null : readCredits(purchasedRecord, 'remaining'),
      overage_enabled: purchasedRecord['overage_enabled'] === true,
      ...(purchasedRecord['self_serve'] === undefined
        ? {}
        : { self_serve: purchasedRecord['self_serve'] === true }),
    },
    ...(record['bonus'] === undefined ? {} : { bonus: readBonusCredits(record['bonus']) }),
    ...(record['purchase_expiry'] === undefined
      ? {}
      : { purchase_expiry: readPurchaseExpiry(record['purchase_expiry']) }),
  };
}

// An unreadable promotion block is dropped rather than thrown: it must not blank
// the meters the rest of the summary carries.
function readProgramStop(value: unknown): { program_stop?: ManagedUsageProgramStop } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const reason = typeof record['reason'] === 'string' ? record['reason'].trim() : '';
  const message = typeof record['message'] === 'string' ? record['message'].trim() : '';
  if (!reason || !message) return {};
  const at = record['resets_at'];
  const resetsAt = typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null;
  return { program_stop: { reason, message, resets_at: resetsAt } };
}

function readLimitPromotions(value: unknown): { limit_promotions?: UsageLimitPromotionState } {
  if (value === undefined || value === null) return {};
  try {
    return { limit_promotions: parseUsageLimitPromotionState(value) };
  } catch {
    return {};
  }
}

/**
 * The plan the account is entitled to now. The server's answer wins because only
 * it knows about seats and the Enterprise grace period; the status rule covers
 * servers that predate the field.
 */
export function entitledPlanTierOfUsageSummary(
  summary: Pick<
    ManagedUsageSummaryResponse,
    'plan_tier' | 'effective_plan_tier' | 'subscription_status'
  >,
): string {
  return (
    summary.effective_plan_tier ?? effectivePlanTier(summary.plan_tier, summary.subscription_status)
  );
}

/**
 * Whether the next request is paid in credits rather than the plan: an account
 * with no plan window (Free), or a plan with a limit reached and extra usage
 * on. Before the summary has loaded nothing is known, and an estimate is not
 * stated in credits: a plan's spending in credits would state its allowance.
 */
export function nextRequestPaidInCredits(
  summary: Pick<
    ManagedUsageSummaryResponse,
    | 'plan_tier'
    | 'effective_plan_tier'
    | 'subscription_status'
    | 'overage_enabled'
    | 'session_usage_percentage'
    | 'weekly_usage_percentage'
    | 'flagship_weekly_usage_percentage'
  > | null,
): boolean {
  if (!summary) return false;
  if (isFreeBillingPlanTier(entitledPlanTierOfUsageSummary(summary).toLowerCase())) return true;
  return (
    summary.overage_enabled === true &&
    [
      summary.session_usage_percentage,
      summary.weekly_usage_percentage,
      summary.flagship_weekly_usage_percentage,
    ].some((percent) => percent >= 100)
  );
}

export function parseManagedUsageSummaryResponse(value: unknown): ManagedUsageSummaryResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('managed usage summary must be an object');
  }
  const record = value as Record<string, unknown>;
  if (typeof record['has_usage_remaining'] !== 'boolean') {
    throw new TypeError('has_usage_remaining must be a boolean');
  }

  return {
    plan_tier: readString(record, 'plan_tier'),
    ...(typeof record['effective_plan_tier'] === 'string'
      ? { effective_plan_tier: record['effective_plan_tier'] }
      : {}),
    ...(isTeamSeatType(record['seat_type']) ? { seat_type: record['seat_type'] } : {}),
    usage_percentage: readPercentage(record, 'usage_percentage'),
    usage_reset_at: readNullableTimestamp(record, 'usage_reset_at'),
    has_usage_remaining: record['has_usage_remaining'],
    period_start: readNullableTimestamp(record, 'period_start'),
    period_end: readNullableTimestamp(record, 'period_end'),
    subscription_status: readString(record, 'subscription_status'),
    session_usage_percentage: readPercentage(record, 'session_usage_percentage'),
    session_reset_at: readNullableTimestamp(record, 'session_reset_at'),
    weekly_usage_percentage: readPercentage(record, 'weekly_usage_percentage'),
    weekly_reset_at: readNullableTimestamp(record, 'weekly_reset_at'),
    flagship_weekly_usage_percentage: readPercentage(record, 'flagship_weekly_usage_percentage'),
    flagship_weekly_reset_at: readNullableTimestamp(record, 'flagship_weekly_reset_at'),
    ...(record['credit_balance_cents'] === undefined
      ? {}
      : { credit_balance_cents: readNullableCents(record, 'credit_balance_cents') }),
    ...(record['overage_enabled'] === undefined
      ? {}
      : { overage_enabled: record['overage_enabled'] === true }),
    ...(record['usage_allocation'] === 'provisioned' || record['usage_allocation'] === 'pending'
      ? { usage_allocation: record['usage_allocation'] }
      : {}),
    ...(record['credits'] === undefined || record['credits'] === null
      ? {}
      : { credits: readManagedUsageCredits(record['credits']) }),
    ...(record['prepaid_credits'] === undefined || record['prepaid_credits'] === null
      ? {}
      : { prepaid_credits: readPrepaidCredits(record['prepaid_credits']) }),
    ...readUsageWindows(record['usage_windows']),
    ...readLimitPromotions(record['limit_promotions']),
    ...readProgramStop(record['program_stop']),
  };
}
