import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

vi.mock('server-only', () => ({}));

import {
  reserveFreeNetworkSpend,
  settleFreeNetworkSpend,
  shareFreeNetworkHold,
} from '../free-network-spend';

const NOW = new Date('2027-01-10T09:00:00.000Z');
const CAP = 1_000;

let store: KeyValueStore;
beforeEach(() => {
  store = createMemoryKeyValueStore();
});

const reserve = (requestId: string, amountMicrousd: number, networkId = '203.0.113.7', now = NOW) =>
  reserveFreeNetworkSpend({
    store,
    userId: `user-${requestId}`,
    requestId,
    networkId,
    amountMicrousd,
    capMicrousd: CAP,
    now,
  });
const settle = (requestId: string, usedMicrousd: number) =>
  settleFreeNetworkSpend({ store, userId: `user-${requestId}`, requestId, usedMicrousd });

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
    const increment = store.increment.bind(store);
    const set = store.set.bind(store);
    vi.spyOn(store, 'increment').mockImplementation((key, amount) => {
      written.push(key);
      return increment(key, amount);
    });
    vi.spyOn(store, 'set').mockImplementation((key, value, options) => {
      written.push(key, JSON.stringify(value));
      return set(key, value, options);
    });
    await reserve('one', 600);
    expect(written).toHaveLength(3);
    expect(written.join()).not.toContain('203.0.113.7');
  });

  it('says Free is unavailable, not that a limit was reached, when nothing can be counted', async () => {
    const unavailable = { ok: false, reason: 'controls_unavailable', resetAt: null };
    const input = {
      userId: 'u',
      requestId: 'r',
      networkId: '203.0.113.7',
      amountMicrousd: 1,
      capMicrousd: CAP,
    };
    await expect(reserveFreeNetworkSpend({ ...input, store: null })).resolves.toEqual(unavailable);
    vi.spyOn(store, 'increment').mockRejectedValue(new Error('store unreachable'));
    await expect(reserveFreeNetworkSpend({ ...input, store })).resolves.toEqual(unavailable);
  });
});
