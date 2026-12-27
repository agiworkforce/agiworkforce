import {
  clerkSessionId,
  hasClerkSessionCookie,
  hasUsableClerkSessionToken,
} from '@/lib/clerk-session';

interface IdentitySession {
  id?: string;
  getToken: (options?: { skipCache?: boolean }) => Promise<string | null>;
}

type IdentityBrowserClient = {
  loaded?: boolean;
  session: IdentitySession | null;
  client?: {
    signedInSessions: readonly IdentitySession[];
    reload: () => Promise<unknown>;
  } | null;
} | null;

export const IDENTITY_CLIENT_READY_TIMEOUT_MS = 2_000;
const IDENTITY_CLIENT_POLL_INTERVAL_MS = 25;

let browserClient: IdentityBrowserClient = null;
let readinessPromise: Promise<IdentityBrowserClient> | null = null;

function readBrowserClient(): IdentityBrowserClient {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as Record<string, unknown>)['Clerk'];
  return candidate && typeof candidate === 'object' ? (candidate as IdentityBrowserClient) : null;
}

function waitForBrowserClient(): Promise<IdentityBrowserClient> {
  if (browserClient) return Promise.resolve(browserClient);
  if (readinessPromise) return readinessPromise;

  readinessPromise = (async () => {
    try {
      await import('@clerk/nextjs');
    } catch {
      return null;
    }

    const startedAt = Date.now();
    return new Promise<IdentityBrowserClient>((resolve) => {
      const check = () => {
        const candidate = readBrowserClient();
        if (candidate?.session || candidate?.loaded === true) {
          browserClient = candidate;
          resolve(candidate);
          return;
        }
        if (Date.now() - startedAt >= IDENTITY_CLIENT_READY_TIMEOUT_MS) {
          resolve(null);
          return;
        }
        setTimeout(check, IDENTITY_CLIENT_POLL_INTERVAL_MS);
      };
      check();
    });
  })().finally(() => {
    readinessPromise = null;
  });

  return readinessPromise;
}

export async function getIdentityToken(): Promise<string | null> {
  try {
    const client = await waitForBrowserClient();
    return (await client?.session?.getToken()) ?? null;
  } catch {
    return null;
  }
}

/** Whether the browser identity client loaded at all, as opposed to loading signed out. */
export async function identityClientReady(): Promise<boolean> {
  return (await waitForBrowserClient().catch(() => null)) !== null;
}

/** `unknown` when the sign-in service could not be asked, so the session may well be alive. */
export type SessionRenewal = 'renewed' | 'ended' | 'unknown';

const RENEWAL_TIMEOUT_MS = 10_000;

/** The SDK tries a token request that failed again for minutes; a person is waiting for this one. */
function withinRenewalTimeout<T>(work: Promise<T>): Promise<T | 'unknown'> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<'unknown'>((resolve) => {
    timer = setTimeout(() => resolve('unknown'), RENEWAL_TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * A client whose session ended does not take up a sign-in made in another tab since (read in
 * clerk-js 6.42.2), so while the cookie says that somebody is signed in, the service is asked.
 */
async function renewUnshownSession(
  browser: NonNullable<IdentityBrowserClient>,
): Promise<SessionRenewal> {
  if (!hasClerkSessionCookie()) return 'ended';
  if (!browser.client) return 'unknown';
  await browser.client.reload();
  const { signedInSessions } = browser.client;
  const named = clerkSessionId();
  const session = signedInSessions.find(({ id }) => id === named) ?? signedInSessions[0];
  if (!session) return 'ended';
  await session.getToken({ skipCache: true });
  // The SDK writes the cookie only in a tab that has the focus.
  return hasUsableClerkSessionToken() ? 'renewed' : 'unknown';
}

async function renewSessionOf(client: IdentityBrowserClient): Promise<SessionRenewal> {
  if (!client) return 'unknown';
  const renewal = client.session
    ? client.session.getToken({ skipCache: true }).then(
        (value): SessionRenewal => (value ? 'renewed' : 'ended'),
        // A refusal by the service ends the session it held; anything else says nothing about it.
        () => (client.session ? 'unknown' : renewUnshownSession(client)),
      )
    : renewUnshownSession(client);
  return withinRenewalTimeout(renewal.catch((): SessionRenewal => 'unknown'));
}

/**
 * Mints a fresh session token, which also rewrites the session cookie. A page
 * whose first request lands just after the short-lived cookie expired, before
 * the client refreshed it, is still signed in.
 */
export async function refreshIdentitySession(): Promise<boolean> {
  return (await renewSessionOf(await waitForBrowserClient())) === 'renewed';
}

const CLIENT_RETRY_PAUSE_MS = 250;
let clientFirstWantedAt: number | null = null;

/** Where the client is loaded only once it is wanted, its script may still be on the way. */
async function waitForClientOnTheWay(): Promise<IdentityBrowserClient> {
  clientFirstWantedAt ??= Date.now();
  const giveUpAt = clientFirstWantedAt + RENEWAL_TIMEOUT_MS;
  let client = await waitForBrowserClient();
  while (!client && Date.now() < giveUpAt) {
    await new Promise((resolve) => setTimeout(resolve, CLIENT_RETRY_PAUSE_MS));
    client = await waitForBrowserClient();
  }
  return client;
}

/** Renews the session and tells a session that is over from one that could not be asked about. */
export async function renewIdentitySession(): Promise<SessionRenewal> {
  if (navigator.onLine === false) return 'unknown';
  return renewSessionOf(await waitForClientOnTheWay());
}
