import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type ContinuationModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/conversation-continuation');

const mocks = vi.hoisted(() => ({ query: vi.fn(), schemaReady: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/conversation-continuation',
  async (importOriginal) => ({
    ...(await importOriginal<ContinuationModule>()),
    conversationContinuationSchemaReady: (...args: unknown[]) => mocks.schemaReady(...args),
  }),
);

const { GET } = await import('./route');

const ID = '11111111-1111-4111-8111-111111111111';
const ORIGINAL = '22222222-2222-4222-8222-222222222222';

const CONVERSATION = {
  id: ID,
  organization_id: null,
  title: 'And hotels',
  model: 'auto',
  selected_route_id: null,
  project_id: null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  active_leaf_message_id: null,
  draft: null,
  draft_updated_at: null,
  instructions: null,
  created_at: '2026-12-04T00:00:00.000Z',
  updated_at: '2026-12-04T00:00:00.000Z',
  server_version: '7',
};

let continuationRow: Record<string, unknown> | null;

function answer(sql: string): unknown[] {
  if (sql.includes('left join web_conversations o')) {
    return continuationRow ? [continuationRow] : [];
  }
  if (sql.includes('count(*)')) return [{ total: '0' }];
  if (sql.includes('from web_messages')) return [];
  if (sql.includes('from web_conversations')) return [CONVERSATION];
  throw new Error(`unexpected statement: ${sql}`);
}

function get(): Promise<Response> {
  return GET(new NextRequest(`https://agiworkforce.com/api/chat/conversations/${ID}`), {
    params: Promise.resolve({ id: ID }),
  });
}

describe('GET /api/chat/conversations/[id], a continued chat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockImplementation(async (sql: string) => answer(sql));
    mocks.schemaReady.mockResolvedValue(true);
    continuationRow = {
      continuation_summary: 'They picked Lisbon in May.',
      continued: true,
      visible_id: ORIGINAL,
      visible_title: 'Trip planning',
    };
  });

  it('names the original and carries the summary the chat started from', async () => {
    const body = await (await get()).json();

    expect(body.conversation.continued_from).toEqual({
      conversation_id: ORIGINAL,
      title: 'Trip planning',
    });
    expect(body.conversation.continuation_summary).toBe('They picked Lisbon in May.');
  });

  it('reads "an earlier chat" once the original is deleted', async () => {
    continuationRow = { ...continuationRow, visible_id: null, visible_title: null };

    const body = await (await get()).json();

    expect(body.conversation.continued_from).toEqual({ conversation_id: null, title: null });
  });

  it('serves the chat unchanged on a database without 0464', async () => {
    mocks.schemaReady.mockResolvedValue(false);

    const response = await get();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.conversation).not.toHaveProperty('continued_from');
    expect(
      mocks.query.mock.calls.some(([sql]) => String(sql).includes('continuation_summary')),
    ).toBe(false);
  });

  it('still serves the chat when the continuation read fails', async () => {
    mocks.schemaReady.mockRejectedValue(new Error('probe failed'));

    const response = await get();

    expect(response.status).toBe(200);
    expect((await response.json()).conversation).not.toHaveProperty('continued_from');
  });
});
