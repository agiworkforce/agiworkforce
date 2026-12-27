import {
  acquireDebugger,
  debuggerSessionIdentity,
  onDebuggerDetached,
  onDebuggerEvent,
  releaseDebugger,
  sendDebuggerCommand,
} from '../computer-use/debuggerSession';
import { clearConsoleEntries, CONSOLE_DOMAINS, recordConsoleEvent } from './consoleCapture';
import { clearNetworkEntries, NETWORK_DOMAINS, recordNetworkEvent } from './networkCapture';
import { authorizeBrowserToolTab, type RunSiteApproval } from './tabAuthority';

export type PageWatchOwner = 'run' | 'user' | `run:${string}`;

export interface PageWatchState {
  readonly tabId: number;
  readonly origin: string;
  readonly owners: readonly PageWatchOwner[];
  readonly suspended: boolean;
}

interface PageWatch {
  origin: string;
  /** Who holds the watch, each with the approval it was opened under, asked again after a move. */
  readonly owners: Map<PageWatchOwner, RunSiteApproval>;
  suspended: boolean;
  /** How often the tab began to move, so an answer about an earlier page is not used for a later one. */
  moves: number;
  readonly session: symbol;
}

const watches = new Map<number, PageWatch>();
const startingWatches = new Map<number, Promise<void>>();

const WATCH_DOMAINS: readonly string[] = [...CONSOLE_DOMAINS, ...NETWORK_DOMAINS];

let wired = false;

function wireOnce(): void {
  if (wired) return;
  wired = true;
  onDebuggerEvent((tabId, method, params) => {
    const watch = watches.get(tabId);
    if (!watch || watch.suspended) return;
    if (method.startsWith('Network.')) recordNetworkEvent(tabId, method, params);
    else recordConsoleEvent(tabId, method, params);
  });
  onDebuggerDetached((tabId) => {
    watches.delete(tabId);
    clearConsoleEntries(tabId);
    clearNetworkEntries(tabId);
  });
}

async function enableDomains(tabId: number, session: symbol): Promise<void> {
  for (const domain of WATCH_DOMAINS) {
    if (debuggerSessionIdentity(tabId) !== session)
      throw new Error('The page watch debugger session changed.');
    try {
      await sendDebuggerCommand(tabId, `${domain}.enable`);
    } catch {
      if (debuggerSessionIdentity(tabId) !== session)
        throw new Error('The page watch debugger session changed.');
      // A domain a target does not implement must not sink the whole watch.
    }
  }
}

export function getPageWatch(tabId: number): PageWatchState | null {
  const watch = watches.get(tabId);
  if (!watch) return null;
  return {
    tabId,
    origin: watch.origin,
    owners: [...watch.owners.keys()],
    suspended: watch.suspended,
  };
}

export function isPageWatchActive(tabId: number): boolean {
  return watches.has(tabId);
}

/**
 * Opens or joins the console and network capture for a tab.
 *
 * The origin is re-authorized on every call, including the one that only adds a
 * second owner, so a tab that left an approved origin stops feeding the buffers
 * rather than continuing under the grant it had when the watch opened.
 */
export async function startPageWatch(
  tabId: number,
  owner: PageWatchOwner,
  run: RunSiteApproval,
): Promise<PageWatchState> {
  wireOnce();
  const authorized = await authorizeBrowserToolTab(tabId, run);

  const existing = watches.get(tabId);
  if (existing && !startingWatches.has(tabId)) {
    if (debuggerSessionIdentity(tabId) !== existing.session)
      throw new Error('The page watch debugger session changed.');
    if (existing.origin !== authorized.origin) {
      existing.origin = authorized.origin;
      clearConsoleEntries(tabId);
      clearNetworkEntries(tabId);
    }
    existing.owners.set(owner, run);
    existing.suspended = false;
    return getPageWatch(tabId)!;
  }

  let starting = startingWatches.get(tabId);
  if (!starting) {
    starting = (async () => {
      const session = await acquireDebugger(tabId);
      const watch: PageWatch = {
        origin: authorized.origin,
        owners: new Map(),
        suspended: false,
        moves: 0,
        session,
      };
      watches.set(tabId, watch);
      clearConsoleEntries(tabId);
      clearNetworkEntries(tabId);
      try {
        await enableDomains(tabId, session);
      } catch (error) {
        if (watches.get(tabId) === watch) watches.delete(tabId);
        await releaseDebugger(tabId, session);
        throw error;
      }
    })();
    startingWatches.set(tabId, starting);
  }
  try {
    await starting;
  } finally {
    if (startingWatches.get(tabId) === starting) startingWatches.delete(tabId);
  }
  const watch = watches.get(tabId);
  let current: Awaited<ReturnType<typeof authorizeBrowserToolTab>>;
  try {
    current = await authorizeBrowserToolTab(tabId, run);
  } catch (error) {
    if (watch && watches.get(tabId) === watch && watch.owners.size === 0)
      await stopAllPageWatches(tabId);
    throw error;
  }
  if (!watch || watches.get(tabId) !== watch || debuggerSessionIdentity(tabId) !== watch.session)
    throw new Error('The page watch changed before it could be started.');
  if (current.origin !== authorized.origin || watch.origin !== current.origin) {
    await stopAllPageWatches(tabId);
    throw new Error('The page changed before its watch could be started.');
  }
  watch.owners.set(owner, run);
  return getPageWatch(tabId)!;
}

export async function stopPageWatch(tabId: number, owner: PageWatchOwner): Promise<void> {
  const watch = watches.get(tabId);
  if (!watch) return;
  watch.owners.delete(owner);
  if (watch.owners.size > 0) return;
  watches.delete(tabId);
  await releaseDebugger(tabId, watch.session);
}

export async function stopAllPageWatches(tabId: number): Promise<void> {
  const watch = watches.get(tabId);
  if (!watch) return;
  watches.delete(tabId);
  await releaseDebugger(tabId, watch.session);
}

/**
 * Stops recording the moment Chrome reports the tab is leaving the page the
 * watch was authorized against, before the new page's first CDP event arrives.
 *
 * The grant is per origin, and a watch is attached per tab, so a tab that
 * navigates carries the attachment onto whatever it becomes. Without this the
 * buffers filled with the new page's console and network under the old page's
 * origin, and the panel rendered them beside a banner naming the origin the
 * user had approved.
 */
export function suspendPageWatchForNavigation(tabId: number): boolean {
  const watch = watches.get(tabId);
  if (!watch) return false;
  watch.moves += 1;
  if (watch.suspended) return false;
  watch.suspended = true;
  clearConsoleEntries(tabId);
  clearNetworkEntries(tabId);
  return true;
}

/**
 * Re-authorizes a suspended watch against the tab's live origin, for each owner under its own
 * approval. An owner that may not use the new site lets go of the watch, and with no owner left the
 * watch and the attachment end rather than waiting for the user to notice the refusal in the panel.
 */
export async function resumePageWatchAfterNavigation(tabId: number): Promise<void> {
  const watch = watches.get(tabId);
  if (!watch?.suspended) return;
  const { moves } = watch;
  let origin: string | null = null;
  const refused: PageWatchOwner[] = [];
  for (const [owner, run] of [...watch.owners]) {
    try {
      origin = (await authorizeBrowserToolTab(tabId, run)).origin;
    } catch {
      refused.push(owner);
    }
  }
  // The tab began to move again meanwhile: that move's own event answers for the page it reaches.
  if (watches.get(tabId) !== watch || !watch.suspended || watch.moves !== moves) return;
  for (const owner of refused) watch.owners.delete(owner);
  if (origin === null) {
    await stopAllPageWatches(tabId);
    clearConsoleEntries(tabId);
    clearNetworkEntries(tabId);
    return;
  }
  watch.origin = origin;
  watch.suspended = false;
  clearConsoleEntries(tabId);
  clearNetworkEntries(tabId);
}

export function forgetPageWatchTab(tabId: number): void {
  watches.delete(tabId);
  clearConsoleEntries(tabId);
  clearNetworkEntries(tabId);
}
