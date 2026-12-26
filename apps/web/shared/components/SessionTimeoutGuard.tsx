'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import { clerkSessionEnded } from '@/lib/clerk-session';
import { logOutFailedMessage } from '@shared/hooks/useLogOut';
import { useSessionTimeout } from '@shared/hooks/useSessionTimeout';
import { keptUnsentWorkSentence } from '@shared/lib/kept-unsent-work-sentence';

const SIGNED_OUT_NOTICE = 'Signed out due to inactivity.';
const SIGNED_OUT_NOTICE_ID = 'signed-out-inactivity';
const SIGN_OUT_FAILED_NOTICE_ID = 'sign-out-inactivity-failed';

// Sign-out sweeps this app's own storage, and `agi.notice.*` is the namespace it keeps. Provider
// sign-out may also reload the page, which would take the toast with it, so the reason is kept here
// until the next page shows it. A page that stays put forgets it once the toast has had its time.
const SIGNED_OUT_NOTICE_KEY = 'agi.notice.signed-out-inactivity';
const SIGNED_OUT_NOTICE_FRESH_MS = 12 * 60 * 60 * 1000;
const SIGNED_OUT_NOTICE_SHOWN_MS = 15_000;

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
function signOutAwaitingNotice(consume: boolean): boolean {
  try {
    const stamp = Number(window.sessionStorage.getItem(SIGNED_OUT_NOTICE_KEY));
    if (!Number.isFinite(stamp) || stamp <= 0) return false;
    const fresh = Date.now() - stamp < SIGNED_OUT_NOTICE_FRESH_MS;
    if (consume || !fresh) window.sessionStorage.removeItem(SIGNED_OUT_NOTICE_KEY);
    return fresh;
  } catch {
    return false;
  }
}

function announceSignOut(): void {
  toast.info([SIGNED_OUT_NOTICE, keptUnsentWorkSentence()].filter(Boolean).join(' '), {
    id: SIGNED_OUT_NOTICE_ID,
  });
}

export function SessionTimeoutGuard() {
  const warnedRef = useRef(false);
  const endingRef = useRef(false);

  // A page that loads, or a tab that is shown, after a sign-out for inactivity says why.
  useEffect(() => {
    const showWaitingNotice = () => {
      if (!pageIsShown() || endingRef.current || !signOutAwaitingNotice(true)) return;
      // The reason is kept when the sign-out starts, and a page can load before it has ended.
      if (clerkSessionEnded()) announceSignOut();
    };
    showWaitingNotice();
    document.addEventListener('visibilitychange', showWaitingNotice);
    return () => document.removeEventListener('visibilitychange', showWaitingNotice);
  }, []);

  useSessionTimeout({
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
      endingRef.current = true;
      rememberSignOut();
    },
    onSignedOut: () => {
      endingRef.current = false;
      toast.dismiss(SIGN_OUT_FAILED_NOTICE_ID);
      if (pageIsShown()) {
        announceSignOut();
        window.setTimeout(forgetSignOut, SIGNED_OUT_NOTICE_SHOWN_MS);
      }
    },
    onSignOutFailed: (retry) => {
      endingRef.current = false;
      forgetSignOut();
      toast.error(logOutFailedMessage(), {
        id: SIGN_OUT_FAILED_NOTICE_ID,
        duration: Infinity,
        action: { label: translateUi('common', 'retry', 'Retry'), onClick: retry },
      });
    },
  });

  return null;
}
