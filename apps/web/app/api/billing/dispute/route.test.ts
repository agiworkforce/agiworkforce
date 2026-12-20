import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockGetUserScopedDb, mockQuery } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { GET } from './route';

type LoggerModule = typeof import('@/lib/logger');
type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const req = () => new Request('http://localhost:3000/api/billing/dispute') as never;

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUserScopedDb.mockResolvedValue({ db: { query: mockQuery }, userId: 'user-1' });
});

describe('GET /api/billing/dispute', () => {
  it('returns the caller open dispute from billing_disputes', async () => {
    mockQuery.mockResolvedValue([
      {
        amount_cents: '800',
        currency: 'usd',
        reason: 'fraudulent',
        opened_at: '2026-12-12T10:00:00.000Z',
      },
    ]);

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(String(mockQuery.mock.calls[0]?.[0])).toContain("outcome = 'open'");
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1']);
    expect(await response.json()).toEqual({
      dispute: {
        amountCents: 800,
        currency: 'usd',
        reason: 'fraudulent',
        openedAt: '2026-12-12T10:00:00.000Z',
      },
    });
  });

  it('returns null when no dispute is open', async () => {
    mockQuery.mockResolvedValue([]);
    expect(await (await GET(req())).json()).toEqual({ dispute: null });
  });
});
