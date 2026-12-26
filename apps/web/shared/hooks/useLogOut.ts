import { useCallback } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import { SessionNotEndedError } from '@/lib/identity/end-session';
import { logger } from '@shared/lib/logger';

// One notice at a time, each with its own id: a notice whose Retry was pressed is still closing when
// a quick second failure comes, and would take one with the same id with it.
let failedNotice: string | number | null = null;

/** For a page that goes away and takes with it what Retry would need. */
export function closeFailedNotice(): void {
  if (failedNotice !== null) toast.dismiss(failedNotice);
  failedNotice = null;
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
    return true;
  } catch (error) {
    logger.error('Logging out did not end the session:', error);
    closeFailedNotice();
    failedNotice = toast.error(logOutFailedMessage(), {
      duration: Infinity,
      action: {
        label: translateUi('common', 'retry', 'Retry'),
        onClick: () => void logOutOrOfferAgain(logOut),
      },
    });
    if (error instanceof SessionNotEndedError) void error.endedAfterAll?.then(closeFailedNotice);
    return false;
  }
}

/** The account menu's log out. */
export function useLogOut(logout: () => Promise<void>): () => Promise<void> {
  return useCallback(async () => {
    await logOutOrOfferAgain(() => logout());
  }, [logout]);
}
