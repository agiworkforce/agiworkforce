import type { getClerkInstance } from '@clerk/expo';

type ClerkClient = Pick<ReturnType<typeof getClerkInstance>, 'client' | 'loaded' | 'signOut'>;

export class SessionNotEndedError extends Error {
  constructor() {
    super('The session could not be ended.');
    this.name = 'SessionNotEndedError';
  }
}

export function isClerkLoaded(clerk: Pick<ClerkClient, 'client' | 'loaded'>): boolean {
  return clerk.loaded !== false && Boolean(clerk.client);
}

/**
 * Ends one session, or every session on this device without an id. The SDK finishes the sign-out of
 * the last session as usual when its request never arrived, so whether it ended is read from the
 * sessions the SDK still holds. An SDK that has not loaded holds none and sends nothing, whatever
 * session the phone has stored.
 */
export async function endClerkSession(clerk: ClerkClient, sessionId?: string): Promise<void> {
  if (!isClerkLoaded(clerk)) throw new SessionNotEndedError();
  await (sessionId === undefined ? clerk.signOut() : clerk.signOut({ sessionId }));
  const alive = clerk.client?.signedInSessions ?? [];
  if (sessionId === undefined ? alive.length > 0 : alive.some(({ id }) => id === sessionId)) {
    throw new SessionNotEndedError();
  }
}
