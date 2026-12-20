import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  authUserMock,
  csrfMock,
  rateLimitMock,
  getNeonDbMock,
  userScopedDbMock,
  installWebPluginMock,
  planWebPluginInstallMock,
  listPluginInstallationsMock,
  setWebPluginEnabledMock,
  uninstallWebPluginMock,
  recordWorkspaceAuditEventMock,
  pluginPolicyMock,
  listRegistryDependentsMock,
  listUnmetRegistryDependenciesMock,
} = vi.hoisted(() => ({
  listRegistryDependentsMock: vi.fn(),
  listUnmetRegistryDependenciesMock: vi.fn(),
  pluginPolicyMock: vi.fn(),
  authUserMock: vi.fn(),
  csrfMock: vi.fn(),
  rateLimitMock: vi.fn(),
  getNeonDbMock: vi.fn(),
  userScopedDbMock: vi.fn(),
  installWebPluginMock: vi.fn(),
  planWebPluginInstallMock: vi.fn(),
  listPluginInstallationsMock: vi.fn(),
  setWebPluginEnabledMock: vi.fn(),
  uninstallWebPluginMock: vi.fn(),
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
vi.mock('@/lib/services/connector-policy-gate', () => ({
  connectableConnectorIdsForUser: vi.fn(),
  evaluateConnectorAuthorizationStart: vi.fn(),
  evaluateConnectorPolicyForUser: vi.fn(),
  evaluatePluginPolicyForUser: pluginPolicyMock,
}));
type DependentsModule = typeof import('@/features/plugins/server/directory/installed-dependents');
vi.mock('@/features/plugins/server/directory/installed-dependents', async (importOriginal) => ({
  ...(await importOriginal<DependentsModule>()),
  listRegistryDependents: listRegistryDependentsMock,
  listUnmetRegistryDependencies: listUnmetRegistryDependenciesMock,
}));
vi.mock('@/lib/services/plugin-installation-service', async () => ({
  ...(await vi.importActual<PluginInstallationServiceModule>(
    '@/lib/services/plugin-installation-service',
  )),

  installWebPlugin: installWebPluginMock,
  planWebPluginInstall: planWebPluginInstallMock,
  listPluginInstallations: listPluginInstallationsMock,
  setWebPluginEnabled: setWebPluginEnabledMock,
  uninstallWebPlugin: uninstallWebPluginMock,
}));

import { NextRequest } from 'next/server';
import { DELETE, PATCH } from '../[id]/route';
import { GET, POST } from '../route';
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type PluginInstallationServiceModule = typeof import('@/lib/services/plugin-installation-service');

const INSTALLATION = {
  pluginId: 'research-pack',
  installedVersion: '1.0.0',
  enabled: true,
  installedAt: '2026-09-03T00:00:00.000Z',
  updatedAt: '2026-09-03T00:00:00.000Z',
};

function get(): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/plugins/installations', {
    headers: { origin: 'https://agiworkforce.com' },
  });
}

function post(body: unknown): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/plugins/installations', {
    method: 'POST',
    headers: { origin: 'https://agiworkforce.com', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function patch(body: unknown): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/plugins/installations/research-pack', {
    method: 'PATCH',
    headers: { origin: 'https://agiworkforce.com', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function del(): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/plugins/installations/research-pack', {
    method: 'DELETE',
    headers: { origin: 'https://agiworkforce.com' },
  });
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  listRegistryDependentsMock.mockResolvedValue([]);
  listUnmetRegistryDependenciesMock.mockResolvedValue([]);
  authUserMock.mockResolvedValue({ userId: 'user-1' });
  csrfMock.mockResolvedValue(null);
  rateLimitMock.mockResolvedValue(null);
  getNeonDbMock.mockReturnValue({ query: vi.fn() });
  userScopedDbMock.mockResolvedValue({
    db: { query: vi.fn() },
    userId: 'user-1',
    organizationId: null,
  });
  pluginPolicyMock.mockResolvedValue({
    allowed: true,
    code: 'ungoverned',
    reason: '',
    organizationId: null,
  });
  planWebPluginInstallMock.mockResolvedValue({ root: {}, dependencies: [] });
});

describe('GET /api/plugins/installations', () => {
  it('lists the caller’s installations', async () => {
    listPluginInstallationsMock.mockResolvedValue([INSTALLATION]);
    const response = await GET(get());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.installations).toEqual([INSTALLATION]);
    expect(listPluginInstallationsMock).toHaveBeenCalledWith(expect.anything(), 'user-1');
  });

  it('returns the limiter response when rate limited, without listing', async () => {
    rateLimitMock.mockResolvedValue(new Response(null, { status: 429 }));
    const response = await GET(get());
    expect(response.status).toBe(429);
    expect(listPluginInstallationsMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/plugins/installations (install)', () => {
  it('installs a plugin and returns 201', async () => {
    installWebPluginMock.mockResolvedValue(INSTALLATION);
    const response = await POST(post({ pluginId: 'research-pack' }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.installation).toEqual(INSTALLATION);
    expect(installWebPluginMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'research-pack',
      expect.anything(),
    );
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'plugin_installed',
        detail: expect.objectContaining({ resourceId: 'research-pack', version: '1.0.0' }),
      }),
    );
  });

  it('refuses a plugin the workspace policy forbids before installing it', async () => {
    pluginPolicyMock.mockResolvedValue({
      allowed: false,
      code: 'plugin_blocked',
      reason: 'Your workspace administrator has blocked the "research-pack" plugin.',
      organizationId: 'org-1',
    });
    const response = await POST(post({ pluginId: 'research-pack' }));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe('PLUGIN_NOT_PERMITTED');
    expect(body.error.message).toContain('blocked');
    expect(pluginPolicyMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', pluginKey: 'research-pack' }),
    );
    expect(installWebPluginMock).not.toHaveBeenCalled();
    expect(recordWorkspaceAuditEventMock).not.toHaveBeenCalled();
  });

  it('refuses every plugin install when the workspace has turned Plugins off', async () => {
    featureGateMock.mockResolvedValueOnce(
      Response.json({ error: { code: 'feature_disabled' } }, { status: 403 }),
    );
    const response = await POST(post({ pluginId: 'research-pack' }));
    expect(response.status).toBe(403);
    expect(featureGateMock).toHaveBeenCalledWith(
      'user-1',
      expect.anything(),
      'plugins',
      expect.any(String),
    );
    expect(pluginPolicyMock).not.toHaveBeenCalled();
    expect(installWebPluginMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid plugin id with 400 and never installs', async () => {
    const response = await POST(post({ pluginId: 'Not Valid!' }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('INVALID_PLUGIN');
    expect(installWebPluginMock).not.toHaveBeenCalled();
  });

  it('reports 409 when the plugin is not web-installable', async () => {
    installWebPluginMock.mockResolvedValue(null);
    const response = await POST(post({ pluginId: 'github-automation' }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('PLUGIN_NOT_INSTALLABLE');
    expect(recordWorkspaceAuditEventMock).not.toHaveBeenCalled();
  });

  it('returns the csrf response and never installs when the token is missing', async () => {
    csrfMock.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(post({ pluginId: 'research-pack' }));
    expect(response.status).toBe(403);
    expect(installWebPluginMock).not.toHaveBeenCalled();
  });

  it('returns the limiter response and never installs when rate limited', async () => {
    rateLimitMock.mockResolvedValue(new Response(null, { status: 429 }));
    const response = await POST(post({ pluginId: 'research-pack' }));
    expect(response.status).toBe(429);
    expect(installWebPluginMock).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/plugins/installations/[id] (enable/disable)', () => {
  it('flips the enabled flag and returns the updated installation', async () => {
    setWebPluginEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    const response = await PATCH(patch({ enabled: false }), params('research-pack'));
    expect(response.status).toBe(200);
    expect((await response.json()).installation.enabled).toBe(false);
    expect(setWebPluginEnabledMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'research-pack',
      false,
    );
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        eventType: 'plugin_setting_changed',
        detail: expect.objectContaining({ resourceId: 'research-pack', enabled: false }),
      }),
    );
  });

  it('404s when the plugin was never installed', async () => {
    setWebPluginEnabledMock.mockResolvedValue(null);
    const response = await PATCH(patch({ enabled: true }), params('research-pack'));
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe('PLUGIN_NOT_INSTALLED');
  });

  it('rejects a non-boolean body with 400 and never mutates', async () => {
    const response = await PATCH(patch({ enabled: 'yes' }), params('research-pack'));
    expect(response.status).toBe(400);
    expect(setWebPluginEnabledMock).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/plugins/installations/[id] (uninstall)', () => {
  it('uninstalls and returns 204', async () => {
    uninstallWebPluginMock.mockResolvedValue(true);
    const response = await DELETE(del(), params('research-pack'));
    expect(response.status).toBe(204);
    expect(uninstallWebPluginMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'research-pack',
    );
    expect(recordWorkspaceAuditEventMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'plugin_removed',
        detail: expect.objectContaining({ resourceId: 'research-pack' }),
      }),
    );
  });

  it('404s when nothing was installed to remove', async () => {
    uninstallWebPluginMock.mockResolvedValue(false);
    const response = await DELETE(del(), params('research-pack'));
    expect(response.status).toBe(404);
    expect(recordWorkspaceAuditEventMock).not.toHaveBeenCalled();
    expect((await response.json()).error.code).toBe('PLUGIN_NOT_INSTALLED');
  });

  it('404s on a malformed id without calling the service', async () => {
    const response = await DELETE(del(), params('../../etc/passwd'));
    expect(response.status).toBe(404);
    expect(uninstallWebPluginMock).not.toHaveBeenCalled();
  });
});

describe('plugins that another installed plugin needs', () => {
  const DEPENDENT = { id: 'review-pack', label: 'review-pack', name: 'Review Pack' };

  it('refuses to turn a plugin off and names the plugin that needs it', async () => {
    listRegistryDependentsMock.mockResolvedValue([DEPENDENT]);
    const response = await PATCH(patch({ enabled: false }), params('research-pack'));
    expect(response.status).toBe(409);
    const { error } = await response.json();
    expect(error.code).toBe('PLUGIN_HAS_DEPENDENTS');
    expect(error.message).toContain('Review Pack');
    expect(error.dependents).toEqual([{ id: 'review-pack', name: 'Review Pack' }]);
    expect(setWebPluginEnabledMock).not.toHaveBeenCalled();
  });

  it('turns the dependents off first when asked to turn them off together', async () => {
    listRegistryDependentsMock.mockResolvedValue([DEPENDENT]);
    setWebPluginEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    const response = await PATCH(
      patch({ enabled: false, withDependents: true }),
      params('research-pack'),
    );
    expect(response.status).toBe(200);
    expect(setWebPluginEnabledMock.mock.calls.map((call) => call[2])).toEqual([
      'review-pack',
      'research-pack',
    ]);
  });

  it('does not look for dependents when turning a plugin on', async () => {
    setWebPluginEnabledMock.mockResolvedValue(INSTALLATION);
    await PATCH(patch({ enabled: true }), params('research-pack'));
    expect(listRegistryDependentsMock).not.toHaveBeenCalled();
  });

  it('refuses to remove a plugin that another installed plugin needs', async () => {
    listRegistryDependentsMock.mockResolvedValue([DEPENDENT]);
    const response = await DELETE(del(), params('research-pack'));
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toContain('Review Pack');
    expect(uninstallWebPluginMock).not.toHaveBeenCalled();
  });

  it('removes the dependents before the plugin when asked to remove them together', async () => {
    listRegistryDependentsMock.mockResolvedValue([DEPENDENT]);
    uninstallWebPluginMock.mockResolvedValue(true);
    const response = await DELETE(
      new NextRequest(
        'https://agiworkforce.com/api/plugins/installations/research-pack?withDependents=true',
        { method: 'DELETE', headers: { origin: 'https://agiworkforce.com' } },
      ),
      params('research-pack'),
    );
    expect(response.status).toBe(204);
    expect(uninstallWebPluginMock.mock.calls.map((call) => call[2])).toEqual([
      'review-pack',
      'research-pack',
    ]);
  });
});

describe('turning a plugin on when the plugins it needs are not ready', () => {
  const UNMET = [{ name: 'Research Pack', problem: 'is turned off' }];

  it('refuses, names the plugin and what is wrong with it, and changes nothing', async () => {
    listUnmetRegistryDependenciesMock.mockResolvedValue(UNMET);
    const response = await PATCH(patch({ enabled: true }), params('review-pack'));
    expect(response.status).toBe(409);
    const { error } = await response.json();
    expect(error.code).toBe('PLUGIN_DEPENDENCIES_UNAVAILABLE');
    expect(error.message).toContain('Research Pack, which is turned off');
    expect(error.dependencies).toEqual(UNMET);
    expect(listUnmetRegistryDependenciesMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'review-pack',
    );
    expect(setWebPluginEnabledMock).not.toHaveBeenCalled();
    expect(recordWorkspaceAuditEventMock).not.toHaveBeenCalled();
  });

  it('turns it on when every plugin it needs is ready', async () => {
    setWebPluginEnabledMock.mockResolvedValue(INSTALLATION);
    const response = await PATCH(patch({ enabled: true }), params('research-pack'));
    expect(response.status).toBe(200);
    expect(setWebPluginEnabledMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'research-pack',
      true,
    );
  });

  it('does not check dependencies when turning a plugin off', async () => {
    setWebPluginEnabledMock.mockResolvedValue({ ...INSTALLATION, enabled: false });
    await PATCH(patch({ enabled: false }), params('research-pack'));
    expect(listUnmetRegistryDependenciesMock).not.toHaveBeenCalled();
  });
});
