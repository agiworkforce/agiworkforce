import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const { executed, mockGetClerkAuthUser } = vi.hoisted(() => ({
  executed: vi.fn(),
  mockGetClerkAuthUser: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
  getClientIpForRateLimit: vi.fn(() => '203.0.113.7'),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: mockGetClerkAuthUser,
}));
vi.mock('@/lib/server/neon-db', () => {
  const db = {
    query: async () => [],
    execute: async (sql: string, params: unknown[]) => {
      executed(sql, params);
      return 1;
    },
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { getNeonDb: vi.fn(() => db) };
});
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({ publicBaseUrl: 'https://media.example.test' }),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityUser: vi.fn(async () => null),
  getIdentityProvider: () => ({
    middleware: {
      contentSecurityPolicyOrigins: () => ({
        script: ['https://*.identity.example.test'],
        connect: [],
      }),
    },
  }),
}));

import { PATCH } from '../route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type IdentityModule = typeof import('@/lib/server/identity');

function patch(body: unknown) {
  return PATCH(
    new NextRequest('http://localhost:3000/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function avatarWrites(): unknown[] {
  return executed.mock.calls
    .filter(([sql]) => String(sql).includes('avatar_url'))
    .map(([, params]) => (params as unknown[])[1]);
}

describe('PATCH /api/me avatar_url', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-1' });
  });

  it('refuses an avatar the account did not upload', async () => {
    for (const url of [
      'https://tracker.example.net/pixel.png',
      'https://media.example.test/avatars/user-2/a.png',
      'https://media.example.test/chat-attachments/user-1/a.png',
    ]) {
      const response = await patch({ avatar_url: url });
      expect(response.status).toBe(400);
    }
    expect(avatarWrites()).toEqual([]);
  });

  it("accepts the account's own upload, a provider image and a cleared avatar", async () => {
    for (const url of [
      'https://media.example.test/avatars/user-1/a.png',
      'https://img.identity.example.test/abc',
      null,
    ]) {
      const response = await patch({ avatar_url: url });
      expect(response.status).toBe(200);
    }
    expect(avatarWrites()).toEqual([
      'https://media.example.test/avatars/user-1/a.png',
      'https://img.identity.example.test/abc',
      null,
    ]);
  });
});
