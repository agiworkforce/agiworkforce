import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const recordAuditEvent = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent,
  logSecurityEvent: vi.fn(async () => undefined),
}));

vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<PriceTierMappingModule>()),
  isPriceIdRegistered: (priceId: string | null | undefined) =>
    priceId === 'price_current' || priceId === 'price_removed_plan',
  resolvePlanTier: (_metadata: unknown, priceId: string | null | undefined) =>
    priceId === 'price_current' ? 'premium' : priceId === 'price_removed_plan' ? 'free' : null,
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

const alertRemovedPlanCharge = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/lib/services/billing-removed-plan-alert', () => ({ alertRemovedPlanCharge }));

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
import { updateSubscriptionFromStripeSubscription } from '../db';

type CreditServiceModule = typeof import('@/lib/services/credit-service');
type LoggerModule = typeof import('@/lib/logger');
type PriceTierMappingModule = typeof import('@/lib/price-tier-mapping');
type SecurityAuditModule = typeof import('@/lib/security-audit');

interface Call {
  sql: string;
  params: unknown[];
}

function makeDb(rowsFor: (sql: string, params: unknown[]) => unknown[]) {
  const calls: Call[] = [];
  const record = async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    if (sql.includes('open_prepaid_credit_period')) return [{ account_id: 'account_1' }];
    return rowsFor(sql, params);
  };
  const db = {
    query: vi.fn(record),
    execute: vi.fn(record),
  } as unknown as DatabaseAdapter;
  return { db, calls };
}

function planUpdates(calls: Call[]): Call[] {
  return calls.filter((call) => /update subscriptions[\s\S]*plan_tier\s*=\s*'free'/.test(call.sql));
}

const NOW = Math.floor(Date.now() / 1000);
const PERIOD_START = new Date((NOW - 24 * 60 * 60) * 1000).toISOString();
const PERIOD_END = new Date((NOW + 29 * 24 * 60 * 60) * 1000).toISOString();
const PLAN_ALLOWANCE_MICROUSD = 12_000_000;

function refundEvent(charge: Partial<Stripe.Charge>): Stripe.Event {
  return {
    id: 'evt_refund',
    type: 'charge.refunded',
    data: {
      object: {
        id: 'ch_123',
        customer: 'cus_123',
        payment_intent: 'pi_123',
        amount: 2000,
        amount_refunded: 2000,
        refunded: true,
        refunds: { object: 'list', data: [], has_more: false, url: '/v1/refunds' },
        created: NOW,
        metadata: {},
        ...charge,
      },
    },
  } as unknown as Stripe.Event;
}

function planRefundDb(alreadyRevokedMicrousd = 0) {
  return makeDb((sql) => {
    if (sql.includes('from profiles')) return [{ id: 'user_123' }];
    return planRefundRows(sql, alreadyRevokedMicrousd);
  });
}

function planRefundRows(sql: string, alreadyRevokedMicrousd = 0): unknown[] {
  if (sql.includes('from subscriptions')) {
    return [
      {
        subscription_id: 'sub_row',
        stripe_subscription_id: 'sub_primary',
        plan_tier: 'premium',
        current_period_start: PERIOD_START,
        current_period_end: PERIOD_END,
      },
    ];
  }
  if (sql.includes('from token_credits')) {
    return [
      {
        id: 'account_1',
        credits_allocated_microusd: PLAN_ALLOWANCE_MICROUSD,
        top_up_allocated_microusd: 0,
      },
    ];
  }
  if (sql.includes('from credit_transactions')) {
    return [{ revoked: String(alreadyRevokedMicrousd) }];
  }
  return [];
}

const subscriptionApi = {
  retrieve: vi.fn(async () => ({ id: 'sub_primary', status: 'active' })),
  cancel: vi.fn(async () => ({ id: 'sub_primary', status: 'canceled' })),
};

function stripeForPlanRefund(amount = 2000, billingReason = 'subscription_create'): Stripe {
  return {
    subscriptions: subscriptionApi,
    customers: {
      retrieve: vi.fn(async () => ({ id: 'cus_123', metadata: { user_id: 'user_erased' } })),
    },
    invoicePayments: {
      list: vi.fn(async () => ({
        has_more: false,
        data: [
          {
            id: 'inpay_primary',
            amount_paid: amount,
            status: 'paid',
            payment: { type: 'payment_intent', payment_intent: 'pi_123' },
            invoice: {
              id: 'in_primary',
              billing_reason: billingReason,
              customer: 'cus_123',
              status: 'paid',
              amount_paid: amount,
              amount_remaining: 0,
              parent: { subscription_details: { subscription: 'sub_primary' } },
              lines: {
                has_more: false,
                data: [
                  {
                    period: {
                      start: Date.parse(PERIOD_START) / 1000,
                      end: Date.parse(PERIOD_END) / 1000,
                    },
                  },
                ],
              },
            },
          },
        ],
      })),
    },
  } as unknown as Stripe;
}

function planRevocations(calls: Call[]): unknown[] {
  return calls
    .filter((call) => call.sql.includes('revoke_plan_allowance_microusd'))
    .map((call) => call.params[2]);
}

describe('charge.refunded revokes the entitlement the refund paid for', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps the plan and its allowance when the reviewer refunded without ending it', async () => {
    const { db, calls } = planRefundDb();
    const keptPlanRefund = {
      object: 'list',
      has_more: false,
      url: '/v1/refunds',
      data: [
        {
          id: 're_review',
          status: 'succeeded',
          amount: 2000,
          created: NOW,
          metadata: {
            refund_request_id: '99999999-9999-4999-8999-999999999999',
            operator_user_id: 'staff_finance',
            end_plan: 'false',
          },
        },
      ],
    };

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(),
      refundEvent({ refunds: keptPlanRefund as unknown as Stripe.Charge['refunds'] }),
    );

    expect(planUpdates(calls)).toEqual([]);
    expect(planRevocations(calls)).toEqual([]);
    expect(subscriptionApi.cancel).not.toHaveBeenCalled();
  });

  it('still ends the plan when the refund that made it whole asked to end it', async () => {
    const { db, calls } = planRefundDb();
    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(),
      refundEvent({
        refunds: {
          object: 'list',
          has_more: false,
          url: '/v1/refunds',
          data: [
            {
              id: 're_ended',
              status: 'succeeded',
              amount: 2000,
              created: NOW,
              metadata: { operator_user_id: 'staff_finance', end_plan: 'true' },
            },
          ],
        } as unknown as Stripe.Charge['refunds'],
      }),
    );
    expect(planUpdates(calls)).toHaveLength(1);
    expect(planRevocations(calls)).toEqual([PLAN_ALLOWANCE_MICROUSD]);
  });

  it('downgrades the plan when the whole charge is refunded', async () => {
    const { db, calls } = planRefundDb();

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    const [update] = planUpdates(calls);
    expect(update).toBeDefined();
    expect(update!.sql).toContain("status = 'canceled'");
    expect(update!.params).toEqual(['cus_123']);
    expect(planRevocations(calls)).toEqual([PLAN_ALLOWANCE_MICROUSD]);
    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'plan_changed',
        detail: expect.objectContaining({ previousPlanTier: 'premium', planTier: 'free' }),
      }),
    );
  });

  it('cancels the Stripe subscription without proration so it cannot bill or revive the plan (D-03)', async () => {
    const { db } = planRefundDb();

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    expect(subscriptionApi.cancel).toHaveBeenCalledWith(
      'sub_primary',
      { prorate: false, invoice_now: false },
      { idempotencyKey: 'refund-cancel:ch_123:sub_primary' },
    );
  });

  it('does not cancel again when the subscription already ended in Stripe (D-03)', async () => {
    subscriptionApi.retrieve.mockResolvedValueOnce({ id: 'sub_primary', status: 'canceled' });
    const { db, calls } = planRefundDb();

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    expect(subscriptionApi.cancel).not.toHaveBeenCalled();
    expect(planUpdates(calls)).toHaveLength(1);
  });

  it('still ends the plan when the subscription is cancelled between the read and the cancel', async () => {
    subscriptionApi.cancel.mockRejectedValueOnce(
      Object.assign(new Error("No such subscription: 'sub_primary'"), {
        code: 'resource_missing',
      }),
    );
    const { db, calls } = planRefundDb();

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    expect(subscriptionApi.cancel).toHaveBeenCalledTimes(1);
    expect(planUpdates(calls)).toHaveLength(1);
  });

  it('does not cancel the subscription when a mid-cycle proration invoice is refunded in full (D-03)', async () => {
    const { db, calls } = planRefundDb();

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(2000, 'subscription_update'),
      refundEvent({}),
    );

    expect(subscriptionApi.retrieve).not.toHaveBeenCalled();
    expect(subscriptionApi.cancel).not.toHaveBeenCalled();
    expect(planUpdates(calls)).toHaveLength(0);
  });

  it('cancels the subscription when the renewal invoice is refunded in full (D-03)', async () => {
    const { db } = planRefundDb();

    await dispatchStripeEvent(db, stripeForPlanRefund(2000, 'subscription_cycle'), refundEvent({}));

    expect(subscriptionApi.cancel).toHaveBeenCalledTimes(1);
  });

  it('cancels nothing on a partial refund (D-03)', async () => {
    const { db } = planRefundDb();

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(),
      refundEvent({ amount_refunded: 500, refunded: false }),
    );

    expect(subscriptionApi.retrieve).not.toHaveBeenCalled();
    expect(subscriptionApi.cancel).not.toHaveBeenCalled();
  });

  it('leaves the plan alone on a partial refund', async () => {
    const { db, calls } = planRefundDb();

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(),
      refundEvent({ amount_refunded: 500, refunded: false }),
    );

    expect(planUpdates(calls)).toHaveLength(0);
    expect(planRevocations(calls)).toEqual([3_000_000]);
  });

  it('revokes only the new money on a second partial refund', async () => {
    const { db, calls } = planRefundDb(3_000_000);

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(1200),
      refundEvent({ amount: 1200, amount_refunded: 600, refunded: false }),
    );

    expect(planRevocations(calls)).toEqual([3_000_000]);
  });

  it('revokes nothing when a stale or replayed event repeats money already clawed back', async () => {
    const { db, calls } = planRefundDb(6_000_000);

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(1200),
      refundEvent({ amount: 1200, amount_refunded: 300, refunded: false }),
    );

    expect(planRevocations(calls)).toEqual([]);
  });

  it('still revokes the full share for the first refund on a charge', async () => {
    const { db, calls } = planRefundDb(0);

    await dispatchStripeEvent(
      db,
      stripeForPlanRefund(1200),
      refundEvent({ amount: 1200, amount_refunded: 500, refunded: false }),
    );

    expect(planRevocations(calls)).toEqual([5_000_000]);
  });

  it('scopes the already-revoked lookup to this user and this charge', async () => {
    const { db, calls } = planRefundDb(0);

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    const lookup = calls.find((call) => call.sql.includes('from credit_transactions'));
    expect(lookup).toBeDefined();
    expect(lookup!.params).toEqual(['user_123', 'Refund for charge ch_123']);
  });

  it('serializes the cumulative plan reconciliation per user and charge before reading it', async () => {
    const { db, calls } = planRefundDb(0);

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    const lock = calls.findIndex((call) => call.sql.includes('pg_advisory_xact_lock'));
    const allowance = calls.findIndex((call) => call.sql.includes('from token_credits'));
    const ledger = calls.findIndex((call) => call.sql.includes('from credit_transactions'));
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(calls[lock]!.params).toEqual(['user_123', 'Refund for charge ch_123']);
    expect(lock).toBeLessThan(allowance);
    expect(lock).toBeLessThan(ledger);
  });

  it('leaves the plan alone when the refunded charge bought credits, not a plan', async () => {
    const { db, calls } = makeDb((sql) =>
      sql.includes('from profiles') ? [{ id: 'user_123' }] : [],
    );

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      refundEvent({
        metadata: {
          type: 'credit_topup',
          credit_amount_cents: '2000',
          top_up_units: '1000',
        },
      }),
    );

    expect(planUpdates(calls)).toHaveLength(0);
    expect(calls.some((call) => call.sql.includes('handle_top_up_refund'))).toBe(true);
  });
});

// BILLING-REFUND-EDGES-01: a refund whose customer no profile holds was marked
// handled with nothing revoked, so the buyer kept what the refund paid for.
describe('charge.refunded for a customer no profile holds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('revokes the plan of the account whose subscription holds the customer', async () => {
    const { db, calls } = makeDb((sql) => {
      if (sql.includes('from profiles')) return [];
      if (sql.includes('select user_id from subscriptions')) return [{ user_id: 'user_123' }];
      return planRefundRows(sql);
    });

    await dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}));

    expect(planRevocations(calls)).toEqual([PLAN_ALLOWANCE_MICROUSD]);
    const revoke = calls.find((call) => call.sql.includes('revoke_plan_allowance_microusd'));
    expect(revoke!.params[0]).toBe('user_123');
  });

  it('revokes a top-up for the account its checkout metadata names', async () => {
    const { db, calls } = makeDb((sql, params) => {
      if (sql.includes('where stripe_customer_id')) return [];
      if (sql.includes('from profiles where id')) {
        return params[0] === 'user_123' ? [{ id: 'user_123' }] : [];
      }
      return [];
    });

    await dispatchStripeEvent(
      db,
      {} as Stripe,
      refundEvent({
        metadata: {
          type: 'credit_topup',
          user_id: 'user_123',
          credit_amount_cents: '2000',
          top_up_units: '1000',
        },
      }),
    );

    const revoke = calls.find((call) => call.sql.includes('handle_top_up_refund'));
    expect(revoke).toBeDefined();
    expect(revoke!.params[0]).toBe('user_123');
  });

  it('fails the event for a retry instead of marking it handled when no account is found', async () => {
    const { db, calls } = makeDb(() => []);

    await expect(dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({}))).rejects.toThrow(
      /no account for its customer/,
    );

    expect(planRevocations(calls)).toEqual([]);
    expect(planUpdates(calls)).toHaveLength(0);
  });

  it('acknowledges a refund for an erased account instead of failing it forever', async () => {
    const { db, calls } = makeDb((sql, params) =>
      sql.includes('from public.erasure_tombstones') &&
      (params[0] as string[]).includes('user_erased')
        ? [{ user_id: 'user_erased' }]
        : [],
    );

    await expect(
      dispatchStripeEvent(db, stripeForPlanRefund(), refundEvent({})),
    ).resolves.toBeUndefined();

    expect(planRevocations(calls)).toEqual([]);
    expect(planUpdates(calls)).toHaveLength(0);
  });
});

describe('renewals on a Price the deployment no longer registers', () => {
  beforeEach(() => vi.clearAllMocks());

  const legacyRenewal = {
    id: 'sub_legacy',
    customer: 'cus_123',
    status: 'active',
    cancel_at_period_end: false,
    canceled_at: null,
    metadata: {},
    items: { data: [{ price: { id: 'price_legacy' } }] },
    current_period_start: NOW,
    current_period_end: NOW + 30 * 24 * 60 * 60,
  } as unknown as Stripe.Subscription;

  it('renews at the tier already recorded instead of failing the webhook', async () => {
    const { db, calls } = makeDb((sql) => {
      if (sql.includes('select plan_tier from subscriptions')) return [{ plan_tier: 'max' }];
      if (sql.includes('select id, user_id, plan_tier')) {
        return [
          {
            id: 'row_1',
            user_id: 'user_123',
            plan_tier: 'max',
            status: 'active',
            current_period_start: new Date((NOW - 60) * 1000).toISOString(),
          },
        ];
      }
      if (sql.includes('update subscriptions set')) return [{ id: 'row_1' }];
      return [];
    });

    await expect(
      updateSubscriptionFromStripeSubscription(db, {} as Stripe, legacyRenewal),
    ).resolves.toBeUndefined();

    const update = calls.find((call) => call.sql.includes('update subscriptions set'))!;
    expect(update.params).toContain('max');
    expect(update.params).toContain('price_legacy');
    expect(subscriptionServiceMocks.resetCreditsForNewPeriod).toHaveBeenCalled();
  });

  it('still refuses an unregistered Price with no recorded paid tier', async () => {
    const { db } = makeDb(() => []);

    await expect(
      updateSubscriptionFromStripeSubscription(db, {} as Stripe, legacyRenewal),
    ).rejects.toThrow(/unregistered Stripe Price/i);
  });
});

describe('a subscription still charged at the price of a plan that was removed', () => {
  beforeEach(() => vi.clearAllMocks());

  function removedPlanSubscription(status: string): Stripe.Subscription {
    return {
      id: 'sub_removed',
      customer: 'cus_123',
      status,
      cancel_at_period_end: false,
      canceled_at: null,
      metadata: {},
      items: { data: [{ price: { id: 'price_removed_plan' } }] },
      current_period_start: NOW,
      current_period_end: NOW + 30 * 24 * 60 * 60,
    } as unknown as Stripe.Subscription;
  }

  function storedBasicRow() {
    return makeDb((sql) => {
      if (sql.includes('select plan_tier from subscriptions')) return [{ plan_tier: 'basic' }];
      if (sql.includes('select id, user_id, plan_tier')) {
        return [
          {
            id: 'row_1',
            user_id: 'user_123',
            plan_tier: 'basic',
            status: 'active',
            current_period_start: new Date((NOW - 60) * 1000).toISOString(),
          },
        ];
      }
      if (sql.includes('update subscriptions set')) return [{ id: 'row_1' }];
      return [];
    });
  }

  it('gives the account Free, keeps the Stripe ids and tells an operator', async () => {
    const { db, calls } = storedBasicRow();

    await expect(
      updateSubscriptionFromStripeSubscription(db, {} as Stripe, removedPlanSubscription('active')),
    ).resolves.toBeUndefined();

    const update = calls.find((call) => call.sql.includes('update subscriptions set'))!;
    expect(update.params).toContain('free');
    expect(update.params).not.toContain('basic');
    expect(update.params).toContain('price_removed_plan');
    expect(update.params).toContain('sub_removed');
    for (const grant of Object.values(subscriptionServiceMocks)) {
      for (const call of grant.mock.calls) expect(call).not.toContain('premium');
    }
    expect(alertRemovedPlanCharge).toHaveBeenCalledExactlyOnceWith({
      stripeSubscriptionId: 'sub_removed',
      stripePriceId: 'price_removed_plan',
      userId: 'user_123',
    });
  });

  it('raises nothing once the subscription has ended, because nothing is charged any more', async () => {
    const { db } = storedBasicRow();

    await updateSubscriptionFromStripeSubscription(
      db,
      {} as Stripe,
      removedPlanSubscription('canceled'),
    );

    expect(alertRemovedPlanCharge).not.toHaveBeenCalled();
  });
});

describe('credit top-up checkout must stamp charge-visible metadata', () => {
  it('every credit_topup checkout also sets payment_intent_data.metadata', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const appDir = path.resolve(import.meta.dirname, '../../../../..');
    const skip = new Set(['node_modules', '__tests__', '.next', 'dist', 'e2e', '.turbo']);
    const offenders: string[] = [];

    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith('.ts')) continue;

        const src = fs.readFileSync(full, 'utf8');
        if (!src.includes('credit_topup')) continue;
        if (!/checkout\.sessions\.create/.test(src)) continue;
        if (!src.includes('payment_intent_data')) {
          offenders.push(path.relative(appDir, full));
        }
      }
    };
    walk(appDir);

    expect(
      offenders,
      `these files create a credit_topup Checkout Session without payment_intent_data.metadata, ` +
        `so charge.metadata stays empty and refunding a top-up would revoke the customer's ` +
        `subscription plan:\n  ${offenders.join('\n  ')}`,
    ).toEqual([]);
  });
});
