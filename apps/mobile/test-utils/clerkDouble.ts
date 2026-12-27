/**
 * Gives a hand-written Clerk object the parts a log out uses, with a sign-in service that ends the
 * sessions it is asked to end. `signOutSessionLifetime.test.ts` runs the installed SDK instead; this
 * is for screens that only need a log out to work, or to fail.
 */
interface ClerkDouble {
  session: { id: string } | null;
  client: { signedInSessions: { id: string }[] };
}

export function withSignInService(clerk: ClerkDouble) {
  const ended: string[] = [];
  const service = { ended, reachable: true, onRequest: (_path: string) => undefined as unknown };
  const listed = () =>
    clerk.client.signedInSessions
      .filter(({ id }) => !ended.includes(id))
      .map(({ id }) => ({ id, status: 'active' }));
  Object.assign(clerk, {
    getFapiClient: () => ({
      request: async ({ path }: { path: string }) => {
        service.onRequest(path);
        if (!service.reachable) throw new TypeError('Network request failed');
        const sessionId = /^\/client\/sessions\/([^/]+)\/remove$/.exec(path)?.[1];
        if (sessionId) ended.push(sessionId);
        const client = { sessions: listed() };
        return {
          ok: true,
          payload: sessionId ? { response: {}, client } : { response: client, client: null },
        };
      },
    }),
    updateClient: () => {
      const { signedInSessions } = clerk.client;
      if (!signedInSessions.some(({ id }) => id === clerk.session?.id)) clerk.session = null;
    },
  });
  Object.defineProperty(clerk.client, 'fromJSON', {
    configurable: true,
    enumerable: false,
    value: ({ sessions = [] }: { sessions?: { id: string }[] }) => {
      clerk.client.signedInSessions = clerk.client.signedInSessions.filter(({ id }) =>
        sessions.some((entry) => entry.id === id),
      );
    },
  });
  Object.defineProperty(clerk.client, '__internal_toSnapshot', {
    configurable: true,
    enumerable: false,
    value: () => ({ sessions: clerk.client.signedInSessions.map(({ id }) => ({ id })) }),
  });
  return service;
}
