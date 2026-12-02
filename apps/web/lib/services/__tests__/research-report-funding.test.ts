import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';

const mocks = vi.hoisted(() => ({ funding: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/usage-funding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/usage-funding')>()),
  readUsageFunding: (...args: unknown[]) => mocks.funding(...args),
}));

import { withFundedResearchCost } from '../research-report-funding';

const PLAN = { allCredits: false, weeklyBudgetMicrousd: 1_000_000 };

function report(requestId: string, settledCostMicrousd?: number): PersistedResearchReport {
  return {
    requestId,
    ...(settledCostMicrousd === undefined ? {} : { settledCostMicrousd }),
  } as unknown as PersistedResearchReport;
}

function db(paidByCredits: string[] | Error) {
  const query = vi.fn(async () => {
    if (paidByCredits instanceof Error) throw paidByCredits;
    return paidByCredits.map((idempotency_key) => ({ idempotency_key }));
  });
  return { adapter: { query } as unknown as DatabaseAdapter, query };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.funding.mockResolvedValue(PLAN);
});

describe('withFundedResearchCost', () => {
  it('keeps the cost of a run credits paid for and turns a plan run into a share of its week', async () => {
    const h = db(['paid']);
    const [paid, plan] = await withFundedResearchCost(h.adapter, 'u1', [
      report('paid', 250_000),
      report('plan', 80_000),
    ]);

    expect(paid?.settledCostMicrousd).toBe(250_000);
    expect(paid?.planSharePercent).toBeUndefined();
    expect(plan?.settledCostMicrousd).toBeUndefined();
    expect(plan?.planSharePercent).toBe(8);
  });

  it('withholds every figure when the payer cannot be read', async () => {
    const h = db(new Error('down'));
    const [plan] = await withFundedResearchCost(h.adapter, 'u1', [report('r', 80_000)]);

    expect(plan?.settledCostMicrousd).toBeUndefined();
    expect(plan?.planSharePercent).toBe(8);
  });

  it('keeps every cost for an account with no plan window, and reads nothing for an unpriced run', async () => {
    mocks.funding.mockResolvedValue({ allCredits: true, weeklyBudgetMicrousd: null });
    const h = db([]);
    const [kept] = await withFundedResearchCost(h.adapter, 'u1', [report('r', 80_000)]);
    expect(kept?.settledCostMicrousd).toBe(80_000);
    expect(h.query).not.toHaveBeenCalled();

    mocks.funding.mockClear();
    await withFundedResearchCost(h.adapter, 'u1', [report('unpriced')]);
    expect(mocks.funding).not.toHaveBeenCalled();
  });
});
