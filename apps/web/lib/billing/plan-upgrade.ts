import 'server-only';

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { isUpgrade, TIER_ORDER } from '@/lib/server/stripe-plan-change';

export interface PlanAtCatalogVersion {
  tier: string | null | undefined;
  catalogVersion?: number | null;
}

/**
 * Whether a change of plan carries the usage already spent into the new period,
 * on every payment path (Stripe, App Store, Google Play).
 *
 * The owner chose the plan rank: the new plan ranks strictly higher than a paid
 * one, in the order the upgrade route charges by. A sideways change at renewal
 * resets usage like any other renewal. The carry also moves usage onto the new
 * allowance, so a higher rank with a smaller monthly allowance (Max 15x to
 * Enterprise) is not carried: SubscriptionService.carryCreditsForUpgradePeriod
 * refuses it, and a webhook that asked would fail on every redelivery.
 * Allowances are read at the same catalog versions the carry reads.
 */
export function carriesUsageIntoPlanChange(
  previous: PlanAtCatalogVersion,
  next: PlanAtCatalogVersion,
): boolean {
  const previousTier = previous.tier ?? '';
  const nextTier = next.tier ?? '';
  if (!(previousTier in TIER_ORDER) || !(nextTier in TIER_ORDER)) return false;
  if (!isUpgrade(previousTier, nextTier)) return false;
  const previousBudgetCents = getPlanUsageBudgetCents(
    { tier: previousTier, catalogVersion: previous.catalogVersion },
    'monthly',
  );
  if (previousBudgetCents <= 0) return false;
  const nextBudgetCents = getPlanUsageBudgetCents(
    { tier: nextTier, catalogVersion: next.catalogVersion },
    'monthly',
  );
  return nextBudgetCents >= previousBudgetCents;
}
