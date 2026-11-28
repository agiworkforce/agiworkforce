import { beforeEach, describe, expect, it, vi } from 'vitest';
import { filePagePreviewPath } from '@agiworkforce/cloud-contracts';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type MediaAssetsModule = typeof import('@/lib/server/media-assets');
type MediaStorageModule = typeof import('@/lib/server/media-storage');
type InfrastructureCostModule = typeof import('@/lib/services/infrastructure-cost');

const {
  mockGetUserScopedDb,
  mockGetActiveWorkspaceMediaAssetById,
  mockStreamPagePreviewRange,
  mockRecordEgressBytes,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockGetActiveWorkspaceMediaAssetById: vi.fn(),
  mockStreamPagePreviewRange: vi.fn(),
  mockRecordEgressBytes: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mockGetUserScopedDb,
}));
vi.mock('@/lib/server/media-assets', async (importOriginal) => ({
  ...(await importOriginal<MediaAssetsModule>()),
  getActiveWorkspaceMediaAssetById: mockGetActiveWorkspaceMediaAssetById,
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<MediaStorageModule>()),
  isMediaStorageConfigured: () => true,
  streamPagePreviewRange: mockStreamPagePreviewRange,
}));
vi.mock('@/lib/services/infrastructure-cost', async (importOriginal) => ({
  ...(await importOriginal<InfrastructureCostModule>()),
  recordEgressBytes: mockRecordEgressBytes,
}));

const { GET } = await import('./route');

const FILE_ID = '22222222-2222-4222-8222-222222222222';
const STORAGE_PATHNAME = 'private-media/file/0123456789abcdef0123456789abcdef/x.pdf';

const RECORD = {
  version: 1,
  contentType: 'image/webp',
  byteSize: 30,
  totalPages: 2,
  sourceSha256: 'a'.repeat(64),
  pages: [
    { page: 1, width: 1400, height: 788, offset: 0, length: 10 },
    { page: 2, width: 1400, height: 788, offset: 10, length: 20 },
  ],
};

function makeAsset(overrides: Record<string, unknown> = {}) {
  return {
    id: FILE_ID,
    userId: 'user-owner',
    organizationId: null,
    kind: 'file',
    mimeType: 'application/pdf',
    byteSize: 1024,
    storageUrl: STORAGE_PATHNAME,
    storagePathname: STORAGE_PATHNAME,
    metadata: { pagePreviews: RECORD },
    deletedAt: null,
    ...overrides,
  };
}

function streamed(length: number) {
  return {
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(length).fill(7));
        controller.close();
      },
    }),
    contentType: undefined,
    contentLength: length,
    contentRange: undefined,
  };
}

function call(id = FILE_ID, page: string | number = 2) {
  return GET(
    new Request(`http://localhost:3000${filePagePreviewPath(id, Number(page))}`) as never,
    { params: Promise.resolve({ id, page: String(page) }) } as never,
  );
}

describe('GET /api/files/[id]/pages/[page]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserScopedDb.mockResolvedValue({
      db: { query: vi.fn() },
      userId: 'user-owner',
      organizationId: null,
    });
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(makeAsset());
    mockStreamPagePreviewRange.mockResolvedValue(streamed(20));
  });

  it('serves exactly the bytes of the requested page, never cached by a shared cache', async () => {
    const response = await call(FILE_ID, 2);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-length')).toBe('20');
    expect(mockStreamPagePreviewRange).toHaveBeenCalledWith(STORAGE_PATHNAME, {
      start: 10,
      end: 29,
    });
    expect((await response.arrayBuffer()).byteLength).toBe(20);
    expect(mockRecordEgressBytes).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-owner', bytes: 20, downloadAllowanceExempt: true }),
    );
  });

  it('answers not found for a file the user cannot see, before it touches storage', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(null);

    const response = await call();

    expect(response.status).toBe(404);
    expect(mockStreamPagePreviewRange).not.toHaveBeenCalled();
    expect(mockRecordEgressBytes).not.toHaveBeenCalled();
  });

  it('answers not found for a page past the end, page zero and a page that is not a number', async () => {
    expect((await call(FILE_ID, 3)).status).toBe(404);
    expect(
      (
        await GET(
          new Request('http://localhost:3000/api/files/x/pages/0') as never,
          { params: Promise.resolve({ id: FILE_ID, page: '0' }) } as never,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await GET(
          new Request('http://localhost:3000/api/files/x/pages/1e1') as never,
          { params: Promise.resolve({ id: FILE_ID, page: '1e1' }) } as never,
        )
      ).status,
    ).toBe(404);
    expect(mockStreamPagePreviewRange).not.toHaveBeenCalled();
  });

  it('answers not found for a file that has no rendered pages', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(makeAsset({ metadata: {} }));

    expect((await call()).status).toBe(404);
    expect(mockStreamPagePreviewRange).not.toHaveBeenCalled();
  });

  it('answers not found when the stored pages are gone or do not match the record', async () => {
    mockStreamPagePreviewRange.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(404);

    mockStreamPagePreviewRange.mockResolvedValueOnce(streamed(5));
    expect((await call()).status).toBe(404);
    expect(mockRecordEgressBytes).not.toHaveBeenCalled();
  });
});
