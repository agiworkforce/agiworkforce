import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mocks.query(...args) },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: vi.fn(async () => null),
  resolveOrganizationMembershipId: vi.fn(),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));

const { GET } = await import('./route');

const url = (query = '') => `https://agiworkforce.com/api/chat/conversations${query}`;
const flat = (sql: unknown) => String(sql).replace(/\s+/g, ' ');

describe('GET /api/chat/conversations chats an agent schedule wrote', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockResolvedValue([]);
  });

  it('leaves out the chat of an agent-bound schedule run, and keeps a plain schedule chat', async () => {
    await GET(new NextRequest(url()));

    const sql = flat(mocks.query.mock.calls[0]![0]);
    expect(sql).toContain('not ( web_conversations.agent_id is not null and exists (');
    expect(sql).toContain('schedule_run.answer_conversation_id = web_conversations.id');
    expect(sql).toContain('schedule_task.agent_id is not null');
  });

  it('applies it to every view of the list', async () => {
    for (const query of [
      '?archived=only',
      '?deleted=only',
      '?projectId=00000000-0000-4000-8000-000000000001',
      '?q=time',
    ]) {
      mocks.query.mockClear();
      await GET(new NextRequest(url(query)));
      expect(flat(mocks.query.mock.calls[0]![0])).toContain(
        'schedule_run.answer_conversation_id = web_conversations.id',
      );
    }
  });
});
