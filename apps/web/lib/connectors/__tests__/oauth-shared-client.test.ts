import { afterEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  __resetConnectorOAuthRegistryCacheForTests,
  connectorOAuthCredentialEnvNames,
  connectorsSharingOAuthClient,
} from '../oauth-registry';

const GOOGLE = {
  authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  revocationUrl: 'https://oauth2.googleapis.com/revoke',
};

const GRAPH = {
  authorizationUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  mcpUrl: 'https://graph.microsoft.com/v1.0',
  resourceIndicator: false,
};

function configure(providers: { connectorId: string; clientId: string; [key: string]: unknown }[]) {
  vi.stubEnv(
    'CONNECTOR_OAUTH_PROVIDERS_JSON',
    JSON.stringify({ providers: providers.map(({ clientId: _clientId, ...rest }) => rest) }),
  );
  for (const provider of providers) {
    const names = connectorOAuthCredentialEnvNames(provider.connectorId);
    vi.stubEnv(names.clientId, provider.clientId);
    vi.stubEnv(names.clientSecret, 'fixture-secret');
  }
  __resetConnectorOAuthRegistryCacheForTests();
}

afterEach(() => {
  vi.unstubAllEnvs();
  __resetConnectorOAuthRegistryCacheForTests();
});

describe('connectors sharing one OAuth client', () => {
  it('names the Google connectors configured with the same client', () => {
    configure([
      {
        connectorId: 'gmail',
        clientId: 'google-client',
        mcpUrl: 'https://gmail.example/mcp',
        ...GOOGLE,
      },
      {
        connectorId: 'google-drive',
        clientId: 'google-client',
        mcpUrl: 'https://drive.example/mcp',
        ...GOOGLE,
      },
      {
        connectorId: 'google-calendar',
        clientId: 'google-client',
        mcpUrl: 'https://cal.example/mcp',
        ...GOOGLE,
      },
      {
        connectorId: 'google-contacts',
        clientId: 'other-client',
        mcpUrl: 'https://people.example/mcp',
        ...GOOGLE,
      },
    ]);

    expect(connectorsSharingOAuthClient('gmail').sort()).toEqual([
      'google-calendar',
      'google-drive',
    ]);
    expect(connectorsSharingOAuthClient('google-contacts')).toEqual([]);
  });

  it('names the Microsoft Graph connectors one Entra app serves', () => {
    configure([
      { connectorId: 'outlook', clientId: 'entra-app', ...GRAPH },
      { connectorId: 'onedrive', clientId: 'entra-app', ...GRAPH },
      { connectorId: 'teams', clientId: 'entra-app', ...GRAPH },
    ]);

    expect(connectorsSharingOAuthClient('outlook').sort()).toEqual(['onedrive', 'teams']);
  });

  it('pairs separate client ids that declare the same shared grant group', () => {
    configure([
      {
        connectorId: 'gmail',
        clientId: 'gmail-client',
        sharedGrantGroup: 'google-project',
        mcpUrl: 'https://gmail.example/mcp',
        ...GOOGLE,
      },
      {
        connectorId: 'google-drive',
        clientId: 'drive-client',
        sharedGrantGroup: 'google-project',
        mcpUrl: 'https://drive.example/mcp',
        ...GOOGLE,
      },
      {
        connectorId: 'google-calendar',
        clientId: 'calendar-client',
        mcpUrl: 'https://cal.example/mcp',
        ...GOOGLE,
      },
    ]);

    expect(connectorsSharingOAuthClient('gmail')).toEqual(['google-drive']);
    expect(connectorsSharingOAuthClient('google-calendar')).toEqual([]);
  });

  it('does not pair the same client id at two different token endpoints', () => {
    configure([
      { connectorId: 'gmail', clientId: 'same-id', mcpUrl: 'https://gmail.example/mcp', ...GOOGLE },
      { connectorId: 'outlook', clientId: 'same-id', ...GRAPH },
    ]);

    expect(connectorsSharingOAuthClient('gmail')).toEqual([]);
    expect(connectorsSharingOAuthClient('not-configured')).toEqual([]);
  });
});
