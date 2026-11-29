import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  PLAN_BREAKER_DAILY_MAX_SETTING,
  type LegitimateDailySpend,
} from '@/lib/server/plan-spend-breaker';

/**
 * The per-plan daily breaker (0441) refuses any reservation made without its
 * transaction-local bound, so a live test that calls the reservation SQL
 * directly must set it, as `withPlanBreakerAllowance` does for every
 * production reservation. The default is the value production sends for an
 * uncapped plan, for tests whose subject is not the breaker; the breaker's own
 * cases, including the refusal without a bound, live in
 * free-usage-program.live.test.ts.
 */
export async function setPlanBreakerAllowance(
  tx: Pick<DatabaseAdapter, 'query'>,
  dailyMax: LegitimateDailySpend = 'unbounded',
): Promise<void> {
  await tx.query(`select set_config($1, $2, true)`, [
    PLAN_BREAKER_DAILY_MAX_SETTING,
    String(dailyMax),
  ]);
}
