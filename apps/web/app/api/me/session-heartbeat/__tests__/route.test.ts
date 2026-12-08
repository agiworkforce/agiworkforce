import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  getKeyValueStore: vi.fn(),
  set: vi.fn(),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getClerkAuthUser: (...args: unknown[]) => mocks.getClerkAuthUser(...args),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: (...args: unknown[]) => mocks.requireCsrfToken(...args),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: (...args: unknown[]) => mocks.withRateLimit(...args),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getKeyValueStore: () => mocks.getKeyValueStore(),
}));
vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withErrorHandler: <T extends unknown[]>(handler: (...args: T) => Promise<Response>) => handler,
}));

import { POST } from '../route';

const NOW = Date.parse('2026-12-06T10:00:00Z');

function request(): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/me/session-heartbeat', { method: 'POST' });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.set.mockResolvedValue(true);
  mocks.getKeyValueStore.mockReturnValue({ set: mocks.set });
  mocks.getClerkAuthUser.mockResolvedValue({
    userId: 'account-1',
    sessionIdentity: { subject: 'subject-1', sessionId: 'sess-1' },
  });
});

describe('POST /api/me/session-heartbeat', () => {
  it('records that the session was used now, and says so without caching the answer', async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ recorded: true });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith('session-active:sess-1', NOW, {
      ttlSeconds: expect.any(Number),
    });
  });

  it('records nothing for a session the authentication refused, so a heartbeat cannot revive an idle one', async () => {
    mocks.getClerkAuthUser.mockRejectedValue(
      Object.assign(new Error('Unauthorized'), { statusCode: 401 }),
    );

    await expect(POST(request())).rejects.toMatchObject({ statusCode: 401 });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('refuses a request without a CSRF token before it authenticates or records anything', async () => {
    mocks.requireCsrfToken.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(mocks.getClerkAuthUser).not.toHaveBeenCalled();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('answers a rate-limited caller with the limiter response and records nothing', async () => {
    mocks.withRateLimit.mockResolvedValue(NextResponse.json({ error: 'slow' }, { status: 429 }));

    const response = await POST(request());

    expect(response.status).toBe(429);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it.each([
    ['a caller with no session id', { userId: 'account-1', sessionIdentity: undefined }],
    [
      'a session without an id',
      { userId: 'account-1', sessionIdentity: { subject: 's', sessionId: null } },
    ],
  ])('records nothing for %s', async (_label, auth) => {
    mocks.getClerkAuthUser.mockResolvedValue(auth);

    const response = await POST(request());

    await expect(response.json()).resolves.toEqual({ recorded: false });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('says nothing was recorded when the shared store is absent or refuses the write', async () => {
    mocks.getKeyValueStore.mockReturnValue(null);
    await expect((await POST(request())).json()).resolves.toEqual({ recorded: false });

    mocks.getKeyValueStore.mockReturnValue({ set: mocks.set });
    mocks.set.mockRejectedValue(new Error('store unavailable'));
    await expect((await POST(request())).json()).resolves.toEqual({ recorded: false });
  });
});
