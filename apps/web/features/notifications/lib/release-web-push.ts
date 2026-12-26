import { logger } from '@shared/lib/logger';
import { disableWebPush, holdsWebPushSubscription, resumeWebPush } from './web-push-client';

const RELEASE_LIMIT_MS = 3_000;
const RESUME_LIMIT_MS = 20_000;

// Release and put-back run one after the other, whichever log out asked for them.
let work: Promise<void> = Promise.resolve();
/** Swept with everything else of an account once its session is over (`agi.`). */
const OWED_STORAGE_KEY = 'agi.web-push.owed';
let resuming: AbortController | null = null;

/**
 * The session whose notifications this browser took until a log out that has not ended it. Kept
 * beyond the page, because reloading is what people do after a log out that failed.
 */
export function notificationsOwedTo(): string | null {
  try {
    return window.localStorage.getItem(OWED_STORAGE_KEY);
  } catch {
    return null;
  }
}

function noteOwed(sessionId: string | null): void {
  try {
    if (sessionId === null) window.localStorage.removeItem(OWED_STORAGE_KEY);
    else window.localStorage.setItem(OWED_STORAGE_KEY, sessionId);
  } catch {
    logger.debug('Could not remember that notifications are owed');
  }
}

/** A step that never settles must not keep the next one, or the log out, waiting for ever. */
async function within(
  limitMs: number,
  step: () => Promise<void>,
  stop: AbortController = new AbortController(),
): Promise<void> {
  const timer = setTimeout(() => stop.abort(), limitMs);
  const stopped = new Promise<void>((resolve) => {
    if (stop.signal.aborted) resolve();
    stop.signal.addEventListener('abort', () => resolve(), { once: true });
  });
  try {
    await Promise.race([step(), stopped]);
  } finally {
    clearTimeout(timer);
  }
}

function inOrder(step: () => Promise<void>, failure: string): Promise<void> {
  work = work.then(step).catch((error: unknown) => logger.error(failure, error));
  return work;
}

/**
 * Takes this browser off the account's notifications before a log out, while the session cookie can
 * still name the account: a kept registration delivers them to whoever uses this browser next. Never
 * holds the log out up.
 */
export function releaseWebPush(sessionId: string | null): Promise<void> {
  resuming?.abort();
  return inOrder(
    () =>
      within(RELEASE_LIMIT_MS, async () => {
        try {
          if (await holdsWebPushSubscription()) noteOwed(sessionId);
        } finally {
          await disableWebPush(RELEASE_LIMIT_MS);
        }
      }),
    'Notifications could not be switched off before the log out:',
  );
}

/**
 * Puts back what a log out released, for a session the sign-in service says is alive. It stays owed
 * when our server cannot take it now.
 */
export function resumeReleasedWebPush(sessionId: string): Promise<void> {
  const resume = new AbortController();
  resuming = resume;
  return inOrder(async () => {
    if (notificationsOwedTo() !== sessionId || resume.signal.aborted) return;
    await within(
      RESUME_LIMIT_MS,
      async () => {
        if (await resumeWebPush(resume.signal)) noteOwed(null);
      },
      resume,
    );
  }, 'Notifications could not be switched on again:');
}

/** Somebody else is signed in by now, and has notifications of their own. */
export function forgetOwedWebPush(): void {
  noteOwed(null);
}

/** The session is over: nothing may be put back any more, and what was put back goes. */
export function endWebPush(): Promise<void> {
  resuming?.abort();
  return inOrder(
    () =>
      within(RELEASE_LIMIT_MS, async () => {
        noteOwed(null);
        if (await holdsWebPushSubscription()) await disableWebPush(RELEASE_LIMIT_MS);
      }),
    'Notifications could not be switched off after the log out:',
  );
}
