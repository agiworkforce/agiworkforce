import { logger } from '@shared/lib/logger';

const RELEASE_LIMIT_MS = 3_000;

/**
 * Takes this browser off the account's notifications before a log out, while the session cookie can
 * still name the account: a kept registration delivers them to whoever uses this browser next. Never
 * holds the log out up. Returns what puts the registration back when the session did not end.
 */
export async function releaseWebPush(): Promise<() => Promise<void>> {
  let held = false;
  const releasing = (async () => {
    const push = await import('./web-push-client');
    try {
      held = await push.holdsWebPushSubscription();
    } finally {
      await push.disableWebPush();
    }
  })().catch((error: unknown) => {
    logger.error('Notifications could not be switched off before the log out:', error);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    releasing,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, RELEASE_LIMIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return async () => {
    await releasing;
    if (!held) return;
    try {
      await (await import('./web-push-client')).resumeWebPush();
    } catch (error) {
      logger.error('Notifications could not be switched on again:', error);
    }
  };
}
