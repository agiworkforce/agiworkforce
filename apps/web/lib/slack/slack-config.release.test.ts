import { afterEach, describe, expect, it, vi } from 'vitest';

type HeldFeaturesModule = typeof import('@/lib/server/held-features');

const held = vi.hoisted(() => ({ value: undefined as boolean | undefined }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/held-features', async (importOriginal) => {
  const actual = await importOriginal<HeldFeaturesModule>();
  return {
    ...actual,
    isFeatureHeld: (feature: Parameters<HeldFeaturesModule['isFeatureHeld']>[0]) =>
      held.value ?? actual.isFeatureHeld(feature),
  };
});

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

afterEach(() => {
  held.value = undefined;
  vi.unstubAllEnvs();
});

describe('AGI in Slack', () => {
  it('stays closed when every key is there', () => {
    withKeys(EVERY_KEY);
    expect(isSlackAppConfigured()).toBe(false);
  });

  it('opens once it is no longer held, and only with every key', () => {
    held.value = false;
    withKeys(EVERY_KEY);
    expect(isSlackAppConfigured()).toBe(true);
    vi.stubEnv('CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY', '');
    expect(isSlackAppConfigured()).toBe(false);
  });
});
