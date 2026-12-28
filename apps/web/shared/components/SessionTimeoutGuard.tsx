'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AccountCover, IdleAccountCover } from '@shared/components/IdleAccountCover';
import { pageIsShown, useSignedOutNotice } from '@shared/components/SignedOutNotice';
import { useNextPage } from '@shared/hooks/useNextPage';
import { loadPageAfterSession, usePageWithoutAccount } from '@shared/hooks/usePageWithoutAccount';
import { useSessionTimeout } from '@shared/hooks/useSessionTimeout';
import { coverAccount, keepCoverUntilNextPage, uncoverAccount } from '@shared/lib/account-cover';
import { authService } from '@shared/services/authentication-manager';
import { useAuthStore } from '@shared/stores/authentication-store';
import { onPageLoggedOut, pageAccountIsHeld } from '@shared/stores/page-account';
import { usedUpSessionId } from '@shared/stores/session-note';
import { hasClerkSessionCookie } from '@/lib/clerk-session';

/**
 * Keeps the account from being read on a page whose session is over, or is only waiting to be: after
 * the inactivity limit, after a log out, and when the session was ended elsewhere.
 */
export function SessionTimeoutGuard() {
  const warnedRef = useRef(false);
  const signedInAs = useAuthStore((state) => state.user?.id ?? null);
  const { signedOutNow, signedIn } = useSignedOutNotice();

  useEffect(() => {
    // The account stays shown for a moment after its session has ended.
    if (signedInAs === null || !hasClerkSessionCookie()) return;
    signedIn();
  }, [signedIn, signedInAs]);

  const { isTimedOut, isLoggedOut, logOutFailed, forceLogout } = useSessionTimeout({
    onWarning: () => {
      if (!pageIsShown() || warnedRef.current) return;
      warnedRef.current = true;
      toast.warning(
        "You'll be signed out soon due to inactivity. Move the mouse to stay signed in.",
        {
          duration: 12_000,
        },
      );
    },
    onSessionExtended: () => {
      warnedRef.current = false;
    },
    onTimeout: (sessionId) => {
      warnedRef.current = false;
      signedOutNow(sessionId);
    },
  });

  const [pageAfterLogOut, setPageAfterLogOut] = useState<string | null>(null);
  useEffect(
    () =>
      onPageLoggedOut((redirectUrl) => setPageAfterLogOut(authService.signedOutPage(redirectUrl))),
    [],
  );
  useNextPage(isTimedOut ? null : pageAfterLogOut);
  const hasLoggedOut = pageAfterLogOut !== null;
  const pageAfterSession = usePageWithoutAccount({ leaving: isTimedOut || hasLoggedOut });

  // Takes over from `AccountCoverScript`, which can have set it before this ran.
  const isCovered = isTimedOut || hasLoggedOut || pageAfterSession !== null;
  const leftHereRef = useRef(false);
  const isLeavingRef = useRef(false);
  useLayoutEffect(() => {
    leftHereRef.current = isLoggedOut || hasLoggedOut;
    isLeavingRef.current = leftHereRef.current || pageAfterSession !== null;
  }, [hasLoggedOut, isLoggedOut, pageAfterSession]);
  useLayoutEffect(() => {
    if (isCovered) {
      coverAccount();
      return () => uncoverAccount({ accountStays: !leftHereRef.current && pageAccountIsHeld() });
    }
    if (usedUpSessionId() === null) uncoverAccount({ accountStays: true });
    return undefined;
  }, [isCovered]);
  useLayoutEffect(
    () => () => {
      if (isLeavingRef.current) keepCoverUntilNextPage(loadPageAfterSession);
    },
    [],
  );

  if (isTimedOut) return <IdleAccountCover failed={logOutFailed} onRetry={forceLogout} />;
  if (hasLoggedOut) return <AccountCover title="Logging you out" />;
  if (pageAfterSession === 'page-for-visitors') return <AccountCover title="You are logged out" />;
  if (pageAfterSession === 'sign-in') {
    return <AccountCover title="You are logged out" reason="Taking you to the sign-in page." />;
  }
  return null;
}
