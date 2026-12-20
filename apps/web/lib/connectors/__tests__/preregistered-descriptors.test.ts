import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { connectorReleased } from '@agiworkforce/types';
import type { OAuthServerInfo } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type McpClientModule = typeof import('@modelcontextprotocol/client');

const discovery = vi.hoisted(() => ({
  byMcpUrl: new Map<string, unknown>(),
}));

type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@modelcontextprotocol/client', async (importOriginal) => {
  const actual = await importOriginal<McpClientModule>();
  return {
    ...actual,
    discoverOAuthServerInfo: async (mcpUrl: string | URL) => {
      const info = discovery.byMcpUrl.get(String(mcpUrl));
      if (!info) throw new Error('no authorization metadata recorded for this server');
      return info;
    },
  };
});

import firstPartyTargets from '../directory/sources/first-party.json';
import { getMcpEndpoint } from '../mcp-endpoints';
import { getAvailableConnectorIds } from '../available-connectors';
import {
  __resetConnectorOAuthRegistryCacheForTests,
  buildAuthorizationUrl,
  connectorOAuthCredentialEnvNames,
  getConnectorOAuthProvider,
} from '../oauth-registry';
import { describeConnectorSetup } from '../oauth-setup';
import { resolveRegistryAuthorization } from '../registry-authorization';

/**
 * The descriptors the founder pastes into CONNECTOR_OAUTH_PROVIDERS_JSON are the JSON blocks in
 * the setup document, read here verbatim so the document cannot drift from what the broker accepts.
 */
const SETUP_DOC = join(__dirname, '../../../../../docs/development/connectors-setup.md');

interface DocumentedDescriptor {
  connectorId: string;
  authorizationUrl: string;
  tokenUrl: string;
  mcpUrl: string;
  issuer?: string;
  scopes?: string[];
  tokenAuthMethod?: string;
  resourceIndicator?: boolean;
}

function documentedDescriptors(): DocumentedDescriptor[] {
  const markdown = readFileSync(SETUP_DOC, 'utf8');
  const descriptors: DocumentedDescriptor[] = [];
  for (const match of markdown.matchAll(/```json\n([\s\S]*?)```/g)) {
    const parsed: unknown = JSON.parse(match[1] ?? '');
    if (parsed && typeof parsed === 'object' && 'connectorId' in parsed) {
      descriptors.push(parsed as DocumentedDescriptor);
    }
  }
  return descriptors;
}

const REGISTERED_APP_CONNECTOR_IDS = [
  'asana',
  'docusign',
  'dropbox',
  'github-mcp',
  'hubspot',
  'microsoft-365',
  'onedrive',
  'outlook',
  'sharepoint',
  'slack',
  'teams',
];

const GRAPH_API_BASE = 'https://graph.microsoft.com/v1.0';
const ENTRA_ORGANIZATIONS = 'https://login.microsoftonline.com/organizations/v2.0';

/**
 * Each server's protected resource and authorization server metadata, read without signing in
 * on 2026-12-19 (only the fields the broker reads).
 */
const RECORDED_METADATA: Record<string, OAuthServerInfo> = {
  'https://mcp.slack.com/mcp': {
    authorizationServerUrl: 'https://mcp.slack.com',
    resourceMetadata: {
      resource: 'https://mcp.slack.com',
      authorization_servers: ['https://mcp.slack.com'],
    },
    authorizationServerMetadata: {
      issuer: 'https://mcp.slack.com',
      authorization_endpoint: 'https://slack.com/oauth/v2_user/authorize',
      token_endpoint: 'https://slack.com/api/oauth.v2.user.access',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post'],
    },
  },
  'https://api.githubcopilot.com/mcp/': {
    authorizationServerUrl: 'https://github.com/login/oauth',
    resourceMetadata: {
      resource: 'https://api.githubcopilot.com/mcp/',
      authorization_servers: ['https://github.com/login/oauth'],
    },
    authorizationServerMetadata: {
      issuer: 'https://github.com/login/oauth',
      authorization_endpoint: 'https://github.com/login/oauth/authorize',
      token_endpoint: 'https://github.com/login/oauth/access_token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
    },
  },
  'https://mcp.svc.cloud.microsoft/admin': {
    authorizationServerUrl: ENTRA_ORGANIZATIONS,
    resourceMetadata: {
      resource: 'https://mcp.svc.cloud.microsoft/admin',
      authorization_servers: [ENTRA_ORGANIZATIONS],
    },
    authorizationServerMetadata: {
      issuer: 'https://login.microsoftonline.com/{tenantid}/v2.0',
      authorization_endpoint:
        'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize',
      token_endpoint: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
      response_types_supported: ['code'],
      token_endpoint_auth_methods_supported: [
        'client_secret_post',
        'private_key_jwt',
        'client_secret_basic',
      ],
    },
  },
  'https://mcp.asana.com/v2/mcp': {
    authorizationServerUrl: 'https://app.asana.com',
    resourceMetadata: {
      resource: 'https://mcp.asana.com/v2/mcp',
      authorization_servers: ['https://app.asana.com'],
    },
    authorizationServerMetadata: {
      issuer: 'https://app.asana.com',
      authorization_endpoint: 'https://app.asana.com/-/oauth_authorize',
      token_endpoint: 'https://app.asana.com/-/oauth_token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
    },
  },
  'https://mcp.hubspot.com': {
    authorizationServerUrl: 'https://mcp.hubspot.com',
    resourceMetadata: {
      resource: 'https://mcp.hubspot.com',
      authorization_servers: ['https://mcp.hubspot.com'],
    },
    authorizationServerMetadata: {
      issuer: 'https://mcp.hubspot.com',
      authorization_endpoint: 'https://mcp.hubspot.com/oauth/authorize/user',
      token_endpoint: 'https://mcp.hubspot.com/oauth/v3/token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post'],
    },
  },
  'https://mcp.dropbox.com/mcp': {
    authorizationServerUrl: 'https://www.dropbox.com',
    resourceMetadata: {
      resource: 'https://mcp.dropbox.com/mcp',
      authorization_servers: ['https://www.dropbox.com'],
    },
    authorizationServerMetadata: {
      issuer: 'https://www.dropbox.com',
      authorization_endpoint: 'https://www.dropbox.com/oauth2/authorize',
      token_endpoint: 'https://api.dropboxapi.com/oauth2/token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['plain', 'S256'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
    },
  },
  'https://mcp.docusign.com/mcp': {
    authorizationServerUrl: 'https://mcp.docusign.com',
    resourceMetadata: {
      resource: 'https://mcp.docusign.com/mcp',
      authorization_servers: ['https://mcp.docusign.com'],
    },
    authorizationServerMetadata: {
      issuer: 'https://mcp.docusign.com',
      authorization_endpoint: 'https://account.docusign.com/oauth/auth',
      token_endpoint: 'https://account.docusign.com/oauth/token',
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
    },
  },
};

const REDIRECT_BASE = 'https://app.example.com';
const REDIRECT_URI = `${REDIRECT_BASE}/api/connectors/oauth/callback`;

function setEnv(name: string, value: string): void {
  vi.stubEnv(name, value);
}

function configure(descriptor: DocumentedDescriptor): void {
  const names = connectorOAuthCredentialEnvNames(descriptor.connectorId);
  setEnv(names.clientId, 'fixture-client-id');
  setEnv(names.clientSecret, 'fixture-client-secret');
  setEnv('CONNECTOR_OAUTH_PROVIDERS_JSON', JSON.stringify({ providers: [descriptor] }));
  __resetConnectorOAuthRegistryCacheForTests();
}

function expectedMcpUrl(connectorId: string): string {
  const endpoint = getMcpEndpoint(connectorId);
  if (endpoint) return endpoint.url;
  const target = (firstPartyTargets as { connectorId: string; url: string }[]).find(
    (entry) => entry.connectorId === connectorId,
  );
  return target?.url ?? GRAPH_API_BASE;
}

beforeEach(() => {
  discovery.byMcpUrl = new Map(Object.entries(RECORDED_METADATA));
  setEnv('CONNECTOR_OAUTH_REDIRECT_BASE_URL', REDIRECT_BASE);
  __resetConnectorOAuthRegistryCacheForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  __resetConnectorOAuthRegistryCacheForTests();
});

const DESCRIPTORS = documentedDescriptors();

describe('the descriptors printed in connectors-setup.md', () => {
  it('cover exactly the connectors that need an app the founder registers', () => {
    expect(DESCRIPTORS.map((descriptor) => descriptor.connectorId).sort()).toEqual(
      REGISTERED_APP_CONNECTOR_IDS,
    );
  });

  describe.each(DESCRIPTORS.map((descriptor) => [descriptor.connectorId, descriptor] as const))(
    '%s',
    (connectorId, descriptor) => {
      it('is offered by its variables only once it is released', () => {
        expect(getAvailableConnectorIds()).not.toContain(connectorId);
        expect(describeConnectorSetup(connectorId)?.kind).toBe('oauth-client-pair');

        configure(descriptor);

        expect(describeConnectorSetup(connectorId)).toBeNull();
        expect(getAvailableConnectorIds().includes(connectorId)).toBe(
          connectorReleased(connectorId),
        );
      });

      it('loads with every scope it asks for inside the ceiling', () => {
        configure(descriptor);
        const provider = getConnectorOAuthProvider(connectorId);
        expect(provider).not.toBeNull();
        expect(provider?.scopes).toEqual(descriptor.scopes ?? []);
        expect(provider?.mcpUrl).toBe(expectedMcpUrl(connectorId));
      });

      it('builds an authorization request the server accepts the shape of', () => {
        configure(descriptor);
        const provider = getConnectorOAuthProvider(connectorId);
        if (!provider) throw new Error('descriptor did not load');
        const url = new URL(
          buildAuthorizationUrl({
            provider,
            redirectUri: REDIRECT_URI,
            state: 'state-value',
            codeChallenge: 'challenge-value',
            resource: provider.mcpUrl,
          }),
        );

        expect(`${url.origin}${url.pathname}`).toBe(descriptor.authorizationUrl);
        expect(url.searchParams.get('client_id')).toBe('fixture-client-id');
        expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT_URI);
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        const scopes = descriptor.scopes ?? [];
        expect(url.searchParams.get('scope')).toBe(scopes.length > 0 ? scopes.join(' ') : null);
        expect(url.searchParams.has('resource')).toBe(descriptor.resourceIndicator !== false);
      });

      it('passes the issuer and PKCE checks against the server metadata', async () => {
        configure(descriptor);
        const provider = getConnectorOAuthProvider(connectorId);
        if (!provider) throw new Error('descriptor did not load');

        const resolution = await resolveRegistryAuthorization(provider);

        expect(resolution.status).toBe('ready');
        const advertised =
          RECORDED_METADATA[provider.mcpUrl]?.authorizationServerMetadata
            ?.token_endpoint_auth_methods_supported;
        if (advertised) expect(advertised).toContain(provider.tokenAuthMethod);
      });
    },
  );

  it('would refuse Docusign under the issuer this page used to print', async () => {
    const docusign = DESCRIPTORS.find((descriptor) => descriptor.connectorId === 'docusign');
    if (!docusign) throw new Error('no Docusign descriptor');
    configure({ ...docusign, issuer: 'https://account.docusign.com' });
    const provider = getConnectorOAuthProvider('docusign');
    if (!provider) throw new Error('descriptor did not load');

    await expect(resolveRegistryAuthorization(provider)).resolves.toMatchObject({
      status: 'authorization-server-changed',
    });
  });
});
