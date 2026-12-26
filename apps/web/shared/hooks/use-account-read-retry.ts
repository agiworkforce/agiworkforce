'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore, type AuthState } from '@shared/stores/web-auth-store';

const FIRST_RETRY_MS = 5_000;
const LONGEST_RETRY_MS = 60_000;
const MAX_AUTOMATIC_RETRIES = 10;

function accountReadFailed(state: AuthState): boolean {
  return (
    state.error !== null &&
    state.user === null &&
    !state.unauthenticated &&
    state.accountUnavailable === null
  );
}

/** True from a failed read of the account until the server answers one, the retries included. */
export function useAccountReadFailed(): boolean {
  return useBillingStore(accountReadFailed);
}

/** True while the account is being read, the first read and every retry. */
export function useAccountReading(): boolean {
  return useBillingStore((state) => state.isLoading);
}

export function useRereadAccount(): () => void {
  return useCallback(() => {
    void Promise.allSettled([
      useBillingStore.getState().refreshUser(),
      useAuthStore.getState().fetchUser(),
    ]);
  }, []);
}

/**
 * The account is read once when the page opens, and the plan, the name and every list that waits
 * for them hang on that answer. When the server fails it, this asks again, less and less often,
 * so the page fills in by itself once the server is back.
 */
export function useAccountReadRetry(): void {
  const failed = useAccountReadFailed();
  const reading = useAccountReading();
  const waiting = failed && !reading;
  const answered = useBillingStore((state) => state.user !== null);
  const reread = useRereadAccount();
  const retries = useRef(0);

  useEffect(() => {
    if (answered) retries.current = 0;
  }, [answered]);

  useEffect(() => {
    if (!waiting) return;
    window.addEventListener('online', reread);
    const timer =
      retries.current < MAX_AUTOMATIC_RETRIES
        ? window.setTimeout(
            () => {
              retries.current += 1;
              reread();
            },
            Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** retries.current),
          )
        : undefined;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', reread);
    };
  }, [waiting, reread]);
}
