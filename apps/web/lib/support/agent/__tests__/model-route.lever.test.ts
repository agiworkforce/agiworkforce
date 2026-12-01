import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));
const store = vi.hoisted(() => ({ getFlagDefinition: vi.fn() }));
vi.mock('@/lib/feature-flags/flag-store', () => store);

import { isSupportAgentEnabled } from '../answer/model-route';

type NeonDbModule = typeof import('@/lib/server/neon-db');

function stored(variant: 'on' | 'off') {
  return {
    key: 'platform.support_agent',
    killSwitch: false,
    defaultVariant: variant,
    archivedAt: null,
  };
}

beforeEach(() => {
  store.getFlagDefinition.mockReset();
  store.getFlagDefinition.mockResolvedValue(null);
});

afterEach(() => vi.unstubAllEnvs());

describe('support agent lever', () => {
  it('answers automatically by default', async () => {
    await expect(isSupportAgentEnabled()).resolves.toBe(true);
  });

  it('stops automated answers when the founder console turns the lever off', async () => {
    store.getFlagDefinition.mockResolvedValue(stored('off'));
    await expect(isSupportAgentEnabled()).resolves.toBe(false);
  });

  it('keeps SUPPORT_AGENT_ENABLED=0 as a break-glass the console cannot override', async () => {
    vi.stubEnv('SUPPORT_AGENT_ENABLED', '0');
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    await expect(isSupportAgentEnabled()).resolves.toBe(false);
  });
});
