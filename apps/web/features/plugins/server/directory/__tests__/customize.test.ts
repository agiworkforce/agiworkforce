import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluatePluginAliasesAccess } from '@agiworkforce/client-runtime/plugins';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SkillWithFileAccess } from '@agiworkforce/skills';

import type { PluginUse } from '@/lib/services/workspace-plugin-access';

const mocks = vi.hoisted(() => ({
  getPluginRegistryEntry: vi.fn(),
  listPermittedPluginIds: vi.fn(),
  listManagedPluginSkillsWithFiles: vi.fn(),
  listInstalledPluginSkillsWithFiles: vi.fn(),
  findPluginDirectoryRecord: vi.fn(),
  findOwnedPluginEntryByKey: vi.fn(),
  storeOwnedPluginSource: vi.fn(),
  setWebPluginEnabled: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/plugin-installation-service', async (importOriginal) => ({
  ...(await importOriginal<PluginInstallationServiceModule>()),
  setWebPluginEnabled: mocks.setWebPluginEnabled,
}));
vi.mock('@/lib/services/plugin-marketplace-installation-service', async (importOriginal) => ({
  ...(await importOriginal<PluginMarketplaceInstallationServiceModule>()),
  setMarketplaceInstallationEnabled: vi.fn(),
}));
vi.mock('@/lib/services/plugin-marketplace-service', async (importOriginal) => ({
  ...(await importOriginal<PluginMarketplaceServiceModule>()),
  getMarketplaceEntryForUser: vi.fn(async () => null),
}));
vi.mock('@/lib/services/plugin-owned-source-service', async (importOriginal) => ({
  ...(await importOriginal<PluginOwnedSourceServiceModule>()),
  findOwnedPluginEntryByKey: mocks.findOwnedPluginEntryByKey,
  storeOwnedPluginSource: mocks.storeOwnedPluginSource,
}));
vi.mock('@/lib/services/plugin-registry-service', async (importOriginal) => ({
  ...(await importOriginal<PluginRegistryServiceModule>()),
  getPluginRegistryEntry: mocks.getPluginRegistryEntry,
}));
vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => ({
  ...(await importOriginal<SkillCatalogServiceModule>()),
  listManagedPluginSkillsWithFiles: mocks.listManagedPluginSkillsWithFiles,
}));
vi.mock('@/lib/services/workspace-plugin-access', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePluginAccessModule>()),
  listPermittedPluginIds: mocks.listPermittedPluginIds,
}));
vi.mock('../installed-skills', async (importOriginal) => ({
  ...(await importOriginal<InstalledSkillsModule>()),
  listInstalledPluginSkillsWithFiles: mocks.listInstalledPluginSkillsWithFiles,
}));
vi.mock('../memory-cache', async (importOriginal) => ({
  ...(await importOriginal<MemoryCacheModule>()),
  findPluginDirectoryRecord: mocks.findPluginDirectoryRecord,
}));

import { customizePlugin } from '../customize';
type PluginInstallationServiceModule = typeof import('@/lib/services/plugin-installation-service');
type PluginMarketplaceInstallationServiceModule =
  typeof import('@/lib/services/plugin-marketplace-installation-service');
type PluginMarketplaceServiceModule = typeof import('@/lib/services/plugin-marketplace-service');
type PluginOwnedSourceServiceModule = typeof import('@/lib/services/plugin-owned-source-service');
type PluginRegistryServiceModule = typeof import('@/lib/services/plugin-registry-service');
type SkillCatalogServiceModule = typeof import('@/lib/services/skill-catalog-service');
type WorkspacePluginAccessModule = typeof import('@/lib/services/workspace-plugin-access');
type InstalledSkillsModule = typeof import('../installed-skills');
type MemoryCacheModule = typeof import('../memory-cache');

const db = {} as DatabaseAdapter;

function workspaceUse(lists: { blockedPlugins?: string[]; allowedPlugins?: string[] }): PluginUse {
  const policy = {
    allowedConnectors: [],
    blockedConnectors: [],
    allowCustomConnectors: true,
    allowedPlugins: lists.allowedPlugins ?? [],
    blockedPlugins: lists.blockedPlugins ?? [],
  };
  const decide = (aliases: readonly string[]) => evaluatePluginAliasesAccess(policy, aliases);
  return {
    userId: 'user-1',
    organizationId: 'org-1',
    pluginsAllowed: true,
    decide,
    permits: (aliases) => decide(aliases).allowed,
  };
}

const MANAGED_SKILL: SkillWithFileAccess = {
  skill: {
    name: 'literature-review',
    description: 'Review the literature',
    body: 'Find the sources.',
    filePath: 'skills/literature-review/SKILL.md',
    source: 'managed',
    contentHash: 'hash',
    metadata: {},
    frontmatter: { plugin: 'research-pack' },
  } as unknown as SkillWithFileAccess['skill'],
  access: {
    listFiles: async () => [],
    readFile: async () => ({ ok: false, reason: 'not_found' }),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPluginRegistryEntry.mockResolvedValue({
    entry: { id: 'research-pack', name: 'Research pack', description: 'Research' },
    manifest: null,
  });
  mocks.listPermittedPluginIds.mockResolvedValue(new Set(['research-pack']));
  mocks.listManagedPluginSkillsWithFiles.mockResolvedValue([MANAGED_SKILL]);
  mocks.findOwnedPluginEntryByKey.mockResolvedValue(null);
  mocks.storeOwnedPluginSource.mockResolvedValue([{ entryId: 'entry-1' }]);
});

describe('customizePlugin for a registry plugin', () => {
  it('copies nothing from a plugin the member has not installed and turned on', async () => {
    mocks.listPermittedPluginIds.mockResolvedValue(new Set<string>());

    await expect(
      customizePlugin(db, workspaceUse({}), { pluginId: 'research-pack' }),
    ).resolves.toEqual({ status: 'missing' });
    expect(mocks.listManagedPluginSkillsWithFiles).not.toHaveBeenCalled();
    expect(mocks.storeOwnedPluginSource).not.toHaveBeenCalled();
  });

  it('refuses a plugin the selected workspace blocks and stores nothing', async () => {
    const result = await customizePlugin(db, workspaceUse({ blockedPlugins: ['research-pack'] }), {
      pluginId: 'research-pack',
    });

    expect(result).toMatchObject({ status: 'not-permitted' });
    expect(mocks.storeOwnedPluginSource).not.toHaveBeenCalled();
  });

  it('refuses a copy whose own key the selected workspace blocks', async () => {
    const result = await customizePlugin(
      db,
      workspaceUse({ blockedPlugins: ['research-pack-custom'] }),
      { pluginId: 'research-pack' },
    );

    expect(result).toMatchObject({ status: 'not-permitted' });
    expect(mocks.storeOwnedPluginSource).not.toHaveBeenCalled();
  });

  it('copies only the permitted plugin skills of an installed plugin', async () => {
    const result = await customizePlugin(db, workspaceUse({}), { pluginId: 'research-pack' });

    expect(result).toMatchObject({ status: 'created', entryId: 'entry-1' });
    expect(mocks.listManagedPluginSkillsWithFiles).toHaveBeenCalledWith(
      new Set(['research-pack']),
      'research-pack',
    );
    expect(mocks.storeOwnedPluginSource).toHaveBeenCalledWith(
      db,
      'user-1',
      expect.objectContaining({
        plugins: [expect.objectContaining({ key: 'research-pack-custom' })],
      }),
    );
  });
});

describe('customizePlugin for a directory plugin', () => {
  it('refuses a plugin requested by a slug whose id the selected workspace blocks', async () => {
    mocks.getPluginRegistryEntry.mockResolvedValue(null);
    mocks.findPluginDirectoryRecord.mockResolvedValue({
      id: 'new-name',
      slug: 'old-name',
      name: 'Renamed',
      description: '',
    });

    const result = await customizePlugin(db, workspaceUse({ blockedPlugins: ['new-name'] }), {
      pluginId: 'old-name',
    });

    expect(result).toMatchObject({ status: 'not-permitted' });
    expect(mocks.listInstalledPluginSkillsWithFiles).not.toHaveBeenCalled();
    expect(mocks.storeOwnedPluginSource).not.toHaveBeenCalled();
  });
});
