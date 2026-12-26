import { logger } from '@shared/lib/logger';
import { disableWebPush, holdsWebPushSubscription, resumeWebPush } from './web-push-client';

const RELEASE_LIMIT_MS = 3_000;
const RESUME_LIMIT_MS = 20_000;

// Release and put-back run one after the other, whichever log out asked for them.
let work: Promise<void> = Promise.resolve();
/** This browser took notifications until a log out that has not ended the session. */
let owed = false;
let resuming: AbortController | null = null;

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
export function releaseWebPush(): Promise<void> {
  resuming?.abort();
  return inOrder(
    () =>
      within(RELEASE_LIMIT_MS, async () => {
        try {
          owed = (await holdsWebPushSubscription()) || owed;
        } finally {
          await disableWebPush(RELEASE_LIMIT_MS);
        }
      }),
    'Notifications could not be switched off before the log out:',
  );
}

/** Puts back what a log out released. Only for a session the sign-in service says is alive. */
export function resumeReleasedWebPush(): Promise<void> {
  const resume = new AbortController();
  resuming = resume;
  return inOrder(async () => {
    if (!owed || resume.signal.aborted) return;
    await within(RESUME_LIMIT_MS, () => resumeWebPush(resume.signal), resume);
    if (!resume.signal.aborted) owed = false;
  }, 'Notifications could not be switched on again:');
}

/** The session is over: nothing may be put back any more, and what was put back goes. */
export function endWebPush(): Promise<void> {
  resuming?.abort();
  return inOrder(
    () =>
      within(RELEASE_LIMIT_MS, async () => {
        owed = false;
        if (await holdsWebPushSubscription()) await disableWebPush(RELEASE_LIMIT_MS);
      }),
    'Notifications could not be switched off after the log out:',
  );
}
