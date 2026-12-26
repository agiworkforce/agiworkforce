import { useCallback } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import { SessionNotEndedError } from '@/lib/identity/end-session';
import { logger } from '@shared/lib/logger';

// One notice at a time, each with its own id: a notice whose Retry was pressed is still closing when
// a quick second failure comes, and would take one with the same id with it.
let failedNotice: string | number | null = null;
/** The failure that notice speaks of. Presses that joined one attempt all fail with the same one. */
let toldFailure: unknown = null;

/** For a page that goes away and takes with it what Retry would need. */
export function closeFailedNotice(): void {
  if (failedNotice !== null) toast.dismiss(failedNotice);
  failedNotice = null;
  toldFailure = null;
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

/** The menu that was pressed has closed by now, so without this a slow log out looks like none. */
async function showingProgress(logOut: () => Promise<void>): Promise<void> {
  presses += 1;
  if (presses === 1)
    sayingSo = setTimeout(() => {
      progressNotice = toast.loading(translateUi('common', 'loggingOut', 'Logging you out…'));
    }, SAY_SO_AFTER_MS);
  try {
    await logOut();
  } finally {
    presses -= 1;
    if (presses === 0) {
      clearTimeout(sayingSo);
      if (progressNotice !== null) toast.dismiss(progressNotice);
      progressNotice = null;
    }
  }
}

/** The account menu's log out. */
export function useLogOut(logout: () => Promise<void>): () => Promise<void> {
  return useCallback(async () => {
    await logOutOrOfferAgain(() => showingProgress(() => logout()));
  }, [logout]);
}
