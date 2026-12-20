import { beforeEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type OauthStoreModule = typeof import('@/lib/connectors/oauth-store');
type CsrfModule = typeof import('@/lib/csrf');
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  scopedDb: vi.fn(),
  dbQuery: vi.fn(),
  completed: vi.fn(),
  csrf: vi.fn(async (): Promise<Response | null> => null),
  rateLimited: vi.fn(async (): Promise<Response | null> => null),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.scopedDb,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.rateLimited,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OauthStoreModule>()),
  spendCompletedConnectIntent: mocks.completed,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.csrf,
}));

import { POST } from './route';

const NONCE = '3c'.repeat(16);
const CONVERSATION = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';
const MESSAGE = '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b';
const BODY = {
  connectorId: 'notion',
  nonce: NONCE,
  conversationId: CONVERSATION,
  messageId: MESSAGE,
};

function post(body: unknown): Promise<Response> {
  return POST(
    new NextRequest('https://app.test/api/connectors/oauth/intent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  mocks.dbQuery.mockReset().mockResolvedValue([{ metadata: { artifactDerivation: 'x' } }]);
  mocks.scopedDb.mockReset().mockResolvedValue({
    db: { query: mocks.dbQuery },
    userId: 'user-1',
    organizationId: null,
  });
  mocks.completed.mockReset().mockResolvedValue(true);
  mocks.csrf.mockReset().mockResolvedValue(null);
  mocks.rateLimited.mockReset().mockResolvedValue(null);
});

describe('POST /api/connectors/oauth/intent', () => {
  it('refuses a body that names a user', async () => {
    const response = await post({ ...BODY, userId: 'user-2' });
    expect(response.status).toBe(400);
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('spends the nonce of the signed-in user only and reads only that user’s reply', async () => {
    const response = await post(BODY);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      completed: true,
      continueAutomatically: true,
    });
    expect(mocks.completed).toHaveBeenCalledWith('user-1', 'notion', NONCE);
    const [sql, params] = mocks.dbQuery.mock.calls[0]!;
    expect(sql).toContain('c.user_id = $3');
    expect(params).toEqual([MESSAGE, CONVERSATION, 'user-1', null]);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('holds the re-run when the reply already sent something outward', async () => {
    mocks.dbQuery.mockResolvedValue([
      { metadata: { tools: [{ name: 'mcp__gmail__send_draft', status: 'completed' }] } },
    ]);
    const response = await post(BODY);
    await expect(response.json()).resolves.toEqual({
      completed: true,
      continueAutomatically: false,
    });
  });

  it('holds the re-run when the reply is not this user’s or cannot be found', async () => {
    mocks.dbQuery.mockResolvedValue([]);
    const response = await post(BODY);
    await expect(response.json()).resolves.toEqual({
      completed: true,
      continueAutomatically: false,
    });
  });

  it('reads no message when the authorization did not complete', async () => {
    mocks.completed.mockResolvedValue(false);
    const response = await post(BODY);
    await expect(response.json()).resolves.toEqual({
      completed: false,
      continueAutomatically: false,
    });
    expect(mocks.dbQuery).not.toHaveBeenCalled();
  });

  it('refuses a request without a session', async () => {
    mocks.scopedDb.mockRejectedValue(new Error('no session'));
    const response = await post(BODY);
    expect(response.status).toBe(401);
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it.each([
    { ...BODY, nonce: undefined },
    { ...BODY, connectorId: '../notion' },
    { ...BODY, nonce: NONCE.toUpperCase() },
    { ...BODY, nonce: 'short' },
    { ...BODY, conversationId: 'not-a-uuid' },
    { ...BODY, messageId: undefined },
    null,
  ])('refuses a malformed request (%j)', async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('answers 503 rather than guessing when the store is unreadable', async () => {
    mocks.completed.mockRejectedValue(new Error('db down'));
    const response = await post(BODY);
    expect(response.status).toBe(503);
  });

  it('refuses a request without a valid CSRF token before spending anything', async () => {
    mocks.csrf.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await post(BODY);
    expect(response.status).toBe(403);
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('is rate limited', async () => {
    mocks.rateLimited.mockResolvedValue(new Response(null, { status: 429 }));
    const response = await post(BODY);
    expect(response.status).toBe(429);
    expect(mocks.completed).not.toHaveBeenCalled();
  });
});
