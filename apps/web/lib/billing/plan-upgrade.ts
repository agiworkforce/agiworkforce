import 'server-only';

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { isUpgrade, TIER_ORDER } from '@/lib/server/stripe-plan-change';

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
  catalogVersions: { previous?: number | null; next?: number | null },
): boolean {
  if (!previousPlanTier || !(previousPlanTier in TIER_ORDER) || !(nextPlanTier in TIER_ORDER)) {
    return false;
  }
  const previousBudget = getPlanUsageBudgetCents(
    { tier: previousPlanTier, catalogVersion: catalogVersions.previous },
    'monthly',
  );
  const nextBudget = getPlanUsageBudgetCents(
    { tier: nextPlanTier, catalogVersion: catalogVersions.next },
    'monthly',
  );
  return (
    previousBudget > 0 && nextBudget >= previousBudget && isUpgrade(previousPlanTier, nextPlanTier)
  );
}
