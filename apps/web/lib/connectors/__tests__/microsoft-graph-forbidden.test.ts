import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), fetch: vi.fn() }));

type OauthAccessModule = typeof import('@/lib/connectors/oauth-access');
type OauthRegistryModule = typeof import('@/lib/connectors/oauth-registry');
type EgressModule = typeof import('@/lib/egress-policy');

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OauthAccessModule>()),
  resolveConnectorAccessToken: mocks.resolve,
}));
vi.mock('@/lib/connectors/oauth-registry', async (importOriginal) => ({
  ...(await importOriginal<OauthRegistryModule>()),
  getConnectorOAuthProvider: () => ({
    displayName: 'OneDrive',
    scopes: [
      'openid',
      'offline_access',
      'https://graph.microsoft.com/User.Read',
      'https://graph.microsoft.com/Files.Read',
    ],
  }),
}));
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal<EgressModule>()),
  assertResolvedPublicHostname: vi.fn(async () => undefined),
  pinnedPublicFetch: mocks.fetch,
}));

import { executeGraphTool } from '../microsoft-graph';
import { parseConnectorAuthorizationRequired } from '../connect-required';

async function refusedRead(grantedScopes: string[]) {
  mocks.resolve.mockResolvedValue({
    status: 'ready',
    accessToken: 'token',
    tokenType: 'Bearer',
    grantedScopes,
  });
  return executeGraphTool('user-1', 'onedrive', 'read_file', { item_id: 'item-1' });
}

describe('a 403 from Microsoft Graph', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetch.mockResolvedValue(
      Response.json({ error: { message: 'Access denied to this item.' } }, { status: 403 }),
    );
  });

  it('asks for a reconnect when the grant lacks a permission the connector requests', async () => {
    const result = await refusedRead(['User.Read']);
    expect(parseConnectorAuthorizationRequired(result.content)).toMatchObject({
      connectorId: 'onedrive',
      toolName: 'read_file',
      reason: 'insufficient_scope',
    });
  });

  it.each([
    ['in the short spelling, without the sign-in scopes', ['User.Read', 'Files.Read']],
    ['in the full spelling', ['https://graph.microsoft.com/User.Read', 'Files.Read', 'openid']],
    ['without saying what it holds', []],
  ])('says what Graph said when the grant holds them all, %s', async (_how, granted) => {
    const result = await refusedRead(granted);
    expect(result).toMatchObject({ isError: true });
    expect(result.content).toBe('Access denied to this item.');
  });
});
