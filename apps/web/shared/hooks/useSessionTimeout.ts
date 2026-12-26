import { useEffect, useCallback, useRef, useState } from 'react';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useUserSettings } from '@features/settings/hooks/use-settings-queries';
import {
  SESSION_HEARTBEAT_INTERVAL_MS,
  SESSION_HEARTBEAT_PATH,
  SESSION_TIMEOUT_OFF,
  resolveSessionTimeout,
} from '@agiworkforce/cloud-contracts/account-security';
import { logOutOrOfferAgain } from '@shared/hooks/useLogOut';
import { logger } from '@shared/lib/logger';
import { ACTIVITY_STORAGE_KEY, noteInactivityLimit } from '@shared/stores/session-note';
import { clearCsrfToken, getCsrfToken } from '@/lib/client/csrf';

const WARNING_TIME_BEFORE_TIMEOUT_MS = 2 * 60 * 1000;
const ACTIVITY_CHECK_INTERVAL_MS = 30 * 1000;
const ACTIVITY_THROTTLE_MS = 5 * 1000;
const HEARTBEAT_TIMEOUT_MS = 10 * 1000;
// A failure is retried on the next input, since the minute was not used; a run of them waits it out.
const HEARTBEAT_RETRIES_BEFORE_WAIT = 3;

const ACTIVITY_EVENTS: (keyof WindowEventMap)[] = [
  'mousedown',
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'focus',
];

export interface SessionTimeoutState {
  isTimedOut: boolean;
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
  const hasLoggedOutRef = useRef<boolean>(false);
  const nextHeartbeatAtRef = useRef<number>(0);
  const heartbeatInFlightRef = useRef<boolean>(false);
  const consecutiveFailuresRef = useRef<number>(0);
  const callbacksRef = useRef({ onTimeout, onWarning, onSessionExtended });

  useEffect(() => {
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

  const updateActivity = useCallback(() => {
    const now = Date.now();

    if (now - lastActivityUpdateRef.current < ACTIVITY_THROTTLE_MS) {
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
  }, [recordActivity, reportActivity]);

  const extendSession = useCallback(() => {
    const now = Date.now();
    recordActivity(now);
    hasLoggedOutRef.current = false;

    setState((prev) => ({
      ...prev,
      lastActivity: now,
      isWarningActive: false,
      isTimedOut: false,
      secondsUntilTimeout: 0,
    }));

    logger.debug('[SessionTimeout] Session extended manually');
    callbacksRef.current.onSessionExtended?.();
  }, [recordActivity]);

  const forceLogout = useCallback(async () => {
    if (hasLoggedOutRef.current) return;
    hasLoggedOutRef.current = true;

    logger.auth('[SessionTimeout] Force logout triggered');

    setState((prev) => ({
      ...prev,
      isTimedOut: true,
      isWarningActive: false,
    }));

    const loggedOut = await logOutOrOfferAgain(() =>
      logout({
        endedByItself: true,
        onEnded: () => {
          clearLastActivity();
          callbacksRef.current.onTimeout?.();
        },
      }),
    );
    if (loggedOut) return;
    // Still signed in and still idle: the next check tries again, unless somebody is back by then.
    hasLoggedOutRef.current = false;
    setState((prev) => ({ ...prev, isTimedOut: false }));
  }, [logout]);

  const checkTimeout = useCallback(() => {
    if (!isAuthenticated || !user || idleMinutes <= SESSION_TIMEOUT_OFF) {
      return;
    }

    const now = Date.now();
    const lastActivity = resolveLastActivity(lastActivityMemoryRef.current, now);
    lastActivityMemoryRef.current = lastActivity;
    const elapsed = now - lastActivity;
    const timeRemaining = timeoutMs - elapsed;

    if (timeRemaining <= 0) {
      if (!hasLoggedOutRef.current) {
        logger.auth('[SessionTimeout] Session timed out after inactivity');
        forceLogout();
      }
      return;
    }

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
  }, [isAuthenticated, user, timeoutMs, idleMinutes, forceLogout]);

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
      if (e.key === ACTIVITY_STORAGE_KEY && e.newValue) {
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
      if (cancelled) return;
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
          if (!hasLoggedOutRef.current) {
            forceLogout();
          }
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
    if (!isAuthenticated) {
      hasLoggedOutRef.current = false;
      wasWarningActiveRef.current = false;
      lastActivityMemoryRef.current = Date.now();
      clearLastActivity();
      queueMicrotask(() => {
        setState({
          isTimedOut: false,
          isWarningActive: false,
          secondsUntilTimeout: 0,
          timeoutMinutes: SESSION_TIMEOUT_OFF,
          lastActivity: Date.now(),
        });
      });
    }
  }, [isAuthenticated]);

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
