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

const plans = vi.hoisted(() => ({ readAccountPlans: vi.fn() }));
vi.mock('../account-plans', () => plans);

import {
  ACCOUNT_LEDGER_LIMIT,
  applyBankedResetForAccount,
  grantOperatorBankedResets,
  lookupFounderAccount,
} from '../founder-accounts';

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
  plans.readAccountPlans.mockResolvedValue(
    new Map([['user_1', { tier: 'team', seat: { workspaceName: 'Acme' } }]]),
  );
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

describe('the account credit ledger', () => {
  const PROFILE = {
    id: 'user_1',
    email: 'ada@example.com',
    display_name: 'Ada',
    account_status: 'active',
    created_at: '2026-11-01T00:00:00.000Z',
    plan_tier: 'plus',
    subscription_status: 'active',
    credits_allocated_microusd: '10000000',
    credits_used_microusd: '4000000',
    period_end: '2026-12-01T00:00:00.000Z',
  };

  function answerLookup(ledgerRows: unknown[]) {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from public.profiles p')) return [PROFILE];
      if (sql.includes('from public.credit_transactions')) return ledgerRows;
      if (sql.includes('from public.feedback')) return [{ feedback: 0, open_tickets: 0 }];
      return [];
    });
  }

  it('carries the plan the account is served as beside the subscription of its own', async () => {
    answerLookup([]);
    await expect(lookupFounderAccount('user_1')).resolves.toMatchObject({
      plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
      planTier: 'plus',
      subscriptionStatus: 'active',
    });
    expect(plans.readAccountPlans).toHaveBeenCalledWith(db, ['user_1']);
  });

  it('reads the ledger newest first, with a stable tie-break, and never more than the bound', async () => {
    answerLookup([]);
    await lookupFounderAccount('user_1');
    const call = db.query.mock.calls.find(([sql]) =>
      String(sql).includes('from public.credit_transactions'),
    ) as [string, unknown[]];
    expect(call[0]).toMatch(/order by created_at desc, id desc/);
    expect(call[0]).not.toMatch(/select \*/);
    expect(call[1]).toEqual(['user_1', ACCOUNT_LEDGER_LIMIT]);
    expect(ACCOUNT_LEDGER_LIMIT).toBe(50);
  });

  it('returns each row by id with its signed amount and machine reason, and nothing else', async () => {
    answerLookup([
      {
        id: 'tx_2',
        transaction_type: 'bonus',
        amount_microusd: '100000',
        description: 'Goodwill',
        source: null,
        created_at: '2026-11-21T00:00:00.000Z',
      },
      {
        id: 'tx_1',
        transaction_type: 'deduction',
        amount_microusd: '-50000',
        description: null,
        source: 'x'.repeat(200),
        created_at: '2026-11-20T00:00:00.000Z',
      },
    ]);
    const account = await lookupFounderAccount('user_1');
    expect(account?.ledger.map((entry) => entry.id)).toEqual(['tx_2', 'tx_1']);
    expect(account?.ledger[1]).toMatchObject({ type: 'deduction', credits: -10 });
    expect(account?.ledger[1]?.source).toHaveLength(80);
    expect(Object.keys(account?.ledger[0] ?? {}).sort()).toEqual(
      ['at', 'credits', 'description', 'id', 'source', 'type'].sort(),
    );
  });
});

describe('writes on a handed-in database handle', () => {
  it('banks resets on the handle it is given, not the shared one', async () => {
    const handle = { query: vi.fn(), execute: vi.fn() };
    handle.query.mockResolvedValueOnce([{ id: 'user_1' }]).mockResolvedValueOnce([{ id: 'g1' }]);
    await grantOperatorBankedResets(
      { userId: 'user_1', promotionId: 'goodwill', count: 1 },
      handle as never,
    );
    expect(handle.query).toHaveBeenCalledTimes(2);
    expect(db.query).not.toHaveBeenCalled();
  });
});
