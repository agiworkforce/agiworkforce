function cookieValues(pattern: RegExp): string[] {
  if (typeof document === 'undefined') return [];
  return Array.from(document.cookie.matchAll(pattern), (match) => match[1] ?? '');
}

// Clerk writes each cookie twice, plain and with a suffix of the instance; either one counts.
const ANY_CLIENT_UAT = /(?:^|;\s*)__client_uat(?:_[^=;]*)?=([^;]*)/g;
const ANY_SESSION_TOKEN = /(?:^|;\s*)__session(?:_[^=;]*)?=([^;]*)/g;

function isLiveClientUat(value: string): boolean {
  const updatedAt = Number(value);
  return Number.isFinite(updatedAt) && updatedAt > 0;
}

/**
 * True when a client cookie says a session is signed in: the plain
 * `__client_uat` or one with an instance suffix above zero. Clerk prefers the
 * suffixed one and may leave the plain one at 0 next to it. The suffix of this
 * instance is a hash of its publishable key, which cannot be worked out
 * synchronously here, so another Clerk instance on the same site counts too;
 * the session lookup then answers signed out for this one.
 */
export function hasClerkSessionCookie(): boolean {
  return cookieValues(ANY_CLIENT_UAT).some(isLiveClientUat);
}

/**
 * The live client cookies, written anew at a sign-in: they tell one session of this browser from
 * the next while no token can be read. Null when none is live.
 */
export function clerkSignInMark(): string | null {
  return cookieValues(ANY_CLIENT_UAT).filter(isLiveClientUat).sort().join(',') || null;
}

/**
 * True only in the state Clerk itself treats as signed out: no client cookie
 * above zero and no session token. A session token without a live client
 * cookie is resolved by a handshake, not signed out, so it is false then.
 */
export function clerkSessionEnded(): boolean {
  if (typeof document === 'undefined') return false;
  const liveClient = hasClerkSessionCookie();
  const sessionToken = cookieValues(ANY_SESSION_TOKEN).some((value) => value !== '');
  return !liveClient && !sessionToken;
}

/**
 * A cookie the service set as partitioned lies in a jar of its own, where only a cookie written the
 * same way reaches it. Whether it does so is a setting of the service.
 */
function expireCookie(name: string): void {
  const expired = `${name}=; Max-Age=0; path=/`;
  document.cookie = expired;
  document.cookie = `${expired}; Secure; SameSite=None; Partitioned`;
}

/**
 * The SDK removes its token only in a tab that has the focus; an ended session is over in any tab.
 * A token that names a session outside `endedIds` belongs to somebody who signed in since, and stays.
 */
export function dropClerkSessionToken(endedIds: ReadonlySet<string>): void {
  if (typeof document === 'undefined') return;
  for (const [, name, token] of document.cookie.matchAll(
    /(?:^|;\s*)(__session(?:_[^=;]*)?)=([^;]*)/g,
  )) {
    const sessionId = sessionIdOf(claimsOfToken(token).claims);
    if (name && (sessionId === null || endedIds.has(sessionId))) expireCookie(name);
  }
}

/**
 * Makes later pages load as signed out, for an ended session whose end the sign-in service could not
 * record in this browser itself. While this cookie is live our server sends a page load to that
 * service first, which cannot be reached. The service sets it for a parent domain, and only the
 * Cookie Store can remove it there; a browser without one is sent on as before.
 */
export async function dropClerkClientCookie(): Promise<void> {
  if (typeof document === 'undefined') return;
  const names = Array.from(
    document.cookie.matchAll(/(?:^|;\s*)(__client_uat(?:_[^=;]*)?)=/g),
    (match) => match[1] ?? '',
  );
  const labels = window.location.hostname.split('.');
  const domains = labels
    .slice(0, Math.max(1, labels.length - 1))
    .map((_, from) => labels.slice(from).join('.'));
  const store = 'cookieStore' in window ? window.cookieStore : undefined;
  for (const name of names) {
    expireCookie(name);
    await Promise.allSettled(
      domains
        .map((domain) => ({ name, domain, path: '/' }))
        .flatMap((cookie) => [
          store?.delete(cookie),
          store?.delete({ ...cookie, partitioned: true }),
        ]),
    );
  }
}

/** The claims of the `__session` token, read without verification: a change signal, never an authority. */
function sessionTokenClaims(): { readable: boolean; claims: unknown } {
  if (typeof document === 'undefined') return { readable: false, claims: null };
  return claimsOfToken(document.cookie.match(/(?:^|;\s*)__session=([^;]*)/)?.[1]);
}

function claimsOfToken(token: string | undefined): { readable: boolean; claims: unknown } {
  const payload = token?.split('.')[1];
  if (!payload) return { readable: false, claims: null };
  try {
    return {
      readable: true,
      claims: JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as unknown,
    };
  } catch {
    return { readable: false, claims: null };
  }
}

/** `forMs` asks for a token that stays usable that much longer. */
export function hasUsableClerkSessionToken(forMs = 0): boolean {
  const { readable, claims } = sessionTokenClaims();
  if (!readable) return false;
  const exp = (claims as { exp?: unknown } | null)?.exp;
  if (typeof exp !== 'number') return true;
  return exp * 1000 > Date.now() + forMs;
}

/**
 * The account the session cookie names: the `sub` claim of `__session`, which is
 * what every cookie-authenticated request is answered for. Null when there is no
 * readable session token.
 */
export function clerkSessionSubject(): string | null {
  const { claims } = sessionTokenClaims();
  const subject = (claims as { sub?: unknown } | null)?.sub;
  return typeof subject === 'string' && subject !== '' ? subject : null;
}

/** The session the cookie belongs to: the `sid` claim of `__session`. */
export function clerkSessionId(): string | null {
  return sessionIdOf(sessionTokenClaims().claims);
}

function sessionIdOf(claims: unknown): string | null {
  const sessionId = (claims as { sid?: unknown } | null)?.sid;
  return typeof sessionId === 'string' && sessionId !== '' ? sessionId : null;
}

/**
 * Changes when the session is renewed, becomes usable, names another account,
 * or reaches the signed-out state. Null only in that state.
 */
export function clerkSessionCookieValue(): string | null {
  if (typeof document === 'undefined' || clerkSessionEnded()) return null;
  const uat = cookieValues(ANY_CLIENT_UAT).join(',');
  const ready = hasUsableClerkSessionToken() ? '1' : '0';
  return `${uat}.${ready}.${clerkSessionSubject() ?? ''}`;
}

type ClerkSessionListener = () => void;

const clerkSessionListeners = new Set<ClerkSessionListener>();
let clerkSessionWatcherInstalled = false;
let lastObservedSessionCookie: string | null = null;

const CLERK_SESSION_POLL_MS = 1500;

function notifyClerkSessionListeners(): void {
  for (const listener of clerkSessionListeners) {
    try {
      listener();
    } catch {
      // A single misbehaving subscriber must never stop the others.
    }
  }
}

/** Tells the subscribers of a change the watch would only find at its next look. */
export function pollClerkSessionCookie(): void {
  const current = clerkSessionCookieValue();
  if (current === lastObservedSessionCookie) return;
  lastObservedSessionCookie = current;
  notifyClerkSessionListeners();
}

export function subscribeToClerkSessionChange(listener: ClerkSessionListener): () => void {
  if (typeof window === 'undefined') return () => undefined;

  clerkSessionListeners.add(listener);

  if (!clerkSessionWatcherInstalled) {
    clerkSessionWatcherInstalled = true;
    lastObservedSessionCookie = clerkSessionCookieValue();
    window.setInterval(pollClerkSessionCookie, CLERK_SESSION_POLL_MS);
    // Where the browser tells of a changed cookie, no tab waits for its next look.
    if ('cookieStore' in window)
      window.cookieStore.addEventListener('change', pollClerkSessionCookie);
    const revalidate = () => {
      pollClerkSessionCookie();
      notifyClerkSessionListeners();
    };
    window.addEventListener('focus', revalidate);
    window.addEventListener('online', revalidate);
    window.addEventListener('pageshow', revalidate);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') revalidate();
    });
  }

  return () => {
    clerkSessionListeners.delete(listener);
  };
}
