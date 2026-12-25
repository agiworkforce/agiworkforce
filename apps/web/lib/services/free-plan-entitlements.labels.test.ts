import { describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  const renamed = new Map([
    ['max', 'Renamed Max'],
    ['premium', 'Renamed Premium'],
  ]);
  return {
    ...actual,
    getBillingPlanPricing: (tier: Parameters<typeof actual.getBillingPlanPricing>[0]) => {
      const pricing = actual.getBillingPlanPricing(tier);
      const label = renamed.get(String(tier));
      return label ? { ...pricing, label } : pricing;
    },
  };
});

import {
  getCustomRemoteMcpLimitErrorMessage,
  getFileStorageLimitErrorMessage,
  getProjectLimitErrorMessage,
} from './free-plan-entitlements';

describe('plan labels in entitlement messages follow the catalog', () => {
  it('uses the renamed label while the plan id stays the lookup key', () => {
    expect(getProjectLimitErrorMessage('premium')).toBe(
      'Renamed Premium accounts have no Project limit from your plan. This request hit an account-level limit; contact support if it persists.',
    );
  });

  it('renames the plan in the connector and storage messages too', () => {
    expect(getCustomRemoteMcpLimitErrorMessage('max')).toContain('Renamed Max');
    expect(getFileStorageLimitErrorMessage('premium', 1024 ** 3)).toContain('Renamed Premium');
  });

  it('still refuses to name a plan that has no managed allowance', () => {
    expect(getProjectLimitErrorMessage('byok')).toBe(
      'Your current subscription does not allow Managed Cloud Projects. Choose an eligible plan and try again.',
    );
  });
});
