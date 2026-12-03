import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { getPlanWeeklyUsagePaidBudgetMicrousd } from '@/lib/server/managed-usage-policy';
import {
  resolveEntitlementBundle,
  usageAllowanceSubject,
} from '@/lib/services/entitlement-resolution';

/**
 * Who paid for a settled request, so a client is told a credit amount only for
 * spending that bought or given credits funded (owner decision 2026-12-02: a
 * plan's allowance is never stated in credits, and a plan's spending in credits
 * would state it).
 *
 * `managed_usage_requests.is_overage` is the ledger's marker: admission sets it
 * whenever bought or given credits cover a request instead of the plan, which
 * includes an account with no plan allowance (0429). The marker alone decides;
 * the plan the account holds today never does, because a lapsed or changed plan
 * says nothing of who paid for earlier requests.
 */
export function creditFundedCostSql(alias = ''): string {
  const prefix = alias ? `${alias}.` : '';
  return `case when ${prefix}is_overage then coalesce(${prefix}actual_cost_microusd, 0) else 0 end`;
}

/**
 * The plan's weekly window in microUSD, the base of a share; null when the
 * plan has none or it cannot be read, in which case no share is stated.
 */
export async function readPlanWeeklyBudgetMicrousd(
  db: DatabaseAdapter,
  userId: string,
): Promise<number | null> {
  try {
    const subject = usageAllowanceSubject(await resolveEntitlementBundle(db, userId));
    const weekly = getPlanWeeklyUsagePaidBudgetMicrousd(subject);
    return weekly > 0 ? weekly : null;
  } catch (error) {
    logger.warn({ error, userId }, 'The plan window behind a usage share could not be read');
    return null;
  }
}

/**
 * A plan-funded cost as a whole percentage of the plan's weekly window, 0 for
 * less than a percent; null when there is no window to compare with.
 */
export function planSharePercent(
  planMicrousd: number,
  weeklyBudgetMicrousd: number | null,
): number | null {
  if (
    weeklyBudgetMicrousd === null ||
    weeklyBudgetMicrousd <= 0 ||
    !Number.isFinite(planMicrousd) ||
    planMicrousd < 0
  ) {
    return null;
  }
  return Math.floor((planMicrousd / weeklyBudgetMicrousd) * 100);
}
