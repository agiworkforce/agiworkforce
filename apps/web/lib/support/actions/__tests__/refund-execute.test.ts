import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type BillingModule = typeof import('@/lib/support/tools/read/billing');
type CaseServiceModule = typeof import('@/lib/support/tickets/case-service');
type ConversationModule = typeof import('@/lib/support/conversation');
type LoggerModule = typeof import('@/lib/logger');
type OutboxModule = typeof import('@/lib/support/notifications/outbox');
type RecorderModule = typeof import('@/lib/support/tools/recorder');

/**
 * What the customer is told after confirming a refund card when the automatic
 * settlement could not finish: Stripe is asked first, so a refund it already made
 * is reported as refunded, not as "in review".
 */

const mocks = vi.hoisted(() => ({
  fileRefundRequest: vi.fn(),
  refresh: vi.fn(),
  append: vi.fn(),
  openCase: vi.fn(),
  record: vi.fn(),
}));

type RefundServiceModule = typeof import('@/lib/services/billing-refund-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/billing-refund-service', async (importOriginal) => ({
  ...(await importOriginal<RefundServiceModule>()),
  fileRefundRequest: mocks.fileRefundRequest,
  refreshRefundRequestFromProvider: mocks.refresh,
}));
vi.mock('@/lib/support/tools/read/billing', async (importOriginal) => ({
  ...(await importOriginal<BillingModule>()),
  readSubjectBilling: vi.fn(async () => ({ customerId: 'cus_test12345678' })),
}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ConversationModule>()),
  appendConversationEvent: mocks.append,
}));
vi.mock('@/lib/support/tickets/case-service', async (importOriginal) => ({
  ...(await importOriginal<CaseServiceModule>()),
  openOrReopenCase: mocks.openCase,
}));
vi.mock('@/lib/support/notifications/outbox', async (importOriginal) => ({
  ...(await importOriginal<OutboxModule>()),
  queueSupportNotification: vi.fn(),
}));
vi.mock('@/lib/support/tools/recorder', async (importOriginal) => ({
  ...(await importOriginal<RecorderModule>()),
  recordCustomerActionRun: mocks.record,
}));

const { requestRefundAction } = await import('../refund');

const CONVERSATION = '11111111-1111-4111-8111-111111111111';

function request(status: 'pending' | 'refunded') {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    chargeId: 'ch_test12345678',
    chargeKind: 'plan',
    chargeAmountCents: 800,
    chargeCurrency: 'usd',
    chargeCreatedAt: '2026-12-12T00:00:00.000Z',
    reason: 'not_as_expected',
    details: null,
    assessment: 'unused_within_policy',
    assessedRefundCents: 800,
    status,
    refundAmountCents: status === 'refunded' ? 800 : null,
    decisionNote: null,
    decidedAt: status === 'refunded' ? '2026-12-13T00:00:00.000Z' : null,
    createdAt: '2026-12-13T00:00:00.000Z',
  };
}

const db = {
  query: vi.fn(async () => []),
  execute: vi.fn(),
  transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
} as unknown as DatabaseAdapter;

const context = {
  db,
  userId: 'user_1',
  conversationId: CONVERSATION,
  now: new Date('2026-12-13T00:00:00Z'),
  proposalId: '88888888-8888-4888-8888-888888888888',
};
const params = { chargeId: 'ch_test12345678', reason: 'not_as_expected' as const, details: null };
const prepared = {
  summary: '',
  effects: [],
  facts: [],
  reversible: false,
  expectation: { outcome: 'automatic' },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.openCase.mockResolvedValue({ ticketId: 'ticket-1' });
});

describe('a confirmed refund whose settlement did not finish', () => {
  it('reports the refund Stripe already made instead of sending it to review', async () => {
    mocks.fileRefundRequest.mockResolvedValue({
      request: request('pending'),
      created: true,
      settlement: 'failed',
      providerRefundStatus: null,
      plan: 'unknown',
    });
    mocks.refresh.mockResolvedValue({
      request: request('refunded'),
      change: 'refunded',
      planEnded: true,
      plan: 'ended',
      link: { providerRefundStatus: 'succeeded' },
    });

    const result = await requestRefundAction.execute(context, params, prepared);

    expect(result.message).toMatch(/^Refunded \$8\.00/);
    expect(result.message).toContain('The plan this paid for has ended.');
    expect(mocks.openCase).not.toHaveBeenCalled();
    expect(mocks.append).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ payload: expect.objectContaining({ state: 'refunded' }) }),
    );
  });

  it('opens the refund review when Stripe holds no refund for it', async () => {
    mocks.fileRefundRequest.mockResolvedValue({
      request: request('pending'),
      created: true,
      settlement: 'failed',
      providerRefundStatus: null,
      plan: 'unknown',
    });
    mocks.refresh.mockResolvedValue(null);

    await requestRefundAction.execute(context, params, prepared);

    expect(mocks.openCase).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ escalationReason: 'refund_review' }),
    );
    expect(mocks.append).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ payload: expect.objectContaining({ state: 'in_review' }) }),
    );
  });

  it.each([
    ['kept', 'The refund did not end your plan.'],
    ['unknown', 'whether your plan has ended'],
  ] as const)('says no plan has ended when it was %s', async (plan, words) => {
    mocks.fileRefundRequest.mockResolvedValue({
      request: request('refunded'),
      created: true,
      settlement: 'refunded',
      providerRefundStatus: 'succeeded',
      plan,
    });
    const result = await requestRefundAction.execute(context, params, prepared);
    expect(result.message).toContain(words);
    expect(result.message).not.toContain('The plan this paid for has ended.');
  });

  it('does not ask Stripe again when the settlement finished', async () => {
    mocks.fileRefundRequest.mockResolvedValue({
      request: request('refunded'),
      created: true,
      settlement: 'refunded',
      providerRefundStatus: 'succeeded',
      plan: 'ended',
    });
    await requestRefundAction.execute(context, params, prepared);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
