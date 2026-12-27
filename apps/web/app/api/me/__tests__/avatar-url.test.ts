import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const { executed, stored, mockGetClerkAuthUser } = vi.hoisted(() => ({
  executed: vi.fn(),
  stored: { avatarUrl: null as string | null, deleteObject: vi.fn() },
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
    query: async () => [{ avatar_url: stored.avatarUrl }],
    execute: async (sql: string, params: unknown[]) => {
      executed(sql, params);
      if (sql.includes('avatar_url')) stored.avatarUrl = params[1] as string | null;
      return 1;
    },
    transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { getNeonDb: vi.fn(() => db) };
});
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: () => ({ delete: stored.deleteObject }),
  objectStorageConfig: () => ({
    publicBaseUrl: 'https://media.example.test',
    publicBucket: 'public-media',
  }),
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
    stored.avatarUrl = null;
    stored.deleteObject.mockResolvedValue(undefined);
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-1' });
  });

  it.each([
    ['replaced', 'https://media.example.test/avatars/user-1/second.png'],
    ['removed', null],
  ])('deletes the previous photo from public storage once it is %s', async (_case, next) => {
    stored.avatarUrl = 'https://media.example.test/avatars/user-1/first.png';

    const response = await patch({ avatar_url: next });

    expect(response.status).toBe(200);
    expect(stored.deleteObject.mock.calls).toEqual([['public-media', 'avatars/user-1/first.png']]);
  });

  it('deletes nothing for the same photo, a photo of the identity provider or a new name', async () => {
    const own = 'https://media.example.test/avatars/user-1/first.png';
    stored.avatarUrl = own;
    await patch({ avatar_url: own });
    await patch({ display_name: 'New name' });
    stored.avatarUrl = 'https://img.identity.example.test/user-1.png';
    await patch({ avatar_url: null });

    expect(stored.deleteObject).not.toHaveBeenCalled();
  });

  it('saves the change when the previous photo cannot be deleted', async () => {
    stored.avatarUrl = 'https://media.example.test/avatars/user-1/first.png';
    stored.deleteObject.mockRejectedValue(new Error('storage unavailable'));

    const response = await patch({ avatar_url: null });

    expect(response.status).toBe(200);
    expect(stored.avatarUrl).toBeNull();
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
