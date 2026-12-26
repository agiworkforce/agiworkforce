import { LibraryListResponseSchema, type LibraryItem } from '@agiworkforce/cloud-contracts';

import livePage from './__fixtures__/hosted-library-page.json';

jest.mock('@/services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

import { api } from '@/services/api';
import {
  deleteLibraryAsset,
  fetchLibraryPage,
  holdLibraryFileForChat,
  libraryAssetKind,
  libraryListPath,
  mapLibraryItem,
} from '@/src/features/library/libraryClient';
import { useLibraryCacheStore } from '@/src/features/library/libraryCacheStore';
import { getShortDisplayName, UNKNOWN_MODEL_LABEL } from '@/src/features/model-picker/service';
import { requireMediaSlotModel, requireMobileCloudModel } from '../test-utils/modelFixtures';

const mockApi = api as unknown as { get: jest.Mock; post: jest.Mock; delete: jest.Mock };

function item(overrides: Partial<LibraryItem>): LibraryItem {
  return {
    id: 'asset-1',
    file_name: 'render.png',
    mime_type: 'image/png',
    kind: 'image',
    byte_count: 2048,
    uri: '/api/files/asset-1',
    surface: 'file',
    previewable: true,
    origin: 'generated',
    source_surface: 'web',
    provider: null,
    model: null,
    prompt: 'a cobalt circle',
    created_at: '2026-09-01T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  useLibraryCacheStore.getState().clearLibraryCache();
});

describe('taking a Library file into a chat', () => {
  it('asks the server to hold it, and leaves the pick alone when the server cannot', async () => {
    mockApi.post.mockRejectedValue(new Error('not found'));

    expect(holdLibraryFileForChat('asset-1')).toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockApi.post).toHaveBeenCalledWith('/api/uploads/chat-attachment/from-library', {
      assetId: 'asset-1',
    });
  });
});

describe('library client mapping', () => {
  it('asks the hosted route for a page, not the local transcript', () => {
    expect(libraryListPath({ offset: 24, limit: 24, search: '  deck  ' })).toBe(
      '/api/library?q=deck&limit=24&offset=24&sort=modified',
    );
  });

  it('passes eligible kinds before the hosted page limit', () => {
    expect(libraryListPath({ kind: ['image', 'file'], limit: 6 })).toBe(
      '/api/library?kind=image%2Cfile&limit=6&offset=0&sort=modified',
    );
  });

  it('passes a selected sort to the hosted Library route', () => {
    expect(libraryListPath({ sort: 'name' })).toBe('/api/library?limit=24&offset=0&sort=name');
    expect(libraryListPath({ sort: 'oldest' })).toBe('/api/library?limit=24&offset=0&sort=oldest');
    expect(libraryListPath({ sort: 'type' })).toBe('/api/library?limit=24&offset=0&sort=type');
  });

  it('keeps every media kind the route returns', () => {
    expect(libraryAssetKind(item({}))).toBe('image');
    expect(libraryAssetKind(item({ kind: 'video', mime_type: 'video/mp4' }))).toBe('video');
    expect(libraryAssetKind(item({ kind: 'file', mime_type: 'application/pdf' }))).toBe('document');
  });

  it('maps a row onto the fields the cells render', () => {
    const asset = mapLibraryItem(
      item({ kind: 'file', mime_type: 'application/pdf', file_name: 'brief.pdf', model: 'sol-1' }),
    );
    expect(asset).toEqual({
      id: 'asset-1',
      kind: 'document',
      fileName: 'brief.pdf',
      mimeType: 'application/pdf',
      uri: '/api/files/asset-1',
      byteCount: 2048,
      prompt: 'a cobalt circle',
      createdAt: '2026-09-01T00:00:00.000Z',
      sourceLabel: 'Generated',
      eraseAfter: null,
      model: 'sol-1',
      conversationId: null,
    });
  });

  it('keeps the small thumbnail the server offers for a picture next to the full file', () => {
    const page = LibraryListResponseSchema.parse({
      items: [item({ thumbnail_uri: '/api/files/asset-1/thumbnail' })],
      has_more: false,
      next_offset: null,
    });

    const asset = mapLibraryItem(page.items[0]!);

    expect(asset.uri).toBe('/api/files/asset-1');
    expect(asset.thumbnailUri).toBe('/api/files/asset-1/thumbnail');
    expect(mapLibraryItem(item({})).thumbnailUri).toBeUndefined();
  });

  it('labels a generated row with the model display name, never its registry ID', () => {
    const model = requireMobileCloudModel((candidate) => {
      const name = getShortDisplayName(candidate.id);
      return name !== candidate.id && name !== UNKNOWN_MODEL_LABEL;
    }, 'Mobile Cloud model whose display name differs from its ID');

    const asset = mapLibraryItem(item({ model: model.id }));

    expect(asset.sourceLabel).toBe(getShortDisplayName(model.id));
    expect(asset.sourceLabel).not.toBe(model.id);
    expect(asset.model).toBe(model.id);
  });

  it('labels an image or video row with the catalog name of its model', () => {
    for (const kind of ['image', 'video'] as const) {
      const model = requireMediaSlotModel(kind);

      const asset = mapLibraryItem(item({ model: model.id, kind }));

      expect(asset.sourceLabel).toBe(model.name);
      expect(asset.sourceLabel).not.toBe(model.id);
    }
  });

  it('leaves an unknown model ID and the internal surface out of the label', () => {
    expect(mapLibraryItem(item({ model: 'retired-model-id' })).sourceLabel).toBe('Generated');
    expect(mapLibraryItem(item({ model: null, origin: 'uploaded' })).sourceLabel).toBe('Upload');
    expect(
      mapLibraryItem(item({ model: 'retired-model-id', source_surface: null, origin: 'uploaded' }))
        .sourceLabel,
    ).toBe('Upload');
  });

  it('reads the page and its cursor from the hosted response', async () => {
    mockApi.get.mockResolvedValue({
      items: [item({}), item({ id: 'asset-2', kind: 'video', mime_type: 'video/mp4' })],
      has_more: true,
      next_offset: 24,
    });

    const page = await fetchLibraryPage({ offset: 0 });

    expect(mockApi.get).toHaveBeenCalledWith('/api/library?limit=24&offset=0&sort=modified');
    expect(page.assets.map((asset) => asset.kind)).toEqual(['image', 'video']);
    expect(page.hasMore).toBe(true);
    expect(page.nextOffset).toBe(24);
  });

  it('carries the month of downloads only when the route sends both figures', async () => {
    mockApi.get.mockResolvedValueOnce({
      items: [item({})],
      has_more: false,
      next_offset: null,
      download_used_bytes: 5242880,
      download_limit_bytes: 1073741824,
    });
    mockApi.get.mockResolvedValueOnce({
      items: [item({})],
      has_more: false,
      next_offset: null,
      download_used_bytes: 5242880,
    });

    const both = await fetchLibraryPage({ offset: 0 });
    const onlyUsed = await fetchLibraryPage({ offset: 0 });

    expect(both.downloadUsedBytes).toBe(5242880);
    expect(both.downloadLimitBytes).toBe(1073741824);
    expect(onlyUsed.downloadUsedBytes).toBeUndefined();
    expect(onlyUsed.downloadLimitBytes).toBeUndefined();
  });

  it('refuses a response that does not match the library contract', async () => {
    mockApi.get.mockResolvedValue({
      items: [{ id: 'asset-1' }],
      has_more: false,
      next_offset: null,
    });
    await expect(fetchLibraryPage({})).rejects.toThrow(/unreadable/i);
  });

  it('refuses a next page that would repeat the current cursor', async () => {
    mockApi.get.mockResolvedValue({
      items: [item({})],
      has_more: true,
      next_offset: 24,
    });
    await expect(fetchLibraryPage({ offset: 24 })).rejects.toThrow(/unreadable/i);
  });

  it('deletes through the hosted media route the web app uses', async () => {
    mockApi.delete.mockResolvedValue({ success: true });
    await deleteLibraryAsset('asset 1');
    expect(mockApi.delete).toHaveBeenCalledWith('/api/media?id=asset%201');
  });

  it.each([{ success: false }, { success: 'true' }, null])(
    'keeps the file when the hosted delete does not confirm success: %p',
    async (response) => {
      mockApi.delete.mockResolvedValue(response);
      await expect(deleteLibraryAsset('asset-1')).rejects.toThrow(/could not be deleted/i);
    },
  );
});

describe('offline cache boundary', () => {
  it('never hands the cached page to a signed-out reader', () => {
    const store = useLibraryCacheStore.getState();
    store.rememberLibraryPage('user_1', [mapLibraryItem(item({}))]);
    expect(useLibraryCacheStore.getState().readLibraryPage(null)).toBeNull();
  });

  it('never hands one account the page cached for another', () => {
    const store = useLibraryCacheStore.getState();
    store.rememberLibraryPage('user_1', [mapLibraryItem(item({}))]);
    expect(useLibraryCacheStore.getState().readLibraryPage('user_2')).toBeNull();
    expect(useLibraryCacheStore.getState().readLibraryPage('user_1')).toHaveLength(1);
  });

  it('removes a deleted asset from only its owner cache', () => {
    const store = useLibraryCacheStore.getState();
    store.rememberLibraryPage('user_1', [mapLibraryItem(item({}))]);
    store.removeLibraryAsset('user_2', 'asset-1');
    expect(store.readLibraryPage('user_1')).toHaveLength(1);
    store.removeLibraryAsset('user_1', 'asset-1');
    expect(store.readLibraryPage('user_1')).toBeNull();
  });
});

describe('a live page from the hosted library route', () => {
  it('keeps the video, image and document rows the old local scan dropped', async () => {
    mockApi.get.mockResolvedValue(livePage);

    const result = await fetchLibraryPage({ offset: 0 });

    expect(result.assets.filter((asset) => asset.kind === 'video')).toHaveLength(1);
    expect(result.assets.filter((asset) => asset.kind === 'image').length).toBeGreaterThan(0);
    expect(result.assets.filter((asset) => asset.kind === 'document').length).toBeGreaterThan(0);
    expect(result.assets.map((asset) => asset.fileName)).toContain('summary.pdf');
    expect(result.hasMore).toBe(true);
    expect(result.nextOffset).toBe(24);
  });
});
