import 'server-only';

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { isUpgrade, TIER_ORDER } from '@/lib/server/stripe-plan-change';

export interface UsageCarryCatalogVersions {
  previous?: number | null;
  next?: number | null;
}

/**
 * Whether a change of plan carries the usage already spent into the new period.
 * One rule for the Stripe webhook and both store paths: the new plan ranks
 * strictly higher than a paid one and its allowance is at least the old one,
 * compared at the catalog versions the carry itself uses. Rank alone is not
 * enough: Enterprise ranks above Ultra with a smaller allowance, and carrying
 * usage onto a smaller allowance throws, failing the event on every redelivery.
 * A tier the order does not rank is never an upgrade.
 */
export function carriesUsageIntoUpgrade(
  previousPlanTier: string | null | undefined,
  nextPlanTier: string,
  catalogVersions: UsageCarryCatalogVersions,
): boolean {
  if (!previousPlanTier || !(previousPlanTier in TIER_ORDER) || !(nextPlanTier in TIER_ORDER)) {
    return false;
  }
  return (
    usageCarryFitsAllowance(previousPlanTier, nextPlanTier, catalogVersions) &&
    isUpgrade(previousPlanTier, nextPlanTier)
  );
}

/**
 * Whether SubscriptionService.carryCreditsForUpgradePeriod accepts moving the
 * usage spent on the previous plan onto the next one: a paid previous plan and
 * a next monthly allowance at least as large. A checkout that replaces an
 * unlinked entitlement asks this without the rank, so it must pass exactly the
 * catalog versions it then hands the carry: a version sold with a smaller
 * allowance would otherwise pass here and fail the carry on every redelivery.
 */
export function usageCarryFitsAllowance(
  previousPlanTier: string,
  nextPlanTier: string,
  catalogVersions: UsageCarryCatalogVersions,
): boolean {
  const previousBudget = getPlanUsageBudgetCents(
    { tier: previousPlanTier, catalogVersion: catalogVersions.previous },
    'monthly',
  );
  if (previousBudget <= 0) return false;
  const nextBudget = getPlanUsageBudgetCents(
    { tier: nextPlanTier, catalogVersion: catalogVersions.next },
    'monthly',
  );
  return nextBudget >= previousBudget;
}
