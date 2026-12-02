import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

const mocks = vi.hoisted(() => ({ bundle: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/entitlement-resolution')>()),
  resolveEntitlementBundle: (...args: unknown[]) => mocks.bundle(...args),
}));

import {
  PLAN_FUNDED,
  creditFundedCostSql,
  planSharePercent,
  readUsageFunding,
} from '../usage-funding';

const DB = {} as DatabaseAdapter;

function bundle(planTier: string | null) {
  return {
    entitled: planTier !== null,
    subscription: planTier ? { plan_tier: planTier, plan_catalog_version: null } : null,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('readUsageFunding', () => {
  it('gives a paid plan a weekly window to state shares against', async () => {
    mocks.bundle.mockResolvedValue(bundle('pro'));
    const funding = await readUsageFunding(DB, 'user_1');
    expect(funding.allCredits).toBe(false);
    expect(funding.weeklyBudgetMicrousd).toBeGreaterThan(0);
  });

  it('treats everything a Free account spends as credits, since it has no plan window', async () => {
    mocks.bundle.mockResolvedValue(bundle(null));
    await expect(readUsageFunding(DB, 'user_1')).resolves.toEqual({
      allCredits: true,
      weeklyBudgetMicrousd: null,
    });
  });

  it('fails closed to plan-funded when the plan cannot be read', async () => {
    mocks.bundle.mockRejectedValue(new Error('down'));
    await expect(readUsageFunding(DB, 'user_1')).resolves.toBe(PLAN_FUNDED);
  });
});

describe('creditFundedCostSql', () => {
  it('counts a cost only where the ledger marks it as paid from credits', () => {
    expect(creditFundedCostSql(PLAN_FUNDED)).toBe(
      'case when is_overage then coalesce(actual_cost_microusd, 0) else 0 end',
    );
    expect(creditFundedCostSql(PLAN_FUNDED, 'r')).toContain('r.is_overage');
  });

  it('counts every cost for an account with no plan window', () => {
    expect(creditFundedCostSql({ allCredits: true, weeklyBudgetMicrousd: null })).toBe(
      'coalesce(actual_cost_microusd, 0)',
    );
  });
});

describe('planSharePercent', () => {
  const funding = { allCredits: false, weeklyBudgetMicrousd: 1_000_000 };

  it('rounds down to a whole percentage, with 0 meaning under 1%', () => {
    expect(planSharePercent(30_000, funding)).toBe(3);
    expect(planSharePercent(39_999, funding)).toBe(3);
    expect(planSharePercent(5_000, funding)).toBe(0);
  });

  it('states no share without a weekly window', () => {
    expect(planSharePercent(30_000, PLAN_FUNDED)).toBeNull();
    expect(planSharePercent(30_000, { allCredits: true, weeklyBudgetMicrousd: null })).toBeNull();
  });
});
