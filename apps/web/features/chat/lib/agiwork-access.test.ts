import {
  BILLING_PLAN_CAPABILITY_TIERS,
  PRODUCT_NAMES,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  billingPlanCapabilityPlanLabels,
  canUseBillingPlanCapability,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import {
  AGIWORK_DESCRIPTION,
  agiWorkLowestPlan,
  agiWorkNeedsPlan,
  agiWorkUpgradeReason,
} from './agiwork-access';

const WORK_TIERS = BILLING_PLAN_CAPABILITY_TIERS.agi_work;
const LOWER_TIERS: BillingPlanTier[] = ['free', 'basic'];

describe('agiWorkNeedsPlan', () => {
  it.each(LOWER_TIERS)('asks for a plan on %s once the billing policy is ready', (tier) => {
    expect(agiWorkNeedsPlan({ policyReady: true, granted: false, tier })).toBe(true);
  });

  it.each(LOWER_TIERS)('waits for the billing policy before asking on %s', (tier) => {
    expect(agiWorkNeedsPlan({ policyReady: false, granted: false, tier })).toBe(false);
  });

  it.each(WORK_TIERS)(
    'never asks for a plan on %s, so a missing grant (no agentic model, workspace off, kill switch) shows no upgrade',
    (tier) => {
      expect(agiWorkNeedsPlan({ policyReady: true, granted: false, tier })).toBe(false);
    },
  );

  it.each([...LOWER_TIERS, ...WORK_TIERS])('does not ask when Work is granted on %s', (tier) => {
    expect(agiWorkNeedsPlan({ policyReady: true, granted: true, tier })).toBe(false);
  });
});

describe('agiWorkUpgradeReason', () => {
  it('is one sentence saying what Work does and which plans include it', () => {
    const reason = agiWorkUpgradeReason();

    expect(reason).toBe(
      `${PRODUCT_NAMES.work} handles ${AGIWORK_DESCRIPTION}, and is included in ${billingPlanCapabilityPlanLabels('agi_work')}.`,
    );
    expect(reason.match(/\./g)).toHaveLength(1);
    expect(reason).toContain('Premium');
    expect(reason).not.toContain('Free');
  });
});

describe('agiWorkLowestPlan', () => {
  it('is the first self-serve plan that includes Work, and no earlier plan does', () => {
    const lowest = agiWorkLowestPlan();

    expect(lowest).not.toBeNull();
    expect(canUseBillingPlanCapability(lowest, 'agi_work')).toBe(true);
    const earlier = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.slice(
      0,
      SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(lowest!),
    );
    expect(earlier.length).toBeGreaterThan(0);
    for (const tier of earlier) expect(canUseBillingPlanCapability(tier, 'agi_work')).toBe(false);
  });
});
