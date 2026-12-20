import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requireDeskActor: vi.fn(),
  readSupportMetrics: vi.fn(),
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
vi.mock('@/lib/support/analytics/metrics', () => ({
  readSupportMetrics: mocks.readSupportMetrics,
}));

import { GET } from '../route';

type DeskHttpModule = typeof import('../../desk-http');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');

function get(query: string): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/support/staff/metrics${query}`);
}

describe('GET /api/support/staff/metrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireDeskActor.mockResolvedValue({
      userId: 'staff_1',
      staff: { kind: 'staff', role: 'support', email: 'support@example.test' },
    });
    mocks.readSupportMetrics.mockResolvedValue({
      conversations: 3,
      unansweredQuestions: { count: 1, recent: [{ conversationId: 'c1', question: 'Why?' }] },
    });
  });

  it('asks for the support overview capability and reads the window it was given', async () => {
    const response = await GET(get('?from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z'));
    expect(response.status).toBe(200);
    expect(mocks.requireDeskActor).toHaveBeenCalledWith(expect.anything(), {
      write: false,
      capability: 'overview.support',
    });
    expect(mocks.readSupportMetrics).toHaveBeenCalledWith(
      {},
      { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-08T00:00:00Z') },
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns the guard refusal untouched and reads nothing', async () => {
    mocks.requireDeskActor.mockResolvedValue(new Response(null, { status: 404 }));
    const response = await GET(get('?from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z'));
    expect(response.status).toBe(404);
    expect(mocks.readSupportMetrics).not.toHaveBeenCalled();
  });

  it('refuses a missing, inverted or over-long window', async () => {
    for (const query of [
      '',
      '?from=2026-12-08T00:00:00Z&to=2026-12-01T00:00:00Z',
      '?from=2024-01-01T00:00:00Z&to=2026-01-01T00:00:00Z',
    ]) {
      expect((await GET(get(query))).status).toBe(400);
    }
    expect(mocks.readSupportMetrics).not.toHaveBeenCalled();
  });

  it('records the read, throttled like the desk lists, because it carries customer questions', async () => {
    mocks.requireDeskActor.mockResolvedValue({
      userId: 'staff_metrics_audit',
      staff: { kind: 'staff', role: 'support', email: 'support@example.test' },
    });
    const window = '?from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00Z';
    expect((await GET(get(window))).status).toBe(200);
    expect((await GET(get(window))).status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'staff_metrics_audit',
        eventType: 'data_accessed',
        detail: expect.objectContaining({
          resourceType: 'support_conversation',
          resourceId: 'metrics:unanswered',
          count: 1,
          status: 'listed',
          actorRole: 'support',
        }),
      }),
    );
  });
});
