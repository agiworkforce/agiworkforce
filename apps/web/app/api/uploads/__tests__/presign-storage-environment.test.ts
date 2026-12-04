type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  storageEnvironment: undefined as string | undefined,
  getPresignedPrivateUploadUrl: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('@/lib/server/attachment-allowance', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitAttachmentUpload: vi.fn(async () => undefined),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), error: mocks.loggerError, warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: vi.fn().mockResolvedValue([]), execute: vi.fn(), dispose: vi.fn() },
    userId: 'user-abc',
    organizationId: null,
  })),
}));
// The configuration is the shape a developer's environment file held: a remote
// endpoint with both keys. Only its environment marker varies between cases.
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({
    provider: 's3',
    endpoint: 'https://storage.example.test',
    region: 'auto',
    forcePathStyle: false,
    accessKeyId: 'access',
    secretAccessKey: 'secret',
    publicBucket: 'media',
    privateBucket: 'media-private',
    publicBaseUrl: 'https://assets.example.test',
    encryption: undefined,
    environment: mocks.storageEnvironment,
  }),
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  isObjectStorageConfigured: vi.fn(() => true),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
  getPresignedPrivateUploadUrl: mocks.getPresignedPrivateUploadUrl,
}));

import { POST } from '@/app/api/uploads/presign/route';
import { isPrivateObjectStorageConfigured } from '@/lib/server/object-storage';

const LOCAL_ORIGIN = 'http://localhost:3000';
const PREVIEW_ORIGIN = 'https://preview.example.test';

function chatAttachment(origin: string): NextRequest {
  return new NextRequest(`${origin}/api/uploads/presign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify({
      kind: 'chat-attachment',
      fileName: 'fixture.txt',
      mimeType: 'text/plain',
      byteCount: 73,
    }),
  });
}

function deployAs(deployment: {
  AGI_DEPLOY_ENV?: string;
  VERCEL_ENV?: string;
  VERCEL_REGION?: string;
  NODE_ENV: string;
}) {
  vi.stubEnv('AGI_DEPLOY_ENV', deployment.AGI_DEPLOY_ENV ?? '');
  vi.stubEnv('VERCEL_ENV', deployment.VERCEL_ENV ?? '');
  vi.stubEnv('VERCEL_REGION', deployment.VERCEL_REGION ?? '');
  vi.stubEnv('NODE_ENV', deployment.NODE_ENV);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.storageEnvironment = undefined;
  mocks.getPresignedPrivateUploadUrl.mockResolvedValue({
    uploadUrl: 'https://storage.example.test/private-signed',
    uploadHeaders: {},
  });
});

afterEach(() => vi.unstubAllEnvs());

describe('POST /api/uploads/presign · storage environment', () => {
  it('refuses a locally started compiled build holding unmarked remote storage keys', async () => {
    deployAs({ NODE_ENV: 'production' });

    const response = await POST(chatAttachment(LOCAL_ORIGIN));

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain('storage.example.test');
    expect(mocks.getPresignedPrivateUploadUrl).not.toHaveBeenCalled();
    expect(mocks.loggerError).toHaveBeenCalledWith(
      { deployment: 'development', storageEnvironment: null },
      expect.stringContaining('AGI_STORAGE_ENVIRONMENT=development'),
    );
  });

  it('refuses a preview deployment whose storage is marked production', async () => {
    deployAs({ VERCEL_ENV: 'preview', NODE_ENV: 'production' });
    mocks.storageEnvironment = 'production';

    const response = await POST(chatAttachment(PREVIEW_ORIGIN));

    expect(response.status).toBe(503);
    expect(mocks.getPresignedPrivateUploadUrl).not.toHaveBeenCalled();
  });

  it('refuses a local dev server whose storage is marked production', async () => {
    deployAs({ NODE_ENV: 'development' });
    mocks.storageEnvironment = 'production';

    expect((await POST(chatAttachment(LOCAL_ORIGIN))).status).toBe(503);
  });

  it('signs for a local dev server whose storage is declared for development', async () => {
    deployAs({ NODE_ENV: 'development' });
    mocks.storageEnvironment = 'development';

    const response = await POST(chatAttachment(LOCAL_ORIGIN));

    expect(response.status).toBe(200);
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('refuses a server started from a pulled production file, which has no runtime region', async () => {
    deployAs({ VERCEL_ENV: 'production', NODE_ENV: 'production' });

    const response = await POST(chatAttachment(LOCAL_ORIGIN));

    expect(response.status).toBe(503);
    expect(mocks.getPresignedPrivateUploadUrl).not.toHaveBeenCalled();
    expect(mocks.loggerError).toHaveBeenCalledWith(
      { deployment: 'development', storageEnvironment: null },
      expect.any(String),
    );
  });

  it('answers 503 rather than "not configured" although the configured check reads a refused store as absent', async () => {
    deployAs({ NODE_ENV: 'production' });
    vi.mocked(isPrivateObjectStorageConfigured).mockReturnValueOnce(false);

    expect((await POST(chatAttachment(LOCAL_ORIGIN))).status).toBe(503);
  });

  it('refuses a store whose marker names no environment, even in production', async () => {
    deployAs({
      VERCEL_ENV: 'production',
      VERCEL_REGION: 'platform-region',
      NODE_ENV: 'production',
    });
    mocks.storageEnvironment = 'prod';

    expect((await POST(chatAttachment(LOCAL_ORIGIN))).status).toBe(503);
    expect(mocks.loggerError).toHaveBeenCalledWith(
      { deployment: 'production', storageEnvironment: 'invalid' },
      expect.any(String),
    );
  });

  it('keeps production signing with the unmarked store it is provisioned with', async () => {
    deployAs({
      VERCEL_ENV: 'production',
      VERCEL_REGION: 'platform-region',
      NODE_ENV: 'production',
    });

    const response = await POST(chatAttachment(LOCAL_ORIGIN));

    expect(response.status).toBe(200);
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });
});
