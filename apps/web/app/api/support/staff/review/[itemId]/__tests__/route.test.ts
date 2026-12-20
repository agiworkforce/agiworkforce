import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requireDeskActor: vi.fn(),
  markReviewItemReviewed: vi.fn(),
  auditStaffChange: vi.fn(async () => undefined),
}));
vi.mock('../../../desk-http', async (importOriginal) => ({
  ...(await importOriginal<DeskHttpModule>()),
  NO_STORE: { 'cache-control': 'no-store' },
  requireDeskActor: mocks.requireDeskActor,
}));
vi.mock('@/app/api/admin/staff-actor', async (importOriginal) => ({
  ...(await importOriginal<StaffActorModule>()),
  auditStaffChange: mocks.auditStaffChange,
  field: (name: string, value: unknown) => `${name}=${JSON.stringify(value)}`,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ transaction: (fn: (tx: unknown) => unknown) => fn({ tx: true }) }),
}));
vi.mock('@/lib/support/conversation/review', async (importOriginal) => ({
  ...(await importOriginal<ReviewModule>()),
  markReviewItemReviewed: mocks.markReviewItemReviewed,
}));

import { POST } from '../route';
import { SupportConversationError } from '@/lib/support/conversation/errors';

type DeskHttpModule = typeof import('../../../desk-http');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ReviewModule = typeof import('@/lib/support/conversation/review');
type StaffActorModule = typeof import('@/app/api/admin/staff-actor');

const ID = '0f8b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const context = { params: Promise.resolve({ itemId: ID }) };
const post = (body: unknown) =>
  new NextRequest(`https://agiworkforce.com/api/support/staff/review/${ID}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/support/staff/review/[itemId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireDeskActor.mockResolvedValue({ userId: 'staff_1' });
    mocks.markReviewItemReviewed.mockResolvedValue({ id: ID, status: 'reviewed' });
  });

  it('marks the item reviewed as the signed-in staff member, writes CSRF-guarded, and audits it', async () => {
    const response = await POST(
      post({ expectedStatus: 'open', status: 'reviewed', note: 'Article fixed.' }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mocks.requireDeskActor).toHaveBeenCalledWith(expect.anything(), {
      write: true,
      capability: 'tickets.manage',
    });
    expect(mocks.markReviewItemReviewed).toHaveBeenCalledWith(
      { tx: true },
      { itemId: ID, staffUserId: 'staff_1', note: 'Article fixed.' },
    );
    expect(mocks.auditStaffChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ action: 'support_review_item_reviewed', resourceId: ID }),
      { db: { tx: true } },
    );
  });

  it('answers 409 when the item was already reviewed', async () => {
    mocks.markReviewItemReviewed.mockRejectedValue(
      new SupportConversationError('invalid_transition', 'This item was already reviewed.'),
    );
    const response = await POST(post({ expectedStatus: 'open', status: 'reviewed' }), context);
    expect(response.status).toBe(409);
  });

  it('refuses a malformed id, a body that reviews nothing, and a non-staff caller', async () => {
    expect(
      (
        await POST(post({ expectedStatus: 'open', status: 'reviewed' }), {
          params: Promise.resolve({ itemId: 'x' }),
        })
      ).status,
    ).toBe(404);
    expect((await POST(post({ status: 'open' }), context)).status).toBe(400);
    mocks.requireDeskActor.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await POST(post({ expectedStatus: 'open', status: 'reviewed' }), context)).status).toBe(
      404,
    );
    expect(mocks.markReviewItemReviewed).not.toHaveBeenCalled();
  });
});
