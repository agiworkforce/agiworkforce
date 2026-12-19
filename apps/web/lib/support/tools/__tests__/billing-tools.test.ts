import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type BillingRefundServiceModule = typeof import('@/lib/services/billing-refund-service');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');

vi.mock('server-only', () => ({}));

const stripe = vi.hoisted(() => ({
  charges: [] as unknown[],
  payments: [] as unknown[],
  instrument: null as unknown,
}));

vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  isStripeConfigured: () => true,
  listStripeCustomerCharges: vi.fn(async () => stripe.charges),
  listStripeCustomerPayments: vi.fn(async () => stripe.payments),
  readStripeBillingInstrument: vi.fn(async () => stripe.instrument),
}));
vi.mock('@/lib/server/billing-owner-row', () => ({
  readBillingOwnerRow: vi.fn(async () => ({
    plan_tier: 'premium',
    status: 'past_due',
    stripe_customer_id: 'cus_TESTOWNER123',
    stripe_subscription_id: 'sub_TESTOWNER123',
    apple_original_transaction_id: null,
    google_purchase_token: null,
    current_period_end: null,
  })),
  resolveBillingCustomerId: vi.fn(async () => 'cus_TESTOWNER123'),
}));
vi.mock('@/lib/services/billing-refund-service', async (importOriginal) => ({
  ...(await importOriginal<BillingRefundServiceModule>()),
  listRefundRequests: vi.fn(async () => [{ chargeId: 'ch_PAIDTWICE0001', status: 'pending' }]),
}));

const { billingTransactionsTool, billingPaymentFailuresTool } = await import('../read/billing');
const { chargeRefOf, redactFindings, customerSafeDeclineCode } = await import('../redaction');

const CONVERSATION = '11111111-1111-4111-8111-111111111111';

function charge(reference: string, overrides: Record<string, unknown> = {}) {
  return {
    reference,
    paymentReference: `pi_${reference.slice(3)}`,
    customerReference: 'cus_TESTOWNER123',
    kind: 'subscription',
    amount: { minorUnits: 2000, currency: 'usd' },
    refundedMinorUnits: 0,
    createdAt: new Date('2026-12-10T10:00:00Z'),
    settled: true,
    disputed: false,
    billingCountry: 'US',
    cardCountry: 'US',
    receiptUrl: 'https://pay.stripe.com/receipts/x',
    purchasedLedgerCents: null,
    withdrawalConsent: null,
    ...overrides,
  };
}

function dbWith(storeRows: unknown[] = []): DatabaseAdapter {
  return {
    query: vi.fn(async (sql: string) => (sql.includes('mobile_iap_transactions') ? storeRows : [])),
    execute: vi.fn(),
    transaction: vi.fn(),
  } as unknown as DatabaseAdapter;
}

function contextOf(db: DatabaseAdapter) {
  return {
    db,
    viewer: { kind: 'customer' as const, userId: 'user_1', sessionKey: 'user_1' },
    subject: { conversationId: CONVERSATION, ticketId: null, accountUserId: 'user_1' },
    now: new Date('2026-12-13T00:00:00Z'),
  };
}

beforeEach(() => {
  stripe.charges = [];
  stripe.payments = [];
  stripe.instrument = null;
});

describe('billing.transactions', () => {
  it('names charges by a conversation-scoped ref, never the provider id', async () => {
    stripe.charges = [
      charge('ch_PAIDTWICE0001'),
      charge('ch_PAIDTWICE0002', { createdAt: new Date('2026-12-10T18:00:00Z') }),
      charge('ch_OLDERPAYMENT1', {
        createdAt: new Date('2026-11-10T10:00:00Z'),
        refundedMinorUnits: 2000,
      }),
      charge('ch_SOMEONEELSE01', { customerReference: 'cus_SOMEONEELSE' }),
    ];
    const outcome = await billingTransactionsTool.run(contextOf(dbWith()), {});
    const serialized = JSON.stringify(redactFindings(outcome.findings));
    expect(serialized).not.toMatch(/ch_|pi_|cus_|receipts/);
    const payments = outcome.findings['payments'] as Record<string, unknown>[];
    expect(payments).toHaveLength(3);
    expect(payments[0]).toMatchObject({
      ref: chargeRefOf(CONVERSATION, 'ch_PAIDTWICE0002'),
      status: 'paid',
      same_amount_same_day: true,
    });
    expect(payments[1]).toMatchObject({ refund_request: 'pending', same_amount_same_day: true });
    expect(payments[2]).toMatchObject({ status: 'refunded', same_amount_same_day: false });
  });

  it('gives the same charge a different ref in another conversation', () => {
    expect(chargeRefOf(CONVERSATION, 'ch_X12345678')).not.toBe(
      chargeRefOf('22222222-2222-4222-8222-222222222222', 'ch_X12345678'),
    );
  });

  it('lists store purchases with their store refund route and no web ref', async () => {
    const outcome = await billingTransactionsTool.run(
      contextOf(
        dbWith([
          {
            id: 'x',
            platform: 'ios',
            product_kind: 'subscription',
            plan_tier: 'premium',
            intended_amount_cents: 2000,
            refunded_amount_cents: 0,
            status: 'active',
            purchased_at: '2026-12-01T00:00:00Z',
            created_at: '2026-12-01T00:00:00Z',
          },
        ]),
      ),
      {},
    );
    expect(outcome.findings['store_purchases']).toEqual([
      expect.objectContaining({
        ref: null,
        billed_by: 'App Store',
        refund_route: 'https://reportaproblem.apple.com/',
      }),
    ]);
  });
});

describe('billing.payment_failures', () => {
  it('reports declines without fraud signals and without card numbers', async () => {
    stripe.payments = [
      {
        reference: 'pi_A',
        status: 'requires_payment_method',
        metadata: {},
        failureCode: 'card_declined',
        declineCode: 'stolen_card',
        amountReceived: null,
      },
      {
        reference: 'pi_B',
        status: 'requires_payment_method',
        metadata: { type: 'credit_topup' },
        failureCode: 'card_declined',
        declineCode: 'insufficient_funds',
        amountReceived: null,
      },
      {
        reference: 'pi_C',
        status: 'succeeded',
        metadata: {},
        failureCode: null,
        declineCode: null,
        amountReceived: null,
      },
    ];
    stripe.instrument = {
      currency: 'usd',
      card: { reference: 'pm_1', brand: 'visa', last4: '4242' },
      billingEmail: 'owner@example.com',
    };
    const outcome = await billingPaymentFailuresTool.run(contextOf(dbWith()), {});
    const serialized = JSON.stringify(redactFindings(outcome.findings));
    expect(serialized).not.toContain('stolen_card');
    expect(serialized).not.toContain('4242');
    expect(serialized).not.toContain('example.com');
    expect(outcome.findings).toMatchObject({
      subscription_payment_overdue: true,
      card_on_file: true,
      card_brand: 'visa',
    });
    expect(outcome.findings['failed_payments']).toEqual([
      {
        status: 'declined',
        kind: 'plan',
        failure_code: 'card_declined',
        decline_code: 'generic_decline',
      },
      {
        status: 'declined',
        kind: 'top_up',
        failure_code: 'card_declined',
        decline_code: 'insufficient_funds',
      },
    ]);
  });
});

describe('redactFindings', () => {
  it('strips provider ids, emails and card numbers that a tool let through', () => {
    expect(
      redactFindings({
        a: 'refund re_3Qabcdef12345 sent',
        lettersOnly: 'cus_QwErTyUiOpAsDfGh',
        b: 'mail jane@example.com',
        c: '4242 4242 4242 4242',
        d: 'fine',
        rows: [{ x: 'cus_ABCDEFGH12' }],
      }),
    ).toEqual({
      a: '[redacted]',
      lettersOnly: '[redacted]',
      b: '[redacted]',
      c: '[redacted]',
      d: 'fine',
      rows: [{ x: '[redacted]' }],
    });
    expect(customerSafeDeclineCode('fraudulent')).toBe('generic_decline');
    expect(customerSafeDeclineCode('expired_card')).toBe('expired_card');
  });

  // A made-up value with the shape of a webhook signing secret, joined here so the
  // file holds no literal a secret scanner reads as one.
  const WEBHOOK_SECRET_SHAPED = ['whsec', '5f8a9b0c1d2e' + '3f4a5b6c7d8e'].join('_');

  it.each([
    'acct_1Nv0FGQ9RKHgCVdK',
    'ba_1NAz2x2eZvKYlo2CMtdK3Gx1',
    'po_1OaFDbEcg9tTZuTgNYmX0PKB',
    'sub_sched_1Mr3YdLkdIwHu7ixjop3qtff',
    'tr_1MiN3gLkdIwHu7ixNCZvFdgA',
    WEBHOOK_SECRET_SHAPED,
    'seti_1Mm8s8LkdIwHu7ix0OXBfTRG',
    'cs_test_a1b2c3d4e5f6g7h8i9j0',
  ])('redacts the Stripe id %s', (id) => {
    expect(redactFindings({ note: `see ${id}` })).toEqual({ note: '[redacted]' });
  });

  it('keeps status words that share a provider prefix', () => {
    expect(
      redactFindings({
        state: 'in_review',
        case_status: 'in_progress',
        failure_code: 'card_declined',
        rows: [{ reason_code: 'pending_request' }],
        assessment: 'unused_within_policy',
        reason: 'statutory_withdrawal',
        via: 'support_assistant',
        ref: chargeRefOf(CONVERSATION, 'ch_3QabcDEF12345678'),
      }),
    ).toEqual({
      ref: chargeRefOf(CONVERSATION, 'ch_3QabcDEF12345678'),
      assessment: 'unused_within_policy',
      reason: 'statutory_withdrawal',
      via: 'support_assistant',
      state: 'in_review',
      case_status: 'in_progress',
      failure_code: 'card_declined',
      rows: [{ reason_code: 'pending_request' }],
    });
  });

  it('caps a list at ten rows and drops nested objects', () => {
    const rows = Array.from({ length: 15 }, (_, index) => ({ n: index }));
    const out = redactFindings({ rows, nested: { a: 1 } as never });
    expect(out['rows']).toHaveLength(10);
    expect(out).not.toHaveProperty('nested');
  });
});
