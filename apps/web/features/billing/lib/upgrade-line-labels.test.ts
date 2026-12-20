import { describe, expect, it } from 'vitest';
import { getBillingPlanPricing } from '@agiworkforce/types';
import { describeUpgradeLine } from './upgrade-line-labels';

const plans = { currentPlan: 'basic', targetPlan: 'premium' };

describe('describeUpgradeLine', () => {
  it('names a credit and a charge from the catalog, not from the Stripe product name', () => {
    expect(
      describeUpgradeLine(
        { description: 'Unused time on Starter after 12 Dec', amountCents: -800 },
        plans,
      ),
    ).toBe(`Unused time on ${getBillingPlanPricing('basic').label}`);
    expect(
      describeUpgradeLine(
        { description: '1 x Starter (at $20.00 / month)', amountCents: 2000 },
        plans,
      ),
    ).toBe(`${getBillingPlanPricing('premium').label}, monthly`);
  });

  it('keeps Stripe wording when the plan or sign is unknown', () => {
    expect(
      describeUpgradeLine(
        { description: 'Adjustment', amountCents: -100 },
        { currentPlan: null, targetPlan: 'premium' },
      ),
    ).toBe('Adjustment');
    expect(describeUpgradeLine({ description: 'Zero', amountCents: 0 }, plans)).toBe('Zero');
  });
});
