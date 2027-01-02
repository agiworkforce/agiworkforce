import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { isSlackAppConfigured } from './slack-config';

const EVERY_KEY = {
  NEXT_PUBLIC_APP_URL: 'https://agi.example.test',
  SLACK_APP_CLIENT_ID: 'client',
  SLACK_APP_CLIENT_SECRET: 'secret',
  SLACK_SIGNING_SECRET: 'signing',
  CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
};

function withKeys(keys: Record<string, string>) {
  for (const [name, value] of Object.entries(keys)) vi.stubEnv(name, value);
}

afterEach(() => vi.unstubAllEnvs());

describe('AGI in Slack', () => {
  it('stays closed when every key is there', () => {
    withKeys(EVERY_KEY);
    expect(isSlackAppConfigured()).toBe(false);
  });

  it('opens once it is released, and only with every key', () => {
    withKeys(EVERY_KEY);
    expect(isSlackAppConfigured('released')).toBe(true);
    vi.stubEnv('CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY', '');
    expect(isSlackAppConfigured('released')).toBe(false);
  });
});
