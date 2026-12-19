import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');
type ModuleRefundReview = typeof import('@/lib/support/actions/refund-review');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const TICKET = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';
const REQUEST_ID = '1b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  decide: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
  dispatchNotificationsAfterResponse: vi.fn(),
}));
vi.mock('@/lib/support/actions/refund-review', async (importOriginal) => ({
  ...(await importOriginal<ModuleRefundReview>()),
  decideRefundReview: mocks.decide,
}));

import { RefundReviewRefusal } from '@/lib/support/actions/refund-review';
import { POST } from '../route';

const body = {
  requestId: REQUEST_ID,
  decision: 'approve',
  amountCents: null,
  note: 'Refunded as asked.',
  statutoryOverride: null,
  idempotencyKey: 'dialog-key-1',
};
const request = (payload: unknown = body) =>
  new NextRequest(`https://agiworkforce.com/api/support/staff/refund-reviews/${TICKET}/decision`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
const context = { params: Promise.resolve({ ticketId: TICKET }) };

describe('POST /api/support/staff/refund-reviews/[ticketId]/decision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_finance',
      staff: { kind: 'staff', role: 'finance' },
    });
  });

  it('needs billing.refund, not tickets.manage', async () => {
    mocks.guard.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await POST(request(), context)).status).toBe(404);
    expect(mocks.guard).toHaveBeenCalledWith(expect.anything(), {
      write: true,
      capability: 'billing.refund',
    });
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it('passes the decision with its idempotency key to the refund engine', async () => {
    mocks.decide.mockResolvedValue({
      outcome: 'refunded',
      request: { requestId: REQUEST_ID, details: 'Charged twice for December.' },
      replayed: false,
    });
    const response = await POST(request(), context);
    expect(response.status).toBe(200);
    expect(mocks.decide).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        ticketId: TICKET,
        requestId: REQUEST_ID,
        idempotencyKey: 'dialog-key-1',
      }),
    );
    expect(await response.json()).toEqual({
      outcome: 'refunded',
      review: { requestId: REQUEST_ID, details: 'Charged twice for December.' },
      replayed: false,
    });
  });

  it('answers an already decided request with 409 and its reason', async () => {
    mocks.decide.mockRejectedValue(
      new RefundReviewRefusal('already_decided', 409, 'Already decided.'),
    );
    const response = await POST(request(), context);
    expect(response.status).toBe(409);
    const payload = (await response.json()) as { error: { details?: unknown; message: string } };
    expect(payload.error.details).toEqual({ reason: 'already_decided' });
  });

  it('refuses a decision without a note or key', async () => {
    expect((await POST(request({ ...body, note: '' }), context)).status).toBe(400);
    expect((await POST(request({ ...body, idempotencyKey: undefined }), context)).status).toBe(400);
    expect(mocks.decide).not.toHaveBeenCalled();
  });
});
