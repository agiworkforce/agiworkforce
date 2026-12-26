// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';
import type Stripe from 'stripe';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * A plan that ends before its period does, against real PostgreSQL with the whole
 * chain. The balance and admission read the open period that ends last, so the
 * period of the ended plan must close with it. What is left of each purchase goes
 * with the credits, also on a renewal. Every case rolls back.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

const bound = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const actual = await importOriginal<NeonDbModule>();
  return { ...actual, getNeonDb: () => bound.db ?? actual.getNeonDb() };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));

const USER = 'ended-plan-member';
const OWNER = 'ended-plan-owner';
const OWN_ALLOWANCE = 50_000_000;
const SEAT_ALLOWANCE = 20_000_000;
const BOUGHT = 3_000_000;
const BONUS = 1_000_000;
const PACK_CHARGE = 'ch_ended_plan_pack';
const PRICE_CENTS = 2_000;
const OWN_PERIOD_END = Math.floor(Date.now() / 1_000) + 27 * 86_400;

class RolledBack extends Error {}

let service: DatabaseAdapter;
let handlers: typeof import('@/app/api/stripe-webhook/lib/handlers');
let refunds: typeof import('@/app/api/stripe-webhook/lib/refund-events');
let credits: typeof import('@/lib/services/credit-service');

const refundedCharge = {
  id: 'ch_ended_plan',
  customer: 'cus_ended_plan',
  payment_intent: 'pi_ended_plan',
  amount: PRICE_CENTS,
  amount_refunded: PRICE_CENTS,
  refunded: true,
  metadata: {},
  refunds: { data: [], has_more: false },
} as unknown as Stripe.Charge;

const stripe = {
  subscriptions: { retrieve: async () => ({ status: 'canceled' }) },
  invoicePayments: {
    list: async () => ({
      has_more: false,
      data: [
        {
          id: 'inpay_ended_plan',
          status: 'paid',
          amount_paid: PRICE_CENTS,
          payment: { type: 'payment_intent', payment_intent: 'pi_ended_plan' },
          invoice: {
            id: 'in_ended_plan',
            status: 'paid',
            customer: 'cus_ended_plan',
            amount_paid: PRICE_CENTS,
            amount_remaining: 0,
            billing_reason: 'subscription_create',
            parent: { subscription_details: { subscription: 'sub_ended_plan' } },
            lines: { has_more: false, data: [{ period: { end: OWN_PERIOD_END } }] },
          },
        },
      ],
    }),
  },
} as unknown as Stripe;

async function rolledBack(run: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await service.transaction(async (db) => {
      bound.db = db;
      await db.execute(
        `insert into public.profiles (id, stripe_customer_id)
         values ($1, 'cus_ended_plan'), ($2, null)`,
        [USER, OWNER],
      );
      await run(db);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  } finally {
    bound.db = undefined;
  }
}

async function openOwnPlan(db: DatabaseAdapter): Promise<string> {
  const [plan] = await db.query<{ id: string }>(
    `insert into public.subscriptions
       (user_id, plan_tier, status, stripe_customer_id, stripe_subscription_id,
        current_period_start, current_period_end)
     values ($1, 'premium', 'active', 'cus_ended_plan', 'sub_ended_plan',
             now() - interval '3 days', to_timestamp($2))
     returning id`,
    [USER, OWN_PERIOD_END],
  );
  await db.query(
    `select public.get_or_create_credit_account_microusd(
       $1, $2, now() - interval '3 days', to_timestamp($3), $4)`,
    [USER, plan!.id, OWN_PERIOD_END, OWN_ALLOWANCE],
  );
  return plan!.id;
}

async function openSeat(db: DatabaseAdapter): Promise<void> {
  const [seat] = await db.query<{ id: string }>(
    `insert into public.subscriptions
       (user_id, plan_tier, status, current_period_start, current_period_end)
     values ($1, 'team', 'active', now() - interval '15 days', now() + interval '15 days')
     returning id`,
    [OWNER],
  );
  await db.query(
    `select public.get_or_create_credit_account_microusd(
       $1, $2, now() - interval '15 days', now() + interval '15 days', $3)`,
    [USER, seat!.id, SEAT_ALLOWANCE],
  );
}

async function giveCredits(db: DatabaseAdapter): Promise<void> {
  await db.query(
    `select public.add_credits_microusd($1::text, account.id, $2::bigint, 'Credit pack', 'purchase',
              jsonb_build_object('purchase_country', 'US', 'charge_id', $3::text,
                                 'purchase_expires_at', (now() + interval '12 months')::text))
       from public.token_credits account
      where account.user_id = $1 order by account.period_end desc limit 1`,
    [USER, BOUGHT, PACK_CHARGE],
  );
  await db.execute(
    `insert into public.bonus_credit_grants
       (user_id, source, microusd_per_credit, granted_microusd, remaining_microusd, reference_id, expires_at)
     values ($1, 'referral_friend', $3, $2, $2, 'ended-plan', now() + interval '60 days')`,
    [USER, BONUS, MICROUSD_PER_CREDIT],
  );
  await db.query('select * from public.reconcile_bonus_credit_grants($1)', [USER]);
}

async function prepaidBalance(db: DatabaseAdapter) {
  const [row] = await db.query<{ purchased: string; expiring: string; bonus: string }>(
    `select purchased_microusd::text as purchased, bonus_microusd::text as bonus,
            expiring_purchased_microusd::text as expiring
       from public.prepaid_credit_balances_microusd($1)`,
    [USER],
  );
  return {
    purchased: Number(row?.purchased),
    expiring: Number(row?.expiring),
    bonus: Number(row?.bonus),
  };
}

const refundThePlan = (db: DatabaseAdapter) =>
  refunds.handleChargeRefunded(db, stripe, refundedCharge);

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('the credit period of a plan that ends early', () => {
  beforeAll(async () => {
    service = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 2,
    });
    handlers = await import('@/app/api/stripe-webhook/lib/handlers');
    refunds = await import('@/app/api/stripe-webhook/lib/refund-events');
    credits = await import('@/lib/services/credit-service');
  }, 120_000);

  afterAll(async () => {
    await service?.dispose();
  });

  it('gives a seat member the whole allowance of the seat once their own plan is refunded', async () => {
    await rolledBack(async (db) => {
      await openOwnPlan(db);
      await openSeat(db);

      await refundThePlan(db);

      const balance = await credits.CreditService.getBalance(db, USER);
      expect(balance?.credits_remaining_microusd).toBe(SEAT_ALLOWANCE);
      expect(Date.parse(String(balance?.period_end))).toBeLessThan(OWN_PERIOD_END * 1_000);
    });
  });

  it('moves bought and given credits to the seat, once however often the event comes', async () => {
    await rolledBack(async (db) => {
      await openOwnPlan(db);
      await openSeat(db);
      await giveCredits(db);

      await refundThePlan(db);
      await refundThePlan(db);

      const balance = await credits.CreditService.getBalance(db, USER);
      expect(balance?.credits_remaining_microusd).toBe(SEAT_ALLOWANCE + BOUGHT + BONUS);
      expect(await prepaidBalance(db)).toEqual({
        purchased: BOUGHT,
        expiring: BOUGHT,
        bonus: BONUS,
      });
    });
  });

  it('keeps bought and given credits spendable for a person who goes back to Free', async () => {
    await rolledBack(async (db) => {
      await openOwnPlan(db);
      await giveCredits(db);

      await refundThePlan(db);

      const balance = await credits.CreditService.getBalance(db, USER);
      expect(balance?.credits_remaining_microusd).toBe(BOUGHT + BONUS);
      expect(await prepaidBalance(db)).toEqual({
        purchased: BOUGHT,
        expiring: BOUGHT,
        bonus: BONUS,
      });
    });
  });

  it('keeps what is left of a purchase through a renewal, so a lost dispute can still take it', async () => {
    await rolledBack(async (db) => {
      const plan = await openOwnPlan(db);
      await giveCredits(db);

      await db.query(
        `select public.get_or_create_credit_account_microusd(
           $1, $2, to_timestamp($3), to_timestamp($3) + interval '30 days', $4)`,
        [USER, plan, OWN_PERIOD_END, OWN_ALLOWANCE],
      );

      expect(await prepaidBalance(db)).toEqual({
        purchased: BOUGHT,
        expiring: BOUGHT,
        bonus: BONUS,
      });
      const [lost] = await db.query<{ taken: string }>(
        `select public.retire_credit_purchase_microusd($1, $2, 'dp_ended_plan')::text as taken`,
        [USER, PACK_CHARGE],
      );
      expect(Number(lost?.taken)).toBe(BOUGHT);
      expect(await prepaidBalance(db)).toEqual({ purchased: 0, expiring: 0, bonus: BONUS });
    });
  });

  it('closes the period of a subscription Stripe ends before its time', async () => {
    await rolledBack(async (db) => {
      await openOwnPlan(db);
      await openSeat(db);

      await handlers.dispatchStripeEvent(db, stripe, {
        id: 'evt_ended_plan',
        type: 'customer.subscription.deleted',
        created: Math.floor(Date.now() / 1_000),
        data: { object: { id: 'sub_ended_plan', canceled_at: null } },
      } as unknown as Stripe.Event);

      const balance = await credits.CreditService.getBalance(db, USER);
      expect(balance?.credits_remaining_microusd).toBe(SEAT_ALLOWANCE);
    });
  });
});
