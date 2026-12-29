import type { ClickDownloadApi } from '../../src/features/computer-use/downloadHold';

export const EXTENSION_ID = 'agi-extension';
const CHROME_NAME_WAIT_MS = 15_000;

type Item = chrome.downloads.DownloadItem;
type NameListener = (item: Item, suggest: () => void) => true | undefined;

function eventOf<Args extends unknown[]>(limit = Infinity) {
  const listeners = new Set<(...args: Args) => unknown>();
  return {
    listeners,
    addListener: (listener: (...args: Args) => unknown): void => {
      if (listeners.size >= limit) throw new Error('Too many listeners.');
      listeners.add(listener);
    },
    removeListener: (listener: (...args: Args) => unknown): void => void listeners.delete(listener),
  };
}

export interface FakeStart {
  url: string;
  /** The name Chrome is about to save it under. */
  name: string;
  referrer?: string;
  finalUrl?: string;
  mime?: string;
  /** Bytes already here and in all; a file whose bytes are all here is finished once it is named. */
  bytes?: [received: number, total: number];
  byExtensionId?: string;
}

/**
 * Chrome's downloads as measured in Chromium 160: one name listener per extension, a file whose bytes are
 * all here finishes as soon as its name is settled, paused or not, and an open name is settled by Chrome
 * after 15 seconds.
 */
export function createFakeDownloads() {
  const onCreated = eventOf<[Item]>();
  const onChanged = eventOf<[chrome.downloads.DownloadDelta]>();
  const onDeterminingFilename = eventOf<Parameters<NameListener>>(1);
  const items = new Map<number, Item>();
  const requested: string[] = [];
  /** What the site answers when an address is asked for again; `null` is an address that fails. */
  const second: { answer: Partial<FakeStart> | null; delayMs?: number } = { answer: {} };
  let lastId = 0;

  const change = (id: number, state: 'complete' | 'interrupted', error?: string): void => {
    const item = items.get(id)!;
    if (item.state !== 'in_progress') return;
    Object.assign(item, { state, ...(error ? { error } : {}) });
    for (const listener of [...onChanged.listeners])
      listener({
        id,
        state: { previous: 'in_progress', current: state },
        ...(error ? { error: { current: error } } : {}),
      } as chrome.downloads.DownloadDelta);
  };

  const start = (request: FakeStart): number => {
    const id = (lastId += 1);
    const [bytesReceived, totalBytes] = request.bytes ?? [10, 10];
    const item = {
      id,
      url: request.url,
      finalUrl: request.finalUrl ?? request.url,
      referrer: request.referrer ?? '',
      filename: '',
      mime: request.mime ?? 'text/csv',
      state: 'in_progress',
      paused: false,
      bytesReceived,
      totalBytes,
      fileSize: totalBytes,
    } as Item;
    items.set(id, item);
    for (const listener of [...onCreated.listeners]) listener({ ...item });
    // The event does not name the extension that started it; a search right after it does.
    if (request.byExtensionId) item.byExtensionId = request.byExtensionId;
    let named = false;
    const settleName = (): void => {
      if (named || item.state !== 'in_progress') return;
      named = true;
      item.filename = `/Users/someone/Downloads/${request.name}`;
      if (item.bytesReceived === item.totalBytes) change(id, 'complete');
    };
    const held = [...onDeterminingFilename.listeners].some(
      (listener) => listener({ ...item, filename: request.name }, settleName) === true,
    );
    if (held) setTimeout(settleName, CHROME_NAME_WAIT_MS);
    else settleName();
    return id;
  };

  const api = {
    onCreated,
    onChanged,
    onDeterminingFilename,
    search: async ({ id }: { id: number }) => {
      await Promise.resolve();
      return items.has(id) ? [{ ...items.get(id)! }] : [];
    },
    cancel: async (id: number) => change(id, 'interrupted', 'USER_CANCELED'),
    pause: async (id: number) => {
      const item = items.get(id)!;
      if (item.state !== 'in_progress') throw new Error('Download must be in progress');
      item.paused = true;
    },
    resume: async (id: number) => {
      const item = items.get(id)!;
      if (item.state !== 'in_progress') throw new Error('DownloadItem.canResume must be true');
      item.paused = false;
    },
    removeFile: async () => undefined,
    erase: async () => [],
    download: async ({ url }: { url: string }) => {
      requested.push(url);
      if (second.delayMs) await new Promise((done) => setTimeout(done, second.delayMs));
      if (!second.answer) throw new Error('Download failed');
      return start({ url, name: 'report.csv', ...second.answer, byExtensionId: EXTENSION_ID });
    },
  } as unknown as ClickDownloadApi;

  return {
    api,
    start,
    requested,
    second,
    item: (id: number): Item => items.get(id)!,
    /** The names of the files that are in the person's folder. */
    saved: (): string[] =>
      [...items.values()]
        .filter((item) => item.state === 'complete')
        .map((item) => item.filename.split('/').pop()!),
    listeners: { onCreated: onCreated.listeners, onNaming: onDeterminingFilename.listeners },
  };
}
