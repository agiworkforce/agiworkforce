import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

const mocks = vi.hoisted(() => ({ bundle: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: (...args: unknown[]) => mocks.bundle(...args),
}));

import {
  creditFundedCostSql,
  planSharePercent,
  readPlanWeeklyBudgetMicrousd,
} from '../usage-funding';

const DB = {} as DatabaseAdapter;

function bundle(planTier: string | null) {
  return {
    entitled: planTier !== null,
    subscription: planTier ? { plan_tier: planTier, plan_catalog_version: null } : null,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('readPlanWeeklyBudgetMicrousd', () => {
  it('gives a paid plan a weekly window to state shares against', async () => {
    mocks.bundle.mockResolvedValue(bundle('premium'));
    expect(await readPlanWeeklyBudgetMicrousd(DB, 'user_1')).toBeGreaterThan(0);
  });

  it('gives an account with no plan window nothing to state a share against', async () => {
    mocks.bundle.mockResolvedValue(bundle(null));
    await expect(readPlanWeeklyBudgetMicrousd(DB, 'user_1')).resolves.toBeNull();
  });

  it('states no share when the plan cannot be read', async () => {
    mocks.bundle.mockRejectedValue(new Error('down'));
    await expect(readPlanWeeklyBudgetMicrousd(DB, 'user_1')).resolves.toBeNull();
  });
});

describe('creditFundedCostSql', () => {
  it('counts a cost only where the ledger marks it as paid from credits, whatever plan is held now', () => {
    expect(creditFundedCostSql()).toBe(
      'case when is_overage then coalesce(actual_cost_microusd, 0) else 0 end',
    );
    expect(creditFundedCostSql('r')).toContain('r.is_overage');
  });
});

describe('planSharePercent', () => {
  it('rounds down to a whole percentage, with 0 meaning under 1%', () => {
    expect(planSharePercent(30_000, 1_000_000)).toBe(3);
    expect(planSharePercent(39_999, 1_000_000)).toBe(3);
    expect(planSharePercent(5_000, 1_000_000)).toBe(0);
  });

  it('states no share without a weekly window', () => {
    expect(planSharePercent(30_000, null)).toBeNull();
    expect(planSharePercent(30_000, 0)).toBeNull();
  });
});
