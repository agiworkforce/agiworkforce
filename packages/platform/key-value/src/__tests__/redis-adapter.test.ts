import { describe, expect, it } from 'vitest';

import { connectToLocalRedis, createNodeRedisKeyValueStore } from '../adapters/redis';

const CLOSED_PORT_URL = 'redis://127.0.0.1:1';

describe('the local Redis adapter when Redis is down', () => {
  it('fails a call within a few seconds instead of queueing it behind retries', async () => {
    const store = createNodeRedisKeyValueStore(connectToLocalRedis(CLOSED_PORT_URL));
    const started = Date.now();

    await expect(store.get('any-key')).rejects.toThrow();

    expect(Date.now() - started).toBeLessThan(5_000);
  }, 20_000);
});
