import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');

const mocks = vi.hoisted(() => ({ store: null as unknown }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => mocks.store,
}));

import {
  invalidateCachedProviderProxyAccess,
  readCachedProviderProxyAccess,
  writeCachedProviderProxyAccess,
} from '../provider-proxy-access-cache';

const ALLOWED = { allowed: true, code: 'allowed', reason: '', organizationId: 'org-1' };

describe('provider proxy access cache: the revocation window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.store = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('trusts an allowed decision for 30 s from when it was written, then asks again', async () => {
    await writeCachedProviderProxyAccess('session-1', ALLOWED);

    vi.advanceTimersByTime(29_000);
    expect(await readCachedProviderProxyAccess('session-1')).toEqual(ALLOWED);

    vi.advanceTimersByTime(1_000);
    expect(await readCachedProviderProxyAccess('session-1')).toBeNull();
  });

  it('writes a key-value entry that expires after 30 s', async () => {
    const set = vi.fn(async () => undefined);
    mocks.store = { get: vi.fn(), set, delete: vi.fn() };

    await writeCachedProviderProxyAccess('session-2', ALLOWED);

    expect(set).toHaveBeenCalledWith(expect.stringContaining('session-2'), ALLOWED, {
      ttlSeconds: 30,
    });
  });

  it('forgets an entry once a refusal invalidates it', async () => {
    await writeCachedProviderProxyAccess('session-3', ALLOWED);

    await invalidateCachedProviderProxyAccess('session-3');

    expect(await readCachedProviderProxyAccess('session-3')).toBeNull();
  });
});
