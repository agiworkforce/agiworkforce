import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { Stripe } from '@/lib/stripe-types';
import { beforeEach, expect, it, vi } from 'vitest';

import { catalogStripePrice, installStripeCatalogPrices } from '@/test/stripe-catalog-prices';

type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/subscription-service', async (importOriginal) => ({
  ...(await importOriginal<SubscriptionServiceModule>()),
  SubscriptionService: {
    allocateCreditsForPeriod: vi.fn(async () => ''),
    resetCreditsForNewPeriod: vi.fn(async () => ''),
    carryCreditsForUpgradePeriod: vi.fn(async () => ''),
  },
}));

import { dispatchStripeEvent } from '../handlers';

const APPLIED_AT = 1_790_000_000;
const PERIOD_START = APPLIED_AT - 100;
const PREMIUM = 'price_race_premium';
const MAX = 'price_race_max';

function subscription(priceId: string, status: string) {
  return {
    id: 'sub_123',
    customer: 'cus_123',
    status,
    cancel_at_period_end: false,
    canceled_at: null,
    metadata: { user_id: 'user_1' },
    items: {
      data: [
        {
          quantity: 1,
          price: { id: priceId },
          current_period_start: PERIOD_START,
          current_period_end: APPLIED_AT + 2_500_000,
        },
      ],
    },
  };
}

beforeEach(() => {
  installStripeCatalogPrices([
    catalogStripePrice('agi_premium_monthly', PREMIUM),
    catalogStripePrice('agi_max_monthly', MAX),
  ]);
});

it.each([
  ['a first purchase', subscription(PREMIUM, 'incomplete'), PREMIUM, 'premium'],
  [
    'Whoever redeems it can upgrade while upgrades are closed, up to',
    subscription(PREMIUM, 'active'),
    MAX,
    'max',
  ],
])(
  'invoice.paid does not undo %s applied while it waited for the customer lock',
  async (_name, readBeforeLock, livePrice, plan) => {
    const written: unknown[][] = [];
    const query = async (sql: string, params: unknown[] = []) => {
      const statement = sql.trim();
      if (statement.startsWith('select id, user_id, plan_tier, status')) {
        return [
          {
            id: 'row_1',
            user_id: 'user_1',
            plan_tier: plan,
            status: 'active',
            current_period_start: new Date(PERIOD_START * 1000).toISOString(),
            last_stripe_event_at: new Date(APPLIED_AT * 1000).toISOString(),
            stripe_price_id: livePrice,
            plan_catalog_version: null,
          },
        ];
      }
      if (statement.startsWith('update subscriptions set')) {
        written.push(params);
        return [{ id: 'row_1' }];
      }
      return [];
    };
    const db = { query, execute: query } as unknown as DatabaseAdapter;
    const retrieve = vi
      .fn()
      .mockResolvedValueOnce(readBeforeLock)
      .mockResolvedValue(subscription(livePrice, 'active'));

    await dispatchStripeEvent(
      db,
      { subscriptions: { retrieve } } as unknown as Stripe,
      {
        id: 'evt_paid',
        type: 'invoice.paid',
        created: APPLIED_AT,
        data: {
          object: {
            id: 'in_1',
            status: 'paid',
            amount_paid: 0,
            customer: 'cus_123',
            parent: { subscription_details: { subscription: 'sub_123' } },
          },
        },
      } as unknown as Stripe.Event,
    );

    expect(written.map((params) => [params[0], params[7]])).toEqual([['active', plan]]);
  },
);
