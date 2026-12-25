import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const loggerMocks = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({ logger: loggerMocks }));

const billed = vi.hoisted(() => ({ plan: 'premium' }));
vi.mock('@/lib/price-tier-mapping', () => ({
  isPriceIdRegistered: (priceId: string | null | undefined) => priceId === 'price_current',
  resolvePlanTier: () => billed.plan,
  isValidPlanTier: (tier: string | null | undefined) => tier === 'premium' || tier === 'max',
  getTierMapping: () => ({ price_current: { tier: 'premium', interval: 'monthly' } }),
  getEnterpriseProductId: () => null,
  isEnterpriseProductId: () => false,
}));

const subscriptionServiceMocks = vi.hoisted(() => ({
  allocateCreditsForPeriod: vi.fn().mockResolvedValue(undefined),
  resetCreditsForNewPeriod: vi.fn().mockResolvedValue(undefined),
  carryCreditsForUpgradePeriod: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: subscriptionServiceMocks,
}));

vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    getBalance: vi.fn().mockResolvedValue(null),
    deductCredits: vi.fn().mockResolvedValue({ success: true }),
  },
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type Stripe from 'stripe';

import { updateSubscriptionFromStripeSubscription } from '../db';

const PERIOD_START = Math.floor(Date.UTC(2026, 1, 23, 9, 15, 0) / 1000);
const PERIOD_END = PERIOD_START + 28 * 24 * 60 * 60;

function subscriptionEvent(periodStart: number): Stripe.Subscription {
  return {
    id: 'sub_live',
    customer: 'cus_123',
    status: 'active',
    cancel_at_period_end: false,
    canceled_at: null,
    metadata: {},
    items: { data: [{ price: { id: 'price_current' } }] },
    current_period_start: periodStart,
    current_period_end: periodStart + 28 * 24 * 60 * 60,
  } as unknown as Stripe.Subscription;
}

/**
 * The stored row is a Date, not a string.
 *
 * This is the whole point of the test. `subscriptions.current_period_start` is
 * `timestamptz`, and the Postgres driver hydrates it as a JS Date, even though
 * the query's row type in db.ts declares `string | null`. Every existing
 * webhook fixture wrote `.toISOString()` there, which is why a comparison that
 * is always true against real data looked correct in tests for so long.
 */
function dbWithStoredPeriodStart(
  periodStartSeconds: number,
  storedPlanTier = 'premium',
): DatabaseAdapter {
  const rowsFor = (sql: string): unknown[] => {
    if (sql.includes('select id, user_id, plan_tier')) {
      return [
        {
          id: 'row_1',
          user_id: 'user_123',
          plan_tier: storedPlanTier,
          status: 'active',
          current_period_start: new Date(periodStartSeconds * 1000),
          last_stripe_event_at: null,
        },
      ];
    }
    if (sql.includes('update subscriptions set')) return [{ id: 'row_1' }];
    return [];
  };
  const respond = async (sql: string) => rowsFor(sql);
  return { query: vi.fn(respond), execute: vi.fn(respond) } as unknown as DatabaseAdapter;
}

describe('credit handling across the billing period boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    billed.plan = 'premium';
  });

  it('does not reset consumed usage when the period has not changed', async () => {
    // A card swap, a seat change, a cancel-and-resume: benign events that all
    // arrive as customer.subscription.updated with the SAME period. Before the
    // fix these compared a Date to an ISO string, which is always unequal, so
    // every one of them called resetCreditsForNewPeriod and zeroed
    // credits_used_cents, a repeatable, self-serve reset of a paid allowance.
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START),
      {} as Stripe,
      subscriptionEvent(PERIOD_START),
    );

    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).not.toHaveBeenCalled();
  });

  it('does reset usage when the period genuinely rolls over', async () => {
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START),
      {} as Stripe,
      subscriptionEvent(PERIOD_END),
    );

    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).toHaveBeenCalled();
  });

  // BILLING-UPGRADE-RULE-DIVERGES-01: the owner chose the higher plan rank on
  // every payment path. Team and Premium hold the same monthly allowance, so the
  // old budget rule read a sideways change at renewal as an upgrade and carried
  // the spent usage into the new period instead of resetting it.
  it('resets usage when a new period starts on a plan of no higher rank with the same allowance', async () => {
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START, 'team'),
      {} as Stripe,
      subscriptionEvent(PERIOD_END),
    );

    expect(subscriptionServiceMocks.carryCreditsForUpgradePeriod).not.toHaveBeenCalled();
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).toHaveBeenCalled();
  });

  it('carries usage when a new period starts on a higher-ranked paid plan', async () => {
    billed.plan = 'max';
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START, 'premium'),
      {} as Stripe,
      subscriptionEvent(PERIOD_END),
    );

    expect(subscriptionServiceMocks.carryCreditsForUpgradePeriod).toHaveBeenCalledWith(
      'user_123',
      'row_1',
      'premium',
      'max',
      expect.any(Date),
      expect.any(Date),
      expect.anything(),
      expect.anything(),
    );
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).not.toHaveBeenCalled();
  });

  it('resets usage rather than carry it when the previous tier has no rank', async () => {
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START, 'team_premium'),
      {} as Stripe,
      subscriptionEvent(PERIOD_END),
    );

    expect(subscriptionServiceMocks.carryCreditsForUpgradePeriod).not.toHaveBeenCalled();
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).toHaveBeenCalled();
  });
});
