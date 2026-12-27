'use client';

import { useEffect, useMemo, useRef } from 'react';
import {
  clerkSessionEnded,
  clerkSessionSubject,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';

export interface ShownAccount {
  /** What the server just gave is on the screen, for whoever is signed in now. */
  noteShown: () => void;
  /** Nothing is on the screen any more. */
  noteCleared: () => void;
}

export interface ShownAccountChange {
  /** One account took the place of another, as opposed to a sign-in or the end of a session. */
  betweenAccounts: boolean;
}

/** Null for a visitor, undefined while a session without a readable token is being renewed. */
function whoIsSignedIn(): string | null | undefined {
  return clerkSessionEnded() ? null : (clerkSessionSubject() ?? undefined);
}

/**
 * Whose support conversations are on the screen. The public pages with the messenger run no account
 * cleanup, so the messenger watches the session cookie itself and `onChanged` takes them away.
 */
export function useShownAccount(
  active: boolean,
  onChanged: (change: ShownAccountChange) => void,
): ShownAccount {
  /** Undefined while nothing is shown, or not known for whom. */
  const shownForRef = useRef<string | null | undefined>(undefined);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(() => {
    if (!active) return;
    const look = () => {
      const shownFor = shownForRef.current;
      const signedIn = whoIsSignedIn();
      if (shownFor === undefined || signedIn === undefined || signedIn === shownFor) return;
      shownForRef.current = undefined;
      onChangedRef.current({ betweenAccounts: shownFor !== null && signedIn !== null });
    };
    look();
    return subscribeToClerkSessionChange(look);
  }, [active]);

  return useMemo(
    () => ({
      noteShown: () => {
        shownForRef.current = whoIsSignedIn();
      },
      noteCleared: () => {
        shownForRef.current = undefined;
      },
    }),
    [],
  );
}
