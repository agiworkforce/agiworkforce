import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  missingGithubVars: [] as string[],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/github-app', () => ({
  isGitHubAppConfigured: () => mocks.missingGithubVars.length === 0,
  isGitHubInstallationLinkingAvailable: () => mocks.missingGithubVars.length === 0,
  missingGitHubInstallationLinkingVars: () => mocks.missingGithubVars,
}));

import { __resetConnectorOAuthRegistryCacheForTests } from '@/lib/connectors/oauth-registry';
import { describeConnectorSetup, describeDiscoveredConnectorSetup } from '../oauth-setup';

const ENV_KEYS = [
  'CONNECTOR_OAUTH_PROVIDERS_JSON',
  'CONNECTOR_OAUTH_REDIRECT_BASE_URL',
  'NEXT_PUBLIC_APP_URL',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_ID',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET',
  'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_ID',
  'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_SECRET',
  'CONNECTOR_OAUTH_SLACK_CLIENT_ID',
  'CONNECTOR_OAUTH_SLACK_CLIENT_SECRET',
];

function describeProvider(connectorId: string): void {
  process.env['CONNECTOR_OAUTH_PROVIDERS_JSON'] = JSON.stringify({
    providers: [
      {
        connectorId,
        authorizationUrl: 'https://auth.example.com/authorize',
        tokenUrl: 'https://auth.example.com/token',
        mcpUrl: 'https://mcp.example.com/mcp',
      },
    ],
  });
  __resetConnectorOAuthRegistryCacheForTests();
}

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'] = 'https://app.example.com';
  mocks.missingGithubVars = [];
  __resetConnectorOAuthRegistryCacheForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ENV_KEYS) delete process.env[key];
  __resetConnectorOAuthRegistryCacheForTests();
});

describe('describeConnectorSetup', () => {
  it('names the descriptor and both client env names for an unconfigured first-party OAuth connector', () => {
    const requirement = describeConnectorSetup('gmail', 'Gmail');
    expect(requirement).toMatchObject({
      connectorId: 'gmail',
      kind: 'oauth-client-pair',
      missingEnv: [
        'CONNECTOR_OAUTH_PROVIDERS_JSON',
        'CONNECTOR_OAUTH_GMAIL_CLIENT_ID',
        'CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET',
      ],
    });
    expect(requirement?.message).toBe(
      'Connecting Gmail needs setup by the operator of this deployment.',
    );
  });

  it('narrows to the client pair once the descriptor exists', () => {
    describeProvider('google-drive');
    expect(describeConnectorSetup('google-drive', 'Google Drive')).toMatchObject({
      missingEnv: [
        'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_ID',
        'CONNECTOR_OAUTH_GOOGLE_DRIVE_CLIENT_SECRET',
      ],
      message: 'Connecting Google Drive needs setup by the operator of this deployment.',
    });
  });

  it('reports nothing once the pair and descriptor are present', () => {
    describeProvider('slack');
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_ID'] = 'id';
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_SECRET'] = 'secret';
    __resetConnectorOAuthRegistryCacheForTests();
    expect(describeConnectorSetup('slack', 'Slack')).toBeNull();
  });

  it('asks only for the public callback origin on a self-service MCP endpoint', () => {
    expect(describeConnectorSetup('notion', 'Notion')).toBeNull();
    delete process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'];
    expect(describeConnectorSetup('notion', 'Notion')).toMatchObject({
      kind: 'oauth-redirect-base',
      missingEnv: ['CONNECTOR_OAUTH_REDIRECT_BASE_URL'],
      message: 'Connecting Notion needs setup by the operator of this deployment.',
    });
  });

  it('lists the GitHub App variables that are still unset', () => {
    mocks.missingGithubVars = ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY_BASE64'];
    expect(describeConnectorSetup('github', 'GitHub')).toMatchObject({
      kind: 'github-app',
      missingEnv: ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY_BASE64'],
      message: 'Connecting GitHub needs setup by the operator of this deployment.',
    });
    mocks.missingGithubVars = [];
    expect(describeConnectorSetup('github', 'GitHub')).toBeNull();
  });

  it('says plainly that a connector without a remote server cannot be connected here', () => {
    expect(describeConnectorSetup('trello', 'Trello')).toMatchObject({
      kind: 'no-remote',
      missingEnv: [],
      message:
        'Trello has no remote MCP server this deployment can reach, so it cannot be connected from the browser.',
    });
  });

  it('names the CLI for a device-local connector, not a missing credential', () => {
    expect(describeConnectorSetup('local-filesystem', 'Local Filesystem')).toMatchObject({
      kind: 'device-local',
      missingEnv: [],
      message:
        'Local Filesystem runs on your own machine, so connect it from the CLI rather than from the browser. Desktop reports no local MCP capability.',
    });
  });

  describe.each(['development', 'production'])('token storage setup in %s', (environment) => {
    it.each([undefined, 'malformed-key'])(
      'reports token-storage for an unconfigured key %j',
      async (key) => {
        vi.stubEnv('NODE_ENV', environment);
        vi.stubEnv('CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY', key);
        vi.resetModules();
        const setup = await import('../oauth-setup');
        expect(setup.describeConnectorSetup('notion', 'Notion')).toMatchObject({
          kind: 'token-storage',
          missingEnv: ['CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY'],
        });
        expect(setup.describeDiscoveredConnectorSetup('io.github.someone/tool', 'Tool')?.kind).toBe(
          'token-storage',
        );
      },
    );

    it.each([undefined, 'malformed-key'])(
      'reports token-storage for a configured OAuth pair with key %j',
      async (key) => {
        vi.stubEnv('NODE_ENV', environment);
        vi.stubEnv('CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY', key);
        describeProvider('slack');
        process.env['CONNECTOR_OAUTH_SLACK_CLIENT_ID'] = 'fixture-client-id';
        process.env['CONNECTOR_OAUTH_SLACK_CLIENT_SECRET'] = 'fixture-client-secret';
        vi.resetModules();
        const registry = await import('@/lib/connectors/oauth-registry');
        const setup = await import('../oauth-setup');
        expect(registry.isConnectorOAuthConfigured('slack')).toBe(true);
        expect(setup.describeConnectorSetup('slack', 'Slack')).toMatchObject({
          kind: 'token-storage',
          missingEnv: ['CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY'],
        });
      },
    );
  });

  it('keeps a valid configured OAuth pair ready with configured storage', () => {
    describeProvider('slack');
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_ID'] = 'fixture-client-id';
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_SECRET'] = 'fixture-client-secret';
    __resetConnectorOAuthRegistryCacheForTests();
    expect(describeConnectorSetup('slack', 'Slack')).toBeNull();
  });

  it('describes a discovered directory server by its callback origin only', () => {
    expect(describeDiscoveredConnectorSetup('io.github.someone/tool', 'Tool')).toBeNull();
    delete process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'];
    expect(describeDiscoveredConnectorSetup('io.github.someone/tool', 'Tool')?.message).toBe(
      'Connecting Tool needs setup by the operator of this deployment.',
    );
  });

  it('never leaks a configured value, only names', () => {
    describeProvider('slack');
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_ID'] = 'super-secret-id';
    __resetConnectorOAuthRegistryCacheForTests();
    const requirement = describeConnectorSetup('slack', 'Slack');
    expect(JSON.stringify(requirement)).not.toContain('super-secret-id');
    expect(requirement?.missingEnv).toEqual(['CONNECTOR_OAUTH_SLACK_CLIENT_SECRET']);
  });

  it('keeps every server variable name out of the message a person reads', () => {
    delete process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'];
    mocks.missingGithubVars = ['GITHUB_APP_ID'];
    const requirements = ['gmail', 'google-drive', 'notion', 'github', 'slack'].map((id) =>
      describeConnectorSetup(id, id),
    );
    mocks.missingGithubVars = [];
    for (const requirement of requirements) {
      expect(requirement?.missingEnv.length).toBeGreaterThan(0);
      for (const name of requirement?.missingEnv ?? []) {
        expect(requirement?.message).not.toContain(name);
      }
      expect(requirement?.message).not.toMatch(/[A-Z][A-Z0-9]+_[A-Z0-9_]+/);
    }
  });
});
