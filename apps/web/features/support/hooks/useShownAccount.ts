'use client';

import { useEffect, useMemo, useRef } from 'react';
import { subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { browserAccount, type BrowserAccount } from '../lib/browser-account';

export interface ShownAccount {
  /** What the server gave to `account` is on the screen. */
  noteShown: (account: BrowserAccount) => void;
  /** Nothing is on the screen any more. */
  noteCleared: () => void;
}

/**
 * Whose support conversations are on the screen. The public pages with the messenger run no account
 * cleanup, so the messenger watches the session cookie itself and `onChanged` takes them away.
 */
export function useShownAccount(active: boolean, onChanged: () => void): ShownAccount {
  const shownRef = useRef<{ account: BrowserAccount } | null>(null);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(() => {
    if (!active) return;
    const look = () => {
      const shown = shownRef.current;
      const holder = browserAccount();
      if (!shown || holder === undefined || holder === shown.account) return;
      shownRef.current = null;
      onChangedRef.current();
    };
    look();
    return subscribeToClerkSessionChange(look);
  }, [active]);

  return useMemo(
    () => ({
      noteShown: (account) => {
        shownRef.current = { account };
      },
      noteCleared: () => {
        shownRef.current = null;
      },
    }),
    [],
  );
}
