export function hasClerkSessionCookie(): boolean {
  if (typeof document === 'undefined') return false;
  const match = document.cookie.match(/(?:^|;\s*)__client_uat=([^;]*)/);
  if (!match) return false;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0;
}

/** The claims of the `__session` token, read without verification: a change signal, never an authority. */
function sessionTokenClaims(): { readable: boolean; claims: unknown } {
  if (typeof document === 'undefined') return { readable: false, claims: null };
  const token = document.cookie.match(/(?:^|;\s*)__session=([^;]*)/)?.[1];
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

export function hasUsableClerkSessionToken(): boolean {
  const { readable, claims } = sessionTokenClaims();
  if (!readable) return false;
  const exp = (claims as { exp?: unknown } | null)?.exp;
  if (typeof exp !== 'number') return true;
  return exp * 1000 > Date.now();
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

/** Changes when the session is renewed, becomes usable, or names another account. */
export function clerkSessionCookieValue(): string | null {
  if (typeof document === 'undefined') return null;
  const uat = document.cookie.match(/(?:^|;\s*)__client_uat=([^;]*)/)?.[1] ?? '';
  const ready = hasUsableClerkSessionToken() ? '1' : '0';
  return uat || ready === '1' ? `${uat}.${ready}.${clerkSessionSubject() ?? ''}` : null;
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

function pollClerkSessionCookie(): void {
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
