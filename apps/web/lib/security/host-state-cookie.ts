/**
 * Short-lived OAuth and install state kept in `__Host-` cookies.
 *
 * A `__Host-` cookie must be Secure, carry Path=/ and no Domain, so a sibling
 * subdomain (an artifact sandbox, a preview host) can neither plant nor
 * overwrite it; a plain cookie name can be set for the whole registrable domain
 * from any of them. The value also names the signed-in user who started the
 * flow, and a read under another user returns nothing, so a value that does
 * reach a browser cannot be completed by a different account.
 */

const HOST_PREFIX = '__Host-';
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const STATE_VALUE_PATTERN = /^[A-Za-z0-9_-]{1,512}$/;
const BINDING_SEPARATOR = '.';

export interface HostStateCookieReader {
  get(name: string): { value: string } | undefined;
}

export interface HostStateCookieWriter {
  set(cookie: {
    name: string;
    value: string;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'lax' | 'strict';
    path: string;
    maxAge: number;
  }): unknown;
}

export interface HostStateCookieOptions {
  maxAgeSeconds: number;
  /** `lax` (the default) survives the top-level redirect back from a provider. */
  sameSite?: 'lax' | 'strict';
}

function hostCookieName(name: string): string {
  if (!COOKIE_NAME_PATTERN.test(name)) throw new Error('Invalid state cookie name');
  return `${HOST_PREFIX}${name}`;
}

export function setHostStateCookie(
  cookieStore: HostStateCookieWriter,
  name: string,
  state: string,
  userId: string,
  options: HostStateCookieOptions,
): void {
  if (!STATE_VALUE_PATTERN.test(state)) throw new Error('Invalid state cookie value');
  if (!userId) throw new Error('A state cookie must be bound to a signed-in user');
  if (!Number.isSafeInteger(options.maxAgeSeconds) || options.maxAgeSeconds <= 0) {
    throw new Error('A state cookie needs a positive lifetime');
  }
  cookieStore.set({
    name: hostCookieName(name),
    value: `${state}${BINDING_SEPARATOR}${userId}`,
    httpOnly: true,
    secure: true,
    sameSite: options.sameSite ?? 'lax',
    path: '/',
    maxAge: options.maxAgeSeconds,
  });
}

/** The stored state, only when the cookie was set for this same user. */
export function readHostStateCookie(
  cookies: HostStateCookieReader,
  name: string,
  userId: string,
): string | null {
  if (!userId) return null;
  const raw = cookies.get(hostCookieName(name))?.value;
  if (!raw) return null;
  const separator = raw.indexOf(BINDING_SEPARATOR);
  if (separator <= 0) return null;
  const state = raw.slice(0, separator);
  const boundUserId = raw.slice(separator + BINDING_SEPARATOR.length);
  if (!STATE_VALUE_PATTERN.test(state) || boundUserId !== userId) return null;
  return state;
}

export function clearHostStateCookie(cookieStore: HostStateCookieWriter, name: string): void {
  cookieStore.set({
    name: hostCookieName(name),
    value: '',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
