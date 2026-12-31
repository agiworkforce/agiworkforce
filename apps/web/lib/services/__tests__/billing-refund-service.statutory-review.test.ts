import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NormalizedCharge } from '@/lib/server/payments/domain';

type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');
type NotificationModule = typeof import('../notification-service');

const mocks = vi.hoisted(() => ({
  retrieveStripeCharge: vi.fn(),
  refundStripeCharge: vi.fn(),
  findStripeRefundsForRequest: vi.fn(),
  cancelStripeSubscriptionNow: vi.fn(),
  readStripeSubscriptionPayment: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  retrieveStripeCharge: mocks.retrieveStripeCharge,
  refundStripeCharge: mocks.refundStripeCharge,
  findStripeRefundsForRequest: mocks.findStripeRefundsForRequest,
  cancelStripeSubscriptionNow: mocks.cancelStripeSubscriptionNow,
  readStripeSubscriptionPayment: mocks.readStripeSubscriptionPayment,
}));
vi.mock('../notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationModule>()),
  insertNotification: vi.fn(async () => 'inserted'),
}));

import {
  declineRefundRequest,
  issueOperatorRefund,
  listPendingRefundRequests,
} from '../billing-refund-service';

const DAY_MS = 86_400_000;
const CHARGE_ID = 'ch_teamplan001';
const REQUEST_ID = 'request-1';
const FILED_AT = new Date('2026-10-20T12:00:00.000Z');
const CHARGE_CENTS = 10_000;
const OWED_CENTS = 6_667;

type Row = Record<string, unknown> & { status: string };

function reviewedWithdrawal(overrides: Partial<Row> = {}): Row {
  return {
    id: REQUEST_ID,
    user_id: 'team-owner-1',
    charge_id: CHARGE_ID,
    charge_kind: 'plan',
    charge_amount_cents: CHARGE_CENTS,
    charge_currency: 'eur',
    charge_created_at: new Date(FILED_AT.getTime() - 2 * DAY_MS).toISOString(),
    reason: 'statutory_withdrawal',
    details: null,
    statutory_withdrawal: true,
    billing_country: 'DE',
    assessment: 'needs_review',
    assessed_refund_cents: OWED_CENTS,
    status: 'pending',
    refund_amount_cents: null,
    decision_note: null,
    decided_at: null,
    created_at: FILED_AT.toISOString(),
    ...overrides,
  };
}

function requestDb(initial: Row) {
  const row = { ...initial };
  const db = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (/where status = 'pending'/u.test(sql)) return [{ ...row }];
      if (/where id = \$1\s+for update/u.test(sql)) return [{ ...row }];
      if (/select user_id, charge_id, status/u.test(sql)) return [{ ...row }];
      if (/^\s*update public\.billing_refund_requests/u.test(sql)) {
        if (row.status !== 'pending') return [];
        row.status = String(params[1]);
        row['refund_amount_cents'] = (params[4] as number | null) ?? null;
        row['decision_note'] = (params[6] as string | null) ?? null;
        return [{ ...row }];
      }
      if (sql.includes('from profiles profile')) {
        return [{ user_id: row['user_id'], stripe_subscription_id: 'sub_team_1' }];
      }
      throw new Error(`Unexpected SQL in refund request fake: ${sql}`);
    }),
    execute: vi.fn(async () => 0),
    transaction: async <T>(fn: (tx: DatabaseAdapter) => Promise<T>) =>
      fn(db as unknown as DatabaseAdapter),
  };
  return { db: db as unknown as DatabaseAdapter, row };
}

function teamCharge(): NormalizedCharge {
  return {
    reference: CHARGE_ID,
    paymentReference: 'pi_teamplan001',
    customerReference: 'cus_teamowner1',
    kind: 'subscription',
    amount: { currency: 'eur', minorUnits: CHARGE_CENTS },
    refundedMinorUnits: 0,
    createdAt: new Date(FILED_AT.getTime() - 2 * DAY_MS),
    settled: true,
    disputed: false,
    billingCountry: 'DE',
    cardCountry: 'DE',
    receiptUrl: null,
    purchasedLedgerCents: null,
    withdrawalConsent: null,
  } as NormalizedCharge;
}

function refundOf(amountCents: number | null, statutoryOverrideReason: string | null = null) {
  return {
    operatorUserId: 'operator-1',
    chargeId: CHARGE_ID,
    amountCents,
    note: 'Team withdrawal reviewed.',
    stripeReason: 'requested_by_customer' as const,
    requestId: REQUEST_ID,
    endPlan: true,
    idempotencyKey: 'form-key-1',
    statutoryOverrideReason,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.retrieveStripeCharge.mockResolvedValue(teamCharge());
  mocks.findStripeRefundsForRequest.mockResolvedValue({ active: null, failedAttempts: 0 });
  mocks.cancelStripeSubscriptionNow.mockResolvedValue(true);
  // The plan an approved refund ends is the one the refunded payment paid for.
  mocks.readStripeSubscriptionPayment.mockResolvedValue({
    subscriptionReference: 'sub_teamplan',
    servicePeriod: null,
    withdrawalConsent: null,
  });
  mocks.refundStripeCharge.mockImplementation(async (input: { amountMinorUnits: number }) => ({
    outcome: 'refunded',
    refund: {
      reference: 're_1',
      status: 'succeeded',
      amount: { currency: 'eur', minorUnits: input.amountMinorUnits },
    },
  }));
});

describe('the operator queue shows what a reviewed withdrawal is owed and by when', () => {
  it('gives a 14-day withdrawal its owed amount and a repayment date 14 days after filing', async () => {
    const { db } = requestDb(reviewedWithdrawal());

    const [view] = await listPendingRefundRequests(db, new Date(FILED_AT.getTime() + 3 * DAY_MS));

    expect(view?.statutory).toEqual({
      minimumCents: OWED_CENTS,
      floorCents: OWED_CENTS,
      repayment: {
        dueAt: new Date(FILED_AT.getTime() + 14 * DAY_MS).toISOString(),
        daysRemaining: 11,
        overdue: false,
      },
    });
  });

  it('marks a withdrawal overdue once 14 days have passed since it was filed', async () => {
    const { db } = requestDb(reviewedWithdrawal());

    const [view] = await listPendingRefundRequests(db, new Date(FILED_AT.getTime() + 15 * DAY_MS));

    expect(view?.statutory?.repayment).toMatchObject({ overdue: true, daysRemaining: -1 });
  });

  it.each([
    { case: 'billed outside the EU, EEA and UK', overrides: { billing_country: 'US' } },
    {
      case: 'filed more than 14 days after the payment',
      overrides: {
        charge_created_at: new Date(FILED_AT.getTime() - 20 * DAY_MS).toISOString(),
      },
    },
    { case: 'a billing-error claim', overrides: { reason: 'duplicate_charge' } },
    {
      case: "Only accounts with an access code can buy. Others see the waitlist. Current subscribers aren't affected.",
      overrides: { charge_id: 'mobile_iap:ios:2000000123' },
    },
  ])('carries no statutory clock for a request $case', async ({ overrides }) => {
    const { db } = requestDb(reviewedWithdrawal(overrides));

    const [view] = await listPendingRefundRequests(db, FILED_AT);

    expect(view?.statutory).toBeNull();
  });
});

describe('a reviewer cannot pay a 14-day withdrawal less than it is owed without a reason', () => {
  it('refuses a refund below the owed amount when no override reason is given', async () => {
    const { db, row } = requestDb(reviewedWithdrawal());

    await expect(issueOperatorRefund(db, refundOf(1_000))).rejects.toMatchObject({ status: 400 });

    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
    expect(row.status).toBe('pending');
  });

  it('refunds below the owed amount when the reviewer records why', async () => {
    const { db, row } = requestDb(reviewedWithdrawal());

    await issueOperatorRefund(db, refundOf(1_000, 'The buyer is a business, not a consumer.'));

    expect(mocks.refundStripeCharge).toHaveBeenCalledWith(
      expect.objectContaining({ amountMinorUnits: 1_000 }),
    );
    expect(row.status).toBe('refunded');
  });

  it('refunds the owed amount without an override reason', async () => {
    const { db } = requestDb(reviewedWithdrawal());

    await issueOperatorRefund(db, refundOf(OWED_CENTS));

    expect(mocks.refundStripeCharge).toHaveBeenCalledWith(
      expect.objectContaining({ amountMinorUnits: OWED_CENTS }),
    );
  });

  it('holds a withdrawal the records could not price to the whole payment', async () => {
    const { db } = requestDb(reviewedWithdrawal({ assessed_refund_cents: null }));

    await expect(issueOperatorRefund(db, refundOf(OWED_CENTS))).rejects.toMatchObject({
      status: 400,
    });
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it('refuses to decline a withdrawal with an amount owed when no override reason is given', async () => {
    const { db, row } = requestDb(reviewedWithdrawal());

    await expect(
      declineRefundRequest(db, {
        operatorUserId: 'operator-1',
        requestId: REQUEST_ID,
        note: 'Declined.',
        statutoryOverrideReason: null,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(row.status).toBe('pending');
  });

  it('declines a withdrawal with an amount owed when the reviewer records why', async () => {
    const { db, row } = requestDb(reviewedWithdrawal());

    await declineRefundRequest(db, {
      operatorUserId: 'operator-1',
      requestId: REQUEST_ID,
      note: 'Declined.',
      statutoryOverrideReason: 'The buyer is a business, not a consumer.',
    });

    expect(row.status).toBe('declined');
  });

  it('declines a withdrawal owed nothing without an override reason', async () => {
    const { db, row } = requestDb(reviewedWithdrawal({ assessed_refund_cents: 0 }));

    await declineRefundRequest(db, {
      operatorUserId: 'operator-1',
      requestId: REQUEST_ID,
      note: 'Every seat used the whole period.',
    });

    expect(row.status).toBe('declined');
  });
});
