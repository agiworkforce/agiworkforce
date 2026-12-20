import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { productFactValues } from '@/lib/prompts/product-facts';

import { offeredConnectorIds } from '../offered-connectors';
import { __resetConnectorOAuthRegistryCacheForTests } from '../oauth-registry';

const ENV_KEYS = [
  'CONNECTOR_OAUTH_PROVIDERS_JSON',
  'CONNECTOR_OAUTH_REDIRECT_BASE_URL',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_ID',
  'CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET',
  'CONNECTOR_OAUTH_SLACK_CLIENT_ID',
  'CONNECTOR_OAUTH_SLACK_CLIENT_SECRET',
];
const savedEnv = new Map<string, string | undefined>();

function setProviders(...providers: Record<string, unknown>[]): void {
  process.env['CONNECTOR_OAUTH_PROVIDERS_JSON'] = JSON.stringify({ providers });
  __resetConnectorOAuthRegistryCacheForTests();
}

function configureGmailProviderApp(): void {
  process.env['CONNECTOR_OAUTH_GMAIL_CLIENT_ID'] = 'client-id-value';
  process.env['CONNECTOR_OAUTH_GMAIL_CLIENT_SECRET'] = 'client-secret-value';
  setProviders({
    connectorId: 'gmail',
    displayName: 'Gmail',
    authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    mcpUrl: 'https://gmailmcp.googleapis.com/mcp/v1',
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
  });
}

function facts() {
  return productFactValues({ settingsGuidance: 'web', connectorAccess: 'granted' });
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env['CONNECTOR_OAUTH_REDIRECT_BASE_URL'] = 'https://app.example.com';
  __resetConnectorOAuthRegistryCacheForTests();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  __resetConnectorOAuthRegistryCacheForTests();
});

describe('a released connector that signs in through a provider app', () => {
  it('is not offered, and reads as coming soon, where that app is not set up', () => {
    expect(offeredConnectorIds()).not.toContain('gmail');
    expect(offeredConnectorIds()).toContain('notion');
    expect(facts().connectorsComingSoon?.split(', ')).toContain('Gmail');
    expect(facts().connectorsConnectable?.split(', ')).not.toContain('Gmail');
  });

  it('is offered, and reads as connectable, once the app is set up', () => {
    configureGmailProviderApp();
    expect(offeredConnectorIds()).toContain('gmail');
    expect(facts().connectorsConnectable?.split(', ')).toContain('Gmail');
    expect(facts().connectorsComingSoon?.split(', ') ?? []).not.toContain('Gmail');
  });

  it('never offers a configured connector the registry has not released', () => {
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_ID'] = 'client-id-value';
    process.env['CONNECTOR_OAUTH_SLACK_CLIENT_SECRET'] = 'client-secret-value';
    setProviders({
      connectorId: 'slack',
      displayName: 'Slack',
      authorizationUrl: 'https://slack.com/oauth/v2_user/authorize',
      tokenUrl: 'https://slack.com/api/oauth.v2.user.access',
      mcpUrl: 'https://mcp.slack.com/mcp',
      scopes: ['channels:read'],
    });
    expect(offeredConnectorIds()).not.toContain('slack');
    expect(facts().connectorsComingSoon?.split(', ')).toContain('Slack');
  });
});
