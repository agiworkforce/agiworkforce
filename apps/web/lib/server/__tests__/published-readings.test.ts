import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  connectors: vi.fn(),
  icons: vi.fn(),
  registry: vi.fn(),
  plugins: vi.fn(),
  levers: vi.fn(),
  warn: vi.fn(),
}));

type RegistryModule = typeof import('@/features/plugins/server/registry-source');
type PluginCacheModule = typeof import('@/features/plugins/server/directory/memory-cache');
type ConnectorCacheModule = typeof import('@/lib/connectors/directory/memory-cache');
type LeversModule = typeof import('@/lib/feature-flags/platform-levers');
type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: mocks.warn, error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/features/plugins/server/registry-source', async (importOriginal) => ({
  ...(await importOriginal<RegistryModule>()),
  loadPluginCatalog: mocks.registry,
}));
vi.mock('@/features/plugins/server/directory/memory-cache', async (importOriginal) => ({
  ...(await importOriginal<PluginCacheModule>()),
  findPublicPluginDirectoryRecord: mocks.plugins,
}));
vi.mock('@/lib/connectors/directory/memory-cache', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCacheModule>()),
  getPublicSnapshotView: mocks.connectors,
  getDirectoryIconUrl: mocks.icons,
}));
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<LeversModule>()),
  renewShownLevers: mocks.levers,
}));

import { renewPublicReadings } from '../published-readings';

beforeEach(() => vi.resetAllMocks());

describe('renewPublicReadings', () => {
  it('takes every reading a public page answers from, past one that fails', async () => {
    mocks.connectors.mockRejectedValue(new Error('snapshot unreadable'));
    await expect(renewPublicReadings()).resolves.toBeUndefined();
    for (const take of [
      mocks.connectors,
      mocks.icons,
      mocks.registry,
      mocks.plugins,
      mocks.levers,
    ]) {
      expect(take).toHaveBeenCalledOnce();
    }
    expect(mocks.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reading: 'connectors' }),
      expect.any(String),
    );
  });

  it('never holds the probe longer than its limit', async () => {
    vi.useFakeTimers();
    try {
      mocks.registry.mockReturnValue(new Promise(() => undefined));
      const renewal = renewPublicReadings();
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(renewal).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
