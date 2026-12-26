import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { quoteTopUp, TOP_UP_CONVERSION } from '@agiworkforce/types';
import type { Stripe } from '@/lib/stripe-types';
import { catalogStripePrice, installStripeCatalogPrices } from '@/test/stripe-catalog-prices';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type RegistryModule = typeof import('@/lib/stripe-price-registry');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StripeClientModule = typeof import('@/lib/server/stripe-client');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_BILLING_LEDGER'] === '1' && isLoopbackDatabase(liveDatabaseUrl);
if (live) process.env['AGI_KV_PROVIDER'] = 'none';

const scope = vi.hoisted(() => ({ stripe: null as unknown }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClient: () => scope.stripe,
  getStripeClientOrNull: () => scope.stripe,
}));
vi.mock('@/lib/stripe-price-registry', async (importOriginal) => {
  const actual = await importOriginal<RegistryModule>();
  return { ...actual, loadStripePriceRegistry: async () => actual.currentStripePriceRegistry() };
});

const { replayUndeliveredStripeEvents } =
  await import('@/app/api/stripe-webhook/lib/replay-events');
const { updateSubscriptionFromStripeSubscription, upsertSubscriptionFromSession } =
  await import('@/app/api/stripe-webhook/lib/db');
const { handleDisputeCreated, handleDisputeOutcome } =
  await import('@/app/api/stripe-webhook/lib/dispute-events');
const { handleChargeRefunded } = await import('@/app/api/stripe-webhook/lib/refund-events');
const { handleReferralInvoicePaid } = await import('@/app/api/stripe-webhook/lib/referral-events');
const { processStripeEvent } = await import('@/app/api/stripe-webhook/lib/process-event');
const { evaluateManagedComputeSubscriptionAccess } =
  await import('@/lib/services/managed-compute-access');
const { recoverUnheldPaidSubscriptions } = await import('../paid-subscription-recovery-service');

const USER = 'lost-event-user';
const CUSTOMER = 'cus_lostEvent';
const SUBSCRIPTION = 'sub_lostEvent';
const PRICE = 'price_lostEventPremium';
const MAX_PRICE = 'price_lostEventMax';
const DAY = 86_400;
const NOW = Math.floor(Date.now() / 1000);
const BOUGHT = NOW - 6 * DAY;

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

/** A transaction opened inside the one that is rolled back becomes a savepoint. */
function nestable(tx: DatabaseAdapter): DatabaseAdapter {
  let savepoints = 0;
  const adapter: DatabaseAdapter = new Proxy(tx, {
    get(target, property) {
      if (property === 'transaction') {
        return async <T>(run: (inner: DatabaseAdapter) => Promise<T>): Promise<T> => {
          const savepoint = `lost_event_${(savepoints += 1)}`;
          await target.execute(`savepoint ${savepoint}`);
          try {
            const result = await run(adapter);
            await target.execute(`release savepoint ${savepoint}`);
            return result;
          } catch (error) {
            await target.execute(`rollback to savepoint ${savepoint}`);
            throw error;
          }
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return adapter;
}

function subscription(status = 'active'): Stripe.Subscription {
  return {
    id: SUBSCRIPTION,
    object: 'subscription',
    status,
    created: BOUGHT,
    customer: CUSTOMER,
    latest_invoice: 'in_lostEvent',
    pause_collection: null,
    pending_update: null,
    cancel_at_period_end: false,
    canceled_at: null,
    discounts: [],
    metadata: { user_id: USER },
    items: {
      data: [
        {
          quantity: 1,
          price: { id: livePrice },
          current_period_start: BOUGHT,
          current_period_end: BOUGHT + 30 * DAY,
        },
      ],
    },
  } as unknown as Stripe.Subscription;
}

const session = {
  id: 'cs_test_lostEvent',
  object: 'checkout.session',
  status: 'complete',
  mode: 'subscription',
  payment_status: 'paid',
  customer: CUSTOMER,
  subscription: SUBSCRIPTION,
  client_reference_id: USER,
  metadata: { user_id: USER },
  automatic_tax: { enabled: false, status: null },
  line_items: { data: [{ quantity: 1, price: { id: PRICE } }] },
  total_details: {},
} as unknown as Stripe.Checkout.Session;

const invoice = {
  id: 'in_lostEvent',
  object: 'invoice',
  status: 'paid',
  customer: CUSTOMER,
  amount_paid: 2_000,
  parent: { subscription_details: { subscription: SUBSCRIPTION, metadata: { user_id: USER } } },
};

let charge = {} as Stripe.Charge;

function chargeWith(over: Record<string, unknown> = {}): Stripe.Charge {
  return {
    id: 'ch_lostEvent',
    customer: CUSTOMER,
    payment_intent: 'pi_lostEvent',
    amount: 2_000,
    amount_refunded: 0,
    refunded: false,
    disputed: false,
    metadata: {},
    ...over,
  } as unknown as Stripe.Charge;
}

let livePrice = PRICE;
let status = 'active';
const canceledInStripe = vi.fn();
let undelivered: Stripe.Event[] = [];
/** Stripe holds these as delivered: a listing of what it could not deliver leaves them out. */
let delivered: Stripe.Event[] = [];

const stripe = {
  events: {
    list: async (params: { delivery_success?: boolean }) => ({
      has_more: false,
      data: structuredClone([
        ...undelivered,
        ...(params.delivery_success === false ? [] : delivered),
      ]).reverse(),
    }),
  },
  subscriptions: {
    list: async (params: { status?: string }) => ({
      has_more: false,
      data: [subscription(status)].filter(
        (entry) => params.status === 'all' || params.status === entry.status,
      ),
    }),
    retrieve: async () => subscription(status),
    update: async () => subscription(status),
    cancel: async () => {
      canceledInStripe();
      status = 'canceled';
      return subscription(status);
    },
  },
  checkout: { sessions: { retrieve: async () => structuredClone(session) } },
  invoices: {
    retrieve: async (id: string) => ({ ...invoice, id }),
    list: async () => ({ has_more: false, data: [invoice] }),
  },
  paymentIntents: {
    retrieve: async (id: string) => ({ id, latest_charge: charge }),
  },
  invoicePayments: {
    list: async () => ({
      has_more: false,
      data: [
        {
          id: 'inpay_lostEvent',
          status: 'paid',
          amount_paid: 2_000,
          payment: { type: 'payment_intent', payment_intent: 'pi_lostEvent' },
          invoice: {
            ...invoice,
            amount_remaining: 0,
            billing_reason: 'subscription_create',
            lines: { has_more: false, data: [{ period: { end: BOUGHT + 30 * DAY } }] },
          },
        },
      ],
    }),
  },
  refunds: { list: async () => ({ has_more: false, data: [] }) },
  charges: {
    retrieve: async () => charge,
    list: async () => ({ has_more: false, data: [charge] }),
  },
} as unknown as Stripe;

function event(id: string, type: string, object: unknown, created: number): Stripe.Event {
  return { id, type, created, livemode: false, data: { object } } as unknown as Stripe.Event;
}

async function onDatabase(run: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  await database!
    .transaction(async (tx) => {
      const db = nestable(tx);
      await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
        USER,
        CUSTOMER,
      ]);
      await run(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

async function ledger(db: DatabaseAdapter) {
  const [plan] = await db.query<{ status: string; plan_tier: string }>(
    'select status, plan_tier from public.subscriptions where user_id = $1',
    [USER],
  );
  const credits = await db.query(
    `select period_start, credits_allocated_microusd, credits_used_microusd
       from public.token_credits where user_id = $1 order by period_start`,
    [USER],
  );
  const entries = await db.query(
    `select transaction_type, amount_microusd from public.credit_transactions
      where user_id = $1 order by created_at, transaction_type, id`,
    [USER],
  );
  return { plan, credits, entries };
}

const replay = (db: DatabaseAdapter, restoredTo?: Date) =>
  replayUndeliveredStripeEvents({
    db,
    stripe: scope.stripe as Stripe,
    ...(restoredTo ? { restoredTo } : {}),
    maxEvents: 200,
    deadlineMs: Date.now() + 60_000,
  });
const recover = (db: DatabaseAdapter) =>
  recoverUnheldPaidSubscriptions({
    db,
    stripe,
    maxApplied: 25,
    deadlineMs: Date.now() + 60_000,
  });

// llm-guardrail-allow: needs AGI_TEST_LIVE_BILLING_LEDGER=1 and a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres.
// llm-guardrail-allow: needs AGI_TEST_LIVE_BILLING_LEDGER=1 and a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres; every case runs in a transaction it rolls back.
describe.skipIf(!live)('a purchase whose Stripe events were lost', () => {
  beforeEach(() => {
    status = 'active';
    undelivered = [];
    delivered = [];
    livePrice = PRICE;
    charge = chargeWith();
    canceledInStripe.mockClear();
    scope.stripe = stripe;
    installStripeCatalogPrices([
      catalogStripePrice('agi_premium_monthly', PRICE),
      catalogStripePrice('agi_max_monthly', MAX_PRICE),
    ]);
  });

  it('is applied once by the event replay, with one allowance, and left alone after', async () => {
    await onDatabase(async (db) => {
      undelivered = [
        event(
          'evt_lost_created',
          'customer.subscription.created',
          subscription('incomplete'),
          BOUGHT,
        ),
        event('evt_lost_checkout', 'checkout.session.completed', session, BOUGHT + 5),
      ];
      await expect(replay(db)).resolves.toMatchObject({ replayed: 2, failed: [], needsPerson: [] });
      const first = await ledger(db);
      expect(first.plan).toEqual({ status: 'active', plan_tier: 'premium' });
      expect(first.credits).toHaveLength(1);

      await expect(replay(db)).resolves.toMatchObject({ outstanding: 0, replayed: 0 });
      await expect(recover(db)).resolves.toMatchObject({ unheld: 0 });
      expect(await ledger(db)).toEqual(first);
    });
  });

  it('is applied once after a restore that forgot credits Stripe had delivered', async () => {
    const pack = quoteTopUp(10)!;
    const metadata = {
      type: 'credit_topup',
      user_id: USER,
      conversion: TOP_UP_CONVERSION,
      amount_usd: String(pack.amountUsd),
      price_cents: String(pack.priceCents),
      credit_amount_cents: String(pack.budgetCents),
      top_up_units: String(pack.credits),
    };
    const payment = (id: string, over: object = {}) => ({
      id,
      object: 'payment_intent',
      status: 'succeeded',
      currency: 'usd',
      amount: pack.priceCents,
      amount_received: pack.priceCents,
      customer: CUSTOMER,
      latest_charge: chargeWith({ id: `ch_${id}`, amount: pack.priceCents }),
      metadata: {},
      ...over,
    });
    const checkout = {
      ...session,
      id: 'cs_test_topUp',
      mode: 'payment',
      subscription: null,
      currency: 'usd',
      amount_subtotal: pack.priceCents,
      amount_total: pack.priceCents,
      payment_intent: 'pi_topUp',
      metadata: { ...metadata, auto_reload: 'false' },
    };
    scope.stripe = {
      ...stripe,
      checkout: { sessions: { retrieve: async () => structuredClone(checkout) } },
      paymentIntents: { retrieve: async (id: string) => payment(id) },
    };
    const reloadPrice = quoteTopUp(10, { autoReload: true })!.priceCents;
    const reload = payment('pi_reload', {
      amount: reloadPrice,
      amount_received: reloadPrice,
      metadata: {
        ...metadata,
        price_cents: String(reloadPrice),
        tax_cents: '0',
        auto_reload: 'true',
        auto_reload_attempt_id: '00000000-0000-4000-8000-0000000000aa',
      },
    });
    delivered = [
      event('evt_topup', 'checkout.session.completed', checkout, NOW - 600),
      event('evt_reload', 'payment_intent.succeeded', reload, NOW - 300),
    ];

    await onDatabase(async (db) => {
      await expect(replay(db)).resolves.toMatchObject({ outstanding: 0 });
      expect((await ledger(db)).entries).toEqual([]);

      const restoredTo = new Date((NOW - 3_600) * 1000);
      await expect(replay(db, restoredTo)).resolves.toMatchObject({
        replayed: 2,
        failed: [],
        needsPerson: [],
      });
      const { entries } = await ledger(db);
      expect(entries).toHaveLength(2);
      for (const entry of entries)
        expect(entry).toMatchObject({
          transaction_type: 'purchase',
          amount_microusd: String(pack.budgetCents * 10_000),
        });

      await expect(replay(db, restoredTo)).resolves.toMatchObject({ outstanding: 0 });
      expect((await ledger(db)).entries).toEqual(entries);
    });
  });

  it('is applied by a later run when a run was cut short, or Stripe did not answer', async () => {
    const bought = event('evt_cut', 'checkout.session.completed', session, BOUGHT);
    delivered = [bought];
    let answers = false;
    scope.stripe = {
      ...stripe,
      events: { ...stripe.events, retrieve: async () => structuredClone(bought) },
      checkout: {
        sessions: {
          retrieve: async () => {
            if (!answers) throw new Error('rate limited');
            return structuredClone(session);
          },
        },
      },
    };
    const state = (db: DatabaseAdapter) =>
      db.query(`select status from public.processed_stripe_events where event_id = 'evt_cut'`);
    const move = (db: DatabaseAdapter, over: string) =>
      db.execute(
        `update public.processed_stripe_events
            set processed_at = now() - interval '2 hours', ${over} where event_id = 'evt_cut'`,
      );
    await onDatabase(async (db) => {
      const restored = await replay(db, new Date((BOUGHT - DAY) * 1000));
      expect(restored).toMatchObject({ replayed: 0, deferred: 0 });
      expect(restored.failed).toHaveLength(1);
      expect(await state(db)).toEqual([{ status: 'failed' }]);

      answers = true;
      await move(db, `status = 'processing', locked_at = now()`);
      await expect(replay(db)).resolves.toMatchObject({ outstanding: 0 });
      await expect(replay(db, new Date(BOUGHT * 1000))).resolves.toMatchObject({
        replayed: 0,
        failed: [],
        deferred: 1,
      });
      await move(db, `status = 'processing', locked_at = now() - interval '11 minutes'`);
      await expect(replay(db)).resolves.toMatchObject({ outstanding: 1, replayed: 1 });
      expect((await ledger(db)).plan).toEqual({ status: 'active', plan_tier: 'premium' });
      await expect(replay(db)).resolves.toMatchObject({ outstanding: 0 });
    });
  });

  it('is found and applied once when Stripe holds no event for it', async () => {
    await onDatabase(async (db) => {
      await expect(recover(db)).resolves.toMatchObject({
        unheld: 1,
        applied: [{ userId: USER, plan: 'premium' }],
        unresolved: [],
      });
      const first = await ledger(db);
      expect(first.plan).toEqual({ status: 'active', plan_tier: 'premium' });
      expect(first.credits).toHaveLength(1);

      await expect(recover(db)).resolves.toMatchObject({ unheld: 0, applied: [] });
      expect(await ledger(db)).toEqual(first);
    });
  });

  it('keeps the recovered plan when Stripe sends the first, unpaid snapshot again', async () => {
    await onDatabase(async (db) => {
      await recover(db);
      const recovered = await ledger(db);
      await db.transaction((tx) =>
        updateSubscriptionFromStripeSubscription(tx, stripe, subscription('incomplete'), {
          eventSequence: BOUGHT,
        }),
      );
      expect(await ledger(db)).toEqual(recovered);
    });
  });

  const dispute = (state: string) =>
    ({
      id: 'dp_lostEvent',
      charge: charge.id,
      amount: 2_000,
      currency: 'usd',
      reason: 'fraudulent',
      status: state,
      created: BOUGHT + DAY,
    }) as unknown as Stripe.Dispute;

  async function loseDispute(db: DatabaseAdapter): Promise<void> {
    charge = chargeWith({ disputed: true });
    await db.transaction((tx) =>
      handleDisputeCreated(tx, stripe, dispute('needs_response'), charge),
    );
    await db.transaction((tx) =>
      handleDisputeOutcome(tx, stripe, dispute('lost'), BOUGHT + 2 * DAY),
    );
  }

  const PURCHASE_EVENTS: [string, () => unknown][] = [
    ['checkout.session.completed', () => session],
    ['customer.subscription.created', () => subscription()],
    ['customer.subscription.updated', () => subscription()],
    ['invoice.paid', () => invoice],
  ];

  it.each(PURCHASE_EVENTS)(
    'grants nothing when %s comes after the payment was refunded',
    async (type, object) => {
      await onDatabase(async (db) => {
        charge = chargeWith({ amount_refunded: 2_000, refunded: true });
        await db.transaction((tx) => handleChargeRefunded(tx, stripe, charge));

        undelivered = [event('evt_replayed', type, object(), BOUGHT)];
        await expect(replay(db)).resolves.toMatchObject({
          replayed: 0,
          needsPerson: [{ id: 'evt_replayed', type }],
        });
        await expect(
          processStripeEvent(db, stripe, event('evt_late', type, object(), BOUGHT)),
        ).resolves.toEqual({ state: 'unprocessable' });
        expect(await ledger(db)).toEqual({ plan: undefined, credits: [], entries: [] });
      });
    },
  );

  it.each(PURCHASE_EVENTS)(
    'gives the allowance less the refunded share when %s comes after a part refund, as on time',
    async (type, object) => {
      const partRefund = chargeWith({ amount_refunded: 1_800 });
      let onTime: Awaited<ReturnType<typeof ledger>> | undefined;
      await onDatabase(async (db) => {
        await db.transaction((tx) => upsertSubscriptionFromSession(tx, stripe, session));
        charge = partRefund;
        await db.transaction((tx) => handleChargeRefunded(tx, stripe, charge));
        onTime = await ledger(db);
      });
      expect(onTime?.credits).toHaveLength(1);

      await onDatabase(async (db) => {
        charge = partRefund;
        await db.transaction((tx) => handleChargeRefunded(tx, stripe, charge));
        await processStripeEvent(db, stripe, event('evt_late', type, object(), BOUGHT));
        expect(await ledger(db)).toEqual(onTime);

        await db.transaction((tx) => handleChargeRefunded(tx, stripe, charge));
        expect(await ledger(db)).toEqual(onTime);
      });
    },
  );

  it.each(PURCHASE_EVENTS)(
    'grants nothing when %s comes after its dispute was lost',
    async (type, object) => {
      await onDatabase(async (db) => {
        await loseDispute(db);
        expect(canceledInStripe).not.toHaveBeenCalled();

        undelivered = [event('evt_replayed', type, object(), BOUGHT)];
        await expect(replay(db)).resolves.toMatchObject({
          replayed: 0,
          needsPerson: [{ id: 'evt_replayed', type }],
        });
        await expect(
          processStripeEvent(db, stripe, event('evt_late', type, object(), BOUGHT)),
        ).resolves.toEqual({ state: 'unprocessable' });
        expect(await ledger(db)).toEqual({ plan: undefined, credits: [], entries: [] });
      });
    },
  );

  it('honours a new purchase of a customer who lost an earlier dispute', async () => {
    await onDatabase(async (db) => {
      await loseDispute(db);
      charge = chargeWith({ id: 'ch_newPurchase' });
      undelivered = [event('evt_new', 'checkout.session.completed', session, BOUGHT)];
      await expect(replay(db)).resolves.toMatchObject({ replayed: 1, needsPerson: [] });
      expect((await ledger(db)).plan).toEqual({ status: 'active', plan_tier: 'premium' });
    });
  });

  it.each(['replay', 'late delivery'])(
    'keeps a plan its dispute ended, whatever purchase event comes again by %s',
    async (how) => {
      await onDatabase(async (db) => {
        await db.transaction((tx) => upsertSubscriptionFromSession(tx, stripe, session));
        await loseDispute(db);
        const ended = await ledger(db);
        expect(ended.plan).toEqual({ status: 'canceled', plan_tier: 'free' });

        // Even while Stripe still shows the subscription active.
        for (const live of ['canceled', 'active']) {
          status = live;
          const again = PURCHASE_EVENTS.map(([type, object]) =>
            event(`evt_${live}_${type}`, type, object(), BOUGHT),
          );
          if (how === 'replay') {
            undelivered = again;
            await replay(db);
          } else {
            for (const entry of again) await processStripeEvent(db, stripe, entry);
          }
          expect(await ledger(db)).toEqual(ended);
        }
        await expect(recover(db)).resolves.toMatchObject({ unheld: 0 });
      });
    },
  );

  it.each(['the webhook', 'the resync'])(
    'keeps an upgrade made after %s turned the plan on, when the checkout comes late',
    async (how) => {
      await onDatabase(async (db) => {
        if (how === 'the resync') await recover(db);
        else {
          await db.transaction((tx) =>
            updateSubscriptionFromStripeSubscription(tx, stripe, subscription(), {
              eventSequence: BOUGHT,
            }),
          );
        }
        livePrice = MAX_PRICE;
        await db.transaction((tx) =>
          updateSubscriptionFromStripeSubscription(tx, stripe, subscription(), {
            eventSequence: NOW,
          }),
        );
        const upgraded = await ledger(db);
        expect(upgraded.plan).toEqual({ status: 'active', plan_tier: 'max' });

        undelivered = [event('evt_sold', 'checkout.session.completed', session, BOUGHT)];
        await expect(replay(db)).resolves.toMatchObject({ replayed: 1 });
        await expect(
          processStripeEvent(
            db,
            stripe,
            event('evt_resent', 'checkout.session.completed', session, BOUGHT),
          ),
        ).resolves.toEqual({ state: 'processed' });
        expect(await ledger(db)).toEqual(upgraded);
      });
    },
  );

  it.each(PURCHASE_EVENTS)(
    'gives no allowance when %s comes after the subscription ended',
    async (type, object) => {
      await onDatabase(async (db) => {
        status = 'canceled';
        for (const id of ['evt_late', 'evt_replayed']) {
          const purchase = event(id, type, object(), BOUGHT);
          undelivered = [purchase];
          if (id === 'evt_late') await processStripeEvent(db, stripe, purchase);
          else await replay(db);
          const { plan, credits, entries } = await ledger(db);
          expect({ plan, credits, entries }).toEqual({
            plan: { status: 'canceled', plan_tier: 'free' },
            credits: [],
            entries: [],
          });
          await expect(
            evaluateManagedComputeSubscriptionAccess(db, USER, plan as never),
          ).resolves.toMatchObject({ allowed: true });
        }
      });
    },
  );

  it('leaves a plan given by hand alone when the ended purchase comes late', async () => {
    await onDatabase(async (db) => {
      await db.execute(
        "insert into public.subscriptions (user_id, status, plan_tier) values ($1, 'active', 'max')",
        [USER],
      );
      status = 'canceled';
      undelivered = PURCHASE_EVENTS.map(([type, object]) =>
        event(`evt_${type}`, type, object(), BOUGHT),
      );
      await replay(db);
      expect((await ledger(db)).plan).toEqual({ status: 'active', plan_tier: 'max' });
    });
  });

  it.each([
    ['refunded', () => (charge = chargeWith({ amount_refunded: 2_000, refunded: true }))],
    ['disputed', () => (charge = chargeWith({ disputed: true }))],
  ])('pays no referral bonus for an invoice whose payment was %s', async (_how, reverse) => {
    await onDatabase(async (db) => {
      await db.execute("insert into public.profiles (id) values ('lost-event-referrer')");
      await db.execute(
        `insert into public.referrals (referrer_id, referred_user_id, referral_code, status)
         values ('lost-event-referrer', $1, 'LOSTEVENT', 'signed_up')`,
        [USER],
      );
      reverse();
      await db.transaction((tx) => handleReferralInvoicePaid(tx, stripe, invoice as never));
      const referral = () =>
        db.query(
          'select status, friend_bonus_grant_id from public.referrals where referred_user_id = $1',
          [USER],
        );
      expect(await referral()).toEqual([{ status: 'signed_up', friend_bonus_grant_id: null }]);

      charge = chargeWith();
      await db.transaction((tx) => handleReferralInvoicePaid(tx, stripe, invoice as never));
      expect(await referral()).toEqual([
        { status: 'converted', friend_bonus_grant_id: expect.any(String) },
      ]);
    });
  });
});
