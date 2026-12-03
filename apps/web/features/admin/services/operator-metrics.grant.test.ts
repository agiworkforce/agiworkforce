import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  grantLot: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.query, execute: mocks.execute }),
  getStripeWebhookDb: vi.fn(),
}));

vi.mock('@/lib/services/bonus-credit-service', async (importOriginal) => ({
  ...(await importOriginal<BonusCreditServiceModule>()),
  grantBonusCredits: mocks.grantLot,
  bonusCreditExpiry: (at: Date) => new Date(at.getTime() + 30 * 86_400_000),
}));

import { grantBonusCredits } from './operator-metrics';

type BonusCreditServiceModule = typeof import('@/lib/services/bonus-credit-service');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue([{ id: 'acct_1' }]);
  mocks.grantLot.mockResolvedValue('grant_1');
});

describe('goodwill grant amount', () => {
  it('records exactly 5 credits when 5 are given', async () => {
    const result = await grantBonusCredits('user_1', 25_000, 'operator_1');
    expect(result.credits).toBe(5);
    expect(mocks.grantLot.mock.calls[0]?.[1]).toMatchObject({ credits: 5 });
  });

  it('records exactly half a credit when half is given', async () => {
    const result = await grantBonusCredits('user_1', 2_500, 'operator_1');
    expect(result.credits).toBe(0.5);
    expect(mocks.grantLot.mock.calls[0]?.[1]).toMatchObject({ credits: 0.5 });
  });

  it('refuses a fractional micro-dollar amount instead of rounding it', async () => {
    await expect(grantBonusCredits('user_1', 2_500.5, 'operator_1')).rejects.toThrow();
    expect(mocks.grantLot).not.toHaveBeenCalled();
  });
});
