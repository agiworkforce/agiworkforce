import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

const mocks = vi.hoisted(() => ({
  notifyIncident: vi.fn(),
  clearIncident: vi.fn(),
  getKeyValueStore: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../dispatch', () => ({
  notifyIncident: mocks.notifyIncident,
  clearIncident: mocks.clearIncident,
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mocks.getKeyValueStore }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type ProviderAccountModule = typeof import('../provider-account');

const NOW = Date.parse('2027-01-02T00:00:00.000Z');
const MINUTE_MS = 60_000;

let store: KeyValueStore;

/** Another instance: no memory of what this one did, the same store. */
async function instance(): Promise<ProviderAccountModule> {
  vi.resetModules();
  return import('../provider-account');
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  store = createMemoryKeyValueStore();
  mocks.getKeyValueStore.mockImplementation(() => store);
  mocks.notifyIncident.mockResolvedValue({ delivery: 'delivered' });
});

afterEach(() => vi.useRealTimers());

describe('a fault on our own account with a model provider', () => {
  it('tells a person which provider, what is wrong and what to do, and keeps it off the mirror', async () => {
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('anthropic', 'unfunded', NOW);
    await settled();

    expect(mocks.notifyIncident).toHaveBeenCalledTimes(1);
    const notice = mocks.notifyIncident.mock.calls[0]?.[0];
    expect(notice).toMatchObject({ severity: 'warning' });
    expect(notice.publishStatus).not.toBe(true);
    expect(notice.subject).toContain('Anthropic');
    expect(notice.text).toContain('has no credit left');
  });

  it('is one alert for many failing turns on many instances', async () => {
    const first = await instance();
    for (let turn = 0; turn < 50; turn += 1) {
      first.reportProviderAccountFault('anthropic', 'unfunded', NOW + turn);
    }
    const second = await instance();
    second.reportProviderAccountFault('anthropic', 'unfunded', NOW + 100);
    await settled();

    expect(mocks.notifyIncident).toHaveBeenCalledTimes(1);
  });

  it('counts the two spellings of one gateway as one account', async () => {
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('openrouter', 'unfunded', NOW);
    reportProviderAccountFault('open_router', 'unfunded', NOW);
    await settled();

    expect(mocks.notifyIncident).toHaveBeenCalledTimes(1);
  });

  it('separates a rejected key from an empty account, and one provider from another', async () => {
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('anthropic', 'unfunded', NOW);
    reportProviderAccountFault('anthropic', 'rejected', NOW);
    reportProviderAccountFault('openai', 'rejected', NOW);
    await settled();

    expect(new Set(mocks.notifyIncident.mock.calls.map(([notice]) => notice.key)).size).toBe(3);
  });

  it('tries again soon when the alert reached nobody', async () => {
    mocks.notifyIncident.mockResolvedValueOnce({ delivery: 'undeliverable' });
    const set = vi.spyOn(store, 'set');
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('anthropic', 'unfunded', NOW);
    await settled();

    const lifetimes = set.mock.calls.map(([, , options]) => options?.ttlSeconds ?? Infinity);
    expect(Math.max(...lifetimes)).toBeLessThanOrEqual(10 * 60);
  });

  it('stays quiet for a day once a person was told', async () => {
    const set = vi.spyOn(store, 'set');
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('anthropic', 'unfunded', NOW);
    await settled();

    expect(set.mock.calls.at(-1)?.[2]).toMatchObject({ ttlSeconds: 24 * 60 * 60 });
  });

  it('still alerts when the store is down, and not on every turn', async () => {
    mocks.getKeyValueStore.mockReturnValue({
      set: vi.fn().mockRejectedValue(new Error('redis is down')),
    });
    const { reportProviderAccountFault } = await instance();

    reportProviderAccountFault('anthropic', 'unfunded', NOW);
    reportProviderAccountFault('anthropic', 'unfunded', NOW + MINUTE_MS);
    await settled();

    expect(mocks.notifyIncident).toHaveBeenCalledTimes(1);
  });

  describe('once the account works again', () => {
    const HOUR_MS = 60 * MINUTE_MS;

    /** Plays turns by minute, and answers the minutes a person was mailed. */
    async function play(turns: readonly (readonly [number, 'fault' | 'works'])[]) {
      const mailed: number[] = [];
      const { reportProviderAccountFault, reportProviderAccountWorks } = await instance();
      for (const [minute, turn] of turns) {
        vi.setSystemTime(NOW + minute * MINUTE_MS);
        mocks.notifyIncident.mockClear();
        if (turn === 'fault') reportProviderAccountFault('anthropic', 'unfunded');
        else reportProviderAccountWorks('anthropic');
        await settled();
        if (mocks.notifyIncident.mock.calls.length > 0) mailed.push(minute);
      }
      return mailed;
    }

    it('tells a person again when it runs out a second time the same day', async () => {
      await expect(
        play([
          [0, 'fault'],
          [61, 'works'],
          [8 * 60, 'fault'],
        ]),
      ).resolves.toEqual([0, 8 * 60]);
      expect(mocks.clearIncident).toHaveBeenCalledWith('provider-account:anthropic:unfunded');
    });

    it('says once that an account refuses some turns and serves others all day', async () => {
      const turns = Array.from({ length: 100 }, (_, index) => {
        const turn = index % 2 === 0 ? ('fault' as const) : ('works' as const);
        return [index * 14, turn] as const;
      });

      await expect(play(turns)).resolves.toEqual([0]);
    });

    it('reminds a person after a day when it never worked', async () => {
      const turns = Array.from({ length: 27 }, (_, hour) => [hour * 60, 'fault'] as const);

      await expect(play(turns)).resolves.toEqual([0, 24 * 60]);
    });

    it('reads the store at most once in ten minutes for a provider that works', async () => {
      const get = vi.spyOn(store, 'get');
      const { reportProviderAccountWorks } = await instance();

      for (let turn = 0; turn < 50; turn += 1) reportProviderAccountWorks('anthropic', NOW + turn);
      await settled();
      const once = get.mock.calls.length;
      reportProviderAccountWorks('anthropic', NOW + HOUR_MS);
      await settled();

      expect(once).toBeLessThanOrEqual(2);
      expect(get.mock.calls.length).toBe(once * 2);
    });

    it('never throws into the turn that worked', async () => {
      mocks.getKeyValueStore.mockReturnValue({
        get: vi.fn().mockRejectedValue(new Error('redis is down')),
      });
      const { reportProviderAccountWorks } = await instance();

      expect(() => reportProviderAccountWorks('anthropic')).not.toThrow();
      await settled();
    });
  });

  it('never throws into the turn that met the fault', async () => {
    mocks.notifyIncident.mockRejectedValue(new Error('mail is down'));
    const { reportProviderAccountFault } = await instance();

    expect(() => reportProviderAccountFault('anthropic', 'unfunded', NOW)).not.toThrow();
    await settled();
  });
});
