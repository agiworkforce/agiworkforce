import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CREDITS_PER_CENT,
  MANAGED_USAGE_LIMITS,
  getPlanCreditAllowance,
} from '@agiworkforce/types';

const mockGetOrCreateAccount = vi.fn();
const mockResetForPeriod = vi.fn();
const mockCarryUsageIntoUpgradedPeriod = vi.fn();

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(),
}));

vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: vi.fn(),
}));

const scopedQuery = vi.fn();
const scopedDb = { query: scopedQuery, execute: vi.fn(), transaction: vi.fn() } as never;

vi.mock('@/lib/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('./credit-service', () => ({
  CreditService: {
    getOrCreateAccount: (...args: unknown[]) => mockGetOrCreateAccount(...args),
    resetForPeriod: (...args: unknown[]) => mockResetForPeriod(...args),
    carryUsageIntoUpgradedPeriod: (...args: unknown[]) => mockCarryUsageIntoUpgradedPeriod(...args),
  },
}));

import { resolveManagedUsagePeriod } from '@/lib/server/managed-usage-period';
import {
  MICROUSD_PER_LEDGER_CENT,
  getPlanUsageBudgetMicrousd,
} from '@/lib/server/managed-usage-policy';
import { SubscriptionService } from './subscription-service';

describe('SubscriptionService managed usage periods', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-25T00:00:00.000Z'));
    mockGetOrCreateAccount.mockReset().mockResolvedValue('account-id');
    mockResetForPeriod.mockReset().mockResolvedValue('account-id');
    mockCarryUsageIntoUpgradedPeriod.mockReset().mockResolvedValue('account-id');
    scopedQuery.mockReset().mockResolvedValue([{ plan_catalog_version: 1 }]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allocates only the current monthly allowance window for annual billing', async () => {
    await SubscriptionService.allocateCreditsForPeriod(
      'user-1',
      'subscription-1',
      'premium',
      new Date('2026-01-18T12:00:00.000Z'),
      new Date('2027-01-18T12:00:00.000Z'),
      { db: scopedDb },
    );

    expect(mockGetOrCreateAccount).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      1_000,
      scopedDb,
      1,
    );
    expect(scopedQuery).toHaveBeenCalledWith(
      expect.stringContaining('select plan_catalog_version'),
      ['subscription-1', 'user-1'],
    );
  });

  it('keeps a subscriber on the catalog version the caller already knows without reading it', async () => {
    await SubscriptionService.allocateCreditsForPeriod(
      'user-1',
      'subscription-1',
      'premium',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      { db: scopedDb, catalogVersion: 1 },
    );

    expect(scopedQuery).not.toHaveBeenCalled();
    expect(mockGetOrCreateAccount).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      1_000,
      scopedDb,
      1,
    );
  });

  it('opens the month at the Premium seat of a payer whose workspace someone else now owns', async () => {
    scopedQuery.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('from subscriptions')) {
        return [{ plan_catalog_version: null, stripe_subscription_id: 'sub_team' }];
      }
      // Owned by another person, so only the subscription finds the payer's seat.
      return params[1] === 'sub_team'
        ? [
            {
              seat_type: 'premium',
              premium_paid_through: null,
              licensed_premium_seats: 1,
              premium_seat_rank: 1,
            },
          ]
        : [];
    });
    const premiumCents =
      getPlanUsageBudgetMicrousd({ tier: 'team_premium', catalogVersion: null }) /
      MICROUSD_PER_LEDGER_CENT;
    const period = [
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
    ] as const;

    await SubscriptionService.allocateCreditsForPeriod(
      'payer',
      'subscription-1',
      'team',
      ...period,
      { db: scopedDb, catalogVersion: null },
    );
    await SubscriptionService.resetCreditsForNewPeriod(
      'payer',
      'subscription-1',
      'team',
      ...period,
      { db: scopedDb, catalogVersion: null },
    );

    expect(mockGetOrCreateAccount.mock.calls.at(-1)?.[4]).toBe(premiumCents);
    expect(mockResetForPeriod.mock.calls.at(-1)?.[4]).toBe(premiumCents);
  });

  it('allocates every subscriber the catalog budget of their plan, in ledger cents', async () => {
    await SubscriptionService.allocateCreditsForPeriod(
      'user-1',
      'subscription-1',
      'premium',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      { db: scopedDb, catalogVersion: 1 },
    );

    expect(mockGetOrCreateAccount).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      getPlanCreditAllowance('premium', 1).monthly / CREDITS_PER_CENT,
      scopedDb,
      1,
    );
  });

  it('resets only the current monthly allowance window for annual billing', async () => {
    await SubscriptionService.resetCreditsForNewPeriod(
      'user-1',
      'subscription-1',
      'premium',
      new Date('2026-01-18T12:00:00.000Z'),
      new Date('2027-01-18T12:00:00.000Z'),
      { db: scopedDb },
    );

    expect(mockResetForPeriod).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      1_000,
      scopedDb,
      1,
    );
  });

  it('carries upgrade usage into the current monthly target window', async () => {
    await SubscriptionService.carryCreditsForUpgradePeriod(
      'user-1',
      'subscription-1',
      'premium',
      'max',
      new Date('2026-01-18T12:00:00.000Z'),
      new Date('2027-01-18T12:00:00.000Z'),
      scopedDb,
      { previous: 1, next: 1 },
    );

    expect(mockCarryUsageIntoUpgradedPeriod).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      4_000,
      scopedDb,
      1,
    );
  });
});

function grantedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'subscription-1',
    user_id: 'user-1',
    plan_tier: 'premium',
    status: 'active',
    current_period_start: '2026-06-18T12:00:00.000Z',
    current_period_end: '2026-07-18T12:00:00.000Z',
    cancel_at_period_end: false,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    stripe_price_id: null,
    apple_original_transaction_id: null,
    google_purchase_token: null,
    plan_catalog_version: 1,
    ...overrides,
  };
}

function dbReturning(row: Record<string, unknown>) {
  return { query: vi.fn(async () => [row]), execute: vi.fn(), transaction: vi.fn() } as never;
}

async function readPeriod(overrides: Record<string, unknown>) {
  const subscription = await SubscriptionService.getSubscription(
    dbReturning(grantedRow(overrides)),
    'user-1',
  );
  return {
    start: subscription?.current_period_start.toISOString(),
    end: subscription?.current_period_end.toISOString(),
    status: subscription?.status,
  };
}

describe('SubscriptionService period of a plan granted by hand', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-25T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rolls an active grant whose stored period has ended into the current month', async () => {
    expect(await readPeriod({})).toEqual({
      start: '2026-07-18T12:00:00.000Z',
      end: '2026-08-18T12:00:00.000Z',
      status: 'active',
    });
  });

  it('rolls a grant that lapsed several months ago', async () => {
    expect(
      await readPeriod({
        current_period_start: '2026-01-10T00:00:00.000Z',
        current_period_end: '2026-02-10T00:00:00.000Z',
      }),
    ).toMatchObject({ start: '2026-07-10T00:00:00.000Z', end: '2026-08-10T00:00:00.000Z' });
  });

  it('keeps the grant day across short months for a grant made on the 31st', async () => {
    expect(
      await readPeriod({
        current_period_start: '2026-05-31T00:00:00.000Z',
        current_period_end: '2026-06-30T00:00:00.000Z',
      }),
    ).toMatchObject({ start: '2026-06-30T00:00:00.000Z', end: '2026-07-31T00:00:00.000Z' });
  });

  it('keeps the stored dates while the stored period still covers now', async () => {
    expect(
      await readPeriod({
        current_period_start: '2026-07-10T00:00:00.000Z',
        current_period_end: '2026-08-12T00:00:00.000Z',
      }),
    ).toMatchObject({ start: '2026-07-10T00:00:00.000Z', end: '2026-08-12T00:00:00.000Z' });
  });

  it('gives a grant with no dates a finite month the usage ledger accepts', async () => {
    const subscription = await SubscriptionService.getSubscription(
      dbReturning(grantedRow({ current_period_start: null, current_period_end: null })),
      'user-1',
    );
    expect(subscription?.current_period_start.toISOString()).toBe('2026-07-01T00:00:00.000Z');
    expect(subscription?.current_period_end.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(() =>
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: subscription!.current_period_start,
        subscriptionPeriodEnd: subscription!.current_period_end,
      }),
    ).not.toThrow();
  });

  it('gives a grant that has only an end date a month from the calendar', async () => {
    expect(
      await readPeriod({
        current_period_start: null,
        current_period_end: '2026-07-18T12:00:00.000Z',
      }),
    ).toMatchObject({ start: '2026-07-01T00:00:00.000Z', end: '2026-08-01T00:00:00.000Z' });
  });

  it('allocates the rolled month, so the same account serves every request in it', async () => {
    const subscription = await SubscriptionService.getSubscription(
      dbReturning(grantedRow()),
      'user-1',
    );
    await SubscriptionService.allocateCreditsForPeriod(
      'user-1',
      subscription!.id,
      subscription!.plan_tier,
      subscription!.current_period_start,
      subscription!.current_period_end,
      { db: scopedDb, catalogVersion: 1 },
    );
    expect(mockGetOrCreateAccount).toHaveBeenCalledWith(
      'user-1',
      'subscription-1',
      new Date('2026-07-18T12:00:00.000Z'),
      new Date('2026-08-18T12:00:00.000Z'),
      1_000,
      scopedDb,
      1,
    );
  });

  it.each([
    ['a plan set to end', { cancel_at_period_end: true }],
    ['a cancelled plan', { status: 'canceled' }],
    ['an inactive plan', { status: 'past_due' }],
    ['a trial', { status: 'trialing' }],
    ['a contract-priced plan', { plan_tier: 'enterprise' }],
    ['a Free row', { plan_tier: 'free' }],
    ['a Stripe plan', { stripe_subscription_id: 'sub_1P0AbCdEfGhIjKlMnOpQrSt' }],
    ['a plan with only a Stripe customer', { stripe_customer_id: 'cus_1P0AbCdEfGhIjKlMn' }],
    ['an Apple plan', { apple_original_transaction_id: 'apple-tx-1' }],
    ['a Google plan', { google_purchase_token: 'play-token-1' }],
  ])('keeps the stored dates of %s, so it still reads as lapsed', async (_name, overrides) => {
    const period = await readPeriod(overrides);
    expect(period.start).toBe('2026-06-18T12:00:00.000Z');
    expect(period.end).toBe('2026-07-18T12:00:00.000Z');
  });

  it('rolls by the instant it is asked about', () => {
    const row = grantedRow();
    expect(SubscriptionService.resolvePeriod(row, new Date('2026-09-20T00:00:00.000Z'))).toEqual({
      start: new Date('2026-09-18T12:00:00.000Z'),
      end: new Date('2026-10-18T12:00:00.000Z'),
    });
    expect(SubscriptionService.resolvePeriod(row, new Date('2026-07-01T00:00:00.000Z'))).toEqual({
      start: new Date('2026-06-18T12:00:00.000Z'),
      end: new Date('2026-07-18T12:00:00.000Z'),
    });
  });
});

describe('SubscriptionService Enterprise plan granted by hand', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T00:00:00.000Z'));
    mockGetOrCreateAccount.mockReset().mockResolvedValue('account-id');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const enterpriseGrant = {
    plan_tier: 'enterprise',
    plan_catalog_version: null,
    current_period_start: null,
    current_period_end: null,
  };

  it('gives a grant with no dates a real month instead of the Unix epoch', async () => {
    expect(await readPeriod(enterpriseGrant)).toEqual({
      start: '2026-12-01T00:00:00.000Z',
      end: '2027-01-01T00:00:00.000Z',
      status: 'active',
    });
  });

  it('anchors on the grant day when only the start date is stored', async () => {
    expect(
      await readPeriod({ ...enterpriseGrant, current_period_start: '2026-11-21T00:00:00.000Z' }),
    ).toMatchObject({ start: '2026-11-21T00:00:00.000Z', end: '2026-12-21T00:00:00.000Z' });
  });

  it('allocates the plan allowance the usage meter divides by, not a smaller figure', async () => {
    const subscription = await SubscriptionService.getSubscription(
      dbReturning(grantedRow(enterpriseGrant)),
      'user-1',
    );
    await SubscriptionService.allocateCreditsForPeriod(
      'user-1',
      subscription!.id,
      subscription!.plan_tier,
      subscription!.current_period_start,
      subscription!.current_period_end,
      { db: scopedDb, catalogVersion: null },
    );
    const allocatedCents = mockGetOrCreateAccount.mock.calls.at(-1)?.[4] as number;
    expect(allocatedCents * MICROUSD_PER_LEDGER_CENT).toBe(
      getPlanUsageBudgetMicrousd({ tier: 'enterprise', catalogVersion: null }),
    );
    expect(allocatedCents * MICROUSD_PER_LEDGER_CENT).toBe(50_000_000);
  });

  it('keeps a stored contract term, so a contract that ended still reads as ended', async () => {
    expect(
      await readPeriod({
        ...enterpriseGrant,
        current_period_start: '2026-10-01T00:00:00.000Z',
        current_period_end: '2026-11-01T00:00:00.000Z',
      }),
    ).toMatchObject({ start: '2026-10-01T00:00:00.000Z', end: '2026-11-01T00:00:00.000Z' });
  });
});

describe('the period ledger and the usage meter share one allowance', () => {
  beforeEach(() => {
    mockGetOrCreateAccount.mockReset().mockResolvedValue('account-id');
    // No seat row: a team owner holds the standard seat.
    scopedQuery.mockReset().mockResolvedValue([]);
  });

  it.each(Object.keys(MANAGED_USAGE_LIMITS).filter((tier) => getPlanUsageBudgetMicrousd(tier) > 0))(
    'allocates %s exactly the budget /api/usage divides by',
    async (tier) => {
      await SubscriptionService.allocateCreditsForPeriod(
        'user-1',
        'subscription-1',
        tier,
        new Date('2026-07-18T12:00:00.000Z'),
        new Date('2026-08-18T12:00:00.000Z'),
        { db: scopedDb, catalogVersion: null },
      );
      const allocatedCents = mockGetOrCreateAccount.mock.calls.at(-1)?.[4] as number;
      expect(allocatedCents * MICROUSD_PER_LEDGER_CENT).toBe(
        getPlanUsageBudgetMicrousd({ tier, catalogVersion: null }),
      );
    },
  );

  it.each(Object.keys(MANAGED_USAGE_LIMITS).filter((tier) => getPlanUsageBudgetMicrousd(tier) > 0))(
    'resets %s to exactly the budget /api/usage divides by',
    async (tier) => {
      mockResetForPeriod.mockReset().mockResolvedValue('account-id');
      await SubscriptionService.resetCreditsForNewPeriod(
        'user-1',
        'subscription-1',
        tier,
        new Date('2026-07-18T12:00:00.000Z'),
        new Date('2026-08-18T12:00:00.000Z'),
        { db: scopedDb, catalogVersion: null },
      );
      const resetCents = mockResetForPeriod.mock.calls.at(-1)?.[4] as number;
      expect(resetCents * MICROUSD_PER_LEDGER_CENT).toBe(
        getPlanUsageBudgetMicrousd({ tier, catalogVersion: null }),
      );
    },
  );
});
