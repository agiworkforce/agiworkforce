import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

vi.mock('server-only', () => ({}));

import {
  recoverFreeNetworkHolds,
  reserveFreeNetworkSpend,
  settleFreeNetworkSpend,
  shareFreeNetworkHold,
} from '../free-network-spend';

const NOW = new Date('2027-01-10T09:00:00.000Z');
const CAP = 1_000;
const AFTER_LEASE = new Date(NOW.getTime() + 61_000);
const UNAVAILABLE = { ok: false, reason: 'controls_unavailable', resetAt: null };

let store: KeyValueStore;
let clock: Date;
beforeEach(() => {
  clock = NOW;
  store = createMemoryKeyValueStore({ now: () => clock.getTime() });
});

const reserve = (requestId: string, amountMicrousd: number, networkId = '203.0.113.7', now = NOW) =>
  reserveFreeNetworkSpend({
    store,
    userId: `user-${requestId}`,
    requestId,
    networkId,
    amountMicrousd,
    capMicrousd: CAP,
    leaseSeconds: 60,
    now,
  });
const settle = (requestId: string, usedMicrousd: number) =>
  settleFreeNetworkSpend({ store, userId: `user-${requestId}`, requestId, usedMicrousd });

/** What a hold's reservation was booked at; a request not named here has none. */
const sweep = (booked: Record<string, number | null> = {}, now = AFTER_LEASE) => {
  clock = now;
  return recoverFreeNetworkHolds({
    store,
    limit: 500,
    now,
    readBookings: async (requests) =>
      requests.flatMap(({ userId, requestId }) =>
        requestId in booked ? [{ userId, requestId, bookedMicrousd: booked[requestId]! }] : [],
      ),
  });
};

/** Makes a batch fail before the store has run it, or after, when only the answer is lost. */
function failBatches(target: KeyValueStore, when: (atomic: number) => 'before' | 'after' | null) {
  const open = target.batch.bind(target);
  let atomic = 0;
  return vi.spyOn(target, 'batch').mockImplementation((options) => {
    const batch = open(options);
    const fails = options?.atomic ? when((atomic += 1)) : null;
    if (fails) {
      const exec = batch.exec.bind(batch);
      batch.exec = async () => {
        if (fails === 'after') await exec();
        throw new Error('store unreachable');
      };
    }
    return batch;
  });
}

const LIMIT = { ok: false, reason: 'network_limit', resetAt: '2027-01-11T00:00:00.000Z' };
const BUSY = { ok: false, reason: 'capacity_busy', resetAt: null };

describe('what one network uses of the Free day', () => {
  it('counts what turns cost, so many small turns never meet the cap their holds would', async () => {
    for (let turn = 0; turn < 50; turn += 1) {
      expect(await reserve(`turn-${turn}`, 400)).toEqual({ ok: true });
      await settle(`turn-${turn}`, 4);
    }
  });

  it('is busy while holds fill the cap, and has room again when they settle', async () => {
    expect(await reserve('one', 600)).toEqual({ ok: true });
    expect(await reserve('two', 600)).toEqual(BUSY);
    await settle('one', 10);
    expect(await reserve('two', 600)).toEqual({ ok: true });
  });

  it('is out until the UTC day ends once the network has spent it, and only that network', async () => {
    expect(await reserve('one', 600)).toEqual({ ok: true });
    await settle('one', 600);
    expect(await reserve('two', 600)).toEqual(LIMIT);
    expect(await reserve('three', 600, '198.51.100.4')).toEqual({ ok: true });
    expect(await reserve('four', 600, '203.0.113.7', new Date('2027-01-11T00:00:00.000Z'))).toEqual(
      { ok: true },
    );
  });

  it('settles a hold once', async () => {
    await reserve('one', 600);
    await settle('one', 600);
    await settle('one', 600);
    expect(await reserve('two', 400)).toEqual({ ok: true });
  });

  it('counts a sandbox that outlives its turn', async () => {
    await reserve('turn', 600);
    await shareFreeNetworkHold({
      store,
      parent: { userId: 'user-turn', requestId: 'turn' },
      child: { userId: 'user-turn', requestId: 'sandbox' },
      amountMicrousd: 300,
      leaseSeconds: 60,
    });
    await settle('turn', 100);
    await settleFreeNetworkSpend({
      store,
      userId: 'user-turn',
      requestId: 'sandbox',
      usedMicrousd: 300,
    });
    expect(await reserve('next', 601)).toEqual(LIMIT);
    expect(await reserve('next', 600)).toEqual({ ok: true });
  });

  it('stores no address', async () => {
    const written: string[] = [];
    const open = store.batch.bind(store);
    vi.spyOn(store, 'batch').mockImplementation((options) => {
      const batch = open(options);
      const increment = batch.increment.bind(batch);
      const set = batch.set.bind(batch);
      const sortedAdd = batch.sortedAdd.bind(batch);
      batch.increment = (key, amount) => {
        written.push(key);
        return increment(key, amount);
      };
      batch.set = (key, value, ttl) => {
        written.push(key, JSON.stringify(value));
        return set(key, value, ttl);
      };
      batch.sortedAdd = (key, entry) => {
        written.push(key, entry.member);
        return sortedAdd(key, entry);
      };
      return batch;
    });
    await reserve('one', 600);
    expect(written).toHaveLength(5);
    expect(written.join()).not.toContain('203.0.113.7');
  });

  it('says Free is unavailable, not that a limit was reached, when nothing can be counted', async () => {
    const input = {
      userId: 'u',
      requestId: 'r',
      networkId: '203.0.113.7',
      amountMicrousd: 1,
      capMicrousd: CAP,
      leaseSeconds: 60,
    };
    await expect(reserveFreeNetworkSpend({ ...input, store: null })).resolves.toEqual(UNAVAILABLE);
    failBatches(store, () => 'before');
    await expect(reserveFreeNetworkSpend({ ...input, store })).resolves.toEqual(UNAVAILABLE);
  });

  it.each(['before', 'after'] as const)(
    'leaves nothing counted when a hold fails %s the store has written it',
    async (when) => {
      const failing = failBatches(store, (nth) => (nth === 1 ? when : null));
      expect(await reserve('one', 600)).toEqual(UNAVAILABLE);
      failing.mockRestore();
      expect(await reserve('two', CAP)).toEqual({ ok: true });
    },
  );

  it('sweeps a refused hold that could not be given back either', async () => {
    let calls = 0;
    const outage = failBatches(store, () => ((calls += 1) === 1 ? 'after' : 'before'));
    expect(await reserve('one', 600)).toEqual(UNAVAILABLE);
    outage.mockRestore();

    expect(await reserve('two', 600)).toEqual(BUSY);
    await sweep();
    expect(await reserve('two', 600)).toEqual({ ok: true });
  });

  it('counts a request once when it comes again after a refusal that was not given back', async () => {
    let calls = 0;
    const outage = failBatches(store, () => ((calls += 1) === 1 ? 'after' : 'before'));
    expect(await reserve('one', 600)).toEqual(UNAVAILABLE);
    outage.mockRestore();
    expect(await reserve('one', 600)).toEqual({ ok: true });
    await settle('one', 0);
    expect(await reserve('two', CAP)).toEqual({ ok: true });
  });

  it.each(['before', 'after'] as const)(
    'books what a turn cost once when its settlement fails %s the store has written it',
    async (when) => {
      await reserve('one', 600);
      const failing = failBatches(store, () => when);
      await settle('one', 100);
      failing.mockRestore();
      await sweep({ one: 100 });
      await sweep({ one: 100 });
      expect(await reserve('two', 901)).toEqual(LIMIT);
      expect(await reserve('two', 900)).toEqual({ ok: true });
    },
  );

  it('leaves a hold whose lease runs, or whose reservation is still open', async () => {
    await reserve('one', 600);
    await sweep({}, NOW);
    await sweep({ one: null });
    expect(await reserve('two', 600)).toEqual(BUSY);
  });

  it('closes a hold once when two callers read it at the same moment', async () => {
    await reserve('one', 600);
    await Promise.all([settle('one', 100), settle('one', 100)]);
    expect(await reserve('two', 901)).toEqual(LIMIT);
    expect(await reserve('two', 900)).toEqual({ ok: true });
  });
});
