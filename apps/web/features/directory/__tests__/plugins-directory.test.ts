import type {
  PluginMarketplaceEntry,
  PluginMarketplaceInstallation,
  PluginMarketplaceSourceSummary,
} from '@agiworkforce/cloud-contracts';
import type { PluginRegistryEntry } from '@agiworkforce/types';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PluginDirectoryEntry } from '@/features/plugins/server/directory/types';

import {
  DEFAULT_PLUGIN_QUERY,
  EMPTY_INSTALL_STATE,
  EMPTY_USER_MARKETPLACES,
  fetchPluginDirectoryEntry,
  fetchPluginInstallState,
  installPlugin,
  marketplaceRequest,
  pluginDirectoryHref,
  toDirectoryShape,
  toPluginDetail,
  toPluginEntry,
  pluginManageTarget,
  toPluginManageRows,
  toPluginRequest,
  toPluginSection,
  toUserMarketplaceDetail,
  toUserMarketplaceEntry,
  pluginConnectorRows,
  pluginSourceChips,
  uninstallPlugin,
  withInstallBlock,
  type PluginInstallState,
} from '../services/plugins-directory';

afterEach(() => {
  vi.unstubAllGlobals();
});

const COMMAND = 'claude plugin install frontend-design@claude-plugins-official';
const STATS = {
  totalPlugins: 345,
  verified: 319,
  bySource: { builtin: 8, partner: 23, marketplace: 314 },
  byWorksWith: { 'claude-code': 314, cowork: 32, web: 60 },
  byCategory: { development: 120, productivity: 40 },
};

function directoryEntry(patch: Partial<PluginDirectoryEntry> = {}): PluginDirectoryEntry {
  return {
    id: 'frontend-design',
    slug: 'frontend-design',
    name: 'Frontend Design',
    version: '0.0.0+sha.85cce03',
    description: 'Create distinctive frontend interfaces.',
    category: 'development',
    publisher: { id: 'anthropic', name: 'Anthropic', kind: 'third-party', url: null },
    source: 'marketplace',
    status: 'published',
    webInstallable: true,
    declaredSkills: ['frontend-design'],
    requiredConnectors: [],
    capabilities: [],
    permissions: [],
    examplePrompts: ['Design a pricing page'],
    versions: [],
    distribution: null,
    integrity: { sha256: null, signature: null, signatureAlgorithm: null },
    homepageUrl: 'https://example.invalid/frontend-design',
    installCount: 1_134_112,
    createdAt: '2026-09-06T06:28:22.443Z',
    updatedAt: '2026-09-06T06:34:14.238Z',
    sourceFacet: 'marketplace',
    verified: true,
    installs: 1_134_112,
    worksWith: ['claude-code', 'web'],
    repositoryUrl: 'https://github.com/example/plugins',
    marketplace: {
      name: 'example-marketplace',
      repositoryUrl: 'https://github.com/example/marketplace',
      manifestUrl: null,
      contentHash: null,
    },
    installCommand: COMMAND,
    runtime: {
      webInstallable: true,
      inspected: true,
      components: {
        skills: ['frontend-design'],
        skillPaths: ['skills/frontend-design/SKILL.md'],
        commands: 0,
        agents: 0,
        hooks: false,
        mcpServers: [],
        lspServers: [],
      },
      note: null,
    },
    sourceLocation: null,
    ...patch,
  } as PluginDirectoryEntry;
}

function builtinEntry(patch: Partial<PluginDirectoryEntry> = {}): PluginDirectoryEntry {
  return directoryEntry({
    id: 'data-pack',
    slug: 'data-pack',
    name: 'Data Pack',
    publisher: { id: 'agi', name: 'AGI', kind: 'first-party', url: null },
    source: 'builtin',
    sourceFacet: 'builtin',
    installs: 0,
    installCount: 0,
    worksWith: [],
    repositoryUrl: null,
    marketplace: null,
    installCommand: null,
    ...patch,
  });
}

function partnerEntry(patch: Partial<PluginDirectoryEntry> = {}): PluginDirectoryEntry {
  return directoryEntry({
    id: 'bio-research',
    slug: 'bio-research',
    name: 'Bio Research',
    publisher: { id: 'claude-directory', name: 'Directory listing', kind: 'partner', url: null },
    source: 'marketplace',
    sourceFacet: 'partner',
    webInstallable: false,
    installs: null,
    installCount: undefined,
    worksWith: ['cowork'],
    repositoryUrl: null,
    marketplace: null,
    installCommand: null,
    runtime: {
      webInstallable: false,
      inspected: false,
      components: {
        skills: [],
        skillPaths: [],
        commands: 0,
        agents: [],
        hooks: false,
        mcpServers: [],
        lspServers: [],
      },
      note: 'This plugin is listed for Cowork only.',
    },
    ...patch,
  });
}

function installation(
  patch: Partial<PluginMarketplaceInstallation> = {},
): PluginMarketplaceInstallation {
  return {
    id: 'inst-1',
    entryId: 'entry-1',
    sourceId: 'source-1',
    pluginKey: 'frontend-design',
    installedVersion: '0.0.0+sha.85cce03',
    enabled: true,
    enabledSkills: ['frontend-design'],
    customExamplePrompts: null,
    installedAt: '2026-09-06T00:00:00.000Z',
    updatedAt: '2026-09-06T00:00:00.000Z',
    ...patch,
  };
}

function installs(patch: Partial<PluginInstallState> = {}): PluginInstallState {
  return { ...EMPTY_INSTALL_STATE, ...patch };
}

function installedByKey(...keys: string[]): PluginInstallState {
  return installs({
    byPluginKey: new Map(keys.map((key) => [key, installation({ pluginKey: key })])),
  });
}

function userSource(): PluginMarketplaceSourceSummary {
  return {
    id: 'source-9',
    name: 'Team marketplace',
    kind: 'repository',
    repositoryUrl: 'https://github.com/example/team-plugins',
    ref: null,
    status: 'active',
    lastError: null,
    contentHash: 'abc',
    entryCount: 1,
    lastSyncedAt: null,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
  };
}

function userEntry(): PluginMarketplaceEntry {
  return {
    id: 'entry-9',
    sourceId: 'source-9',
    pluginKey: 'reviewer',
    name: 'Reviewer',
    description: 'Reviews pull requests',
    version: '0.1.0',
    declaredSkills: ['reviewer'],
    requiredConnectors: [],
    agents: ['reviewer-agent'],
    examplePrompts: ['Review this branch'],
    permissions: [],
    contentHash: 'abc',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
  };
}

function section(patch: Partial<Parameters<typeof toPluginSection>[0]> = {}) {
  return toPluginSection({
    query: DEFAULT_PLUGIN_QUERY,
    builtin: [builtinEntry()],
    partner: [partnerEntry()],
    marketplace: { entries: [directoryEntry()], total: 314, nextCursor: '100' },
    stats: STATS,
    user: EMPTY_USER_MARKETPLACES,
    installs: EMPTY_INSTALL_STATE,
    ...patch,
  });
}

describe('toPluginRequest and pluginDirectoryHref', () => {
  it('maps the facet tab, the works-with filter, the sort and the cursor onto the api', () => {
    const request = toPluginRequest(
      {
        ...DEFAULT_PLUGIN_QUERY,
        search: ' front ',
        sourceId: 'marketplace',
        selection: { 'works-with': ['web'] },
        sort: 'name',
      },
      '100',
    );
    expect(request).toEqual({
      search: 'front',
      source: 'marketplace',
      worksWith: 'web',
      category: null,
      publisher: null,
      sort: 'name',
      cursor: '100',
    });
    expect(pluginDirectoryHref(request)).toBe(
      '/api/plugins?search=front&source=marketplace&worksWith=web&sort=name&limit=100&cursor=100',
    );
  });

  it('defaults to the name sort and treats a user marketplace id as no facet', () => {
    const request = toPluginRequest({ ...DEFAULT_PLUGIN_QUERY, sourceId: 'source-9' });
    expect(request.source).toBeNull();
    expect(pluginDirectoryHref(request)).toBe('/api/plugins?sort=name&limit=100');
  });

  it('always asks the server for the marketplace facet when the view is grouped', () => {
    expect(pluginDirectoryHref(marketplaceRequest(DEFAULT_PLUGIN_QUERY, '100'))).toBe(
      '/api/plugins?source=marketplace&sort=name&limit=100&cursor=100',
    );
    expect(marketplaceRequest({ ...DEFAULT_PLUGIN_QUERY, sourceId: 'builtin' }).source).toBe(
      'builtin',
    );
  });
});

describe('toPluginEntry', () => {
  it('carries the catalogue install count only when one is recorded', () => {
    expect(
      toPluginEntry(directoryEntry({ installs: 1_800_000 }), EMPTY_INSTALL_STATE).installs,
    ).toBe(1_800_000);
    expect(
      toPluginEntry(directoryEntry({ installs: null }), EMPTY_INSTALL_STATE).installs,
    ).toBeUndefined();
    expect(
      toPluginEntry(directoryEntry({ installs: 0 }), EMPTY_INSTALL_STATE).installs,
    ).toBeUndefined();
  });

  it('carries the publisher, the verified glyph and the works-with facet', () => {
    const entry = toPluginEntry(directoryEntry(), EMPTY_INSTALL_STATE);
    expect(entry).toMatchObject({
      id: 'frontend-design',
      publisher: 'Anthropic',
      badges: ['verified'],
      sourceId: 'marketplace',
      groupId: 'marketplace',
      installed: false,
      installable: true,
      statusLabel: 'Install',
      facets: { 'works-with': ['claude-code', 'web'] },
    });
  });

  it('omits the count when the directory has none and names the desktop state', () => {
    const entry = toPluginEntry(partnerEntry(), EMPTY_INSTALL_STATE);
    expect('installCount' in entry).toBe(false);
    expect(entry).toMatchObject({ installable: false, statusLabel: 'Desktop and CLI' });
  });

  it('says Coming later for an unpublished built-in pack', () => {
    const entry = toPluginEntry(builtinEntry({ status: 'preview' }), EMPTY_INSTALL_STATE);
    expect(entry.statusLabel).toBe('Coming later');
  });

  it('keys installed state by plugin key for directory entries and by id for built-ins', () => {
    expect(toPluginEntry(directoryEntry(), installedByKey('frontend-design'))).toMatchObject({
      installed: true,
      statusLabel: 'Installed',
    });
    expect(
      toPluginEntry(builtinEntry(), installs({ builtinIds: new Map([['data-pack', true]]) }))
        .installed,
    ).toBe(true);
    expect(toPluginEntry(builtinEntry(), installedByKey('data-pack')).installed).toBe(false);
  });
});

describe('toPluginDetail', () => {
  it('maps components, links, the command and works-with labels', () => {
    const detail = toPluginDetail(
      directoryEntry({
        runtime: {
          webInstallable: true,
          inspected: true,
          components: {
            skills: ['frontend-design'],
            skillPaths: [],
            commands: 2,
            commandPaths: ['commands/income-statement.md', 'plugin/commands/close/accruals.md'],
            agents: ['reviewer'],
            hooks: true,
            mcpServers: [{ name: 'github', transport: 'http' }],
            lspServers: ['tsserver'],
          },
          note: null,
        },
      }),
      EMPTY_INSTALL_STATE,
    );
    expect(detail).toMatchObject({
      kind: 'plugin',
      verified: true,
      components: {
        skills: ['frontend-design'],
        commands: 2,
        commandNames: ['income-statement', 'close:accruals'],
        agents: 1,
        agentNames: ['reviewer'],
        hooks: true,
        mcpServers: [{ name: 'github', transport: 'http' }],
        lspServers: ['tsserver'],
      },
      installCommand: COMMAND,
      homepageUrl: 'https://example.invalid/frontend-design',
      repositoryUrl: 'https://github.com/example/plugins',
      marketplaceName: 'example-marketplace',
      marketplaceUrl: 'https://github.com/example/marketplace',
      worksWith: ['Web', 'CLI'],
      installable: true,
    });
    expect(detail.availabilityNote).toBeUndefined();
  });

  it('carries the runtime note and the desktop state for a plugin the web cannot install', () => {
    const detail = toPluginDetail(partnerEntry(), EMPTY_INSTALL_STATE);
    expect(detail).toMatchObject({
      installable: false,
      availabilityNote: 'Desktop and CLI',
      runtimeNote: 'This plugin is listed for Cowork only.',
      worksWith: ['Cowork'],
    });
  });
});

describe('toDirectoryShape', () => {
  it('lifts a registry entry into the directory shape without inventing counts', () => {
    const registry = {
      id: 'calendar-assistant',
      name: 'Calendar Assistant',
      version: '1.2.0',
      description: 'Scheduling',
      category: 'Productivity',
      publisher: { id: 'agi', name: 'AGI', kind: 'first-party', url: null },
      source: 'builtin',
      status: 'preview',
      webInstallable: false,
      declaredSkills: ['Scheduler'],
      requiredConnectors: [],
      capabilities: [],
      permissions: [],
      examplePrompts: [],
      versions: [],
      distribution: null,
      integrity: { sha256: null, signature: null, signatureAlgorithm: null },
      homepageUrl: null,
      createdAt: '2026-09-03T00:00:00.000Z',
      updatedAt: '2026-09-03T00:00:00.000Z',
    } as PluginRegistryEntry;
    const shaped = toDirectoryShape(registry);
    expect(shaped).toMatchObject({
      sourceFacet: 'builtin',
      verified: true,
      installs: null,
      installCommand: null,
      runtime: { webInstallable: false, components: { skills: ['Scheduler'] } },
    });
    const already = directoryEntry();
    expect(toDirectoryShape(already)).toBe(already);
  });
});

describe('toPluginSection', () => {
  it('groups built-in packs, partners and the marketplace page in that order', () => {
    const result = section();
    expect(result.groups?.map((group) => group.id)).toEqual(['builtin', 'partner', 'marketplace']);
    expect(result.entries.map((entry) => [entry.id, entry.groupId])).toEqual([
      ['data-pack', 'builtin'],
      ['bio-research', 'partner'],
      ['frontend-design', 'marketplace'],
    ]);
    expect(result).toMatchObject({
      remote: true,
      total: 316,
      hasMore: true,
      countLabel: '345 plugins',
    });
    expect(result.sources?.map((chip) => chip.id)).toEqual([
      'all',
      'builtin',
      'partner',
      'marketplace',
    ]);
    expect(result.filterGroups?.[0]).toMatchObject({
      id: 'works-with',
      exclusive: true,
      options: [
        { value: 'web', label: 'Web' },
        { value: 'claude-code', label: 'CLI' },
        { value: 'cowork', label: 'Cowork' },
      ],
    });
    expect(result.sortOptions).toEqual(['name']);
  });

  it('marks the most-installed verified plugins popular on the unfiltered all tab only', () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      directoryEntry({
        id: `plugin-${index}`,
        slug: `plugin-${index}`,
        name: `Plugin ${index}`,
        installs: (index + 1) * 100,
      }),
    );
    const unverified = directoryEntry({
      id: 'unverified',
      slug: 'unverified',
      name: 'Unverified',
      verified: false,
      installs: 1_000_000,
    });
    const result = section({
      marketplace: { entries: [...many, unverified], total: 9, nextCursor: null },
      installs: installedByKey('plugin-7'),
    });
    const popular = result.entries
      .filter((entry) => entry.popular === true)
      .map((entry) => entry.id);
    expect(popular).toEqual([
      'plugin-1',
      'plugin-2',
      'plugin-3',
      'plugin-4',
      'plugin-5',
      'plugin-6',
    ]);

    const searched = section({
      query: { ...DEFAULT_PLUGIN_QUERY, search: 'plugin' },
      marketplace: { entries: many, total: 8, nextCursor: null },
    });
    expect(searched.entries.some((entry) => entry.popular === true)).toBe(false);
    const facet = section({
      query: { ...DEFAULT_PLUGIN_QUERY, sourceId: 'marketplace' },
      marketplace: { entries: many, total: 8, nextCursor: null },
    });
    expect(facet.entries.some((entry) => entry.popular === true)).toBe(false);
  });

  it('marks nothing popular when no plugin reports an install count', () => {
    const result = section({
      marketplace: {
        entries: [directoryEntry({ installs: null, installCount: undefined })],
        total: 1,
        nextCursor: null,
      },
    });
    expect(result.entries.some((entry) => entry.popular === true)).toBe(false);
  });

  it('narrows the local groups by search and works-with while the marketplace page stays as served', () => {
    const searched = section({ query: { ...DEFAULT_PLUGIN_QUERY, search: 'data' } });
    expect(searched.entries.map((entry) => entry.id)).toEqual(['data-pack', 'frontend-design']);
    const web = section({
      query: { ...DEFAULT_PLUGIN_QUERY, selection: { 'works-with': ['web'] } },
    });
    expect(web.entries.map((entry) => entry.id)).toEqual(['frontend-design']);
  });

  it('shows one facet with its heading and count and no groups', () => {
    const result = section({ query: { ...DEFAULT_PLUGIN_QUERY, sourceId: 'builtin' } });
    expect(result.groups).toBeUndefined();
    expect(result.catalogHeading).toBe('Built-in packs');
    expect(result.countLabel).toBe('8 plugins');
    expect(result.entries.map((entry) => entry.id)).toEqual(['data-pack']);
    expect(result).toMatchObject({ total: 1, hasMore: false });
    const marketplace = section({
      query: { ...DEFAULT_PLUGIN_QUERY, sourceId: 'marketplace' },
    });
    expect(marketplace).toMatchObject({
      catalogHeading: 'Marketplace plugins',
      countLabel: '314 plugins',
      total: 314,
      hasMore: true,
    });
  });

  it('appends synced marketplaces as a trailing group and lists one on its own tab', () => {
    const user = { sources: [userSource()], entries: [userEntry()] };
    const all = section({ user });
    expect(all.groups?.map((group) => group.id)).toContain('user-marketplaces');
    expect(all.entries.at(-1)).toMatchObject({
      id: 'entry-9',
      publisher: 'Team marketplace',
      groupId: 'user-marketplaces',
    });
    expect(all.sources?.at(-1)).toMatchObject({ id: 'source-9', label: 'Team marketplace' });
    const own = section({ user, query: { ...DEFAULT_PLUGIN_QUERY, sourceId: 'source-9' } });
    expect(own.entries.map((entry) => entry.id)).toEqual(['entry-9']);
    expect(own).toMatchObject({ catalogHeading: 'Team marketplace', countLabel: '1 plugins' });
  });

  it('sorts the local groups by name when asked', () => {
    const result = section({
      builtin: [
        builtinEntry({ id: 'zeta', name: 'Zeta' }),
        builtinEntry({ id: 'alpha', name: 'Alpha' }),
      ],
      query: { ...DEFAULT_PLUGIN_QUERY, sort: 'name' },
    });
    expect(result.entries.slice(0, 2).map((entry) => entry.id)).toEqual(['alpha', 'zeta']);
  });
});

describe('withInstallBlock', () => {
  it('turns a refused install into a desktop entry carrying the sentence and the command', () => {
    const blocked = withInstallBlock(directoryEntry(), 'Runs hooks the web cannot execute.', null);
    expect(blocked.webInstallable).toBe(false);
    expect(blocked.runtime).toMatchObject({
      webInstallable: false,
      note: 'Runs hooks the web cannot execute.',
    });
    expect(blocked.installCommand).toBe(COMMAND);
  });
});

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: () => Promise.resolve(body) };
}

describe('fetchPluginInstallState', () => {
  it('reads both installation lists', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        Promise.resolve(
          input === '/api/plugins/installations'
            ? jsonResponse({ installations: [{ pluginId: 'data-pack', enabled: true }] })
            : jsonResponse({ installations: [installation()] }),
        ),
      ),
    );
    const state = await fetchPluginInstallState();
    expect(state.builtinIds).toEqual(new Map([['data-pack', true]]));
    expect(state.byPluginKey.get('frontend-design')?.id).toBe('inst-1');
    expect(state.byEntryId.get('entry-1')?.id).toBe('inst-1');
    expect(state.readFailed).toBe(false);
  });

  it('reports a refused marketplace read as a failed read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        Promise.resolve(
          input === '/api/plugins/installations'
            ? jsonResponse({ installations: [] })
            : jsonResponse(
                {
                  error: {
                    code: 'SERVICE_UNAVAILABLE',
                    message: 'The marketplace could not be read',
                  },
                },
                503,
              ),
        ),
      ),
    );
    const state = await fetchPluginInstallState();
    expect(state.byPluginKey.size).toBe(0);
    expect(state.readFailed).toBe(true);
  });

  it('survives a refused connection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection refused')));
    const state = await fetchPluginInstallState();
    expect(state).toMatchObject({ readFailed: true });
    expect(state.builtinIds.size).toBe(0);
  });
});

describe('fetchPluginDirectoryEntry', () => {
  it('reads a directory entry and returns null when missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        Promise.resolve(
          input === '/api/plugins/frontend-design'
            ? jsonResponse({ entry: directoryEntry(), manifest: null })
            : jsonResponse({ error: { code: 'NOT_FOUND' } }, 404),
        ),
      ),
    );
    expect((await fetchPluginDirectoryEntry('frontend-design'))?.id).toBe('frontend-design');
    expect(await fetchPluginDirectoryEntry('missing')).toBeNull();
  });
});

describe('installPlugin', () => {
  it('posts the plugin id to the marketplace installations route for directory entries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ installation: installation() }, 201));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      installPlugin({ kind: 'directory', pluginId: 'frontend-design' }, 'token'),
    ).resolves.toEqual({ status: 'installed', dependencies: [], connectors: null });
    expect(fetchMock).toHaveBeenCalledWith('/api/plugins/marketplace-installations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': 'token' },
      body: JSON.stringify({ pluginId: 'frontend-design' }),
    });
  });

  it('routes built-in packs and synced marketplace entries to their own bodies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 201));
    vi.stubGlobal('fetch', fetchMock);
    await installPlugin({ kind: 'builtin', pluginId: 'data-pack' }, 'token');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/plugins/installations');
    await installPlugin({ kind: 'user', entryId: 'entry-9' }, 'token');
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ entryId: 'entry-9' }));
  });

  it('reports a blocked install as an outcome, not an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: 'PLUGIN_NOT_INSTALLABLE',
              message: 'Runs hooks the web cannot execute.',
              installCommand: COMMAND,
            },
          },
          409,
        ),
      ),
    );
    await expect(
      installPlugin({ kind: 'directory', pluginId: 'frontend-design' }, 'token'),
    ).resolves.toEqual({
      status: 'blocked',
      message: 'Runs hooks the web cannot execute.',
      installCommand: COMMAND,
    });
  });

  it('throws the server sentence for a documented refusal and the fallback otherwise', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            {
              error: { code: 'PLUGIN_SOURCE_UNAVAILABLE', message: 'Skills could not be fetched.' },
            },
            502,
          ),
        )
        .mockResolvedValueOnce(jsonResponse({ error: { message: 'stack trace' } }, 500)),
    );
    await expect(
      installPlugin({ kind: 'directory', pluginId: 'frontend-design' }, 'token'),
    ).rejects.toThrow('Skills could not be fetched.');
    await expect(
      installPlugin({ kind: 'directory', pluginId: 'frontend-design' }, 'token'),
    ).rejects.toThrow('Could not install this plugin. Try again.');
  });
});

describe('uninstallPlugin', () => {
  it('deletes by installation id for directory plugins and by plugin id for built-ins', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      uninstallPlugin({ kind: 'installation', installationId: 'inst-1' }, 'token'),
    ).resolves.toEqual({ status: 'removed' });
    expect(fetchMock).toHaveBeenCalledWith('/api/plugins/marketplace-installations/inst-1', {
      method: 'DELETE',
      headers: { 'x-csrf-token': 'token' },
    });
    await uninstallPlugin({ kind: 'builtin', pluginId: 'data-pack' }, 'token');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/plugins/installations/data-pack', {
      method: 'DELETE',
      headers: { 'x-csrf-token': 'token' },
    });
  });

  it('throws the fallback sentence when the uninstall is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, 404)));
    await expect(
      uninstallPlugin({ kind: 'installation', installationId: 'missing' }, 'token'),
    ).rejects.toThrow('Could not uninstall this plugin. Try again.');
  });
});

describe('the installed table rows', () => {
  const manageInput = (patch: Record<string, unknown> = {}) => ({
    builtin: [builtinEntry()],
    partner: [partnerEntry()],
    marketplace: [directoryEntry()],
    details: [],
    user: EMPTY_USER_MARKETPLACES,
    installs: EMPTY_INSTALL_STATE,
    ...patch,
  });

  it('is empty when nothing is installed', () => {
    expect(toPluginManageRows(manageInput())).toEqual([]);
  });

  it('reads the author, skill count and install date of a built-in pack', () => {
    const rows = toPluginManageRows(
      manageInput({
        installs: installs({
          builtin: [
            {
              pluginId: 'data-pack',
              installedVersion: '1.0.0',
              enabled: true,
              installedAt: '2026-09-01T00:00:00.000Z',
              updatedAt: '2026-09-04T00:00:00.000Z',
            },
          ],
          builtinIds: new Map([['data-pack', true]]),
        }),
      }),
    );
    expect(rows).toEqual([
      {
        id: 'data-pack',
        name: 'Data Pack',
        author: 'AGI',
        skillCount: 1,
        updatedAt: '2026-09-04T00:00:00.000Z',
        enabled: true,
      },
    ]);
  });

  it('reads a marketplace install from the directory record', () => {
    const rows = toPluginManageRows(manageInput({ installs: installedByKey('frontend-design') }));
    expect(rows).toEqual([
      {
        id: 'frontend-design',
        name: 'Frontend Design',
        author: 'Anthropic',
        skillCount: 1,
        updatedAt: '2026-09-06T00:00:00.000Z',
        enabled: true,
      },
    ]);
  });

  it('falls back to the user marketplace entry when no directory record matches', () => {
    const rows = toPluginManageRows(
      manageInput({
        marketplace: [],
        user: { sources: [userSource()], entries: [userEntry()] },
        installs: installs({
          byPluginKey: new Map([
            ['reviewer', installation({ pluginKey: 'reviewer', entryId: 'entry-9' })],
          ]),
        }),
      }),
    );
    expect(rows).toEqual([
      {
        id: 'entry-9',
        name: 'Reviewer',
        author: 'Team marketplace',
        skillCount: 1,
        updatedAt: '2026-09-06T00:00:00.000Z',
        enabled: true,
      },
    ]);
  });

  it('lists one row per plugin, sorted by name', () => {
    const rows = toPluginManageRows(
      manageInput({
        installs: installs({
          builtin: [
            {
              pluginId: 'data-pack',
              installedVersion: '1.0.0',
              enabled: true,
              installedAt: '2026-09-01T00:00:00.000Z',
              updatedAt: '2026-09-01T00:00:00.000Z',
            },
          ],
          builtinIds: new Map([['data-pack', true]]),
          byPluginKey: new Map([['frontend-design', installation()]]),
          byEntryId: new Map([['entry-1', installation()]]),
        }),
      }),
    );
    expect(rows.map((row) => row.id)).toEqual(['data-pack', 'frontend-design']);
  });

  it('carries each installation enable position and the target that changes it', () => {
    const input = manageInput({
      installs: installs({
        builtin: [
          {
            pluginId: 'data-pack',
            installedVersion: '1.0.0',
            enabled: false,
            installedAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          },
        ],
        builtinIds: new Map([['data-pack', false]]),
        byPluginKey: new Map([['frontend-design', installation({ id: 'inst-7' })]]),
      }),
    });
    expect(toPluginManageRows(input).map(({ id, enabled }) => ({ id, enabled }))).toEqual([
      { id: 'data-pack', enabled: false },
      { id: 'frontend-design', enabled: true },
    ]);
    expect(pluginManageTarget(input, 'data-pack')).toEqual({
      kind: 'builtin',
      pluginId: 'data-pack',
    });
    expect(pluginManageTarget(input, 'frontend-design')).toEqual({
      kind: 'marketplace',
      installationId: 'inst-7',
    });
    expect(pluginManageTarget(input, 'not-installed')).toBeNull();
  });
});

describe('a source the account supplied is read honestly by every consumer', () => {
  function uploadedSource(): PluginMarketplaceSourceSummary {
    return {
      ...userSource(),
      id: 'source-upload',
      name: 'release-notes-pack',
      kind: 'upload',
      repositoryUrl: null,
    };
  }

  function uploadedEntry(): PluginMarketplaceEntry {
    return {
      id: 'entry-upload',
      sourceId: 'source-upload',
      pluginKey: 'release-notes-pack',
      name: 'release-notes-pack',
      description: 'Turns a changelog into release notes',
      version: '1.2.0',
      declaredSkills: ['draft-release-notes'],
      requiredConnectors: [],
      agents: [],
      examplePrompts: [],
      permissions: [],
      contentHash: 'c'.repeat(64),
      createdAt: '2026-09-07T00:00:00.000Z',
      updatedAt: '2026-09-07T00:00:00.000Z',
    };
  }

  it('offers no refresh on its filter chip, and still offers remove', () => {
    const chips = pluginSourceChips([userSource(), uploadedSource()]);
    const repository = chips.find((chip) => chip.id === 'source-9');
    const uploaded = chips.find((chip) => chip.id === 'source-upload');
    expect(repository).toMatchObject({ removable: true, refreshable: true });
    expect(uploaded).toMatchObject({ removable: true, refreshable: false });
  });

  it('offers delete only on the account’s own plugins, and names what a source holds', () => {
    expect(toUserMarketplaceDetail(uploadedEntry(), uploadedSource(), installs()).deletable).toBe(
      true,
    );
    expect(
      toUserMarketplaceDetail(
        { ...uploadedEntry(), sourceId: 'source-9' },
        userSource(),
        installs(),
      ).deletable,
    ).toBeUndefined();
    const entry = uploadedEntry();
    const chip = pluginSourceChips([uploadedSource()], [entry]).find(
      (candidate) => candidate.id === 'source-upload',
    );
    expect(chip?.pluginNames).toEqual([entry.name]);
  });

  it('shows no repository link on its detail', () => {
    const detail = toUserMarketplaceDetail(uploadedEntry(), uploadedSource(), installs());
    expect(detail.repositoryUrl).toBeNull();
    expect(detail.sourceUrl).toBeNull();
    expect(detail.sourceLabel).toBe('release-notes-pack');
  });

  it('still links the detail of a repository-backed source', () => {
    const detail = toUserMarketplaceDetail(
      { ...uploadedEntry(), sourceId: 'source-9' },
      userSource(),
      installs(),
    );
    expect(detail.repositoryUrl).toBe('https://github.com/example/team-plugins');
    expect(detail.sourceUrl).toBe('https://github.com/example/team-plugins');
  });

  it('names it as the author on the installed table', () => {
    const rows = toPluginManageRows({
      builtin: [],
      partner: [],
      marketplace: [],
      details: [],
      user: { sources: [uploadedSource()], entries: [uploadedEntry()] },
      installs: installs({
        byPluginKey: new Map([
          [
            'release-notes-pack',
            installation({ pluginKey: 'release-notes-pack', entryId: 'entry-upload' }),
          ],
        ]),
      }),
    });
    expect(rows).toEqual([
      {
        id: 'entry-upload',
        name: 'release-notes-pack',
        author: 'release-notes-pack',
        skillCount: 1,
        updatedAt: expect.any(String),
        enabled: true,
      },
    ]);
  });
});

describe('a plugin the account added itself is marked as not reviewed', () => {
  function entry(): PluginMarketplaceEntry {
    return {
      id: 'entry-own',
      sourceId: 'source-own',
      pluginKey: 'fixture-own',
      name: 'fixture-own',
      description: 'A plugin from the account',
      version: '1.0.0',
      declaredSkills: [],
      requiredConnectors: [],
      agents: [],
      examplePrompts: [],
      permissions: ['Reads files'],
      contentHash: 'd'.repeat(64),
      createdAt: '2026-09-07T00:00:00.000Z',
      updatedAt: '2026-09-07T00:00:00.000Z',
    };
  }

  it('badges and warns before installing one from a repository or an upload', () => {
    for (const kind of ['repository', 'upload'] as const) {
      const source = { ...userSource(), id: 'source-own', kind };
      const card = toUserMarketplaceEntry(entry(), source, installs());
      expect(card.badges).toEqual(['unreviewed']);
      expect(card.installNotice).toMatch(/^Only add skills and plugins you trust\./);
      expect(card.installNotice).toContain('Reads files');
      expect(toUserMarketplaceDetail(entry(), source, installs()).unreviewed).toBe(true);
    }
  });

  it('leaves a plugin the account wrote in the app unmarked', () => {
    const source = { ...userSource(), id: 'source-own', kind: 'authored' as const };
    const card = toUserMarketplaceEntry(entry(), source, installs());
    expect(card.badges).toBeUndefined();
    expect(card.installNotice).not.toContain('sources you trust');
    expect(toUserMarketplaceDetail(entry(), source, installs()).unreviewed).toBeUndefined();
  });
});

describe('pluginConnectorRows', () => {
  const account = {
    connected: new Set(['gmail', 'drive']),
    added: new Set(['drive', 'calendar']),
    nameOf: (id: string) => ({ gmail: 'Gmail', drive: 'Google Drive' })[id],
  };

  it('reads each directory connector as connected, added but not signed in, or not added', () => {
    expect(
      pluginConnectorRows(['gmail', 'drive', 'calendar', 'slack'], [], false, account),
    ).toEqual([
      { id: 'gmail', name: 'Gmail', connected: true, status: 'connected' },
      { id: 'drive', name: 'Google Drive', connected: false, status: 'not-connected' },
      { id: 'calendar', name: 'calendar', connected: false, status: 'not-connected' },
      { id: 'slack', name: 'slack', connected: false, status: 'not-added' },
    ]);
  });

  it('shows why a connector cannot be connected here instead of a status that offers Connect', () => {
    const blocked = { ...account, blockedLabelOf: (id: string) => ({ slack: 'Needs setup' })[id] };
    expect(pluginConnectorRows(['gmail', 'slack'], [], false, blocked)).toEqual([
      { id: 'gmail', name: 'Gmail', connected: true, status: 'connected' },
      {
        id: 'slack',
        name: 'slack',
        connected: false,
        status: 'not-added',
        lockedLabel: 'Needs setup',
      },
    ]);
  });

  it('keeps a working connection manageable when this deployment can no longer connect it', () => {
    const blocked = { ...account, blockedLabelOf: () => 'Needs setup' };
    expect(pluginConnectorRows(['gmail'], [], false, blocked)).toEqual([
      { id: 'gmail', name: 'Gmail', connected: true, status: 'connected' },
    ]);
  });

  it('calls a bundled server Not added before install and claims nothing it cannot see after', () => {
    const servers = [{ name: 'docs', transport: 'http' }];
    expect(pluginConnectorRows([], servers, false, account)).toEqual([
      { id: 'bundled:docs', name: 'docs', connected: false, bundled: true, status: 'not-added' },
    ]);
    expect(pluginConnectorRows([], servers, true, account)).toEqual([
      { id: 'bundled:docs', name: 'docs', connected: false, bundled: true },
    ]);
  });
});
