import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type WorkspaceGateModule = typeof import('@/lib/managed-compute-gate');

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<WorkspaceGateModule>()),
  buildWorkspaceAccessGateResponse: vi.fn(async () => null),
}));
import { NextRequest } from 'next/server';
const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
}));

type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');
type DirectoryTargetsModule = typeof import('@/lib/connectors/mcp-directory-targets');
type McpRuntimeCacheModule = typeof import('@/lib/connectors/mcp-runtime-cache');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  getSubscription: vi.fn(),
  connect: vi.fn(),
  summaries: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
  directoryByUrl: vi.fn(async (..._args: unknown[]) => null as unknown),
  disconnect: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/email-confirmation', async (importOriginal) => ({
  ...(await importOriginal()),
  readPrimaryEmailState: vi.fn(async () => ({ confirmed: true, email: 'person@example.com' })),
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),

  getNeonDb: vi.fn(() => ({ query: (...args: unknown[]) => mocks.query(...args) })),
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mocks.query(...args),
      execute: (...args: unknown[]) => mocks.execute?.(...args),
    },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: mocks.getSubscription },
}));
vi.mock('@/lib/mcp-url-validation', () => ({
  validateHttpsMcpUrl: vi.fn(async () => new URL('https://mcp.example.com/sse')),
}));
vi.mock('@/lib/custom-connector-crypto', async () => ({
  ...(await vi.importActual<CustomConnectorCryptoModule>('@/lib/custom-connector-crypto')),

  encryptConnectorToken: vi.fn(() => 'enc'),
  decryptConnectorToken: vi.fn(),
  bearerCredential: vi.fn((token: string) => ({
    headerName: 'Authorization',
    headerValue: `Bearer ${token}`,
  })),
  sealCustomConnectorCredential: vi.fn(() => 'enc'),
  openCustomConnectorCredential: vi.fn(),
}));
vi.mock('@/lib/user-connector-tools', async () => ({
  ...(await vi.importActual<UserConnectorToolsModule>('@/lib/user-connector-tools')),

  evictCustomConnectorCaches: vi.fn(),
  getUserCustomConnectorSummaries: (...args: unknown[]) => mocks.summaries(...args),
}));
vi.mock('@/lib/connectors/mcp-directory-targets', async (importOriginal) => ({
  ...(await importOriginal<DirectoryTargetsModule>()),
  isDirectoryServerId: vi.fn(() => false),
  normalizeRemoteUrl: vi.fn((url: string) => url),
  resolveDirectoryTarget: vi.fn(async () => null),
  findDirectoryTargetByRemoteUrl: (...args: unknown[]) => mocks.directoryByUrl(...args),
}));
vi.mock('@/lib/connectors/mcp-discovery', async () => ({
  ...(await vi.importActual<McpDiscoveryModule>('@/lib/connectors/mcp-discovery')),

  mcpServerPublishesProtectedResource: vi.fn(async () => false),
  refreshDiscoveredGrant: vi.fn(),
  revokeDiscoveredGrant: vi.fn(),
}));
vi.mock('@/lib/connectors/oauth-store', async () => ({
  ...(await vi.importActual<OauthStoreModule>('@/lib/connectors/oauth-store')),

  captureAndRevokeConnectorOAuthGrants: vi.fn(),
  ConnectorGrantDecryptionError: class extends Error {},
  ConnectorGrantLockTimeoutError: class extends Error {},
  createPendingAuthorization: vi.fn(),
  getConnectorOAuthGrant: vi.fn(async () => null),
  getUserConnectorOAuthGrantSummaries: vi.fn(async () => []),
  listRevocableConnectorTokens: vi.fn(async () => []),
  revokeConnectorOAuthGrant: vi.fn(async () => true),
  upsertConnectorOAuthGrant: vi.fn(),
  withLockedConnectorOAuthGrant: vi.fn(),
}));
vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  disconnectConnectorOAuthGrant: (...args: unknown[]) => mocks.disconnect(...args),
  resolveConnectorAccessToken: vi.fn(async () => ({ status: 'not-connected' })),
}));
vi.mock('@/lib/connectors/mcp-client-metadata', async () => ({
  ...(await vi.importActual<McpClientMetadataModule>('@/lib/connectors/mcp-client-metadata')),

  resolveClientRedirectUri: vi.fn(() => null),
}));
vi.mock('@/lib/connectors/mcp-runtime-cache', async (importOriginal) => ({
  ...(await importOriginal<McpRuntimeCacheModule>()),
  getMcpStatelessRuntime: vi.fn(async () => ({})),
  mcpAuthorizationContext: {
    userOauthConnector: (userId: string, connectorId: string) =>
      `user:${userId}:oauth:${connectorId}`,
  },
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@agiworkforce/mcp', () => ({ connectMcpServer: mocks.connect }));

import { DELETE, GET, POST } from './route';
import {
  getCustomRemoteMcpLimit,
  getCustomRemoteMcpLimitErrorMessage,
} from '@/lib/services/free-plan-entitlements';
import { BILLING_PLAN_UNRECOGNIZED_MESSAGE, ErrorCode } from '@agiworkforce/types';
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CustomConnectorCryptoModule = typeof import('@/lib/custom-connector-crypto');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type McpDiscoveryModule = typeof import('@/lib/connectors/mcp-discovery');
type OauthStoreModule = typeof import('@/lib/connectors/oauth-store');
type McpClientMetadataModule = typeof import('@/lib/connectors/mcp-client-metadata');
type LoggerModule = typeof import('@/lib/logger');

type TypesModule = typeof import('@agiworkforce/types');

function request() {
  return new NextRequest('http://localhost/api/connectors/custom', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'My MCP', url: 'https://mcp.example.com/sse' }),
  });
}

describe('POST /api/connectors/custom free-plan entitlement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'free' });
    mocks.connect.mockResolvedValue({
      protocolEra: 'modern',
      catalog: {
        tools: [{ toolName: 'search', visibility: 'model' }],
        resources: [],
        resourceTemplates: [],
        prompts: [],
        apps: [],
      },
      close: vi.fn(),
    });
  });

  function customConnectorQueries(existing: number) {
    return async (sql: string) => {
      const text = String(sql);
      if (text.includes('user_custom_connectors')) return [{ count: String(existing) }];
      if (text.includes('assert_user_resource_limit')) {
        return [
          {
            id: 'connector-1',
            short_id: 'abc123',
            name: 'My MCP',
            url: 'https://mcp.example.com/sse',
            transport: 'sse',
            created_at: '2026-07-17T00:00:00.000Z',
            updated_at: '2026-07-17T00:00:00.000Z',
          },
        ];
      }
      return [];
    };
  }

  it('lets a Free user add one custom remote MCP under the Free limit (D-2026-12-07-04)', async () => {
    mocks.query.mockImplementation(customConnectorQueries(0));

    const response = await POST(request());

    expect(response.status).toBe(201);
    expect(getCustomRemoteMcpLimit('free')).toBe(1);
    const insert = mocks.query.mock.calls.find(([sql]) =>
      String(sql).includes("assert_user_resource_limit('custom_connectors'"),
    ) as [string, unknown[]] | undefined;
    expect(insert![1]).toContain(getCustomRemoteMcpLimit('free'));
  });

  it('refuses a Free user a second custom remote MCP before network work', async () => {
    mocks.query.mockImplementation(customConnectorQueries(1));

    const response = await POST(request());

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect((await response.json()).error.message).toBe(getCustomRemoteMcpLimitErrorMessage('free'));
  });

  it('uses the Premium plan limit from the shared billing catalog', async () => {
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
    mocks.query.mockImplementation(async (sql: string) => {
      const text = String(sql);
      if (text.includes('user_custom_connectors')) return [{ count: '1' }];
      if (text.includes('assert_user_resource_limit')) {
        return [
          {
            id: 'connector-1',
            short_id: 'abc123',
            name: 'My MCP',
            url: 'https://mcp.example.com/sse',
            transport: 'sse',
            created_at: '2026-07-17T00:00:00.000Z',
            updated_at: '2026-07-17T00:00:00.000Z',
          },
        ];
      }
      return [];
    });

    const response = await POST(request());

    expect(response.status).toBe(201);
    const insert = mocks.query.mock.calls.find(([sql]) =>
      String(sql).includes("assert_user_resource_limit('custom_connectors'"),
    ) as [string, unknown[]] | undefined;
    expect(insert, 'the insert must assert the plan limit').toBeDefined();
    expect(insert![1]).toContain(getCustomRemoteMcpLimit('premium'));
  });

  // fecbc03ffa: an unrecognised stored plan key is refused as billing_plan_unrecognized, never read as Free.
  it('refuses an unrecognised tier as unrecognised, connecting nothing', async () => {
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'starter', status: 'active' });
    mocks.query.mockImplementation(async () => []);

    const response = await POST(request());

    expect(response.status).toBe(409);
    expect(mocks.connect).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.error.code).toBe(ErrorCode.BILLING_PLAN_UNRECOGNIZED);
    expect(body.error.message).toBe(BILLING_PLAN_UNRECOGNIZED_MESSAGE);
    expect(JSON.stringify(body)).not.toContain('starter');
  });

  it.each([['a lapsed Premium subscription', { plan_tier: 'premium', status: 'canceled' }]])(
    'holds %s to the Free plan and its one custom connector',
    async (_label, subscription) => {
      mocks.getSubscription.mockResolvedValue(subscription);
      mocks.query.mockImplementation(customConnectorQueries(1));

      const response = await POST(request());

      expect(mocks.connect).not.toHaveBeenCalled();
      expect((await response.json()).error.message).toBe(
        getCustomRemoteMcpLimitErrorMessage('free'),
      );
    },
  );
});

describe('GET /api/connectors/custom directory linkage', () => {
  const ROW = {
    id: 'row-1',
    shortId: 'abc123',
    name: 'Sentry',
    url: 'https://mcp.sentry.dev/mcp',
    transport: 'streamable-http',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
  };

  function listRequest() {
    return new NextRequest('http://localhost/api/connectors/custom');
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.summaries.mockResolvedValue([ROW]);
  });

  it('names the directory entry a linked row came from', async () => {
    mocks.directoryByUrl.mockResolvedValue({ connectorId: 'io.sentry/mcp' });

    const body = (await (await GET(listRequest())).json()) as {
      connectors: { id: string; directoryId?: string }[];
    };

    expect(mocks.directoryByUrl).toHaveBeenCalledWith(ROW.url);
    expect(body.connectors).toEqual([{ ...ROW, signedIn: false, directoryId: 'io.sentry/mcp' }]);
  });

  it('leaves a hand-entered endpoint unlinked', async () => {
    mocks.directoryByUrl.mockResolvedValue(null);

    const body = (await (await GET(listRequest())).json()) as {
      connectors: { directoryId?: string }[];
    };

    expect(body.connectors).toEqual([{ ...ROW, signedIn: false }]);
    expect(body.connectors[0]).not.toHaveProperty('directoryId');
  });
});

describe('DELETE /api/connectors/custom vendor revocation', () => {
  const STORED = { id: 'row-1', short_id: 'abc123', name: 'Sentry' };
  let order: string[];

  function deleteRequest() {
    return new NextRequest('http://localhost/api/connectors/custom?id=row-1', {
      method: 'DELETE',
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    order = [];
    mocks.query.mockImplementation(async (sql: string) => {
      const text = String(sql);
      if (text.startsWith('select id, short_id, name from user_custom_connectors')) {
        return [STORED];
      }
      if (text.startsWith('delete from user_custom_connectors')) {
        order.push('row deleted');
        return [{ id: STORED.id, short_id: STORED.short_id }];
      }
      return [];
    });
  });

  it('hands the grant back to the vendor while the row still holds its client', async () => {
    mocks.disconnect.mockImplementation(async () => {
      order.push('vendor revoked');
      return { disconnected: true, vendorRevocation: { status: 'revoked' } };
    });

    const response = await DELETE(deleteRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(mocks.disconnect).toHaveBeenCalledWith('user-1', 'custom-abc123');
    expect(order).toEqual(['vendor revoked', 'row deleted']);
  });

  it('tells the user access may remain at the vendor when it was not revoked', async () => {
    mocks.disconnect.mockResolvedValue({
      disconnected: true,
      vendorRevocation: {
        status: 'not-revoked',
        reason: 'no-revocation-endpoint',
        manageUrl: 'https://sentry.example/settings/apps',
      },
    });

    const response = await DELETE(deleteRequest());

    expect(await response.json()).toEqual({
      success: true,
      vendorNotice:
        'Disconnected here, but access was not revoked at Sentry, so access may remain until ' +
        'you remove it at https://sentry.example/settings/apps.',
    });
    expect(order).toEqual(['row deleted']);
  });
});

describe('POST /api/connectors/custom while connectors are coming soon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connectorRelease.released = false;
    mocks.getSubscription.mockResolvedValue({ plan_tier: 'max' });
    mocks.query.mockResolvedValue([]);
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('refuses on a paid plan as coming soon, before the server is contacted or a row is written', async () => {
    const response = await POST(request());
    const body = (await response.json()) as { error: { message: string } };

    expect(response.status).toBe(403);
    expect(body.error.message).toBe('Connectors are coming soon.');
    expect(body.error.message).not.toMatch(/upgrade/i);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
