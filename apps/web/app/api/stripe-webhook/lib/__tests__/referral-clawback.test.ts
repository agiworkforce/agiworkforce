import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { describe, expect, it, vi } from 'vitest';

type StripeResourceIdsModule = typeof import('@/lib/server/stripe-resource-ids');

const mocks = vi.hoisted(() => ({
  grantBonusCredits: vi.fn(async () => 'grant-friend'),
  revokeBonusCreditGrant: vi.fn(async () => 1_000),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/stripe-resource-ids', async (importOriginal) => ({
  ...(await importOriginal<StripeResourceIdsModule>()),
  isStripeResourceMissing: () => false,
}));
vi.mock('@/lib/services/bonus-credit-service', () => ({
  bonusCreditExpiry: () => new Date(),
  grantBonusCredits: mocks.grantBonusCredits,
  revokeBonusCreditGrant: mocks.revokeBonusCreditGrant,
}));
vi.mock('@/lib/services/notification-service', () => ({ recordNotification: vi.fn() }));
vi.mock('@/lib/services/referral-program', () => ({
  REFERRAL_PROGRAM: { holdDays: 14, rewardCredits: 500 },
}));
vi.mock('@/lib/services/referral-service', () => ({ referralDeviceOrNetworkBlock: vi.fn() }));

const { handleReferralChargeReversal, handleReferralInvoicePaid } =
  await import('../referral-events');

const STAFF_REFUND = {
  has_more: false,
  data: [
    {
      status: 'succeeded',
      created: 1,
      metadata: { operator_user_id: 'staff', end_plan: 'false' },
    },
  ],
};

describe('referral clawback', () => {
  it('deletes the referrer unapplied promotion resets next to the credit clawback', async () => {
    const executed: { sql: string; params: unknown[] }[] = [];
    const db = {
      query: vi.fn(async () => [
        {
          id: 'referral-1',
          referrer_id: 'referrer-1',
          qualifying_invoice_id: 'in_1',
          friend_bonus_grant_id: 'grant-friend',
          referrer_reward_grant_id: 'grant-referrer',
        },
      ]),
      execute: vi.fn(async (sql: string, params: unknown[] = []) => {
        executed.push({ sql, params });
        return 1;
      }),
    } as unknown as DatabaseAdapter;
    const stripe = {
      invoicePayments: { list: vi.fn(async () => ({ data: [{ invoice: 'in_1' }] })) },
    } as never;

    await handleReferralChargeReversal(
      db,
      stripe,
      { id: 'ch_1', customer: 'cus_1', payment_intent: 'pi_1' } as never,
      'refund',
    );

    const cleanup = executed.find((call) =>
      call.sql.includes('delete from public.usage_limit_promotion_grants'),
    );
    expect(cleanup?.sql).toContain("like 'referral:' || $1::text || ':%'");
    expect(cleanup?.sql).toContain('applied_at is null');
    expect(cleanup?.params).toEqual(['referral-1', 'referrer-1']);
    const clawback = executed.findIndex((call) => call.sql.includes("status = 'clawed_back'"));
    expect(executed.indexOf(cleanup!)).toBeLessThan(clawback);
    expect(mocks.revokeBonusCreditGrant).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['kept', {}, 1],
    ['refunded', { amount_refunded: 2_000, refunded: true }, 0],
    ['refunded in part', { amount_refunded: 100 }, 0],
    [
      'refunded by staff, with the plan kept',
      { amount_refunded: 2_000, refunded: true, refunds: STAFF_REFUND },
      0,
    ],
    ['disputed', { disputed: true }, 0],
  ])(
    'converts a referral only for a payment we still hold: %s',
    async (_name, returned, grants) => {
      mocks.grantBonusCredits.mockClear();
      const execute = vi.fn(async () => 1);
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('public.referrals')
            ? [{ id: 'referral-1', referrer_id: 'referrer-1', referred_user_id: 'friend-1' }]
            : [],
        ),
        execute,
      } as unknown as DatabaseAdapter;
      const stripe = {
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
              customer: 'cus_1',
              amount: 2_000,
              amount_refunded: 0,
              ...returned,
            },
          })),
        },
        refunds: { list: vi.fn(async () => ({ data: [] })) },
      } as never;

      await handleReferralInvoicePaid(db, stripe, {
        id: 'in_1',
        status: 'paid',
        amount_paid: 2_000,
        customer: 'cus_1',
        parent: { subscription_details: { subscription: 'sub_1' } },
      } as never);

      expect(mocks.grantBonusCredits).toHaveBeenCalledTimes(grants);
      expect(execute).toHaveBeenCalledTimes(grants);
    },
  );
});
