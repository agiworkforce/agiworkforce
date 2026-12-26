import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { catalogStripePrice, installStripeCatalogPrices } from '@/test/stripe-catalog-prices';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type StripeClientModule = typeof import('@/lib/server/stripe-client');
type RegistryModule = typeof import('@/lib/stripe-price-registry');
type DispatchModule = typeof import('@/lib/server/incident/dispatch');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');
type NotificationModule = typeof import('@/lib/services/notification-service');

const USER = 'user_replay';
const CUSTOMER = 'cus_replay1';
const SUBSCRIPTION = 'sub_replay1';
const PRICE = 'price_replay_premium';
const CRON_SECRET = 'replay-stripe-events-cron-secret-000000';
const HOUR = 3_600;
const DAY = 24 * HOUR;
const NOW = Math.floor(Date.now() / 1000);

const mocks = vi.hoisted(() => ({
  notifyIncident: vi.fn(),
  clearIncident: vi.fn(),
  loadRegistry: vi.fn(),
  allocateCreditsForPeriod: vi.fn(),
  recordNotification: vi.fn(),
  stripe: null as unknown,
  db: null as unknown,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => mocks.db,
  getStripeWebhookDb: () => mocks.db,
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => mocks.stripe,
}));
vi.mock('@/lib/stripe-price-registry', async (importOriginal) => ({
  ...(await importOriginal<RegistryModule>()),
  loadStripePriceRegistry: mocks.loadRegistry,
}));
vi.mock('@/lib/server/incident/dispatch', async (importOriginal) => ({
  ...(await importOriginal<DispatchModule>()),
  notifyIncident: mocks.notifyIncident,
  clearIncident: mocks.clearIncident,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/subscription-service', async (importOriginal) => ({
  ...(await importOriginal<SubscriptionServiceModule>()),
  SubscriptionService: { allocateCreditsForPeriod: mocks.allocateCreditsForPeriod },
}));
vi.mock('@/lib/services/notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationModule>()),
  recordNotification: mocks.recordNotification,
}));

import { GET } from './route';

interface FakeEvent {
  id: string;
  type: string;
  created: number;
  livemode: boolean;
  data: { object: Record<string, unknown> };
}

const state = {
  events: [] as FakeEvent[],
  /** What Stripe holds as delivered, whatever the database remembers of it. */
  delivered: new Set<string>(),
  eventRows: new Map<
    string,
    {
      status: string;
      attempts: number;
      firstSeen: number;
      lockedAt?: number;
      pending?: boolean;
    }
  >(),
  subscription: null as Record<string, unknown> | null,
  charge: {} as Record<string, unknown>,
  erased: new Set<string>(),
  liveSubscriptionStatus: 'active',
  liveInvoiceStatus: 'open',
  failWrites: false,
  listCalls: [] as Record<string, unknown>[],
};

function subscriptionObject(status: string) {
  return {
    id: SUBSCRIPTION,
    status,
    customer: CUSTOMER,
    cancel_at_period_end: false,
    canceled_at: null,
    metadata: { user_id: USER },
    items: {
      data: [
        {
          quantity: 1,
          price: { id: PRICE },
          current_period_start: NOW - 5 * DAY,
          current_period_end: NOW + 25 * DAY,
        },
      ],
    },
  };
}

function checkoutObject(): Record<string, unknown> {
  return {
    id: 'cs_test_replay1',
    mode: 'subscription',
    customer: CUSTOMER,
    subscription: SUBSCRIPTION,
    payment_status: 'paid',
    metadata: { user_id: USER },
    automatic_tax: { enabled: false, status: null },
    line_items: { data: [{ quantity: 1, price: { id: PRICE } }] },
    total_details: {},
  };
}

function event(id: string, type: string, object: Record<string, unknown>, age = 5 * DAY) {
  return { id, type, created: NOW - age, livemode: false, data: { object } };
}

const fakeStripe = {
  events: {
    list: vi.fn(async (params: Record<string, unknown>) => {
      state.listCalls.push(params);
      const { gte = 0, lte = Infinity } = params['created'] as { gte?: number; lte?: number };
      const newestFirst = state.events
        .filter(
          (entry) =>
            entry.created >= gte &&
            entry.created <= lte &&
            !(params['delivery_success'] === false && state.delivered.has(entry.id)),
        )
        .sort((a, b) => b.created - a.created);
      const from = params['starting_after']
        ? newestFirst.findIndex((entry) => entry.id === params['starting_after']) + 1
        : 0;
      const data = newestFirst.slice(from, from + Number(params['limit']));
      return {
        data: structuredClone(data),
        has_more: from + data.length < newestFirst.length,
      };
    }),
    retrieve: vi.fn(async (id: string) =>
      structuredClone(state.events.find((entry) => entry.id === id)),
    ),
  },
  subscriptions: {
    retrieve: vi.fn(async () => subscriptionObject(state.liveSubscriptionStatus)),
    update: vi.fn(async () => ({})),
  },
  checkout: { sessions: { retrieve: vi.fn(async () => checkoutObject()) } },
  invoices: {
    retrieve: vi.fn(async (id: string) => ({
      id,
      status: state.liveInvoiceStatus,
      customer: CUSTOMER,
      attempt_count: 1,
      parent: { subscription_details: { subscription: SUBSCRIPTION } },
    })),
    list: vi.fn(async () => ({ has_more: false, data: [{ id: 'in_paid', status: 'paid' }] })),
  },
  invoicePayments: {
    list: vi.fn(async () => ({
      has_more: false,
      data: [{ payment: { type: 'payment_intent', payment_intent: 'pi_1' } }],
    })),
  },
  paymentIntents: {
    retrieve: vi.fn(async () => ({
      latest_charge: {
        id: 'ch_1',
        customer: CUSTOMER,
        amount: 2_000,
        amount_refunded: 0,
        ...state.charge,
      },
    })),
  },
  refunds: { list: vi.fn(async () => ({ data: [] })) },
  customers: { update: vi.fn(async () => ({})) },
};

function locked(row?: { status: string; lockedAt?: number }): boolean {
  return row?.status === 'processing' && (row.lockedAt ?? 0) > NOW - 600;
}

function query(sql: string, params: unknown[] = []): unknown[] {
  if (sql.includes('process_stripe_event_idempotent')) {
    const id = String(params[0]);
    const row = state.eventRows.get(id);
    if (row?.status === 'succeeded' || locked(row))
      return [{ process_stripe_event_idempotent: false }];
    state.eventRows.set(id, {
      status: 'processing',
      attempts: (row?.attempts ?? 0) + 1,
      firstSeen: row?.firstSeen ?? NOW,
      lockedAt: NOW,
    });
    return [{ process_stripe_event_idempotent: true }];
  }
  if (sql.includes('from public.processed_stripe_events') && sql.includes('any(')) {
    return (params[0] as string[])
      .filter(
        (id) =>
          ['succeeded', 'unprocessable'].includes(state.eventRows.get(id)?.status ?? '') &&
          !state.eventRows.get(id)?.pending,
      )
      .map((event_id) => ({ event_id }));
  }
  if (sql.includes("status = 'failed'")) {
    return [...state.eventRows]
      .filter(
        ([, row]) =>
          (row.status === 'failed' ||
            (sql.includes("'processing'") && row.status === 'processing' && !locked(row))) &&
          row.firstSeen < NOW - HOUR,
      )
      .map(([event_id]) => ({ event_id }));
  }
  if (sql.includes('from processed_stripe_events') && sql.includes('attempts')) {
    const row = state.eventRows.get(String(params[0]));
    return [{ first_seen: row?.firstSeen, attempts: row?.attempts }];
  }
  if (sql.includes('from processed_stripe_events')) {
    return [{ status: state.eventRows.get(String(params[0]))?.status }];
  }
  if (sql.includes('erasure_tombstones')) return [{ erased: state.erased.has(String(params[0])) }];
  if (sql.includes('insert into subscriptions')) {
    if (state.failWrites) throw new Error(`database is down for ${USER}`);
    state.subscription = { user_id: params[0], status: params[1], plan_tier: params[2] };
    return [{ id: 'row_1' }];
  }
  if (sql.includes('select id from profiles')) return [{ id: USER }];
  if (sql.includes('select user_id from subscriptions')) return [{ user_id: USER }];
  return [];
}

function execute(sql: string, params: unknown[] = []): number {
  const row = state.eventRows.get(String(params[0]));
  if (row && sql.includes('mark_stripe_event_succeeded')) row.status = 'succeeded';
  if (row && sql.includes('mark_stripe_event_failed')) row.status = 'failed';
  if (row && sql.includes('mark_stripe_event_unprocessable')) {
    row.status = 'unprocessable';
    row.pending = String(params[1]).startsWith('Report pending: ');
  }
  return 1;
}

const db = {
  query: vi.fn(async (sql: string, params?: unknown[]) => query(sql, params)),
  execute: vi.fn(async (sql: string, params?: unknown[]) => execute(sql, params)),
  transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(db)),
};

function run(secret: string | null = CRON_SECRET, search = '') {
  return GET(
    new Request(`https://agiworkforce.com/api/cron/replay-stripe-events${search}`, {
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
    }) as never,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CRON_SECRET', CRON_SECRET);
  Object.assign(state, {
    events: [],
    delivered: new Set(),
    eventRows: new Map(),
    subscription: null,
    charge: {},
    erased: new Set(),
    liveSubscriptionStatus: 'active',
    liveInvoiceStatus: 'open',
    failWrites: false,
    listCalls: [],
  });
  mocks.stripe = fakeStripe;
  mocks.db = db as unknown as DatabaseAdapter;
  mocks.loadRegistry.mockResolvedValue({ byId: new Map() });
  mocks.notifyIncident.mockResolvedValue({ delivery: 'delivered' });
  installStripeCatalogPrices([catalogStripePrice('agi_premium_monthly', PRICE)]);
});

describe('GET /api/cron/replay-stripe-events', () => {
  it('refuses a caller without the cron secret', async () => {
    expect((await run(null)).status).toBe(401);
    expect(fakeStripe.events.list).not.toHaveBeenCalled();
  });

  it('turns on the plan of a buyer whose checkout event was never delivered, once', async () => {
    state.events = [event('evt_checkout', 'checkout.session.completed', checkoutObject())];

    const first = await run();
    expect(first.status).toBe(200);
    await expect(first.json()).resolves.toMatchObject({ replayed: 1, failed: 0 });
    expect(state.subscription).toMatchObject({
      user_id: USER,
      status: 'active',
      plan_tier: 'premium',
    });
    expect(mocks.allocateCreditsForPeriod).toHaveBeenCalledOnce();

    const second = await run();
    await expect(second.json()).resolves.toMatchObject({ replayed: 0, failed: 0 });
    expect(mocks.allocateCreditsForPeriod).toHaveBeenCalledOnce();
    expect(mocks.notifyIncident).not.toHaveBeenCalled();
  });

  it('asks only for undelivered events Stripe still holds and has stopped sending', async () => {
    await run();
    expect(state.listCalls[0]).toMatchObject({ delivery_success: false, limit: 100 });
    expect(state.listCalls[0]).not.toHaveProperty('types');
    const created = state.listCalls[0]?.['created'] as { gte: number; lte: number };
    expect(Math.abs(created.gte - (NOW - 29 * DAY))).toBeLessThan(60);
    expect(Math.abs(created.lte - (NOW - HOUR))).toBeLessThan(60);
  });

  it('applies what Stripe delivered after the backup a database was restored from, once', async () => {
    const backup = new Date((NOW - 10 * HOUR) * 1000).toISOString();
    const bought = event('evt_bought', 'checkout.session.completed', checkoutObject(), HOUR / 2);
    const retried = event('evt_retried', 'invoice.created', { id: 'in_1' }, 2 * DAY);
    const known = event('evt_known', 'invoice.created', { id: 'in_2' }, 11 * HOUR);
    state.events = [bought, retried, known];
    state.delivered = new Set(state.events.map((entry) => entry.id));
    state.eventRows.set('evt_known', { status: 'succeeded', attempts: 1, firstSeen: NOW - DAY });

    await expect((await run()).json()).resolves.toMatchObject({ outstanding: 0, replayed: 0 });
    expect(state.subscription).toBeNull();

    const restored = await run(CRON_SECRET, `?since=${backup}`);
    expect(restored.status).toBe(200);
    await expect(restored.json()).resolves.toMatchObject({
      outstanding: 2,
      replayed: 2,
      failed: 0,
      deferred: 0,
    });
    expect(state.subscription).toMatchObject({ plan_tier: 'premium' });
    expect(mocks.allocateCreditsForPeriod).toHaveBeenCalledOnce();

    const again = await run(CRON_SECRET, `?since=${backup}`);
    await expect(again.json()).resolves.toMatchObject({ outstanding: 0, replayed: 0 });
    expect(mocks.allocateCreditsForPeriod).toHaveBeenCalledOnce();
  });

  it('keeps a payment Stripe could not show during that run, and applies it on the next', async () => {
    state.events = [event('evt_bought', 'checkout.session.completed', checkoutObject(), DAY)];
    state.delivered = new Set(['evt_bought']);
    fakeStripe.checkout.sessions.retrieve.mockRejectedValueOnce(new Error('rate limited'));
    const backup = new Date((NOW - 2 * DAY) * 1000).toISOString();
    const restored = await run(CRON_SECRET, `?since=${backup}`);
    await expect(restored.json()).resolves.toMatchObject({ replayed: 0, failed: 1 });
    expect(state.subscription).toBeNull();

    const row = state.eventRows.get('evt_bought');
    expect(row).toMatchObject({ status: 'failed' });
    if (row) row.firstSeen = NOW - 2 * HOUR;
    await expect((await run()).json()).resolves.toMatchObject({ replayed: 1, failed: 0 });
    expect(state.subscription).toMatchObject({ plan_tier: 'premium' });
  });

  it('counts a payment whose handling was cut short, and applies it once its lock is old', async () => {
    state.events = [event('evt_cut', 'checkout.session.completed', checkoutObject(), DAY)];
    state.delivered = new Set(['evt_cut']);
    const row = { status: 'processing', attempts: 1, firstSeen: NOW - 2 * HOUR, lockedAt: NOW };
    state.eventRows.set('evt_cut', row);
    const backup = new Date((NOW - 2 * DAY) * 1000).toISOString();
    const restored = await run(CRON_SECRET, `?since=${backup}`);
    await expect(restored.json()).resolves.toMatchObject({ replayed: 0, failed: 0, deferred: 1 });
    // The nightly run leaves a running attempt alone.
    await expect((await run()).json()).resolves.toMatchObject({ outstanding: 0 });

    row.lockedAt = NOW - 11 * 60;
    await expect((await run()).json()).resolves.toMatchObject({ outstanding: 1, replayed: 1 });
    expect(state.subscription).toMatchObject({ plan_tier: 'premium' });
  });

  it('says that payments are missing when the backup is older than what Stripe still lists', async () => {
    const at = (days: number) => `?since=${new Date((NOW - days * DAY) * 1000).toISOString()}`;
    const old = await run(CRON_SECRET, at(32));
    await expect(old.json()).resolves.toMatchObject({ listingTruncated: true });
    expect(mocks.notifyIncident.mock.calls[0]?.[0].text).toMatch(
      /oldest events were not seen[\s\S]*Compare/,
    );
    const recent = await run(CRON_SECRET, at(20));
    await expect(recent.json()).resolves.toMatchObject({ listingTruncated: false });
  });

  it.each(['yesterday', '2999-01-01T00:00:00Z'])(
    'refuses %s as the time of a backup and applies nothing',
    async (since) => {
      expect((await run(CRON_SECRET, `?since=${since}`)).status).toBe(400);
      expect(fakeStripe.events.list).not.toHaveBeenCalled();
    },
  );

  it('tries an event that failed here again, also when Stripe holds it as delivered', async () => {
    state.events = [event('evt_failed', 'checkout.session.completed', checkoutObject())];
    state.delivered = new Set(['evt_failed']);
    state.eventRows.set('evt_failed', { status: 'failed', attempts: 1, firstSeen: NOW - DAY });
    await expect((await run()).json()).resolves.toMatchObject({ outstanding: 1, replayed: 1 });
    expect(state.subscription).toMatchObject({ plan_tier: 'premium' });
  });

  it('replays the oldest event first', async () => {
    const order: string[] = [];
    fakeStripe.subscriptions.retrieve.mockImplementation(async () =>
      subscriptionObject(state.liveSubscriptionStatus),
    );
    state.events = [
      event('evt_new', 'customer.subscription.updated', subscriptionObject('active'), DAY),
      event('evt_old', 'customer.subscription.created', subscriptionObject('active'), 9 * DAY),
    ];
    await run();
    for (const [sql, params] of db.query.mock.calls)
      if (String(sql).includes('process_stripe_event_idempotent')) order.push(String(params?.[0]));
    expect(order).toEqual(['evt_old', 'evt_new']);
  });

  it('applies a subscription as it is now, not as the old event described it', async () => {
    state.liveSubscriptionStatus = 'canceled';
    state.events = [
      event('evt_created', 'customer.subscription.created', subscriptionObject('active')),
    ];
    await run();
    expect(state.subscription).toMatchObject({ status: 'canceled', plan_tier: 'free' });
  });

  it('turns on no plan whose payment was disputed, and tells a person once', async () => {
    state.charge = { disputed: true };
    state.events = [event('evt_disputed', 'checkout.session.completed', checkoutObject())];

    const response = await run();
    expect(state.subscription).toBeNull();
    await expect(response.json()).resolves.toMatchObject({ replayed: 0, needsPerson: 1 });
    expect(mocks.notifyIncident).toHaveBeenCalledOnce();
    expect(mocks.notifyIncident.mock.calls[0]?.[0]).toMatchObject({
      publishStatus: false,
      text: expect.stringContaining('evt_disputed'),
    });

    await run();
    expect(state.subscription).toBeNull();
    expect(mocks.notifyIncident).toHaveBeenCalledOnce();
  });

  it('keeps an event it could not report, so the next run reports it', async () => {
    state.charge = { disputed: true };
    state.events = [event('evt_disputed', 'checkout.session.completed', checkoutObject())];
    mocks.notifyIncident.mockResolvedValue({ delivery: 'undeliverable' });

    expect((await run()).status).toBe(500);
    // A refusal is no failed billing event, whether or not somebody could be told.
    expect(state.eventRows.get('evt_disputed')?.status).toBe('unprocessable');
    mocks.notifyIncident.mockResolvedValue({ delivery: 'delivered' });
    expect((await run()).status).toBe(200);
    expect(mocks.notifyIncident).toHaveBeenCalledTimes(2);
    expect(state.subscription).toBeNull();
  });

  it.each([
    ['checkout.session.completed', checkoutObject()],
    ['customer.subscription.updated', subscriptionObject('active')],
    [
      'invoice.paid',
      {
        id: 'in_1',
        customer: CUSTOMER,
        parent: {
          subscription_details: { subscription: SUBSCRIPTION, metadata: { user_id: USER } },
        },
      },
    ],
  ])('does not bring back an erased account from %s', async (type, object) => {
    state.erased.add(USER);
    state.events = [event('evt_erased', type, object)];
    const response = await run();
    expect(state.subscription).toBeNull();
    await expect(response.json()).resolves.toMatchObject({ replayed: 0, needsPerson: 1 });
  });

  it('raises one critical alert, with event ids and types only, when an event still fails', async () => {
    state.failWrites = true;
    state.events = [event('evt_broken', 'checkout.session.completed', checkoutObject())];

    const response = await run();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ replayed: 0, failed: 1 });
    expect(mocks.notifyIncident).toHaveBeenCalledOnce();
    const alert = mocks.notifyIncident.mock.calls[0]?.[0];
    expect(alert).toMatchObject({ severity: 'critical', publishStatus: false });
    expect(alert.text).toContain('evt_broken');
    expect(alert.text).toContain('checkout.session.completed');
    expect(alert.text).not.toContain(USER);

    state.failWrites = false;
    await run();
    expect(state.subscription).toMatchObject({ plan_tier: 'premium' });
    expect(mocks.clearIncident).toHaveBeenCalled();
  });

  it('does not tell a customer their payment failed when that invoice has been paid since', async () => {
    const invoice = {
      id: 'in_failed',
      status: 'open',
      attempt_count: 1,
      customer: CUSTOMER,
      parent: { subscription_details: { subscription: SUBSCRIPTION } },
    };
    state.liveInvoiceStatus = 'paid';
    state.events = [event('evt_failed_paid', 'invoice.payment_failed', invoice)];
    await run();
    expect(mocks.recordNotification).not.toHaveBeenCalled();

    state.liveInvoiceStatus = 'open';
    state.events = [event('evt_failed_open', 'invoice.payment_failed', invoice)];
    await run();
    expect(mocks.recordNotification).toHaveBeenCalledOnce();
  });

  it('stops at its limit, says so, and carries on from there next time', async () => {
    state.events = Array.from({ length: 505 }, (_, index) =>
      event(`evt_${index}`, 'invoice.created', { id: 'in_1' }, 2 * DAY + index),
    );
    const first = await run();
    await expect(first.json()).resolves.toMatchObject({ replayed: 500, deferred: 5 });
    expect(mocks.notifyIncident.mock.calls[0]?.[0].text).toContain('5');

    const second = await run();
    await expect(second.json()).resolves.toMatchObject({ replayed: 5, deferred: 0 });
  });

  it('applies a purchase in the first run, however many other events are older', async () => {
    state.events = [
      ...Array.from({ length: 505 }, (_, index) =>
        event(`evt_book_${index}`, 'invoice.created', { id: 'in_1' }, 9 * DAY + index),
      ),
      ...Array.from({ length: 505 }, (_, index) =>
        event(`evt_ignored_${index}`, 'product.updated', { id: 'prod_1' }, 9 * DAY + index),
      ),
      event('evt_checkout', 'checkout.session.completed', checkoutObject(), DAY),
    ];
    const response = await run();
    expect(state.subscription).toMatchObject({ status: 'active', plan_tier: 'premium' });
    await expect(response.json()).resolves.toMatchObject({ outstanding: 506, deferred: 6 });
    expect([...state.eventRows.keys()].some((id) => id.startsWith('evt_ignored'))).toBe(false);
  });

  it('reports that Stripe could not be read instead of returning a clean run', async () => {
    fakeStripe.events.list.mockRejectedValueOnce(new Error('permission denied'));
    expect((await run()).status).toBe(500);
    expect(mocks.notifyIncident.mock.calls[0]?.[0]).toMatchObject({
      severity: 'critical',
      publishStatus: false,
    });
  });

  it('processes nothing when the price list cannot be read, so no event is refused by mistake', async () => {
    mocks.loadRegistry.mockResolvedValue(null);
    state.events = [event('evt_checkout', 'checkout.session.completed', checkoutObject())];
    expect((await run()).status).toBe(500);
    expect(state.eventRows.size).toBe(0);
  });
});
