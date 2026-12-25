import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { handleCreditTopUp } from '../db';
import { dispatchStripeEvent } from '../handlers';

const PACK_METADATA = {
  type: 'credit_topup',
  conversion: 'usd_1_to_credits_50_v2',
  amount_usd: '20',
  price_cents: '2000',
  discount_percent: '0',
  credit_amount_cents: '500',
  top_up_units: '1000',
  auto_reload: 'false',
};

function topUpSession(overrides: Record<string, unknown> = {}): Stripe.Checkout.Session {
  return {
    id: 'cs_topup_123',
    metadata: { ...PACK_METADATA, user_id: 'user_123' },
    currency: 'usd',
    amount_subtotal: 2_000,
    amount_total: 2_166,
    payment_intent: 'pi_123',
    automatic_tax: { enabled: true, status: 'complete' },
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 166 },
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
}

interface LedgerPeriod {
  id: string;
  subscription_id: string;
  period_start: string;
  period_end: string;
}

const MONTHLY_PLAN = {
  subscription: {
    id: 'sub_db_123',
    current_period_start: '2026-08-01',
    current_period_end: '2026-09-01',
  },
  open: {
    id: 'credits_123',
    subscription_id: 'sub_db_123',
    period_start: '2026-08-01',
    period_end: '2026-09-01',
  },
};

const YEARLY_PLAN = {
  subscription: {
    id: 'sub_db_yearly',
    current_period_start: '2026-01-15',
    current_period_end: '2027-01-15',
  },
  open: {
    id: 'credits_october',
    subscription_id: 'sub_db_yearly',
    period_start: '2026-09-15',
    period_end: '2026-10-15',
  },
};

function database(
  plan: {
    subscription: { id: string; current_period_start: string; current_period_end: string };
    open: LedgerPeriod;
  } = MONTHLY_PLAN,
) {
  let balanceReads = 0;
  return {
    query: vi.fn(
      async (sql: string, params: unknown[] = []): Promise<Array<Record<string, unknown>>> => {
        if (sql.includes('from credit_transactions')) return [];
        if (sql.includes('from subscriptions')) return [plan.subscription];
        if (sql.includes('open_prepaid_credit_period')) return [{ account_id: plan.open.id }];
        if (sql.includes('from token_credits') && sql.includes('period_start = $3')) {
          const [, , start, end] = params;
          return start === plan.open.period_start && end === plan.open.period_end
            ? [{ id: plan.open.id }]
            : [];
        }
        if (sql.includes('remaining_microusd')) {
          balanceReads += 1;
          return [{ remaining_microusd: balanceReads === 1 ? 2_000_000 : 7_000_000 }];
        }
        return [];
      },
    ),
    execute: vi.fn(async () => 1),
  };
}

function stripe() {
  return {
    paymentIntents: {
      retrieve: vi.fn(async () => ({
        id: 'pi_123',
        status: 'succeeded',
        currency: 'usd',
        amount_received: 2_166,
      })),
    },
  };
}

describe('credit top-up settlement', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  it('adds the $20 pack as 1,000 credits once while allowing tax on top', async () => {
    const db = database();
    const provider = stripe();

    await handleCreditTopUp(
      db as unknown as DatabaseAdapter,
      provider as unknown as Stripe,
      topUpSession(),
    );

    expect(provider.paymentIntents.retrieve).toHaveBeenCalledWith('pi_123', {
      expand: ['latest_charge'],
    });
    expect(db.execute).toHaveBeenCalledWith('select add_credits_microusd($1, $2, $3, $4, $5, $6)', [
      'user_123',
      'credits_123',
      5_000_000,
      'Credit top-up purchase cs_topup_123',
      'purchase',
      expect.any(String),
    ]);
    const calls = db.execute.mock.calls as unknown as Array<[string, unknown[]]>;
    const addCredits = calls.find(([sql]) => sql.includes('add_credits'));
    const metadata = JSON.parse(String(addCredits?.[1][5])) as Record<string, unknown>;
    // A web pack with no billing country still expires on the 12-month web rule (owner decision 2026-12-02).
    expect(metadata).toMatchObject({
      purchase_country: 'ZZ',
      charged_cents: 2_000,
      charged_currency: 'usd',
    });
    const expiresAt = new Date(String(metadata['purchase_expires_at']));
    const inTwelveMonths = new Date();
    inTwelveMonths.setUTCMonth(inTwelveMonths.getUTCMonth() + 12);
    expect(Math.abs(expiresAt.getTime() - inTwelveMonths.getTime())).toBeLessThan(
      2 * 24 * 60 * 60 * 1000,
    );
  });

  it('credits a yearly plan pack into its open monthly period', async () => {
    const db = database(YEARLY_PLAN);

    await handleCreditTopUp(
      db as unknown as DatabaseAdapter,
      stripe() as unknown as Stripe,
      topUpSession(),
    );

    const grant = (db.execute.mock.calls as unknown as Array<[string, unknown[]]>).find(([sql]) =>
      sql.includes('add_credits_microusd'),
    );
    expect(grant?.[1].slice(0, 3)).toEqual(['user_123', 'credits_october', 5_000_000]);
  });

  it('records where a pack was bought so local law can set when it expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-27T12:00:00.000Z'));
    const db = database();

    await handleCreditTopUp(
      db as unknown as DatabaseAdapter,
      stripe() as unknown as Stripe,
      topUpSession({ customer_details: { address: { country: 'JP' } } }),
    );

    const grant = (db.execute.mock.calls as unknown as Array<[string, unknown[]]>).find(([sql]) =>
      sql.includes('add_credits_microusd'),
    );
    expect(JSON.parse(String(grant?.[1][5]))).toEqual({
      purchase_country: 'JP',
      purchase_expires_at: '2027-03-27T12:00:00.000Z',
      charged_cents: 2_000,
      charged_currency: 'usd',
    });
  });

  it('rejects metadata that grants more than 50 credits per dollar', async () => {
    const db = database();
    const provider = stripe();

    await expect(
      handleCreditTopUp(
        db as unknown as DatabaseAdapter,
        provider as unknown as Stripe,
        topUpSession({
          metadata: { ...PACK_METADATA, user_id: 'user_123', top_up_units: '2000' },
        }),
      ),
    ).rejects.toThrow('Invalid credit top-up metadata');
    expect(provider.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('does not reapply a Checkout Session delivered by a second Stripe event', async () => {
    const db = database();
    db.query.mockResolvedValueOnce([{ id: 'transaction_123' }]);
    const provider = stripe();

    await handleCreditTopUp(
      db as unknown as DatabaseAdapter,
      provider as unknown as Stripe,
      topUpSession(),
    );

    expect(provider.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalledWith(
      expect.stringContaining('add_credits_microusd'),
      expect.anything(),
    );
  });

  it.each([
    ['an async top-up payment fails', 'checkout.session.async_payment_failed'],
    ['a top-up checkout is abandoned', 'checkout.session.expired'],
  ])('frees the checkout slot and touches no subscription when %s', async (_what, type) => {
    const db = database();
    await dispatchStripeEvent(
      db as unknown as DatabaseAdapter,
      stripe() as unknown as Stripe,
      {
        id: 'evt_123',
        type,
        data: { object: topUpSession({ customer: 'cus_123' }) },
      } as unknown as Stripe.Event,
    );

    const writes = (db.execute.mock.calls as unknown as Array<[string, unknown[]]>).map(
      ([sql, params]) => [sql.includes('credit_checkout_session_id = null'), params],
    );
    expect(writes).toEqual([[true, ['user_123', 'cs_topup_123', null, 20]]]);
  });

  it('revokes purchased balance but not sales tax on a full top-up refund', async () => {
    const db = database();
    db.query.mockImplementation(async (sql: string): Promise<Array<Record<string, unknown>>> => {
      if (sql.includes('from profiles')) return [{ id: 'user_123' }];
      if (sql.includes('sum(-amount_microusd)')) return [{ revoked: 0 }];
      if (sql.includes('open_prepaid_credit_period')) return [{ account_id: 'credits_123' }];
      return [];
    });

    await dispatchStripeEvent(
      db as unknown as DatabaseAdapter,
      stripe() as unknown as Stripe,
      {
        id: 'evt_refund_123',
        type: 'charge.refunded',
        data: {
          object: {
            id: 'ch_topup_123',
            customer: 'cus_123',
            amount: 2_166,
            amount_refunded: 2_166,
            refunded: true,
            metadata: PACK_METADATA,
          },
        },
      } as unknown as Stripe.Event,
    );

    expect(db.execute).toHaveBeenCalledWith('select handle_top_up_refund_microusd($1, $2, $3)', [
      'user_123',
      5_000_000,
      'Refund for charge ch_topup_123',
    ]);
    expect(db.execute).not.toHaveBeenCalledWith(
      expect.stringContaining('update subscriptions'),
      expect.anything(),
    );
  });

  it('revokes only the cumulative refunded share when two partial refund events overlap', async () => {
    let committedRevoked = 0;
    const lockQueues = new Map<string, Promise<void>>();

    async function deliver(eventId: string, amountRefunded: number) {
      let releaseLock: () => void = () => undefined;
      let pendingDebit = 0;
      const tx = {
        query: vi.fn(async (sql: string): Promise<Array<Record<string, unknown>>> => {
          if (sql.includes('from profiles')) return [{ id: 'user_123' }];
          if (sql.includes('open_prepaid_credit_period')) return [{ account_id: 'credits_123' }];
          if (sql.includes('sum(-amount_microusd)')) {
            const revoked = committedRevoked;
            await new Promise((resolve) => setTimeout(resolve, 0));
            return [{ revoked }];
          }
          return [];
        }),
        execute: vi.fn(async (sql: string, params: unknown[] = []) => {
          if (sql.includes('pg_advisory_xact_lock')) {
            const key = params.join('|');
            const previous = lockQueues.get(key) ?? Promise.resolve();
            const held = new Promise<void>((resolve) => {
              releaseLock = resolve;
            });
            lockQueues.set(
              key,
              previous.then(() => held),
            );
            await previous;
          }
          if (sql.includes('handle_top_up_refund_microusd')) pendingDebit += Number(params[1]);
          return 1;
        }),
      };
      await dispatchStripeEvent(
        tx as unknown as DatabaseAdapter,
        stripe() as unknown as Stripe,
        {
          id: eventId,
          type: 'charge.refunded',
          data: {
            object: {
              id: 'ch_topup_partial',
              customer: 'cus_123',
              amount: 2_000,
              amount_refunded: amountRefunded,
              refunded: false,
              metadata: PACK_METADATA,
            },
          },
        } as unknown as Stripe.Event,
      );
      committedRevoked += pendingDebit;
      releaseLock();
    }

    await Promise.all([deliver('evt_refund_quarter', 500), deliver('evt_refund_half', 1_000)]);

    expect(committedRevoked).toBe(2_500_000);
  });
});
