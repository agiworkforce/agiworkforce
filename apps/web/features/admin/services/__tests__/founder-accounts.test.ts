import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => db, getStripeWebhookDb: vi.fn() }));
const promotions = vi.hoisted(() => ({
  listUsageLimitPromotions: vi.fn(),
  applyUsageLimitReset: vi.fn(),
  readAccountLimitCaps: vi.fn(),
}));
vi.mock('@/lib/services/usage-limit-promotion-service', () => promotions);

import { grantOperatorBankedResets, applyBankedResetForAccount } from '../founder-accounts';

const RESET_PROMOTION = {
  id: 'goodwill',
  kind: 'limit_reset',
  description: 'Goodwill resets',
  plans: ['free', 'plus'],
  resetValidDays: 30,
};

beforeEach(() => {
  vi.clearAllMocks();
  promotions.listUsageLimitPromotions.mockResolvedValue([RESET_PROMOTION]);
});

describe('grantOperatorBankedResets', () => {
  it('banks the resets under the promotion with its validity and a reference of its own', async () => {
    db.query
      .mockResolvedValueOnce([{ id: 'user_1' }])
      .mockResolvedValueOnce([{ id: 'g1' }, { id: 'g2' }]);
    const nowMs = Date.parse('2026-11-30T00:00:00Z');

    const result = await grantOperatorBankedResets({
      userId: 'user_1',
      promotionId: 'goodwill',
      count: 2,
      nowMs,
    });

    expect(result.granted).toBe(2);
    expect(result.expiresAt).toBe('2026-12-30T00:00:00.000Z');
    const [sql, values] = db.query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(/insert into public\.usage_limit_promotion_grants/);
    expect(values[0]).toBe('goodwill');
    expect(values[1]).toBe('user_1');
    expect(String(values[2])).toMatch(/^operator-/);
    expect(values[3]).toBe(2);
  });

  it('refuses more than ten resets in one grant', async () => {
    await expect(
      grantOperatorBankedResets({ userId: 'user_1', promotionId: 'goodwill', count: 11 }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('refuses a promotion that is not an enabled reset promotion', async () => {
    promotions.listUsageLimitPromotions.mockResolvedValue([
      { ...RESET_PROMOTION, kind: 'limit_uplift' },
    ]);
    await expect(
      grantOperatorBankedResets({ userId: 'user_1', promotionId: 'goodwill', count: 1 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('answers not found for an account that does not exist', async () => {
    db.query.mockResolvedValueOnce([]);
    await expect(
      grantOperatorBankedResets({ userId: 'nobody', promotionId: 'goodwill', count: 1 }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('applyBankedResetForAccount', () => {
  it('applies a reset under the account own plan and caps with an operator key', async () => {
    const caps = { session: 10, weekly: 100, flagshipWeekly: null };
    promotions.readAccountLimitCaps.mockResolvedValue({ planTier: 'plus', caps });
    promotions.applyUsageLimitReset.mockResolvedValue({
      status: 'refused',
      reason: 'not_near_limit',
    });

    await expect(applyBankedResetForAccount('user_1')).resolves.toEqual({
      status: 'refused',
      reason: 'not_near_limit',
    });
    const [, input] = promotions.applyUsageLimitReset.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
    ];
    expect(input).toMatchObject({ userId: 'user_1', planTier: 'plus', caps, grantId: null });
    expect(String(input['applyKey'])).toMatch(/^operator:/);
  });
});
