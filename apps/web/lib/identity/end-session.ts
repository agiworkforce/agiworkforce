/** The part of the identity SDK a sign-out needs, on the hook's client and on `window.Clerk`. */
export interface SessionEndingClient {
  client?: { signedInSessions?: readonly { id: string }[] } | null;
  signOut: (
    onEnded: () => Promise<void>,
    options?: { sessionId?: string; redirectUrl?: string },
  ) => Promise<void>;
  redirectWithAuth: (to: string) => Promise<unknown>;
  buildAfterSignOutUrl: () => string;
}

export interface EndSessionOptions {
  sessionId?: string;
  redirectUrl?: string;
  /** What to do once the session has ended, instead of going to `redirectUrl`. */
  onEnded?: () => void;
}

/**
 * Ends the session, then moves the page. The SDK carries on with a sign-out whose request never
 * arrived, and moves the page before it resolves, so whether the session really ended is read
 * between the two, in the callback the SDK runs instead of its own move. For a session that is not
 * the active one the SDK runs no callback, so it is read once more at the end.
 */
export async function endSession(
  clerk: SessionEndingClient,
  { onEnded, ...options }: EndSessionOptions = {},
): Promise<void> {
  const { sessionId, redirectUrl } = options;
  const requireEnded = (): void => {
    const alive = clerk.client?.signedInSessions ?? [];
    if (sessionId === undefined ? alive.length > 0 : alive.some(({ id }) => id === sessionId))
      throw new Error('The session could not be ended.');
  };
  await clerk.signOut(async () => {
    requireEnded();
    if (onEnded) onEnded();
    else await clerk.redirectWithAuth(redirectUrl ?? clerk.buildAfterSignOutUrl());
  }, options);
  requireEnded();
}
