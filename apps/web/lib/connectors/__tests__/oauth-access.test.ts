import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/connectors/oauth-store');
type McpDiscoveryModule = typeof import('@/lib/connectors/mcp-discovery');
type McpCustomConnectionsModule = typeof import('@/lib/connectors/mcp-custom-connections');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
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
  class ConnectorGrantDecryptionError extends Error {
    constructor() {
      super('undecryptable');
      this.name = 'ConnectorGrantDecryptionError';
    }
  }
  class ConnectorGrantLockTimeoutError extends Error {
    constructor() {
      super('lock timeout');
      this.name = 'ConnectorGrantLockTimeoutError';
    }
  }
  return {
    getGrant: vi.fn(),
    updateTokens: vi.fn(),
    revokeGrant: vi.fn(),
    markReauthorization: vi.fn(),
    liveSiblings: vi.fn(),
    clientSiblings: vi.fn(),
    captureGrant: vi.fn(),
    cancelPending: vi.fn(),
    listRevocable: vi.fn(),
    refresh: vi.fn(),
    refreshDiscovered: vi.fn(),
    revokeDiscovered: vi.fn(),
    customClient: vi.fn(),
    record: vi.fn(),
    removeGoogleResults: vi.fn(),
    revokeAtProvider: vi.fn(),
    getProvider: vi.fn(),
    dbQuery: vi.fn(),
    ConnectorOAuthTokenError,
    ConnectorGrantDecryptionError,
    ConnectorGrantLockTimeoutError,
  };
});

const MockTokenError = mocks.ConnectorOAuthTokenError;
const MockDecryptionError = mocks.ConnectorGrantDecryptionError;

vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  ConnectorGrantDecryptionError: mocks.ConnectorGrantDecryptionError,
  ConnectorGrantLockTimeoutError: mocks.ConnectorGrantLockTimeoutError,
  withLockedConnectorOAuthGrant: async (
    userId: string,
    connectorId: string,
    accountKey: string,
    run: (locked: unknown) => Promise<unknown>,
  ) =>
    run({
      grant: await mocks.getGrant(userId, connectorId, accountKey),
      saveTokens: (tokens: unknown) => mocks.updateTokens(userId, connectorId, tokens, accountKey),
      revoke: () => mocks.revokeGrant(userId, connectorId, accountKey),
      markReauthorizationRequired: () => mocks.markReauthorization(userId, connectorId, accountKey),
    }),
  captureAndRevokeConnectorOAuthGrants: (...a: unknown[]) => mocks.captureGrant(...a),
  cancelPendingConnectorAuthorizations: (...a: unknown[]) => mocks.cancelPending(...a),
  getConnectorOAuthGrant: (...a: unknown[]) => mocks.getGrant(...a),
  updateConnectorOAuthGrantTokens: (...a: unknown[]) => mocks.updateTokens(...a),
  revokeConnectorOAuthGrant: (...a: unknown[]) => mocks.revokeGrant(...a),
  listRevocableConnectorTokens: (...a: unknown[]) => mocks.listRevocable(...a),
  listOtherLiveConnectorOAuthGrants: (...a: unknown[]) => mocks.liveSiblings(...a),
  createPendingAuthorization: vi.fn(),
  upsertConnectorOAuthGrant: vi.fn(),
}));

vi.mock('@/lib/connectors/oauth-client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ConnectorOAuthTokenError: mocks.ConnectorOAuthTokenError,
  refreshAccessToken: (...a: unknown[]) => mocks.refresh(...a),
  revokeTokenAtProvider: (...a: unknown[]) => mocks.revokeAtProvider(...a),
  TOKEN_REQUEST_TIMEOUT_MS: 10_000,
}));

vi.mock('@/lib/connectors/google-disconnect-results', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  removeDisconnectedGoogleResults: (...a: unknown[]) => mocks.removeGoogleResults(...a),
}));

vi.mock('@/lib/connectors/oauth-registry', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getConnectorOAuthProvider: (...a: unknown[]) => mocks.getProvider(...a),
  connectorsSharingOAuthClient: (...a: unknown[]) => mocks.clientSiblings(...a),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({ privileged: true, query: (...a: unknown[]) => mocks.dbQuery(...a) }),
}));
vi.mock('@/lib/services/notification-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordNotification: (...a: unknown[]) => mocks.record(...a),
}));

vi.mock('@/lib/connectors/mcp-discovery', async (importOriginal) => ({
  ...(await importOriginal<McpDiscoveryModule>()),
  refreshDiscoveredGrant: mocks.refreshDiscovered,
  revokeDiscoveredGrant: mocks.revokeDiscovered,
}));

vi.mock('@/lib/connectors/mcp-custom-connections', async (importOriginal) => ({
  ...(await importOriginal<McpCustomConnectionsModule>()),
  getCustomConnectorOAuthClient: mocks.customClient,
}));

import {
  connectorUnreachableMessage,
  disconnectConnectorOAuthGrant,
  disconnectNotice,
  resolveConnectorAccessToken,
  revokeAllConnectorTokensAtProviders,
  vendorRevocationNotice,
} from '../oauth-access';

const PROVIDER = {
  connectorId: 'linear',
  displayName: 'Linear',
  tokenUrl: 'https://auth.example.com/token',
  mcpUrl: 'https://mcp.example.com/mcp',
  revocationUrl: undefined as string | undefined,
};

function grant(overrides: Record<string, unknown> = {}) {
  return {
    connectorId: 'linear',
    accessToken: 'live-access',
    refreshToken: 'live-refresh',
    tokenType: 'Bearer',
    grantedScopes: ['read'],
    accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
    tokenEndpoint: 'https://auth.example.com/token',
    connectedAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    accountKey: 'default',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getProvider.mockReturnValue(PROVIDER);
  mocks.revokeGrant.mockResolvedValue(true);
  mocks.markReauthorization.mockResolvedValue(true);
  mocks.liveSiblings.mockResolvedValue([]);
  mocks.clientSiblings.mockReturnValue([]);
  mocks.listRevocable.mockResolvedValue([]);
  mocks.cancelPending.mockResolvedValue(undefined);
  mocks.captureGrant.mockImplementation(async (...args: unknown[]) => ({
    disconnected: true,
    tokens: await mocks.listRevocable(...args),
    incomplete: false,
  }));
  mocks.updateTokens.mockResolvedValue(undefined);
  mocks.record.mockResolvedValue({ recorded: true });
  mocks.customClient.mockResolvedValue(null);
});

function revocable(overrides: Record<string, unknown> = {}) {
  return {
    accountKey: 'default',
    token: 'live-refresh',
    tokenTypeHint: 'refresh_token',
    companionAccessToken: null,
    issuer: null,
    mcpUrl: null,
    ...overrides,
  };
}

describe('resolveConnectorAccessToken', () => {
  it('reports not-configured when there is neither an OAuth app nor an MCP endpoint', async () => {
    mocks.getProvider.mockReturnValue(null);
    await expect(resolveConnectorAccessToken('u1', 'salesforce')).resolves.toEqual({
      status: 'not-configured',
    });
    expect(mocks.getGrant).not.toHaveBeenCalled();
  });

  it('looks for a grant when the connector has a discoverable MCP endpoint', async () => {
    mocks.getProvider.mockReturnValue(null);
    mocks.getGrant.mockResolvedValue(null);
    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
      status: 'not-connected',
    });
    expect(mocks.getGrant).toHaveBeenCalled();
  });

  it('reports not-connected when the user never authorized', async () => {
    mocks.getGrant.mockResolvedValue(null);
    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
      status: 'not-connected',
    });
  });

  it('returns a live token without touching the token endpoint', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toMatchObject({
      status: 'ready',
      accessToken: 'live-access',
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('refreshes a token inside the expiry skew and persists the result', async () => {
    mocks.getGrant.mockResolvedValue(grant({ accessTokenExpiresAt: new Date(Date.now() + 5_000) }));
    mocks.refresh.mockResolvedValue({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
      tokenType: 'Bearer',
      accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
      grantedScopes: ['read'],
    });

    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toMatchObject({
      status: 'ready',
      accessToken: 'fresh-access',
    });
    expect(mocks.updateTokens).toHaveBeenCalledWith(
      'u1',
      'linear',
      expect.objectContaining({ accessToken: 'fresh-access' }),
      'default',
    );
  });

  it('hands a caller that saw the old token the one the other refresh already stored', async () => {
    const expired = grant({ accessTokenExpiresAt: new Date(Date.now() + 5_000) });
    let stored = expired;
    // The unlocked read (no account key) is what a caller took before the other
    // refresh committed; the locked read sees whatever is stored by then.
    mocks.getGrant.mockImplementation(
      async (_user: string, _connector: string, account?: string) =>
        account === undefined ? expired : stored,
    );
    mocks.updateTokens.mockImplementation(
      async (_user: string, _connector: string, tokens: Record<string, unknown>) => {
        stored = grant({ ...tokens, accessTokenExpiresAt: tokens['accessTokenExpiresAt'] });
      },
    );
    mocks.refresh.mockResolvedValue({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
      tokenType: 'Bearer',
      accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
      grantedScopes: ['read'],
    });

    const first = await resolveConnectorAccessToken('u1', 'linear');
    const second = await resolveConnectorAccessToken('u1', 'linear');

    expect(first).toMatchObject({ status: 'ready', accessToken: 'fresh-access' });
    expect(second).toMatchObject({ status: 'ready', accessToken: 'fresh-access' });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(mocks.updateTokens).toHaveBeenCalledTimes(1);
  });

  it('forces a refresh after a 401 even when the token looks unexpired', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.refresh.mockResolvedValue({
      accessToken: 'fresh-access',
      refreshToken: null,
      tokenType: 'Bearer',
      accessTokenExpiresAt: null,
      grantedScopes: ['read'],
    });

    const result = await resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true });

    expect(result).toMatchObject({ status: 'ready', accessToken: 'fresh-access' });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps a grant with nothing to refresh with, marked as needing reauthorization', async () => {
    mocks.getGrant.mockResolvedValue(grant({ refreshToken: null }));

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'reauthorization-required', reason: 'expired' });
    expect(mocks.markReauthorization).toHaveBeenCalledWith('u1', 'linear', 'default');
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
  });

  it('answers a grant already marked for reauthorization without locking or notifying again', async () => {
    mocks.getGrant.mockResolvedValue(
      grant({ refreshToken: null, accessTokenExpiresAt: new Date(Date.now() - 1_000) }),
    );

    for (let call = 0; call < 2; call += 1) {
      await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
        status: 'reauthorization-required',
        reason: 'expired',
      });
    }
    expect(mocks.getGrant).toHaveBeenCalledTimes(2);
    expect(mocks.markReauthorization).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  // WEB-GOOGLE-DISCONNECT-REVOKES-SIBLINGS-01: a provider-side revoke of a shared client made
  // every sibling's refresh fail with invalid_grant, and each sibling's grant was then deleted,
  // so Drive and Calendar vanished from the connector list instead of asking to reconnect.
  it('keeps the grant, marked as needing reauthorization, when the provider says invalid_grant', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.refresh.mockRejectedValue(new MockTokenError('dead', 400, 'invalid_grant'));

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'reauthorization-required', reason: 'refresh-failed' });
    expect(mocks.markReauthorization).toHaveBeenCalledWith('u1', 'linear', 'default');
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(
      expect.objectContaining({ privileged: true }),
      expect.objectContaining({
        userId: 'u1',
        category: 'connector',
        title: 'Reconnect Linear',
        target: { kind: 'settings', id: 'connectors' },
        dedupeKey: expect.stringMatching(/^connector-expired:linear:\d{4}-\d{2}-\d{2}$/),
      }),
    );
  });

  it('tells the user nothing when the grant was already gone', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.markReauthorization.mockResolvedValue(false);
    mocks.refresh.mockRejectedValue(new MockTokenError('dead', 400, 'invalid_grant'));

    await resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true });

    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('KEEPS the grant when the refresh failed transiently', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.refresh.mockRejectedValue(new MockTokenError('bad gateway', 502, null));

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'unreachable' });
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it.each([
    ['a timeout', new MockTokenError('Token endpoint auth.example.com did not answer', 504, null)],
    ['rate limiting', new MockTokenError('slow down', 429, null)],
    ['a network failure', new TypeError('fetch failed')],
  ])('reports the connector unreachable, not expired, after %s', async (_label, error) => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.refresh.mockRejectedValue(error);

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'unreachable' });
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
  });

  it('still asks for reconnection when the provider definitively refuses the client', async () => {
    mocks.getGrant.mockResolvedValue(grant());
    mocks.refresh.mockRejectedValue(new MockTokenError('bad client', 401, 'invalid_client'));

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'reauthorization-required', reason: 'refresh-failed' });
  });

  it('reports the connector unreachable when another refresh holds the grant too long', async () => {
    mocks.getGrant
      .mockResolvedValueOnce(grant({ accessTokenExpiresAt: new Date(0) }))
      .mockRejectedValueOnce(new mocks.ConnectorGrantLockTimeoutError());

    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
      status: 'unreachable',
    });
  });

  it('reports a discovered connector unreachable when its refresh failed transiently', async () => {
    mocks.getProvider.mockReturnValue(null);
    mocks.getGrant.mockResolvedValue(
      grant({ mcpUrl: 'https://mcp.example.test/mcp', issuer: 'https://auth.example.test' }),
    );
    mocks.refreshDiscovered.mockResolvedValue({ status: 'failed', message: 'network' });

    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({ status: 'unreachable' });
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('words a transient failure as a retry, never as an expiry', () => {
    expect(connectorUnreachableMessage('Linear')).toBe(
      "Couldn't reach Linear just now. It is still connected, so try again in a moment.",
    );
  });

  it('asks for reconnection when the stored ciphertext cannot be decrypted', async () => {
    mocks.getGrant.mockRejectedValue(new MockDecryptionError());

    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
      status: 'reauthorization-required',
      reason: 'undecryptable',
    });
  });

  it('refreshes a self-service grant without operator OAuth configuration', async () => {
    mocks.getProvider.mockReturnValue(null);
    mocks.getGrant.mockResolvedValue(
      grant({
        mcpUrl: 'https://mcp.example.test/mcp',
        issuer: 'https://auth.example.test',
      }),
    );
    const tokens = {
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
      tokenType: 'Bearer',
      grantedScopes: ['read'],
      accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
    };
    mocks.refreshDiscovered.mockResolvedValue({ status: 'refreshed', ...tokens });
    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toMatchObject({
      status: 'ready',
      accessToken: 'fresh-access',
    });
    expect(mocks.refreshDiscovered).toHaveBeenCalledWith({
      mcpUrl: 'https://mcp.example.test/mcp',
      issuer: 'https://auth.example.test',
      refreshToken: 'live-refresh',
      tokenType: 'Bearer',
      grantedScopes: ['read'],
    });
    expect(mocks.updateTokens).toHaveBeenCalledWith('u1', 'linear', tokens, 'default');
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('marks a discovered grant for reauthorization when the authorization server changes', async () => {
    mocks.getProvider.mockReturnValue(null);
    mocks.getGrant.mockResolvedValue(
      grant({
        mcpUrl: 'https://mcp.example.test/mcp',
        issuer: 'https://auth.example.test',
      }),
    );
    mocks.refreshDiscovered.mockResolvedValue({ status: 'authorization-server-changed' });
    await expect(
      resolveConnectorAccessToken('u1', 'linear', { forceRefresh: true }),
    ).resolves.toEqual({
      status: 'reauthorization-required',
      reason: 'refresh-failed',
    });
    expect(mocks.markReauthorization).toHaveBeenCalledWith('u1', 'linear', 'default');
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
    expect(mocks.updateTokens).not.toHaveBeenCalled();
  });
});

describe('disconnectConnectorOAuthGrant', () => {
  it('does not refresh when a previously observed grant is gone at lock acquisition', async () => {
    mocks.getGrant
      .mockResolvedValueOnce(grant({ accessTokenExpiresAt: new Date(0) }))
      .mockResolvedValueOnce(null);
    await expect(resolveConnectorAccessToken('u1', 'linear')).resolves.toEqual({
      status: 'reauthorization-required',
      reason: 'refresh-failed',
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.updateTokens).not.toHaveBeenCalled();
  });

  it('revokes locally even when the provider exposes no revocation endpoint', async () => {
    mocks.getProvider.mockReturnValue({ ...PROVIDER, revocationUrl: undefined });
    mocks.listRevocable.mockResolvedValue([revocable()]);

    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: {
        status: 'not-revoked',
        reason: 'no-revocation-endpoint',
        manageUrl: null,
      },
    });
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'linear', undefined);
  });

  it('takes back what a Google connector returned once its grant is gone', async () => {
    mocks.getProvider.mockReturnValue({ ...PROVIDER, revocationUrl: undefined });
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.removeGoogleResults.mockResolvedValueOnce('pending');

    const outcome = await disconnectConnectorOAuthGrant('u1', 'gmail');

    expect(mocks.removeGoogleResults).toHaveBeenCalledWith('u1', 'gmail');
    expect(mocks.captureGrant.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.removeGoogleResults.mock.invocationCallOrder[0]!,
    );
    expect(outcome.googleResults).toBe('pending');
    const notice = disconnectNotice('Gmail', outcome, 'web');
    expect(notice).toContain('access was not revoked at');
    expect(notice).toContain('What Gmail sent is still being removed');
  });

  it('revokes the captured refresh token after local removal', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'revoked' },
    });

    expect(mocks.revokeAtProvider).toHaveBeenCalledWith(
      expect.anything(),
      'live-refresh',
      'refresh_token',
    );
    expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'linear', undefined);
  });

  // WEB-GOOGLE-DISCONNECT-REVOKES-SIBLINGS-01: Google's revocation ends the user's whole grant
  // for the client, so revoking Gmail's token signed Drive, Calendar and Contacts out too.
  it('keeps provider access while another connected connector shares the OAuth client', async () => {
    mocks.getProvider.mockImplementation((id: string) => ({
      ...PROVIDER,
      connectorId: id,
      displayName: id === 'google-drive' ? 'Google Drive' : 'Gmail',
      revocationUrl: 'https://auth.example.com/revoke',
    }));
    mocks.clientSiblings.mockReturnValue(['google-drive', 'google-calendar']);
    mocks.liveSiblings.mockResolvedValue(['google-drive']);
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(disconnectConnectorOAuthGrant('u1', 'gmail')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'kept-for-shared-client', sharedWith: ['Google Drive'] },
    });
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'gmail', undefined);
    expect(mocks.liveSiblings).toHaveBeenCalledWith('u1', 'gmail', {
      connectorIds: ['google-drive', 'google-calendar'],
      accountLabels: [null],
    });
  });

  it('revokes at the provider once no other connected connector shares the client', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.clientSiblings.mockReturnValue(['google-drive']);
    mocks.liveSiblings.mockResolvedValue([]);
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(disconnectConnectorOAuthGrant('u1', 'gmail')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'revoked' },
    });
    expect(mocks.revokeAtProvider).toHaveBeenCalledOnce();
  });

  // CONNECTOR-SIBLING-CHECK-IGNORES-ACCOUNT-01: a skipped discovered token was deleted locally
  // and could never be revoked; discovered grants are revoked token by token.
  it('revokes a discovered token even while a same-issuer connector stays connected', async () => {
    mocks.getProvider.mockReturnValue(null);
    mocks.listRevocable.mockResolvedValue([
      revocable({ issuer: 'https://auth.atlassian.example', mcpUrl: 'https://mcp.example/v2/mcp' }),
    ]);
    mocks.liveSiblings.mockResolvedValue(['confluence']);
    mocks.revokeDiscovered.mockResolvedValue({ status: 'revoked' });

    await expect(disconnectConnectorOAuthGrant('u1', 'jira')).resolves.toMatchObject({
      vendorRevocation: { status: 'revoked' },
    });
    expect(mocks.revokeDiscovered).toHaveBeenCalledOnce();
    expect(mocks.liveSiblings).not.toHaveBeenCalled();
  });

  it('asks for siblings on the provider accounts of the grants it removed', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.clientSiblings.mockReturnValue(['google-drive']);
    mocks.liveSiblings.mockResolvedValue([]);
    mocks.listRevocable.mockResolvedValue([revocable({ accountLabel: 'a@example.test' })]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(disconnectConnectorOAuthGrant('u1', 'gmail')).resolves.toMatchObject({
      vendorRevocation: { status: 'revoked' },
    });
    expect(mocks.liveSiblings).toHaveBeenCalledWith('u1', 'gmail', {
      connectorIds: ['google-drive'],
      accountLabels: ['a@example.test'],
    });
  });

  it('keeps provider access when it cannot tell whether a sibling is connected', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.clientSiblings.mockReturnValue(['google-drive']);
    mocks.liveSiblings.mockRejectedValue(new Error('database unavailable'));
    mocks.listRevocable.mockResolvedValue([revocable()]);

    await expect(disconnectConnectorOAuthGrant('u1', 'gmail')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'not-revoked', reason: 'failed', manageUrl: null },
    });
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
  });

  it('hands back every connected account credential, not only the default one', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.listRevocable.mockResolvedValue([
      revocable({ accountKey: 'work', token: 'work-refresh' }),
      revocable({
        accountKey: 'personal',
        token: 'personal-access',
        tokenTypeHint: 'access_token',
      }),
    ]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await disconnectConnectorOAuthGrant('u1', 'linear');

    expect(mocks.listRevocable).toHaveBeenCalledWith('u1', 'linear', undefined);
    expect(mocks.revokeAtProvider.mock.calls.map((call) => call[1])).toEqual([
      'work-refresh',
      'personal-access',
    ]);
  });

  it('revokes only the named account when one is given', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.listRevocable.mockResolvedValue([
      revocable({ accountKey: 'work', token: 'work-refresh' }),
    ]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await disconnectConnectorOAuthGrant('u1', 'linear', 'work');

    expect(mocks.listRevocable).toHaveBeenCalledWith('u1', 'linear', 'work');
    expect(mocks.revokeAtProvider).toHaveBeenCalledTimes(1);
    expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'linear', 'work');
  });

  it('cancels the authorizations still in flight before it removes the grants', async () => {
    const order: string[] = [];
    mocks.cancelPending.mockImplementation(async () => {
      order.push('cancel');
    });
    mocks.captureGrant.mockImplementation(async () => {
      order.push('capture');
      return { disconnected: true, tokens: [], incomplete: false };
    });

    await disconnectConnectorOAuthGrant('u1', 'linear', 'work');

    expect(mocks.cancelPending).toHaveBeenCalledWith('u1', 'linear', 'work');
    expect(order).toEqual(['cancel', 'capture']);
  });

  it('does not call the provider when the local transaction fails', async () => {
    mocks.captureGrant.mockRejectedValue(new Error('commit failed'));
    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).rejects.toThrow('commit failed');
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
  });

  it('does not retry or contact the provider after an uncertain commit acknowledgement', async () => {
    let locallyRemoved = false;
    mocks.captureGrant.mockImplementation(async () => {
      locallyRemoved = true;
      throw new Error('commit acknowledgement lost');
    });
    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).rejects.toThrow(
      'commit acknowledgement lost',
    );
    expect(locallyRemoved).toBe(true);
    expect(mocks.captureGrant).toHaveBeenCalledTimes(1);
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    expect(mocks.revokeDiscovered).not.toHaveBeenCalled();
    expect(mocks.revokeGrant).not.toHaveBeenCalled();
  });

  it('reports unexpected provider exceptions after completing local removal', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.revokeAtProvider.mockRejectedValue(new Error('unexpected provider error'));
    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'not-revoked', reason: 'failed', manageUrl: null },
    });
  });

  it('reports unreadable or missing captured credentials as unconfirmed upstream', async () => {
    mocks.captureGrant.mockResolvedValue({ disconnected: true, tokens: [], incomplete: true });
    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'not-revoked', reason: 'failed', manageUrl: null },
    });
  });

  it('attempts a captured access fallback but keeps unreadable refresh cleanup unconfirmed', async () => {
    mocks.captureGrant.mockResolvedValue({
      disconnected: true,
      tokens: [revocable({ token: 'fallback-access', tokenTypeHint: 'access_token' })],
      incomplete: true,
    });
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'not-revoked', reason: 'failed', manageUrl: null },
    });
    expect(mocks.revokeAtProvider).toHaveBeenCalledOnce();
    expect(mocks.revokeAtProvider).toHaveBeenCalledWith(
      expect.anything(),
      'fallback-access',
      'access_token',
    );
  });

  it('sends one discovered access fallback without duplicating it as a companion', async () => {
    mocks.captureGrant.mockResolvedValue({
      disconnected: true,
      tokens: [
        revocable({
          token: 'fallback-access',
          tokenTypeHint: 'access_token',
          issuer: 'https://auth.vendor.test',
          mcpUrl: 'https://mcp.vendor.test/mcp',
        }),
      ],
      incomplete: true,
    });
    mocks.getProvider.mockReturnValue(null);
    mocks.revokeDiscovered.mockResolvedValue({ status: 'revoked' });

    await expect(disconnectConnectorOAuthGrant('u1', 'custom:abc')).resolves.toEqual({
      disconnected: true,
      vendorRevocation: { status: 'not-revoked', reason: 'failed', manageUrl: null },
    });
    expect(mocks.revokeDiscovered).toHaveBeenCalledOnce();
    expect(mocks.revokeDiscovered).toHaveBeenCalledWith({
      issuer: 'https://auth.vendor.test',
      client: null,
      tokens: [{ token: 'fallback-access', tokenTypeHint: 'access_token' }],
    });
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
  });

  it('waits for the capture transaction result before attempting provider revocation', async () => {
    let finish!: (result: {
      disconnected: boolean;
      tokens: ReturnType<typeof revocable>[];
      incomplete: boolean;
    }) => void;
    mocks.captureGrant.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.revokeAtProvider.mockResolvedValue(true);
    const pending = disconnectConnectorOAuthGrant('u1', 'linear');
    expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    finish({
      disconnected: true,
      tokens: [revocable({ token: 'rotated-refresh' })],
      incomplete: false,
    });
    await pending;
    expect(mocks.revokeAtProvider).toHaveBeenCalledWith(
      expect.anything(),
      'rotated-refresh',
      'refresh_token',
    );
  });

  it('reports a provider that refused the revocation', async () => {
    mocks.getProvider.mockReturnValue({
      ...PROVIDER,
      revocationUrl: 'https://auth.example.com/revoke',
    });
    mocks.listRevocable.mockResolvedValue([revocable()]);
    mocks.revokeAtProvider.mockResolvedValue(false);

    const outcome = await disconnectConnectorOAuthGrant('u1', 'linear');

    expect(outcome.vendorRevocation).toEqual({
      status: 'not-revoked',
      reason: 'failed',
      manageUrl: null,
    });
    expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'linear', undefined);
  });

  it('has nothing to report for an already disconnected grant', async () => {
    mocks.captureGrant.mockResolvedValue({ disconnected: false, tokens: [], incomplete: false });

    await expect(disconnectConnectorOAuthGrant('u1', 'linear')).resolves.toEqual({
      disconnected: false,
      vendorRevocation: { status: 'nothing-to-revoke' },
    });
  });

  describe('a directory or custom MCP grant', () => {
    const discovered = revocable({
      token: 'vendor-refresh',
      companionAccessToken: 'vendor-access',
      issuer: 'https://auth.vendor.test',
      mcpUrl: 'https://mcp.vendor.test/mcp',
    });

    beforeEach(() => {
      mocks.getProvider.mockReturnValue(null);
      mocks.listRevocable.mockResolvedValue([discovered]);
    });

    it('revokes captured refresh and access tokens after local removal', async () => {
      const order: string[] = [];
      mocks.revokeDiscovered.mockImplementation(async () => {
        order.push('vendor');
        return { status: 'revoked' };
      });
      mocks.captureGrant.mockImplementation(async () => {
        order.push('local');
        return { disconnected: true, tokens: [discovered], incomplete: false };
      });
      mocks.customClient.mockResolvedValue({ clientId: 'own-client', clientSecret: 'own-secret' });

      await expect(disconnectConnectorOAuthGrant('u1', 'custom:abc')).resolves.toEqual({
        disconnected: true,
        vendorRevocation: { status: 'revoked' },
      });
      expect(mocks.revokeDiscovered).toHaveBeenCalledWith({
        issuer: 'https://auth.vendor.test',
        client: { clientId: 'own-client', clientSecret: 'own-secret' },
        tokens: [
          { token: 'vendor-refresh', tokenTypeHint: 'refresh_token' },
          { token: 'vendor-access', tokenTypeHint: 'access_token' },
        ],
      });
      expect(mocks.customClient).toHaveBeenCalledWith('u1', 'custom:abc');
      expect(order).toEqual(['local', 'vendor']);
      expect(mocks.revokeAtProvider).not.toHaveBeenCalled();
    });

    it('deletes its copy and names where to remove access when the issuer offers no revocation', async () => {
      mocks.revokeDiscovered.mockResolvedValue({
        status: 'unsupported',
        manageUrl: 'https://vendor.test/settings/apps',
      });

      const outcome = await disconnectConnectorOAuthGrant('u1', 'dir-record');

      expect(outcome).toEqual({
        disconnected: true,
        vendorRevocation: {
          status: 'not-revoked',
          reason: 'no-revocation-endpoint',
          manageUrl: 'https://vendor.test/settings/apps',
        },
      });
      expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'dir-record', undefined);
      expect(vendorRevocationNotice('Vendor', outcome.vendorRevocation)).toBe(
        'Disconnected here, but access was not revoked at Vendor, so access may remain until ' +
          'you remove it at https://vendor.test/settings/apps.',
      );
    });

    it('deletes its copy and says access may remain when the revocation fails', async () => {
      mocks.revokeDiscovered.mockResolvedValue({ status: 'failed', manageUrl: null });

      const outcome = await disconnectConnectorOAuthGrant('u1', 'dir-record');

      expect(outcome.disconnected).toBe(true);
      expect(mocks.captureGrant).toHaveBeenCalledWith('u1', 'dir-record', undefined);
      expect(vendorRevocationNotice('Vendor', outcome.vendorRevocation)).toBe(
        'Disconnected here, but Vendor did not confirm that it revoked access, so access may ' +
          'remain until you remove it in your Vendor account settings.',
      );
    });
  });

  it('says which connectors keep the shared sign-in alive', () => {
    expect(
      vendorRevocationNotice('Gmail', {
        status: 'kept-for-shared-client',
        sharedWith: ['Google Drive', 'Google Calendar'],
      }),
    ).toBe(
      'Disconnected here. Gmail signs in with the same app as Google Drive and Google Calendar, ' +
        'which stay connected, so access is removed at the provider only when you disconnect ' +
        'those too.',
    );
  });

  it('words the notice for a single connector left on the shared sign-in', () => {
    expect(
      vendorRevocationNotice('Google Calendar', {
        status: 'kept-for-shared-client',
        sharedWith: ['Gmail'],
      }),
    ).toBe(
      'Disconnected here. Google Calendar signs in with the same app as Gmail, which stays ' +
        'connected, so access is removed at the provider only when you disconnect it too.',
    );
  });
});

describe('revokeAllConnectorTokensAtProviders', () => {
  const google = { revocationUrl: 'https://oauth2.googleapis.com/revoke' };

  beforeEach(() => {
    mocks.dbQuery.mockReset();
    mocks.listRevocable.mockReset();
    mocks.revokeAtProvider.mockReset();
    mocks.getProvider.mockReset();
  });

  it('revokes every account of every connector that has a revocation endpoint', async () => {
    mocks.dbQuery.mockResolvedValue([{ connector_id: 'gmail' }, { connector_id: 'no-revoke' }]);
    mocks.getProvider.mockImplementation((id: string) => (id === 'gmail' ? google : {}));
    mocks.listRevocable.mockResolvedValue([
      revocable({ token: 'r1' }),
      revocable({ accountKey: 'work', token: 'r2' }),
    ]);
    mocks.revokeAtProvider.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(revokeAllConnectorTokensAtProviders('u1')).resolves.toEqual({
      attempted: 2,
      revoked: 1,
    });
    expect(mocks.listRevocable).toHaveBeenCalledWith('u1', 'gmail');
    expect(mocks.revokeAtProvider).toHaveBeenCalledTimes(2);
    expect(mocks.revokeAtProvider).toHaveBeenCalledWith(google, 'r2', 'refresh_token');
  });

  it('revokes directory and custom MCP grants at their issuer on erasure', async () => {
    mocks.dbQuery.mockResolvedValue([{ connector_id: 'custom:abc' }]);
    mocks.getProvider.mockReturnValue(null);
    mocks.customClient.mockResolvedValue(null);
    mocks.listRevocable.mockResolvedValue([
      revocable({ issuer: 'https://auth.vendor.test', mcpUrl: 'https://mcp.vendor.test/mcp' }),
    ]);
    mocks.revokeDiscovered.mockResolvedValue({ status: 'revoked' });

    await expect(revokeAllConnectorTokensAtProviders('u1')).resolves.toEqual({
      attempted: 1,
      revoked: 1,
    });
    expect(mocks.revokeDiscovered).toHaveBeenCalledWith(
      expect.objectContaining({ issuer: 'https://auth.vendor.test' }),
    );
  });

  it('counts a returned access fallback as one attempted account outcome, not complete grant cleanup', async () => {
    mocks.dbQuery.mockResolvedValue([{ connector_id: 'gmail' }]);
    mocks.getProvider.mockReturnValue(google);
    mocks.listRevocable.mockResolvedValue([
      revocable({ token: 'fallback-access', tokenTypeHint: 'access_token' }),
    ]);
    mocks.revokeAtProvider.mockResolvedValue(true);

    await expect(revokeAllConnectorTokensAtProviders('u1')).resolves.toEqual({
      attempted: 1,
      revoked: 1,
    });
    expect(mocks.revokeAtProvider).toHaveBeenCalledOnce();
    expect(mocks.revokeAtProvider).toHaveBeenCalledWith(google, 'fallback-access', 'access_token');
  });

  it('never throws when the grants cannot be read or a token cannot be listed', async () => {
    mocks.dbQuery.mockRejectedValueOnce(new Error('db down'));
    await expect(revokeAllConnectorTokensAtProviders('u1')).resolves.toEqual({
      attempted: 0,
      revoked: 0,
    });

    mocks.dbQuery.mockResolvedValue([{ connector_id: 'gmail' }]);
    mocks.getProvider.mockReturnValue(google);
    mocks.listRevocable.mockRejectedValue(new MockDecryptionError());
    await expect(revokeAllConnectorTokensAtProviders('u1')).resolves.toEqual({
      attempted: 0,
      revoked: 0,
    });
  });
});
