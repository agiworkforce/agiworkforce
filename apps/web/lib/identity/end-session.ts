import { dropClerkSessionToken } from '@/lib/clerk-session';

interface EndableSession {
  id: string;
  remove: () => Promise<unknown>;
}

/** The part of the identity SDK a sign-out needs, on the hook's client and on `window.Clerk`. */
export interface SessionEndingClient {
  loaded?: boolean;
  client?: {
    sessions: readonly EndableSession[];
    signedInSessions: readonly { id: string }[];
    removeSessions: () => Promise<unknown>;
    reload: () => Promise<unknown>;
  } | null;
  session?: { id: string } | null;
  setActive: (params: { session: null }) => Promise<void>;
  addListener: (listener: () => void) => () => void;
  on: (event: 'status', listener: (status: string) => void, options?: { notify: boolean }) => void;
  off: (event: 'status', listener: (status: string) => void) => void;
  redirectWithAuth: (to: string) => Promise<unknown>;
  buildAfterSignOutUrl: () => string;
}

export interface EndSessionOptions {
  sessionId?: string;
  redirectUrl?: string;
  /** Runs once the session is over, before the page moves. */
  onEnded?: () => void;
  /** Ends the session without going anywhere. */
  stayOnPage?: boolean;
  /** Goes to `redirectUrl` even when there was no session left to end. */
  redirectWithoutSession?: boolean;
}

const LOAD_LIMIT_MS = 5_000;
const ANSWER_LIMIT_MS = 8_000;
const CHECK_LIMIT_MS = 2_000;
const LEAVE_LIMIT_MS = 3_000;
/** A session that ends after this ended by itself, not by the log out nobody answered. */
const LATE_ANSWER_LIMIT_MS = 5 * 60_000;

/**
 * The person is still signed in, as far as can be told. `endedAfterAll` settles, once the page has
 * moved on, when the request turns out to have arrived although its answer was late or lost.
 */
export class SessionNotEndedError extends Error {
  constructor(readonly endedAfterAll: Promise<void> | null = null) {
    super('The session could not be ended.');
    this.name = 'SessionNotEndedError';
  }
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

type Settled = 'done' | 'failed' | 'late';

async function settle(work: Promise<unknown>, limitMs: number): Promise<Settled> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Settled>((resolve) => {
    timer = setTimeout(() => resolve('late'), limitMs);
  });
  const settled = work.then(
    (): Settled => 'done',
    (): Settled => 'failed',
  );
  try {
    return await Promise.race([settled, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function clientLoaded(clerk: SessionEndingClient): Promise<void> {
  if (clerk.loaded !== false) return;
  let watch: ((status: string) => void) | undefined;
  const loaded = new Promise<void>((resolve, reject) => {
    watch = (status) => {
      if (status === 'error') reject(new Error('The identity client did not load.'));
      else if (clerk.loaded) resolve();
    };
    clerk.on('status', watch, { notify: true });
  });
  const outcome = await settle(loaded, LOAD_LIMIT_MS);
  if (watch) clerk.off('status', watch);
  if (outcome !== 'done') throw new SessionNotEndedError();
}

const sessionsOf = (clerk: SessionEndingClient, sessionId: string | undefined) =>
  (clerk.client?.sessions ?? []).filter(({ id }) => sessionId === undefined || id === sessionId);

const anyAlive = (clerk: SessionEndingClient, ids: ReadonlySet<string>) =>
  (clerk.client?.signedInSessions ?? []).some(({ id }) => ids.has(id));

/** The message the SDK posts to its other tabs when it signs out itself. */
function tellOtherTabs(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('clerk');
  channel.postMessage({ type: 'signout' });
  channel.close();
}

async function leave(clerk: SessionEndingClient, redirectUrl: string | undefined): Promise<void> {
  const destination = redirectUrl ?? clerk.buildAfterSignOutUrl();
  const moved = await settle((async () => clerk.redirectWithAuth(destination))(), LEAVE_LIMIT_MS);
  if (moved === 'failed') window.location.assign(destination);
}

/** Asks the sign-in service whether the session is over. False when it says no or cannot be asked. */
export async function sessionHasEnded(
  clerk: SessionEndingClient,
  sessionId: string,
): Promise<boolean> {
  const ids = new Set([sessionId]);
  if (clerk.loaded === false || !clerk.client) return false;
  if (anyAlive(clerk, ids)) await settle(clerk.client.reload(), CHECK_LIMIT_MS);
  return !anyAlive(clerk, ids);
}

let stopWaitingForEarlierAttempt: (() => void) | null = null;

/**
 * Ends the session at the sign-in service first, and only then lets the page forget it.
 *
 * `clerk.signOut` does it the other way round, which no caller can undo: it first waits for a cache
 * call to this product's server that never settles when that server is gone, then drops its session,
 * and only then sends the request, whose loss it swallows (read in clerk-js 6.42.2 and
 * @clerk/nextjs 7.9.24). A page that failed to log out was left without a session it still had.
 *
 * It rejects with `SessionNotEndedError`, with nothing changed, when the session is alive or nobody
 * could say.
 */
export async function endSession(
  clerk: SessionEndingClient,
  options: EndSessionOptions = {},
): Promise<void> {
  const { sessionId, redirectUrl, onEnded, stayOnPage, redirectWithoutSession } = options;
  await clientLoaded(clerk);

  const targets = sessionsOf(clerk, sessionId);
  const ids = new Set(targets.map(({ id }) => id));
  const shownId = clerk.session?.id;
  if (shownId !== undefined && (sessionId === undefined || sessionId === shownId)) ids.add(shownId);
  const anotherIsShown = () => clerk.session != null && !ids.has(clerk.session.id);

  const finish = async () => {
    stopWaitingForEarlierAttempt?.();
    onEnded?.();
    if (anotherIsShown()) return;
    dropClerkSessionToken();
    tellOtherTabs();
    if (!stayOnPage) await leave(clerk, redirectUrl);
    // A look at the service updates the client but not the session the SDK still shows.
    if (clerk.session != null && !anotherIsShown())
      await settle(clerk.setActive({ session: null }), LEAVE_LIMIT_MS);
  };

  if (ids.size === 0) {
    if (redirectWithoutSession && !anotherIsShown())
      window.location.replace(redirectUrl ?? clerk.buildAfterSignOutUrl());
    return;
  }
  const { client } = clerk;
  if (!client || targets.length === 0) return finish();
  if (isBrowserOffline()) throw new SessionNotEndedError();

  stopWaitingForEarlierAttempt?.();
  let open: Promise<unknown> = (async () =>
    sessionId === undefined
      ? client.removeSessions()
      : Promise.all(targets.map((session) => session.remove())))();
  const answer = await settle(open, ANSWER_LIMIT_MS);
  if (answer !== 'late' && anyAlive(clerk, ids)) {
    // The request can have arrived and only its answer been lost.
    open = client.reload();
    if ((await settle(open, CHECK_LIMIT_MS)) === 'done' && anyAlive(clerk, ids))
      throw new SessionNotEndedError();
  }
  if (!anyAlive(clerk, ids)) return finish();

  throw new SessionNotEndedError(
    new Promise<void>((resolve) => {
      let waiting = true;
      const stop = () => {
        waiting = false;
        clearTimeout(limit);
        unsubscribe();
        if (stopWaitingForEarlierAttempt === stop) stopWaitingForEarlierAttempt = null;
      };
      const limit = setTimeout(() => stop(), LATE_ANSWER_LIMIT_MS);
      const look = () => {
        if (!waiting || anyAlive(clerk, ids)) return;
        stop();
        void finish().then(resolve, () => undefined);
      };
      stopWaitingForEarlierAttempt = stop;
      const unsubscribe = clerk.addListener(look);
      void open.then(
        () => (anyAlive(clerk, ids) ? stop() : look()),
        () => undefined,
      );
    }),
  );
}
