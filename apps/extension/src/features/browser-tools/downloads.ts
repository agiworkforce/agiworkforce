import { webDomainAllowed, type WebDomainRules } from '@agiworkforce/cloud-contracts';
import {
  authorizeBrowserToolCapability,
  authorizeBrowserToolTab,
  type RunSiteApproval,
} from './tabAuthority';
import { awaitCdpOperation, throwIfCdpCancelled } from '../computer-use/debuggerSession';
import { evaluateSiteAccess } from '../site-policy/store';
import { isUserBlockedSite } from '../site-policy/userBlocklist';
import {
  isDangerousDownloadItem,
  isDangerousDownloadUrl,
  notifyDownloadOutcome,
  notifyDownloadStopped,
  type DownloadCardOutcome,
  type DownloadQuestion,
  type DownloadReply,
} from './downloadKind';

export const DOWNLOAD_LEDGER_STORAGE_KEY = 'agi_session_downloads';
export const DOWNLOAD_LEDGER_LIMIT = 50;
export const DOWNLOAD_COMPLETION_TIMEOUT_MS = 5_000;
const DOWNLOAD_COMPLETION_POLL_INTERVAL_MS = 100;

export type DownloadState = 'in_progress' | 'complete' | 'interrupted';

export interface DownloadRecord {
  readonly id: number;
  readonly url: string;
  readonly filename: string;
  readonly origin: string;
  readonly state: DownloadState;
  readonly bytesReceived: number;
  readonly totalBytes: number;
  readonly startedAt: number;
  readonly error?: string;
}

const ledger = new Map<number, DownloadRecord>();

let hydrated: Promise<void> | null = null;
let listenersInstalled = false;

function sessionArea(): chrome.storage.StorageArea | null {
  return chrome.storage?.session ?? null;
}

function sanitizeRecord(value: unknown): DownloadRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = raw['id'];
  const state = raw['state'];
  if (typeof id !== 'number') return null;
  if (state !== 'in_progress' && state !== 'complete' && state !== 'interrupted') return null;
  return {
    id,
    url: typeof raw['url'] === 'string' ? raw['url'] : '',
    filename: typeof raw['filename'] === 'string' ? raw['filename'] : '',
    origin: typeof raw['origin'] === 'string' ? raw['origin'] : '',
    state,
    bytesReceived: typeof raw['bytesReceived'] === 'number' ? raw['bytesReceived'] : 0,
    totalBytes: typeof raw['totalBytes'] === 'number' ? raw['totalBytes'] : 0,
    startedAt: typeof raw['startedAt'] === 'number' ? raw['startedAt'] : 0,
    ...(typeof raw['error'] === 'string' && raw['error'] ? { error: raw['error'] } : {}),
  };
}

async function hydrateLedger(): Promise<void> {
  const area = sessionArea();
  if (!area) return;
  try {
    const stored = await area.get(DOWNLOAD_LEDGER_STORAGE_KEY);
    const list = stored?.[DOWNLOAD_LEDGER_STORAGE_KEY];
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      const record = sanitizeRecord(entry);
      if (record && !ledger.has(record.id)) ledger.set(record.id, record);
    }
  } catch {
    // A session store that cannot be read leaves the in-memory ledger as-is.
  }
}

function ensureHydrated(): Promise<void> {
  hydrated ??= hydrateLedger();
  return hydrated;
}

function persistLedger(): void {
  const area = sessionArea();
  if (!area) return;
  const records = [...ledger.values()].sort((a, b) => a.startedAt - b.startedAt);
  while (records.length > DOWNLOAD_LEDGER_LIMIT) {
    const dropped = records.shift();
    if (dropped) ledger.delete(dropped.id);
  }
  void area.set({ [DOWNLOAD_LEDGER_STORAGE_KEY]: records }).catch(() => {});
}

function put(record: DownloadRecord): void {
  ledger.set(record.id, record);
  persistLedger();
}

function stateFromDelta(value: string | undefined): DownloadState | null {
  if (value === 'in_progress' || value === 'complete' || value === 'interrupted') return value;
  return null;
}

function applyDelta(delta: chrome.downloads.DownloadDelta): void {
  const existing = ledger.get(delta.id);
  if (!existing) return;
  const nextState = stateFromDelta(delta.state?.current);
  const error = delta.error?.current;
  put({
    ...existing,
    ...(nextState ? { state: nextState } : {}),
    ...(typeof delta.filename?.current === 'string' && delta.filename.current
      ? { filename: delta.filename.current }
      : {}),
    ...(typeof error === 'string' && error ? { error } : {}),
  });
  if (nextState === 'complete' || nextState === 'interrupted') {
    void refreshDownload(delta.id);
  }
}

async function refreshDownload(
  id: number,
  assertCurrent?: () => void | Promise<void>,
): Promise<DownloadRecord | null> {
  const existing = ledger.get(id);
  if (!existing) return null;
  try {
    await assertCurrent?.();
    const [item] = await chrome.downloads.search({ id });
    await assertCurrent?.();
    if (!item || item.id !== id || item.url !== existing.url) return null;
    // The ledger entry is read again after the search: a note written while it ran stays.
    const current = ledger.get(id);
    if (!current) return null;
    const record: DownloadRecord = {
      ...current,
      filename: item.filename || current.filename,
      state: stateFromDelta(item.state) ?? current.state,
      bytesReceived: item.bytesReceived ?? current.bytesReceived,
      totalBytes: item.totalBytes ?? current.totalBytes,
      ...(item.error ? { error: item.error } : {}),
    };
    put(record);
    return record;
  } catch {
    // A search that fails leaves the last known state in place.
  }
  return null;
}

export interface DownloadCompletionOptions {
  readonly assertCurrent: () => void | Promise<void>;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export async function waitForBrowserToolDownload(
  started: DownloadRecord,
  options: DownloadCompletionOptions,
): Promise<DownloadRecord> {
  const timeoutMs = options.timeoutMs ?? DOWNLOAD_COMPLETION_TIMEOUT_MS;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 0 ||
    timeoutMs > DOWNLOAD_COMPLETION_TIMEOUT_MS
  ) {
    throw new Error('The download completion wait is outside its allowed time budget.');
  }
  const cancelled = (): void => {
    if (options.signal?.aborted)
      throw options.signal.reason instanceof Error
        ? options.signal.reason
        : new DOMException('Download verification was cancelled.', 'AbortError');
  };
  const assertCurrent = async (): Promise<void> => {
    cancelled();
    await options.assertCurrent();
    cancelled();
    const current = ledger.get(started.id);
    if (!current || current.url !== started.url || current.startedAt !== started.startedAt) {
      throw new Error('The download no longer belongs to this browser action.');
    }
  };
  const deadline = Date.now() + timeoutMs;
  let observed = started;
  await assertCurrent();
  const withinBudget = <T>(
    operation: Promise<T> | null,
    durationMs: number,
  ): Promise<T | undefined> =>
    new Promise((resolve, reject) => {
      let settled = false;
      const finish = (value: T | undefined): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', abort);
        resolve(value);
      };
      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', abort);
        reject(error);
      };
      const abort = (): void => {
        try {
          cancelled();
        } catch (error) {
          fail(error);
        }
      };
      const timer = setTimeout(() => finish(undefined), durationMs);
      options.signal?.addEventListener('abort', abort, { once: true });
      operation?.then(finish, fail);
      if (options.signal?.aborted) abort();
    });
  while (Date.now() < deadline) {
    await assertCurrent();
    if (Date.now() >= deadline) return observed;
    const record = await withinBudget(
      refreshDownload(started.id, assertCurrent),
      deadline - Date.now(),
    );
    await assertCurrent();
    if (record) observed = record;
    if (observed.state !== 'in_progress' || Date.now() >= deadline) return observed;
    await withinBudget<void>(
      null,
      Math.min(DOWNLOAD_COMPLETION_POLL_INTERVAL_MS, deadline - Date.now()),
    );
    await assertCurrent();
  }
  return observed;
}

export function initDownloadLedger(): void {
  void ensureHydrated();
  if (listenersInstalled) return;
  listenersInstalled = true;
  chrome.downloads?.onChanged?.addListener((delta) => {
    void ensureHydrated().then(() => applyDelta(delta));
  });
}

/**
 * Resolves the URL a download tool was handed against the tab it was invoked
 * from, and refuses any destination the user has not approved.
 *
 * Page text reaches the model untrusted, so an injected "download this" cannot
 * be allowed to pull a file from an arbitrary host. The destination is put to
 * the site policy's download capability, which an org can withhold on a site it
 * otherwise allows the agent to work on.
 */
export async function resolveDownloadUrl(
  rawUrl: string,
  tabUrl: string,
  run: RunSiteApproval,
): Promise<string> {
  let resolved: URL;
  try {
    resolved = new URL(rawUrl, tabUrl);
  } catch {
    throw new Error(`download: "${rawUrl}" is not a URL.`);
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new Error(
      `download: only http and https URLs can be downloaded, got ${resolved.protocol}`,
    );
  }
  await authorizeBrowserToolCapability(tabUrl, 'download', run);
  await authorizeBrowserToolCapability(resolved.toString(), 'download', run);
  return resolved.toString();
}

export interface DownloadStartOptions {
  /** The question to put to the person when the file turns out to be a program or a script. */
  readonly ask?: (question: DownloadQuestion, signal?: AbortSignal) => Promise<DownloadReply>;
  readonly signal?: AbortSignal;
  readonly assertCurrent?: () => void | Promise<void>;
  /** What the task that downloads was itself allowed. */
  readonly run: RunSiteApproval;
}

async function cancelOwnedDownloadStart(id: number, url: string, startedAt: number): Promise<void> {
  const [item] = await chrome.downloads.search({ id });
  if (
    !item ||
    item.id !== id ||
    item.url !== url ||
    !Number.isFinite(Date.parse(item.startTime)) ||
    Date.parse(item.startTime) < startedAt
  )
    throw new Error('The original task download could not be identified for cancellation.');
  if (item.state === 'in_progress') await chrome.downloads.cancel(id);
}

export async function startBrowserToolDownload(
  tabId: number,
  rawUrl: string,
  siteRules: WebDomainRules | undefined,
  options: DownloadStartOptions,
): Promise<DownloadRecord> {
  const assertCurrent = async (): Promise<void> => {
    throwIfCdpCancelled(options.signal);
    await options.assertCurrent?.();
    throwIfCdpCancelled(options.signal);
  };
  const operation = (async (): Promise<DownloadRecord> => {
    await assertCurrent();
    const authorized = await authorizeBrowserToolTab(tabId, options.run);
    await assertCurrent();
    const url = await resolveDownloadUrl(rawUrl, authorized.url, options.run);
    if (siteRules && !webDomainAllowed(siteRules, url))
      throw new Error(
        `${url} is a site your workspace administrator does not allow the assistant to download from.`,
      );
    await assertCurrent();
    await ensureHydrated();
    await assertCurrent();
    await authorizeBrowserToolCapability(authorized.url, 'download', options.run);
    await authorizeBrowserToolCapability(url, 'download', options.run);
    await assertCurrent();
    const startedAt = Date.now();
    const id = await chrome.downloads.download({ url, conflictAction: 'uniquify' });
    // Whatever the first address was, the file comes from where the redirects end: that address is
    // held to the person's block list, the organisation's policy and the workspace's rules.
    guardFinalDownloadUrl(id, siteRules, url, options.ask, options.signal);
    try {
      await assertCurrent();
    } catch (error) {
      try {
        await cancelOwnedDownloadStart(id, url, startedAt);
      } catch {
        console.warn('Cancellation of the original task download is unconfirmed.');
      }
      throw error;
    }
    const record: DownloadRecord = {
      id,
      url,
      filename: '',
      origin: authorized.origin,
      state: 'in_progress',
      bytesReceived: 0,
      totalBytes: 0,
      startedAt,
    };
    put(record);
    void refreshDownload(id, assertCurrent);
    return record;
  })();
  return awaitCdpOperation(operation, options.signal);
}

/**
 * A download can redirect to another site before a byte is saved. Chrome reports the final address, the
 * file name it chose and the media type on the item. A site the workspace or the person blocks ends a
 * download that is still coming in (cancelled; a file that had already finished is never deleted, it is
 * left where it is and the receipt says so). A file that turns out to be a program or a script (by the
 * final address, the name Chrome saved it under or its media type) when the address that was asked for
 * did not look like one is paused and put to the person on one card that names the file and the site
 * (`ask`); yes resumes it, an explicit no cancels it, and anything else leaves it paused. Nothing is
 * deleted, and the receipt and a notice say what became of it.
 */
export function guardFinalDownloadUrl(
  id: number,
  rules?: WebDomainRules,
  requestedUrl?: string,
  ask?: (question: DownloadQuestion, signal?: AbortSignal) => Promise<DownloadReply>,
  signal?: AbortSignal,
): void {
  if (!chrome.downloads?.onChanged?.addListener || !chrome.downloads.search) return;
  let settled = false;
  let held = false;
  let approved = false;
  let tell: ((outcome: DownloadCardOutcome) => void) | undefined;
  const latest: { filename?: string; finalUrl?: string; mime?: string } = {};
  // The address that was asked for looked like a program: the person was asked about exactly that.
  const askedAboutCode = requestedUrl !== undefined && isDangerousDownloadUrl(requestedUrl);
  const note = (error: string, state?: DownloadRecord['state']): void => {
    // Read again at the moment of writing: a refresh that was in flight must not put back an older copy.
    const known = ledger.get(id);
    if (known) put({ ...known, ...(state ? { state } : {}), error });
  };
  const refuse = async (reason: string) => {
    settled = true;
    chrome.downloads.onChanged.removeListener(onChanged);
    // A completed download is never removed: cancelling does nothing to it and deleting it would be
    // permanent. It stays, and the receipt and the notice say where it came from.
    const [item] = await chrome.downloads.search({ id }).catch(() => []);
    if (item?.state === 'complete') {
      note(
        `${reason} It had already finished downloading, so it was left in place and not opened.`,
      );
      if (latest.finalUrl) notifyDownloadOutcome('kept', '', new URL(latest.finalUrl).hostname);
      return;
    }
    await chrome.downloads.cancel(id).catch(() => undefined);
    // The entry stays, and the ledger says why, so the receipt tells the model and the person the
    // truth ("stopped: the file came from a site you blocked") and not "still downloading".
    note(reason, 'interrupted');
    tell?.('blocked');
    // The person is told as well: a download that stops without a word is a download nobody can explain.
    if (latest.finalUrl) notifyDownloadStopped(latest.finalUrl);
  };
  // Where the redirects end decides, but only a block ends a download the task started: a CDN or a
  // signed-storage address is not on any list and is where the file lives. The person's block list,
  // the workspace's rules and an explicit organisation denial stop it; "not on the allowlist" does not.
  const refusal = async (finalUrl: string): Promise<string | null> => {
    if (rules && !webDomainAllowed(rules, finalUrl))
      return 'The file came from a site your workspace does not allow.';
    if (await isUserBlockedSite(finalUrl)) return 'The file came from a site you blocked.';
    const evaluation = await evaluateSiteAccess(finalUrl, 'download');
    if (!evaluation.allowed && evaluation.reason !== 'not-allowlisted')
      return 'The file came from a site your organization does not allow downloads from.';
    return null;
  };
  const hold = async () => {
    held = true;
    // A file that had already finished cannot be paused: the notice and the receipt then say it is
    // there, unopened, and not that it was paused.
    const finished = async (): Promise<boolean> =>
      (await chrome.downloads.search({ id }).catch(() => []))[0]?.state === 'complete';
    const paused =
      (await Promise.resolve()
        .then(() => chrome.downloads.pause(id))
        .then(
          () => true,
          () => false,
        )) && !(await finished());
    const name =
      latest.filename?.split(/[/\\]/u).pop() ||
      (latest.finalUrl ? new URL(latest.finalUrl).pathname.split('/').pop() : '') ||
      'a file';
    const host = latest.finalUrl ? new URL(latest.finalUrl).hostname : '';
    const foundFinished = (): void => {
      note(
        `The file is a program or a script (${name}) and has finished downloading. It was not opened: ask the person before it is.`,
      );
      notifyDownloadOutcome('found', name, host);
    };
    if (!paused) return foundFinished();
    note(`Paused: the file is a program or a script (${name}). The person is being asked.`);
    const reply = await (
      ask?.({ name, host, code: true }, signal) ?? Promise.resolve<DownloadReply>('unanswered')
    ).catch((): DownloadReply => 'unanswered');
    const answer = typeof reply === 'string' ? reply : reply.answer;
    if (typeof reply !== 'string') tell = reply.tell;
    if (settled) return tell?.('blocked');
    if (answer === 'allow') {
      approved = true;
      if (await finished()) tell?.('saved');
      await Promise.resolve()
        .then(() => chrome.downloads.resume(id))
        .catch(() => undefined);
      note('The person allowed this program or script; the download was resumed.');
    } else if (await finished()) {
      foundFinished();
      tell?.('found');
    } else if (answer === 'decline') {
      settled = true;
      chrome.downloads.onChanged.removeListener(onChanged);
      await chrome.downloads.cancel(id).catch(() => undefined);
      note(
        'The person said no to this program or script; the download was cancelled.',
        'interrupted',
      );
      notifyDownloadOutcome('declined', name, host);
      tell?.('declined');
    } else {
      note(
        `Paused: the file is a program or a script (${name}) and nobody answered. It stays paused.`,
      );
      notifyDownloadOutcome('unanswered', name, host);
      tell?.('unanswered');
    }
  };
  const judge = (done: boolean) => {
    if (settled) return;
    const finish = () => {
      if (done && !settled) {
        settled = true;
        chrome.downloads.onChanged.removeListener(onChanged);
      }
    };
    if (!held && !askedAboutCode && isDangerousDownloadItem(latest)) void hold();
    if (latest.finalUrl) {
      void refusal(latest.finalUrl)
        .catch(() => 'The final address of the file could not be checked.')
        .then((reason) => {
          if (reason && !settled) void refuse(reason);
          else finish();
        });
      return;
    }
    finish();
  };
  const onChanged = (delta: chrome.downloads.DownloadDelta) => {
    if (delta.id !== id) return;
    if (delta.finalUrl?.current) latest.finalUrl = delta.finalUrl.current;
    if (delta.filename?.current) latest.filename = delta.filename.current;
    if (delta.mime?.current) latest.mime = delta.mime.current;
    if (approved && delta.state?.current === 'complete') tell?.('saved');
    else if (approved && delta.state?.current === 'interrupted' && !settled) tell?.('failed');
    judge(delta.state?.current !== undefined && delta.state.current !== 'in_progress');
  };
  chrome.downloads.onChanged.addListener(onChanged);
  void chrome.downloads.search({ id }).then(([item]) => {
    if (item?.finalUrl) latest.finalUrl = item.finalUrl;
    if (item?.filename) latest.filename = item.filename;
    if (item?.mime) latest.mime = item.mime;
    judge(item?.state !== undefined && item.state !== 'in_progress');
  });
}

const CLICK_DOWNLOAD_WATCH_MS = 10_000;

function originOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

/**
 * A click or a form can start a download the command never named. For a short
 * while after such a command, a download that the commanded tab's page started
 * is held to the workspace's rules by its final address, like one the assistant
 * asked for. Chrome does not say which tab started a download, so ownership is
 * the page that referred it; a download with no referrer from one of the
 * tab's pages, such as a manual one begun in another tab, is never touched.
 */
export function watchDownloadsStartedBy(
  rules: WebDomainRules,
  ownerPageUrls: () => Promise<ReadonlyArray<string | null | undefined>>,
): () => void {
  const onCreated = (item: chrome.downloads.DownloadItem) => {
    const referrer = originOf(item.referrer);
    if (referrer === null) return;
    void ownerPageUrls()
      .then((urls) => {
        if (urls.some((url) => originOf(url) === referrer)) guardFinalDownloadUrl(item.id, rules);
      })
      .catch(() => undefined);
  };
  chrome.downloads.onCreated.addListener(onCreated);
  const stop = () => chrome.downloads.onCreated.removeListener(onCreated);
  setTimeout(stop, CLICK_DOWNLOAD_WATCH_MS);
  return stop;
}

export async function listSessionDownloads(): Promise<DownloadRecord[]> {
  await ensureHydrated();
  return [...ledger.values()].sort((a, b) => b.startedAt - a.startedAt);
}

/** The account whose tasks started these has left. The files themselves stay where they are. */
export async function forgetSessionDownloads(): Promise<void> {
  await ensureHydrated();
  ledger.clear();
  await sessionArea()?.remove(DOWNLOAD_LEDGER_STORAGE_KEY);
}

export async function revealDownload(id: number): Promise<void> {
  await ensureHydrated();
  if (!ledger.has(id)) throw new Error('That download was not started by AGI in this session.');
  chrome.downloads.show(id);
}

export function formatDownloadRecord(record: DownloadRecord): string {
  const name = record.filename.split(/[\\/]/).pop() || record.url;
  // A note the extension wrote (a program waiting for the person, a block, a no) is part of every state:
  // a paused file is not "still in progress" and a kept one is not simply "downloaded".
  const note = record.error ? ` ${record.error}` : '';
  if (record.state === 'complete') return `Downloaded ${name} (${record.totalBytes} bytes).${note}`;
  if (record.state === 'interrupted') {
    return `Download of ${name} was interrupted${record.error ? `: ${record.error}` : ''}.`;
  }
  return `Started downloading ${name}.${note || ' It is still in progress.'}`;
}
