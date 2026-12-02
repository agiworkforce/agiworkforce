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
 * `managed_usage_requests.is_overage` is the ledger's marker: true when
 * admission covered the request from purchased headroom instead of the plan
 * windows (0281). A plan with no paid weekly window, Free, has nothing else to
 * spend, so everything it spends here is credits.
 */
export interface UsageFunding {
  /** The account has no plan window: every settled request was paid in credits. */
  allCredits: boolean;
  /** The plan's weekly window in microUSD, the base of a share; null when it has none. */
  weeklyBudgetMicrousd: number | null;
}

/** Nothing known: no figure is sent in credits and no share is computed. */
export const PLAN_FUNDED: UsageFunding = { allCredits: false, weeklyBudgetMicrousd: null };

export async function readUsageFunding(db: DatabaseAdapter, userId: string): Promise<UsageFunding> {
  try {
    const subject = usageAllowanceSubject(await resolveEntitlementBundle(db, userId));
    const weekly = getPlanWeeklyUsagePaidBudgetMicrousd(subject);
    return weekly > 0
      ? { allCredits: false, weeklyBudgetMicrousd: weekly }
      : { allCredits: true, weeklyBudgetMicrousd: null };
  } catch (error) {
    logger.warn(
      { error, userId },
      'The plan funding a usage figure could not be read; no credits are sent for it',
    );
    return PLAN_FUNDED;
  }
}

/** The settled cost column counted only where credits paid for it. */
export function creditFundedCostSql(funding: UsageFunding, alias = ''): string {
  const prefix = alias ? `${alias}.` : '';
  return funding.allCredits
    ? `coalesce(${prefix}actual_cost_microusd, 0)`
    : `case when ${prefix}is_overage then coalesce(${prefix}actual_cost_microusd, 0) else 0 end`;
}

/**
 * A plan-funded cost as a whole percentage of the plan's weekly window, 0 for
 * less than a percent; null when the plan has no weekly window to compare with.
 */
export function planSharePercent(planMicrousd: number, funding: UsageFunding): number | null {
  const budget = funding.weeklyBudgetMicrousd;
  if (budget === null || budget <= 0 || !Number.isFinite(planMicrousd) || planMicrousd < 0) {
    return null;
  }
  return Math.floor((planMicrousd / budget) * 100);
}
