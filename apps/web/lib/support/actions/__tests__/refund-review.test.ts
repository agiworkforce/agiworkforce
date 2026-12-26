import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type BillingRefundStaffModule = typeof import('@/lib/services/billing-refund-staff');
type CaseServiceModule = typeof import('@/lib/support/tickets/case-service');
type LoggerModule = typeof import('@/lib/logger');
type RefundModule = typeof import('../refund');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');

const mocks = vi.hoisted(() => ({
  readRefundRequestForCase: vi.fn(),
  issueOperatorRefund: vi.fn(),
  declineRefundRequest: vi.fn(),
  recordStoreRefund: vi.fn(),
  resolveStaffRefundExposure: vi.fn(),
  refundWithinLimit: vi.fn(),
  requireStepUp: vi.fn(),
  logSecurityEvent: vi.fn(),
  postRefundOutcomeIn: vi.fn(),
  recordCaseEvent: vi.fn(),
}));

type RefundServiceModule = typeof import('@/lib/services/billing-refund-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/billing-refund-service', async (importOriginal) => ({
  ...(await importOriginal<RefundServiceModule>()),
  readRefundRequestForCase: mocks.readRefundRequestForCase,
  issueOperatorRefund: mocks.issueOperatorRefund,
  declineRefundRequest: mocks.declineRefundRequest,
  recordStoreRefund: mocks.recordStoreRefund,
}));
vi.mock('@/lib/services/billing-refund-staff', async (importOriginal) => ({
  ...(await importOriginal<BillingRefundStaffModule>()),
  resolveStaffRefundExposure: mocks.resolveStaffRefundExposure,
  refundWithinLimit: mocks.refundWithinLimit,
}));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: mocks.requireStepUp,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  getClientIp: () => '127.0.0.1',
  logSecurityEvent: mocks.logSecurityEvent,
}));
vi.mock('../refund', async (importOriginal) => ({
  ...(await importOriginal<RefundModule>()),
  postRefundOutcomeIn: mocks.postRefundOutcomeIn,
}));
vi.mock('@/lib/support/tickets/case-service', async (importOriginal) => ({
  ...(await importOriginal<CaseServiceModule>()),
  recordCaseEvent: mocks.recordCaseEvent,
}));

const { decideRefundReview, RefundReviewRefusal } = await import('../refund-review');
const { RefundRequestRefusal } = await import('@/lib/services/billing-refund-service');

const TICKET = '22222222-2222-4222-8222-222222222222';
const REQUEST = '33333333-3333-4333-8333-333333333333';
const FINANCE = {
  userId: 'staff_finance',
  staff: { kind: 'staff' as const, role: 'finance' as const, email: 'finance@example.test' },
} as never;

function record(status: 'pending' | 'refunded' | 'declined', providerStatus: string | null = null) {
  return {
    request: {
      id: REQUEST,
      chargeId: 'ch_test12345678',
      chargeKind: 'top_up',
      chargeAmountCents: 2_500,
      chargeCurrency: 'usd',
      chargeCreatedAt: '2026-12-10T00:00:00.000Z',
      reason: 'not_as_expected',
      details: null,
      assessment: 'needs_review',
      assessedRefundCents: null,
      status,
      refundAmountCents: status === 'refunded' ? 2_500 : null,
      decisionNote: null,
      decidedAt: status === 'pending' ? null : '2026-12-13T00:00:00.000Z',
      createdAt: '2026-12-12T00:00:00.000Z',
      userId: 'user_customer',
      billingCountry: 'US',
      statutoryWithdrawal: false,
      statutory: null,
    },
    chargeId: 'ch_test12345678',
    link: {
      requestId: REQUEST,
      userId: 'user_customer',
      status,
      supportSessionId: '11111111-1111-4111-8111-111111111111',
      supportTicketId: TICKET,
      providerRefundId: null,
      providerRefundStatus: providerStatus,
    },
    providerRefundCheckedAt: null,
    providerFailureReason: null,
    requestedVia: 'support_assistant',
  };
}

const db = {
  transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
} as unknown as DatabaseAdapter;

function input(decision: 'approve' | 'decline' = 'approve') {
  return {
    ticketId: TICKET,
    requestId: REQUEST,
    decision,
    amountCents: null,
    note: 'Approved after review.',
    statutoryOverride: null,
    endPlan: false,
    idempotencyKey: 'dialog-key-1',
    auth: FINANCE,
    request: new NextRequest(
      'https://app.agiworkforce.test/api/support/staff/refund-reviews/x/decision',
      {
        method: 'POST',
      },
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveStaffRefundExposure.mockResolvedValue({
    currency: 'usd',
    minorUnits: 2_500,
    targetUserId: 'user_customer',
  });
  mocks.refundWithinLimit.mockImplementation(async (_auth, _exposure, work: () => unknown) =>
    work(),
  );
  mocks.requireStepUp.mockResolvedValue(undefined);
  mocks.logSecurityEvent.mockResolvedValue(undefined);
});

describe('refund review decisions', () => {
  it('approves within the limit after step-up, then tells the customer and the case', async () => {
    mocks.readRefundRequestForCase
      .mockResolvedValueOnce(record('pending'))
      .mockResolvedValueOnce(record('refunded', 'succeeded'));
    mocks.issueOperatorRefund.mockResolvedValue({ planEnded: false });

    const result = await decideRefundReview(db, input());

    expect(result).toMatchObject({ outcome: 'refunded', replayed: false });
    // Bound to the request, the decision and the amount: a proof for another
    // decision or amount on the same request does not carry over.
    expect(mocks.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.refund',
        resourceId: `${REQUEST}:approve:assessed`,
      }),
    );
    expect(mocks.requireStepUp.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.issueOperatorRefund.mock.invocationCallOrder[0]!,
    );
    expect(mocks.issueOperatorRefund).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        requestId: REQUEST,
        idempotencyKey: 'dialog-key-1',
        endPlan: false,
      }),
    );
    expect(mocks.postRefundOutcomeIn).toHaveBeenCalledTimes(1);
    expect(mocks.postRefundOutcomeIn).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ settlement: 'refunded', plan: 'kept' }),
    );
    expect(mocks.recordCaseEvent).toHaveBeenCalledWith(
      {},
      TICKET,
      { kind: 'staff', userId: 'staff_finance' },
      'refund_decided',
      expect.objectContaining({ decision: 'refunded' }),
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
  });

  it('records a store refund at the same amount the Finance limit reserved', async () => {
    const storeRecord = (status: 'pending' | 'refunded') => {
      const base = record(status);
      return {
        ...base,
        chargeId: 'mobile_iap:ios:2000000000000001',
        request: {
          ...base.request,
          chargeId: 'mobile_iap:ios:2000000000000001',
          chargeKind: 'plan',
          chargeAmountCents: 30_000,
          assessedRefundCents: 5_000,
          refundAmountCents: status === 'refunded' ? 5_000 : null,
        },
      };
    };
    mocks.readRefundRequestForCase
      .mockResolvedValueOnce(storeRecord('pending'))
      .mockResolvedValueOnce(storeRecord('refunded'));
    mocks.recordStoreRefund.mockResolvedValue({});

    await decideRefundReview(db, input());

    expect(mocks.resolveStaffRefundExposure).toHaveBeenCalledWith(
      FINANCE,
      db,
      expect.objectContaining({ amountCents: 5_000 }),
    );
    expect(mocks.recordStoreRefund).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ requestId: REQUEST, amountCents: 5_000 }),
    );
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('returns the decision already made on a double submit, without step-up or a refund', async () => {
    mocks.readRefundRequestForCase.mockResolvedValue(record('refunded', 'succeeded'));

    const result = await decideRefundReview(db, input());

    expect(result).toMatchObject({ outcome: 'refunded', replayed: true });
    expect(mocks.requireStepUp).not.toHaveBeenCalled();
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.postRefundOutcomeIn).not.toHaveBeenCalled();
  });

  it('treats an approve the provider is still processing as decided', async () => {
    mocks.readRefundRequestForCase.mockResolvedValue(record('pending', 'pending'));
    const result = await decideRefundReview(db, input('decline'));
    expect(result).toMatchObject({ outcome: 'processing', replayed: true });
    expect(mocks.declineRefundRequest).not.toHaveBeenCalled();
  });

  it('reports the other reviewer’s decision when it lost a concurrent submit', async () => {
    mocks.readRefundRequestForCase
      .mockResolvedValueOnce(record('pending'))
      .mockResolvedValueOnce(record('refunded', 'succeeded'));
    mocks.issueOperatorRefund.mockRejectedValue(
      new RefundRequestRefusal('That refund request is not pending for this payment.', 409),
    );
    const result = await decideRefundReview(db, input());
    expect(result).toMatchObject({ outcome: 'refunded', replayed: true });
    expect(mocks.postRefundOutcomeIn).not.toHaveBeenCalled();
  });

  it('stops at the Finance limit before any step-up, refund or record', async () => {
    mocks.readRefundRequestForCase.mockResolvedValue(record('pending'));
    mocks.resolveStaffRefundExposure.mockRejectedValue(
      Object.assign(new Error('This refund is above your limit.'), { statusCode: 403 }),
    );
    await expect(decideRefundReview(db, input())).rejects.toThrow('above your limit');
    expect(mocks.requireStepUp).not.toHaveBeenCalled();
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('refunds nothing without a fresh step-up', async () => {
    mocks.readRefundRequestForCase.mockResolvedValue(record('pending'));
    mocks.requireStepUp.mockRejectedValue(new Error('Step-up required'));
    await expect(decideRefundReview(db, input())).rejects.toThrow('Step-up required');
    expect(mocks.issueOperatorRefund).not.toHaveBeenCalled();
  });

  it('declines with no limit to reserve and posts the decline', async () => {
    mocks.readRefundRequestForCase
      .mockResolvedValueOnce(record('pending'))
      .mockResolvedValueOnce(record('declined'));
    const result = await decideRefundReview(db, input('decline'));
    expect(result).toMatchObject({ outcome: 'declined', replayed: false });
    expect(mocks.resolveStaffRefundExposure).not.toHaveBeenCalled();
    expect(mocks.declineRefundRequest).toHaveBeenCalledTimes(1);
    expect(mocks.postRefundOutcomeIn).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ settlement: 'existing', openReview: false }),
    );
  });

  it('refuses a request that is not on this case', async () => {
    mocks.readRefundRequestForCase.mockResolvedValue(null);
    await expect(decideRefundReview(db, input())).rejects.toBeInstanceOf(RefundReviewRefusal);
    expect(mocks.requireStepUp).not.toHaveBeenCalled();
  });
});
