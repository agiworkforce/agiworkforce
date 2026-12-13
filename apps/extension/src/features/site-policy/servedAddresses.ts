import { isLocalIpAddress } from '../computer-use/hostClass';

/**
 * Where each page and frame was actually loaded from, as Chrome saw the response. A public-looking
 * name can be served from a private, loopback or link-local address (an intranet host, a router
 * reached by DNS rebinding, `*.nip.io`), and such a page is a local page whatever it is called. The
 * debugger only sees loads that happen while it is attached, which misses the page a task starts on;
 * the service worker's response listener sees every load, so the start page is judged before the
 * first action.
 *
 * Only `{ tabId, frameId, origin, ip, time }` is kept, in session storage (gone when the browser
 * closes, never synced): no path, query, header or body. A tab's records go when the tab closes or
 * its top document moves to another origin.
 */
export const SERVED_ADDRESSES_STORAGE_KEY = 'agi_served_addresses_v1';

export interface ServedAddressRecord {
  readonly tabId: number;
  readonly frameId: number;
  readonly origin: string;
  /** null when Chrome reported no address (a response from the HTTP cache or the site's own service worker). */
  readonly ip: string | null;
  readonly time: number;
}

/** The fields of a `chrome.webRequest.onResponseStarted` event this module reads. */
export interface ServedResponse {
  readonly tabId: number;
  readonly frameId: number;
  readonly type: string;
  readonly url: string;
  readonly ip?: string;
  readonly timeStamp?: number;
}

/**
 * `local`: the page's document came from a private, loopback or link-local address.
 * `public`: it came from any other address.
 * `unknown`: the document was seen but Chrome gave no address (cache or service worker).
 * `unseen`: no response for this page was observed, typically a tab opened before the extension
 * started listening.
 */
export type ServedPageAddress = 'local' | 'public' | 'unknown' | 'unseen';

type Ledger = Record<string, ServedAddressRecord[]>;

const MAX_TABS = 200;
const MAX_PROBES = 200;
/** The ledger entry for the worker's own address checks, one record per origin (tab id -1). */
const PROBE_KEY = 'probes';
const MAX_FRAMES_PER_TAB = 24;
const MAX_ORIGIN_CHARS = 300;
const MAX_IP_CHARS = 64;

export interface ServedAddressStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function sessionStorage(): ServedAddressStorage {
  return chrome.storage.session;
}

export function originOfHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.length <= MAX_ORIGIN_CHARS ? parsed.origin : null;
  } catch {
    return null;
  }
}

function validRecord(value: unknown): value is ServedAddressRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(record['tabId']) &&
    (record['tabId'] as number) >= -1 &&
    Number.isSafeInteger(record['frameId']) &&
    (record['frameId'] as number) >= 0 &&
    typeof record['origin'] === 'string' &&
    originOfHttpUrl(record['origin']) === record['origin'] &&
    (record['ip'] === null ||
      (typeof record['ip'] === 'string' &&
        record['ip'].length > 0 &&
        record['ip'].length <= MAX_IP_CHARS)) &&
    typeof record['time'] === 'number' &&
    Number.isFinite(record['time'])
  );
}

/**
 * A tab's records, capped: the top document's record always stays, and only subframes are dropped
 * (oldest first). A page with many frames must not push its own address out, which would turn a
 * private page into one with no record.
 */
function capTabRecords(records: ServedAddressRecord[]): ServedAddressRecord[] {
  const top = records.filter((record) => record.frameId === 0).slice(-1);
  const frames = records.filter((record) => record.frameId !== 0);
  return [...top, ...frames.slice(-(MAX_FRAMES_PER_TAB - top.length))];
}

function parseLedger(value: unknown): Ledger {
  const ledger: Ledger = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ledger;
  for (const [key, records] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(records)) continue;
    const probes = key === PROBE_KEY;
    const valid = records
      .filter(validRecord)
      .filter((record) =>
        probes ? record.tabId === -1 && record.frameId === 0 : String(record.tabId) === key,
      );
    if (valid.length > 0) ledger[key] = probes ? valid.slice(-MAX_PROBES) : capTabRecords(valid);
  }
  return ledger;
}

/**
 * The ledger as one owner in the service worker: an in-memory copy, read once from session storage
 * (it survives a worker restart, not a browser restart), with writes applied in order.
 */
export class ServedAddressLedger {
  private ledger: Ledger | null = null;
  private loading: Promise<Ledger> | null = null;
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly storage: ServedAddressStorage = sessionStorage()) {}

  private load(): Promise<Ledger> {
    if (this.ledger) return Promise.resolve(this.ledger);
    this.loading ??= this.storage
      .get(SERVED_ADDRESSES_STORAGE_KEY)
      .then((stored) => parseLedger(stored[SERVED_ADDRESSES_STORAGE_KEY]))
      .catch(() => ({}))
      .then((loaded) => {
        // A record taken while the read was in flight wins over the stored copy of the same tab.
        this.ledger = { ...loaded, ...(this.ledger ?? {}) };
        return this.ledger;
      });
    return this.loading;
  }

  private mutate(change: (ledger: Ledger) => boolean): Promise<void> {
    this.writes = this.writes
      .then(async () => {
        const ledger = await this.load();
        if (!change(ledger)) return;
        const tabs = Object.keys(ledger).filter((key) => key !== PROBE_KEY);
        for (const stale of tabs.slice(0, Math.max(0, tabs.length - MAX_TABS)))
          delete ledger[stale];
        await this.storage.set({ [SERVED_ADDRESSES_STORAGE_KEY]: ledger });
      })
      .catch(() => undefined);
    return this.writes;
  }

  record(response: ServedResponse): Promise<void> {
    const { tabId, frameId, type } = response;
    if (!Number.isSafeInteger(tabId) || tabId < 0 || !Number.isSafeInteger(frameId) || frameId < 0)
      return Promise.resolve();
    if (type !== 'main_frame' && type !== 'sub_frame') return Promise.resolve();
    const origin = originOfHttpUrl(response.url);
    if (!origin) return Promise.resolve();
    const reported =
      typeof response.ip === 'string' &&
      response.ip.length > 0 &&
      response.ip.length <= MAX_IP_CHARS
        ? response.ip
        : null;
    const time =
      typeof response.timeStamp === 'number' && Number.isFinite(response.timeStamp)
        ? response.timeStamp
        : Date.now();
    return this.mutate((ledger) => {
      const key = String(tabId);
      let records = ledger[key] ?? [];
      if (type === 'main_frame') {
        const top = records.find((record) => record.frameId === 0);
        // A top document on another origin starts the tab afresh.
        if (top && top.origin !== origin) records = [];
      }
      const previous = records.find(
        (record) => record.frameId === frameId && record.origin === origin,
      );
      // A response with no address (cache, service worker) keeps the address last seen for this frame
      // and origin: it is the same document source, not evidence of a new one.
      const ip = reported ?? previous?.ip ?? null;
      // The same frame on the same origin from the same address changes nothing worth a write.
      if (previous && previous.ip === ip && records === ledger[key]) return false;
      records = records.filter((record) => record.frameId !== frameId);
      records.push({ tabId, frameId, origin, ip, time });
      ledger[key] = capTabRecords(records);
      return true;
    });
  }

  forgetTab(tabId: number): Promise<void> {
    return this.mutate((ledger) => {
      const key = String(tabId);
      if (!ledger[key]) return false;
      delete ledger[key];
      return true;
    });
  }

  /**
   * The worker's own check of an origin's address (see `probeOriginAddress`): `ip` is null when the
   * check failed, timed out or Chrome reported no address. Kept once per origin for the session.
   */
  recordProbe(origin: string, ip: string | null): Promise<void> {
    if (originOfHttpUrl(origin) !== origin) return Promise.resolve();
    const address =
      typeof ip === 'string' && ip.length > 0 && ip.length <= MAX_IP_CHARS ? ip : null;
    return this.mutate((ledger) => {
      const probes = (ledger[PROBE_KEY] ?? []).filter((record) => record.origin !== origin);
      probes.push({ tabId: -1, frameId: 0, origin, ip: address, time: Date.now() });
      ledger[PROBE_KEY] = probes.slice(-MAX_PROBES);
      return true;
    });
  }

  /** The worker's earlier check of this origin, if one was made this session. */
  async probeOf(origin: string): Promise<ServedAddressRecord | null> {
    const ledger = await this.load();
    return (ledger[PROBE_KEY] ?? []).find((record) => record.origin === origin) ?? null;
  }

  /**
   * Where the top document of `tabId` at `url` came from: the response Chrome reported for it, else
   * the worker's own check of the origin.
   */
  async pageAddress(tabId: number, url: string): Promise<ServedPageAddress> {
    const origin = originOfHttpUrl(url);
    if (!origin) return 'unseen';
    const ledger = await this.load();
    const top = (ledger[String(tabId)] ?? []).find(
      (record) => record.frameId === 0 && record.origin === origin,
    );
    if (top?.ip) return isLocalIpAddress(top.ip) ? 'local' : 'public';
    const probe = (ledger[PROBE_KEY] ?? []).find((record) => record.origin === origin);
    if (probe?.ip) return isLocalIpAddress(probe.ip) ? 'local' : 'public';
    return top ? 'unknown' : 'unseen';
  }

  /**
   * What is known of where this origin is served from, across every open tab, frame and the worker's
   * own checks: `local` when any of them came from a private, loopback or link-local address,
   * `public` when at least one came from another address and none locally, `unknown` when no address
   * was ever seen. A caller that must not treat a local page as ordinary refuses `unknown`.
   */
  async originAddress(origin: string): Promise<'local' | 'public' | 'unknown'> {
    const ledger = await this.load();
    let seenPublic = false;
    for (const records of Object.values(ledger)) {
      for (const record of records) {
        if (record.origin !== origin || record.ip === null) continue;
        if (isLocalIpAddress(record.ip)) return 'local';
        seenPublic = true;
      }
    }
    return seenPublic ? 'public' : 'unknown';
  }

  /** Whether any open tab or frame loaded this origin from a private, loopback or link-local address. */
  async originServedLocally(origin: string): Promise<boolean> {
    const ledger = await this.load();
    return Object.values(ledger).some((records) =>
      records.some(
        (record) => record.origin === origin && record.ip !== null && isLocalIpAddress(record.ip),
      ),
    );
  }

  /** The same answer from the in-memory copy, for synchronous gates; false until the copy is read. */
  originServedLocallyNow(origin: string): boolean {
    if (!this.ledger) {
      void this.load();
      return false;
    }
    return Object.values(this.ledger).some((records) =>
      records.some(
        (record) => record.origin === origin && record.ip !== null && isLocalIpAddress(record.ip),
      ),
    );
  }

  /** Reads the copy now, so the synchronous gates have it. */
  ready(): Promise<void> {
    return this.load().then(() => undefined);
  }
}

/**
 * The same questions from an extension page (the side panel) or a one-off check, read straight from
 * session storage. Extension pages are trusted contexts; the content script cannot read it. A storage
 * error rejects, so a caller that fails closed refuses instead of reading an empty ledger as "public".
 */
async function readLedgerStrict(storage: ServedAddressStorage): Promise<ServedAddressLedger> {
  const stored = await storage.get(SERVED_ADDRESSES_STORAGE_KEY);
  const snapshot: ServedAddressStorage = {
    get: async () => stored,
    set: async () => undefined,
  };
  return new ServedAddressLedger(snapshot);
}

export async function readServedPageAddress(
  tabId: number,
  url: string,
  storage: ServedAddressStorage = sessionStorage(),
): Promise<ServedPageAddress> {
  return (await readLedgerStrict(storage)).pageAddress(tabId, url);
}

/** `originAddress` read from session storage; a storage error rejects, so a caller can fail closed. */
export async function readOriginAddress(
  origin: string,
  storage: ServedAddressStorage = sessionStorage(),
): Promise<'local' | 'public' | 'unknown'> {
  return (await readLedgerStrict(storage)).originAddress(origin);
}

export async function readOriginServedLocally(
  origin: string,
  storage: ServedAddressStorage = sessionStorage(),
): Promise<boolean> {
  return (await readLedgerStrict(storage)).originServedLocally(origin);
}
