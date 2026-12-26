// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  FIRST_TOP_UP_LIMIT_USD,
  TOP_UP_CONVERSION,
  TOP_UP_UNITS_PER_USD,
  quoteTopUp,
} from '@agiworkforce/types';
import type Stripe from 'stripe';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type StripeClientModule = typeof import('@/lib/server/stripe-client');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type BillingFaultModule = typeof import('@/lib/services/billing-fault-alert');
type CheckoutSwitchModule = typeof import('@/lib/billing/checkout-switch');
type PolicyGateModule = typeof import('@/lib/services/organization-policy-gate');

/**
 * What a new buyer may buy, by checkout and by auto reload, against real
 * PostgreSQL: `AGI_PAY_PER_USE_TEST_DATABASE_URL` holds the chain up to 0488.
 * Stripe is a stand-in that keeps its sessions and charges.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

const shared = vi.hoisted(() => ({
  db: null as unknown,
  stripe: null as unknown,
  charged: [] as number[],
  receiptEmails: [] as (string | null)[],
  faults: [] as string[],
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => shared.db,
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClient: () => shared.stripe,
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  readStripeBillingInstrument: async () => ({
    currency: 'USD',
    card: { reference: 'pm_1', brand: 'visa', last4: '4242', fingerprint: 'fp_reload' },
    billingEmail: 'old-mailbox@example.com',
  }),
  calculateStripeOffSessionTax: async ({ amount }: { amount: { minorUnits: number } }) => ({
    outcome: 'calculated',
    calculation: { total: amount, taxMinorUnits: 0, reference: 'taxcalc_1', country: 'US' },
  }),
  chargeStripeOffSession: async (input: {
    amount: { currency: string; minorUnits: number };
    metadata: Record<string, string>;
    customerReference: string;
    receiptEmail: string | null;
  }) => {
    shared.charged.push(input.amount.minorUnits);
    shared.receiptEmails.push(input.receiptEmail);
    return {
      outcome: 'created',
      payment: {
        reference: `pi_reload${shared.charged.length}`,
        status: 'succeeded',
        amountReceived: input.amount,
        metadata: input.metadata,
        failureCode: null,
        declineCode: null,
        customerReference: input.customerReference,
        chargeReference: `ch_reload${shared.charged.length}`,
      },
    };
  },
}));
vi.mock('@/lib/services/billing-fault-alert', async (importOriginal) => ({
  ...(await importOriginal<BillingFaultModule>()),
  raiseBillingFault: async ({ key }: { key: string }) => {
    shared.faults.push(key);
  },
}));
vi.mock('@/lib/billing/checkout-switch', async (importOriginal) => ({
  ...(await importOriginal<CheckoutSwitchModule>()),
  checkoutChargesEnabled: async () => true,
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<PolicyGateModule>()),
  evaluateActiveWorkspacePolicy: async () => ({ allowed: true, code: 'unscoped' }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const BUYERS = ['limit-buyer-a', 'limit-buyer-b'] as const;
const [USER, OTHER] = BUYERS;

interface FakeSession {
  id: string;
  customer: string;
  status: 'open' | 'expired' | 'complete';
  metadata: Record<string, string>;
}

let sessions: FakeSession[] = [];
let charges: Partial<Stripe.Charge>[] = [];
/** Runs before the stand-in answers, to make Stripe slow or unreachable. */
let beforeStripeAnswers: () => Promise<void> = async () => undefined;
const stripe = {
  checkout: {
    sessions: {
      retrieve: async (id: string) => sessions.find((session) => session.id === id),
      list: async ({ customer }: { customer: string }) => ({
        data: sessions.filter(
          (session) => session.status === 'open' && session.customer === customer,
        ),
      }),
      expire: async (id: string) => {
        sessions.find((session) => session.id === id)!.status = 'expired';
      },
    },
  },
  charges: {
    list: async ({ created, customer }: { created: { lt: number }; customer: string }) => {
      await beforeStripeAnswers();
      return {
        data: charges.filter(
          (charge) => charge.customer === customer && charge.created! < created.lt,
        ),
        has_more: false,
      };
    },
  },
  subscriptions: {
    retrieve: async (id: string) => {
      await beforeStripeAnswers();
      return { id, status: 'active', metadata: {}, items: { data: [] } };
    },
    update: async (id: string) => ({ id, status: 'active', metadata: {}, items: { data: [] } }),
    cancel: async (id: string) => ({ id, status: 'canceled' }),
  },
} as unknown as Stripe;

let db: DatabaseAdapter;
let purchases: typeof import('@/lib/services/credit-purchase-service');
let credits: typeof import('@/lib/services/prepaid-credit-service');
let webhook: typeof import('@/app/api/stripe-webhook/lib/db');
let events: typeof import('@/app/api/stripe-webhook/lib/handlers');
let disputes: typeof import('@/app/api/stripe-webhook/lib/dispute-events');
let refunds: typeof import('@/app/api/stripe-webhook/lib/refund-events');

const customerOf = (userId: string) => `cus_${userId.replaceAll('-', '')}`;
const open = () => sessions.filter((session) => session.status === 'open');

async function checkoutFor(userId: string, amountUsd: number, key: string) {
  const claim = await purchases.claimCreditCheckout({
    db,
    stripe,
    userId,
    customerId: customerOf(userId),
    amountUsd,
    key,
  });
  if (claim.status !== 'claimed') return claim;
  const session: FakeSession = {
    id: `cs_${sessions.length + 1}`,
    customer: customerOf(userId),
    status: 'open',
    metadata: { type: 'credit_topup', amount_usd: String(amountUsd), attempt: key },
  };
  sessions.push(session);
  if (
    !(await purchases.recordCreditCheckout(db, userId, { key, amountUsd, sessionId: session.id }))
  ) {
    session.status = 'expired';
    return { status: 'opening' as const };
  }
  return claim;
}

async function pay(
  userId: string,
  id: string,
  options: { amountUsd?: number; fingerprint?: string | null; key?: string } = {},
) {
  const quote = quoteTopUp(options.amountUsd ?? 10)!;
  const charge = {
    id: `ch_${id}`,
    amount: quote.priceCents,
    amount_refunded: 0,
    refunded: false,
    disputed: false,
    payment_method_details:
      options.fingerprint === null
        ? { type: 'link', link: { country: 'US' } }
        : { type: 'card', card: { fingerprint: options.fingerprint ?? `fp_${userId}` } },
  };
  const provider = {
    ...stripe,
    paymentIntents: {
      retrieve: async () => ({
        id: `pi_${id}`,
        status: 'succeeded',
        currency: 'usd',
        amount_received: quote.priceCents,
        latest_charge: charge,
      }),
    },
  } as unknown as Stripe;
  await db.transaction((tx) =>
    webhook.handleCreditTopUp(tx, provider, {
      id: `cs_${id}`,
      currency: 'usd',
      customer: customerOf(userId),
      amount_subtotal: quote.priceCents,
      amount_total: quote.priceCents,
      payment_intent: `pi_${id}`,
      customer_details: { address: { country: 'US' } },
      metadata: {
        type: 'credit_topup',
        user_id: userId,
        conversion: TOP_UP_CONVERSION,
        amount_usd: String(quote.amountUsd),
        price_cents: String(quote.priceCents),
        credit_amount_cents: String(quote.budgetCents),
        top_up_units: String(quote.credits),
        auto_reload: 'false',
        turns_on_usage_credits: 'true',
        ...(options.key ? { attempt: options.key } : {}),
      },
    } as unknown as Stripe.Checkout.Session),
  );
}

async function slotOf(userId: string) {
  const [row] = await db.query<{ key: string | null; usd: number | null }>(
    `select credit_checkout_key as key, credit_checkout_usd as usd
       from public.profiles where id = $1`,
    [userId],
  );
  return row;
}

/** Whether a turn of this account could be admitted now, or would have to wait. */
async function accountIsFree(userId: string): Promise<boolean> {
  try {
    await db.transaction(async (tx) => {
      await tx.execute(`select set_config('lock_timeout', '500ms', true)`);
      await credits.lockCreditAccount(tx, userId);
    });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code !== '55P03') throw error;
    return false;
  }
}

/** Runs `work` while Stripe is slow, and says whether the account was locked meanwhile. */
async function whileStripeIsSlow(userId: string, work: () => Promise<unknown>): Promise<boolean> {
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  let asked: () => void = () => undefined;
  const wasAsked = new Promise<void>((resolve) => {
    asked = resolve;
  });
  beforeStripeAnswers = async () => {
    asked();
    await answered;
  };
  const running = work();
  await Promise.race([
    wasAsked,
    running.then(() => {
      throw new Error('Stripe was not asked');
    }),
  ]);
  const free = await accountIsFree(userId);
  answer();
  await running;
  beforeStripeAnswers = async () => undefined;
  return free;
}

async function holdsOf(userId: string): Promise<string[]> {
  const [row] = await db.query<{ holds: string[] }>(
    'select usage_credits_hold_references as holds from public.profiles where id = $1',
    [userId],
  );
  return row?.holds ?? [];
}

const topUpCharge = (id: string, state: Partial<Stripe.Charge> = {}): Stripe.Charge => {
  const quote = quoteTopUp(10)!;
  return {
    id,
    customer: customerOf(USER),
    amount: quote.priceCents,
    amount_refunded: 0,
    refunded: false,
    disputed: false,
    payment_intent: `pi_${id}`,
    metadata: {
      type: 'credit_topup',
      user_id: USER,
      conversion: TOP_UP_CONVERSION,
      amount_usd: String(quote.amountUsd),
      price_cents: String(quote.priceCents),
      credit_amount_cents: String(quote.budgetCents),
      top_up_units: String(quote.credits),
      auto_reload: 'false',
    },
    ...state,
  } as unknown as Stripe.Charge;
};

const charge = (ageDays: number, state: Partial<Stripe.Charge> = {}): Partial<Stripe.Charge> => ({
  id: `ch_age${ageDays}`,
  customer: customerOf(USER),
  created: Math.floor((Date.now() - ageDays * DAY_MS) / 1000),
  status: 'succeeded',
  amount: 2_000,
  amount_refunded: 0,
  disputed: false,
  ...state,
});

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('what an account may buy', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 8,
    });
    shared.db = db;
    shared.stripe = stripe;
    purchases = await import('@/lib/services/credit-purchase-service');
    credits = await import('@/lib/services/prepaid-credit-service');
    webhook = await import('@/app/api/stripe-webhook/lib/db');
    events = await import('@/app/api/stripe-webhook/lib/handlers');
    disputes = await import('@/app/api/stripe-webhook/lib/dispute-events');
    refunds = await import('@/app/api/stripe-webhook/lib/refund-events');
  }, 120_000);

  afterAll(async () => {
    await db?.dispose();
  });

  async function clear() {
    for (const userId of BUYERS) {
      for (const table of [
        'auto_reload_settings',
        'credit_idempotency_keys',
        'expiring_credit_purchases',
        'credit_transactions',
        'token_credits',
        'billing_disputes',
        'subscriptions',
      ]) {
        await db.execute(`delete from public.${table} where user_id = $1`, [userId]);
      }
      await db.execute('delete from public.erasure_tombstones where user_id = $1', [userId]);
      await db.execute('delete from public.profiles where id = $1', [userId]);
    }
  }

  beforeEach(async () => {
    sessions = [];
    charges = [];
    beforeStripeAnswers = async () => undefined;
    shared.charged.length = 0;
    shared.receiptEmails.length = 0;
    shared.faults.length = 0;
    await clear();
    for (const userId of BUYERS) {
      await db.execute(
        'insert into public.profiles (id, email, stripe_customer_id) values ($1, $2, $3)',
        [userId, `${userId}@example.com`, customerOf(userId)],
      );
    }
  });
  afterEach(clear);

  describe('the one open checkout', () => {
    it('stays one when a single key asks for every amount up to the limit', async () => {
      for (let amount = 10; amount <= FIRST_TOP_UP_LIMIT_USD; amount += 1) {
        expect((await checkoutFor(USER, amount, 'one-key-for-all')).status).toBe('claimed');
      }
      expect(open().map((session) => session.metadata['amount_usd'])).toEqual(['50']);
    });

    it('is the same one for the same key and amount, and a new one closes it', async () => {
      await checkoutFor(USER, 30, 'first-attempt');
      const again = await purchases.claimCreditCheckout({
        db,
        stripe,
        userId: USER,
        customerId: customerOf(USER),
        amountUsd: 30,
        key: 'first-attempt',
      });
      expect(again.status).toBe('claimed');
      expect(open()).toHaveLength(1);

      await checkoutFor(USER, 40, 'second-attempt');
      expect(open().map((session) => session.metadata['attempt'])).toEqual(['second-attempt']);
    });

    it('is still one when many requests ask at the same moment', async () => {
      const claims = await Promise.all(
        Array.from({ length: 8 }, (_, index) => checkoutFor(USER, 50, `at-once-${index}`)),
      );
      expect(claims.some((claim) => claim.status === 'claimed')).toBe(true);
      expect(open().length).toBeLessThanOrEqual(1);
    });

    it('waits for a checkout that is paid and not yet credited', async () => {
      await checkoutFor(USER, 50, 'paid-attempt');
      sessions[0]!.status = 'complete';
      expect(await checkoutFor(USER, 50, 'eager-attempt')).toEqual({ status: 'settling' });

      await purchases.clearCreditCheckout(db, USER, { sessionId: 'cs_1' });
      expect((await checkoutFor(USER, 50, 'eager-attempt')).status).toBe('claimed');
    });

    it('is over once its credits are booked, whatever Stripe still says of it', async () => {
      await checkoutFor(USER, 10, 'bought');
      await pay(USER, '1', { key: 'bought' });
      sessions[0]!.status = 'complete';

      // The same request again: Stripe answers it with the session it first made.
      const again = await purchases.claimCreditCheckout({
        db,
        stripe,
        userId: USER,
        customerId: customerOf(USER),
        amountUsd: 10,
        key: 'bought',
      });
      expect(again.status).toBe('claimed');
      const session = { key: 'bought', amountUsd: 10, sessionId: 'cs_1' };
      expect(await purchases.recordCreditCheckout(db, USER, session)).toBe(false);

      await db.execute(
        `update public.profiles set credit_checkout_session_id = 'cs_1' where id = $1`,
        [USER],
      );
      expect((await checkoutFor(USER, 20, 'next')).status).toBe('claimed');
    });

    it('is named by its key and its amount together', async () => {
      const claim = (amountUsd: number) =>
        purchases.claimCreditCheckout({
          db,
          stripe,
          userId: USER,
          customerId: customerOf(USER),
          amountUsd,
          key: 'one-key',
        });
      expect((await claim(20)).status).toBe('claimed');
      await db.execute(
        `update public.profiles set credit_checkout_started_at = now() - interval '3 minutes' where id = $1`,
        [USER],
      );
      expect((await claim(30)).status).toBe('claimed');

      const late = { key: 'one-key', amountUsd: 20, sessionId: 'cs_late' };
      expect(await purchases.recordCreditCheckout(db, USER, late)).toBe(false);
      await purchases.clearCreditCheckout(db, USER, { key: 'one-key', amountUsd: 20 });
      expect(await slotOf(USER)).toEqual({ key: 'one-key', usd: 30 });
      await purchases.clearCreditCheckout(db, USER, { key: 'one-key', amountUsd: 30 });
      expect(await slotOf(USER)).toEqual({ key: null, usd: null });
    });

    it('is free again when Stripe says it expired', async () => {
      await checkoutFor(USER, 50, 'abandoned');
      const room = () =>
        db.transaction((tx) =>
          purchases.creditPurchaseRoomUsd(tx, USER, { settled: false, excluding: 'reload' }),
        );
      expect(await room()).toBe(0);
      const expired = {
        id: 'evt_expired',
        type: 'checkout.session.expired',
        created: Math.floor(Date.now() / 1000),
        data: {
          object: {
            id: 'cs_1',
            status: 'expired',
            metadata: {
              type: 'credit_topup',
              user_id: USER,
              attempt: 'abandoned',
              amount_usd: '50',
            },
          },
        },
      } as unknown as Stripe.Event;
      await db.transaction((tx) => events.dispatchStripeEvent(tx, stripe, expired));
      expect(await slotOf(USER)).toEqual({ key: null, usd: null });
      expect(await room()).toBe(FIRST_TOP_UP_LIMIT_USD);
    });

    it('closes what an unanswered creation left at Stripe, once it had time to answer', async () => {
      await checkoutFor(USER, 50, 'crashed');
      await db.execute(
        'update public.profiles set credit_checkout_session_id = null where id = $1',
        [USER],
      );
      expect((await checkoutFor(USER, 50, 'later')).status).toBe('opening');
      await db.execute(
        `update public.profiles set credit_checkout_started_at = now() - interval '3 minutes' where id = $1`,
        [USER],
      );
      expect((await checkoutFor(USER, 50, 'later')).status).toBe('claimed');
      expect(open().map((session) => session.metadata['attempt'])).toEqual(['later']);
    });
  });

  describe('a payment that has settled', () => {
    const claim = () => checkoutFor(USER, 100, `ask-${sessions.length}`);

    it('is a card payment of its own age, however old the account or its plan row is', async () => {
      await db.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_customer_id, created_at, current_period_start, current_period_end)
         values ($1, 'premium', 'active', $2, now() - interval '2 years', now(), now() + interval '1 month')`,
        [USER, customerOf(USER)],
      );
      charges = [charge(0)];
      expect((await claim()).status).toBe('over_limit');
      charges = [charge(0), charge(8)];
      expect((await claim()).status).toBe('claimed');
    });

    it('is not undone by the refund or the dispute of another one', async () => {
      charges = [charge(30, { amount_refunded: 2_000 }), charge(20, { disputed: true })];
      expect((await claim()).status).toBe('over_limit');
      charges.push(charge(10));
      expect((await claim()).status).toBe('claimed');
    });
  });

  describe('auto reload', () => {
    async function switchOnReload(amountUsd: number) {
      const [subscription] = await db.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id,
            current_period_start, current_period_end)
         values ($1, 'premium', 'active', $2, 'sub_limitbuyer', now(), now() + interval '30 days')
         returning id`,
        [USER, customerOf(USER)],
      );
      await db.query(
        `select public.get_or_create_credit_account_microusd($1, $2, now(), now() + interval '30 days', 10000000)`,
        [USER, subscription!.id],
      );
      await db.execute(
        `insert into public.auto_reload_settings
           (user_id, enabled, threshold_credits, amount_usd, consent_version, consent_accepted_at,
            consent_amount_usd, consent_threshold_credits, consent_card_brand, consent_card_last4)
         values ($1, true, 500, $2::integer, 'fixture', now(), $2::integer, 500, 'visa', '4242')`,
        [USER, amountUsd],
      );
    }

    it('charges a new buyer no more than the checkout would let them buy', async () => {
      const reload = await import('@/lib/services/auto-reload-service');
      await switchOnReload(1_000);
      for (let sweep = 0; sweep < 2; sweep += 1) {
        expect((await reload.sweepAutoReloads(Date.now() + 20_000)).outcomes).toEqual({
          purchase_limit: 1,
        });
      }
      expect(shared.charged).toEqual([]);

      charges = [charge(9)];
      expect((await reload.sweepAutoReloads(Date.now() + 20_000)).outcomes).toEqual({ charged: 1 });
      expect(shared.charged).toHaveLength(1);
      expect(shared.receiptEmails).toEqual([`${USER}@example.com`]);
    });

    it('and an open checkout count against the same room', async () => {
      const reload = await import('@/lib/services/auto-reload-service');
      await switchOnReload(30);
      expect((await checkoutFor(USER, 40, 'beside-reload')).status).toBe('claimed');
      expect((await reload.sweepAutoReloads(Date.now() + 20_000)).outcomes).toEqual({
        purchase_limit: 1,
      });

      await purchases.clearCreditCheckout(db, USER, { sessionId: 'cs_1' });
      await db.execute(
        `update public.auto_reload_settings
            set reload_attempt_id = gen_random_uuid(), reload_lease_expires_at = now() + interval '10 minutes'
          where user_id = $1`,
        [USER],
      );
      expect(await checkoutFor(USER, 40, 'while-reloading')).toMatchObject({
        status: 'over_limit',
        roomUsd: 20,
      });
    });
  });

  describe('as the payment is credited', () => {
    it('holds a purchase that passed the limit until it is a week old', async () => {
      for (let pack = 1; pack <= 5; pack += 1) await pay(USER, `within${pack}`);
      expect(await holdsOf(USER)).toEqual([]);
      await pay(USER, 'sixth');
      expect(await holdsOf(USER)).toEqual(['limit:cs_sixth']);

      expect(await purchases.releaseSettledPurchaseHolds(db, 100)).toEqual({
        released: 0,
        failed: 0,
      });
      await db.execute(
        `update public.credit_transactions set created_at = now() - interval '8 days' where user_id = $1`,
        [USER],
      );
      expect((await purchases.releaseSettledPurchaseHolds(db, 100)).released).toBe(1);
      expect(await holdsOf(USER)).toEqual([]);
    });

    it('counts one card across the accounts it pays for, and stores only its keyed hash', async () => {
      for (let pack = 1; pack <= 4; pack += 1) {
        await pay(USER, `card${pack}`, { fingerprint: 'fp_shared' });
      }
      await pay(OTHER, 'otherwithin', { fingerprint: 'fp_shared' });
      expect(await holdsOf(OTHER)).toEqual([]);
      await pay(OTHER, 'otherpast', { fingerprint: 'fp_shared' });
      expect(await holdsOf(OTHER)).toEqual(['limit:cs_otherpast']);
      expect(await holdsOf(USER)).toEqual([]);

      const [stored] = await db.query<{ metadata: string }>(
        `select string_agg(metadata::text, ' ') as metadata
           from public.credit_transactions where user_id = any($1::text[])`,
        [[USER, OTHER]],
      );
      expect(stored!.metadata).toContain('card_hash');
      expect(stored!.metadata).not.toContain('fp_shared');
    });

    it('holds a payment that names no card until it settles, however small it is', async () => {
      await pay(USER, 'bylink', { fingerprint: null });
      expect(await holdsOf(USER)).toEqual(['limit:cs_bylink']);

      charges = [charge(9, { customer: customerOf(OTHER) })];
      await pay(OTHER, 'settledlink', { fingerprint: null });
      expect(await holdsOf(OTHER)).toEqual([]);
    });

    it('waits for Stripe instead of taking its silence for an unsettled buyer', async () => {
      charges = [charge(9)];
      beforeStripeAnswers = async () => {
        throw Object.assign(new Error('Stripe is unavailable'), { statusCode: 503 });
      };
      await expect(pay(USER, 'big', { amountUsd: 100 })).rejects.toThrow('Stripe is unavailable');
      expect(await purchases.isCreditPurchaseApplied(db, USER, 'cs_big')).toBe(false);
      expect(await holdsOf(USER)).toEqual([]);

      const refunded = topUpCharge('ch_refunded', { amount_refunded: 1_000, refunded: true });
      await db.transaction((tx) => refunds.handleChargeRefunded(tx, stripe, refunded));

      beforeStripeAnswers = async () => undefined;
      await pay(USER, 'big', { amountUsd: 100 });
      expect(await purchases.isCreditPurchaseApplied(db, USER, 'cs_big')).toBe(true);
      expect(await holdsOf(USER)).toEqual([]);
    });

    it('never makes a turn wait for Stripe: a purchase, a dispute and its end', async () => {
      await db.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id,
            current_period_start, current_period_end)
         values ($1, 'premium', 'active', $2, 'sub_slowstripe', now(), now() + interval '1 month')`,
        [USER, customerOf(USER)],
      );
      expect(await whileStripeIsSlow(USER, () => pay(USER, 'slow'))).toBe(true);

      const disputed = topUpCharge('ch_slow');
      const dispute = (status: string) =>
        ({
          id: 'dp_slow',
          charge: disputed.id,
          amount: 1_000,
          currency: 'usd',
          reason: 'fraudulent',
          status,
          created: Math.floor(Date.now() / 1000),
        }) as unknown as Stripe.Dispute;
      expect(
        await whileStripeIsSlow(USER, () =>
          db.transaction((tx) =>
            disputes.handleDisputeCreated(tx, stripe, dispute('needs_response'), disputed),
          ),
        ),
      ).toBe(true);
      expect(await holdsOf(USER)).toEqual(['ch_slow']);
      expect(
        await whileStripeIsSlow(USER, () =>
          db.transaction((tx) =>
            disputes.handleDisputeOutcome(tx, stripe, dispute('won'), Date.now() / 1000),
          ),
        ),
      ).toBe(true);
      expect(await holdsOf(USER)).toEqual([]);
    });

    it('changes nothing for a dispute or its end while Stripe is unreachable', async () => {
      await db.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id,
            current_period_start, current_period_end)
         values ($1, 'premium', 'active', $2, 'sub_deadstripe', now(), now() + interval '1 month')`,
        [USER, customerOf(USER)],
      );
      const disputed = topUpCharge('ch_dead');
      const deliver = (status: string) => {
        const dispute = {
          id: 'dp_dead',
          charge: disputed.id,
          amount: 1_000,
          currency: 'usd',
          reason: 'fraudulent',
          status,
          created: Math.floor(Date.now() / 1000),
        } as unknown as Stripe.Dispute;
        return db.transaction((tx) =>
          status === 'needs_response'
            ? disputes.handleDisputeCreated(tx, stripe, dispute, disputed)
            : disputes.handleDisputeOutcome(tx, stripe, dispute, Date.now() / 1000),
        );
      };
      const planStatus = async () =>
        (
          await db.query<{ status: string }>(
            'select status from public.subscriptions where user_id = $1',
            [USER],
          )
        )[0]?.status;
      const unreachable = async () => {
        throw Object.assign(new Error('Stripe is unavailable'), { statusCode: 503 });
      };

      beforeStripeAnswers = unreachable;
      await expect(deliver('needs_response')).rejects.toThrow('Stripe is unavailable');
      expect([await holdsOf(USER), await planStatus()]).toEqual([[], 'active']);
      beforeStripeAnswers = async () => undefined;
      await deliver('needs_response');
      expect([await holdsOf(USER), await planStatus()]).toEqual([['ch_dead'], 'past_due']);

      beforeStripeAnswers = unreachable;
      await expect(deliver('won')).rejects.toThrow('Stripe is unavailable');
      expect([await holdsOf(USER), await planStatus()]).toEqual([['ch_dead'], 'past_due']);
      beforeStripeAnswers = async () => undefined;
      await deliver('won');
      expect([await holdsOf(USER), await planStatus()]).toEqual([[], 'active']);
    });

    it('asks again when a refund is booked between reading the charge and crediting it', async () => {
      charges = [charge(9)];
      const refunded = topUpCharge('ch_raced', { amount_refunded: 1_000, refunded: true });
      beforeStripeAnswers = async () => {
        beforeStripeAnswers = async () => undefined;
        await db.transaction((tx) => refunds.handleChargeRefunded(tx, stripe, refunded));
      };
      await expect(pay(USER, 'raced')).rejects.toThrow('has to come again');
      expect(await purchases.isCreditPurchaseApplied(db, USER, 'cs_raced')).toBe(false);
    });

    it('takes the account before any of its rows, so a dispute and a purchase never lock each other out', async () => {
      const disputed = topUpCharge('ch_order');
      const dispute = {
        id: 'dp_order',
        charge: disputed.id,
        amount: 1_000,
        currency: 'usd',
        reason: 'fraudulent',
        status: 'needs_response',
        created: Math.floor(Date.now() / 1000),
      } as unknown as Stripe.Dispute;
      const waiting = (work: (tx: DatabaseAdapter) => Promise<unknown>) =>
        db.transaction(async (purchase) => {
          await credits.lockCreditAccount(purchase, USER);
          const other = db.transaction(work);
          await new Promise((resolve) => setTimeout(resolve, 400));
          await purchase.execute(`select set_config('lock_timeout', '1s', true)`);
          await purchase.execute(`update public.profiles set updated_at = now() where id = $1`, [
            USER,
          ]);
          return { other };
        });
      const created = await waiting((tx) =>
        disputes.handleDisputeCreated(tx, stripe, dispute, disputed),
      );
      await created.other;
      const lost = { ...dispute, status: 'lost' } as Stripe.Dispute;
      const closed = await waiting((tx) =>
        disputes.handleDisputeOutcome(tx, stripe, lost, Date.now() / 1000),
      );
      await closed.other;
      expect(await holdsOf(USER)).toEqual(['ch_order']);
    });

    it('leaves a payment that came after the account was erased to a person', async () => {
      await db.execute('delete from public.profiles where id = $1', [USER]);
      await db.execute(
        'insert into public.erasure_tombstones (user_id, erased_at) values ($1, now())',
        [USER],
      );
      await expect(pay(USER, 'erased')).rejects.toMatchObject({
        name: 'OperatorSettlesStripeEventError',
        message:
          'Payment pi_erased (10.00 USD) came after its account was erased; refund it in Stripe',
      });
      expect(shared.faults).toEqual(['erased-buyer:pi_erased']);
      expect(await db.query('select 1 from public.profiles where id = $1', [USER])).toEqual([]);
    });

    it('empties the checkout slot, so the next purchase can start', async () => {
      await checkoutFor(USER, 10, 'credited-attempt');
      await pay(USER, '1');
      const [row] = await db.query<{ key: string | null }>(
        'select credit_checkout_key as key from public.profiles where id = $1',
        [USER],
      );
      expect(row?.key).toBeNull();
      expect(
        (await credits.readCreditAccess(db, USER, 'free')).availableMicrousd % TOP_UP_UNITS_PER_USD,
      ).toBe(0);
    });
  });
});
