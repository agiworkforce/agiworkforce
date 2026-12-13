import { describe, expect, it, vi } from 'vitest';
import {
  SERVED_ADDRESSES_STORAGE_KEY,
  ServedAddressLedger,
  readOriginAddress,
  readOriginServedLocally,
  type ServedAddressStorage,
} from '../src/features/site-policy/servedAddresses';
import {
  probeOriginAddress,
  resolveTaskSiteAddress,
} from '../src/features/site-policy/servedAddressProbe';

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const storage: ServedAddressStorage = {
    get: vi.fn(async (key: string) => (key in data ? { [key]: data[key] } : {})),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(data, JSON.parse(JSON.stringify(items)));
    }),
  };
  return { storage, data };
}

const main = (tabId: number, url: string, ip?: string) => ({
  tabId,
  frameId: 0,
  type: 'main_frame',
  url,
  ...(ip ? { ip } : {}),
});

describe('ServedAddressLedger', () => {
  it('judges a public name served from a private address as local', async () => {
    const { storage } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(7, 'http://crm.acme.test:4180/contacts/new', '127.0.0.1'));
    expect(await ledger.pageAddress(7, 'http://crm.acme.test:4180/contacts/CR-1')).toBe('local');
    expect(await ledger.originServedLocally('http://crm.acme.test:4180')).toBe(true);
    expect(ledger.originServedLocallyNow('http://crm.acme.test:4180')).toBe(true);
  });

  it('keeps only tab, frame, origin, address and time', async () => {
    const { storage, data } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(3, 'https://example.com/a/b?token=secret#x', '93.184.215.14'));
    const stored = JSON.stringify(data[SERVED_ADDRESSES_STORAGE_KEY]);
    expect(stored).not.toContain('secret');
    expect(stored).not.toContain('/a/b');
    expect(
      Object.keys(
        (data[SERVED_ADDRESSES_STORAGE_KEY] as Record<string, unknown[]>)['3']![0] as object,
      ).sort(),
    ).toEqual(['frameId', 'ip', 'origin', 'tabId', 'time']);
    expect(await ledger.pageAddress(3, 'https://example.com/other')).toBe('public');
  });

  it('starts a tab afresh when its top document moves to another origin, and forgets a closed tab', async () => {
    const { storage } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(5, 'http://intranet.example/', '10.0.0.5'));
    await ledger.record({
      tabId: 5,
      frameId: 9,
      type: 'sub_frame',
      url: 'http://intranet.example/f',
      ip: '10.0.0.5',
    });
    await ledger.record(main(5, 'https://example.com/', '93.184.215.14'));
    expect(await ledger.originServedLocally('http://intranet.example')).toBe(false);
    await ledger.forgetTab(5);
    expect(await ledger.pageAddress(5, 'https://example.com/')).toBe('unseen');
  });

  it('keeps the earlier address for a cached response of the same frame and origin', async () => {
    const { storage } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(2, 'http://router.example/', '192.168.1.1'));
    await ledger.record(main(2, 'http://router.example/status'));
    expect(await ledger.pageAddress(2, 'http://router.example/status')).toBe('local');
    await ledger.record(main(4, 'https://pwa.example/'));
    expect(await ledger.pageAddress(4, 'https://pwa.example/')).toBe('unknown');
  });

  it('ignores requests outside a tab, other resource types and non-web schemes', async () => {
    const { storage } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record({
      tabId: -1,
      frameId: 0,
      type: 'main_frame',
      url: 'http://a.example/',
      ip: '10.0.0.1',
    });
    await ledger.record({
      tabId: 1,
      frameId: 0,
      type: 'image',
      url: 'http://a.example/x.png',
      ip: '10.0.0.1',
    });
    await ledger.record({
      tabId: 1,
      frameId: 0,
      type: 'main_frame',
      url: 'ftp://a.example/',
      ip: '10.0.0.1',
    });
    expect(await ledger.originServedLocally('http://a.example')).toBe(false);
  });

  it('survives a worker restart through session storage and drops malformed records', async () => {
    const { storage, data } = memoryStorage();
    await new ServedAddressLedger(storage).record(main(8, 'http://nas.example/', '192.168.0.2'));
    (data[SERVED_ADDRESSES_STORAGE_KEY] as Record<string, unknown[]>)['9'] = [
      { tabId: 1, frameId: 0, origin: 'http://x.example', ip: '10.0.0.1', time: 1 },
    ];
    const restarted = new ServedAddressLedger(storage);
    expect(await restarted.pageAddress(8, 'http://nas.example/')).toBe('local');
    expect(await restarted.originServedLocally('http://x.example')).toBe(false);
  });
});

describe('a page with many frames', () => {
  const frame = (tabId: number, frameId: number, url: string, ip: string) => ({
    tabId,
    frameId,
    type: 'sub_frame',
    url,
    ip,
  });

  it('never lets its frames push out where the page itself came from, before or after a restart', async () => {
    const { storage, data } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(7, 'https://intranet.looks-public.example/', '10.0.0.5'));
    for (let index = 1; index <= 30; index += 1)
      await ledger.record(frame(7, index, `https://ads${index}.example/f`, '93.184.215.14'));
    expect(await ledger.pageAddress(7, 'https://intranet.looks-public.example/a')).toBe('local');
    expect(ledger.originServedLocallyNow('https://intranet.looks-public.example')).toBe(true);
    const records = (data[SERVED_ADDRESSES_STORAGE_KEY] as Record<string, unknown[]>)['7']!;
    expect(records).toHaveLength(24);
    const restarted = new ServedAddressLedger(memoryStorage(data).storage);
    expect(await restarted.pageAddress(7, 'https://intranet.looks-public.example/a')).toBe('local');
    const oversized = {
      [SERVED_ADDRESSES_STORAGE_KEY]: {
        '7': [
          {
            tabId: 7,
            frameId: 0,
            origin: 'https://intranet.looks-public.example',
            ip: '10.0.0.5',
            time: 1,
          },
          ...Array.from({ length: 30 }, (_, index) => ({
            tabId: 7,
            frameId: index + 1,
            origin: `https://ads${index}.example`,
            ip: '93.184.215.14',
            time: 2 + index,
          })),
        ],
      },
    };
    const reloaded = new ServedAddressLedger(memoryStorage(oversized).storage);
    expect(await reloaded.pageAddress(7, 'https://intranet.looks-public.example/')).toBe('local');
  });
});

describe('readOriginAddress', () => {
  it('says local, public or unknown, so a caller can refuse an origin it never saw', async () => {
    const { storage, data } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    await ledger.record(main(1, 'https://github.com/', '140.82.112.3'));
    await ledger.record(main(2, 'https://router.example/', '192.168.0.1'));
    await ledger.recordProbe('https://probed.example', '93.184.215.14');
    const read = (origin: string) => readOriginAddress(origin, memoryStorage(data).storage);
    expect(await read('https://github.com')).toBe('public');
    expect(await read('https://router.example')).toBe('local');
    expect(await read('https://probed.example')).toBe('public');
    expect(await read('https://never-seen.example')).toBe('unknown');
    await expect(
      readOriginAddress('https://github.com', {
        get: async () => Promise.reject(new Error('unavailable')),
        set: async () => undefined,
      }),
    ).rejects.toThrow();
  });
});

describe('readOriginServedLocally', () => {
  it('answers from session storage and rejects when it cannot be read, so callers fail closed', async () => {
    const { storage } = memoryStorage();
    await new ServedAddressLedger(storage).record(main(1, 'http://nas.example/', '192.168.0.2'));
    expect(await readOriginServedLocally('http://nas.example', storage)).toBe(true);
    expect(await readOriginServedLocally('https://example.com', storage)).toBe(false);
    const broken: ServedAddressStorage = {
      get: async () => {
        throw new Error('storage unavailable');
      },
      set: async () => undefined,
    };
    await expect(readOriginServedLocally('https://example.com', broken)).rejects.toThrow();
  });
});

describe('resolveTaskSiteAddress', () => {
  it('uses what Chrome reported without probing', async () => {
    const ledger = new ServedAddressLedger(memoryStorage().storage);
    await ledger.record(main(1, 'https://github.com/', '140.82.112.3'));
    const probe = vi.fn();
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://github.com/x', probe)).toBe('public');
    expect(probe).not.toHaveBeenCalled();
  });

  it('probes an unseen page once per origin and keeps the answer', async () => {
    const ledger = new ServedAddressLedger(memoryStorage().storage);
    const probe = vi.fn(async () => '140.82.112.3');
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://github.com/a', probe)).toBe('public');
    expect(await resolveTaskSiteAddress(ledger, 2, 'https://github.com/b', probe)).toBe('public');
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('treats a private probe answer as local and a failed probe as unverifiable', async () => {
    const ledger = new ServedAddressLedger(memoryStorage().storage);
    expect(
      await resolveTaskSiteAddress(ledger, 1, 'http://wiki.corp.example/', async () => '10.1.2.3'),
    ).toBe('local');
    const failing = vi.fn(async () => null);
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://down.example/', failing)).toBe(
      'unverifiable',
    );
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://down.example/', failing)).toBe(
      'unverifiable',
    );
    expect(failing).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing for the session when the check was not sent because the tab moved', async () => {
    const { storage } = memoryStorage();
    const ledger = new ServedAddressLedger(storage);
    const probe = vi.fn(async (): Promise<string | null | undefined> => undefined);
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://moved.example/a', probe)).toBe(
      'unverifiable',
    );
    expect(await ledger.probeOf('https://moved.example')).toBeNull();
    probe.mockResolvedValueOnce('93.184.215.14');
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://moved.example/a', probe)).toBe(
      'public',
    );
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('lets a reload settle an unverifiable page', async () => {
    const ledger = new ServedAddressLedger(memoryStorage().storage);
    await resolveTaskSiteAddress(ledger, 1, 'https://down.example/', async () => null);
    await ledger.record(main(1, 'https://down.example/', '93.184.215.14'));
    expect(await resolveTaskSiteAddress(ledger, 1, 'https://down.example/', async () => null)).toBe(
      'public',
    );
  });
});

describe('probeOriginAddress', () => {
  it('sends nothing from a tab that has moved to another origin', async () => {
    const fetchSpy = vi.fn(async () => new Response(null));
    vi.stubGlobal('fetch', fetchSpy);
    const listen = { addListener: vi.fn(), removeListener: vi.fn() };
    vi.stubGlobal('chrome', {
      webRequest: { onResponseStarted: listen, onBeforeRedirect: listen },
      scripting: {
        // Runs the injected function here, in a document whose origin is not the target's.
        executeScript: vi.fn(
          async ({ func, args }: { func: (...a: unknown[]) => unknown; args: unknown[] }) => [
            { result: await func(...args) },
          ],
        ),
      },
    });
    try {
      expect(location.origin).not.toBe('https://target.example');
      await expect(probeOriginAddress('https://target.example', 4, 1000)).resolves.toBeUndefined();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
