import {
  clerkSessionId,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';

/**
 * Shared by the tabs while one of them still has something to say of a session that is over: which
 * session. Without it, or with another session signed in, nobody is told any more. A log-out keeps
 * `agi.notice.*`, and signing in takes this one away.
 */
const ENDED_SESSION_KEY = 'agi.notice.ended-session';
const BEFORE_MARK = '|';

/** Tells one session from another without naming it: it outlives the session in this browser. */
export function markOfSession(sessionId: string | null): string {
  let hash = 0;
  for (const char of sessionId ?? '')
    hash = (Math.imul(hash, 31) + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash.toString(36);
}

/**
 * The ended session itself can be there again for a moment, when a tab that is still cleaning up
 * writes its cookie back. That is nobody who signed in.
 */
function isAnotherSession(mark: string): boolean {
  const held = clerkSessionId();
  return held !== null && markOfSession(held) !== mark;
}

/** Somebody is signed in here. */
export function withdrawNoticesOfEndedSession(): void {
  try {
    const mark = window.localStorage.getItem(ENDED_SESSION_KEY);
    if (mark === null) return;
    const isUnnamed = clerkSessionId() === null && hasClerkSessionCookie();
    if (isUnnamed || isAnotherSession(mark)) window.localStorage.removeItem(ENDED_SESSION_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** What this tab says of a session that is over, on the pages it loads next too. */
export interface EndedSessionNotice {
  keep: (what: string, sessionId: string | null) => void;
  /** Null when there is nothing to say, or somebody has signed in since: then it is forgotten. */
  read: () => string | null;
  /** The person has read it. */
  forget: () => void;
  /** Runs `withdraw` once there is nothing to say any more. */
  watch: (withdraw: () => void) => () => void;
}

/** `key` is of `agi.notice.*`, and session storage outlives the page load that follows a log-out. */
export function endedSessionNotice(key: `agi.notice.${string}`): EndedSessionNotice {
  const drop = () => window.sessionStorage.removeItem(key);
  const read = () => {
    try {
      const kept = window.sessionStorage.getItem(key);
      if (kept === null) return null;
      const [what = '', mark = ''] = kept.split(BEFORE_MARK);
      if (window.localStorage.getItem(ENDED_SESSION_KEY) === mark && !isAnotherSession(mark))
        return what;
      drop();
    } catch {
      // Nothing was kept.
    }
    return null;
  };
  return {
    read,
    keep: (what, sessionId) => {
      const mark = markOfSession(sessionId);
      try {
        window.localStorage.setItem(ENDED_SESSION_KEY, mark);
        window.sessionStorage.setItem(key, `${what}${BEFORE_MARK}${mark}`);
      } catch {
        // Without storage it is said only on the page that is open.
      }
    },
    forget: () => {
      try {
        if (read() !== null) window.localStorage.removeItem(ENDED_SESSION_KEY);
        drop();
      } catch {
        // Nothing was kept.
      }
    },
    watch: (withdraw) => {
      const look = () => {
        if (read() === null) withdraw();
      };
      const onStorage = (event: StorageEvent) => {
        if (event.key === ENDED_SESSION_KEY) look();
      };
      window.addEventListener('storage', onStorage);
      const unsubscribe = subscribeToClerkSessionChange(look);
      return () => {
        window.removeEventListener('storage', onStorage);
        unsubscribe();
      };
    },
  };
}
