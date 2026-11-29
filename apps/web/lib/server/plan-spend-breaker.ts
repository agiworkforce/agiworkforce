import 'server-only';

import {
  getPlanUsageBudgetMicrousd,
  isPlanUsageUncapped,
  type ManagedUsageCapMicrousd,
  type VersionedPlanTier,
} from '@/lib/server/managed-usage-policy';

/**
 * The per-plan daily spend breaker (0441) trips only when a plan's accounts
 * together spend more in a day than their allowances could legitimately
 * produce, which means metering or accounting is leaking, never that
 * customers used what they bought. Its ceiling is computed in the admission
 * hook from this value: the most one account may legitimately spend in a
 * day, from the catalog caps the reservation is held against. The weekly cap
 * bounds it (a rolling week can be spent in one day), as do the 5-hour cap
 * turned over through a day and the billing-period budget.
 *
 * The hook signature is fixed (0429), so the value travels as a
 * transaction-local setting set in the same statement as the reservation.
 */
export const PLAN_BREAKER_DAILY_MAX_SETTING = 'agi.breaker_user_daily_max_microusd';

const FIVE_HOUR_WINDOWS_PER_DAY = 24 / 5;

export type LegitimateDailySpend = number | 'unbounded';

export function legitimateDailySpendMicrousd(
  allowance: VersionedPlanTier,
  caps: { session: ManagedUsageCapMicrousd; weekly: ManagedUsageCapMicrousd },
): LegitimateDailySpend {
  // An uncapped (contract) plan is bounded by its organization spend cap,
  // not by this breaker.
  if (isPlanUsageUncapped(allowance)) return 'unbounded';
  const bounds: number[] = [];
  const budget = getPlanUsageBudgetMicrousd(allowance);
  if (budget > 0) bounds.push(budget);
  if (caps.weekly !== null) bounds.push(caps.weekly);
  if (caps.session !== null) bounds.push(Math.ceil(caps.session * FIVE_HOUR_WINDOWS_PER_DAY));
  return bounds.length === 0 ? 0 : Math.max(0, Math.min(...bounds));
}

/**
 * Wraps one reservation statement (`select * from public.<fn>($1::text, ...)`)
 * so the breaker's per-account bound is set, transaction-local, before the
 * function runs: the function's first argument is made to depend on the
 * setting, so Postgres must evaluate the setting first. The bound is written
 * as a literal, never taken from input: it is a whole number this module
 * computed, or 'unbounded', so the statement's parameters stay as they were.
 */
export function withPlanBreakerAllowance(
  sql: string,
  params: readonly unknown[],
  dailyMax: LegitimateDailySpend,
): { sql: string; params: unknown[] } {
  const first = '$1::text';
  if (!sql.includes(first)) {
    throw new Error('A breaker-bound reservation statement must take the user id as $1::text');
  }
  const literal =
    dailyMax === 'unbounded'
      ? 'unbounded'
      : Number.isSafeInteger(dailyMax) && dailyMax >= 0
        ? String(dailyMax)
        : '0';
  const dependent = sql.replace(
    first,
    '(case when breaker_bound.applied is not null then $1 end)::text',
  );
  return {
    sql: `select reserved.*
            from (select set_config('${PLAN_BREAKER_DAILY_MAX_SETTING}', '${literal}', true) as applied) breaker_bound
            cross join lateral (${dependent}) reserved`,
    params: [...params],
  };
}
