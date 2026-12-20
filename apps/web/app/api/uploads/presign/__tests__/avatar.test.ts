import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { MAX_AVATAR_BYTES } from '@agiworkforce/types';

type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type KeyValueModule = typeof import('@/lib/server/key-value');

const mocks = vi.hoisted(() => ({
  planTier: vi.fn(),
  store: vi.fn(),
  presign: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db: {}, userId: 'user-1', organizationId: null })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  assertObjectStorageEnvironment: vi.fn(),
  isObjectStorageConfigured: () => true,
  getPresignedUploadUrl: (...args: unknown[]) => mocks.presign(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitledPlanTier: (...args: unknown[]) => mocks.planTier(...args),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => mocks.store(),
}));

const { POST } = await import('../route');

function memoryStore() {
  const values = new Map<string, number>();
  return {
    values,
    increment: vi.fn(async (key: string, amount = 1) => {
      const next = (values.get(key) ?? 0) + amount;
      values.set(key, next);
      return next;
    }),
    expire: vi.fn(async () => undefined),
  };
}

function avatarRequest(byteCount: number): NextRequest {
  return new NextRequest('http://localhost/api/uploads/presign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      kind: 'avatar',
      fileName: 'me.png',
      mimeType: 'image/png',
      byteCount,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.planTier.mockResolvedValue('free');
  mocks.store.mockReturnValue(memoryStore());
  mocks.presign.mockResolvedValue({
    uploadUrl: 'https://uploads.example.test/avatars/user-1/a.png?signed=1',
    publicUrl: 'https://cdn.example.test/avatars/user-1/a.png',
  });
});

/**
 * WEB-AVATAR-PUBLIC-UNMETERED-01: an avatar goes to the public bucket, so the presign bounds each
 * upload's bytes and counts how many one account may mint.
 */
describe('POST /api/uploads/presign for an avatar', () => {
  it('signs an upload of exactly the declared bytes', async () => {
    const response = await POST(avatarRequest(1024));

    expect(response.status).toBe(200);
    expect(mocks.presign).toHaveBeenCalledWith(
      expect.objectContaining({ contentLength: 1024, contentType: 'image/png' }),
    );
  });

  it('refuses an avatar over the byte ceiling and signs nothing', async () => {
    const response = await POST(avatarRequest(MAX_AVATAR_BYTES + 1));

    expect(response.status).toBe(400);
    expect(mocks.presign).not.toHaveBeenCalled();
  });

  it('counts each avatar upload against the plan and refuses one past the daily count', async () => {
    const store = memoryStore();
    mocks.store.mockReturnValue(store);

    // Free plans count five file uploads a day.
    for (let upload = 0; upload < 5; upload += 1) {
      expect((await POST(avatarRequest(1024))).status).toBe(200);
    }
    const refused = await POST(avatarRequest(1024));

    expect(refused.status).toBe(429);
    expect(mocks.presign).toHaveBeenCalledTimes(5);
    expect([...store.values.keys()].every((key) => key.startsWith('agi:avatar-uploads:'))).toBe(
      true,
    );
  });

  it('refuses the upload when the count cannot be kept', async () => {
    mocks.store.mockReturnValue(null);

    const response = await POST(avatarRequest(1024));

    expect(response.status).toBe(503);
    expect(mocks.presign).not.toHaveBeenCalled();
  });
});
