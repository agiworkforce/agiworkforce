import { useEffect, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useUserSettings } from '@features/settings/hooks/use-settings-queries';
import {
  SESSION_HEARTBEAT_INTERVAL_MS,
  SESSION_HEARTBEAT_PATH,
  SESSION_TIMEOUT_OFF,
  resolveSessionTimeout,
} from '@agiworkforce/cloud-contracts/account-security';
import { closeFailedNotice } from '@shared/hooks/useLogOut';
import { authService } from '@shared/services/authentication-manager';
import { logger } from '@shared/lib/logger';
import {
  ACTIVITY_STORAGE_KEY,
  SESSION_NOTE_KEY,
  SPOKEN_TURN_EVENT,
  noteInactivityLimit,
  noteInactivityLimitPassed,
  usedUpSessionId,
} from '@shared/stores/session-note';
import { clearCsrfToken, getCsrfToken } from '@/lib/client/csrf';
import { clerkSessionId, hasClerkSessionCookie } from '@/lib/clerk-session';

const WARNING_TIME_BEFORE_TIMEOUT_MS = 2 * 60 * 1000;
const ACTIVITY_CHECK_INTERVAL_MS = 30 * 1000;
const ACTIVITY_THROTTLE_MS = 5 * 1000;
const HEARTBEAT_TIMEOUT_MS = 10 * 1000;
// A failure is retried on the next input, since the minute was not used; a run of them waits it out.
const HEARTBEAT_RETRIES_BEFORE_WAIT = 3;
/** How long a page whose session is over waits to be moved before it loads the next one itself. */
const MOVE_LIMIT_MS = 20 * 1000;

const ACTIVITY_EVENTS = [
  'mousedown',
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'focus',
  SPOKEN_TURN_EVENT,
];

export interface SessionTimeoutState {
  /**
   * The limit is up: input counts for nothing, and the account stays covered until this page is
   * gone. What it shows is the account's for as long as it stands, also once the session is over.
   */
  isTimedOut: boolean;
  /** The session is over, and the next page is on its way. */
  isLoggedOut: boolean;
  /** The last try could not end the session; the next one follows by itself. */
  logOutFailed: boolean;
  isWarningActive: boolean;
  secondsUntilTimeout: number;
  timeoutMinutes: number;
  lastActivity: number;
}

export interface UseSessionTimeoutOptions {
  enabled?: boolean;
  /** Runs once the session is over, before the page moves on. */
  onTimeout?: () => void;
  onWarning?: (secondsRemaining: number) => void;
  onSessionExtended?: () => void;
}

export interface UseSessionTimeoutReturn extends SessionTimeoutState {
  extendSession: () => void;
  forceLogout: () => void;
}

function getStoredActivity(): number | null {
  try {
    const stored = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (stored) {
      const timestamp = parseInt(stored, 10);
      if (!isNaN(timestamp) && timestamp > 0) {
        return timestamp;
      }
    }
  } catch {
    // localStorage might not be available
  }
  return null;
}

type HeartbeatOutcome = 'recorded' | 'refused' | 'failed';

/**
 * Tells the server that this page is being used, so its own idle check, which only sees requests,
 * never ends a session whose person is reading or typing. Only a transport failure or a stale CSRF
 * token counts as `failed`: the next input tries again at once, up to a few times in a row. A
 * refusal (the session is gone, or the endpoint is busy) waits out the interval instead of asking
 * on every input.
 */
async function postHeartbeat(signal: AbortSignal): Promise<HeartbeatOutcome> {
  try {
    const response = await fetch(SESSION_HEARTBEAT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': await getCsrfToken() },
      signal,
    });
    if (response.ok) return 'recorded';
    if (response.status === 403) {
      clearCsrfToken();
      return 'failed';
    }
    return response.status === 401 || response.status === 429 ? 'refused' : 'failed';
  } catch {
    return 'failed';
  }
}

// A request that never settles would hold the one heartbeat slot for the life of the tab.
async function sendHeartbeat(): Promise<HeartbeatOutcome> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<HeartbeatOutcome>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('failed');
    }, HEARTBEAT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([postHeartbeat(controller.signal), timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

function resolveLastActivity(inMemory: number, now: number): number {
  const stored = getStoredActivity();
  if (stored === null || stored > now) return inMemory;
  return Math.max(inMemory, stored);
}

function setLastActivity(timestamp: number): void {
  try {
    localStorage.setItem(ACTIVITY_STORAGE_KEY, timestamp.toString());
  } catch {
    // localStorage might not be available
  }
}

function clearLastActivity(): void {
  try {
    localStorage.removeItem(ACTIVITY_STORAGE_KEY);
  } catch {
    // localStorage might not be available
  }
}

/**
 * Signs the user out after the inactivity window from their session timeout
 * setting, warning first. Off unless the person chose a limit. Activity is
 * shared across tabs through localStorage.
 */
export function useSessionTimeout(options: UseSessionTimeoutOptions = {}): UseSessionTimeoutReturn {
  const { enabled = true, onTimeout, onWarning, onSessionExtended } = options;

  const { user, logout, isAuthenticated } = useAuthStore();
  const { data: settings } = useUserSettings();
  const idleMinutes = settings ? resolveSessionTimeout(settings) : SESSION_TIMEOUT_OFF;
  const idleLimitActive = enabled && isAuthenticated && idleMinutes > SESSION_TIMEOUT_OFF;

  const [state, setState] = useState<SessionTimeoutState>(() => ({
    isTimedOut: false,
    isLoggedOut: false,
    logOutFailed: false,
    isWarningActive: false,
    secondsUntilTimeout: 0,
    timeoutMinutes: idleMinutes,
    lastActivity: getStoredActivity() ?? Date.now(),
  }));

  const checkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastActivityUpdateRef = useRef<number>(0);
  const lastActivityMemoryRef = useRef<number>(Date.now());
  const wasWarningActiveRef = useRef<boolean>(false);
  const timedOutRef = useRef<boolean>(false);
  const loggingOutRef = useRef<boolean>(false);
  const loggedOutRef = useRef<boolean>(false);
  /** The session whose limit is up. The cookie can come to name another one before that one is over. */
  const usedUpSessionRef = useRef<string | null>(null);
  const nextHeartbeatAtRef = useRef<number>(0);
  const heartbeatInFlightRef = useRef<boolean>(false);
  const consecutiveFailuresRef = useRef<number>(0);
  const callbacksRef = useRef({ onTimeout, onWarning, onSessionExtended });

  useLayoutEffect(() => {
    callbacksRef.current = { onTimeout, onWarning, onSessionExtended };
  });

  const timeoutMs = idleMinutes * 60 * 1000;

  // The server applies the limit too, to a browser that is closed by then.
  const accountId = user?.id ?? null;
  const settingsKnown = settings !== undefined;
  useEffect(() => {
    if (accountId !== null && settingsKnown) noteInactivityLimit(accountId, idleMinutes);
  }, [accountId, idleMinutes, settingsKnown]);

  const recordActivity = useCallback((now: number) => {
    lastActivityMemoryRef.current = now;
    lastActivityUpdateRef.current = now;
    setLastActivity(now);
  }, []);

  const reportActivity = useCallback((now: number) => {
    if (heartbeatInFlightRef.current || now < nextHeartbeatAtRef.current) return;
    heartbeatInFlightRef.current = true;
    void sendHeartbeat().then((outcome) => {
      heartbeatInFlightRef.current = false;
      consecutiveFailuresRef.current =
        outcome === 'failed' ? consecutiveFailuresRef.current + 1 : 0;
      if (outcome !== 'failed' || consecutiveFailuresRef.current >= HEARTBEAT_RETRIES_BEFORE_WAIT) {
        nextHeartbeatAtRef.current = now + SESSION_HEARTBEAT_INTERVAL_MS;
        consecutiveFailuresRef.current = 0;
      }
    });
  }, []);

  /** Another session is signed in here by now, and its time has not run out. */
  const openAgain = useCallback(() => {
    timedOutRef.current = false;
    loggingOutRef.current = false;
    recordActivity(Date.now());
    setState((prev) => ({ ...prev, isTimedOut: false }));
  }, [recordActivity]);

  const waitForTheNextPage = useCallback(() => {
    loggedOutRef.current = true;
    loggingOutRef.current = true;
    setState((prev) => ({ ...prev, isTimedOut: true, isLoggedOut: true, logOutFailed: false }));
  }, []);

  const forceLogout = useCallback(async () => {
    if (loggingOutRef.current) return;
    const current = clerkSessionId();
    if (!timedOutRef.current) {
      logger.auth('[SessionTimeout] Session timed out after inactivity');
      timedOutRef.current = true;
      if (accountId !== null) noteInactivityLimitPassed(accountId);
      usedUpSessionRef.current = current ?? usedUpSessionId();
    } else if (
      usedUpSessionRef.current !== null &&
      current !== null &&
      current !== usedUpSessionRef.current
    ) {
      openAgain();
      return;
    }
    loggingOutRef.current = true;
    setState((prev) => ({
      ...prev,
      isTimedOut: true,
      logOutFailed: false,
      isWarningActive: false,
      secondsUntilTimeout: 0,
    }));

    let ended = false;
    try {
      await logout({
        endedByItself: true,
        // Where the cookie names nobody, only this one may end: the next to sign in is somebody else.
        ...(current === null && usedUpSessionRef.current !== null
          ? { sessionId: usedUpSessionRef.current }
          : {}),
        onEnded: () => {
          ended = true;
          waitForTheNextPage();
          clearLastActivity();
          // From a log out the person tried before they left.
          closeFailedNotice();
          callbacksRef.current.onTimeout?.();
        },
      });
      if (!ended) openAgain();
      return;
    } catch (error) {
      if (loggedOutRef.current) return;
      logger.error('[SessionTimeout] Logging out did not end the session:', error);
      setState((prev) => ({ ...prev, logOutFailed: true }));
    }
    loggingOutRef.current = false;
  }, [accountId, logout, openAgain, waitForTheNextPage]);

  const limitIsUp = useCallback(
    (now: number) => {
      lastActivityMemoryRef.current = resolveLastActivity(lastActivityMemoryRef.current, now);
      return now - lastActivityMemoryRef.current >= timeoutMs;
    },
    [timeoutMs],
  );

  const updateActivity = useCallback(() => {
    const now = Date.now();
    if (timedOutRef.current) return;

    if (now - lastActivityUpdateRef.current < ACTIVITY_THROTTLE_MS) {
      return;
    }
    // A computer that slept wakes to input before the next check runs.
    if (limitIsUp(now)) {
      void forceLogout();
      return;
    }

    recordActivity(now);
    reportActivity(now);

    setState((prev) => {
      if (prev.isWarningActive) {
        logger.debug('[SessionTimeout] User activity detected, extending session');
        callbacksRef.current.onSessionExtended?.();
        return {
          ...prev,
          lastActivity: now,
          isWarningActive: false,
          secondsUntilTimeout: 0,
        };
      }
      return {
        ...prev,
        lastActivity: now,
      };
    });
  }, [forceLogout, limitIsUp, recordActivity, reportActivity]);

  const extendSession = useCallback(() => {
    if (timedOutRef.current) return;
    const now = Date.now();
    recordActivity(now);

    setState((prev) => ({
      ...prev,
      lastActivity: now,
      isWarningActive: false,
      secondsUntilTimeout: 0,
    }));

    logger.debug('[SessionTimeout] Session extended manually');
    callbacksRef.current.onSessionExtended?.();
  }, [recordActivity]);

  const checkTimeout = useCallback(() => {
    if (!isAuthenticated || !user || idleMinutes <= SESSION_TIMEOUT_OFF || timedOutRef.current) {
      return;
    }

    const now = Date.now();
    if (limitIsUp(now)) {
      void forceLogout();
      return;
    }
    const lastActivity = lastActivityMemoryRef.current;
    const timeRemaining = timeoutMs - (now - lastActivity);

    const shouldShowWarning = timeRemaining <= WARNING_TIME_BEFORE_TIMEOUT_MS;
    const secondsRemaining = Math.ceil(timeRemaining / 1000);

    if (shouldShowWarning && !wasWarningActiveRef.current) {
      wasWarningActiveRef.current = true;
      callbacksRef.current.onWarning?.(secondsRemaining);
    } else if (!shouldShowWarning) {
      wasWarningActiveRef.current = false;
    }

    setState((prev) => {
      const timeoutMinutes = idleMinutes;
      const nextSeconds = shouldShowWarning ? secondsRemaining : 0;
      if (
        prev.lastActivity === lastActivity &&
        prev.timeoutMinutes === timeoutMinutes &&
        prev.isWarningActive === shouldShowWarning &&
        prev.secondsUntilTimeout === nextSeconds
      ) {
        return prev;
      }
      return {
        ...prev,
        lastActivity,
        timeoutMinutes,
        isWarningActive: shouldShowWarning,
        secondsUntilTimeout: nextSeconds,
      };
    });
  }, [isAuthenticated, user, timeoutMs, idleMinutes, forceLogout, limitIsUp]);

  useEffect(() => {
    if (!idleLimitActive) {
      return;
    }

    const handleActivity = () => {
      updateActivity();
    };

    ACTIVITY_EVENTS.forEach((event) => {
      window.addEventListener(event, handleActivity, { passive: true });
    });

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ACTIVITY_STORAGE_KEY && e.newValue && !timedOutRef.current) {
        const newTimestamp = parseInt(e.newValue, 10);
        if (!isNaN(newTimestamp) && newTimestamp > 0) {
          if (newTimestamp <= Date.now()) {
            lastActivityMemoryRef.current = Math.max(lastActivityMemoryRef.current, newTimestamp);
          }
          setState((prev) => ({
            ...prev,
            lastActivity: newTimestamp,
            isWarningActive: false,
            secondsUntilTimeout: 0,
          }));
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      ACTIVITY_EVENTS.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [idleLimitActive, updateActivity]);

  useEffect(() => {
    if (!idleLimitActive) {
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || timedOutRef.current) return;
      const now = Date.now();
      recordActivity(now);
      setState((prev) => ({ ...prev, lastActivity: now }));
    });

    return () => {
      cancelled = true;
    };
  }, [idleLimitActive, recordActivity]);

  useEffect(() => {
    if (!idleLimitActive) {
      return;
    }

    queueMicrotask(() => {
      checkTimeout();
    });

    checkIntervalRef.current = setInterval(checkTimeout, ACTIVITY_CHECK_INTERVAL_MS);

    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
    };
  }, [idleLimitActive, checkTimeout]);

  // Before the first paint, and before anybody knows whose session it is or what the limit was: a
  // page loaded again, or another tab, is told by the note.
  useLayoutEffect(() => {
    if (!enabled) return;
    const followEarlierTimeout = () => {
      if (!timedOutRef.current && usedUpSessionId() !== null) void forceLogout();
    };
    const handleNote = (event: StorageEvent) => {
      if (event.key === SESSION_NOTE_KEY) followEarlierTimeout();
    };
    followEarlierTimeout();
    window.addEventListener('storage', handleNote);
    return () => window.removeEventListener('storage', handleNote);
  }, [enabled, forceLogout]);

  useEffect(() => {
    if (!state.isTimedOut) return;
    const retry = () => {
      if (timedOutRef.current) void forceLogout();
    };
    const timer = setInterval(retry, ACTIVITY_CHECK_INTERVAL_MS);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [state.isTimedOut, forceLogout]);

  useEffect(() => {
    if (!state.isWarningActive) {
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      return;
    }

    countdownIntervalRef.current = setInterval(() => {
      setState((prev) => {
        if (!prev.isWarningActive) return prev;

        const newSeconds = prev.secondsUntilTimeout - 1;

        if (newSeconds <= 0) {
          void forceLogout();
          return {
            ...prev,
            secondsUntilTimeout: 0,
            isTimedOut: true,
          };
        }

        return {
          ...prev,
          secondsUntilTimeout: newSeconds,
        };
      });
    }, 1000);

    return () => {
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
    };
  }, [state.isWarningActive, forceLogout]);

  useEffect(() => {
    if (loggedOutRef.current) return;
    // A lookup that has no answer yet says nothing about a session whose use has ended.
    if (!isAuthenticated && usedUpSessionId() === null) {
      // Another tab ended it, and this page still shows what it held. That tab takes the note away
      // before the session token, so a token alone does not say that anybody is signed in.
      if (timedOutRef.current && !hasClerkSessionCookie()) {
        waitForTheNextPage();
        return;
      }
      timedOutRef.current = false;
      loggingOutRef.current = false;
      wasWarningActiveRef.current = false;
      lastActivityMemoryRef.current = Date.now();
      clearLastActivity();
      queueMicrotask(() => {
        setState({
          isTimedOut: false,
          isLoggedOut: false,
          logOutFailed: false,
          isWarningActive: false,
          secondsUntilTimeout: 0,
          timeoutMinutes: SESSION_TIMEOUT_OFF,
          lastActivity: Date.now(),
        });
      });
    }
  }, [isAuthenticated, waitForTheNextPage]);

  useEffect(() => {
    if (!state.isLoggedOut) return;
    const leave = () => window.location.replace(authService.signedOutPage());
    // The browser can bring this page back as it was left.
    const leaveAgain = (event: PageTransitionEvent) => {
      if (event.persisted) leave();
    };
    const timer = setTimeout(leave, MOVE_LIMIT_MS);
    window.addEventListener('pageshow', leaveAgain);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', leaveAgain);
    };
  }, [state.isLoggedOut]);

  useEffect(() => {
    queueMicrotask(() => {
      setState((prev) => {
        if (idleMinutes > SESSION_TIMEOUT_OFF) {
          return prev.timeoutMinutes === idleMinutes
            ? prev
            : { ...prev, timeoutMinutes: idleMinutes };
        }
        return {
          ...prev,
          timeoutMinutes: idleMinutes,
          isWarningActive: false,
          secondsUntilTimeout: 0,
        };
      });
    });
    if (idleMinutes <= SESSION_TIMEOUT_OFF) {
      wasWarningActiveRef.current = false;
    }
  }, [idleMinutes]);

  return {
    ...state,
    extendSession,
    forceLogout,
  };
}

export default useSessionTimeout;
