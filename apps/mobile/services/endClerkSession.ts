const END_LIMIT_MS = 8_000;
const CHECK_LIMIT_MS = 4_000;

/** The client `@clerk/expo` starts with when it is offline and kept no copy: it says nothing about who is signed in. */
const PLACEHOLDER_CLIENT_ID = 'client_DUMMY_ID';

interface SessionEntry {
  id: string;
  status?: string;
}

interface ServiceAnswer {
  ok: boolean;
  payload?: unknown;
}

/**
 * What a log out uses of the Clerk SDK. `getFapiClient`, `updateClient` and `fromJSON` are not in
 * its public types; `signOutSessionLifetime.test.ts` runs them on the installed version.
 */
export interface SessionEndingClerk {
  loaded?: boolean;
  session?: { id: string } | null;
  client?: {
    id?: string;
    signedInSessions: readonly { id: string }[];
    fromJSON?: (json: ClientJson) => unknown;
    __internal_toSnapshot?: () => ClientJson;
  } | null;
  getFapiClient?: () => {
    request: (
      init: { method: string; path: string; signal: AbortSignal },
      options?: { fetchMaxTries: number },
    ) => Promise<ServiceAnswer>;
  };
  updateClient?(client: unknown): void;
  setActive(params: { session: string | null }): Promise<unknown>;
}

/** The device's sessions as the sign-in service lists them. */
export interface ClientJson {
  sessions?: SessionEntry[];
  last_active_session_id?: string | null;
}

/**
 * `alive`: the sign-in service says so. `unasked`: the SDK has not loaded, so nothing was sent.
 * `unknown`: nobody could say, so the session may be over by now.
 */
export class SessionNotEndedError extends Error {
  constructor(readonly session: 'alive' | 'unasked' | 'unknown') {
    super('The session could not be ended.');
    this.name = 'SessionNotEndedError';
  }
}

export type SessionState =
  { is: 'over'; client: ClientJson | null } | { is: 'alive' } | { is: 'unknown' };

export function isClerkLoaded(clerk: Pick<SessionEndingClerk, 'client' | 'loaded'>): boolean {
  return (
    clerk.loaded !== false && Boolean(clerk.client) && clerk.client?.id !== PLACEHOLDER_CLIENT_ID
  );
}

export function clerkSessionIds(clerk: SessionEndingClerk): string[] {
  const ids = new Set(clerk.client?.signedInSessions.map(({ id }) => id));
  if (clerk.session) ids.add(clerk.session.id);
  return [...ids];
}

/**
 * One request to the sign-in service that is given up, and dropped, after `limitMs`. The SDK is not
 * told the answer: a late one would put back the sessions as they were when it was written, without
 * an account that signed in since.
 */
async function askService(
  clerk: SessionEndingClerk,
  method: 'GET' | 'POST',
  path: string,
  limitMs: number,
): Promise<ServiceAnswer | null> {
  if (!clerk.getFapiClient) return null;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, limitMs);
  });
  const answer = clerk
    .getFapiClient()
    .request({ method, path, signal: controller.signal }, { fetchMaxTries: 1 })
    .catch(() => null);
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function listsAny(client: ClientJson | null, sessionIds: readonly string[]): boolean {
  return (client?.sessions ?? []).some(
    ({ id, status }) => sessionIds.includes(id) && (status === 'active' || status === 'pending'),
  );
}

/** Asks the sign-in service whether these sessions are over. Changes nothing. */
export async function readSessionState(
  clerk: SessionEndingClerk,
  sessionIds: readonly string[],
): Promise<SessionState> {
  const answer = await askService(clerk, 'GET', '/client', CHECK_LIMIT_MS);
  if (!answer?.ok || !isRecord(answer.payload) || !('response' in answer.payload)) {
    return { is: 'unknown' };
  }
  const client = answer.payload.response as ClientJson | null;
  return listsAny(client, sessionIds) ? { is: 'alive' } : { is: 'over', client };
}

/**
 * Ends these sessions at the sign-in service, and no other. It resolves once they are over and
 * rejects with `SessionNotEndedError` when they are not or nobody can say; either way the SDK still
 * shows them until `forgetClerkSessions`.
 *
 * `clerk.signOut` cannot be used: it drops the session it shows before it asks, keeps it dropped
 * when the request fails, and for the last session reports a lost request as done and throws away
 * the token of the phone, with which the session could still be ended (`signOutInstalledSdk.test.ts`).
 */
export async function endClerkSessions(
  clerk: SessionEndingClerk,
  sessionIds: readonly string[],
): Promise<ClientJson | null> {
  if (!isClerkLoaded(clerk)) throw new SessionNotEndedError('unasked');
  if (sessionIds.length === 0) return null;
  let client: ClientJson | null = null;
  for (const id of sessionIds) {
    const path = `/client/sessions/${encodeURIComponent(id)}/remove`;
    const answer = await askService(clerk, 'POST', path, END_LIMIT_MS);
    client =
      answer?.ok && isRecord(answer.payload) && isRecord(answer.payload.client)
        ? (answer.payload.client as ClientJson)
        : null;
    if (!answer) break;
  }
  if (client && !listsAny(client, sessionIds)) return client;
  const state = await readSessionState(clerk, sessionIds);
  if (state.is === 'over') return state.client;
  throw new SessionNotEndedError(state.is);
}

/**
 * Lets the SDK, and the copy it keeps for a start without a connection, forget sessions that are
 * over. `client` is what the sign-in service listed; without it they are taken out of the list the
 * SDK holds, and every other session stays.
 */
export async function forgetClerkSessions(
  clerk: SessionEndingClerk,
  client: ClientJson | null,
  sessionIds: readonly string[],
): Promise<void> {
  const held = clerk.client;
  const shown = clerk.session?.id;
  const shownStays = shown !== undefined && !sessionIds.includes(shown);
  if (held?.fromJSON && clerk.updateClient) {
    // A list written before the account on screen signed in must not take that account away.
    const known = client?.sessions && !(shownStays && !listsAny(client, [shown])) ? client : null;
    const next = known ?? held.__internal_toSnapshot?.();
    if (next) {
      const lastActive = next.last_active_session_id;
      const left = lastActive && sessionIds.includes(lastActive);
      held.fromJSON({
        ...next,
        sessions: (next.sessions ?? []).filter(({ id }) => !sessionIds.includes(id)),
        // The SDK keeps the token of this session in the keychain, and without a connection hands it
        // out for whoever is on screen. The list was written before that account was opened.
        last_active_session_id: shownStays ? shown : left ? null : lastActive,
      });
      clerk.updateClient(held);
    }
  }
  if (clerk.session && sessionIds.includes(clerk.session.id)) {
    await clerk.setActive({ session: null });
  }
}
