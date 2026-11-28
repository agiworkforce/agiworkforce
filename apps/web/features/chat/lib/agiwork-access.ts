import {
  PRODUCT_NAMES,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  billingPlanCapabilityPlanLabels,
  canUseBillingPlanCapability,
  type BillingPlanTier,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';

export const AGIWORK_DESCRIPTION =
  'multi-step tasks with tools, files, and reviewable deliverables';

export function agiWorkNeedsPlan(input: {
  policyReady: boolean;
  granted: boolean;
  tier: BillingPlanTier;
}): boolean {
  return (
    input.policyReady && !input.granted && !canUseBillingPlanCapability(input.tier, 'agi_work')
  );
}

export function agiWorkUpgradeReason(): string {
  return `${PRODUCT_NAMES.work} handles ${AGIWORK_DESCRIPTION}, and is included in ${billingPlanCapabilityPlanLabels('agi_work')}.`;
}

export function agiWorkLowestPlan(): SelfServeIndividualPlanTier | null {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((tier) =>
      canUseBillingPlanCapability(tier, 'agi_work'),
    ) ?? null
  );
}
