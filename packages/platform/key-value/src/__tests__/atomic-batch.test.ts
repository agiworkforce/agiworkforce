import { describe, expect, it } from 'vitest';

import { createNodeRedisKeyValueStore, type NodeRedisLike } from '../adapters/redis';
import { createMemoryKeyValueStore } from '../adapters/memory';
import { createUpstashKeyValueStore, type UpstashRedisLike } from '../adapters/upstash';
import { createCircuitBreakerKeyValueStore } from '../circuit-breaker';
import type { KeyValueStore } from '../types';

/** A client that notes which kind of pipeline was opened and what was queued on it. */
function recordingClient(reply: (command: string) => unknown) {
  const opened: Array<{ kind: 'pipeline' | 'multi'; commands: unknown[][] }> = [];
  const open = (kind: 'pipeline' | 'multi') => () => {
    const commands: unknown[][] = [];
    opened.push({ kind, commands });
    return new Proxy(
      {},
      {
        get: (_target, command: string) =>
          command === 'exec'
            ? async () => commands.map(([name]) => reply(String(name)))
            : (...args: unknown[]) => commands.push([command, ...args]),
      },
    );
  };
  return { opened, client: { pipeline: open('pipeline'), multi: open('multi') } };
}

const spend = (store: KeyValueStore, atomic: boolean) =>
  store
    .batch(atomic ? { atomic } : undefined)
    .increment('total', 5)
    .delete('hold', 'claim')
    .sortedRemove('open', 'hold')
    .exec();

const COMMANDS = [
  ['incrby', 'total', 5],
  ['del', 'hold', 'claim'],
  ['zrem', 'open', 'hold'],
];

describe('an atomic batch', () => {
  const redis = recordingClient(() => [null, 1]);
  const upstash = recordingClient(() => 1);
  const adapters = {
    redis: {
      opened: redis.opened,
      store: createNodeRedisKeyValueStore(async () => redis.client as unknown as NodeRedisLike),
    },
    upstash: {
      opened: upstash.opened,
      store: createUpstashKeyValueStore(upstash.client as unknown as UpstashRedisLike),
    },
  };

  it.each(Object.entries(adapters))(
    'is one transaction on %s, through the circuit breaker, and a plain batch is not',
    async (_name, { store, opened }) => {
      const guarded = createCircuitBreakerKeyValueStore(store);
      await expect(spend(guarded, true)).resolves.toEqual([1, 1, 1]);
      await expect(spend(guarded, false)).resolves.toEqual([1, 1, 1]);
      expect(opened).toEqual([
        { kind: 'multi', commands: COMMANDS },
        { kind: 'pipeline', commands: COMMANDS },
      ]);
    },
  );

  it('deletes keys and sorted members in memory', async () => {
    const store = createMemoryKeyValueStore();
    await store.set('hold', 1);
    await store.sortedAdd('open', { score: 1, member: 'hold' });
    await expect(spend(store, true)).resolves.toEqual([5, 1, undefined]);
    await expect(store.get('hold')).resolves.toBeNull();
    await expect(store.sortedSize('open')).resolves.toBe(0);
  });
});
