import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getNeonDbMock, readMock, versionsMock, getEntryMock, findDirectoryEntryMock } = vi.hoisted(
  () => ({
    getNeonDbMock: vi.fn(),
    readMock: vi.fn(),
    versionsMock: vi.fn(),
    getEntryMock: vi.fn(),
    findDirectoryEntryMock: vi.fn(),
  }),
);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: getNeonDbMock }));
vi.mock('@/lib/services/plugin-registry-service', () => ({
  listPluginRegistryEntries: vi.fn(),
  readPublishedPluginRegistry: readMock,
  getPluginRegistryEntry: getEntryMock,
}));
vi.mock('@/lib/services/plugin-lifecycle', () => ({ listVersionsOfPlugins: versionsMock }));
vi.mock('./directory/catalog', () => ({ findPublicDirectoryEntry: findDirectoryEntryMock }));

import { loadPluginCatalog, loadPluginEntry, loadPluginReleaseHistory } from './registry-source';

const ENTRY = { id: 'github-automation', name: 'GitHub Automation' };

function registry(entries: unknown[] = [], extra: Record<string, unknown> = {}) {
  return { entries, manifestPublishedIds: [], withheldIds: [], complete: true, ...extra };
}

beforeEach(() => {
  vi.clearAllMocks();
  getNeonDbMock.mockReturnValue({ query: vi.fn() });
  findDirectoryEntryMock.mockResolvedValue(null);
  readMock.mockResolvedValue(registry());
  versionsMock.mockResolvedValue({ releases: [], unreadablePluginIds: [] });
});

describe('loadPluginCatalog', () => {
  it('returns the live catalogue', async () => {
    readMock.mockResolvedValue(registry([ENTRY]));
    await expect(loadPluginCatalog()).resolves.toEqual({ status: 'ok', entries: [ENTRY] });
  });

  it('distinguishes an empty catalogue from an outage', async () => {
    readMock.mockResolvedValue(registry());
    await expect(loadPluginCatalog()).resolves.toEqual({ status: 'ok', entries: [] });
  });

  it('reports unavailable instead of an empty list when the read throws', async () => {
    readMock.mockRejectedValue(new Error('ECONNREFUSED postgres://user:secret@host'));
    await expect(loadPluginCatalog()).resolves.toEqual({ status: 'unavailable' });
  });

  it('reports unavailable when the database client cannot even be built', async () => {
    getNeonDbMock.mockImplementation(() => {
      throw new Error('DATABASE_URL missing');
    });
    await expect(loadPluginCatalog()).resolves.toEqual({ status: 'unavailable' });
  });
});

describe('loadPluginEntry', () => {
  it('returns the entry and whether its manifest is published', async () => {
    readMock.mockResolvedValue(registry([ENTRY], { manifestPublishedIds: [ENTRY.id] }));
    await expect(loadPluginEntry('github-automation')).resolves.toEqual({
      status: 'ok',
      entry: ENTRY,
      manifestPublished: true,
    });
  });

  it('reports missing only when neither the registry nor the directory has the id', async () => {
    await expect(loadPluginEntry('nope')).resolves.toEqual({ status: 'missing' });
  });

  it('falls back to the directory for an id the registry does not publish', async () => {
    const directoryEntry = {
      id: 'frontend-design',
      name: 'Frontend Design',
      slug: 'frontend-design',
    };
    findDirectoryEntryMock.mockResolvedValue(directoryEntry);

    await expect(loadPluginEntry('frontend-design')).resolves.toEqual({
      status: 'ok',
      entry: directoryEntry,
      manifestPublished: false,
    });
  });

  it('prefers the registry row and never asks the directory when one exists', async () => {
    readMock.mockResolvedValue(registry([ENTRY]));
    await loadPluginEntry('github-automation');
    expect(findDirectoryEntryMock).not.toHaveBeenCalled();
  });

  it('reports unavailable when the directory read itself throws', async () => {
    findDirectoryEntryMock.mockRejectedValue(new Error('snapshot store down'));
    await expect(loadPluginEntry('superpowers')).resolves.toEqual({ status: 'unavailable' });
  });

  it('never reports a missing entry when the registry is merely down', async () => {
    readMock.mockRejectedValue(new Error('down'));
    await expect(loadPluginEntry('github-automation')).resolves.toEqual({ status: 'unavailable' });
  });

  it('does not call a row it cannot show missing', async () => {
    readMock.mockResolvedValue(registry([], { withheldIds: ['broken-pack'] }));
    await expect(loadPluginEntry('broken-pack')).resolves.toEqual({ status: 'unavailable' });
  });

  it('asks the registry itself about an id when one page does not hold it all', async () => {
    readMock.mockResolvedValue(registry([ENTRY], { complete: false }));
    getEntryMock.mockResolvedValue({ entry: { ...ENTRY, id: 'later-pack' }, manifest: null });
    await expect(loadPluginEntry('later-pack')).resolves.toMatchObject({ status: 'ok' });
  });
});

describe('loadPluginReleaseHistory', () => {
  it('gives each pack its own releases, and none to a pack outside the registry', async () => {
    readMock.mockResolvedValue(registry([ENTRY]));
    versionsMock.mockResolvedValue({
      releases: [
        { pluginId: ENTRY.id, version: '1.1.0' },
        { pluginId: 'other-pack', version: '9.0.0' },
      ],
      unreadablePluginIds: [],
    });
    await expect(loadPluginReleaseHistory(ENTRY.id)).resolves.toEqual([
      { pluginId: ENTRY.id, version: '1.1.0' },
    ]);
    await expect(loadPluginReleaseHistory('superpowers')).resolves.toEqual([]);
  });
});
