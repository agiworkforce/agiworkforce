// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  MICROUSD_PER_CREDIT,
  TOP_UP_CONVERSION,
  getDefaultModelFor,
  getModelMetadataById,
  quoteTopUp,
} from '@agiworkforce/types';
import type Stripe from 'stripe';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');

/**
 * Buying and spending credits with no plan, against real PostgreSQL:
 * `AGI_PAY_PER_USE_TEST_DATABASE_URL` holds the chain up to 0488. Every case
 * rolls back.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

const lever = vi.hoisted(() => ({ on: true }));
vi.mock('server-only', () => ({}));
type NeonDbModule = typeof import('@/lib/server/neon-db');
const bound = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const actual = await importOriginal<NeonDbModule>();
  return { ...actual, getNeonDb: () => bound.db ?? actual.getNeonDb() };
});
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  platformLeverOn: async () => lever.on,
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
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

const USER = 'credits-without-a-plan';
const HASH = 'a'.repeat(64);
const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;
const PACK = quoteTopUp(10)!;
const PACK_MICROUSD = PACK.budgetCents * 10_000;

class RolledBack extends Error {}

let service: DatabaseAdapter;
let webhook: typeof import('@/app/api/stripe-webhook/lib/db');
let credits: typeof import('@/lib/services/prepaid-credit-service');
let usage: typeof import('@/lib/services/managed-usage-request-service');
let refunds: typeof import('@/app/api/stripe-webhook/lib/refund-events');
let disputes: typeof import('@/app/api/stripe-webhook/lib/dispute-events');
let operator: typeof import('@/features/admin/services/operator-metrics');
let scope: typeof import('@/lib/server/claimed-user-scope-db');
let subscriptions: typeof import('@/lib/services/subscription-service');
let prepaid: typeof import('@/lib/services/bonus-credit-service');

function checkout(id: string, userId = USER): Stripe.Checkout.Session {
  return {
    id,
    currency: 'usd',
    amount_subtotal: PACK.priceCents,
    amount_total: PACK.priceCents,
    payment_intent: `pi_${id}`,
    customer_details: { address: { country: 'US' } },
    metadata: {
      type: 'credit_topup',
      user_id: userId,
      conversion: TOP_UP_CONVERSION,
      amount_usd: String(PACK.amountUsd),
      price_cents: String(PACK.priceCents),
      credit_amount_cents: String(PACK.budgetCents),
      top_up_units: String(PACK.credits),
      auto_reload: 'false',
      turns_on_usage_credits: 'true',
    },
  } as unknown as Stripe.Checkout.Session;
}

const stripe = {
  paymentIntents: {
    retrieve: async (id: string) => ({
      id,
      status: 'succeeded',
      currency: 'usd',
      amount_received: PACK.priceCents,
      latest_charge: {
        id: `ch_of_${id}`,
        amount: PACK.priceCents,
        amount_refunded: 0,
        disputed: false,
        payment_method_details: { type: 'card', card: { fingerprint: `fp_of_${id}` } },
      },
    }),
  },
} as unknown as Stripe;

async function rolledBack(run: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await service.transaction(async (db) => {
      bound.db = db;
      await db.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await db.execute(
        `insert into public.profiles (id, email) values ($1, 'buyer@example.com')
         on conflict (id) do nothing`,
        [USER],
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

async function balance(db: DatabaseAdapter) {
  const [row] = await db.query<{
    accounts: string;
    allocated: string | null;
    used: string | null;
    purchased: string | null;
  }>(
    `select count(*) as accounts,
            max(credits_allocated_microusd) as allocated,
            max(credits_used_microusd) as used,
            max(top_up_allocated_microusd) as purchased
       from public.token_credits where user_id = $1`,
    [USER],
  );
  return {
    accounts: Number(row?.accounts),
    allocated: Number(row?.allocated),
    used: Number(row?.used),
    purchased: Number(row?.purchased),
  };
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('credits bought with no plan', () => {
  beforeAll(async () => {
    service = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 6,
    });
    webhook = await import('@/app/api/stripe-webhook/lib/db');
    credits = await import('@/lib/services/prepaid-credit-service');
    usage = await import('@/lib/services/managed-usage-request-service');
    refunds = await import('@/app/api/stripe-webhook/lib/refund-events');
    disputes = await import('@/app/api/stripe-webhook/lib/dispute-events');
    operator = await import('@/features/admin/services/operator-metrics');
    scope = await import('@/lib/server/claimed-user-scope-db');
    subscriptions = await import('@/lib/services/subscription-service');
    prepaid = await import('@/lib/services/bonus-credit-service');
  }, 120_000);

  afterAll(async () => {
    await service?.dispose();
  });

  it('credits the pack the person paid for although no plan ever opened a period', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_first'));

      expect(await balance(db)).toEqual({
        accounts: 1,
        allocated: PACK_MICROUSD,
        used: 0,
        purchased: PACK_MICROUSD,
      });
      expect(await credits.readCreditAccess(db, USER, 'free')).toEqual({
        open: true,
        availableMicrousd: PACK_MICROUSD,
      });
    });
  });

  it('credits it once however often Stripe delivers the event', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_replayed'));
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_replayed'));

      expect((await balance(db)).purchased).toBe(PACK_MICROUSD);
    });
  });

  it('never gives Free’s own allowance a second time in the paid ledger', async () => {
    await rolledBack(async (db) => {
      const [subscription] = await db.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, current_period_start, current_period_end)
         values ($1, 'free', 'active', now(), now() + interval '1 month') returning id`,
        [USER],
      );
      await expect(
        subscriptions.SubscriptionService.allocateCreditsForPeriod(
          USER,
          subscription!.id,
          'free',
          new Date(),
          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          { db, stripePriceId: null },
        ),
      ).resolves.toBe('');
      expect((await balance(db)).accounts).toBe(0);

      await webhook.handleCreditTopUp(db, stripe, checkout('cs_free_row'));
      expect(await balance(db)).toMatchObject({ accounts: 1, allocated: PACK_MICROUSD });
    });
  });

  it('spends what a turn cost, refuses one the balance does not cover, and charges nothing for it', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_spend'));
      const reserve = (idempotencyKey: string, estimatedCostMicrousd: number) =>
        usage.reserveManagedUsageRequest({
          db,
          userId: USER,
          idempotencyKey,
          requestHash: HASH,
          provider: MODEL.provider,
          model: MODEL.id,
          estimatedCostMicrousd,
          planTier: credits.CREDIT_TURN_PLAN,
          isFlagship: true,
          funding: 'extra_usage',
        });

      const turn = await reserve('credit-turn-0001', 500_000);
      expect(turn.fundedByUsageCredits).toBe(true);
      await usage.markManagedUsageProviderStarted(turn);
      await usage.finalizeManagedUsageRequest({
        ...turn,
        outcome: 'completed',
        actualCostMicrousd: 300_000,
      });
      expect((await credits.readCreditAccess(db, USER, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD - 300_000,
      );

      await expect(reserve('credit-turn-0002', PACK_MICROUSD)).rejects.toMatchObject({
        code: 'extra_usage_required',
      });
      expect((await credits.readCreditAccess(db, USER, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD - 300_000,
      );
    });
  });

  it('stops a long task between two steps when the balance ends, and charges the finished ones', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_steps'));
      const task = await usage.reserveManagedUsageRequest({
        db,
        userId: USER,
        idempotencyKey: 'credit-task-0001',
        requestHash: HASH,
        provider: MODEL.provider,
        model: MODEL.id,
        estimatedCostMicrousd: Math.floor(PACK_MICROUSD * 0.5),
        planTier: credits.CREDIT_TURN_PLAN,
        isFlagship: false,
        funding: 'extra_usage',
      });
      await usage.markManagedUsageProviderStarted(task);
      const step = (n: number, share: number) =>
        usage.reserveManagedUsageProviderStep({
          reservation: task,
          operationKey: `provider:${n}`,
          estimatedCostMicrousd: Math.floor(PACK_MICROUSD * share),
          planTier: credits.CREDIT_TURN_PLAN,
          isFlagship: false,
        });
      expect((await step(1, 0.5)).operationResult).toBe('covered');
      expect((await step(2, 0.4)).operationResult).toBe('extended');
      await expect(step(3, 0.4)).rejects.toMatchObject({
        code: 'usage_credits_spent',
        status: 402,
      });

      const spent = Math.floor(PACK_MICROUSD * 0.7);
      await usage.finalizeManagedUsageRequest({
        ...task,
        outcome: 'completed',
        actualCostMicrousd: spent,
      });
      expect((await credits.readCreditAccess(db, USER, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD - spent,
      );
    });
  });

  it('pays for nothing while a purchase is under review, and gives back exactly what was there', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_held'));
      await credits.holdUsageCredits(db, USER, 'ch_warned');
      expect((await credits.readCreditAccess(db, USER, 'free')).open).toBe(false);

      expect(await credits.releaseUsageCredits(db, USER, 'ch_other')).toBe(false);
      await credits.holdUsageCredits(db, USER, 'ch_second');
      await credits.holdUsageCredits(db, USER, 'ch_second');
      expect(await credits.releaseUsageCredits(db, USER, 'ch_second')).toBe(false);
      expect((await credits.readCreditAccess(db, USER, 'free')).open).toBe(false);
      expect(await credits.releaseUsageCredits(db, USER, 'ch_warned')).toBe(true);
      expect((await credits.readCreditAccess(db, USER, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD,
      );
    });
  });

  it('pays for nothing while the release switch is off, and keeps the balance', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_switch'));
      lever.on = false;
      try {
        expect((await credits.readCreditAccess(db, USER, 'free')).open).toBe(false);
      } finally {
        lever.on = true;
      }
      expect((await balance(db)).purchased).toBe(PACK_MICROUSD);
    });
  });

  it('moves the balance to a plan that starts, and leaves none of it behind', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_subscribe'));
      const [subscription] = await db.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, current_period_start, current_period_end)
         values ($1, 'premium', 'active', now(), now() + interval '20 days') returning id`,
        [USER],
      );
      const accountId = await subscriptions.SubscriptionService.allocateCreditsForPeriod(
        USER,
        subscription!.id,
        'premium',
        new Date(),
        new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        { db, stripePriceId: null },
      );
      const rows = await db.query<{ id: string; purchased: string; open: boolean }>(
        `select id, top_up_allocated_microusd as purchased, period_end > now() as open
           from public.token_credits where user_id = $1`,
        [USER],
      );
      const moved = rows.find((row) => row.id === accountId);
      expect(Number(moved?.purchased)).toBe(PACK_MICROUSD);
      expect(rows.filter((row) => row.open).map((row) => row.id)).toEqual([accountId]);
    });
  });

  async function planRow(db: DatabaseAdapter, userId: string, tier = 'premium'): Promise<string> {
    const [row] = await db.query<{ id: string }>(
      `insert into public.subscriptions
         (user_id, plan_tier, status, current_period_start, current_period_end)
       values ($1, $2, 'active', now(), now() + interval '20 days') returning id`,
      [userId, tier],
    );
    return row!.id;
  }
  const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const openPlan = (db: DatabaseAdapter, userId: string, subscriptionId: string) =>
    subscriptions.SubscriptionService.allocateCreditsForPeriod(
      userId,
      subscriptionId,
      'premium',
      new Date(),
      inDays(20),
      { db, stripePriceId: null },
    );
  async function planBalance(db: DatabaseAdapter, userId: string) {
    const [row] = await db.query<{ remaining: string; purchased: string }>(
      `select credits_allocated_microusd - credits_used_microusd as remaining,
              top_up_allocated_microusd as purchased
         from public.token_credits
        where user_id = $1 and period_end > now()
        order by period_end desc limit 1`,
      [userId],
    );
    return { remaining: Number(row?.remaining), purchased: Number(row?.purchased) };
  }
  const PREMIUM_MICROUSD = 10_000_000;

  it('gives a plan extended in place its own allowance, not the plan-free period beside it', async () => {
    await rolledBack(async (db) => {
      const subscriptionId = await planRow(db, USER);
      await openPlan(db, USER, subscriptionId);
      await db.execute(
        `update public.token_credits
            set period_start = now() - interval '31 days', period_end = now() - interval '1 day'
          where user_id = $1`,
        [USER],
      );
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_between'));
      await subscriptions.SubscriptionService.carryCreditsForUpgradePeriod(
        USER,
        subscriptionId,
        'premium',
        'max',
        new Date(),
        inDays(30),
        db,
      );
      expect(await planBalance(db, USER)).toEqual({
        remaining: 5 * PREMIUM_MICROUSD + PACK_MICROUSD,
        purchased: PACK_MICROUSD,
      });
    });
  });

  it('leaves the switch as the person set it for a build that reads it on the subscription', async () => {
    await rolledBack(async (db) => {
      const subscriptionId = await planRow(db, USER);
      await db.execute('set local role app_rls');
      const switches = async () =>
        (
          await db.query<{ account: boolean; subscription: boolean }>(
            `select profile_row.usage_credits_enabled as account,
                    subscription_row.overage_enabled as subscription
               from public.subscriptions subscription_row
               join public.profiles profile_row on profile_row.id = subscription_row.user_id
              where subscription_row.id = $1`,
            [subscriptionId],
          )
        )[0];

      expect(await credits.setUsageCreditsEnabled(db, USER, true)).toBe(true);
      expect(await switches()).toEqual({ account: true, subscription: true });

      await db.execute(
        'update public.subscriptions set overage_enabled = false where user_id = $1',
        [USER],
      );
      expect(await switches()).toEqual({ account: false, subscription: false });
    });
  });

  it('gives a plan bought after the migration is taken back its whole allowance', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_before_down'));
      const down = readFileSync(
        join(__dirname, '../../../db/neon/down/0488_usage_credits_without_a_plan.down.sql'),
        'utf8',
      );
      const subscriptionId = await planRow(db, USER);
      await db.execute('update public.subscriptions set overage_enabled = true where id = $1', [
        subscriptionId,
      ]);
      await credits.holdUsageCredits(db, USER, 'ch_held');
      await db.execute(down.replace(/^(begin|commit);$/gm, ''));

      await db.query(
        `select public.get_or_create_credit_account_microusd($1, $2, now(), now() + interval '20 days', $3::bigint)`,
        [USER, subscriptionId, PREMIUM_MICROUSD],
      );
      expect((await planBalance(db, USER)).remaining).toBe(PREMIUM_MICROUSD + PACK_MICROUSD);
      const [switched] = await db.query<{ on: boolean }>(
        'select overage_enabled as on from public.subscriptions where id = $1',
        [subscriptionId],
      );
      expect(switched?.on).toBe(false);
    });
  });

  it('keeps a balance within reach, and its reminder due, when a plan ends', async () => {
    await rolledBack(async (db) => {
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_plan_ended'));
      await db.execute(
        `update public.token_credits
            set period_start = now() - interval '40 days', period_end = now() - interval '10 days'
          where user_id = $1`,
        [USER],
      );
      expect((await credits.reopenEndedCreditPeriods(db, 100)).failed).toBe(0);

      const lots = await db.query<{ remaining_microusd: string }>(
        `select remaining_microusd from public.prepaid_credit_lots_microusd($1)
          where lot_kind = 'purchase'`,
        [USER],
      );
      expect(lots.map((lot) => Number(lot.remaining_microusd))).toEqual([PACK_MICROUSD]);
      expect((await balance(db)).accounts).toBe(2);
      await credits.reopenEndedCreditPeriods(db, 100);
      expect((await balance(db)).accounts).toBe(2);
    });
  });

  describe('the balance a person is shown and auto-reload acts on', () => {
    /** A month of 1,000 plan credits that also holds 4,000 bought and 300 bonus credits. */
    async function insertPeriod(db: DatabaseAdapter, endsIn: string, usedCredits: number) {
      const micro = (count: number) => count * MICROUSD_PER_CREDIT;
      const [account] = await db.query<{ id: string }>(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_used_cents,
            credits_allocated_microusd, credits_used_microusd, top_up_allocated_microusd)
         values ($1, now() + $2::interval - interval '1 month', now() + $2::interval,
                 $3::bigint / 10000, $4::bigint / 10000, $3, $4, $5)
         returning id`,
        [USER, endsIn, micro(5_300), micro(usedCredits), micro(4_000)],
      );
      await db.execute(
        `insert into public.bonus_credit_grants
           (user_id, credit_account_id, source, microusd_per_credit, granted_microusd,
            remaining_microusd, reference_id, expires_at)
         values ($1, $2, 'promo', $3, $4, $4, 'balance-shown', now() + interval '30 days')`,
        [USER, account!.id, MICROUSD_PER_CREDIT, micro(300)],
      );
    }

    it('reads an open period as open, with what it holds', async () => {
      await rolledBack(async (db) => {
        await insertPeriod(db, '10 days', 0);
        expect(await prepaid.getPrepaidCreditBalances(db, USER)).toMatchObject({
          periodOpen: true,
          purchasedCredits: 4_000,
          bonusCredits: 300,
        });
      });
    });

    it('still holds what the last period left while no period is open', async () => {
      await rolledBack(async (db) => {
        await insertPeriod(db, '-2 hours', 1_100);
        const balances = await prepaid.getPrepaidCreditBalances(db, USER);
        expect(balances).toMatchObject({
          periodOpen: false,
          purchasedCredits: 4_000,
          bonusCredits: 200,
        });
        expect(balances.nextBonusExpiry).not.toBeNull();
      });
    });

    it('holds nothing for an account that never had a period', async () => {
      await rolledBack(async (db) => {
        expect(await prepaid.getPrepaidCreditBalances(db, USER)).toMatchObject({
          periodOpen: false,
          purchasedCredits: 0,
          bonusCredits: 0,
          nextBonusExpiry: null,
        });
      });
    });
  });

  it('moves the credits of a Team member, who owns no subscription, to the period of the seat', async () => {
    await rolledBack(async (db) => {
      const owner = `owner-of-${USER}`;
      await db.execute('insert into public.profiles (id) values ($1)', [owner]);
      const [seat] = await db.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_subscription_id, current_period_start, current_period_end)
         values ($1, 'team', 'active', 'sub_team_of_buyer', now() - interval '1 day', now() + interval '29 days')
         returning id`,
        [owner],
      );
      const [organization] = await db.query<{ id: string }>(
        `insert into public.organizations
           (name, slug, created_by, licensed_seats, billing_plan_tier, stripe_subscription_id)
         values ('Fixture', 'team-of-buyer', $1, 5, 'team', 'sub_team_of_buyer') returning id`,
        [owner],
      );
      for (const [member, role] of [
        [owner, 'owner'],
        [USER, 'member'],
      ]) {
        await db.execute(
          `insert into public.organization_members (organization_id, user_id, role, joined_at)
           values ($1, $2, $3, now())`,
          [organization!.id, member, role],
        );
      }
      await webhook.handleCreditTopUp(db, stripe, checkout('cs_seat'));
      await db.execute(
        `update public.token_credits
            set subscription_id = $2,
                period_start = now() - interval '40 days', period_end = now() - interval '1 hour'
          where user_id = $1`,
        [USER, seat!.id],
      );

      expect(await credits.reopenEndedCreditPeriods(db, 100)).toMatchObject({ failed: 0 });
      const open = await db.query<{ subscription_id: string | null; bought: string }>(
        `select subscription_id, top_up_allocated_microusd::text as bought
           from public.token_credits where user_id = $1 and period_end > now()`,
        [USER],
      );
      expect(open).toEqual([{ subscription_id: seat!.id, bought: String(PACK_MICROUSD) }]);
    });
  });

  describe('when Stripe reports what happened to a payment out of order', () => {
    const CUSTOMER = 'cus_out_of_order';
    const metadata = checkout('cs_order').metadata;
    const chargeOf = (id: string, state: Partial<Stripe.Charge> = {}) =>
      ({
        id,
        customer: CUSTOMER,
        amount: PACK.priceCents,
        amount_refunded: 0,
        refunded: false,
        disputed: false,
        payment_intent: `pi_${id}`,
        payment_method_details: { type: 'card', card: { fingerprint: `fp_of_${id}` } },
        metadata,
        ...state,
      }) as unknown as Stripe.Charge;
    const refunded = (id: string) =>
      chargeOf(id, { amount_refunded: PACK.priceCents, refunded: true });
    const stripeWith = (charge: Stripe.Charge) =>
      ({
        paymentIntents: {
          retrieve: async (id: string) => ({
            id,
            status: 'succeeded',
            currency: 'usd',
            amount_received: PACK.priceCents,
            latest_charge: charge,
          }),
        },
        charges: {
          retrieve: async () => charge,
          list: async () => ({ data: [], has_more: false }),
        },
        subscriptions: {
          retrieve: async () => {
            throw Object.assign(new Error('none'), { code: 'resource_missing' });
          },
        },
      }) as unknown as Stripe;
    const dispute = (chargeId: string, status = 'needs_response') =>
      ({
        id: `dp_${chargeId}`,
        charge: chargeId,
        amount: PACK.priceCents,
        currency: 'usd',
        reason: 'fraudulent',
        status,
        created: Math.floor(Date.now() / 1000),
      }) as unknown as Stripe.Dispute;
    const available = async (db: DatabaseAdapter) =>
      (await credits.readCreditAccess(db, USER, 'free')).availableMicrousd;

    const asBuyer = (run: (db: DatabaseAdapter) => Promise<void>) =>
      rolledBack(async (db) => {
        await db.execute('update public.profiles set stripe_customer_id = $2 where id = $1', [
          USER,
          CUSTOMER,
        ]);
        await run(db);
      });

    it('leaves nothing of a purchase whose refund came first, on a first purchase or a later one', async () => {
      await asBuyer(async (db) => {
        for (const id of ['ch_first', 'ch_second']) {
          await refunds.handleChargeRefunded(db, stripeWith(refunded(id)), refunded(id));
          await webhook.handleCreditTopUp(db, stripeWith(refunded(id)), checkout(`cs_${id}`));
          expect(await available(db), id).toBe(0);
        }
      });
    });

    it('takes back only the refunded purchase when another one is left', async () => {
      await asBuyer(async (db) => {
        await webhook.handleCreditTopUp(db, stripeWith(chargeOf('ch_kept')), checkout('cs_kept'));
        const back = refunded('ch_back');
        await refunds.handleChargeRefunded(db, stripeWith(back), back);
        await webhook.handleCreditTopUp(db, stripeWith(back), checkout('cs_back'));
        await refunds.handleChargeRefunded(db, stripeWith(back), back);
        expect(await available(db)).toBe(PACK_MICROUSD);
      });
    });

    it('credits a purchase that is already disputed, and lets none of it be spent until it is won', async () => {
      await asBuyer(async (db) => {
        const charge = chargeOf('ch_disputed', { disputed: true });
        const provider = stripeWith(charge);
        await disputes.handleDisputeCreated(db, provider, dispute('ch_disputed'), charge);
        await webhook.handleCreditTopUp(db, provider, checkout('cs_disputed'));
        expect(await available(db)).toBe(0);

        await disputes.handleDisputeOutcome(
          db,
          provider,
          dispute('ch_disputed', 'won'),
          Math.floor(Date.now() / 1000),
        );
        expect(await available(db)).toBe(PACK_MICROUSD);
      });
    });

    const closedAt = Math.floor(Date.now() / 1000);
    const purchasedLeft = async (db: DatabaseAdapter) => {
      const state = await balance(db);
      return Math.min(state.allocated - state.used, state.purchased);
    };

    it('holds every pack during a dispute, takes nothing, and gives all back when it is won', async () => {
      await asBuyer(async (db) => {
        const charge = chargeOf('ch_warned');
        const provider = stripeWith(charge);
        await webhook.handleCreditTopUp(db, provider, checkout('cs_warned'));
        await webhook.handleCreditTopUp(
          db,
          stripeWith(chargeOf('ch_beside')),
          checkout('cs_beside'),
        );
        await credits.holdUsageCredits(db, USER, 'ch_warned');
        await disputes.handleDisputeCreated(db, provider, dispute('ch_warned'), charge);
        await disputes.handleDisputeCreated(db, provider, dispute('ch_warned'), charge);
        expect(await available(db)).toBe(0);
        expect(await purchasedLeft(db)).toBe(2 * PACK_MICROUSD);

        const won = dispute('ch_warned', 'won');
        await disputes.handleDisputeOutcome(db, provider, won, closedAt);
        await disputes.handleDisputeOutcome(db, provider, won, closedAt);
        expect(await available(db)).toBe(2 * PACK_MICROUSD);
      });
    });

    it('takes only what is left of the disputed pack when it is lost, and the rest waits for staff', async () => {
      await asBuyer(async (db) => {
        const charge = chargeOf('ch_lost');
        const provider = stripeWith(charge);
        await webhook.handleCreditTopUp(db, provider, checkout('cs_lost'));
        await webhook.handleCreditTopUp(db, stripeWith(chargeOf('ch_own')), checkout('cs_own'));
        await disputes.handleDisputeCreated(db, provider, dispute('ch_lost'), charge);
        const lost = dispute('ch_lost', 'lost');
        await disputes.handleDisputeOutcome(db, provider, lost, closedAt);
        await disputes.handleDisputeOutcome(db, provider, lost, closedAt);

        expect(await available(db)).toBe(0);
        expect(await purchasedLeft(db)).toBe(PACK_MICROUSD);
        await operator.resetUserUsage(USER, 'staff', db);
        expect(await purchasedLeft(db)).toBe(PACK_MICROUSD);

        expect(await credits.releaseUsageCredits(db, USER, 'ch_lost')).toBe(true);
        expect(await available(db)).toBe(PACK_MICROUSD);
      });
    });

    it('takes a purchase credited after its dispute was lost', async () => {
      await asBuyer(async (db) => {
        const charge = chargeOf('ch_late', { disputed: true });
        const provider = stripeWith(charge);
        await disputes.handleDisputeCreated(db, provider, dispute('ch_late'), charge);
        await disputes.handleDisputeOutcome(db, provider, dispute('ch_late', 'lost'), closedAt);
        await webhook.handleCreditTopUp(db, provider, checkout('cs_late'));
        expect(await purchasedLeft(db)).toBe(0);
        expect(await available(db)).toBe(0);
      });
    });
  });

  describe('at the same moment, on separate connections', () => {
    const PARALLEL = 'credits-without-a-plan-parallel';

    async function clear() {
      for (const table of [
        'managed_usage_requests',
        'credit_settlement_jobs',
        'credit_idempotency_keys',
        'expiring_credit_purchases',
        'credit_transactions',
        'token_credits',
        'subscriptions',
      ]) {
        await service.execute(`delete from public.${table} where user_id = $1`, [PARALLEL]);
      }
      await service.execute('delete from public.profiles where id = $1', [PARALLEL]);
    }

    beforeEach(async () => {
      await clear();
      await service.execute(
        `insert into public.profiles (id, email) values ($1, 'parallel@example.com')`,
        [PARALLEL],
      );
    });
    afterEach(clear);

    async function row() {
      const [state] = await service.query<{ accounts: string; left: string; purchased: string }>(
        `select count(*) as accounts,
                sum(credits_allocated_microusd - credits_used_microusd) as left,
                sum(top_up_allocated_microusd) as purchased
           from public.token_credits where user_id = $1`,
        [PARALLEL],
      );
      return {
        accounts: Number(state?.accounts),
        left: Number(state?.left),
        purchased: Number(state?.purchased),
      };
    }

    it('opens one period for two first purchases and credits both', async () => {
      await Promise.all(
        ['cs_parallel_a', 'cs_parallel_b'].map((id) =>
          service.transaction((db) =>
            webhook.handleCreditTopUp(db, stripe, checkout(id, PARALLEL)),
          ),
        ),
      );

      expect(await row()).toEqual({
        accounts: 1,
        left: 2 * PACK_MICROUSD,
        purchased: 2 * PACK_MICROUSD,
      });
    });

    it('never lets two turns spend the same credits', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_parallel_spend', PARALLEL)),
      );
      const claimed = scope.createClaimedUserScopedDb(service, {
        userId: PARALLEL,
        organizationId: null,
      });
      const share = Math.floor(PACK_MICROUSD * 0.6);
      const turns = await Promise.allSettled(
        ['parallel-turn-a', 'parallel-turn-b', 'parallel-turn-c'].map((idempotencyKey) =>
          usage.reserveManagedUsageRequest({
            db: claimed,
            userId: PARALLEL,
            idempotencyKey,
            requestHash: HASH,
            provider: MODEL.provider,
            model: MODEL.id,
            estimatedCostMicrousd: share,
            planTier: credits.CREDIT_TURN_PLAN,
            isFlagship: false,
            funding: 'extra_usage',
          }),
        ),
      );

      expect(turns.filter((turn) => turn.status === 'fulfilled')).toHaveLength(1);
      expect((await row()).left).toBe(PACK_MICROUSD - share);
    });

    it('keeps a pack that is credited while a plan starts, whichever comes first', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_before_plan', PARALLEL)),
      );
      const subscriptionId = await planRow(service, PARALLEL);
      await Promise.all([
        service.transaction((db) =>
          webhook.handleCreditTopUp(db, stripe, checkout('cs_with_plan', PARALLEL)),
        ),
        service.transaction((db) => openPlan(db, PARALLEL, subscriptionId)),
      ]);
      expect(await planBalance(service, PARALLEL)).toEqual({
        remaining: PREMIUM_MICROUSD + 2 * PACK_MICROUSD,
        purchased: 2 * PACK_MICROUSD,
      });
    });

    it('credits a pack that turns credits on while Stripe reports the plan as paid', async () => {
      await service.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_subscription_id, stripe_price_id,
            current_period_start, current_period_end)
         values ($1, 'premium', 'past_due', 'sub_parallel', 'price_parallel',
                 now() - interval '31 days', now() - interval '1 day')`,
        [PARALLEL],
      );
      const start = Math.floor(Date.now() / 1000);
      const paid = {
        id: 'sub_parallel',
        status: 'active',
        customer: 'cus_parallel',
        metadata: {},
        items: {
          data: [
            {
              price: { id: 'price_parallel', product: 'prod_parallel' },
              current_period_start: start,
              current_period_end: start + 30 * 24 * 60 * 60,
            },
          ],
        },
      } as unknown as Stripe.Subscription;

      let topUp: Promise<void> | undefined;
      const outcomes = await Promise.allSettled([
        service.transaction((db) => {
          const execute = db.query.bind(db);
          db.query = (async (sql: string, params?: unknown[]) => {
            const rows = await execute(sql, params);
            if (sql.startsWith('update subscriptions set')) {
              topUp = service.transaction((other) =>
                webhook.handleCreditTopUp(other, stripe, checkout('cs_with_renewal', PARALLEL)),
              );
              await Promise.race([
                topUp.catch(() => undefined),
                vi.waitUntil(async () => {
                  const [waiting] = await service.query<{ n: string }>(
                    `select count(*) as n from pg_stat_activity
                      where datname = current_database() and wait_event_type = 'Lock'`,
                  );
                  return Number(waiting?.n) > 0;
                }),
              ]);
            }
            return rows;
          }) as typeof db.query;
          return webhook.updateSubscriptionFromStripeSubscription(db, stripe, paid);
        }),
      ]);
      outcomes.push(...(await Promise.allSettled([topUp])));

      expect(topUp).toBeDefined();
      expect(outcomes.map((outcome) => outcome.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(await planBalance(service, PARALLEL)).toEqual({
        remaining: PREMIUM_MICROUSD + PACK_MICROUSD,
        purchased: PACK_MICROUSD,
      });
      expect((await credits.readCreditAccess(service, PARALLEL, 'free')).open).toBe(true);
    });

    it('recovers a pack that an earlier release left in the ended period, once', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_swallowed', PARALLEL)),
      );
      const [free] = await service.query<{ id: string }>(
        'select id from public.token_credits where user_id = $1',
        [PARALLEL],
      );
      await openPlan(service, PARALLEL, await planRow(service, PARALLEL));
      await service.execute(
        `select public.add_credits_microusd($1, $2::uuid, $3::bigint, 'Credit top-up purchase cs_lost_pack',
                'purchase', '{"purchase_country":"US","purchase_expires_at":"2090-01-01T00:00:00Z"}'::jsonb)`,
        [PARALLEL, free!.id, PACK_MICROUSD],
      );
      for (let run = 0; run < 2; run += 1) {
        expect((await credits.reopenEndedCreditPeriods(service, 100)).failed).toBe(0);
        expect((await planBalance(service, PARALLEL)).purchased).toBe(2 * PACK_MICROUSD);
      }
    });

    it('charges a turn once when a plan starts while it runs', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_running_plan', PARALLEL)),
      );
      const running = await turn('turn-across-plan', 1_000_000);
      await usage.markManagedUsageProviderStarted(running);
      await openPlan(service, PARALLEL, await planRow(service, PARALLEL));
      await usage.finalizeManagedUsageRequest({
        ...running,
        outcome: 'completed',
        actualCostMicrousd: 200_000,
      });
      const [pool] = await service.query<{ purchased: string }>(
        'select purchased_microusd as purchased from public.prepaid_credit_balances_microusd($1)',
        [PARALLEL],
      );
      expect(Number(pool?.purchased)).toBe(PACK_MICROUSD - 200_000);
      expect((await planBalance(service, PARALLEL)).remaining).toBe(
        PREMIUM_MICROUSD + PACK_MICROUSD - 200_000,
      );
    });

    it('credits one payment once when two events for it arrive together', async () => {
      const outcomes = await Promise.allSettled(
        [1, 2, 3].map(() =>
          service.transaction((db) =>
            webhook.handleCreditTopUp(db, stripe, checkout('cs_parallel_same', PARALLEL)),
          ),
        ),
      );

      expect(outcomes.some((outcome) => outcome.status === 'fulfilled')).toBe(true);
      expect(await row()).toEqual({
        accounts: 1,
        left: PACK_MICROUSD,
        purchased: PACK_MICROUSD,
      });
    });

    const turn = (idempotencyKey: string, estimatedCostMicrousd: number) =>
      usage.reserveManagedUsageRequest({
        db: scope.createClaimedUserScopedDb(service, { userId: PARALLEL, organizationId: null }),
        userId: PARALLEL,
        idempotencyKey,
        requestHash: HASH,
        provider: MODEL.provider,
        model: MODEL.id,
        estimatedCostMicrousd,
        planTier: credits.CREDIT_TURN_PLAN,
        isFlagship: false,
        funding: 'extra_usage',
      });

    it('refuses new turns from the moment of a hold and still charges the one that was running', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_hold_running', PARALLEL)),
      );
      const running = await turn('hold-running-turn', 500_000);
      await usage.markManagedUsageProviderStarted(running);
      await credits.holdUsageCredits(service, PARALLEL, 'ch_running');

      await expect(turn('hold-refused-turn', 1_000)).rejects.toMatchObject({
        code: 'extra_usage_required',
      });
      await usage.finalizeManagedUsageRequest({
        ...running,
        outcome: 'completed',
        actualCostMicrousd: 400_000,
      });

      await credits.releaseUsageCredits(service, PARALLEL, 'ch_running');
      expect((await credits.readCreditAccess(service, PARALLEL, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD - 400_000,
      );
    });

    it('charges a running turn once when the person turns credits off before it ends', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_switched_off', PARALLEL)),
      );
      const running = await turn('switched-off-turn', 500_000);
      await usage.markManagedUsageProviderStarted(running);
      await credits.setUsageCreditsEnabled(service, PARALLEL, false);
      await usage.finalizeManagedUsageRequest({
        ...running,
        outcome: 'completed',
        actualCostMicrousd: 400_000,
      });
      expect((await credits.readCreditAccess(service, PARALLEL, 'free')).open).toBe(false);

      await credits.setUsageCreditsEnabled(service, PARALLEL, true);
      expect((await credits.readCreditAccess(service, PARALLEL, 'free')).availableMicrousd).toBe(
        PACK_MICROUSD - 400_000,
      );
    });

    it('never lets a refund and a turn both keep the same credits', async () => {
      await service.transaction((db) =>
        webhook.handleCreditTopUp(db, stripe, checkout('cs_refund_race', PARALLEL)),
      );
      const [refund] = await Promise.allSettled([
        service.transaction((db) =>
          db.query('select public.handle_top_up_refund_microusd($1, $2::bigint, $3)', [
            PARALLEL,
            PACK_MICROUSD,
            'refund',
          ]),
        ),
        turn('refund-race-turn', Math.floor(PACK_MICROUSD * 0.5)),
      ]);

      expect(refund.status).toBe('fulfilled');
      const after = await row();
      expect(after.left).toBe(0);
      expect(after.purchased).toBe(0);
      await expect(turn('after-refund-turn', 1_000)).rejects.toMatchObject({
        code: 'extra_usage_required',
      });
    });
  });
});
