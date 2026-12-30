'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSignOut } from '@/lib/identity/client';
import { AuthProgress } from '@/features/auth/AuthProgress';
import { AuthStepFrame } from '@/features/auth/AuthStepFrame';
import { AUTH_LONG_DETAIL_CLASS, AUTH_PRIMARY_BUTTON_CLASS } from '@/features/auth/authStyles';

export const SIGN_IN_COMPLETION_TIMEOUT_MS = 20_000;

/**
 * A browser session the server rejects makes /login and /login/complete hand
 * off to each other forever. Signing out clears it before the one retry.
 */
export function StaleSessionRecovery({
  loginUrl,
  alreadyRetried,
}: {
  loginUrl: string;
  alreadyRetried: boolean;
}) {
  const signOut = useSignOut();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const clear = useCallback(() => {
    setFailed(false);
    setTimedOut(false);
    void signOut({
      byPerson: false,
      redirectUrl: loginUrl,
      redirectWithoutSession: true,
    }).catch(() => setFailed(true));
  }, [loginUrl, signOut]);

  useEffect(() => {
    // Second time through means signing out did not resolve it. Stop, and say
    // so, another lap would just be the same loop with extra steps.
    if (alreadyRetried || started.current) return;
    started.current = true;
    clear();
  }, [alreadyRetried, clear]);

  const stuck = alreadyRetried || failed || timedOut;

  useEffect(() => {
    if (stuck) return;
    const timer = window.setTimeout(() => setTimedOut(true), SIGN_IN_COMPLETION_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [stuck]);

  return (
    <AuthStepFrame
      heading={stuck ? 'We could not finish signing you in' : 'Finishing signing in'}
      detail={
        <p className={stuck ? AUTH_LONG_DETAIL_CLASS : undefined}>
          {failed && !alreadyRetried
            ? 'Your previous session could not be cleared. Check your connection and try again.'
            : timedOut && !alreadyRetried
              ? 'This is taking longer than it should. Go back to sign-in and try again.'
              : stuck
                ? 'Your browser is holding a sign-in this server will not accept. Clearing it did not help, so something else is wrong: clearing cookies for this site and signing in again usually fixes it.'
                : 'Your previous session has expired. Clearing it and returning you to sign-in.'}
        </p>
      }
    >
      {failed && !alreadyRetried ? (
        <button type="button" onClick={clear} className={AUTH_PRIMARY_BUTTON_CLASS}>
          Try again
        </button>
      ) : stuck ? (
        <a href={loginUrl} className={AUTH_PRIMARY_BUTTON_CLASS}>
          Back to sign-in
        </a>
      ) : (
        <AuthProgress label="One moment" />
      )}
    </AuthStepFrame>
  );
}
