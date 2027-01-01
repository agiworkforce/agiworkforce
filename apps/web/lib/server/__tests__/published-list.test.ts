import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';
import type { StaleWhileRevalidateCache } from '@/test/next-cache-stale-while-revalidate';

type KeyValueModule = typeof import('@/lib/server/key-value');
type LoggerModule = typeof import('@/lib/logger');

const held = vi.hoisted(() => ({
  nextCache: null as StaleWhileRevalidateCache | null,
  getKeyValueStore: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('next/cache', async () => {
  const { createStaleWhileRevalidateCache } =
    await import('@/test/next-cache-stale-while-revalidate');
  held.nextCache = createStaleWhileRevalidateCache();
  return held.nextCache;
});
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: held.getKeyValueStore,
}));

import {
  changePublishedList,
  PublishedListNotUpdatedError,
  publishedReading,
  PUBLISHED_LISTS,
} from '../published-list';

const LIST = PUBLISHED_LISTS.pluginRegistry;
const MINUTE = 60_000;

let store: KeyValueStore;
let now: number;
let database: string;
const read = vi.fn(async () => database);
const page = publishedReading(LIST, 'registry', read);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  now = Date.UTC(2027, 0, 1, 10, 2);
  vi.setSystemTime(now);
  held.nextCache?.clear();
  store = createMemoryKeyValueStore({ now: () => Date.now() });
  held.getKeyValueStore.mockImplementation(() => store);
  database = 'published';
  read.mockClear();
});
afterEach(() => vi.useRealTimers());

function later(minutes: number): void {
  now += minutes * MINUTE;
  vi.setSystemTime(now);
}

const suspend = () =>
  changePublishedList(LIST, async () => {
    database = 'suspended';
  });

/** The store as it is, except that the writes named fail. */
function failingWrites(fails: (value: unknown) => boolean): KeyValueStore {
  const broken = Object.create(store) as KeyValueStore;
  broken.get = store.get.bind(store);
  broken.set = async (key, value, options) => {
    if (fails(value)) throw new Error('store down');
    return store.set(key, value, options);
  };
  return broken;
}

describe('a published list', () => {
  it('is read once for every visit of the hour, and again in the next one', async () => {
    await page();
    later(50);
    await page();
    expect(read).toHaveBeenCalledTimes(1);

    later(10);
    await page();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks the store for the edition once for the visits of a few seconds', async () => {
    await page();
    const get = vi.spyOn(store, 'get');
    now += 6_000;
    vi.setSystemTime(now);
    for (let visit = 0; visit < 20; visit += 1) await page();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('is kept under a name without program text, so a job built apart renews what pages read', async () => {
    await page();
    expect(held.nextCache?.keys()).toEqual([
      expect.stringMatching(/^published-list\|published-list\|plugin-registry\|registry\|/),
    ]);
  });

  it('shows a change on the next visit', async () => {
    expect(await page()).toBe('published');
    await suspend();
    expect(await page()).toBe('suspended');
  });

  it('cannot be put back by a visit that read it before the change', async () => {
    let finish = (_value: string) => {};
    read.mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)));
    const slowVisit = page();
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());

    await suspend();
    finish('published');
    expect(await slowVisit).toBe('published');

    expect(await page()).toBe('suspended');
    expect(await page()).toBe('suspended');
  });

  it('cannot be put back by a visit in the middle of the change', async () => {
    await changePublishedList(LIST, async () => {
      expect(await page()).toBe('published');
      database = 'suspended';
    });
    expect(await page()).toBe('suspended');
  });

  it('reports a change whose new edition was lost, and shows it within five minutes', async () => {
    await page();
    held.getKeyValueStore.mockImplementation(() =>
      failingWrites((value) => String(value).startsWith('edition-')),
    );
    await expect(suspend()).rejects.toMatchObject({
      name: 'PublishedListNotUpdatedError',
      staleForSeconds: 300,
    });
    held.getKeyValueStore.mockImplementation(() => store);

    later(5);
    expect(await page()).toBe('suspended');
  });

  it('goes ahead when nothing can be told, reports it, and shows it within the hour', async () => {
    await page();
    held.getKeyValueStore.mockImplementation(() => failingWrites(() => true));
    const failure = await suspend().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PublishedListNotUpdatedError);
    expect(failure).toMatchObject({ staleForSeconds: 3_600 });
    expect(database).toBe('suspended');
    held.getKeyValueStore.mockImplementation(() => store);

    later(58);
    expect(await page()).toBe('suspended');
  });

  it('is never older than five minutes while the store cannot be read', async () => {
    held.getKeyValueStore.mockImplementation(() => {
      throw new Error('store down');
    });
    expect(await page()).toBe('published');
    database = 'suspended';
    later(5);
    expect(await page()).toBe('suspended');
  });

  it('starts afresh when the store lost the edition', async () => {
    await page();
    database = 'suspended';
    await store.delete(`agi-published-list:${LIST}`);
    later(1);
    expect(await page()).toBe('suspended');
  });

  it('gives a change that failed half way a new edition, and passes the failure on', async () => {
    await page();
    await expect(
      changePublishedList(LIST, async () => {
        database = 'suspended';
        throw new Error('second write failed');
      }),
    ).rejects.toThrow('second write failed');
    expect(await page()).toBe('suspended');
  });

  it('never keeps a reading that failed', async () => {
    read.mockRejectedValueOnce(new Error('database asleep'));
    await expect(page()).rejects.toThrow('database asleep');
    expect(await page()).toBe('published');
  });
});
