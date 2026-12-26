import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const loggerMocks = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: loggerMocks,
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn().mockResolvedValue(undefined),
  logSecurityEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  isPriceIdRegistered: (priceId: string | null | undefined) => priceId === 'price_current',
  resolvePlanTier: (_metadata: unknown, priceId: string | null | undefined) =>
    priceId === 'price_current' ? 'premium' : null,
  isValidPlanTier: (tier: string | null | undefined) =>
    !!tier && ['free', 'premium', 'max', 'ultra', 'team', 'enterprise'].includes(tier),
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

vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<CreditServiceModule>()),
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

import { dispatchStripeEvent } from '../handlers';

type LoggerModule = typeof import('@/lib/logger');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type CreditServiceModule = typeof import('@/lib/services/credit-service');

interface Call {
  sql: string;
  params: unknown[];
}

const PERIOD_START = Math.floor(Date.parse('2026-08-01T00:00:00.000Z') / 1000);
const PERIOD_END = Math.floor(Date.parse('2026-09-01T00:00:00.000Z') / 1000);

function makeDb(existing: Record<string, unknown> | null) {
  const calls: Call[] = [];
  const rowsFor = (sql: string): unknown[] => {
    const text = sql.trim();
    if (/^select id, user_id, plan_tier, status/.test(text)) return existing ? [existing] : [];
    if (/^update subscriptions set/.test(text)) return [{ id: 'sub_row_1' }];
    if (/^update public\.organizations/.test(text)) return [{ id: 'org_1' }];
    return [];
  };
  const record = async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    return rowsFor(sql);
  };
  const db = { query: vi.fn(record), execute: vi.fn(record) } as unknown as DatabaseAdapter;
  return { db, calls };
}

function subscriptionObject(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_123',
    customer: 'cus_123',
    status: 'active',
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    metadata: { plan_tier: 'premium' },
    items: {
      data: [
        {
          price: { id: 'price_current' },
          current_period_start: PERIOD_START,
          current_period_end: PERIOD_END,
        },
      ],
    },
    ...overrides,
  };
}

function subscriptionEvent(
  created: number,
  overrides: Record<string, unknown> = {},
  type = 'customer.subscription.updated',
): Stripe.Event {
  return {
    id: `evt_${created}`,
    type,
    created,
    data: { object: subscriptionObject(overrides) },
  } as unknown as Stripe.Event;
}

const EXISTING = {
  id: 'sub_row_1',
  user_id: 'user_123',
  plan_tier: 'premium',
  status: 'active',
  current_period_start: new Date(PERIOD_START * 1000).toISOString(),
};

const NOW_SECONDS = Math.floor(Date.parse('2026-08-10T12:00:00.000Z') / 1000);

function subscriptionWrites(calls: Call[]): Call[] {
  return calls.filter((call) => /^update subscriptions set/.test(call.sql.trim()));
}

describe('D-03: an ended subscription stays on Free', () => {
  it('stores free when a later update arrives for a canceled subscription', async () => {
    const { db, calls } = makeDb({
      ...EXISTING,
      plan_tier: 'free',
      status: 'canceled',
      last_stripe_event_at: null,
    });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      subscriptionEvent(NOW_SECONDS, { status: 'canceled', canceled_at: NOW_SECONDS - 60 }),
    );

    const write = subscriptionWrites(calls)[0];
    expect(write?.params[0]).toBe('canceled');
    expect(write?.params[7]).toBe('free');
  });
});

describe('D-02: a pending cancellation is stored however Stripe states it', () => {
  it('stores a portal cancellation (cancel_at within the period, flag false) as pending', async () => {
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: null });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      subscriptionEvent(NOW_SECONDS, { cancel_at: PERIOD_END }),
    );

    expect(subscriptionWrites(calls)[0]!.params[4]).toBe(true);
  });

  it('does not treat a cancel_at beyond the paid period as ending it', async () => {
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: null });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      subscriptionEvent(NOW_SECONDS, { cancel_at: PERIOD_END + 86_400 }),
    );

    expect(subscriptionWrites(calls)[0]!.params[4]).toBe(false);
  });

  it('keeps storing the plain boolean', async () => {
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: null });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      subscriptionEvent(NOW_SECONDS, { cancel_at_period_end: true }),
    );

    expect(subscriptionWrites(calls)[0]!.params[4]).toBe(true);
  });

  it('stores it on the insert path for a subscription not yet in the table', async () => {
    const { db, calls } = makeDb(null);
    const event = subscriptionEvent(NOW_SECONDS, {
      cancel_at: PERIOD_END,
      metadata: { plan_tier: 'premium', user_id: 'user_123' },
    });

    await dispatchStripeEvent(
      db,
      {
        invoices: { list: async () => ({ data: [] }) },
        subscriptions: { retrieve: async () => event.data.object },
      } as unknown as Stripe,
      event,
    );

    const insert = calls.find((call) => call.sql.includes('insert into subscriptions'));
    expect(insert?.params[9]).toBe(true);
  });
});

describe('D-08: a same-second snapshot is replaced by the live subscription', () => {
  it('applies what Stripe reports now, not the payload that may be older', async () => {
    const appliedAt = new Date(NOW_SECONDS * 1000).toISOString();
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: appliedAt });
    const retrieve = vi.fn(async () =>
      subscriptionObject({ cancel_at: PERIOD_END, canceled_at: NOW_SECONDS }),
    );

    await dispatchStripeEvent(
      db,
      {
        invoices: { list: async () => ({ has_more: false, data: [] }) },
        subscriptions: { retrieve },
      } as unknown as Stripe,
      subscriptionEvent(NOW_SECONDS, { cancel_at: null, canceled_at: null }),
    );

    expect(retrieve).toHaveBeenCalledWith('sub_123');
    const write = subscriptionWrites(calls)[0]!;
    expect(write.params[4]).toBe(true);
    expect(write.params[5]).toBe(new Date(NOW_SECONDS * 1000).toISOString());
  });

  it('does not call Stripe when the event is strictly newer', async () => {
    const appliedAt = new Date((NOW_SECONDS - 5) * 1000).toISOString();
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: appliedAt });
    const retrieve = vi.fn();

    await dispatchStripeEvent(
      db,
      {
        invoices: { list: async () => ({ has_more: false, data: [] }) },
        subscriptions: { retrieve },
      } as unknown as Stripe,
      subscriptionEvent(NOW_SECONDS),
    );

    expect(retrieve).not.toHaveBeenCalled();
    expect(subscriptionWrites(calls)).toHaveLength(1);
  });

  it('ignores the snapshot when the live subscription no longer exists', async () => {
    const appliedAt = new Date(NOW_SECONDS * 1000).toISOString();
    const { db, calls } = makeDb({ ...EXISTING, last_stripe_event_at: appliedAt });
    const retrieve = vi.fn(async () => {
      throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
    });

    await dispatchStripeEvent(
      db,
      {
        invoices: { list: async () => ({ has_more: false, data: [] }) },
        subscriptions: { retrieve },
      } as unknown as Stripe,
      subscriptionEvent(NOW_SECONDS),
    );

    expect(subscriptionWrites(calls)).toHaveLength(0);
  });
});

describe('D-17: a failed async payment respects event ordering', () => {
  const failedEvent = (created: number): Stripe.Event =>
    ({
      id: 'evt_async_failed',
      type: 'checkout.session.async_payment_failed',
      created,
      data: { object: { id: 'cs_1', subscription: 'sub_123', customer: 'cus_123', metadata: {} } },
    }) as unknown as Stripe.Event;

  it('only moves a row whose applied snapshot is older and which has not ended', async () => {
    const { db, calls } = makeDb(null);

    await dispatchStripeEvent(db, {} as Stripe, failedEvent(NOW_SECONDS));

    const write = calls.find((call) => call.sql.includes("set status = 'past_due'"))!;
    expect(write.sql).toMatch(/last_stripe_event_at < to_timestamp\(\$2::double precision\)/);
    expect(write.sql).toContain("status <> 'canceled'");
    expect(write.sql).toMatch(/last_stripe_event_at = to_timestamp/);
    expect(write.params).toEqual(['sub_123', NOW_SECONDS]);
  });
});

describe('D-15: ending the Team subscription resets the organization billing', () => {
  it('clears the paid tier, resets the licence to the baseline and zeroes Premium seats', async () => {
    const { db, calls } = makeDb({ ...EXISTING });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      subscriptionEvent(NOW_SECONDS, {}, 'customer.subscription.deleted'),
    );

    const reset = calls.find((call) => /^update public\.organizations/.test(call.sql.trim()))!;
    expect(reset.sql).toContain('billing_plan_tier = null');
    expect(reset.sql).toContain('licensed_seats = greatest(1, seats_consumed)');
    expect(reset.sql).toContain('stripe_subscription_id = null');
    expect(reset.params).toEqual(['sub_123']);
    const premium = calls.find((call) => call.sql.includes('set licensed_premium_seats'));
    expect(premium?.params).toEqual([0, 'org_1']);
    const paidThrough = calls.find((call) => call.sql.includes('set premium_paid_through = null'));
    expect(paidThrough?.params).toEqual(['org_1']);
  });
});
