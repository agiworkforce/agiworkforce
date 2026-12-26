import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
  connectorReleased: () => connectorRelease.released,
  hasReleasedConnectors: () => connectorRelease.released,
}));

const mocks = vi.hoisted(() => {
  class ConnectorOAuthTokenError extends Error {
    readonly status: number;
    readonly oauthError: string | null;
    constructor(message: string, status: number, oauthError: string | null) {
      super(message);
      this.name = 'ConnectorOAuthTokenError';
      this.status = status;
      this.oauthError = oauthError;
    }
    get isInvalidGrant(): boolean {
      return this.oauthError === 'invalid_grant';
    }
  }
  return {
    appReturnOwner: vi.fn(async (..._args: unknown[]): Promise<string | null> => null),
    authUser: vi.fn(),
    consumePending: vi.fn(),
    upsertGrant: vi.fn(),
    otherGrants: vi.fn(async (..._args: unknown[]): Promise<string[]> => []),
    revoke: vi.fn(),
    approvalsTx: { query: vi.fn(), execute: vi.fn() },
    purgeCache: vi.fn(),
    exchange: vi.fn(),
    audit: vi.fn(),
    warn: vi.fn(),
    ConnectorOAuthTokenError,
  };
});

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', () => ({
  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: (...a: unknown[]) => mocks.authUser(...a),
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: (...a: unknown[]) => mocks.warn(...a),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: (...a: unknown[]) => mocks.audit(...a),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  getClientIp: vi.fn(),
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  appReturnOwner: (...a: unknown[]) => mocks.appReturnOwner(...a),
  consumePendingAuthorization: (...a: unknown[]) => mocks.consumePending(...a),
  upsertConnectorOAuthGrant: (...a: unknown[]) => mocks.upsertGrant(...a),
  listOtherLiveConnectorOAuthGrants: (...a: unknown[]) => mocks.otherGrants(...a),
  createPendingAuthorization: vi.fn(),
}));
vi.mock('@/lib/connectors/mcp-runtime-cache', async (importOriginal) => ({
  ...(await importOriginal<RuntimeCacheModule>()),
  purgeMcpResponseCachePartitions: (...a: unknown[]) => mocks.purgeCache(...a),
}));
vi.mock('@/lib/connectors/oauth-client', () => ({
  ConnectorOAuthTokenError: mocks.ConnectorOAuthTokenError,
  exchangeAuthorizationCode: (...a: unknown[]) => mocks.exchange(...a),
  revokeTokenAtProvider: (...a: unknown[]) => mocks.revoke(...a),
  TOKEN_REQUEST_TIMEOUT_MS: 10_000,
}));

import { GET } from './route';
import { __resetConnectorOAuthRegistryCacheForTests } from '@/lib/connectors/oauth-registry';

type TypesModule = typeof import('@agiworkforce/types');
type RuntimeCacheModule = typeof import('@/lib/connectors/mcp-runtime-cache');

const ENV_KEYS = [
  'CONNECTOR_OAUTH_PROVIDERS_JSON',
  'CONNECTOR_OAUTH_REDIRECT_BASE_URL',
  'CONNECTOR_OAUTH_LINEAR_CLIENT_ID',
  'CONNECTOR_OAUTH_LINEAR_CLIENT_SECRET',
];

const REDIRECT_URI = 'https://app.example.com/api/connectors/oauth/callback';
const STATE = 'b'.repeat(64);

function configureLinear(): void {
  process.env['CONNECTOR_OAUTH_PROVIDERS_JSON'] = JSON.stringify({
    providers: [
      {
        connectorId: 'linear',
        authorizationUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        revocationUrl: 'https://auth.example.com/revoke',
        mcpUrl: 'https://mcp.example.com/mcp',
        scopes: ['read'],
      },
    ],
  });
  process.env['CONNECTOR_OAUTH_LINEAR_CLIENT_ID'] = 'client-id-value';
  process.env['CONNECTOR_OAUTH_LINEAR_CLIENT_SECRET'] = 'client-secret-value';
  __resetConnectorOAuthRegistryCacheForTests();
}

function pending(overrides: Record<string, unknown> = {}) {
  return {
    authorizationId: 'authorization-1',
    userId: 'user-1',
    connectorId: 'linear',
    codeVerifier: 'verifier-value',
    redirectUri: REDIRECT_URI,
    requestedScopes: ['read'],
    returnPath: '/connectors',
    ...overrides,
  };
}

function request(query: string): NextRequest {
  return new NextRequest(`https://app.example.com/api/connectors/oauth/callback${query}`);
}

function location(response: Response): URL {
  return new URL(response.headers.get('location') as string);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authUser.mockResolvedValue({ userId: 'user-1' });
  mocks.upsertGrant.mockResolvedValue({ stored: true, replaced: null });
  mocks.otherGrants.mockResolvedValue([]);
  mocks.revoke.mockResolvedValue(true);
  mocks.approvalsTx.query.mockImplementation(async (sql: string) =>
    sql.includes('revoke_connector_tool_session_grants') ? [{ removed: 1 }] : [{ generation: '2' }],
  );
  mocks.approvalsTx.execute.mockResolvedValue(1);
  mocks.purgeCache.mockResolvedValue(0);
  mocks.audit.mockResolvedValue(undefined);
  for (const key of ENV_KEYS) delete process.env[key];
  process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'] = 'https://app.example.com';
  configureLinear();
});

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  __resetConnectorOAuthRegistryCacheForTests();
});

describe('GET /api/connectors/oauth/callback', () => {
  it('hands an app-started sign-in back to the app without finishing it here', async () => {
    mocks.appReturnOwner.mockResolvedValueOnce('user-1');

    const response = await GET(
      request(`?state=${STATE}&code=auth-code&iss=https%3A%2F%2Fauth.example.com`),
    );

    const target = new URL(response.headers.get('location') as string);
    expect(`${target.protocol}//${target.host}${target.pathname}`).toBe(
      'agiworkforce://connectors/oauth',
    );
    expect(target.searchParams.get('state')).toBe(STATE);
    expect(target.searchParams.get('code')).toBe('auth-code');
    expect(target.searchParams.get('iss')).toBe('https://auth.example.com');
    expect(mocks.authUser).not.toHaveBeenCalled();
    expect(mocks.consumePending).not.toHaveBeenCalled();
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('stores an encrypted grant and returns to the connectors surface', async () => {
    mocks.consumePending.mockResolvedValue(pending());
    mocks.exchange.mockResolvedValue({
      accessToken: 'access-token-value',
      refreshToken: 'refresh-token-value',
      tokenType: 'Bearer',
      accessTokenExpiresAt: new Date('2026-08-05T01:00:00.000Z'),
      grantedScopes: ['read'],
      accountLabel: null,
    });

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(mocks.exchange).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'auth-code', codeVerifier: 'verifier-value' }),
    );
    expect(mocks.upsertGrant).toHaveBeenCalledWith(
      'user-1',
      'linear',
      expect.objectContaining({
        accessToken: 'access-token-value',
        refreshToken: 'refresh-token-value',
        tokenEndpoint: 'https://auth.example.com/token',
      }),
      { accountLabel: null },
      'authorization-1',
      expect.any(Function),
    );
    const target = location(response);
    expect(target.pathname).toBe('/connectors');
    expect(target.searchParams.get('status')).toBe('connected');
    expect(target.searchParams.get('connector')).toBe('linear');
  });

  it('reports nothing connected when a newer reconnect or a disconnect took its authorization first', async () => {
    mocks.consumePending.mockResolvedValue(pending());
    mocks.exchange.mockResolvedValue({
      accessToken: 'access-token-value',
      refreshToken: null,
      tokenType: 'Bearer',
      accessTokenExpiresAt: null,
      grantedScopes: ['read'],
      accountLabel: null,
    });
    mocks.upsertGrant.mockResolvedValue({ stored: false });

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).searchParams.get('status')).toBe('invalid_state');
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  describe('when the sign-in replaced a different account', () => {
    const FIRST_ACCOUNT = {
      accountKey: 'default',
      token: 'first-account-refresh',
      tokenTypeHint: 'refresh_token',
      companionAccessToken: 'first-account-access',
      issuer: null,
      mcpUrl: null,
      accountLabel: 'work@example.com',
    };

    beforeEach(() => {
      mocks.consumePending.mockResolvedValue(pending());
      mocks.exchange.mockResolvedValue({
        accessToken: 'access-token-value',
        refreshToken: 'refresh-token-value',
        tokenType: 'Bearer',
        accessTokenExpiresAt: null,
        grantedScopes: ['read'],
        accountLabel: 'personal@example.com',
      });
      mocks.upsertGrant.mockImplementation(async (...args: unknown[]) => {
        await (args[5] as ((tx: unknown) => Promise<void>) | undefined)?.(mocks.approvalsTx);
        return { stored: true, replaced: { tokens: [FIRST_ACCOUNT], incomplete: false } };
      });
    });

    it('hands the first account back to the provider and drops its saved approvals', async () => {
      const target = location(await GET(request(`?state=${STATE}&code=auth-code`)));

      expect(mocks.revoke).toHaveBeenCalledTimes(1);
      expect(mocks.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'first-account-refresh',
        'refresh_token',
      );
      expect(mocks.approvalsTx.execute).toHaveBeenLastCalledWith(
        expect.stringMatching(
          /delete from public\.connector_tool_permissions[\s\S]*level <> 'blocked'/,
        ),
        ['user-1', 'linear'],
      );
      expect(mocks.purgeCache).toHaveBeenCalledTimes(1);
      expect(target.searchParams.get('status')).toBe('connected');
      expect(target.searchParams.get('previous')).toBe('removed');
    });

    it('connects nothing when the approvals of the first account cannot be cleared', async () => {
      mocks.approvalsTx.execute.mockRejectedValue(new Error('lock timeout'));

      const target = location(await GET(request(`?state=${STATE}&code=auth-code`)));

      expect(target.searchParams.get('status')).toBe('failed');
      expect(target.searchParams.get('previous')).toBeNull();
      expect(mocks.revoke).not.toHaveBeenCalled();
      expect(mocks.audit).not.toHaveBeenCalled();
    });

    it('says the first account keeps its access when the provider does not confirm', async () => {
      mocks.revoke.mockResolvedValue(false);
      const target = location(await GET(request(`?state=${STATE}&code=auth-code`)));

      expect(target.searchParams.get('status')).toBe('connected');
      expect(target.searchParams.get('previous')).toBe('remains');
    });

    it('says approvals were cleared, and revokes nothing, when the account cannot be told', async () => {
      mocks.upsertGrant.mockResolvedValue({ stored: true, replaced: 'unknown' });
      const target = location(await GET(request(`?state=${STATE}&code=auth-code`)));

      expect(target.searchParams.get('status')).toBe('connected');
      expect(target.searchParams.get('previous')).toBe('unknown');
      expect(mocks.revoke).not.toHaveBeenCalled();
      expect(mocks.purgeCache).toHaveBeenCalledTimes(1);
      expect(mocks.audit).toHaveBeenCalledTimes(1);
    });

    it('revokes nothing when the same account signed in again', async () => {
      mocks.upsertGrant.mockResolvedValue({ stored: true, replaced: null });
      const target = location(await GET(request(`?state=${STATE}&code=auth-code`)));

      expect(mocks.revoke).not.toHaveBeenCalled();
      expect(mocks.approvalsTx.execute).not.toHaveBeenCalled();
      expect(target.searchParams.get('previous')).toBeNull();
    });
  });

  it('never reflects a token, code, or state into the response', async () => {
    mocks.consumePending.mockResolvedValue(pending());
    mocks.exchange.mockResolvedValue({
      accessToken: 'access-token-value',
      refreshToken: 'refresh-token-value',
      tokenType: 'Bearer',
      accessTokenExpiresAt: null,
      grantedScopes: ['read'],
      accountLabel: null,
    });

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    const body = await response.text();
    const serialized = `${body} ${response.headers.get('location')} ${JSON.stringify([
      ...response.headers.entries(),
    ])}`;
    for (const secret of ['access-token-value', 'refresh-token-value', 'auth-code', STATE]) {
      expect(serialized).not.toContain(secret);
    }
    const logged = JSON.stringify(mocks.warn.mock.calls);
    for (const secret of ['access-token-value', 'refresh-token-value', 'auth-code', STATE]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('rejects a state that is unknown, expired, or already consumed', async () => {
    mocks.consumePending.mockResolvedValue(null);

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).searchParams.get('status')).toBe('invalid_state');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('rejects a malformed state before touching the store', async () => {
    const response = await GET(request('?state=short&code=auth-code'));

    expect(location(response).searchParams.get('status')).toBe('invalid_state');
    expect(mocks.consumePending).not.toHaveBeenCalled();
  });

  it('refuses to bind a grant when the callback arrives on a different account', async () => {
    mocks.consumePending.mockImplementation(async (_state: string, userId: string) =>
      userId === 'victim-user' ? pending({ userId: 'victim-user' }) : null,
    );

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(mocks.consumePending).toHaveBeenCalledWith(STATE, 'user-1');
    expect(location(response).searchParams.get('status')).toBe('invalid_state');
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(mocks.upsertGrant).not.toHaveBeenCalled();
  });

  it('consumes the state BEFORE a denial, so the callback cannot be replayed', async () => {
    mocks.consumePending.mockResolvedValue(pending());

    const response = await GET(request(`?state=${STATE}&error=access_denied`));

    expect(mocks.consumePending).toHaveBeenCalledTimes(1);
    expect(location(response).searchParams.get('status')).toBe('denied');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('refuses a redirect_uri this deployment no longer issues', async () => {
    mocks.consumePending.mockResolvedValue(
      pending({ redirectUri: 'https://old.example.com/api/connectors/oauth/callback' }),
    );

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).searchParams.get('status')).toBe('unavailable');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('refuses when the provider was de-configured mid-flow', async () => {
    mocks.consumePending.mockResolvedValue(pending({ connectorId: 'notion' }));

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).searchParams.get('status')).toBe('unavailable');
    expect(mocks.exchange).not.toHaveBeenCalled();
  });

  it('reports a coarse failure when the token exchange is rejected', async () => {
    mocks.consumePending.mockResolvedValue(pending());
    mocks.exchange.mockRejectedValue(
      new mocks.ConnectorOAuthTokenError('bad', 400, 'invalid_grant'),
    );

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).searchParams.get('status')).toBe('failed');
    expect(mocks.upsertGrant).not.toHaveBeenCalled();
  });

  it('honours a sanitized return path from the pending row', async () => {
    mocks.consumePending.mockResolvedValue(pending({ returnPath: '//evil.test' }));
    mocks.exchange.mockResolvedValue({
      accessToken: 'a',
      refreshToken: null,
      tokenType: 'Bearer',
      accessTokenExpiresAt: null,
      grantedScopes: [],
    });

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    const target = location(response);
    expect(target.origin).toBe('https://app.example.com');
    expect(target.pathname).toBe('/connectors');
  });

  it('refuses a stored return path the URL parser would collapse into another origin', async () => {
    mocks.consumePending.mockResolvedValue(pending({ returnPath: '/\t/evil.test' }));
    mocks.exchange.mockResolvedValue({
      accessToken: 'a',
      refreshToken: null,
      tokenType: 'Bearer',
      accessTokenExpiresAt: null,
      grantedScopes: [],
    });

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    const target = location(response);
    expect(target.origin).toBe('https://app.example.com');
    expect(target.pathname).toBe('/connectors');
  });

  it('sends a signed-out browser to login without consuming the state', async () => {
    mocks.authUser.mockRejectedValue(new Error('unauthenticated'));

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(location(response).pathname).toBe('/login');
    expect(mocks.consumePending).not.toHaveBeenCalled();
  });
});

describe('GET /api/connectors/oauth/callback while connectors are coming soon', () => {
  beforeEach(() => {
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('spends the state, exchanges no code and stores no grant', async () => {
    mocks.consumePending.mockResolvedValue(pending());

    const response = await GET(request(`?state=${STATE}&code=auth-code`));

    expect(mocks.consumePending).toHaveBeenCalledWith(STATE, 'user-1');
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(mocks.upsertGrant).not.toHaveBeenCalled();
    const target = location(response);
    expect(target.pathname).toBe('/connectors');
    expect(target.searchParams.get('status')).toBe('unavailable');
    expect(target.searchParams.get('connector')).toBe('linear');
  });
});

type RlsDbModule = typeof import('@/lib/server/rls-db');
type ConnectorPolicyGateModule = typeof import('@/lib/services/connector-policy-gate');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db: {}, userId: 'user-1', organizationId: null })),
}));
vi.mock('@/lib/services/connector-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ConnectorPolicyGateModule>()),
  evaluateConnectorPolicyForUser: vi.fn(async () => ({ allowed: true })),
}));

type ImportedModule0 = typeof import('@/lib/connectors/oauth-store');
