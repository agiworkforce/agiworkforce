import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  requireCsrfToken: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  withRateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertConnectorsReleased: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const { createError } = await import('@/lib/errors');

type Caller = (request: NextRequest) => Promise<Response>;
type Case = {
  route: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  load: () => Promise<Caller>;
};

const CASES: Case[] = [
  {
    route: 'settings/organization/active',
    method: 'PUT',
    load: async () => {
      const { PUT } = await import('@/app/api/settings/organization/active/route');
      return (request) => PUT(request);
    },
  },
  {
    route: 'connectors/[connectorId]/mcp',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/connectors/[connectorId]/mcp/route');
      return (request) =>
        POST(request, { params: Promise.resolve({ connectorId: 'fixture-connector' }) });
    },
  },
  {
    route: 'media/keep',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/media/keep/route');
      return (request) => POST(request);
    },
  },
  {
    route: 'artifacts/publish',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/artifacts/publish/route');
      return (request) => POST(request);
    },
  },
  {
    route: 'chat/conversations/[id]/keep',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/chat/conversations/[id]/keep/route');
      return (request) =>
        POST(request, { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) });
    },
  },
  {
    route: 'artifacts/[artifactId]/comments/[commentId]',
    method: 'PATCH',
    load: async () => {
      const { PATCH } = await import('@/app/api/artifacts/[artifactId]/comments/[commentId]/route');
      return (request) =>
        PATCH(request, {
          params: Promise.resolve({
            artifactId: '22222222-2222-4222-8222-222222222222',
            commentId: '33333333-3333-4333-8333-333333333333',
          }),
        });
    },
  },
  {
    route: 'artifacts/export/google-docs',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/artifacts/export/google-docs/route');
      return (request) => POST(request);
    },
  },
  {
    route: 'artifacts/save-to-drive',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/artifacts/save-to-drive/route');
      return (request) => POST(request);
    },
  },
  {
    route: 'artifacts/publish/[token]/viewers',
    method: 'POST',
    load: async () => {
      const { POST } = await import('@/app/api/artifacts/publish/[token]/viewers/route');
      return (request) =>
        POST(request, { params: Promise.resolve({ token: 'fixture_published_token1' }) });
    },
  },
  {
    route: 'artifacts/publish/[token]/viewers',
    method: 'DELETE',
    load: async () => {
      const { DELETE } = await import('@/app/api/artifacts/publish/[token]/viewers/route');
      return (request) =>
        DELETE(request, { params: Promise.resolve({ token: 'fixture_published_token1' }) });
    },
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized('Please sign in'));
});

describe('signed-in routes establish identity before reading the body', () => {
  it.each(CASES)(
    'a signed-out $method /api/$route with a malformed body is refused as signed out, unread',
    async ({ route, method, load }) => {
      const handler = await load();
      const request = new NextRequest(`https://agiworkforce.com/api/${route}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-csrf-token': 'anonymous-token' },
        body: '{"not json',
      });

      const response = await handler(request);

      expect(response.status).toBe(401);
      expect(request.bodyUsed).toBe(false);
      expect(mocks.getUserScopedDb.mock.calls[0]?.[0]).toBe(request);
    },
  );
});
