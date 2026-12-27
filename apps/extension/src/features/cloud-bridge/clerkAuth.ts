import { createClerkClient } from '@clerk/chrome-extension/client';
import { configuredAgiWebOrigin } from '../../lib/webOrigin';
import { withTimeout } from '../../utils';
import {
  managedCloudOwnerFromSessionToken,
  managedCloudSessionTokenClaims,
  normalizeManagedCloudOwner,
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from './managedCloudAuthority';

const publishableKey = process.env['CLERK_PUBLISHABLE_KEY']?.trim() ?? '';
const configuredSyncHost = process.env['CLERK_SYNC_HOST']?.trim() ?? '';

interface ClerkOriginResult {
  origin?: string;
  error?: string;
}

function parseClerkOrigin(value: string): ClerkOriginResult {
  if (!value) return {};

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { error: 'CLERK_SYNC_HOST must be an absolute URL origin.' };
  }

  const localDevelopmentOrigin =
    url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (url.protocol !== 'https:' && !localDevelopmentOrigin) {
    return {
      error: 'CLERK_SYNC_HOST must use HTTPS (HTTP is allowed only for localhost development).',
    };
  }
  if (
    url.username ||
    url.password ||
    (url.pathname !== '/' && url.pathname !== '') ||
    url.search ||
    url.hash
  ) {
    return {
      error: 'CLERK_SYNC_HOST must be an origin only, without credentials, path, query, or hash.',
    };
  }
  return { origin: url.origin };
}

const syncHost = parseClerkOrigin(configuredSyncHost);

type ClerkClient = Awaited<ReturnType<typeof createClerkClient>>;

let nativeClient: Promise<ClerkClient> | null = null;

export function isClerkExtensionAuthConfigured(): boolean {
  return publishableKey.startsWith('pk_') && Boolean(syncHost.origin) && !syncHost.error;
}

function assertClerkExtensionAuthConfigured(): void {
  if (syncHost.error) throw new Error(syncHost.error);
  if (!publishableKey.startsWith('pk_')) {
    throw new Error('AGI account sign-in is not configured in this extension build.');
  }
  if (!syncHost.origin) {
    throw new Error('CLERK_SYNC_HOST is required for AGI extension sign-in.');
  }
}

function getClientOptions() {
  if (!syncHost.origin) throw new Error('CLERK_SYNC_HOST is required for AGI extension sign-in.');
  return { publishableKey, syncHost: syncHost.origin };
}

function getNativeClient(forceRefresh = false): Promise<ClerkClient> {
  assertClerkExtensionAuthConfigured();
  if (forceRefresh) nativeClient = null;
  if (!nativeClient) {
    const clientRequest = createClerkClient({ ...getClientOptions(), background: true }).catch(
      (error: unknown) => {
        if (nativeClient === clientRequest) nativeClient = null;
        throw error;
      },
    );
    nativeClient = clientRequest;
  }
  return nativeClient;
}

function isBackgroundServiceWorker(): boolean {
  return typeof document === 'undefined';
}

interface CloudAuthTokenResponse {
  success?: boolean;
  token?: unknown;
  owner?: unknown;
  error?: unknown;
}

export interface ClerkAuthContext {
  token: string;
  owner: ManagedCloudOwner;
}

async function requestBackgroundAuthContext(
  forceRefresh: boolean,
): Promise<ClerkAuthContext | null> {
  const context = await readBackgroundAuthContext(forceRefresh);
  if (!context || validExtensionCredential(context)) return context;
  const renewed = forceRefresh ? null : await readBackgroundAuthContext(true);
  if (renewed && validExtensionCredential(renewed)) return renewed;
  throw new Error('Unable to obtain an origin-bound AGI Cloud session. Try again.');
}

function validExtensionCredential(context: ClerkAuthContext): boolean {
  const claims = managedCloudSessionTokenClaims(context.token);
  const owner = managedCloudOwnerFromSessionToken(context.token);
  return Boolean(
    claims &&
    claims['azp'] === chrome.runtime.getURL('').replace(/\/$/u, '') &&
    typeof claims['exp'] === 'number' &&
    Number.isFinite(claims['exp']) &&
    claims['exp'] * 1000 > Date.now() &&
    sameManagedCloudOwner(owner, context.owner),
  );
}

async function readBackgroundAuthContext(forceRefresh: boolean): Promise<ClerkAuthContext | null> {
  const response = (await chrome.runtime.sendMessage({
    type: 'GET_CLOUD_AUTH_TOKEN',
    refresh: forceRefresh,
  })) as CloudAuthTokenResponse | undefined;
  if (response?.success !== true) {
    throw new Error(
      typeof response?.error === 'string'
        ? response.error
        : 'Unable to read the AGI Cloud session from the extension background.',
    );
  }
  if (response.token === undefined || response.token === null) return null;
  if (typeof response.token !== 'string' || response.token.length === 0) {
    throw new Error('AGI Cloud returned an invalid extension session.');
  }
  const owner = normalizeManagedCloudOwner(response.owner);
  if (!owner) {
    throw new Error('AGI Cloud returned an unowned extension session.');
  }
  return { token: response.token, owner };
}

type ClerkSessionLike = ClerkClient['session'];

function resolveSessionOwner(
  clerk: ClerkClient,
  session: ClerkSessionLike,
  token: string | null,
): ManagedCloudOwner | null {
  const tokenOwner = managedCloudOwnerFromSessionToken(token);
  const resourceOwner = normalizeManagedCloudOwner({
    accountId: clerk.user?.id ?? session?.user?.id,
    authIncarnation: session?.id,
  });
  return tokenOwner && resourceOwner && sameManagedCloudOwner(tokenOwner, resourceOwner)
    ? tokenOwner
    : null;
}

class RetiredClientError extends Error {
  constructor() {
    super('Unable to obtain an origin-bound AGI Cloud session. Try again.');
  }
}

/**
 * Runs in the worker with every account that was read, and with `null` when nobody is signed in,
 * before the reader gets the answer. `isCurrent` is false once a newer sign-in state replaced this one.
 */
export type AccountReadGuard = (
  owner: ManagedCloudOwner | null,
  isCurrent: () => boolean,
) => Promise<void>;

let accountReadGuard: AccountReadGuard | null = null;

export function guardAccountReads(guard: AccountReadGuard): void {
  accountReadGuard = guard;
}

// How many newer clients a forced read follows before it gives up.
const MAX_FORCED_READ_HANDOVERS = 2;

export async function getFreshClerkAuthContext(
  forceRefresh = false,
): Promise<ClerkAuthContext | null> {
  if (!isClerkExtensionAuthConfigured()) return null;
  if (!isBackgroundServiceWorker()) return requestBackgroundAuthContext(forceRefresh);

  let clientRequest = getNativeClient(forceRefresh);
  for (let handovers = 0; ; handovers += 1) {
    try {
      const request = clientRequest;
      const isCurrent = (): boolean => nativeClient === request;
      const context = await readClientAuthContext(request, forceRefresh);
      await accountReadGuard?.(context?.owner ?? null, isCurrent);
      if (!isCurrent()) throw new RetiredClientError();
      return context;
    } catch (error) {
      // A forced read asks for the newest Sync Host state. When another forced
      // read (a second extension page, or the sign-out and cookie listeners of
      // the same one) replaced the client meanwhile, that newer client is the
      // fresher answer, so follow it. An unforced read keeps failing closed: it
      // may hold the account that a forced refresh just retired.
      const newer = nativeClient;
      if (
        !forceRefresh ||
        !(error instanceof RetiredClientError) ||
        !newer ||
        newer === clientRequest ||
        handovers >= MAX_FORCED_READ_HANDOVERS
      ) {
        throw error;
      }
      clientRequest = newer;
    }
  }
}

async function readClientAuthContext(
  clientRequest: Promise<ClerkClient>,
  forceRefresh: boolean,
): Promise<ClerkAuthContext | null> {
  const clerk = await clientRequest;
  if (nativeClient !== clientRequest) throw new RetiredClientError();
  const session = clerk.session;
  if (!session) {
    // Without a network the SDK resolves all the same, with an empty client that has no id or with
    // what an earlier client was told. Neither is an answer, unless the site's cookie agrees.
    const answered = Boolean(clerk.client?.id) && globalThis.navigator?.onLine !== false;
    // When the service refuses a token and then fails, the SDK deselects a session it still lists.
    // That session has not ended, whatever the cookie says; a new client selects it again.
    const stillListed = (clerk.client?.signedInSessions.length ?? 0) > 0;
    if (stillListed || (!answered && (await syncHostSessionCookieState()) !== 'absent')) {
      if (nativeClient === clientRequest) nativeClient = null;
      throw new Error('The AGI Cloud session could not be read.');
    }
    return null;
  }
  const accountId = clerk.user?.id ?? session.user?.id;
  const sessionId = session.id;
  const assertCurrentSession = (): void => {
    if (nativeClient !== clientRequest) throw new RetiredClientError();
    if (
      clerk.session !== session ||
      (clerk.user?.id ?? session.user?.id) !== accountId ||
      session.id !== sessionId
    ) {
      throw new Error('Unable to obtain an origin-bound AGI Cloud session. Try again.');
    }
  };
  const extensionOrigin = chrome.runtime.getURL('').replace(/\/$/u, '');
  const requiresOriginBoundToken = session.lastActiveToken?.jwt?.claims.azp !== extensionOrigin;
  let token = await session.getToken({ skipCache: forceRefresh || requiresOriginBoundToken });
  assertCurrentSession();
  if (!token) throw new Error('The AGI Cloud session could not be read.');
  let owner = resolveSessionOwner(clerk, session, token);
  if (clerk.session !== session || !owner || !validExtensionCredential({ token, owner })) {
    token = await session.getToken({ skipCache: true });
    assertCurrentSession();
    if (!token) throw new Error('The AGI Cloud session could not be read.');
    owner = resolveSessionOwner(clerk, session, token);
    if (clerk.session !== session || !owner || !validExtensionCredential({ token, owner })) {
      throw new Error('Unable to obtain an origin-bound AGI Cloud session. Try again.');
    }
  }
  return { token, owner };
}

export async function getFreshClerkToken(forceRefresh = false): Promise<string | null> {
  return (await getFreshClerkAuthContext(forceRefresh))?.token ?? null;
}

export async function openClerkSignIn(): Promise<void> {
  assertClerkExtensionAuthConfigured();
  const webOrigin = configuredAgiWebOrigin();
  if (!webOrigin) throw new Error('AGI account sign-in has an invalid web origin.');
  const signInUrl = new URL('/sign-in', webOrigin);
  signInUrl.searchParams.set('redirectTo', '/auth/chrome-extension');
  await chrome.tabs.create({ url: signInUrl.href });
}

const SESSION_END_TIMEOUT_MS = 8_000;

/**
 * Asks the sign-in service to end one session. The SDK keeps listing a session until the service
 * has answered without it, so only one that was listed and then is not has really ended: an
 * unlisted one can also be an earlier answer kept while there is no network.
 */
async function endSessionAtSignInService(sessionId: string): Promise<void> {
  const listedIn = (clerk: ClerkClient) =>
    clerk.client?.signedInSessions.find((session) => session.id === sessionId);
  let clerk = await getNativeClient();
  let session = listedIn(clerk);
  if (!session) {
    clerk = await getNativeClient(true);
    session = listedIn(clerk);
  }
  if (!session) throw new Error('The sign-in service does not list this session.');
  await session.remove().catch(() => undefined);
  // The request can have arrived although its answer did not.
  if (listedIn(clerk)) clerk = await getNativeClient(true);
  if (!clerk.client?.id || listedIn(clerk)) throw new Error('The session was not ended.');
}

async function fetchSyncHostCsrfToken(baseUrl: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(`${baseUrl}/api/csrf`, {
    method: 'GET',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch CSRF token: ${response.status}`);
  }
  const data = (await response.json()) as { token?: unknown };
  if (typeof data.token !== 'string' || data.token.length === 0) {
    throw new Error('CSRF token response was invalid');
  }
  return data.token;
}

export async function revokeSyncedWebSession(context: ClerkAuthContext): Promise<void> {
  const baseUrl = configuredAgiWebOrigin();
  if (!isClerkExtensionAuthConfigured() || !baseUrl) {
    throw new Error('AGI account sign-in is not configured in this extension build.');
  }
  if (!validExtensionCredential(context)) throw new Error('Invalid retiring session credential');
  const signal = AbortSignal.timeout(SESSION_END_TIMEOUT_MS);
  const csrfToken = await fetchSyncHostCsrfToken(baseUrl, signal);
  const response = await fetch(
    `${baseUrl}/api/settings/sessions/${encodeURIComponent(context.owner.authIncarnation)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        authorization: `Bearer ${context.token}`,
        'content-type': 'application/json',
        'x-csrf-token': csrfToken,
        'x-requested-with': 'agiworkforce-chrome-extension',
      },
      signal,
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to revoke the synced session: ${response.status}`);
  }
}

/**
 * Ends exactly the session of `context`, and resolves once either service has confirmed it. Both
 * are asked: ours also revokes what it issued to the session. Rejects when neither confirmed.
 */
export function endSession(context: ClerkAuthContext): Promise<void> {
  const ways = [
    withTimeout(endSessionAtSignInService(context.owner.authIncarnation), SESSION_END_TIMEOUT_MS),
    revokeSyncedWebSession(context),
  ];
  return new Promise((resolve, reject) => {
    let unanswered = ways.length;
    for (const way of ways)
      way.then(resolve, (error: unknown) => {
        unanswered -= 1;
        if (unanswered === 0) reject(error);
      });
  });
}

function isSyncHostSessionCookie(cookie: chrome.cookies.Cookie, host: string): boolean {
  if (!cookie.name.startsWith('__client_uat')) return false;
  const domain = cookie.domain.replace(/^\./u, '');
  return host === domain || host.endsWith(`.${domain}`);
}

/** Clerk leaves the cookie at 0 when the last session ends, so its name alone proves none. */
function isLiveSessionCookie(cookie: chrome.cookies.Cookie, host: string): boolean {
  return isSyncHostSessionCookie(cookie, host) && Number(cookie.value) > 0;
}

/** Whether the sync host still has a signed-in Clerk session. `unknown` is not a sign-out. */
export async function syncHostSessionCookieState(): Promise<'present' | 'absent' | 'unknown'> {
  if (!syncHost.origin || !chrome.cookies?.getAll) return 'unknown';
  try {
    const cookies = await chrome.cookies.getAll({ url: syncHost.origin });
    const host = new URL(syncHost.origin).hostname;
    return cookies.some((cookie) => isLiveSessionCookie(cookie, host)) ? 'present' : 'absent';
  } catch {
    return 'unknown';
  }
}

export function watchSyncHostSession(onChange: () => void): () => void {
  if (!syncHost.origin || !chrome.cookies?.onChanged) return () => undefined;
  const origin = syncHost.origin;
  const host = new URL(origin).hostname;
  const seen = new Map<string, string>();
  let pending: ReturnType<typeof setTimeout> | null = null;
  void chrome.cookies
    .getAll({ url: origin })
    .then((cookies) => {
      for (const cookie of cookies)
        if (isSyncHostSessionCookie(cookie, host) && !seen.has(cookie.name))
          seen.set(cookie.name, cookie.value);
    })
    .catch(() => undefined);
  const listener = ({ cookie, removed, cause }: chrome.cookies.CookieChangeInfo): void => {
    if (!isSyncHostSessionCookie(cookie, host)) return;
    if (removed && cause !== 'explicit' && cause !== 'expired') return;
    const value = removed ? '0' : cookie.value;
    // A worker woken by this very change has not seen the cookie yet, so an unseen one counts.
    if (seen.get(cookie.name) === value) return;
    seen.set(cookie.name, value);
    nativeClient = null;
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      pending = null;
      onChange();
    }, 300);
  };
  chrome.cookies.onChanged.addListener(listener);
  return () => {
    if (pending) clearTimeout(pending);
    chrome.cookies.onChanged.removeListener(listener);
  };
}

export async function observeClerkAuth(onChange: () => void): Promise<() => void> {
  const clerk = await getNativeClient();
  return clerk.addListener(onChange);
}
