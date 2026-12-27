import 'server-only';

import { isIdentityRequestRejected, type IdentityProvider } from '@agiworkforce/identity';

import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { SESSION_STATUS_ACTIVE } from '@/lib/server/session-status';

/**
 * A session token stays valid for a short while after its session has ended, and
 * the ordinary check reads only the token. A route that hands out a longer-lived
 * credential asks the provider, uncached and immediately before it writes: with
 * the token alone, a session somebody just signed out could still leave a new
 * sign-in behind.
 */
export async function requireLiveSession(
  identity: Pick<IdentityProvider, 'getSession'>,
  caller: { subject: string | null; sessionId: string | null } | undefined,
): Promise<void> {
  if (!caller?.subject || !caller.sessionId) throw signedOut();

  let session: Awaited<ReturnType<IdentityProvider['getSession']>>;
  try {
    session = await identity.getSession(caller.sessionId);
  } catch (error) {
    if (isIdentityRequestRejected(error) && error.absent) throw signedOut();
    logger.warn({ error }, '[live-session] session could not be read; no credential issued');
    throw createError
      .serviceUnavailable('Your sign-in could not be checked just now. Try again in a moment.')
      .asUserSafe();
  }
  if (
    session?.id !== caller.sessionId ||
    session.userId !== caller.subject ||
    session.status !== SESSION_STATUS_ACTIVE
  ) {
    throw signedOut();
  }
}

function signedOut() {
  return createError
    .unauthorized('This session was signed out. Sign in again to continue.')
    .asUserSafe();
}
