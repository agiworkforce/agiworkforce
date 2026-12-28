import { useCallback } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import {
  clerkSessionId,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';
import { SessionNotEndedError } from '@/lib/identity/end-session';
import { logger } from '@shared/lib/logger';
import { onPageLoggedOut } from '@shared/stores/page-account';

// One notice at a time, each with its own id: a notice whose Retry was pressed is still closing when
// a quick second failure comes, and would take one with the same id with it.
let failedNotice: string | number | null = null;
/** The failure that notice speaks of. Presses that joined one attempt all fail with the same one. */
let toldFailure: unknown = null;
let stopWatchingSession: (() => void) | null = null;

/** For a page that goes away and takes with it what Retry would need. */
export function closeFailedNotice(): void {
  if (failedNotice !== null) toast.dismiss(failedNotice);
  failedNotice = null;
  toldFailure = null;
  stopWatchingSession?.();
  stopWatchingSession = null;
}

/**
 * Another tab can end the session this notice speaks of, or sign somebody else in, whom Retry would
 * then log out.
 */
function closeFailedNoticeWithItsSession(): void {
  const failedFor = clerkSessionId();
  stopWatchingSession = subscribeToClerkSessionChange(() => {
    const held = clerkSessionId();
    const isAnother = failedFor !== null && held !== null && held !== failedFor;
    if (isAnother || !hasClerkSessionCookie()) closeFailedNotice();
  });
}

export function logOutFailedMessage(): string {
  return translateUi(
    'common',
    'logOutFailed',
    'We could not log you out. Check your connection and try again.',
  );
}

/**
 * Runs a log out, and when it leaves the person signed in says so and offers it again. True once
 * the session is over.
 */
export async function logOutOrOfferAgain(logOut: () => Promise<void>): Promise<boolean> {
  closeFailedNotice();
  try {
    await logOut();
    // Another attempt can have failed since this one began.
    closeFailedNotice();
    return true;
  } catch (error) {
    if (failedNotice !== null && toldFailure === error) return false;
    logger.error('Logging out did not end the session:', error);
    closeFailedNotice();
    failedNotice = toast.error(logOutFailedMessage(), {
      duration: Infinity,
      action: {
        label: translateUi('common', 'retry', 'Retry'),
        onClick: () => void logOutOrOfferAgain(logOut),
      },
    });
    toldFailure = error;
    closeFailedNoticeWithItsSession();
    if (error instanceof SessionNotEndedError)
      void error.laterAnswer.then((late) => {
        if (late === 'ended' || late === 'taken-over') closeFailedNotice();
      });
    return false;
  }
}

const SAY_SO_AFTER_MS = 1_000;
let presses = 0;
let sayingSo: ReturnType<typeof setTimeout> | undefined;
let progressNotice: string | number | null = null;

function closeProgressNotice(): void {
  clearTimeout(sayingSo);
  sayingSo = undefined;
  if (progressNotice !== null) toast.dismiss(progressNotice);
  progressNotice = null;
}

// From here the page says so itself until the next one is there, which can have the same address.
onPageLoggedOut(closeProgressNotice);

/**
 * The menu that was pressed has closed by now, so without this a slow log out looks like none. It
 * counts from the press, whatever has to be known before the session may end. Returns what to call
 * when the press has been dealt with.
 */
export function showLogOutProgress(): () => void {
  presses += 1;
  if (presses === 1 && progressNotice === null) {
    clearTimeout(sayingSo);
    sayingSo = setTimeout(() => {
      progressNotice = toast.loading(translateUi('common', 'loggingOut', 'Logging you out…'));
    }, SAY_SO_AFTER_MS);
  }
  return () => {
    presses -= 1;
    if (presses === 0) closeProgressNotice();
  };
}

async function showingProgress(logOut: () => Promise<void>): Promise<void> {
  const done = showLogOutProgress();
  try {
    await logOut();
  } finally {
    done();
  }
}

/** The account menu's log out. */
export function useLogOut(logout: () => Promise<void>): () => Promise<void> {
  return useCallback(async () => {
    await logOutOrOfferAgain(() => showingProgress(() => logout()));
  }, [logout]);
}
