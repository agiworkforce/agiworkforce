import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  authUserMock,
  csrfMock,
  rateLimitMock,
  getNeonDbMock,
  userScopedDbMock,
  installMarketplaceEntryMock,
  installMarketplaceEntryPluginMock,
  removePluginConnectorsMock,
  listMarketplaceInstallationsMock,
  setMarketplaceInstallationEnabledMock,
  getMarketplaceInstallationSettingsMock,
  updateMarketplaceInstallationSettingsMock,
  installDirectoryPluginMock,
  uninstallDirectoryInstallationMock,
  recordWorkspaceAuditEventMock,
  pluginPolicyMock,
  findPluginDirectoryRecordMock,
  marketplaceEntryMock,
  listMarketplaceDependentsMock,
  listUnmetMarketplaceDependenciesMock,
  getMarketplaceInstallationMock,
  setPluginConnectorsEnabledMock,
} = vi.hoisted(() => ({
  listUnmetMarketplaceDependenciesMock: vi.fn(),
  setPluginConnectorsEnabledMock: vi.fn(),
  listMarketplaceDependentsMock: vi.fn(),
  getMarketplaceInstallationMock: vi.fn(),
  pluginPolicyMock: vi.fn(),
  findPluginDirectoryRecordMock: vi.fn(),
  marketplaceEntryMock: vi.fn(),
  authUserMock: vi.fn(),
  csrfMock: vi.fn(),
  rateLimitMock: vi.fn(),
  getNeonDbMock: vi.fn(),
  userScopedDbMock: vi.fn(),
  installMarketplaceEntryMock: vi.fn(),
  installMarketplaceEntryPluginMock: vi.fn(),
  removePluginConnectorsMock: vi.fn(),
  listMarketplaceInstallationsMock: vi.fn(),
  setMarketplaceInstallationEnabledMock: vi.fn(),
  getMarketplaceInstallationSettingsMock: vi.fn(),
  updateMarketplaceInstallationSettingsMock: vi.fn(),
  installDirectoryPluginMock: vi.fn(),
  uninstallDirectoryInstallationMock: vi.fn(),
  recordWorkspaceAuditEventMock: vi.fn(),
}));

const featureGateMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
);
vi.mock('@/lib/managed-compute-gate', async () => ({
  ...(await vi.importActual<ManagedComputeGateModule>('@/lib/managed-compute-gate')),

  buildWorkspaceFeatureGateResponse: (...args: unknown[]) => featureGateMock(...args),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),
  getClerkAuthUser: authUserMock,
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: csrfMock,
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: rateLimitMock,
}));
vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),
  getNeonDb: getNeonDbMock,
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),
  getUserScopedDb: userScopedDbMock,
}));
vi.mock('@/lib/workspace-audit', () => ({
  recordWorkspaceAuditEvent: recordWorkspaceAuditEventMock,
}));
vi.mock('@/lib/services/plugin-marketplace-installation-service', () => ({
  installMarketplaceEntry: installMarketplaceEntryMock,
  installMarketplaceEntries: vi.fn(async () => new Map<string, string>()),
  listMarketplaceInstallations: listMarketplaceInstallationsMock,
  setMarketplaceInstallationEnabled: setMarketplaceInstallationEnabledMock,
  getMarketplaceInstallationSettings: getMarketplaceInstallationSettingsMock,
  updateMarketplaceInstallationSettings: updateMarketplaceInstallationSettingsMock,
  getMarketplaceInstallation: getMarketplaceInstallationMock,
}));
type DependentsModule = typeof import('@/features/plugins/server/directory/installed-dependents');
vi.mock('@/features/plugins/server/directory/installed-dependents', async (importOriginal) => ({
  ...(await importOriginal<DependentsModule>()),
  listMarketplaceDependents: listMarketplaceDependentsMock,
  listUnmetMarketplaceDependencies: listUnmetMarketplaceDependenciesMock,
}));
vi.mock('@/lib/services/plugin-marketplace-service', async () => ({
  ...(await vi.importActual<PluginMarketplaceServiceModule>(
    '@/lib/services/plugin-marketplace-service',
  )),

  getMarketplaceEntryForUser: marketplaceEntryMock,
  getMarketplaceSourceEntry: vi.fn(async () => null),
  assertMarketplaceEntryInstallable: vi.fn(async () => undefined),
  approveMarketplaceInstallationPermissions: vi.fn(async () => []),
}));
vi.mock('@/lib/services/connector-policy-gate', () => ({
  connectableConnectorIdsForUser: vi.fn(),
  evaluateConnectorAuthorizationStart: vi.fn(),
  evaluateConnectorPolicyForUser: vi.fn(),
  evaluatePluginPolicyForUser: pluginPolicyMock,
}));
vi.mock('@/features/plugins/server/directory/install', async () => ({
  ...(await vi.importActual<InstallModule>('@/features/plugins/server/directory/install')),

  installDirectoryPlugin: installDirectoryPluginMock,
  installMarketplaceEntryPlugin: installMarketplaceEntryPluginMock,
  uninstallDirectoryInstallation: uninstallDirectoryInstallationMock,
}));
vi.mock('@/features/plugins/server/directory/memory-cache', async () => ({
  ...(await vi.importActual<MemoryCacheModule>('@/features/plugins/server/directory/memory-cache')),

  findPluginDirectoryRecord: findPluginDirectoryRecordMock,
}));
vi.mock('@/lib/connectors/plugin-connectors', () => ({
  registerPluginConnectors: async () => ({ added: [], failed: [] }),
  removePluginConnectors: removePluginConnectorsMock,
  setPluginConnectorsEnabled: setPluginConnectorsEnabledMock,
}));

import { NextRequest } from 'next/server';
import { DELETE, PATCH } from '../[id]/route';
import { GET as getSettings, PATCH as patchSettings } from '../[id]/settings/route';
import { GET, POST } from '../route';
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type PluginMarketplaceServiceModule = typeof import('@/lib/services/plugin-marketplace-service');
type InstallModule = typeof import('@/features/plugins/server/directory/install');
type MemoryCacheModule = typeof import('@/features/plugins/server/directory/memory-cache');

const INSTALLATION_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';

const INSTALLATION = {
  id: INSTALLATION_ID,
  entryId: ENTRY_ID,
  sourceId: '11111111-1111-4111-8111-111111111111',
  pluginKey: 'acme-support-bundle',
  installedVersion: '1.0.0',
  enabled: true,
  enabledSkills: ['code-review'],
  customExamplePrompts: null,
  installedAt: '2026-09-03T00:00:00.000Z',
  updatedAt: '2026-09-03T00:00:00.000Z',
};

const SETTINGS = {
  pluginId: 'acme-support-bundle',
  enabledSkills: ['code-review'],
  examplePrompts: ['Summarize this ticket.'],
  connectors: [{ connectorId: 'github', connected: true }],
  agents: ['triage-agent'],
};

function get(path = '/api/plugins/marketplace-installations'): NextRequest {
  return new NextRequest(`https://agiworkforce.com${path}`, {
    headers: { origin: 'https://agiworkforce.com' },
  });
}

function post(path: string, body: unknown): NextRequest {
  return new NextRequest(`https://agiworkforce.com${path}`, {
    method: 'POST',
    headers: { origin: 'https://agiworkforce.com', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function patch(path: string, body: unknown): NextRequest {
  return new NextRequest(`https://agiworkforce.com${path}`, {
    method: 'PATCH',
    headers: { origin: 'https://agiworkforce.com', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function del(path: string): NextRequest {
  return new NextRequest(`https://agiworkforce.com${path}`, {
    method: 'DELETE',
    headers: { origin: 'https://agiworkforce.com' },
  });
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  listMarketplaceDependentsMock.mockResolvedValue([]);
  listUnmetMarketplaceDependenciesMock.mockResolvedValue([]);
  getMarketplaceInstallationMock.mockResolvedValue(null);
  authUserMock.mockResolvedValue({ userId: 'user-1' });
  csrfMock.mockResolvedValue(null);
  rateLimitMock.mockResolvedValue(null);
  getNeonDbMock.mockReturnValue({ query: vi.fn() });
  userScopedDbMock.mockResolvedValue({
    db: { query: vi.fn() },
    userId: 'user-1',
    organizationId: null,
  });
  marketplaceEntryMock.mockResolvedValue(null);
  findPluginDirectoryRecordMock.mockResolvedValue(null);
  pluginPolicyMock.mockResolvedValue({
    allowed: true,
    code: 'ungoverned',
    reason: '',
    organizationId: null,
  });
});

describe('GET /api/plugins/marketplace-installations', () => {
  it('lists the caller’s marketplace installations', async () => {
    listMarketplaceInstallationsMock.mockResolvedValue([INSTALLATION]);
    const response = await GET(get());
    expect(response.status).toBe(200);
    expect((await response.json()).installations).toEqual([INSTALLATION]);
  });
});

describe('POST /api/plugins/marketplace-installations (install)', () => {
  it('refuses a marketplace entry whose plugin the workspace policy forbids', async () => {
    marketplaceEntryMock.mockResolvedValue({ id: ENTRY_ID, pluginKey: 'acme-support-bundle' });
    pluginPolicyMock.mockResolvedValue({
      allowed: false,
      code: 'plugin_blocked',
      reason: 'Your workspace administrator has blocked the "research-pack" plugin.',
      organizationId: 'org-1',
    });
    const response = await POST(
      post('/api/plugins/marketplace-installations', { entryId: ENTRY_ID }),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('PLUGIN_NOT_PERMITTED');
    expect(pluginPolicyMock).toHaveBeenCalledWith(
      expect.objectContaining({ pluginKey: 'acme-support-bundle' }),
    );
    expect(installMarketplaceEntryPluginMock).not.toHaveBeenCalled();
  });

  it('refuses a directory plugin the workspace policy forbids', async () => {
    pluginPolicyMock.mockResolvedValue({
      allowed: false,
      code: 'plugin_blocked',
      reason: 'Your workspace administrator has blocked the "research-pack" plugin.',
      organizationId: 'org-1',
    });
    const response = await POST(
      post('/api/plugins/marketplace-installations', { pluginId: 'research-pack' }),
    );
    expect(response.status).toBe(403);
    expect(installDirectoryPluginMock).not.toHaveBeenCalled();
  });

  it('refuses a directory plugin requested by a slug whose id the workspace blocks', async () => {
    findPluginDirectoryRecordMock.mockResolvedValue({ id: 'new-name', slug: 'old-name' });
    pluginPolicyMock.mockImplementation(async ({ pluginKey }: { pluginKey: unknown }) =>
      Array.isArray(pluginKey) && pluginKey.includes('new-name')
        ? {
            allowed: false,
            code: 'plugin_blocked',
            reason: 'Your workspace administrator has blocked the "new-name" plugin.',
            organizationId: 'org-1',
          }
        : { allowed: true, code: 'allowed', reason: '', organizationId: 'org-1' },
    );
    const response = await POST(
      post('/api/plugins/marketplace-installations', { pluginId: 'old-name' }),
    );
    expect(response.status).toBe(403);
    expect(pluginPolicyMock).toHaveBeenCalledWith(
      expect.objectContaining({ pluginKey: ['old-name', 'new-name'] }),
    );
    expect(installDirectoryPluginMock).not.toHaveBeenCalled();
  });

  it('installs a registered marketplace entry and returns 201', async () => {
    installMarketplaceEntryPluginMock.mockResolvedValue({
      status: 'installed',
      installation: INSTALLATION,
      skills: ['code-review'],
      dependencies: [],
    });
    const response = await POST(
      post('/api/plugins/marketplace-installations', { entryId: ENTRY_ID }),
    );
    expect(response.status).toBe(201);
    expect((await response.json()).installation).toEqual(INSTALLATION);
    expect(installMarketplaceEntryPluginMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      ENTRY_ID,
      expect.anything(),
    );
    expect(installDirectoryPluginMock).not.toHaveBeenCalled();
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        eventType: 'plugin_installed',
        detail: expect.objectContaining({
          resourceId: INSTALLATION_ID,
          resourceName: 'acme-support-bundle',
          source: 'marketplace',
        }),
      }),
    );
  });

  it('installs a directory plugin by id and returns the installation with its skills', async () => {
    installDirectoryPluginMock.mockResolvedValue({
      status: 'installed',
      installation: { ...INSTALLATION, pluginKey: 'adobe-for-creativity' },
      skills: ['background-removal'],
      dependencies: [],
    });
    const response = await POST(
      post('/api/plugins/marketplace-installations', { pluginId: 'adobe-for-creativity' }),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.installation.pluginKey).toBe('adobe-for-creativity');
    expect(body.skills).toEqual(['background-removal']);
    expect(installDirectoryPluginMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'adobe-for-creativity',
      expect.anything(),
    );
    expect(installMarketplaceEntryPluginMock).not.toHaveBeenCalled();
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        eventType: 'plugin_installed',
        detail: expect.objectContaining({
          resourceName: 'adobe-for-creativity',
          count: 1,
          source: 'directory',
        }),
      }),
    );
  });

  it('maps every directory install outcome to a status and a sentence', async () => {
    const cases = [
      {
        result: { status: 'missing', message: 'This plugin is not in the directory.' },
        status: 404,
      },
      { result: { status: 'builtin', message: 'built-in' }, status: 409 },
      {
        result: {
          status: 'blocked',
          message: 'needs the CLI',
          installCommand: 'claude plugin install x@y',
        },
        status: 409,
      },
      { result: { status: 'skills-unavailable', message: 'no skills' }, status: 502 },
    ];
    for (const testCase of cases) {
      installDirectoryPluginMock.mockResolvedValueOnce(testCase.result);
      const response = await POST(
        post('/api/plugins/marketplace-installations', { pluginId: 'x' }),
      );
      expect(response.status).toBe(testCase.status);
      const body = await response.json();
      expect(body.error.message).toBe(testCase.result.message);
      if ('installCommand' in testCase.result) {
        expect(body.error.installCommand).toBe(testCase.result.installCommand);
      }
    }
  });

  it('rejects a non-uuid entry id, a malformed plugin id and a body with both', async () => {
    for (const body of [
      { entryId: 'not-a-uuid' },
      { pluginId: 'Not Valid' },
      { entryId: ENTRY_ID, pluginId: 'x' },
      {},
    ]) {
      const response = await POST(post('/api/plugins/marketplace-installations', body));
      expect(response.status).toBe(400);
    }
    expect(installMarketplaceEntryPluginMock).not.toHaveBeenCalled();
    expect(installDirectoryPluginMock).not.toHaveBeenCalled();
  });

  it('409s when the entry is not installable', async () => {
    installMarketplaceEntryPluginMock.mockResolvedValue({
      status: 'blocked',
      message: 'This plugin is no longer in its marketplace.',
      installCommand: null,
    });
    const response = await POST(
      post('/api/plugins/marketplace-installations', { entryId: ENTRY_ID }),
    );
    expect(response.status).toBe(409);
  });
});

describe('PATCH /api/plugins/marketplace-installations/[id] connectors', () => {
  it('takes the plugin connectors out of use when it is turned off and back when turned on', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValueOnce({
      ...INSTALLATION,
      enabled: false,
    });
    await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, { enabled: false }),
      params(INSTALLATION_ID),
    );
    expect(setPluginConnectorsEnabledMock).toHaveBeenLastCalledWith(
      expect.anything(),
      'acme-support-bundle',
      false,
    );
    setMarketplaceInstallationEnabledMock.mockResolvedValueOnce({ ...INSTALLATION, enabled: true });
    await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, { enabled: true }),
      params(INSTALLATION_ID),
    );
    expect(setPluginConnectorsEnabledMock).toHaveBeenLastCalledWith(
      expect.anything(),
      'acme-support-bundle',
      true,
    );
  });
});

describe('PATCH /api/plugins/marketplace-installations/[id]', () => {
  it('flips the enabled flag', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    const response = await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, { enabled: false }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).installation.enabled).toBe(false);
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        eventType: 'plugin_setting_changed',
        detail: expect.objectContaining({ enabled: false }),
      }),
    );
  });

  it('404s when the installation does not exist', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValue(null);
    const response = await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, { enabled: true }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(404);
  });
});

describe('DELETE /api/plugins/marketplace-installations/[id]', () => {
  it('uninstalls through the directory-aware path and returns 204', async () => {
    uninstallDirectoryInstallationMock.mockResolvedValue('acme-support-bundle');
    const response = await DELETE(
      del(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(204);
    expect(uninstallDirectoryInstallationMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      INSTALLATION_ID,
    );
    expect(removePluginConnectorsMock).toHaveBeenCalledWith(
      expect.anything(),
      'acme-support-bundle',
    );
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        eventType: 'plugin_removed',
        detail: expect.objectContaining({ resourceId: INSTALLATION_ID }),
      }),
    );
  });

  it('404s when nothing was installed to remove', async () => {
    uninstallDirectoryInstallationMock.mockResolvedValue(null);
    const response = await DELETE(
      del(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(404);
  });
});

describe('GET /api/plugins/marketplace-installations/[id]/settings', () => {
  it('reports enabled skills, example prompts, connectors, and agents', async () => {
    getMarketplaceInstallationSettingsMock.mockResolvedValue(SETTINGS);
    const response = await getSettings(
      get(`/api/plugins/marketplace-installations/${INSTALLATION_ID}/settings`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).settings).toEqual(SETTINGS);
  });

  it('404s when the installation does not exist', async () => {
    getMarketplaceInstallationSettingsMock.mockResolvedValue(null);
    const response = await getSettings(
      get(`/api/plugins/marketplace-installations/${INSTALLATION_ID}/settings`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(404);
  });
});

describe('PATCH /api/plugins/marketplace-installations/[id]/settings', () => {
  it('updates enabled skills', async () => {
    updateMarketplaceInstallationSettingsMock.mockResolvedValue({
      ...SETTINGS,
      enabledSkills: [],
    });
    const response = await patchSettings(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}/settings`, {
        enabledSkills: [],
      }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).settings.enabledSkills).toEqual([]);
  });

  it('rejects an unknown field with 400', async () => {
    const response = await patchSettings(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}/settings`, {
        pluginId: 'x',
      }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(400);
    expect(updateMarketplaceInstallationSettingsMock).not.toHaveBeenCalled();
  });
});

describe('marketplace plugins that another installed plugin needs', () => {
  const DEPENDENT_ID = '44444444-4444-4444-8444-444444444444';
  const DEPENDENT = { id: DEPENDENT_ID, label: 'review-kit@acme', name: 'Review Kit' };

  beforeEach(() => {
    listMarketplaceDependentsMock.mockResolvedValue([DEPENDENT]);
    getMarketplaceInstallationMock.mockResolvedValue(INSTALLATION);
  });

  it('refuses to turn it off and names the plugin that needs it', async () => {
    const response = await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, { enabled: false }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(409);
    const { error } = await response.json();
    expect(error.code).toBe('PLUGIN_HAS_DEPENDENTS');
    expect(error.message).toContain('Review Kit');
    expect(setMarketplaceInstallationEnabledMock).not.toHaveBeenCalled();
  });

  it('turns the dependents off first when asked to turn them off together', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    const response = await PATCH(
      patch(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`, {
        enabled: false,
        withDependents: true,
      }),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(200);
    expect(setMarketplaceInstallationEnabledMock.mock.calls.map((call) => call[2])).toEqual([
      DEPENDENT_ID,
      INSTALLATION_ID,
    ]);
  });

  it('refuses to remove it and removes nothing', async () => {
    const response = await DELETE(
      del(`/api/plugins/marketplace-installations/${INSTALLATION_ID}`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toContain('Review Kit');
    expect(uninstallDirectoryInstallationMock).not.toHaveBeenCalled();
    expect(removePluginConnectorsMock).not.toHaveBeenCalled();
  });

  it('removes the dependents and their connectors before it when asked to remove them together', async () => {
    uninstallDirectoryInstallationMock
      .mockResolvedValueOnce('review-kit')
      .mockResolvedValueOnce('acme-support-bundle');
    const response = await DELETE(
      del(`/api/plugins/marketplace-installations/${INSTALLATION_ID}?withDependents=true`),
      params(INSTALLATION_ID),
    );
    expect(response.status).toBe(204);
    expect(uninstallDirectoryInstallationMock.mock.calls.map((call) => call[2])).toEqual([
      DEPENDENT_ID,
      INSTALLATION_ID,
    ]);
    expect(removePluginConnectorsMock.mock.calls.map((call) => call[1])).toEqual([
      'review-kit',
      'acme-support-bundle',
    ]);
  });
});

describe('turning a marketplace plugin on when the plugins it needs are not ready', () => {
  const UNMET = [{ name: 'Review Kit', problem: 'is not installed' }];
  const path = `/api/plugins/marketplace-installations/${INSTALLATION_ID}`;

  it('refuses, names the plugin and what is wrong with it, and changes nothing', async () => {
    listUnmetMarketplaceDependenciesMock.mockResolvedValue(UNMET);
    getMarketplaceInstallationMock.mockResolvedValue(INSTALLATION);
    const response = await PATCH(patch(path, { enabled: true }), params(INSTALLATION_ID));
    expect(response.status).toBe(409);
    const { error } = await response.json();
    expect(error.code).toBe('PLUGIN_DEPENDENCIES_UNAVAILABLE');
    expect(error.message).toContain('Review Kit, which is not installed');
    expect(error.dependencies).toEqual(UNMET);
    expect(setMarketplaceInstallationEnabledMock).not.toHaveBeenCalled();
    expect(setPluginConnectorsEnabledMock).not.toHaveBeenCalled();
    expect(recordWorkspaceAuditEventMock).not.toHaveBeenCalled();
  });

  it('404s when the installation is gone', async () => {
    listUnmetMarketplaceDependenciesMock.mockResolvedValue(UNMET);
    const response = await PATCH(patch(path, { enabled: true }), params(INSTALLATION_ID));
    expect(response.status).toBe(404);
    expect(setMarketplaceInstallationEnabledMock).not.toHaveBeenCalled();
  });

  it('turns it on when every plugin it needs is ready', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: true });
    const response = await PATCH(patch(path, { enabled: true }), params(INSTALLATION_ID));
    expect(response.status).toBe(200);
    expect(listUnmetMarketplaceDependenciesMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      INSTALLATION_ID,
    );
  });

  it('does not check dependencies when turning it off', async () => {
    setMarketplaceInstallationEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    await PATCH(patch(path, { enabled: false }), params(INSTALLATION_ID));
    expect(listUnmetMarketplaceDependenciesMock).not.toHaveBeenCalled();
  });
});
