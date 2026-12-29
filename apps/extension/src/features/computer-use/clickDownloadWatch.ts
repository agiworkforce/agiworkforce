import { isUserBlockedSite } from '../site-policy/userBlocklist';
import {
  fileNamesInAddress,
  isDangerousDownloadItem,
  isDangerousDownloadUrl,
  notifyDownloadOutcome,
  notifyDownloadStopped,
  type DownloadAnswer,
  type DownloadCardOutcome,
  type DownloadOutcome,
  type DownloadQuestion,
  type DownloadReply,
} from '../browser-tools/downloadKind';

export type { DownloadAnswer, DownloadReply, DownloadQuestion };
import { evaluateSiteAccess } from '../site-policy/store';
import {
  downloadHoldOf,
  withinLimit,
  type ClickDownloadApi,
  type DownloadHold,
  type HeldDownloadState,
} from './downloadHold';

export type { ClickDownloadApi };

export const CLICK_DOWNLOAD_WATCH_MS = 10_000;
const NAME_WAIT_MS = 500;
/** Chrome reports a download at the time it gives its id; one not seen by then would go unchecked. */
const FETCHED_AGAIN_SEEN_MS = 1_000;
/**
 * Chrome finishes a paused download by itself once every byte it still needs is on this computer, and
 * a little can be here before Chrome counts it. Less than this left to come is taken for that.
 */
const BYTES_CHROME_MAY_HOLD = 1024 * 1024;

type Listener<Args extends unknown[]> = (...args: Args) => void;

export interface ClickDownloadWatchOptions {
  /** Pages the task's tab is or was on; only a download one of them referred is judged. */
  ownerPageUrls: () => Promise<ReadonlyArray<string | null | undefined>>;
  /**
   * The pages open now: in the task's tabs, frames included, and in every other tab. A download from a
   * site only the others are on is the person's own: only a block applies to it.
   */
  openPages?: () => Promise<OpenPages>;
  /** Whether the site policy lets the assistant download from this address (a download the task caused). */
  allowed?: (url: string) => Promise<boolean>;
  /** Told when a download was stopped because the site it came from is blocked. */
  onForeignStopped?: (url: string) => void;
  /**
   * The address of the file when the click was approved as a download. The yes covers one file, by the
   * name, site and kind this address gives; anything else is asked about.
   */
  approvedAddress?: string;
  /** The person's own words asked for downloads: a download the task starts proceeds, code excepted. */
  askedFor?: boolean;
  /**
   * Whether the person's words asked for this download, consumed once per call: they cover one file, not
   * every file a page pushes during the task. When given it is used instead of `askedFor`.
   */
  takeAskedFor?: () => boolean;
  /**
   * Puts the question to the person: one card naming the file and the site. `allow` resumes the download,
   * `decline` cancels it, `unanswered` (nobody answered, or the task ended) saves nothing: what Chrome
   * would finish by itself is cancelled, and what is still coming in stays paused.
   */
  ask?: (question: DownloadQuestion, signal?: AbortSignal) => Promise<DownloadReply>;
  signal?: AbortSignal;
  /** Tells the person what became of a download that was held, declined or could not be paused. */
  onOutcome?: (outcome: DownloadOutcome, name: string, host: string) => void;
  downloads?: ClickDownloadApi;
  windowMs?: number;
  /** Told the id of every download created while the watch is open, so its outcome can be reported. */
  onSeen?: (id: number) => void;
  /** How the page asked for this address, when that was seen: only a GET can be fetched again. */
  requestMethod?: (url: string) => string | undefined;
  /** Keeps the worker running, until the returned function is called, while a site is asked again. */
  stayAwake?: () => () => void;
}

export interface OpenPages {
  readonly task: readonly string[];
  readonly others: readonly string[];
}

/** A download AGI starts again after a yes that came too late for the first one. */
interface FetchedAgain extends ApprovedFile {
  readonly url: string;
  readonly mime: string;
  readonly name: string;
  readonly reported: boolean;
  readonly onTaken: () => void;
  readonly tell: ((outcome: DownloadCardOutcome) => void) | undefined;
}

function isHttpAddress(address: string | undefined): address is string {
  return address !== undefined && /^https?:/iu.test(address);
}

function mediaType(mime: string | undefined): string {
  return mime?.split(';')[0]?.trim().toLowerCase() ?? '';
}

/** The name without the number Chrome adds when the folder already has such a file. */
function plainName(name: string): string {
  return (name.split(/[/\\]/u).pop() ?? '').replace(/ \(\d+\)(?=(?:\.[^.]*)?$)/u, '');
}

/** What the person said yes to; no name when the approved address does not give one. */
interface ApprovedFile {
  readonly name: string | undefined;
  readonly host: string;
  readonly mime?: string;
  /** The question said that it is a program or a script. */
  readonly code: boolean;
  /** The address of the link whose click was approved, and every file name in it. */
  readonly address?: string;
  readonly names?: readonly string[];
}

function withoutFragment(address: string): string {
  return address.replace(/#.*$/su, '');
}

function fileAtAddress(address: string): ApprovedFile {
  const names = fileNamesInAddress(address);
  const [name] = names;
  return {
    name: name && /[^.]\.[^.]+$/u.test(name) ? name : undefined,
    host: hostOfAddress(address),
    code: isDangerousDownloadUrl(address),
    address,
    names: names.map(plainName),
  };
}

/** Whether a paused download really waits for more bytes, so that Chrome cannot finish it by itself. */
function stillComingIn(item: chrome.downloads.DownloadItem): boolean {
  const received = item.bytesReceived ?? 0;
  return item.totalBytes > 0
    ? item.totalBytes - received > BYTES_CHROME_MAY_HOLD
    : received > BYTES_CHROME_MAY_HOLD;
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
 * Whether a page the person has open outside the task referred the download. Never on a site that any
 * page or frame of the task is on: both can give the same address, so such a download stays the task's.
 */
function startedOutside(
  item: chrome.downloads.DownloadItem,
  taskPages: ReadonlyArray<string | null | undefined>,
  others: readonly string[],
): boolean {
  const site = originOf(item.referrer);
  const isSite = (address: string | null | undefined): boolean => originOf(address) === site;
  return site !== null && !taskPages.some(isSite) && others.some(isSite);
}

/**
 * A click can start a download no one named: a link whose response carries a
 * file, a button that posts a form. For a short while after such an action, a
 * download created in that window is held to the same download rule that
 * download_file obeys, by every address it touches, and one the rule refuses
 * is cancelled. Chrome does not say which tab began a download, only which page
 * referred it. One referred by a page the person has open outside the task is
 * theirs: the block list and the organisation's policy apply to it, and nothing
 * else does. Any other one, also one with no referrer, counts as the task's.
 *
 * While the person is asked, the name stays open, which keeps Chrome from
 * finishing a small file. Chrome allows that for a short time only: a file it
 * would then finish is cancelled first, and a yes that comes later fetches the
 * same address again.
 */
export function watchClickDownloads(options: ClickDownloadWatchOptions): () => void {
  const api =
    options.downloads ??
    (typeof chrome === 'undefined' ? undefined : (chrome.downloads as unknown as ClickDownloadApi));
  if (!api?.onCreated) return () => undefined;
  return openWatch(api, downloadHoldOf(api), options, undefined);
}

function openWatch(
  api: ClickDownloadApi,
  hold: DownloadHold,
  options: ClickDownloadWatchOptions,
  again: FetchedAgain | undefined,
): () => void {
  const allowed = options.allowed ?? policyAllowsDownload;
  const foreignStopped = options.onForeignStopped ?? notifyDownloadStopped;
  const told = options.onOutcome ?? notifyDownloadOutcome;
  const open = new Map<number, Listener<[chrome.downloads.DownloadDelta]>>();
  // Downloads a block ended: they are not paused or asked about afterwards.
  const refused = new Set<number>();
  // One yes to a click is a yes to one file: the first that comes takes it.
  let approval = options.approvedAddress;
  // Who asked about a download, to be told what became of it.
  const askers = new Map<number, (outcome: DownloadCardOutcome) => void>();

  const find = async (id: number): Promise<chrome.downloads.DownloadItem | undefined> =>
    (await withinLimit(api.search({ id }), []))[0];

  const settle = (id: number): void => {
    const listener = open.get(id);
    if (listener) api.onChanged.removeListener(listener);
    open.delete(id);
  };

  const cancel = async (id: number): Promise<void> => {
    settle(id);
    await api.cancel(id).catch(() => undefined);
    hold.release(id);
  };

  const refuse = async (id: number, address: string): Promise<void> => {
    refused.add(id);
    settle(id);
    // Only a site the person (or their organisation) blocked ends a download, and only one still coming
    // in is cancelled: a file that had already finished is left where it is (a completed download is
    // never deleted) and the person is told so, not told it was stopped.
    if ((await find(id))?.state === 'complete') {
      hold.release(id);
      told('kept', '', hostOfAddress(address));
      return;
    }
    await cancel(id);
    hold.note(id, 'blocked');
    foreignStopped(address);
    askers.get(id)?.('blocked');
  };

  /** The first of these addresses the download rule refuses, or null. */
  const refusedAmong = async (
    addresses: ReadonlyArray<string | undefined>,
  ): Promise<string | null> => {
    for (const address of addresses) {
      const judged = judgedAddress(address);
      if (judged && !(await allowed(judged).catch(() => false))) return judged;
    }
    return null;
  };

  const judge = async (id: number, addresses: ReadonlyArray<string | undefined>): Promise<void> => {
    const address = await refusedAmong(addresses);
    if (address) await refuse(id, address);
  };

  /** The person's own download: a block ends it, and nothing else touches it. */
  const guard = async (item: chrome.downloads.DownloadItem): Promise<void> => {
    const onChanged: Listener<[chrome.downloads.DownloadDelta]> = (delta) => {
      if (delta.id !== item.id) return;
      if (delta.finalUrl?.current) void judge(item.id, [delta.finalUrl.current]);
      if (delta.state?.current && delta.state.current !== 'in_progress') settle(item.id);
    };
    open.set(item.id, onChanged);
    api.onChanged.addListener(onChanged);
    await judge(item.id, [item.referrer, item.url, item.finalUrl]);
    if (refused.has(item.id)) return;
    const current = await find(item.id);
    if (current?.finalUrl) await judge(item.id, [current.finalUrl]);
    if (current?.state !== 'in_progress') settle(item.id);
    hold.release(item.id);
  };

  const follow = async (item: chrome.downloads.DownloadItem, owned: boolean): Promise<void> => {
    // A download created while the watch is open is the task's unless a page the person has open outside
    // the task referred it: a link with `rel=noreferrer`, a page under `Referrer-Policy: no-referrer`, a
    // frame from another site and a `blob:` address name no referrer that can be matched. Such a file is
    // asked about: asking is the safe direction, and a block applies to every address the file touches.
    // Reported to the agent only when the task's own page referred it or its site served it
    // (a blob: address carries its page's origin): the name of any other file is not handed to the model.
    const reported = again ? again.reported : owned;
    if (reported) options.onSeen?.(item.id);
    // A download the page started that nobody asked for is paused the moment it is seen and put to the
    // person on one card that names the file and the site (a program or a script is asked about even
    // when the person asked for a download). Yes resumes it, no cancels it and says so, and no answer
    // saves nothing and says so. A download the person asked for proceeds, and so does the file whose
    // click they approved as a download, while it is the file its address named. Nothing is deleted, and
    // nothing is cancelled unannounced.
    const file = again ?? (approval === undefined ? undefined : fileAtAddress(approval));
    approval = undefined;
    let ended = false;
    let approved = again !== undefined;
    if (again?.tell) askers.set(item.id, again.tell);
    const say = (outcome: DownloadOutcome, name: string, host: string): void => {
      told(outcome, name, host);
      askers.get(item.id)?.(outcome);
    };
    let held = false;
    let codeAsked = false;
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

    /**
     * Cancels a file Chrome would finish by itself, or has no record of. False when it is there already
     * or still coming in.
     */
    const endUnlessComingIn = async (): Promise<boolean> => {
      const now = await find(item.id);
      if (now && (now.state !== 'in_progress' || stillComingIn(now))) return false;
      await cancel(item.id);
      return (await find(item.id))?.state !== 'complete';
    };

    /** The address that can be asked for a second time; how the page asked is known only for a while. */
    const repeatable = (known: { finalUrl?: string }): string | undefined =>
      [item.url, known.finalUrl || item.finalUrl].find(
        (address) =>
          isHttpAddress(address) &&
          (options.requestMethod?.(address) ?? 'GET').toUpperCase() === 'GET',
      );

    const fetchAgain = async (
      url: string | undefined,
      known: { finalUrl?: string; mime?: string },
      name: string,
      host: string,
      code: boolean,
    ): Promise<void> => {
      const finalUrl = known.finalUrl || item.finalUrl;
      const notAgain = (): void => {
        hold.note(item.id, 'not-again');
        say('not-again', name, host);
      };
      if (!url || !api.download || item.incognito === true) return notAgain();
      const blocked = await refusedAmong([item.referrer, url, finalUrl]);
      if (blocked) {
        hold.note(item.id, 'blocked');
        foreignStopped(blocked);
        askers.get(item.id)?.('blocked');
        return;
      }
      let taken = false;
      let onTaken = (): void => undefined;
      const seen = new Promise<void>((resolve) => (onTaken = resolve)).then(() => {
        taken = true;
      });
      const mime = mediaType(known.mime || item.mime);
      // Open until the site has answered, however long that takes: what comes is never left unchecked.
      const stop = openWatch(api, hold, options, {
        url,
        mime,
        name,
        host,
        code,
        reported,
        onTaken,
        tell: askers.get(item.id),
      });
      const sleepAgain = options.stayAwake?.();
      try {
        const id = await api.download({ url, conflictAction: 'uniquify' });
        await Promise.race([seen, new Promise((done) => setTimeout(done, FETCHED_AGAIN_SEEN_MS))]);
        if (taken) hold.note(item.id, 'fetched-again');
        else await api.cancel(id).catch(() => undefined);
      } catch {
        // Told below.
      } finally {
        stop();
        sleepAgain?.();
      }
      if (!taken) notAgain();
    };

    const ask = async (
      known: { filename?: string; finalUrl?: string; url?: string; mime?: string },
      asCode: boolean,
    ): Promise<void> => {
      if (ended || refused.has(item.id) || (asCode && codeAsked)) return;
      const paused = await Promise.resolve()
        .then(() => api.pause?.(item.id) ?? Promise.reject(new Error('no pause')))
        .then(
          () => true,
          () => false,
        );
      const filename =
        known.filename || (await hold.nameWithin(item.id, NAME_WAIT_MS)) || item.filename;
      const code = asCode || isDangerousDownloadItem({ ...known, filename });
      if (code) held = codeAsked = true;
      const name = nameOf({ ...item, ...known, filename });
      const host = hostOf(known.finalUrl ?? known.url ?? item.finalUrl ?? item.url);
      // A file that had already finished cannot be paused, so it cannot be asked about: the
      // person is told it is there, unopened.
      if (!paused) {
        say(code ? 'found' : 'late', name, host);
        return;
      }
      hold.note(item.id, 'waiting');
      let ending: Promise<boolean> | undefined;
      hold.atLimit(item.id, () => (ending ??= endUnlessComingIn()));
      const address = repeatable(known);
      if (again) askers.get(item.id)?.('asked-again');
      askers.delete(item.id);
      approved = false;
      const reply = await (
        options.ask?.({ name, host, code }, options.signal) ??
        Promise.resolve<DownloadReply>('unanswered')
      ).catch((): DownloadReply => 'unanswered');
      const answer = typeof reply === 'string' ? reply : reply.answer;
      if (typeof reply !== 'string') askers.set(item.id, reply.tell);
      hold.atLimit(item.id, undefined);
      ended = (await ending) === true;
      if (refused.has(item.id)) return void askers.get(item.id)?.('blocked');
      const now = await find(item.id);
      if (answer === 'allow') {
        if (ended || now?.state === 'interrupted') {
          ended = true;
          return fetchAgain(address, known, name, host, code);
        }
        // The answer can come minutes later: a site blocked meanwhile still ends the download.
        await judge(item.id, [item.referrer, item.url, known.finalUrl, now?.finalUrl]);
        if (refused.has(item.id)) return;
        approved = true;
        if (now?.state === 'complete') askers.get(item.id)?.('saved');
        hold.note(item.id, undefined);
        await api.resume?.(item.id)?.catch(() => undefined);
        return;
      }
      if (!ended && now?.state === 'complete') {
        hold.note(item.id, undefined);
        say(code ? 'found' : 'late', name, host);
        return;
      }
      if (answer === 'decline') {
        if (!ended) await cancel(item.id);
        ended = true;
        hold.note(item.id, 'declined');
        say('declined', name, host);
        return;
      }
      ended ||= await endUnlessComingIn();
      hold.note(item.id, 'unanswered');
      say(ended ? 'dropped' : 'unanswered', name, host);
    };
    const question = (
      known: { filename?: string; finalUrl?: string; url?: string; mime?: string },
      code: boolean,
    ): void => {
      queue = queue.then(() => ask(known, code)).catch(() => undefined);
    };
    const holdIfCode = (known: { filename?: string; finalUrl?: string; mime?: string }): void => {
      if (held || !isDangerousDownloadItem(known)) return;
      held = true;
      question(known, true);
    };
    let askedAgain = false;
    /** The yes was for one file: another name, site or kind than the card said is a new question. */
    const holdIfAnotherFile = (known: {
      filename?: string;
      finalUrl?: string;
      url?: string;
      mime?: string;
    }): void => {
      if (!file || ended || askedAgain) return;
      const kind = mediaType(known.mime);
      const code = isDangerousDownloadItem(known);
      const name = known.filename && plainName(known.filename);
      const same =
        (!file.address || withoutFragment(item.url) === withoutFragment(file.address)) &&
        (!name || !file.name || name === plainName(file.name)) &&
        (!known.finalUrl || hostOfAddress(known.finalUrl) === file.host) &&
        (!kind || !again || (again.mime ? kind === again.mime : kind !== 'text/html')) &&
        (!code || (file.code && (!name || !file.names || file.names.includes(name))));
      if (same) return;
      askedAgain = true;
      question(known, code);
    };
    const inspect = file ? holdIfAnotherFile : holdIfCode;
    /** A page came back the second time instead of the file: an error or a sign-in page. */
    const endIfPage = async (mime: string | undefined): Promise<void> => {
      if (!again?.mime || again.mime === 'text/html' || mediaType(mime) !== 'text/html' || ended)
        return;
      ended = true;
      await cancel(item.id);
      hold.note(item.id, 'not-again');
      say('not-again', again.name, again.host);
    };
    const onChanged: Listener<[chrome.downloads.DownloadDelta]> = (delta) => {
      if (delta.id !== item.id) return;
      void endIfPage(delta.mime?.current);
      inspect({
        filename: delta.filename?.current,
        finalUrl: delta.finalUrl?.current,
        mime: delta.mime?.current,
      });
      if (delta.finalUrl?.current) void judge(item.id, [delta.finalUrl.current]);
      if (delta.state?.current === undefined || delta.state.current === 'in_progress') return;
      settle(item.id);
      hold.release(item.id);
      if (approved && delta.state.current === 'complete') askers.get(item.id)?.('saved');
      else if (approved && !again && !ended && !refused.has(item.id))
        askers.get(item.id)?.('failed');
      if (delta.state.current !== 'interrupted' || !again || ended || refused.has(item.id)) return;
      if (delta.error?.current === 'USER_CANCELED') return;
      ended = true;
      hold.note(item.id, 'not-again');
      say('not-again', again.name, again.host);
    };
    open.set(item.id, onChanged);
    api.onChanged.addListener(onChanged);
    await judge(item.id, [item.referrer, item.url, item.finalUrl]);
    if (refused.has(item.id)) return;
    if (again && options.signal?.aborted) {
      ended = true;
      await cancel(item.id);
      hold.note(item.id, 'unanswered');
      say('dropped', again.name, again.host);
      return;
    }
    await endIfPage(item.mime);
    if (!file && !(options.takeAskedFor ? options.takeAskedFor() : options.askedFor === true)) {
      // One that is plainly a program is asked about once, as a program.
      const code = !held && isDangerousDownloadItem(item);
      if (code) held = true;
      question(item, code);
    }
    inspect(item);
    // The name Chrome is about to save it under can show a program no address announced.
    hold.whenNamed(item.id, (name) => {
      inspect({ filename: name, mime: item.mime, finalUrl: item.finalUrl });
      const letGo = async (): Promise<void> => {
        const asked = queue;
        await asked;
        if (asked === queue) hold.release(item.id);
        else await letGo();
      };
      void letGo();
    });
    const current = await find(item.id);
    if (current) inspect(current);
    if (current?.state !== undefined && current.state !== 'in_progress') {
      if (open.has(item.id) && approved && current.state === 'complete')
        askers.get(item.id)?.('saved');
      settle(item.id);
      hold.release(item.id);
    } else if (current?.finalUrl) await judge(item.id, [current.finalUrl]);
  };

  const { openPages } = options;
  const close = hold.open({
    ...(again ? { own: again.url } : {}),
    owns: async (item) =>
      startedByOwnerPage(
        item,
        await options.ownerPageUrls().catch(() => [] as ReadonlyArray<string | null | undefined>),
      ),
    ...(openPages && !again
      ? {
          outside: async (item: chrome.downloads.DownloadItem) => {
            // The task's tab was seen to ask for it, whatever page is said to have referred it.
            if (options.requestMethod?.(item.url)) return false;
            const { task, others } = await openPages();
            return startedOutside(item, [...(await options.ownerPageUrls()), ...task], others);
          },
        }
      : {}),
    take: (item, starter) => {
      if (again) {
        stop();
        again.onTaken();
      }
      const taken = starter === 'person' ? guard(item) : follow(item, starter === 'task');
      taken.catch(() => hold.release(item.id));
    },
  });
  const timer = again ? undefined : setTimeout(close, options.windowMs ?? CLICK_DOWNLOAD_WATCH_MS);
  function stop(): void {
    clearTimeout(timer);
    close();
  }
  return stop;
}

export const DOWNLOAD_OUTCOME_WAIT_MS = 5_000;
/** A file whose bytes are all here is waited for longer: Chrome still names and checks it. */
const DOWNLOAD_FINISH_WAIT_MS = 15_000;
const DOWNLOAD_OUTCOME_POLL_MS = 200;

function savedName(item: chrome.downloads.DownloadItem, given: string | undefined): string {
  // Only the file's own name: the folder it was saved in is the person's and says nothing to the task.
  const fromFile = (item.filename || given)?.split(/[/\\]/u).pop();
  if (fromFile) return fromFile;
  try {
    const last = new URL(item.finalUrl || item.url).pathname.split('/').pop();
    if (last) return `${decodeURIComponent(last)} (name not yet given by Chrome)`;
  } catch {
    // An address that does not parse names nothing.
  }
  return 'a file (name not yet given by Chrome)';
}

function describeEndedDownload(state: HeldDownloadState | undefined, name: string): string | null {
  switch (state) {
    case 'waiting':
      return `A page started the download of ${name} and the person has not answered the card about it. Nothing is saved unless they say yes. The card waits a few minutes, also after this task is done; a yes fetches the file again, or tells them to press the button again where that cannot be done.`;
    case 'declined':
      return `The person said no to the download of ${name}, so it was cancelled and nothing was saved. Do not start it again.`;
    case 'unanswered':
      return `The download of ${name} was not approved: nobody answered, or this mode does not ask. It was cancelled and nothing was saved.`;
    case 'fetched-again':
      return `The first download of ${name} had been cancelled when the person said yes, so it is fetched again as a new download.`;
    case 'not-again':
      return `The person said yes to ${name} after its download had been cancelled, and it could not be fetched a second time. Nothing was saved; the control on the page has to be pressed again.`;
    case 'blocked':
      return `The download of ${name} was stopped because its site is blocked. Nothing was saved.`;
    default:
      return null;
  }
}

/** One line on what Chrome did with a download, from its own record and the person's answer. */
export function describeDownloadItem(
  item: chrome.downloads.DownloadItem,
  held: { name?: string; state?: HeldDownloadState } = {},
): string {
  const name = savedName(item, held.name);
  if (item.state === 'complete') {
    const size = item.fileSize > 0 ? item.fileSize : item.bytesReceived;
    return `Chrome finished the download: saved as ${name} (${size} bytes).${item.exists === false ? ' The file has since been moved or deleted.' : ''}`;
  }
  if (item.state === 'interrupted')
    return (
      describeEndedDownload(held.state, name) ??
      `Chrome did not finish the download of ${name}: ${item.error ?? 'interrupted'}.`
    );
  if (item.paused)
    switch (held.state) {
      case 'waiting':
        return `The download of ${name} is paused, waiting for the person's answer on the card. Nothing is saved unless they say yes. The card waits a few minutes, also after this task is done.`;
      case 'unanswered':
        return `The download of ${name} was not approved: nobody answered, or this mode does not ask. It stays paused in the person's downloads and is not finished.`;
      default:
        return `The download of ${name} is paused in the person's downloads and is not finished.`;
    }
  const total = item.totalBytes > 0 ? ` of ${item.totalBytes}` : '';
  return `The download of ${name} is still in progress (${item.bytesReceived}${total} bytes so far); it was not confirmed finished.`;
}

export interface DownloadReport {
  readonly id: number;
  readonly line: string;
  readonly item?: chrome.downloads.DownloadItem;
  /** What the line rests on, without the byte count; it differs when there is something new to tell. */
  readonly standing: string;
  /** More can still become of it: it is coming in, or the person has not answered. */
  readonly open: boolean;
}

/**
 * What became of the downloads a step started, read from Chrome's own records: each is waited on,
 * briefly, until it finishes, fails or pauses for the person, then described by the name Chrome saved it
 * under, its size, or the failure. A download Chrome no longer knows is said to be unknown.
 */
export async function reportDownloads(
  ids: readonly number[],
  options: { downloads?: ClickDownloadApi; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<DownloadReport[]> {
  const api =
    options.downloads ??
    (typeof chrome === 'undefined' ? undefined : (chrome.downloads as unknown as ClickDownloadApi));
  if (!api || ids.length === 0) return [];
  const hold = downloadHoldOf(api);
  const began = Date.now();
  const reports: DownloadReport[] = [];
  for (const id of ids) {
    let item: chrome.downloads.DownloadItem | undefined;
    for (;;) {
      [item] = await api.search({ id }).catch(() => []);
      if (!item || item.state !== 'in_progress' || item.paused || options.signal?.aborted) break;
      const patience = stillComingIn(item) ? DOWNLOAD_OUTCOME_WAIT_MS : DOWNLOAD_FINISH_WAIT_MS;
      if (Date.now() - began >= Math.min(options.timeoutMs ?? patience, patience)) break;
      await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_OUTCOME_POLL_MS));
    }
    const name = hold.knownName(id);
    const state = hold.stateOf(id);
    reports.push({
      id,
      line: item
        ? describeDownloadItem(item, { ...(name ? { name } : {}), ...(state ? { state } : {}) })
        : 'Chrome no longer has a record of a download this step started.',
      ...(item ? { item } : {}),
      standing: [item?.state, item?.paused === true, state].join('|'),
      open: item?.state === 'in_progress' || (item !== undefined && state === 'waiting'),
    });
  }
  return reports;
}

export async function describeDownloadOutcomes(
  ids: readonly number[],
  options: { downloads?: ClickDownloadApi; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<string[]> {
  return (await reportDownloads(ids, options)).map((report) => report.line);
}
