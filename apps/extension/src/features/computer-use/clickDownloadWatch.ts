import { isUserBlockedSite } from '../site-policy/userBlocklist';
import {
  isDangerousDownloadItem,
  notifyDownloadOutcome,
  notifyDownloadStopped,
  type DownloadAnswer,
  type DownloadOutcome,
  type DownloadQuestion,
} from '../browser-tools/downloadKind';

export type { DownloadAnswer, DownloadQuestion };
import { evaluateSiteAccess } from '../site-policy/store';

export const CLICK_DOWNLOAD_WATCH_MS = 10_000;
const NAME_RELEASE_SETTLE_MS = 500;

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
}

export interface ClickDownloadWatchOptions {
  /** Pages the task's tab is or was on; only a download one of them referred is judged. */
  ownerPageUrls: () => Promise<ReadonlyArray<string | null | undefined>>;
  /** Whether the site policy lets the assistant download from this address (a download the task caused). */
  allowed?: (url: string) => Promise<boolean>;
  /** Told when a download was stopped because the site it came from is blocked. */
  onForeignStopped?: (url: string) => void;
  /** The click was approved as the download of a program or a script: such a file is not held again. */
  approvedCode?: boolean;
  /** The click was approved as a download (the page announced it): it is not asked about a second time. */
  announced?: boolean;
  /** The person's own words asked for downloads: a download the task starts proceeds, code excepted. */
  askedFor?: boolean;
  /**
   * Whether the person's words asked for this download, consumed once per call: they cover one file, not
   * every file a page pushes during the task. When given it is used instead of `askedFor`.
   */
  takeAskedFor?: () => boolean;
  /**
   * Puts the question to the person: one card naming the file and the site. `allow` resumes the download,
   * `decline` cancels it, `unanswered` (nobody answered, or the task ended) leaves it paused.
   */
  ask?: (question: DownloadQuestion, signal?: AbortSignal) => Promise<DownloadAnswer>;
  signal?: AbortSignal;
  /** Tells the person what became of a download that was held, declined or could not be paused. */
  onOutcome?: (outcome: DownloadOutcome, name: string, host: string) => void;
  downloads?: ClickDownloadApi;
  windowMs?: number;
  /** Told the id of every download created while the watch is open, so its outcome can be reported. */
  onSeen?: (id: number) => void;
}

// Only a block ends a download: the person's block list, or an explicit organisation denial. A site that
// is merely not on the assistant's allowlist (a CDN, a signed-storage address, a site the person works on
// by the one approval) is where the file lives.
async function policyAllowsForeignDownload(url: string): Promise<boolean> {
  if (await isUserBlockedSite(url)) return false;
  const evaluation = await evaluateSiteAccess(url, 'download');
  return evaluation.allowed || evaluation.reason === 'not-allowlisted';
}

async function policyAllowsDownload(url: string): Promise<boolean> {
  // The same bar for a download the task started: the person's block list outranks everything, and
  // acting on a site includes downloading from it, so the allowlist is not the question.
  return policyAllowsForeignDownload(url);
}

function hostOfAddress(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return address;
  }
}

// A blob address is judged by the site that made it; any other scheme a policy
// cannot read is judged through the page that referred it.
function judgedAddress(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    return parsed.protocol === 'blob:' && parsed.origin !== 'null' ? parsed.origin : null;
  } catch {
    return null;
  }
}

function originOf(address: string | null | undefined): string | null {
  if (!address) return null;
  try {
    const origin = new URL(address).origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

/** The download was referred by, or served from the site of, one of the task's own pages. */
function startedByOwnerPage(
  item: chrome.downloads.DownloadItem,
  owners: ReadonlyArray<string | null | undefined>,
): boolean {
  const ownerOrigins = new Set(owners.map(originOf).filter((o): o is string => o !== null));
  if (ownerOrigins.size === 0) return false;
  return [item.referrer, item.url, item.finalUrl].some((address) => {
    const origin = originOf(address);
    return origin !== null && ownerOrigins.has(origin);
  });
}

/**
 * A click can start a download no one named: a link whose response carries a
 * file, a button that posts a form. For a short while after such an action, a
 * download created in that window is held to the same download rule that
 * download_file obeys, by every address it touches, and one the rule refuses
 * is cancelled and its file removed. Chrome does not say which tab began a
 * download, a download the task's page referred is judged by that page and by
 * its own addresses, and any other (one with no referrer, or one the person
 * started in another tab) by its own addresses alone: the person's block list
 * and the organisation's policy apply to every file that arrives meanwhile.
 */
export function watchClickDownloads(options: ClickDownloadWatchOptions): () => void {
  const api =
    options.downloads ??
    (typeof chrome === 'undefined' ? undefined : (chrome.downloads as unknown as ClickDownloadApi));
  if (!api?.onCreated) return () => undefined;
  const allowed = options.allowed ?? policyAllowsDownload;
  const foreignStopped = options.onForeignStopped ?? notifyDownloadStopped;
  const told = options.onOutcome ?? notifyDownloadOutcome;
  const open = new Map<number, Listener<[chrome.downloads.DownloadDelta]>>();
  // Downloads a block ended: they are not paused or asked about afterwards.
  const refused = new Set<number>();
  let watching = true;

  // A small file is complete before a pause can stop it, so its name is held back until the download
  // is decided: Chrome does not finish it before then.
  const heldNames = new Map<
    number,
    { name?: string; release?: () => void; decide?: (name: string) => void }
  >();
  const onNaming: NameListener = (item, suggest) => {
    const held = heldNames.get(item.id);
    if (!held) return undefined;
    held.name = item.filename;
    held.release = suggest;
    held.decide?.(item.filename);
    return true;
  };
  const releaseName = (id: number): void => {
    const held = heldNames.get(id);
    heldNames.delete(id);
    try {
      held?.release?.();
    } catch {
      // Chrome stopped waiting for the name, or the download ended.
    }
    stopNaming();
  };
  const stopNaming = (): void => {
    if (!watching && heldNames.size === 0) api.onDeterminingFilename?.removeListener(onNaming);
  };

  const settle = (id: number): void => {
    const listener = open.get(id);
    if (listener) api.onChanged.removeListener(listener);
    open.delete(id);
    if (!heldNames.get(id)?.release) releaseName(id);
  };

  const refuse = async (id: number, address: string): Promise<void> => {
    refused.add(id);
    settle(id);
    // Only a site the person (or their organisation) blocked ends a download, and only one still coming
    // in is cancelled: a file that had already finished is left where it is (a completed download is
    // never deleted) and the person is told so, not told it was stopped.
    const [item] = await api.search({ id }).catch(() => []);
    if (item?.state === 'complete') {
      told('kept', '', hostOfAddress(address));
      return;
    }
    await api.cancel(id).catch(() => undefined);
    releaseName(id);
    foreignStopped(address);
  };

  const judge = async (id: number, addresses: ReadonlyArray<string | undefined>): Promise<void> => {
    for (const address of addresses) {
      const judged = judgedAddress(address);
      if (!judged) continue;
      const permitted = await allowed(judged).catch(() => false);
      if (!permitted) {
        await refuse(id, judged);
        return;
      }
    }
  };

  const onCreated = (item: chrome.downloads.DownloadItem): void => {
    // Every download created while the watch is open is the task's, whoever referred it: a link with
    // `rel=noreferrer`, a page under `Referrer-Policy: no-referrer`, a frame from another site and a
    // `blob:` address name no referrer the task's page matches, and a referrer is what a page chooses to
    // send. A file that arrives within the window and belongs to the person's own browsing is asked about
    // too: asking is the safe direction, and a block applies to every address the file touches.
    if (api.onDeterminingFilename) heldNames.set(item.id, {});
    void options
      .ownerPageUrls()
      .catch(() => [] as ReadonlyArray<string | null | undefined>)
      .then(async (owners) => {
        // Reported to the agent only when the task's own page referred it or its site served it
        // (a blob: address carries its page's origin): a file the person began in another tab is
        // still held to the rule above, but its name is not handed to the model.
        if (startedByOwnerPage(item, owners)) options.onSeen?.(item.id);
        // A download the page started that nobody asked for is paused the moment it is seen and put to the
        // person on one card that names the file and the site (a program or a script is asked about even
        // when the person asked for a download). Yes resumes it, no cancels it and says so, no answer
        // leaves it paused and says so. A download the person asked for proceeds, and so does one whose
        // click they approved as a download. Nothing is deleted, and nothing is cancelled unannounced.
        let cancelled = false;
        let held = false;
        let queue: Promise<void> = Promise.resolve();
        const hostOf = (address: string | undefined): string => {
          try {
            return address ? new URL(address).hostname : '';
          } catch {
            return '';
          }
        };
        const nameOf = (known: { filename?: string; finalUrl?: string; url?: string }): string => {
          const fromFile = known.filename?.split(/[/\\]/u).pop();
          if (fromFile) return fromFile;
          for (const address of [known.finalUrl, known.url]) {
            try {
              const last = address ? new URL(address).pathname.split('/').pop() : '';
              if (last) return decodeURIComponent(last);
            } catch {
              // Try the next address.
            }
          }
          return hostOf(known.finalUrl ?? known.url) || 'a file';
        };
        const question = (
          known: { filename?: string; finalUrl?: string; url?: string },
          code: boolean,
        ): void => {
          queue = queue
            .then(async () => {
              if (cancelled || refused.has(item.id)) return;
              const paused = await Promise.resolve()
                .then(() => api.pause?.(item.id) ?? Promise.reject(new Error('no pause')))
                .then(
                  () => true,
                  () => false,
                );
              const filename = known.filename || heldNames.get(item.id)?.name || item.filename;
              const name = nameOf({ ...item, ...known, filename });
              const host = hostOf(known.finalUrl ?? known.url ?? item.finalUrl ?? item.url);
              // A file that had already finished cannot be paused, so it cannot be asked about: the
              // person is told it is there, unopened.
              if (!paused) {
                told(code ? 'found' : 'late', name, host);
                return;
              }
              const answer = await (
                options.ask?.({ name, host, code }, options.signal) ??
                Promise.resolve<DownloadAnswer>('unanswered')
              ).catch((): DownloadAnswer => 'unanswered');
              if (answer === 'allow') {
                await api.resume?.(item.id)?.catch(() => undefined);
                return;
              }
              // Chrome waits 15 seconds for a name, and a small file is there once it stops: say so.
              if (answer === 'unanswered' && heldNames.get(item.id)?.release) {
                releaseName(item.id);
                await new Promise((resolve) => setTimeout(resolve, NAME_RELEASE_SETTLE_MS));
              }
              const [now] = await api.search({ id: item.id }).catch(() => []);
              if (now?.state === 'complete') {
                told(code ? 'found' : 'late', name, host);
                return;
              }
              if (answer === 'decline') {
                cancelled = true;
                settle(item.id);
                await api.cancel(item.id).catch(() => undefined);
                told('declined', name, host);
              } else told('unanswered', name, host);
            })
            .catch(() => undefined);
        };
        const holdIfCode = async (known: {
          filename?: string;
          finalUrl?: string;
          mime?: string;
        }): Promise<void> => {
          if (held || options.approvedCode === true || !isDangerousDownloadItem(known)) return;
          held = true;
          question(known, true);
        };
        const onChanged: Listener<[chrome.downloads.DownloadDelta]> = (delta) => {
          if (delta.id !== item.id) return;
          void holdIfCode({
            filename: delta.filename?.current,
            finalUrl: delta.finalUrl?.current,
            mime: delta.mime?.current,
          });
          if (delta.finalUrl?.current) void judge(item.id, [delta.finalUrl.current]);
          if (delta.state?.current !== undefined && delta.state.current !== 'in_progress')
            settle(item.id);
        };
        open.set(item.id, onChanged);
        api.onChanged.addListener(onChanged);
        await judge(item.id, [item.referrer, item.url, item.finalUrl]);
        if (
          !refused.has(item.id) &&
          options.announced !== true &&
          !(options.takeAskedFor ? options.takeAskedFor() : options.askedFor === true)
        ) {
          // One that is plainly a program is asked about once, as a program.
          if (!held && options.approvedCode !== true && isDangerousDownloadItem(item)) {
            held = true;
            question(item, true);
          } else question(item, false);
        }
        await holdIfCode(item);
        // The name Chrome is about to save it under can show a program no address announced.
        const decide = (name: string): void => {
          void holdIfCode({ filename: name, mime: item.mime, finalUrl: item.finalUrl });
          void queue.then(() => releaseName(item.id));
        };
        const naming = heldNames.get(item.id);
        if (naming?.release) decide(naming.name ?? '');
        else if (naming) naming.decide = decide;
        const [current] = await api.search({ id: item.id });
        if (current) await holdIfCode(current);
        if (current?.state !== undefined && current.state !== 'in_progress') settle(item.id);
        else if (current?.finalUrl) await judge(item.id, [current.finalUrl]);
      })
      .catch(() => releaseName(item.id));
  };

  const stop = (): void => {
    if (!watching) return;
    watching = false;
    clearTimeout(timer);
    api.onCreated.removeListener(onCreated);
    stopNaming();
  };
  api.onCreated.addListener(onCreated);
  api.onDeterminingFilename?.addListener(onNaming);
  const timer = setTimeout(stop, options.windowMs ?? CLICK_DOWNLOAD_WATCH_MS);
  return stop;
}

export const DOWNLOAD_OUTCOME_WAIT_MS = 5_000;
const DOWNLOAD_OUTCOME_POLL_MS = 200;

function savedName(item: chrome.downloads.DownloadItem): string {
  // Only the file's own name: the folder it was saved in is the person's and says nothing to the task.
  const fromFile = item.filename?.split(/[/\\]/u).pop();
  if (fromFile) return fromFile;
  try {
    const last = new URL(item.finalUrl || item.url).pathname.split('/').pop();
    if (last) return `${decodeURIComponent(last)} (name not yet given by Chrome)`;
  } catch {
    // An address that does not parse names nothing.
  }
  return 'a file (name not yet given by Chrome)';
}

/** One line on what Chrome did with a download, from its own record. */
export function describeDownloadItem(item: chrome.downloads.DownloadItem): string {
  const name = savedName(item);
  if (item.state === 'complete') {
    const size = item.fileSize > 0 ? item.fileSize : item.bytesReceived;
    return `Chrome finished the download: saved as ${name} (${size} bytes).${item.exists === false ? ' The file has since been moved or deleted.' : ''}`;
  }
  if (item.state === 'interrupted')
    return `Chrome did not finish the download of ${name}: ${item.error ?? 'interrupted'}.`;
  if (item.paused)
    return `The download of ${name} is paused, waiting for the person's answer on the card.`;
  const total = item.totalBytes > 0 ? ` of ${item.totalBytes}` : '';
  return `The download of ${name} is still in progress (${item.bytesReceived}${total} bytes so far); it was not confirmed finished.`;
}

/**
 * What became of the downloads a step started, read from Chrome's own records: each is waited on,
 * briefly, until it finishes, fails or pauses for the person, then described by the name Chrome saved it
 * under, its size, or the failure. A download Chrome no longer knows is said to be unknown.
 */
export async function describeDownloadOutcomes(
  ids: readonly number[],
  options: { downloads?: ClickDownloadApi; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<string[]> {
  const api =
    options.downloads ??
    (typeof chrome === 'undefined' ? undefined : (chrome.downloads as unknown as ClickDownloadApi));
  if (!api || ids.length === 0) return [];
  const deadline =
    Date.now() + Math.min(options.timeoutMs ?? DOWNLOAD_OUTCOME_WAIT_MS, DOWNLOAD_OUTCOME_WAIT_MS);
  const lines: string[] = [];
  for (const id of ids) {
    let item: chrome.downloads.DownloadItem | undefined;
    for (;;) {
      [item] = await api.search({ id }).catch(() => []);
      const settled = !item || item.state !== 'in_progress' || item.paused;
      if (settled || Date.now() >= deadline || options.signal?.aborted) break;
      await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_OUTCOME_POLL_MS));
    }
    lines.push(
      item
        ? describeDownloadItem(item)
        : 'Chrome no longer has a record of a download this step started.',
    );
  }
  return lines;
}
