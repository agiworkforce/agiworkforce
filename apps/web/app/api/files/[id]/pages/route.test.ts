import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FilePagePreviewManifestSchema, filePagePreviewsPath } from '@agiworkforce/cloud-contracts';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type MediaAssetsModule = typeof import('@/lib/server/media-assets');

const { mockGetUserScopedDb, mockGetActiveWorkspaceMediaAssetById } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockGetActiveWorkspaceMediaAssetById: vi.fn(),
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

const { GET } = await import('./route');

const FILE_ID = '22222222-2222-4222-8222-222222222222';
const DB = { query: vi.fn() };

const RECORD = {
  version: 1,
  contentType: 'image/webp',
  byteSize: 30,
  totalPages: 4,
  sourceSha256: 'a'.repeat(64),
  pages: [
    { page: 1, width: 1400, height: 788, offset: 0, length: 10 },
    { page: 2, width: 1400, height: 788, offset: 10, length: 20 },
  ],
};

function makeAsset(metadata: Record<string, unknown>) {
  return {
    id: FILE_ID,
    userId: 'user-owner',
    organizationId: null,
    kind: 'file',
    mimeType: 'application/pdf',
    byteSize: 1024,
    storageUrl: 'private-media/file/x.pdf',
    storagePathname: 'private-media/file/x.pdf',
    metadata,
    deletedAt: null,
  };
}

function call(id = FILE_ID) {
  return GET(
    new Request(`http://localhost:3000${filePagePreviewsPath(id)}`) as never,
    { params: Promise.resolve({ id }) } as never,
  );
}

describe('GET /api/files/[id]/pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserScopedDb.mockResolvedValue({
      db: DB,
      userId: 'user-owner',
      organizationId: 'org-1',
    });
  });

  it('lists the pages of the signed-in owner’s file without any storage offsets', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(
      makeAsset({ origin: 'e2b-execution', pagePreviews: RECORD }),
    );

    const response = await call();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body: unknown = await response.json();
    expect(FilePagePreviewManifestSchema.parse(body)).toEqual({
      pages: [
        { page: 1, width: 1400, height: 788 },
        { page: 2, width: 1400, height: 788 },
      ],
      totalPages: 4,
      sandboxMade: true,
    });
    expect(JSON.stringify(body)).not.toContain('private-media');
    expect(JSON.stringify(body)).not.toContain('offset');
  });

  it('looks the file up as the signed-in user in their workspace, never by id alone', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(makeAsset({ pagePreviews: RECORD }));

    await call();

    expect(mockGetActiveWorkspaceMediaAssetById).toHaveBeenCalledWith('user-owner', FILE_ID, DB, {
      organizationId: 'org-1',
    });
  });

  it('answers not found for a file the user cannot see, whatever it holds', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(null);

    const response = await call();

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('pages');
  });

  it('answers not found for an id that is not a file id, without a lookup', async () => {
    const response = await call('not-a-uuid');

    expect(response.status).toBe(404);
    expect(mockGetActiveWorkspaceMediaAssetById).not.toHaveBeenCalled();
  });

  it('says a file has no pages, and whether a sandbox made it, when nothing was rendered', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(makeAsset({ origin: 'e2b-execution' }));
    expect(await (await call()).json()).toEqual({ pages: [], totalPages: 0, sandboxMade: true });

    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(makeAsset({ origin: 'upload' }));
    expect(await (await call()).json()).toEqual({ pages: [], totalPages: 0, sandboxMade: false });
  });

  it('treats a damaged record as no pages', async () => {
    mockGetActiveWorkspaceMediaAssetById.mockResolvedValue(
      makeAsset({ pagePreviews: { ...RECORD, byteSize: 999 } }),
    );

    expect(await (await call()).json()).toEqual({ pages: [], totalPages: 0, sandboxMade: false });
  });
});
