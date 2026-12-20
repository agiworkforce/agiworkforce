type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/server/file-storage');

const {
  mockGetUserScopedDb,
  mockGetBoundedPrivateObject,
  mockCopyPrivateObjectIfUnchanged,
  mockDeletePrivateObject,
  mockInsertMediaAsset,
  mockGetMediaAssetByStoragePathname,
  mockGetMediaAssetByContentHash,
  loggerMock,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockGetBoundedPrivateObject: vi.fn(),
  mockCopyPrivateObjectIfUnchanged: vi.fn(),
  mockDeletePrivateObject: vi.fn(),
  mockInsertMediaAsset: vi.fn(),
  mockGetMediaAssetByStoragePathname: vi.fn(),
  mockGetMediaAssetByContentHash: vi.fn(),
  loggerMock: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/logger', () => ({ logger: loggerMock }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  isPrivateObjectStorageConfigured: vi.fn(() => true),
  getBoundedPrivateObject: mockGetBoundedPrivateObject,
  copyPrivateObjectIfUnchanged: mockCopyPrivateObjectIfUnchanged,
  deletePrivateObject: mockDeletePrivateObject,
  StoredObjectTooLargeError: class extends Error {},
  deleteObject: vi.fn(),
  getObject: vi.fn(),
  getObjectStream: vi.fn(),
  getPrivateObject: vi.fn(),
  getPrivateObjectStream: vi.fn(),
  isObjectStorageConfigured: vi.fn(() => true),
  putPrivateObject: vi.fn(),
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
const STORAGE_KEY = 'chat-attachments/user-abc/1700000000000_abcdefghijklm.png';
const CONVERSATION = '22222222-2222-4222-8222-222222222222';

const SCOPED_DB = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };

function completeRequest(extra: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/uploads/chat-attachment/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storageKey: STORAGE_KEY,
      fileName: 'photo.png',
      mimeType: 'image/png',
      byteCount: PNG_BYTES.byteLength,
      ...extra,
    }),
  });
}

function insertedTemporaryFlag(): boolean | undefined {
  return (mockInsertMediaAsset.mock.calls[0]?.[0] as { temporaryChat?: boolean } | undefined)
    ?.temporaryChat;
}

beforeEach(() => {
  vi.clearAllMocks();
  SCOPED_DB.query.mockResolvedValue([]);
  SCOPED_DB.transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(SCOPED_DB));
  mockGetUserScopedDb.mockResolvedValue({
    db: SCOPED_DB,
    userId: 'user-abc',
    organizationId: null,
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
});

describe('POST /api/uploads/chat-attachment/complete · Temporary Chat file policy', () => {
  it('keeps an ordinary upload in the Library', async () => {
    const response = await POST(completeRequest({}));

    expect(response.status).toBe(200);
    expect(insertedTemporaryFlag()).toBe(false);
  });

  it('marks an upload the conversation itself says is temporary', async () => {
    SCOPED_DB.query.mockResolvedValue([{ is_temporary: true }]);

    const response = await POST(completeRequest({ conversationId: CONVERSATION }));

    expect(response.status).toBe(200);
    expect(insertedTemporaryFlag()).toBe(true);
    const [sql, params] = SCOPED_DB.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/is_temporary/);
    expect(sql).toMatch(/organization_id is not distinct from \$3/);
    expect(params).toEqual([CONVERSATION, 'user-abc', null]);
  });

  it('believes the conversation over a client that claims otherwise', async () => {
    SCOPED_DB.query.mockResolvedValue([{ is_temporary: false }]);

    await POST(completeRequest({ conversationId: CONVERSATION, temporary: true }));

    expect(insertedTemporaryFlag()).toBe(false);
  });

  it('honours the declared flag for a chat that has no row yet', async () => {
    await POST(completeRequest({ temporary: true }));

    expect(insertedTemporaryFlag()).toBe(true);
    expect(SCOPED_DB.query).not.toHaveBeenCalled();
  });

  it('keeps the declared flag when the conversation row is not visible', async () => {
    SCOPED_DB.query.mockResolvedValue([]);

    await POST(completeRequest({ conversationId: CONVERSATION, temporary: true }));

    expect(insertedTemporaryFlag()).toBe(true);
  });

  it('keeps an undeclared upload ordinary when the conversation row is not visible', async () => {
    SCOPED_DB.query.mockResolvedValue([]);

    await POST(completeRequest({ conversationId: CONVERSATION }));

    expect(insertedTemporaryFlag()).toBe(false);
  });

  it('refuses the upload when the conversation lookup fails, instead of keeping it as a Library file', async () => {
    SCOPED_DB.query.mockRejectedValue(new Error('database unavailable'));

    const response = await POST(completeRequest({ conversationId: CONVERSATION, temporary: true }));

    expect(response.status).toBe(503);
    expect(mockInsertMediaAsset).not.toHaveBeenCalled();
    expect(mockGetMediaAssetByContentHash).not.toHaveBeenCalled();
  });

  it('never reuses a kept file for a temporary chat, nor the other way round', async () => {
    await POST(completeRequest({ temporary: true }));

    expect(mockGetMediaAssetByStoragePathname.mock.calls[0]?.[4]).toBe(true);
    expect(mockGetMediaAssetByContentHash.mock.calls[0]?.[4]).toBe(true);
  });
});
