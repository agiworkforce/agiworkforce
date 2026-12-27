'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { toast } from 'sonner';
import { IdleAccountCover } from '@shared/components/IdleAccountCover';
import { useSessionTimeout } from '@shared/hooks/useSessionTimeout';
import { coverAccount, uncoverAccount } from '@shared/lib/account-cover';
import { useAuthStore } from '@shared/stores/authentication-store';
import { usedUpSessionId } from '@shared/stores/session-note';
import { hasClerkSessionCookie } from '@/lib/clerk-session';
import { keptUnsentWorkSentence } from '@shared/lib/kept-unsent-work-sentence';

const SIGNED_OUT_NOTICE = 'Signed out due to inactivity.';
const SIGNED_OUT_NOTICE_ID = 'signed-out-inactivity';

// Sign-out sweeps this app's own storage, and `agi.notice.*` is the namespace it keeps. Provider
// sign-out may also reload the page, which would take the toast with it, so the reason is kept here
// and shown by every page that loads after it, until the person closes it or signs in again.
const SIGNED_OUT_NOTICE_KEY = 'agi.notice.signed-out-inactivity';
const SIGNED_OUT_NOTICE_FRESH_MS = 12 * 60 * 60 * 1000;

// Tab visibility, not recent input: this runs because nobody has used the page for the whole limit,
// so asking whether the person is typing would silence exactly the messages meant for them.
function pageIsShown(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'visible';
}

function rememberSignOut(): void {
  try {
    window.sessionStorage.setItem(SIGNED_OUT_NOTICE_KEY, String(Date.now()));
  } catch {
    // Without storage the reason is still shown when the page is in view.
  }
}

function forgetSignOut(): void {
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_NOTICE_KEY);
  } catch {
    // Nothing was kept.
  }
}

// A reason older than the window belongs to some earlier sign-out and is dropped, not shown.
function signOutAwaitingNotice(): boolean {
  try {
    const stamp = Number(window.sessionStorage.getItem(SIGNED_OUT_NOTICE_KEY));
    if (!Number.isFinite(stamp) || stamp <= 0) return false;
    const fresh = Date.now() - stamp < SIGNED_OUT_NOTICE_FRESH_MS;
    if (!fresh) window.sessionStorage.removeItem(SIGNED_OUT_NOTICE_KEY);
    return fresh;
  } catch {
    return false;
  }
}

function announceSignOut(): void {
  toast.info([SIGNED_OUT_NOTICE, keptUnsentWorkSentence()].filter(Boolean).join(' '), {
    id: SIGNED_OUT_NOTICE_ID,
    // Nobody was there when it happened, so it waits for them.
    duration: Infinity,
    onDismiss: forgetSignOut,
  });
}

export function SessionTimeoutGuard() {
  const warnedRef = useRef(false);
  const announcedRef = useRef(false);
  const signedInAs = useAuthStore((state) => state.user?.id ?? null);

  // A page that loads, or a tab that is shown, after a sign-out for inactivity says why.
  useEffect(() => {
    const showWaitingNotice = () => {
      if (announcedRef.current || !pageIsShown() || hasClerkSessionCookie()) return;
      if (!signOutAwaitingNotice()) return;
      announcedRef.current = true;
      announceSignOut();
    };
    showWaitingNotice();
    document.addEventListener('visibilitychange', showWaitingNotice);
    return () => document.removeEventListener('visibilitychange', showWaitingNotice);
  }, []);

  useEffect(() => {
    // The account stays shown for a moment after its session has ended.
    if (signedInAs === null || !hasClerkSessionCookie()) return;
    announcedRef.current = false;
    forgetSignOut();
    toast.dismiss(SIGNED_OUT_NOTICE_ID);
  }, [signedInAs]);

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
    onTimeout: () => {
      warnedRef.current = false;
      rememberSignOut();
      announcedRef.current = pageIsShown();
      if (announcedRef.current) announceSignOut();
    },
  });

  // Takes over from `AccountCoverScript`, which can have set it before this ran.
  const isLoggedOutRef = useRef(false);
  useLayoutEffect(() => {
    isLoggedOutRef.current = isLoggedOut;
  }, [isLoggedOut]);
  useLayoutEffect(() => {
    if (isTimedOut) {
      coverAccount();
      return () => uncoverAccount({ accountStays: !isLoggedOutRef.current });
    }
    if (usedUpSessionId() === null) uncoverAccount({ accountStays: true });
    return undefined;
  }, [isTimedOut]);

  if (!isTimedOut) return null;
  return <IdleAccountCover failed={logOutFailed} onRetry={forceLogout} />;
}
