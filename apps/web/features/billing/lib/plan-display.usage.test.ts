import { getBillingPlanPricing, managedUsageMultiplier } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { summarizePlanChange } from './plan-display';

describe('plan change usage (owner decision 2026-12-02)', () => {
  it('compares the plans as a multiple of usage, never in credits', () => {
    const multiple = managedUsageMultiplier('max', 'pro');
    const summary = summarizePlanChange('max', 'pro');

    if (multiple !== null && multiple > 1) {
      expect(summary.usage).toEqual([
        {
          label: 'Usage',
          from: `${multiple}x ${getBillingPlanPricing('pro').label}`,
          to: getBillingPlanPricing('pro').label,
        },
      ]);
    } else {
      expect(summary.usage).toEqual([]);
    }
    expect(JSON.stringify(summary)).not.toMatch(/credit/i);
  });
});
