'use client';

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { hasClerkSessionCookie } from '@/lib/clerk-session';
import { endedSessionNotice } from '@shared/lib/ended-session-notice';
import { keptUnsentWorkSentence } from '@shared/lib/kept-unsent-work-sentence';

const SIGNED_OUT_NOTICE = 'Signed out due to inactivity.';
const SIGNED_OUT_NOTICE_ID = 'signed-out-inactivity';

// Sign-out sweeps this app's own storage, and `agi.notice.*` is the namespace it keeps. The page is
// often loaded anew on the way out, which takes the toast with it, so the reason is kept here and
// shown by every page that loads after it, until the person closes it or somebody signs in.
const waitingNotice = endedSessionNotice('agi.notice.signed-out-inactivity');
const SIGNED_OUT_NOTICE_FRESH_MS = 12 * 60 * 60 * 1000;

// Tab visibility, not recent input: this runs because nobody has used the page for the whole limit,
// so asking whether the person is typing would silence exactly the messages meant for them.
export function pageIsShown(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'visible';
}

// A reason older than the window belongs to some earlier sign-out and is dropped, not shown.
function signOutAwaitingNotice(): boolean {
  const stamp = Number(waitingNotice.read());
  if (!Number.isFinite(stamp) || stamp <= 0) return false;
  const fresh = Date.now() - stamp < SIGNED_OUT_NOTICE_FRESH_MS;
  if (!fresh) waitingNotice.forget();
  return fresh;
}

let stopWatching: (() => void) | null = null;

function closeNotice(): void {
  stopWatching?.();
  stopWatching = null;
  toast.dismiss(SIGNED_OUT_NOTICE_ID);
}

/** The message outlasts the page that raised it, so the watch over it does too. */
function announceSignOut(): void {
  toast.info([SIGNED_OUT_NOTICE, keptUnsentWorkSentence()].filter(Boolean).join(' '), {
    id: SIGNED_OUT_NOTICE_ID,
    // Nobody was there when it happened, so it waits for them.
    duration: Infinity,
    onDismiss: waitingNotice.forget,
  });
  stopWatching?.();
  stopWatching = waitingNotice.watch(closeNotice);
}

/** A page that loads, or a tab that is shown, after a sign-out for inactivity says why. */
export function useSignedOutNotice(): {
  signedOutNow: (sessionId: string | null) => void;
  signedIn: () => void;
} {
  const announcedRef = useRef(false);

  useEffect(() => {
    const showWaitingNotice = () => {
      // Asked first: a page that opens with somebody signed in forgets the reason of the one before.
      const isWaiting = signOutAwaitingNotice();
      if (announcedRef.current || !isWaiting || !pageIsShown() || hasClerkSessionCookie()) return;
      announcedRef.current = true;
      announceSignOut();
    };
    // After the effects of the page, among them the one that starts listening for messages.
    const timer = setTimeout(showWaitingNotice, 0);
    document.addEventListener('visibilitychange', showWaitingNotice);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', showWaitingNotice);
    };
  }, []);

  const signedOutNow = useCallback((sessionId: string | null) => {
    waitingNotice.keep(String(Date.now()), sessionId);
    announcedRef.current = pageIsShown();
    if (announcedRef.current) announceSignOut();
  }, []);
  const signedIn = useCallback(() => {
    announcedRef.current = false;
    waitingNotice.forget();
    closeNotice();
  }, []);
  return { signedOutNow, signedIn };
}

/** For the pages a sign-out leads to, where `SessionTimeoutGuard` is not mounted. */
export function SignedOutNotice(): null {
  useSignedOutNotice();
  return null;
}
