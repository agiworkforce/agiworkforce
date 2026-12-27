'use client';

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { hasClerkSessionCookie } from '@/lib/clerk-session';
import { keptUnsentWorkSentence } from '@shared/lib/kept-unsent-work-sentence';

const SIGNED_OUT_NOTICE = 'Signed out due to inactivity.';
const SIGNED_OUT_NOTICE_ID = 'signed-out-inactivity';

// Sign-out sweeps this app's own storage, and `agi.notice.*` is the namespace it keeps. The page is
// often loaded anew on the way out, which takes the toast with it, so the reason is kept here and
// shown by every page that loads after it, until the person closes it or signs in again.
const SIGNED_OUT_NOTICE_KEY = 'agi.notice.signed-out-inactivity';
const SIGNED_OUT_NOTICE_FRESH_MS = 12 * 60 * 60 * 1000;

// Tab visibility, not recent input: this runs because nobody has used the page for the whole limit,
// so asking whether the person is typing would silence exactly the messages meant for them.
export function pageIsShown(): boolean {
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

/** A page that loads, or a tab that is shown, after a sign-out for inactivity says why. */
export function useSignedOutNotice(): { signedOutNow: () => void; signedIn: () => void } {
  const announcedRef = useRef(false);

  useEffect(() => {
    const showWaitingNotice = () => {
      if (announcedRef.current || !pageIsShown() || hasClerkSessionCookie()) return;
      if (!signOutAwaitingNotice()) return;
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

  const signedOutNow = useCallback(() => {
    rememberSignOut();
    announcedRef.current = pageIsShown();
    if (announcedRef.current) announceSignOut();
  }, []);
  const signedIn = useCallback(() => {
    announcedRef.current = false;
    forgetSignOut();
    toast.dismiss(SIGNED_OUT_NOTICE_ID);
  }, []);
  return { signedOutNow, signedIn };
}

/** For the pages a sign-out leads to, where `SessionTimeoutGuard` is not mounted. */
export function SignedOutNotice(): null {
  useSignedOutNotice();
  return null;
}
