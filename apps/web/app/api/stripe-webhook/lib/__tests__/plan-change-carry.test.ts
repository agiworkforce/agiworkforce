import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type LoggerModule = typeof import('@/lib/logger');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');
type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const priceTier = vi.hoisted(() => ({ current: 'premium' }));

vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  isPriceIdRegistered: (priceId: string | null | undefined) => priceId === 'price_current',
  resolvePlanTier: () => priceTier.current,
  isValidPlanTier: (tier: string | null | undefined) => tier === priceTier.current,
  getTierMapping: () => ({ price_current: { tier: priceTier.current, interval: 'monthly' } }),
  getEnterpriseProductId: () => null,
  isEnterpriseProductId: () => false,
}));

const subscriptionServiceMocks = vi.hoisted(() => ({
  allocateCreditsForPeriod: vi.fn().mockResolvedValue(undefined),
  resetCreditsForNewPeriod: vi.fn().mockResolvedValue(undefined),
  carryCreditsForUpgradePeriod: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/services/subscription-service', async (importOriginal) => ({
  ...(await importOriginal<SubscriptionServiceModule>()),
  SubscriptionService: subscriptionServiceMocks,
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

// BILLING-UPGRADE-RULE-DIVERGES-01: the carry decision and the carry agree.
// Enterprise ranks above Ultra but holds a smaller monthly allowance, which
// SubscriptionService.carryCreditsForUpgradePeriod refuses, so the event must
// reset usage at the new period instead of asking for a carry that throws on
// every redelivery.
describe('plan change carry at a new Stripe period', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    priceTier.current = 'premium';
  });

  it('the carry itself refuses a higher-ranked plan with a smaller allowance', async () => {
    const { SubscriptionService: actualSubscriptionService } =
      await vi.importActual<SubscriptionServiceModule>('@/lib/services/subscription-service');
    await expect(
      actualSubscriptionService.carryCreditsForUpgradePeriod(
        'user_123',
        'row_1',
        'ultra',
        'enterprise',
        new Date(PERIOD_START * 1000),
        new Date(PERIOD_END * 1000),
        {} as DatabaseAdapter,
      ),
    ).rejects.toThrow('Usage carry-forward requires a paid plan upgrade');
  });

  it('resets usage, without throwing, when a higher-ranked plan has a smaller allowance', async () => {
    priceTier.current = 'enterprise';
    await expect(
      updateSubscriptionFromStripeSubscription(
        dbWithStoredPeriodStart(PERIOD_START, 'ultra'),
        {} as Stripe,
        subscriptionEvent(PERIOD_END),
      ),
    ).resolves.not.toThrow();

    expect(subscriptionServiceMocks.carryCreditsForUpgradePeriod).not.toHaveBeenCalled();
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).toHaveBeenCalled();
  });

  it('still carries usage onto a higher-ranked plan with a larger allowance', async () => {
    priceTier.current = 'ultra';
    await updateSubscriptionFromStripeSubscription(
      dbWithStoredPeriodStart(PERIOD_START, 'max'),
      {} as Stripe,
      subscriptionEvent(PERIOD_END),
    );

    expect(subscriptionServiceMocks.carryCreditsForUpgradePeriod).toHaveBeenCalledWith(
      'user_123',
      'row_1',
      'max',
      'ultra',
      expect.any(Date),
      expect.any(Date),
      expect.anything(),
      expect.anything(),
    );
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).not.toHaveBeenCalled();
  });
});
