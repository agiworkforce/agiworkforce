import { useCallback, useEffect, useRef } from 'react';
import { Alert, AppState, Keyboard } from 'react-native';
import {
  SESSION_TIMEOUT_OFF,
  formatSessionTimeout,
} from '@agiworkforce/cloud-contracts/account-security';
import { reportLogOutFailure } from '@/src/features/accounts/confirmSignOut';
import { useAuthStore } from '@/src/features/auth/store';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  ACTIVITY_WRITE_INTERVAL_MS,
  SESSION_HEARTBEAT_INTERVAL_MS,
  forgetLastActive,
  isPastIdleLimit,
  postSessionHeartbeat,
  readLastActive,
  writeLastActive,
} from '@/src/features/auth/services/sessionIdleLimit';
import { fetchSessionTimeout } from '@/src/features/settings/account-security/service';

const FOREGROUND_CHECK_INTERVAL_MS = 30_000;

/**
 * Enforces the Session timeout the person picked in Security: after that long
 * without a touch the phone logs the account out, as the web app does, also
 * when the app was closed or in the background for that long. Touches renew
 * the server's record too, so the server never ends a session in use.
 * Returns the touch handler the signed-in shell attaches to its root view.
 */
export function useSessionIdleLimit(): () => boolean {
  const signedIn = useAuthStore((state) => state.isClerkSignedIn);
  const ownerId = useAuthStore((state) => state.clerkUserId);
  const limitRef = useRef(SESSION_TIMEOUT_OFF);
  const lastActiveRef = useRef<number | null>(null);
  const lastWriteRef = useRef(0);
  const lastHeartbeatRef = useRef(0);
  const endingRef = useRef(false);

  const endForIdle = useCallback((minutes: number) => {
    if (endingRef.current) return;
    endingRef.current = true;
    void useAuthStore
      .getState()
      .signOut({ keepUnsentWork: true })
      .then(() => {
        Alert.alert(
          'Logged out',
          `You were logged out after ${formatSessionTimeout(minutes)} without use, as your security settings ask.`,
        );
      })
      .catch((error: unknown) => {
        console.warn('[session] idle log out failed:', error);
        reportLogOutFailure(error);
      })
      .finally(() => {
        endingRef.current = false;
      });
  }, []);

  const checkIdle = useCallback(() => {
    if (!signedIn || !ownerId) return false;
    // Typing reaches the keyboard, not the app's views, so an open keyboard is use.
    if (AppState.currentState === 'active' && Keyboard.isVisible()) {
      lastActiveRef.current = Date.now();
      return false;
    }
    const limit = limitRef.current;
    const lastActive = lastActiveRef.current ?? readLastActive(ownerId);
    if (!isPastIdleLimit(lastActive, limit, Date.now())) return false;
    endForIdle(limit);
    return true;
  }, [endForIdle, ownerId, signedIn]);

  const noteActivity = useCallback(() => {
    if (!signedIn || !ownerId || endingRef.current) return;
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
  }, [ownerId, signedIn]);

  useEffect(() => {
    lastActiveRef.current = null;
    limitRef.current = SESSION_TIMEOUT_OFF;
    if (!signedIn || !ownerId) return;
    const account = captureCloudAccountEpoch();
    let cancelled = false;
    const refreshLimit = () => {
      fetchSessionTimeout({ accountEpoch: account })
        .then((minutes) => {
          if (cancelled || !isCloudAccountEpochCurrent(account)) return;
          limitRef.current = minutes;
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
  }, [checkIdle, noteActivity, ownerId, signedIn]);

  const signedInOwnerRef = useRef<string | null>(null);
  useEffect(() => {
    if (signedIn && ownerId) {
      signedInOwnerRef.current = ownerId;
      return;
    }
    if (signedInOwnerRef.current) forgetLastActive(signedInOwnerRef.current);
    signedInOwnerRef.current = null;
  }, [ownerId, signedIn]);

  return useCallback(() => {
    noteActivity();
    return false;
  }, [noteActivity]);
}
