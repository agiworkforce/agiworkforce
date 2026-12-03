import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mockClerkAuth = vi.fn(() => Promise.resolve({ userId: 'user-123' }));

vi.mock('@clerk/nextjs/server', () => ({
  auth: () => mockClerkAuth(),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn(() => null),
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn(() => null),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(),
}));

vi.mock('@/lib/cors', () => ({
  handleCorsPreflightRequest: vi.fn(() => null),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const mockQuery = vi.fn();
const mockExecute = vi.fn();

const ROUTING_PREFERENCES_COLUMN = 'routing_preferences';
const SCOPE_ROLE_STATEMENT = 'set local role app_rls';

function routeQuery(sql: string, params: unknown[]) {
  if (typeof sql === 'string' && sql.includes(ROUTING_PREFERENCES_COLUMN)) {
    return mockQuery(sql, params);
  }
  return Promise.resolve([]);
}

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: routeQuery,
    execute: mockExecute,
    transaction: vi.fn(async (fn: (db: unknown) => unknown) =>
      fn({
        query: routeQuery,
        execute: (sql: string, params: unknown[]) => {
          if (sql === SCOPE_ROLE_STATEMENT) {
            return Promise.resolve(0);
          }
          return mockExecute(sql, params);
        },
      }),
    ),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  })),
}));

const mockUser = {
  id: 'user-123',
  email: 'test@example.com',
};
void mockUser;

import { GET, PUT } from '@/app/api/me/routing-preferences/route';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';

beforeEach(() => {
  vi.clearAllMocks();

  mockClerkAuth.mockResolvedValue({ userId: 'user-123' });
  vi.mocked(getUserScopedDb).mockResolvedValue({
    db: { query: mockQuery, execute: mockExecute },
    userId: 'user-123',
  } as never);

  mockQuery.mockResolvedValue([{ routing_preferences: {} }]);

  mockExecute.mockResolvedValue(1);
});

describe('GET /api/me/routing-preferences', () => {
  function buildSessionRequest() {
    return new NextRequest('http://localhost/api/me/routing-preferences', {
      method: 'GET',
    });
  }

  it('returns the stored routing_preferences object', async () => {
    mockQuery.mockResolvedValueOnce([{ routing_preferences: { us_only: true } }]);

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ us_only: true });
  });

  it('returns empty object when routing_preferences is null', async () => {
    mockQuery.mockResolvedValueOnce([{ routing_preferences: null }]);

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
  });

  it('returns empty object when no profile row exists', async () => {
    mockQuery.mockResolvedValueOnce([]);

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
  });

  it('returns a sanitized error instead of empty preferences when the read fails', async () => {
    mockQuery.mockRejectedValueOnce(new Error('pg connection refused'));

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ message: 'An unexpected error occurred' }),
      }),
    );
    expect(JSON.stringify(body)).not.toContain('pg connection refused');
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('returns an authoritative empty preferences object after a successful read', async () => {
    mockQuery.mockResolvedValueOnce([{ routing_preferences: {} }]);

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
  });

  it('returns all supported stored preferences for replacement writes', async () => {
    const preferences = { us_only: true, geo_overlay: 'us' };
    mockQuery.mockResolvedValueOnce([{ routing_preferences: preferences }]);

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(preferences);
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getUserScopedDb).mockRejectedValueOnce(createError.unauthorized());

    const response = await GET(buildSessionRequest());
    expect(response.status).toBe(401);
  });
});

describe('PUT /api/me/routing-preferences', () => {
  function buildPutRequest(body: unknown) {
    return new NextRequest('http://localhost/api/me/routing-preferences', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': 'mock',
      },
      body: JSON.stringify(body),
    });
  }

  it('persists valid preferences and echoes them back', async () => {
    const response = await PUT(buildPutRequest({ us_only: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ us_only: true });
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('update profiles set routing_preferences'),
      expect.arrayContaining([JSON.stringify({ us_only: true }), 'user-123']),
    );
  });

  it('accepts geo_overlay enum values', async () => {
    const response = await PUT(buildPutRequest({ us_only: false, geo_overlay: 'us' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ us_only: false, geo_overlay: 'us' });
  });

  it('rejects invalid us_only type with 400', async () => {
    const response = await PUT(buildPutRequest({ us_only: 'yes' }));
    expect(response.status).toBe(400);
  });

  it('rejects invalid geo_overlay enum with 400', async () => {
    const response = await PUT(buildPutRequest({ geo_overlay: 'mars' }));
    expect(response.status).toBe(400);
  });

  it('rejects unknown extra fields silently (Zod strips by default)', async () => {
    const response = await PUT(buildPutRequest({ us_only: true, malicious: 'xss' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ us_only: true });
    expect(body.malicious).toBeUndefined();
  });

  it('returns 404 when no profile row matches (count = 0)', async () => {
    mockExecute.mockResolvedValueOnce(0);

    const response = await PUT(buildPutRequest({ us_only: true }));
    expect(response.status).toBe(404);
  });

  it('returns 500 on DB error', async () => {
    mockExecute.mockRejectedValueOnce(new Error('rls denied'));

    const response = await PUT(buildPutRequest({ us_only: true }));
    expect(response.status).toBe(500);
  });

  it('rejects unauthenticated request with 401', async () => {
    vi.mocked(getUserScopedDb).mockRejectedValueOnce(createError.unauthorized());

    const response = await PUT(buildPutRequest({ us_only: true }));
    expect(response.status).toBe(401);
  });

  it('rejects malformed JSON with 400', async () => {
    const request = new NextRequest('http://localhost/api/me/routing-preferences', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': 'mock',
      },
      body: '{not-json',
    });

    const response = await PUT(request);
    expect(response.status).toBe(400);
  });

  it('keeps every stored field when the body is empty', async () => {
    mockQuery.mockResolvedValueOnce([{ routing_preferences: { us_only: true } }]);
    const response = await PUT(buildPutRequest({}));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ us_only: true });
    expect(mockExecute).toHaveBeenCalledWith(
      'update profiles set routing_preferences = $1::jsonb, updated_at = now() where id = $2',
      [JSON.stringify({ us_only: true }), 'user-123'],
    );
  });

  it('merges a partial update into the stored object instead of replacing it', async () => {
    mockQuery.mockResolvedValueOnce([
      { routing_preferences: { us_only: true, geo_overlay: 'us', image_model: 'kept-model' } },
    ]);
    const response = await PUT(buildPutRequest({ us_only: false }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      us_only: false,
      geo_overlay: 'us',
      image_model: 'kept-model',
    });
  });
});
