import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the key-value runtime of a process', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is one for every bundle that carries a copy of the module', async () => {
    vi.stubEnv('AGI_KV_PROVIDER', 'memory');
    const inARoute = await import('../key-value');
    await inARoute.getKeyValueStore()?.set('switch', 'team');

    vi.resetModules();
    const inAPage = await import('../key-value');

    expect(inAPage).not.toBe(inARoute);
    await expect(inAPage.getKeyValueStore()?.get('switch')).resolves.toBe('team');
  });
});
