import { describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    BILLING_PLAN_PRICING: {
      ...actual.BILLING_PLAN_PRICING,
      max: { ...actual.BILLING_PLAN_PRICING.max, label: 'Renamed Max' },
      premium: { ...actual.BILLING_PLAN_PRICING.premium, label: 'Renamed Premium' },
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
