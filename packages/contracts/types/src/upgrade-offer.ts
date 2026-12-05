import {
  canUseBillingPlanCapability,
  getNextUpgradeTier,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  type BillingPlanCapability,
  type ManagedQuotaBlockPresentation,
  type SelfServeIndividualPlanTier,
  type SelfServePaidPlanTier,
} from './billing-catalog';

const UPGRADE_OFFER_SIZE = 2;
const ENTRY_PLAN = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

/**
 * The paid plans a general Upgrade offers: the two above the account's plan.
 * The entry plan is never offered to an account below it, because Free is more
 * generous than it until the plan numbers are revised (D-2026-12-02-05), so
 * Free and Basic see the same two plans. A capability-gated offer passes the
 * lowest plan that has the blocked feature as `target`, and the offer starts
 * there instead.
 */
export function upgradeOfferTiers(
  plan: string | null | undefined,
  target: SelfServePaidPlanTier | null = null,
): SelfServePaidPlanTier[] {
  const next = getNextUpgradeTier(plan);
  const first = target ?? (next === ENTRY_PLAN ? getNextUpgradeTier(ENTRY_PLAN) : next);
  if (!first) return [];
  const ladder: readonly SelfServePaidPlanTier[] = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER;
  const start = ladder.indexOf(first);
  return start < 0 ? [first] : ladder.slice(start, start + UPGRADE_OFFER_SIZE);
}

/** The plan a general Upgrade names when it names one plan. */
export function upgradeOfferTier(plan: string | null | undefined): SelfServePaidPlanTier | null {
  return upgradeOfferTiers(plan)[0] ?? null;
}

/** The lowest self-serve plan that has a capability: what a gated Upgrade names. */
export function capabilityUpgradeTier(
  capability: BillingPlanCapability,
): SelfServeIndividualPlanTier | null {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((tier) =>
      canUseBillingPlanCapability(tier, capability),
    ) ?? null
  );
}

/**
 * The plan a quota refusal's Upgrade names. Running out of usage is a general
 * offer. A model or feature the plan lacks is capability-gated, and its code
 * does not say which plan has it, so it names the next plan up, the lowest
 * that can.
 */
export function quotaUpgradeTier(
  plan: string | null | undefined,
  block: Pick<ManagedQuotaBlockPresentation, 'feature'>,
): SelfServePaidPlanTier | null {
  return block.feature === 'model_access' || block.feature === 'paid_capability'
    ? getNextUpgradeTier(plan)
    : upgradeOfferTier(plan);
}
