import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requireDeskActor: vi.fn(),
  listReviewItems: vi.fn(),
  recordAuditEvent: vi.fn(),
}));
vi.mock('../../desk-http', async (importOriginal) => ({
  ...(await importOriginal<DeskHttpModule>()),
  NO_STORE: { 'cache-control': 'no-store' },
  requireDeskActor: mocks.requireDeskActor,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/support/conversation/review', async (importOriginal) => ({
  ...(await importOriginal<ReviewModule>()),
  listReviewItems: mocks.listReviewItems,
}));

import { GET } from '../route';

type DeskHttpModule = typeof import('../../desk-http');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ReviewModule = typeof import('@/lib/support/conversation/review');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const get = (query = '') =>
  new NextRequest(`https://agiworkforce.com/api/support/staff/review${query}`);

describe('GET /api/support/staff/review', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireDeskActor.mockResolvedValue({
      userId: 'staff_1',
      staff: { kind: 'staff', role: 'support', email: 'support@example.test' },
    });
    mocks.listReviewItems.mockResolvedValue({ items: [], nextCursor: null, counts: {} });
  });

  it('asks for tickets.manage and lists open items by default', async () => {
    const response = await GET(get());
    expect(response.status).toBe(200);
    expect(mocks.requireDeskActor).toHaveBeenCalledWith(expect.anything(), {
      write: false,
      capability: 'tickets.manage',
    });
    expect(mocks.listReviewItems).toHaveBeenCalledWith({}, { status: 'open' });
  });

  it('returns the guard refusal and reads nothing for a non-staff caller', async () => {
    mocks.requireDeskActor.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await GET(get())).status).toBe(404);
    expect(mocks.listReviewItems).not.toHaveBeenCalled();
  });

  it('refuses an unknown kind or status', async () => {
    expect((await GET(get('?kind=everything'))).status).toBe(400);
    expect((await GET(get('?status=deleted'))).status).toBe(400);
    expect(mocks.listReviewItems).not.toHaveBeenCalled();
  });

  it('records the read, throttled like the desk lists, because items quote customers', async () => {
    mocks.requireDeskActor.mockResolvedValue({
      userId: 'staff_review_audit',
      staff: { kind: 'staff', role: 'support', email: 'support@example.test' },
    });
    mocks.listReviewItems.mockResolvedValue({
      items: [{ id: 'r1' }, { id: 'r2' }],
      nextCursor: null,
      counts: {},
    });
    expect((await GET(get())).status).toBe(200);
    expect((await GET(get())).status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'staff_review_audit',
        eventType: 'data_accessed',
        detail: expect.objectContaining({
          resourceType: 'support_conversation',
          resourceId: 'review:open',
          count: 2,
          status: 'listed',
          actorRole: 'support',
        }),
      }),
    );
    await GET(get('?kind=negative_feedback'));
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
  });
});
