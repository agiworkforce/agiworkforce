/** Chrome waits 15 seconds for a name; what must not be saved is ended well before that. */
export const NAME_HOLD_LIMIT_MS = 12_000;
const REMEMBERED_DOWNLOADS = 100;
/** What does not answer by then is taken as not known, and the download is asked about. */
export const DOWNLOAD_LOOKUP_LIMIT_MS = 2_500;
/** Long enough for the event that woke the worker to arrive. */
const LEFTOVER_ANSWERED_MS = 1_000;

type Listener<Args extends unknown[]> = (...args: Args) => void;

type NameListener = (item: chrome.downloads.DownloadItem, suggest: () => void) => true | undefined;

interface DownloadEvent<Args extends unknown[]> {
  addListener(listener: Listener<Args>): void;
  removeListener(listener: Listener<Args>): void;
}

export interface ClickDownloadApi {
  onCreated: DownloadEvent<[chrome.downloads.DownloadItem]>;
  onChanged: DownloadEvent<[chrome.downloads.DownloadDelta]>;
  /** Answered later: Chrome does not finish a download whose name is still open, for up to 15 seconds. */
  onDeterminingFilename?: {
    addListener(listener: NameListener): void;
    removeListener(listener: NameListener): void;
  };
  search(query: { id: number }): Promise<chrome.downloads.DownloadItem[]>;
  cancel(id: number): Promise<void>;
  pause?(id: number): Promise<void>;
  resume?(id: number): Promise<void>;
  removeFile(id: number): Promise<void>;
  erase(query: { id: number }): Promise<number[]>;
  download?(options: { url: string; conflictAction: 'uniquify' }): Promise<number>;
}

/** What the person's answer, or the lack of one, made of a download that was held for them. */
export type HeldDownloadState =
  'waiting' | 'declined' | 'unanswered' | 'fetched-again' | 'not-again' | 'blocked';

export interface DownloadHolder {
  /** The address of the download AGI itself starts again. Such a holder takes that one and no other. */
  readonly own?: string;
  /** Whether a page of this holder's task started the download. */
  owns(item: chrome.downloads.DownloadItem): Promise<boolean>;
  /** Whether a page the person has open outside this holder's task started it; without it, never. */
  outside?(item: chrome.downloads.DownloadItem): Promise<boolean>;
  take(item: chrome.downloads.DownloadItem, starter: DownloadStarter): void;
}

/** `task`: a page of the task. `person`: a page open outside every task. `unknown`: nothing says. */
export type DownloadStarter = 'task' | 'person' | 'unknown';

interface HeldName {
  name?: string;
  release?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  limitReached?: boolean;
  onLimit?: () => void;
  readonly onNamed: Array<(name: string) => void>;
}

function remember<Value>(map: Map<number, Value>, id: number, value: Value): void {
  map.delete(id);
  map.set(id, value);
  for (const oldest of map.keys()) {
    if (map.size <= REMEMBERED_DOWNLOADS) break;
    map.delete(oldest);
  }
}

/** The answer, or `otherwise` when it fails or does not come in time. */
export function withinLimit<Value>(answer: Promise<Value>, otherwise: Value): Promise<Value> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(otherwise), DOWNLOAD_LOOKUP_LIMIT_MS);
    const settle = (value: Value): void => {
      clearTimeout(timer);
      resolve(value);
    };
    answer.then(settle, () => settle(otherwise));
  });
}

/**
 * The one place that listens for the names Chrome is about to save downloads under. Chrome allows an
 * extension a single such listener and throws at a second, while several tasks watch at once, so the
 * listener is shared here and each download is given to one watch.
 */
export class DownloadHold {
  private readonly holders: DownloadHolder[] = [];
  private readonly held = new Map<number, HeldName>();
  private readonly seen = new Map<number, true>();
  private readonly names = new Map<number, string>();
  private readonly states = new Map<number, HeldDownloadState>();
  private listening = false;

  constructor(private readonly api: ClickDownloadApi) {}

  /** Lets a holder take downloads until the returned function is called. */
  open(holder: DownloadHolder): () => void {
    this.holders.push(holder);
    const created = (item: chrome.downloads.DownloadItem): void => void this.arrived(item);
    const close = (): void => {
      const at = this.holders.indexOf(holder);
      if (at === -1) return;
      this.holders.splice(at, 1);
      this.api.onCreated.removeListener(created);
      this.stopListening();
    };
    this.startListening();
    this.api.onCreated.addListener(created);
    return close;
  }

  /**
   * Called as the worker starts. Chrome keeps the listener of a worker that ended while it held a name:
   * it wakes this one for every later download and waits 15 seconds for an answer nobody gives. The
   * listener is there at once to let that name go, and taking it away again ends the old registration.
   */
  dropLeftover(): void {
    this.startListening();
    setTimeout(() => this.stopListening(), LEFTOVER_ANSWERED_MS);
  }

  /** Calls back with the name Chrome chose, at once when it is known. */
  whenNamed(id: number, then: (name: string) => void): void {
    const held = this.held.get(id);
    if (held?.name !== undefined) then(held.name);
    else held?.onNamed.push(then);
  }

  /** The name Chrome chose, or undefined when it does not come in time. */
  async nameWithin(id: number, waitMs: number): Promise<string | undefined> {
    if (!this.held.has(id)) return this.names.get(id);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), waitMs);
      this.whenNamed(id, (name) => {
        clearTimeout(timer);
        resolve(name);
      });
    });
  }

  /** What to do when the name cannot be held open much longer. Undefined takes the last one back. */
  atLimit(id: number, then: (() => void) | undefined): void {
    const held = this.held.get(id);
    if (!held) return;
    held.onLimit = then;
    if (held.limitReached) then?.();
  }

  release(id: number): void {
    const held = this.held.get(id);
    if (!held) return;
    this.held.delete(id);
    clearTimeout(held.timer);
    try {
      held.release?.();
    } catch {
      // Chrome stopped waiting for the name, or the download ended.
    }
    this.stopListening();
  }

  knownName(id: number): string | undefined {
    return this.names.get(id);
  }

  note(id: number, state: HeldDownloadState | undefined): void {
    if (state) remember(this.states, id, state);
    else this.states.delete(id);
  }

  stateOf(id: number): HeldDownloadState | undefined {
    return this.states.get(id);
  }

  private readonly onNaming: NameListener = (item, suggest) => {
    const held = this.held.get(item.id);
    if (!held) return undefined;
    held.name = item.filename;
    held.release = suggest;
    remember(this.names, item.id, item.filename);
    held.timer = setTimeout(() => {
      held.limitReached = true;
      held.onLimit?.();
    }, NAME_HOLD_LIMIT_MS);
    for (const then of held.onNamed.splice(0)) then(item.filename);
    return true;
  };

  private async arrived(item: chrome.downloads.DownloadItem): Promise<void> {
    if (this.seen.has(item.id)) return;
    remember(this.seen, item.id, true);
    const watching = [...this.holders];
    // Held before anything is asked: Chrome settles the name of a small file within milliseconds.
    if (this.listening) this.held.set(item.id, { onNamed: [] });
    const own = await this.startedByAgi(item);
    // A download AGI started has its own checks; the one it fetches again after a yes is taken here.
    const again = watching.filter((holder) => holder.own === item.url);
    const watches = watching.filter((holder) => holder.own === undefined);
    // Without a record, or without another watch, the address tells: it is never left unchecked.
    const candidates =
      own || (own === undefined && again.length > 0) || !watches.length ? again : watches;
    if (candidates.length === 0) return this.release(item.id);
    const newest = candidates[candidates.length - 1]!;
    if (
      candidates.every((holder) => holder.outside) &&
      (await withinLimit(this.fromOutside(item, candidates), false))
    )
      return newest.take(item, 'person');
    const owner = await withinLimit(this.ownerOf(item, candidates), undefined);
    if (owner) owner.take(item, 'task');
    else newest.take(item, 'unknown');
  }

  private async ownerOf(
    item: chrome.downloads.DownloadItem,
    holders: readonly DownloadHolder[],
  ): Promise<DownloadHolder | undefined> {
    for (const holder of [...holders].reverse())
      if (await holder.owns(item).catch(() => false)) return holder;
    return undefined;
  }

  /**
   * Chrome's event does not name the extension that began a download; its record right after it does.
   * Undefined when there is no record.
   */
  private async startedByAgi(item: chrome.downloads.DownloadItem): Promise<boolean | undefined> {
    const ownId = typeof chrome === 'undefined' ? undefined : chrome.runtime?.id;
    if (ownId === undefined) return false;
    const [record] = item.byExtensionId
      ? [item]
      : await withinLimit(this.api.search({ id: item.id }), []);
    return record && record.byExtensionId === ownId;
  }

  /** Only when it is outside every task being watched: a page of any of them makes it a task's. */
  private async fromOutside(
    item: chrome.downloads.DownloadItem,
    holders: readonly DownloadHolder[],
  ): Promise<boolean> {
    for (const holder of holders)
      if (!(await holder.outside?.(item).catch(() => false))) return false;
    return true;
  }

  private startListening(): void {
    if (this.listening || !this.api.onDeterminingFilename) return;
    try {
      this.api.onDeterminingFilename.addListener(this.onNaming);
      this.listening = true;
    } catch {
      // Without the listener a download is still paused and asked about; only a small one is quicker.
    }
  }

  private stopListening(): void {
    if (!this.listening || this.holders.length > 0 || this.held.size > 0) return;
    this.api.onDeterminingFilename?.removeListener(this.onNaming);
    this.listening = false;
  }
}

const holds = new WeakMap<ClickDownloadApi, DownloadHold>();

export function downloadHoldOf(api: ClickDownloadApi): DownloadHold {
  const known = holds.get(api);
  if (known) return known;
  const hold = new DownloadHold(api);
  holds.set(api, hold);
  return hold;
}
