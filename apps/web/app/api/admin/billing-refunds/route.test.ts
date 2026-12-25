import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest, NextResponse } from 'next/server';
type ScanModule0 = typeof import('@/lib/csrf');
type ScanModule1 = typeof import('@/lib/rate-limit');
type ScanModule3 = typeof import('@/lib/security-audit');
type ScanModule4 = typeof import('@/lib/server/neon-db');
type ScanModule5 = typeof import('@/lib/server/payments/stripe-provider');
type ScanModule6 = typeof import('@/lib/services/billing-refund-service');

const mocks = vi.hoisted(() => ({
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  retrieveStripeCharge: vi.fn(),
  logSecurityEvent: vi.fn(),
  getNeonDb: vi.fn(),
  isStripeConfigured: vi.fn(),
  declineRefundRequest: vi.fn(),
  recordStoreRefund: vi.fn(),
  issueOperatorRefund: vi.fn(),
  listPendingRefundRequests: vi.fn(),
  lookupAccountBilling: vi.fn(),
  releaseUsageCredits: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  logSecurityEvent: mocks.logSecurityEvent,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  getNeonDb: mocks.getNeonDb,
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  isStripeConfigured: mocks.isStripeConfigured,
  retrieveStripeCharge: mocks.retrieveStripeCharge,
}));
vi.mock('@/lib/services/billing-refund-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  declineRefundRequest: mocks.declineRefundRequest,
  recordStoreRefund: mocks.recordStoreRefund,
  issueOperatorRefund: mocks.issueOperatorRefund,
  listPendingRefundRequests: mocks.listPendingRefundRequests,
  lookupAccountBilling: mocks.lookupAccountBilling,
}));

type PrepaidCreditServiceModule = typeof import('@/lib/services/prepaid-credit-service');
vi.mock('@/lib/services/prepaid-credit-service', async (importOriginal) => ({
  ...(await importOriginal<PrepaidCreditServiceModule>()),
  releaseUsageCredits: mocks.releaseUsageCredits,
}));

import { MICROUSD_PER_USD } from '@agiworkforce/types';
import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../__tests__/staff-actors';
import { GET, POST } from './route';
import { getClerkAuthUser } from '@/lib/api-auth';
import { RefundRequestRefusal } from '@/lib/services/billing-refund-service';

const OPERATOR_ID = userIdOf('ceo');
const DB = { query: vi.fn(), execute: vi.fn() };
const REQUEST_ID = '5d1f7a52-3a4c-4f4e-9c61-2f7d8f0c1a11';
const CHARGE_ID = 'ch_3PabcdefGHIJ';
const PENDING = [{ id: REQUEST_ID, userId: 'user_1', chargeId: CHARGE_ID, status: 'pending' }];
const DECLINED = { id: REQUEST_ID, userId: 'user_1', chargeId: CHARGE_ID, status: 'declined' };
const REFUNDED = {
  refundId: 're_1',
  refundStatus: 'succeeded',
  amountCents: 2_000,
  currency: 'usd',
  userId: 'user_1',
  planEnded: false,
  request: null,
};

function get(query?: string) {
  const url = new URL('https://agiworkforce.com/api/admin/billing-refunds');
  if (query !== undefined) url.searchParams.set('q', query);
  return new NextRequest(url);
}

/** The page binds its proof to the payment a refund spends, or the request a decision closes. */
function proofTarget(body: unknown): string {
  const { chargeId, requestId } = body as { chargeId?: string; requestId?: string };
  return chargeId ?? requestId ?? 'none';
}

function post(
  body: unknown,
  idempotencyKey: string | null = 'operator-refund-1',
  options: { actor?: ActorName; proof?: boolean } = {},
) {
  const { actor = 'ceo', proof = true } = options;
  return new NextRequest('https://agiworkforce.com/api/admin/billing-refunds', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(proof ? stepUpHeaders(actor, 'admin.refund', proofTarget(body)) : {}),
    },
    body: JSON.stringify(body),
  });
}

const refund = {
  action: 'refund',
  chargeId: CHARGE_ID,
  amountCents: null,
  note: 'Charged twice on the same day',
  stripeReason: 'duplicate',
  requestId: null,
  endPlan: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  actAs('ceo');
  mocks.logSecurityEvent.mockResolvedValue(undefined);
  mocks.getNeonDb.mockReturnValue(DB);
  mocks.isStripeConfigured.mockReturnValue(true);
  mocks.listPendingRefundRequests.mockResolvedValue(PENDING);
  mocks.lookupAccountBilling.mockResolvedValue({ userId: 'user_1', charges: [] });
  mocks.declineRefundRequest.mockResolvedValue({ request: DECLINED, customerNotified: true });
  mocks.issueOperatorRefund.mockResolvedValue(REFUNDED);
});

describe('GET /api/admin/billing-refunds', () => {
  it('lists the pending refund requests for a platform operator, never cached', async () => {
    const response = await GET(get());

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ pending: PENDING });
    expect(mocks.listPendingRefundRequests).toHaveBeenCalledWith(DB);
  });

  it('hides the console from anyone who is not a platform operator', async () => {
    actAs('nobody');

    const response = await GET(get());

    expect(response.status).toBe(404);
    expect(mocks.listPendingRefundRequests).not.toHaveBeenCalled();
  });

  it('looks an account up by the operator query', async () => {
    const response = await GET(get('user@example.com'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ account: { userId: 'user_1', charges: [] } });
    expect(mocks.lookupAccountBilling).toHaveBeenCalledWith(DB, 'user@example.com');
  });

  it('answers 404 when no account matches the lookup', async () => {
    mocks.lookupAccountBilling.mockResolvedValueOnce(null);

    const response = await GET(get('nobody@example.com'));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { message: 'No account matches that lookup.' },
    });
  });

  it('rejects a lookup over 320 characters', async () => {
    const response = await GET(get('x'.repeat(321)));

    expect(response.status).toBe(400);
    expect(mocks.lookupAccountBilling).not.toHaveBeenCalled();
  });

  it('refuses a lookup when Stripe is not configured', async () => {
    mocks.isStripeConfigured.mockReturnValueOnce(false);

    const response = await GET(get('user@example.com'));

    expect(response.status).toBe(503);
    expect(mocks.lookupAccountBilling).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/billing-refunds', () => {
  it('issues a refund under the operator idempotency key and records who did it and why', async () => {
    const response = await POST(post(refund));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(REFUNDED);
    expect(mocks.issueOperatorRefund).toHaveBeenCalledWith(DB, {
      operatorUserId: OPERATOR_ID,
      chargeId: CHARGE_ID,
      amountCents: null,
      note: 'Charged twice on the same day',
      stripeReason: 'duplicate',
      requestId: null,
      endPlan: false,
      idempotencyKey: 'operator-refund-1',
      statutoryOverrideReason: null,
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR_ID,
        eventType: 'admin_action',
        severity: 'high',
        endpoint: '/api/admin/billing-refunds',
        details: expect.objectContaining({
          action: 'charge_refunded',
          refundId: 're_1',
          targetUserId: 'user_1',
          reason: 'Charged twice on the same day',
        }),
      }),
    );
  });

  it('declines a pending request with the operator note', async () => {
    const response = await POST(
      post({ action: 'decline', requestId: REQUEST_ID, note: 'Outside the refund window' }, null),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ request: DECLINED, customerNotified: true });
    expect(mocks.declineRefundRequest).toHaveBeenCalledWith(DB, {
      operatorUserId: OPERATOR_ID,
      requestId: REQUEST_ID,
      note: 'Outside the refund window',
      statutoryOverrideReason: null,
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'refund_request_declined' }),
      }),
    );
  });

  it('audits a statutory override reason before the refund moves money', async () => {
    const override = 'The buyer is a business, not a consumer.';
    const response = await POST(
      post({ ...refund, requestId: REQUEST_ID, amountCents: 500, statutoryOverride: override }),
    );

    expect(response.status).toBe(200);
    expect(mocks.logSecurityEvent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'charge_refund_requested',
          statutoryOverride: override,
        }),
      }),
      { required: true },
    );
    expect(mocks.issueOperatorRefund).toHaveBeenCalledWith(
      DB,
      expect.objectContaining({ statutoryOverrideReason: override }),
    );
  });

  it('audits a statutory override reason before declining, and refuses to decline when it cannot', async () => {
    const override = 'The buyer is a business, not a consumer.';
    mocks.logSecurityEvent.mockRejectedValueOnce(new Error('audit store unavailable'));

    const response = await POST(
      post(
        {
          action: 'decline',
          requestId: REQUEST_ID,
          note: 'Outside the refund window',
          statutoryOverride: override,
        },
        null,
      ),
    );

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'refund_request_decline_requested',
          statutoryOverride: override,
        }),
      }),
      { required: true },
    );
    expect(mocks.declineRefundRequest).not.toHaveBeenCalled();
  });

  it('records a store refund without Stripe or an idempotency key, and audits it', async () => {
    mocks.isStripeConfigured.mockReturnValue(false);
    mocks.recordStoreRefund.mockResolvedValue({
      request: {
        id: REQUEST_ID,
        userId: 'user_1',
        chargeId: 'mobile_iap:ios:2000000123',
        status: 'refunded',
        refundAmountCents: 2_000,
      },
      customerNotified: true,
    });

    const response = await POST(
      post(
        {
          action: 'store_refund',
          requestId: REQUEST_ID,
          amountCents: null,
          note: 'Refunded through App Store.',
        },
        null,
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.recordStoreRefund).toHaveBeenCalledWith(DB, {
      operatorUserId: OPERATOR_ID,
      requestId: REQUEST_ID,
      amountCents: null,
      note: 'Refunded through App Store.',
    });
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR_ID,
        details: expect.objectContaining({
          action: 'store_refund_recorded',
          chargeId: 'mobile_iap:ios:2000000123',
          amountCents: 2_000,
        }),
      }),
    );
  });

  it('reports that the customer was not told when the decline notification was not saved', async () => {
    mocks.declineRefundRequest.mockResolvedValueOnce({
      request: DECLINED,
      customerNotified: false,
    });

    const response = await POST(
      post({ action: 'decline', requestId: REQUEST_ID, note: 'Outside the refund window' }, null),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ request: DECLINED, customerNotified: false });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'refund_request_declined',
          customerNotified: false,
        }),
      }),
    );
  });

  it('reports that the customer was not told when the store refund notification was not saved', async () => {
    mocks.recordStoreRefund.mockResolvedValueOnce({
      request: { ...DECLINED, status: 'refunded', refundAmountCents: 2_000 },
      customerNotified: false,
    });

    const response = await POST(
      post(
        { action: 'store_refund', requestId: REQUEST_ID, amountCents: null, note: 'Done.' },
        null,
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ customerNotified: false });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'store_refund_recorded',
          customerNotified: false,
        }),
      }),
    );
  });

  it('answers 409 when the request is not a pending store charge', async () => {
    mocks.recordStoreRefund.mockRejectedValue(
      new RefundRequestRefusal('That request is not a pending store charge.', 409),
    );

    const response = await POST(
      post({ action: 'store_refund', requestId: REQUEST_ID, amountCents: null, note: 'Done.' }),
    );

    expect(response.status).toBe(409);
    // What was asked is on record, and no outcome is: nothing was recorded as refunded.
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(1);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'store_refund_requested' }),
      }),
      { required: true },
    );
  });

  it('refuses a write that fails the CSRF check before resolving the operator', async () => {
    mocks.requireCsrfToken.mockResolvedValueOnce(
      NextResponse.json({ error: { code: 'CSRF_REQUIRED' } }, { status: 403 }),
    );

    const response = await POST(post(refund));

    expect(response.status).toBe(403);
    expect(vi.mocked(getClerkAuthUser)).not.toHaveBeenCalled();
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('hides the action from anyone who is not a platform operator', async () => {
    actAs('nobody');

    const response = await POST(post(refund));

    expect(response.status).toBe(404);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown action', { action: 'void', requestId: REQUEST_ID, note: 'x' }],
    ['a charge id that is not a payment', { ...refund, chargeId: 'in_123456789' }],
    ['a refund with no note', { ...refund, note: '   ' }],
    ['a zero amount', { ...refund, amountCents: 0 }],
    ['a Stripe reason outside the list', { ...refund, stripeReason: 'goodwill' }],
    ['a decline without a request id', { action: 'decline', note: 'x' }],
  ])('rejects %s', async (_label, body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(400);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.declineRefundRequest).not.toHaveBeenCalled();
  });

  it('requires an idempotency key before it moves money', async () => {
    const response = await POST(post(refund, null));

    expect(response.status).toBe(400);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('refuses a refund when Stripe is not configured', async () => {
    mocks.isStripeConfigured.mockReturnValueOnce(false);

    const response = await POST(post(refund));

    expect(response.status).toBe(503);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('maps a refusal from the refund rules to its status after recording the attempt', async () => {
    mocks.issueOperatorRefund.mockRejectedValueOnce(
      new RefundRequestRefusal('That payment is disputed with the bank.', 409),
    );

    const response = await POST(post(refund));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { message: 'That payment is disputed with the bank.' },
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(1);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'charge_refund_requested' }),
      }),
      { required: true },
    );
  });

  it('maps an unknown request on decline to 404', async () => {
    mocks.declineRefundRequest.mockRejectedValueOnce(
      new RefundRequestRefusal('No pending request has that id.', 404),
    );

    const response = await POST(post({ action: 'decline', requestId: REQUEST_ID, note: 'x' }));

    expect(response.status).toBe(404);
  });
});

const LIMITS = {
  support_grant_max_microusd: String(50 * MICROUSD_PER_USD),
  support_money_total_microusd_per_day: String(100 * MICROUSD_PER_USD),
  support_usage_resets_per_day: 20,
  finance_grant_max_microusd: String(500 * MICROUSD_PER_USD),
  finance_refund_max_microusd: String(100 * MICROUSD_PER_USD),
  finance_money_total_microusd_per_day: String(1000 * MICROUSD_PER_USD),
  finance_plan_changes_per_day: 20,
  test_account_override_days: 30,
};
const CUSTOMER = 'user_customer';

function charge(amountCents: number, options: { refunded?: number; currency?: string } = {}) {
  return {
    reference: CHARGE_ID,
    amount: { minorUnits: amountCents, currency: options.currency ?? 'usd' },
    refundedMinorUnits: options.refunded ?? 0,
    customerReference: 'cus_customer1',
  };
}

/** What the day's money total has counted, as the usage table would hold it. */
const day = { used: 0 };

function storeDb(
  row: { charge_amount_cents: number; charge_currency: string } | null,
  options: { owner?: string | null; staffTargets?: string[] } = {},
) {
  const { owner = CUSTOMER, staffTargets = [] } = options;
  day.used = 0;
  DB.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('from public.staff_limits')) return [LIMITS];
    if (sql.includes('from public.billing_refund_requests')) {
      return row ? [{ user_id: owner ?? CUSTOMER, ...row }] : [];
    }
    if (sql.includes('from public.profiles')) return owner ? [{ user_id: owner }] : [];
    if (sql.includes('from public.staff_roles')) {
      return staffTargets.includes(String(params[0])) ? [{ user_id: params[0] }] : [];
    }
    if (sql.includes('insert into public.staff_limit_usage')) {
      const amount = Number(params[3]);
      if (day.used + amount > Number(params[2])) return [];
      day.used += amount;
      return [{ used: day.used, usage_day: '2026-12-08' }];
    }
    return [];
  });
  DB.execute.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('update public.staff_limit_usage')) day.used -= Number(params[3]);
    return 1;
  });
}

describe('billing refunds by staff role', () => {
  beforeEach(() => {
    storeDb(null);
    mocks.retrieveStripeCharge.mockResolvedValue(charge(10_000));
  });

  it('follows the registry: Finance and the CEO read and decide refunds, nobody else does', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/billing-refunds'), () => GET(get()));
    await expectCapabilityGate(capabilityOf('POST', 'admin/billing-refunds'), () =>
      POST(post({ action: 'void' }, null, { proof: false })),
    );
  });

  it('keeps Support out of refunds entirely', async () => {
    actAs('support');

    const response = await POST(post(refund, 'operator-refund-2', { actor: 'support' }));

    expect(response.status).toBe(404);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.retrieveStripeCharge).not.toHaveBeenCalled();
  });

  it('refunds a whole $100 payment for Finance, which is exactly the limit', async () => {
    actAs('finance');

    const response = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));

    expect(response.status).toBe(200);
    expect(mocks.issueOperatorRefund).toHaveBeenCalledWith(
      DB,
      expect.objectContaining({ operatorUserId: userIdOf('finance'), chargeId: CHARGE_ID }),
    );
  });

  it('refuses $100.01 for Finance and says the CEO must do it', async () => {
    actAs('finance');

    const response = await POST(
      post({ ...refund, amountCents: 10_001 }, 'operator-refund-2', { actor: 'finance' }),
    );

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain('needs the CEO');
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('counts an omitted amount as the whole refundable balance of the payment', async () => {
    actAs('finance');
    mocks.retrieveStripeCharge.mockResolvedValue(charge(25_000, { refunded: 10_000 }));

    const over = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));
    expect(over.status).toBe(403);

    mocks.retrieveStripeCharge.mockResolvedValue(charge(25_000, { refunded: 17_000 }));
    const within = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));
    expect(within.status).toBe(200);
  });

  it('sends a payment in another currency to the CEO, which has no dollar value to compare', async () => {
    actAs('finance');
    mocks.retrieveStripeCharge.mockResolvedValue(charge(500, { currency: 'eur' }));

    const response = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));

    expect(response.status).toBe(403);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('lets the CEO refund above the Finance limit without reading the payment first', async () => {
    mocks.retrieveStripeCharge.mockResolvedValue(charge(900_000));

    const response = await POST(post({ ...refund, amountCents: 900_000 }));

    expect(response.status).toBe(200);
    expect(mocks.retrieveStripeCharge).not.toHaveBeenCalled();
  });

  it('applies the same limit when Finance records a store refund', async () => {
    actAs('finance');
    const store = {
      action: 'store_refund',
      requestId: REQUEST_ID,
      amountCents: null,
      note: 'Done.',
    };
    mocks.recordStoreRefund.mockResolvedValue({
      request: {
        id: REQUEST_ID,
        userId: 'user_1',
        chargeId: 'mobile_iap:ios:1',
        status: 'refunded',
      },
      customerNotified: true,
    });

    storeDb({ charge_amount_cents: 12_000, charge_currency: 'usd' });
    expect((await POST(post(store, null, { actor: 'finance' }))).status).toBe(403);
    expect(mocks.recordStoreRefund).not.toHaveBeenCalled();

    storeDb({ charge_amount_cents: 9_900, charge_currency: 'usd' });
    expect((await POST(post(store, null, { actor: 'finance' }))).status).toBe(200);
  });

  it('counts what Finance refunds against its daily money total and refuses the one that passes it', async () => {
    actAs('finance');
    mocks.retrieveStripeCharge.mockResolvedValue(charge(10_000));
    for (let n = 0; n < 10; n += 1) {
      expect((await POST(post(refund, `operator-refund-${n}`, { actor: 'finance' }))).status).toBe(
        200,
      );
    }
    expect(day.used).toBe(1000 * MICROUSD_PER_USD);

    const over = await POST(post(refund, 'operator-refund-11', { actor: 'finance' }));
    expect(over.status).toBe(403);
    expect(JSON.stringify(await over.json())).toContain('daily limit');
    expect(mocks.issueOperatorRefund).toHaveBeenCalledTimes(10);
  });

  it('gives the amount back when the refund fails, so a retry is not counted twice', async () => {
    actAs('finance');
    mocks.issueOperatorRefund.mockRejectedValueOnce(
      new RefundRequestRefusal('This payment is already refunded.', 409),
    );

    const failed = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));

    expect(failed.status).toBe(409);
    expect(day.used).toBe(0);
    expect((await POST(post(refund, 'operator-refund-2', { actor: 'finance' }))).status).toBe(200);
    expect(day.used).toBe(100 * MICROUSD_PER_USD);
  });

  it('counts nothing for the CEO', async () => {
    expect((await POST(post(refund))).status).toBe(200);
    expect(day.used).toBe(0);
  });

  it('refuses a refund to a staff account, the actor included, and names the CEO', async () => {
    actAs('finance');
    for (const target of ['user_support', userIdOf('finance')]) {
      storeDb(null, { owner: target, staffTargets: ['user_support'] });
      const response = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));
      expect(response.status, target).toBe(403);
      expect(JSON.stringify(await response.json())).toMatch(/own account|staff/);
    }
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(day.used).toBe(0);
  });

  it('sends a payment no account owns to the CEO, since nobody can be shown not to be staff', async () => {
    actAs('finance');
    storeDb(null, { owner: null });

    const response = await POST(post(refund, 'operator-refund-2', { actor: 'finance' }));

    expect(response.status).toBe(403);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('refuses every action without a fresh proof, and a proof for another target', async () => {
    const missing = await POST(post(refund, 'operator-refund-2', { proof: false }));
    expect(missing.status).toBe(403);
    expect(await missing.json()).toMatchObject({
      error: { code: 'STEP_UP_REQUIRED', details: { action: 'admin.refund' } },
    });

    const wrongTarget = new NextRequest('https://agiworkforce.com/api/admin/billing-refunds', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'operator-refund-2',
        ...stepUpHeaders('ceo', 'admin.refund', 'ch_someoneElse1234'),
      },
      body: JSON.stringify(refund),
    });
    expect((await POST(wrongTarget)).status).toBe(403);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.declineRefundRequest).not.toHaveBeenCalled();
  });

  it('writes who did it, in which role, and the status before and after', async () => {
    actAs('finance');

    await POST(
      post({ ...refund, requestId: REQUEST_ID }, 'operator-refund-2', { actor: 'finance' }),
    );

    expect(mocks.logSecurityEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        userId: userIdOf('finance'),
        details: expect.objectContaining({
          action: 'charge_refunded',
          actorRole: 'finance',
          statusBefore: 'pending',
          statusAfter: 'refunded',
        }),
      }),
    );
  });

  it('records the CEO as platform_admin in the same record', async () => {
    await POST(post(refund));

    expect(mocks.logSecurityEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ actorRole: 'platform_admin' }),
      }),
    );
  });

  it('requires a proof before a decline too, bound to the request', async () => {
    const body = { action: 'decline', requestId: REQUEST_ID, note: 'Outside the refund window' };

    const refused = await POST(post(body, null, { proof: false }));
    expect(refused.status).toBe(403);
    expect(mocks.declineRefundRequest).not.toHaveBeenCalled();

    actAs('finance');
    expect((await POST(post(body, null, { actor: 'finance' }))).status).toBe(200);
  });
});

describe('clearing the warning on a credit purchase', () => {
  const release = {
    action: 'release_credit_hold',
    userId: 'user_1',
    chargeId: CHARGE_ID,
    note: 'Bank statement matches the account holder',
  };

  it('releases that purchase only, moves no money and records both the request and the result', async () => {
    actAs('ceo');
    mocks.releaseUsageCredits.mockResolvedValue(true);

    const response = await POST(post(release));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ creditsPayAgain: true });
    expect(mocks.releaseUsageCredits).toHaveBeenCalledWith(DB, 'user_1', CHARGE_ID);
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    const recorded = mocks.logSecurityEvent.mock.calls.map(([event]) => event.details.action);
    expect(recorded).toEqual(['credit_hold_release_requested', 'credit_hold_released']);
  });

  it('lets no one clear a hold on their own account, or without a reason', async () => {
    actAs('ceo');

    expect((await POST(post({ ...release, userId: OPERATOR_ID }))).status).toBe(403);
    expect((await POST(post({ ...release, note: ' ' }))).status).toBe(400);
    expect(mocks.releaseUsageCredits).not.toHaveBeenCalled();
  });

  it('releases nothing without a fresh proof', async () => {
    actAs('ceo');

    const response = await POST(post(release, 'operator-refund-1', { proof: false }));

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.releaseUsageCredits).not.toHaveBeenCalled();
  });
});
