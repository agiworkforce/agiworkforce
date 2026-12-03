import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ query: vi.fn(), execute: vi.fn(), memory: false as boolean }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query, execute: mocks.execute },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/cors', () => ({
  handleCorsPreflightRequest: vi.fn(() => null),
  withCorsRoute: (handler: unknown) => handler,
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from '../route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockImplementation(async (sql: string) =>
    sql.includes("settings -> 'capabilities'") ? [{ capabilities: { memory: mocks.memory } }] : [],
  );
});

/**
 * Chrome's memory sheet offered Add while memory was off, then showed the
 * refusal only after someone had typed a memory. The list says up front.
 */
describe('GET /api/memory memoryEnabled', () => {
  it.each([
    [true, true],
    [false, false],
  ])('reports the member memory switch (%s)', async (memory, expected) => {
    mocks.memory = memory;
    const res = await GET(new NextRequest('http://localhost:3000/api/memory'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { memoryEnabled?: boolean; memories: unknown[] };
    expect(body.memoryEnabled).toBe(expected);
    expect(body.memories).toEqual([]);
  });

  it('still lists memories and leaves the field out when the switch cannot be read', async () => {
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes("settings -> 'capabilities'")) throw new Error('settings read failed');
      return [];
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/memory'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('memoryEnabled');
    expect(body['memories']).toEqual([]);
  });
});
