import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type Stripe from 'stripe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type BillingRefundServiceModule = typeof import('@/lib/services/billing-refund-service');
type LoggerModule = typeof import('@/lib/logger');
type RefundModule = typeof import('@/lib/support/actions/refund');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');

const mocks = vi.hoisted(() => ({
  reconcile: vi.fn(),
  post: vi.fn(),
  retrieve: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/billing-refund-service', async (importOriginal) => ({
  ...(await importOriginal<BillingRefundServiceModule>()),
  reconcileProviderRefundIn: mocks.reconcile,
}));
vi.mock('@/lib/support/actions/refund', async (importOriginal) => ({
  ...(await importOriginal<RefundModule>()),
  postProviderRefundUpdateIn: mocks.post,
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  retrieveStripeRefund: mocks.retrieve,
}));

const { dispatchStripeEvent } = await import('../handlers');

const REQUEST = '66666666-6666-4666-8666-666666666666';

function db(): DatabaseAdapter {
  return {
    query: vi.fn(async () => []),
    execute: vi.fn(async () => 0),
    transaction: vi.fn(),
  } as unknown as DatabaseAdapter;
}

function event(type: string, status: string, metadata: Record<string, string>): Stripe.Event {
  lastEvent = { status, metadata };
  return {
    id: `evt_${type}`,
    type,
    created: 1,
    data: {
      object: {
        id: 're_test1',
        object: 'refund',
        charge: 'ch_test1',
        amount: 1500,
        status,
        failure_reason: status === 'failed' ? 'lost_or_stolen_card' : null,
        metadata,
      },
    },
  } as unknown as Stripe.Event;
}

/** Stripe agrees with the event unless a test says otherwise. */
function stripeHolds(status?: string) {
  mocks.retrieve.mockImplementation(async (id: string) => {
    const event = lastEvent;
    return {
      refund: {
        reference: id,
        status: status ?? event.status,
        amount: { currency: 'usd', minorUnits: 1500 },
      },
      chargeReference: 'ch_test1',
      failureReason: event.status === 'failed' ? 'lost_or_stolen_card' : null,
      requestId: event.metadata['refund_request_id'] ?? null,
      metadata: event.metadata,
    };
  });
}

let lastEvent: { status: string; metadata: Record<string, string> } = { status: '', metadata: {} };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reconcile.mockResolvedValue({ change: 'none', link: {}, request: {} });
  stripeHolds();
});

describe('refund state events', () => {
  it.each([
    ['refund.created', 'pending'],
    ['refund.updated', 'succeeded'],
    ['refund.failed', 'failed'],
    ['charge.refund.updated', 'succeeded'],
  ])('%s reconciles the refund request it names with the provider state', async (type, status) => {
    const tx = db();
    await dispatchStripeEvent(tx, {} as never, event(type, status, { refund_request_id: REQUEST }));
    expect(mocks.reconcile).toHaveBeenCalledWith(tx, {
      reference: 're_test1',
      requestId: REQUEST,
      chargeReference: 'ch_test1',
      status,
      amountMinorUnits: 1500,
      failureReason: status === 'failed' ? 'lost_or_stolen_card' : null,
      operatorUserId: null,
      endPlan: false,
    });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    // The conversation line runs in its own savepoint so a failure there cannot undo the reconcile.
    const statements = vi.mocked(tx.query).mock.calls.map(([sql]) => String(sql));
    expect(statements).toEqual([
      'savepoint refund_conversation_update',
      'release savepoint refund_conversation_update',
    ]);
  });

  it('keeps the reconciled request when its conversation line fails', async () => {
    mocks.post.mockRejectedValue(new Error('conversation write failed'));
    const tx = db();
    await expect(
      dispatchStripeEvent(
        tx,
        {} as never,
        event('refund.updated', 'succeeded', { refund_request_id: REQUEST }),
      ),
    ).resolves.toBeUndefined();
    expect(vi.mocked(tx.query).mock.calls.map(([sql]) => String(sql))).toContain(
      'rollback to savepoint refund_conversation_update',
    );
  });

  it('ignores a refund that names no refund request, or not a valid one', async () => {
    await dispatchStripeEvent(db(), {} as never, event('refund.updated', 'succeeded', {}));
    await dispatchStripeEvent(
      db(),
      {} as never,
      event('refund.updated', 'succeeded', { refund_request_id: "x' or 1=1" }),
    );
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });

  it('carries the decision to end the plan to a refund that finishes later', async () => {
    await dispatchStripeEvent(
      db(),
      {} as never,
      event('refund.updated', 'succeeded', { refund_request_id: REQUEST, end_plan: 'true' }),
    );
    expect(mocks.reconcile).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ endPlan: true }),
    );
  });

  it('acts on what Stripe holds now, not on a stale copy in the event', async () => {
    stripeHolds('failed');
    await dispatchStripeEvent(
      db(),
      {} as never,
      event('refund.updated', 'succeeded', { refund_request_id: REQUEST }),
    );
    expect(mocks.reconcile).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('names the operator who issued a refund that finishes later', async () => {
    await dispatchStripeEvent(
      db(),
      {} as never,
      event('refund.updated', 'succeeded', {
        refund_request_id: REQUEST,
        operator_user_id: 'staff_1',
      }),
    );
    expect(mocks.reconcile).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ operatorUserId: 'staff_1' }),
    );
  });
});
