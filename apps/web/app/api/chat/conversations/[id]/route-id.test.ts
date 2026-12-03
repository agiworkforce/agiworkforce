import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type NeonChatModule = typeof import('@/lib/server/neon-chat');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type GenerateTitleModule = typeof import('./messages/lib/generate-title');
type IndexArtifactsModule = typeof import('./messages/lib/index-artifacts');

const mocks = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn() }));

const db = {
  query: mocks.query,
  execute: mocks.execute,
  transaction: <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
};

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-chat', async (importOriginal) => ({
  ...(await importOriginal<NeonChatModule>()),
  normalizeMessageMetadata: (value: unknown) => value,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db, userId: 'user-1', organizationId: null })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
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
vi.mock('./messages/lib/generate-title', async (importOriginal) => ({
  ...(await importOriginal<GenerateTitleModule>()),
  scheduleConversationTitleGeneration: vi.fn(),
}));
vi.mock('./messages/lib/index-artifacts', async (importOriginal) => ({
  ...(await importOriginal<IndexArtifactsModule>()),
  scheduleArtifactIndexing: vi.fn(),
}));

const branches = await import('./branches/route');
const messages = await import('./messages/route');
const bulk = await import('./messages/bulk/route');
const message = await import('./messages/[messageId]/route');
const followUps = await import('./messages/[messageId]/follow-ups/route');

const MALFORMED = 'scheduled';
const UUID = '11111111-1111-4111-8111-111111111111';

function request(method: string): NextRequest {
  return new NextRequest(`https://agiworkforce.com/api/chat/conversations/${MALFORMED}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify({}) }),
  });
}

type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;

const CASES: ReadonlyArray<[string, Handler, string, Record<string, string>]> = [
  ['GET branches', branches.GET as Handler, 'GET', { id: MALFORMED }],
  ['POST branches', branches.POST as Handler, 'POST', { id: MALFORMED }],
  ['GET messages', messages.GET as Handler, 'GET', { id: MALFORMED }],
  ['POST messages', messages.POST as Handler, 'POST', { id: MALFORMED }],
  ['POST messages/bulk', bulk.POST as Handler, 'POST', { id: MALFORMED }],
  ['PATCH message', message.PATCH as Handler, 'PATCH', { id: MALFORMED, messageId: UUID }],
  ['DELETE message', message.DELETE as Handler, 'DELETE', { id: MALFORMED, messageId: UUID }],
  ['PATCH message id', message.PATCH as Handler, 'PATCH', { id: UUID, messageId: MALFORMED }],
  ['POST follow-ups', followUps.POST as Handler, 'POST', { id: MALFORMED, messageId: UUID }],
];

describe('conversation routes given an id that is not a UUID', () => {
  beforeEach(() => {
    mocks.query.mockReset();
    mocks.execute.mockReset();
  });

  it.each(CASES)(
    '%s answers 404 without reaching the database',
    async (_name, handler, method, params) => {
      const response = await handler(request(method), {
        params: Promise.resolve(params) as Promise<never>,
      });

      expect(response.status).toBe(404);
      expect(mocks.query).not.toHaveBeenCalled();
      expect(mocks.execute).not.toHaveBeenCalled();
    },
  );
});
