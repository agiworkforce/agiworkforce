import {
  clerkSessionId,
  dropClerkClientCookie,
  dropClerkSessionToken,
  hasClerkSessionCookie,
} from '@/lib/clerk-session';
import {
  endWebPush,
  releaseWebPush,
  resumeReleasedWebPush,
} from '@/features/notifications/lib/release-web-push';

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
  /** Takes this browser off the account's notifications, and back on when the session stays. */
  releasesNotifications?: boolean;
  /** This product's server has ended the session, so it is over whatever the service answers. */
  alreadyEnded?: boolean;
}

/**
 * `taken-over`: another session is signed in here by now, so nothing in this browser was cleared.
 * `unconfirmed`: over by our server's word (`alreadyEnded`), with the sign-in service out of reach.
 * The SDK cannot be trusted to move the page then, so the caller loads the next one afresh.
 */
export type SessionEnd = 'ended' | 'taken-over' | 'unconfirmed';

const LOAD_LIMIT_MS = 5_000;
const ANSWER_LIMIT_MS = 8_000;
const CHECK_LIMIT_MS = 2_000;
const LEAVE_LIMIT_MS = 3_000;
const ASK_AGAIN_MS = 15_000;
/** A session that ends after this ended by itself, not by the log out nobody answered. */
const LATE_ANSWER_LIMIT_MS = 5 * 60_000;

/** What turned out later about a log out that failed: `unknown` when nobody could say in time. */
export type LateAnswer = 'ended' | 'taken-over' | 'alive' | 'unknown';

/**
 * The person is still signed in, as far as can be told. `laterAnswer` is `ended` once the page has
 * moved on, when the request turns out to have arrived although its answer was late or lost.
 */
export class SessionNotEndedError extends Error {
  constructor(readonly laterAnswer: Promise<LateAnswer> = Promise.resolve('unknown')) {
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

async function clientLoaded(clerk: SessionEndingClient): Promise<boolean> {
  if (clerk.loaded !== false) return true;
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
  return outcome === 'done';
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

let stopEarlierWatch: (() => void) | null = null;

/** Another account is signed in on this page: an answer still under way is about the one before it. */
export function stopWaitingForLateAnswer(): void {
  stopEarlierWatch?.();
}

let running: { sessionId: string | undefined; end: Promise<SessionEnd> } | null = null;

/**
 * Ends the session at the sign-in service first, and only then lets the page forget it.
 *
 * `clerk.signOut` does it the other way round, which no caller can undo: it first waits for a cache
 * call to this product's server that never settles when that server is gone, then drops its session,
 * and only then sends the request, whose loss it swallows (read in clerk-js 6.42.2 and
 * @clerk/nextjs 7.9.24). A page that failed to log out was left without a session it still had.
 *
 * It rejects with `SessionNotEndedError`, with nothing changed, when the session is alive or nobody
 * could say. One runs at a time: a second call for the same session gets the answer of the first.
 */
export async function endSession(
  clerk: SessionEndingClient | undefined,
  options: EndSessionOptions = {},
): Promise<SessionEnd> {
  while (running) {
    const { sessionId, end } = running;
    const joins = sessionId === undefined || sessionId === options.sessionId;
    try {
      const outcome = await end;
      if (!joins) continue;
      if (outcome !== 'taken-over') options.onEnded?.();
      return outcome;
    } catch (error) {
      if (joins && !options.alreadyEnded) throw error;
    }
  }
  const attempt = {
    sessionId: options.sessionId,
    end: attemptToEnd(clerk, options).finally(() => {
      running = null;
    }),
  };
  running = attempt;
  return attempt.end;
}

type ServiceAnswer = 'over' | 'no-session' | 'alive' | 'unasked' | { open: Promise<unknown> };

async function attemptToEnd(
  clerk: SessionEndingClient | undefined,
  options: EndSessionOptions,
): Promise<SessionEnd> {
  const { sessionId, redirectUrl, onEnded, stayOnPage, releasesNotifications } = options;
  const ids = new Set<string>();
  const noteTargets = () => {
    for (const { id } of clerk ? sessionsOf(clerk, sessionId) : []) ids.add(id);
    const shownId = clerk?.session?.id;
    if (shownId !== undefined && (sessionId === undefined || sessionId === shownId))
      ids.add(shownId);
  };
  // Every session of this browser ends when none is named, the one in its cookie too.
  const named = sessionId ?? clerkSessionId();
  if (named !== null) ids.add(named);
  noteTargets();

  const anotherIsShown = () => clerk?.session != null && !ids.has(clerk.session.id);
  // The SDK can show nobody although another tab has signed somebody in: the cookie tells.
  const takenOver = () => {
    const held = clerkSessionId();
    return anotherIsShown() || (held !== null && !ids.has(held));
  };

  const forgetSession = async () => {
    stopEarlierWatch?.();
    onEnded?.();
    if (releasesNotifications) await endWebPush();
    dropClerkSessionToken(ids);
    tellOtherTabs();
  };

  const finish = async (clerk: SessionEndingClient): Promise<SessionEnd> => {
    if (takenOver()) return 'taken-over';
    await forgetSession();
    if (!stayOnPage) await leave(clerk, redirectUrl);
    // A look at the service updates the client but not the session the SDK still shows. After a move
    // it also makes the router forget the pages it kept of this account, which Back would bring up.
    if ((!stayOnPage || clerk.session != null) && !anotherIsShown())
      await settle(clerk.setActive({ session: null }), LEAVE_LIMIT_MS);
    return 'ended';
  };

  const askService = async (): Promise<ServiceAnswer> => {
    if (!clerk) return hasClerkSessionCookie() ? 'unasked' : 'no-session';
    if (!(await clientLoaded(clerk))) return 'unasked';
    noteTargets();
    const { client } = clerk;
    if (sessionsOf(clerk, sessionId).length === 0) {
      if (clerk.session != null && ids.has(clerk.session.id)) return 'over';
      if (anotherIsShown() || !hasClerkSessionCookie()) return 'no-session';
      // An SDK that started while the service was out of reach lists nothing, and knows nothing.
      if (!client || isBrowserOffline()) return 'unasked';
      if ((await settle(client.reload(), CHECK_LIMIT_MS)) !== 'done') return 'unasked';
      noteTargets();
      if (sessionsOf(clerk, sessionId).length === 0) return 'no-session';
    }
    if (!client || isBrowserOffline()) return 'unasked';

    stopEarlierWatch?.();
    if (releasesNotifications) await releaseWebPush();
    // A named session ends even beside another one that is shown; without a name all of them would.
    if (sessionId === undefined && takenOver()) return 'over';
    let open: Promise<unknown> = (async () =>
      sessionId === undefined
        ? client.removeSessions()
        : Promise.all(sessionsOf(clerk, sessionId).map((session) => session.remove())))();
    const answer = await settle(open, ANSWER_LIMIT_MS);
    if (answer !== 'late' && anyAlive(clerk, ids)) {
      // The request can have arrived and only its answer been lost.
      open = client.reload();
      if ((await settle(open, CHECK_LIMIT_MS)) === 'done' && anyAlive(clerk, ids)) return 'alive';
    }
    return anyAlive(clerk, ids) ? { open } : 'over';
  };

  const watchForAnswer = (clerk: SessionEndingClient, open: Promise<unknown>) =>
    new Promise<LateAnswer>((resolve) => {
      let waiting = true;
      let pause: ReturnType<typeof setTimeout> | undefined;
      const stopWaiting = () => {
        waiting = false;
        clearTimeout(limit);
        clearTimeout(pause);
        unsubscribe();
        if (stopEarlierWatch === giveUp) stopEarlierWatch = null;
      };
      const giveUp = () => {
        stopWaiting();
        resolve('unknown');
      };
      const look = (answered: boolean) => {
        if (!waiting || !clerk.client) return;
        if (!anyAlive(clerk, ids)) {
          stopWaiting();
          void finish(clerk).then(
            (end) => resolve(end === 'taken-over' ? end : 'ended'),
            () => resolve('unknown'),
          );
        } else if (answered) {
          stopWaiting();
          resolve('alive');
        }
      };
      const waitFor = (request: Promise<unknown>) =>
        void request.then(
          () => look(true),
          () => {
            if (waiting)
              pause = setTimeout(
                () => waitFor((async () => clerk.client?.reload())()),
                ASK_AGAIN_MS,
              );
          },
        );
      const limit = setTimeout(giveUp, LATE_ANSWER_LIMIT_MS);
      const unsubscribe = clerk.addListener(() => look(false));
      stopEarlierWatch = giveUp;
      waitFor(open);
    });

  const answer = await askService();
  if (clerk && (answer === 'over' || (answer === 'no-session' && options.alreadyEnded)))
    return finish(clerk);
  if (answer === 'no-session') {
    if (takenOver()) return 'taken-over';
    await forgetSession();
    if (options.redirectWithoutSession)
      window.location.replace(redirectUrl ?? clerk?.buildAfterSignOutUrl() ?? '/');
    return 'ended';
  }
  if (options.alreadyEnded) {
    if (takenOver()) return 'taken-over';
    // Before the cookies go: a session the SDK still shows writes its token again.
    if (clerk?.loaded !== false && clerk?.session)
      await settle(clerk.setActive({ session: null }), LEAVE_LIMIT_MS);
    await forgetSession();
    await dropClerkClientCookie();
    return 'unconfirmed';
  }
  const laterAnswer: Promise<LateAnswer> =
    clerk && typeof answer === 'object'
      ? watchForAnswer(clerk, answer.open)
      : Promise.resolve(answer === 'alive' ? 'alive' : 'unknown');
  if (releasesNotifications)
    void laterAnswer.then((late) => (late === 'alive' ? resumeReleasedWebPush() : undefined));
  throw new SessionNotEndedError(laterAnswer);
}
