import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Keyboard } from 'react-native';
import {
  SESSION_TIMEOUT_OFF,
  formatSessionTimeout,
} from '@agiworkforce/cloud-contracts/account-security';
import {
  activeDeviceSessionId,
  getDeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';
import { useAuthStore } from '@/src/features/auth/store';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  recordedCloudAccountOwnerId,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  ACTIVITY_WRITE_INTERVAL_MS,
  SESSION_HEARTBEAT_INTERVAL_MS,
  dropIdleRecordOfEarlierSession,
  forgetIdleRecord,
  idleLimitHasPassed,
  idleRecordSessionId,
  isPastIdleLimit,
  noteIdleLimit,
  noteIdleLimitPassed,
  postSessionHeartbeat,
  readIdleLimit,
  readLastActive,
  writeLastActive,
} from '@/src/features/auth/services/sessionIdleLimit';
import { clerkSessionIds, isClerkLoaded } from '@/services/endClerkSession';
import { fetchSessionTimeout } from '@/src/features/settings/account-security/service';

const FOREGROUND_CHECK_INTERVAL_MS = 30_000;

export interface SessionIdleLimit {
  /** The touch handler the signed-in shell attaches to its root view. */
  noteTouch: () => boolean;
  /** The limit is up and the account stays hidden. `failed`: the last try did not log it out. */
  hidden: 'leaving' | 'failed' | null;
  retry: () => void;
}

function sessionOnThisDevice(): string | null {
  const clerk = getDeviceAccountsClerk();
  return clerk ? activeDeviceSessionId(clerk) : null;
}

/**
 * An account that is not on screen any more need not be logged out: offline and without its stored
 * copy the SDK shows nobody, and a switch leaves the session alive. What a log out ends it forgets.
 */
function isSessionOver(accountId: string): boolean {
  const sessionId = idleRecordSessionId(accountId);
  if (sessionId === null) return true;
  const clerk = getDeviceAccountsClerk();
  return clerk !== null && isClerkLoaded(clerk) && !clerkSessionIds(clerk).includes(sessionId);
}

const hasPassed = (accountId: string | null) =>
  accountId !== null && idleLimitHasPassed(accountId, sessionOnThisDevice(), Date.now());

/**
 * Enforces the Session timeout the person picked in Security: after that long
 * without a touch the phone logs the account out, as the web app does, also
 * when the app was closed or in the background for that long. From then on the
 * account is hidden until it is logged out, also without a connection and after
 * a restart, which is why the limit is kept on the phone. Touches renew the
 * server's record too, so the server never ends a session in use.
 */
export function useSessionIdleLimit(): SessionIdleLimit {
  const signedIn = useAuthStore((state) => state.isClerkSignedIn);
  const ownerId = useAuthStore((state) => state.clerkUserId);
  const isClerkLoaded = useAuthStore((state) => state.isClerkLoaded);
  // Until the identity SDK has loaded, the account whose data is on the phone stands for it.
  const accountId = ownerId ?? recordedCloudAccountOwnerId();
  const [checkedAccountId, setCheckedAccountId] = useState(accountId);
  const [passed, setPassed] = useState(() => hasPassed(accountId));
  const [failed, setFailed] = useState(false);
  if (checkedAccountId !== accountId) {
    setCheckedAccountId(accountId);
    setPassed(hasPassed(accountId));
    setFailed(false);
  }

  const limitRef = useRef(SESSION_TIMEOUT_OFF);
  const lastActiveRef = useRef<number | null>(null);
  const lastWriteRef = useRef(0);
  const lastHeartbeatRef = useRef(0);
  const endingRef = useRef(false);

  const endForIdle = useCallback(() => {
    if (endingRef.current) return;
    endingRef.current = true;
    void useAuthStore
      .getState()
      .signOut({ keepUnsentWork: true })
      .catch((error: unknown) => {
        console.warn('[session] idle log out failed:', error);
        setFailed(true);
      })
      .finally(() => {
        endingRef.current = false;
      });
  }, []);

  const checkIdle = useCallback(() => {
    if (passed || !signedIn || !ownerId) return passed;
    // Typing reaches the keyboard, not the app's views, so an open keyboard is use.
    if (AppState.currentState === 'active' && Keyboard.isVisible()) {
      lastActiveRef.current = Date.now();
      return false;
    }
    const lastActive = lastActiveRef.current ?? readLastActive(ownerId);
    if (!isPastIdleLimit(lastActive, limitRef.current, Date.now())) return false;
    noteIdleLimitPassed(ownerId, sessionOnThisDevice());
    setPassed(true);
    return true;
  }, [ownerId, passed, signedIn]);

  const noteActivity = useCallback(() => {
    if (passed || !signedIn || !ownerId) return;
    const now = Date.now();
    lastActiveRef.current = now;
    if (now - lastWriteRef.current >= ACTIVITY_WRITE_INTERVAL_MS) {
      lastWriteRef.current = now;
      writeLastActive(ownerId, now);
    }
    if (
      limitRef.current > SESSION_TIMEOUT_OFF &&
      now - lastHeartbeatRef.current >= SESSION_HEARTBEAT_INTERVAL_MS
    ) {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== ownerId) return;
      lastHeartbeatRef.current = now;
      postSessionHeartbeat(account).catch(() => {
        lastHeartbeatRef.current = 0;
      });
    }
  }, [ownerId, passed, signedIn]);

  // The limit is up: tried at once, and again until the account is gone.
  const canEnd = passed && (ownerId !== null || isClerkLoaded);
  useEffect(() => {
    if (!canEnd) return;
    endForIdle();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') endForIdle();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') endForIdle();
    }, FOREGROUND_CHECK_INTERVAL_MS);
    return () => {
      appState.remove();
      clearInterval(timer);
    };
  }, [canEnd, endForIdle]);

  useEffect(() => {
    lastActiveRef.current = null;
    if (passed || !signedIn || !ownerId) return;
    const sessionId = sessionOnThisDevice();
    dropIdleRecordOfEarlierSession(ownerId, sessionId);
    limitRef.current = readIdleLimit(ownerId);
    const account = captureCloudAccountEpoch();
    let cancelled = false;
    const refreshLimit = () => {
      fetchSessionTimeout({ accountEpoch: account })
        .then((minutes) => {
          if (cancelled || !isCloudAccountEpochCurrent(account)) return;
          limitRef.current = minutes;
          noteIdleLimit(ownerId, sessionId, minutes);
          if (!checkIdle()) noteActivity();
        })
        .catch(() => undefined);
    };
    refreshLimit();
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        if (lastActiveRef.current !== null) writeLastActive(ownerId, lastActiveRef.current);
        return;
      }
      if (!checkIdle()) refreshLimit();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') checkIdle();
    }, FOREGROUND_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      appState.remove();
      clearInterval(timer);
    };
  }, [checkIdle, noteActivity, ownerId, passed, signedIn]);

  // Every way the account can go after its limit counts, a late answer to the log out included.
  // While its session may be alive the limit stays up for it, for when it comes back.
  const shownRef = useRef<{ accountId: string; endedAfter: number | null } | null>(null);
  useEffect(() => {
    const last = shownRef.current;
    if (passed && accountId !== null) noteIdleLimitPassed(accountId, sessionOnThisDevice());
    shownRef.current =
      accountId === null
        ? null
        : { accountId, endedAfter: passed ? readIdleLimit(accountId) : null };
    if (!last || last.accountId === accountId || !isSessionOver(last.accountId)) return;
    forgetIdleRecord(last.accountId);
    if (last.endedAfter === null) return;
    Alert.alert(
      'Logged out',
      `You were logged out after ${formatSessionTimeout(last.endedAfter)} without use, as your security settings ask.`,
    );
  }, [accountId, passed]);

  const noteTouch = useCallback(() => {
    noteActivity();
    return false;
  }, [noteActivity]);

  const retry = useCallback(() => {
    setFailed(false);
    endForIdle();
  }, [endForIdle]);

  return { noteTouch, hidden: passed ? (failed ? 'failed' : 'leaving') : null, retry };
}
