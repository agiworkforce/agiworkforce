type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
type ScanModule0 = typeof import('@/lib/server/file-storage');

const {
  mockGetUserScopedDb,
  mockGetBoundedPrivateObject,
  mockCopyPrivateObjectIfUnchanged,
  mockPutPrivateObject,
  mockDeletePrivateObject,
  mockHeadPrivateObject,
  mockInsertMediaAsset,
  mockGetMediaAssetByStoragePathname,
  mockGetMediaAssetByContentHash,
  loggerMock,
  StoredObjectTooLargeError,
} = vi.hoisted(() => {
  class StoredObjectTooLargeError extends Error {
    constructor(
      readonly key: string,
      readonly maxBytes: number,
      readonly contentLength?: number,
    ) {
      super(`Stored object exceeds the permitted ${maxBytes} bytes`);
      this.name = 'StoredObjectTooLargeError';
    }
  }
  return {
    mockGetUserScopedDb: vi.fn(),
    mockGetBoundedPrivateObject: vi.fn(),
    mockCopyPrivateObjectIfUnchanged: vi.fn(),
    mockPutPrivateObject: vi.fn(async () => ({ key: 'sealed' })),
    mockDeletePrivateObject: vi.fn(),
    mockHeadPrivateObject: vi.fn(),
    mockInsertMediaAsset: vi.fn(),
    mockGetMediaAssetByStoragePathname: vi.fn(),
    mockGetMediaAssetByContentHash: vi.fn(),
    loggerMock: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    StoredObjectTooLargeError,
  };
});

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/logger', () => ({ logger: loggerMock }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: mockGetUserScopedDb,
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
  getBoundedPrivateObject: mockGetBoundedPrivateObject,
  copyPrivateObjectIfUnchanged: mockCopyPrivateObjectIfUnchanged,
  deletePrivateObject: mockDeletePrivateObject,
  headPrivateObject: mockHeadPrivateObject,
  StoredObjectTooLargeError,
  deleteObject: vi.fn(),
  getObject: vi.fn(),
  getObjectStream: vi.fn(),
  getPrivateObject: vi.fn(),
  getPrivateObjectStream: vi.fn(),
  isObjectStorageConfigured: vi.fn(() => true),
  putPrivateObject: mockPutPrivateObject,
}));
vi.mock('@/lib/server/media-assets', () => ({
  insertMediaAsset: mockInsertMediaAsset,
  getMediaAssetByStoragePathname: mockGetMediaAssetByStoragePathname,
  getMediaAssetByContentHash: mockGetMediaAssetByContentHash,
}));
vi.mock('@/lib/server/file-storage', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  assertFileStorageAvailable: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from '@/app/api/uploads/chat-attachment/complete/route';

// A whole one-pixel PNG: the upload route decodes every image it is handed and
// refuses one whose pixel data does not read, so a bare signature is not enough.
const PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);
const PNG_DIGEST = createHash('sha256').update(PNG_BYTES).digest('hex');
const STORAGE_KEY = 'chat-attachments/user-abc/1700000000000_abcdefghijklm.png';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';

const savedList = process.env['MODERATION_HASH_DENYLIST'];
const SCOPED_DB = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };

function completeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/uploads/chat-attachment/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storageKey: STORAGE_KEY,
      fileName: 'photo.png',
      mimeType: 'image/png',
      byteCount: PNG_BYTES.byteLength,
    }),
  });
}

beforeEach(() => {
  SCOPED_DB.query.mockResolvedValue([]);
  SCOPED_DB.transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(SCOPED_DB));
  mockGetUserScopedDb.mockResolvedValue({
    db: SCOPED_DB,
    userId: 'user-abc',
    organizationId: ORGANIZATION_ID,
  });
  mockGetMediaAssetByStoragePathname.mockResolvedValue(null);
  mockGetMediaAssetByContentHash.mockResolvedValue(null);
  mockGetBoundedPrivateObject.mockResolvedValue({
    data: PNG_BYTES,
    contentType: 'image/png',
    etag: '"etag-1"',
  });
  mockCopyPrivateObjectIfUnchanged.mockResolvedValue(true);
  mockInsertMediaAsset.mockResolvedValue('asset-1');
  mockDeletePrivateObject.mockResolvedValue(undefined);
  mockHeadPrivateObject.mockResolvedValue(true);
  loggerMock.error.mockClear();
});

afterEach(() => {
  if (savedList === undefined) delete process.env['MODERATION_HASH_DENYLIST'];
  else process.env['MODERATION_HASH_DENYLIST'] = savedList;
});

describe('POST /api/uploads/chat-attachment/complete · hash denylist', () => {
  it('registers an attachment whose digest is not on the list', async () => {
    process.env['MODERATION_HASH_DENYLIST'] = 'a'.repeat(64);

    const response = await POST(completeRequest());

    expect(response.status).toBe(200);
    expect(mockInsertMediaAsset).toHaveBeenCalledTimes(1);
    expect(mockGetMediaAssetByStoragePathname).toHaveBeenCalledWith(
      'user-abc',
      STORAGE_KEY,
      ORGANIZATION_ID,
      SCOPED_DB,
      false,
    );
    expect(mockInsertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORGANIZATION_ID }),
      SCOPED_DB,
    );
    expect(mockInsertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        storageUrl: `${STORAGE_KEY}.scanned`,
        storagePathname: `${STORAGE_KEY}.scanned`,
      }),
      SCOPED_DB,
    );
    expect(mockPutPrivateObject).toHaveBeenCalledWith({
      key: `${STORAGE_KEY}.scanned`,
      data: PNG_BYTES,
      contentType: 'image/png',
      contentLength: PNG_BYTES.byteLength,
    });
    expect(mockCopyPrivateObjectIfUnchanged).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
    expect(mockDeletePrivateObject.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockInsertMediaAsset.mock.invocationCallOrder[0]!,
    );
  });

  it.each(['rejected', 'missing-id'])(
    'retains staging after sealing when registration is %s',
    async (outcome) => {
      process.env['MODERATION_HASH_DENYLIST'] = 'a'.repeat(64);
      if (outcome === 'rejected') {
        mockInsertMediaAsset.mockRejectedValueOnce(new Error('Registration unavailable'));
      } else {
        mockInsertMediaAsset.mockResolvedValueOnce(null);
      }
      const response = await POST(completeRequest());
      expect(response.status).toBe(500);
      expect(mockPutPrivateObject).toHaveBeenCalledOnce();
      expect(mockCopyPrivateObjectIfUnchanged).not.toHaveBeenCalled();
      expect(mockInsertMediaAsset).toHaveBeenCalledOnce();
      expect(mockDeletePrivateObject).not.toHaveBeenCalled();
    },
  );

  it('does not register an attachment when the sealed write fails, and that failure is not a 400', async () => {
    mockPutPrivateObject.mockRejectedValueOnce(new Error('store unavailable'));

    const response = await POST(completeRequest());

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).not.toHaveBeenCalled();
  });

  it('never registers an object it could not pin to an ETag', async () => {
    mockGetBoundedPrivateObject.mockResolvedValue({ data: PNG_BYTES, contentType: 'image/png' });

    const response = await POST(completeRequest());

    expect(response.status).toBe(400);
    expect(mockPutPrivateObject).not.toHaveBeenCalled();
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
  });

  it('rejects, deletes, and reports an attachment whose digest is on the list', async () => {
    process.env['MODERATION_HASH_DENYLIST'] = `ncmec:${PNG_DIGEST}`;

    const response = await POST(completeRequest());
    const body = (await response.json()) as { error?: { message?: string } };

    expect(response.status).toBe(400);
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'upload',
        action: 'block',
        contentSha256: PNG_DIGEST,
        listLabel: 'ncmec',
        storageKey: STORAGE_KEY,
        userId: 'user-abc',
      }),
      expect.stringContaining('[moderation]'),
    );
    expect(JSON.stringify(body)).not.toContain(PNG_DIGEST);
    expect(JSON.stringify(body)).not.toMatch(/hash|denylist|ncmec/i);
  });

  it('reads the stored object under the declared byte count rather than unbounded', async () => {
    await POST(completeRequest());

    expect(mockGetBoundedPrivateObject).toHaveBeenCalledWith(STORAGE_KEY, PNG_BYTES.byteLength);
  });

  it('rejects and purges an object that outgrew the size the user declared', async () => {
    mockGetBoundedPrivateObject.mockRejectedValue(
      new StoredObjectTooLargeError(STORAGE_KEY, PNG_BYTES.byteLength, 4 * 1024 * 1024 * 1024),
    );

    const response = await POST(completeRequest());

    expect(response.status).toBe(400);
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('still registers attachments when no denylist is configured', async () => {
    delete process.env['MODERATION_HASH_DENYLIST'];

    const response = await POST(completeRequest());

    expect(response.status).toBe(200);
    expect(mockInsertMediaAsset).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/uploads/chat-attachment/complete · content deduplication', () => {
  it('reuses the asset it already holds for these bytes, storing and billing nothing twice', async () => {
    SCOPED_DB.query.mockResolvedValue([{ id: 'asset-existing' }]);
    mockGetMediaAssetByContentHash.mockResolvedValue({
      id: 'asset-existing',
      userId: 'user-abc',
      kind: 'image',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
      storageUrl: `${STORAGE_KEY}.scanned`,
      storagePathname: `${STORAGE_KEY}.scanned`,
      metadata: { filename: 'already-here.png' },
      deletedAt: null,
    });

    const response = await POST(completeRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      attachment: {
        id: 'asset-existing',
        name: 'already-here.png',
        mimeType: 'image/png',
        byteCount: PNG_BYTES.byteLength,
        type: 'image',
        url: '/api/files/asset-existing',
      },
    });
    expect(mockHeadPrivateObject).toHaveBeenCalledWith(`${STORAGE_KEY}.scanned`);
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockPutPrivateObject).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('stores the bytes again under the same asset when its stored copy is gone', async () => {
    SCOPED_DB.query.mockResolvedValue([{ id: 'asset-existing' }]);
    mockGetMediaAssetByContentHash.mockResolvedValue({
      id: 'asset-existing',
      userId: 'user-abc',
      kind: 'image',
      mimeType: 'image/png',
      byteSize: PNG_BYTES.byteLength,
      storageUrl: `${STORAGE_KEY}.scanned`,
      storagePathname: `${STORAGE_KEY}.scanned`,
      metadata: { filename: 'already-here.png' },
      deletedAt: null,
    });
    mockHeadPrivateObject.mockResolvedValue(false);

    const response = await POST(completeRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      attachment: { id: 'asset-existing', url: '/api/files/asset-existing' },
    });
    expect(mockPutPrivateObject).toHaveBeenCalledOnce();
    expect(mockPutPrivateObject).toHaveBeenCalledWith(
      expect.objectContaining({ key: `${STORAGE_KEY}.scanned`, contentType: 'image/png' }),
    );
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('records the digest on a first upload, so the next copy is recognised', async () => {
    const response = await POST(completeRequest());

    expect(response.status).toBe(200);
    expect(mockInsertMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ contentSha256: expect.stringMatching(/^[0-9a-f]{64}$/) }),
      SCOPED_DB,
    );
    expect(mockGetMediaAssetByContentHash).toHaveBeenCalledWith(
      'user-abc',
      expect.stringMatching(/^[0-9a-f]{64}$/),
      ORGANIZATION_ID,
      SCOPED_DB,
      false,
    );
  });
});
