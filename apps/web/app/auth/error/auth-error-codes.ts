/**
 * The only errors the authentication error page explains. The page reads the
 * code from its address, which anyone can write, so it shows copy kept here and
 * never text taken from the query.
 */
export const AUTH_ERROR_COPY = {
  auth_route_removed: 'This sign-in link has been retired. Sign in from the main sign-in page.',
} as const;

export type AuthErrorCode = keyof typeof AUTH_ERROR_COPY;

export const AUTH_ERROR_QUERY_PARAM = 'error';
export const UNKNOWN_AUTH_ERROR_CODE = 'unknown';
export const UNKNOWN_AUTH_ERROR_COPY = 'No additional details available.';

export function knownAuthErrorCode(value: string | null): AuthErrorCode | null {
  return value !== null && Object.hasOwn(AUTH_ERROR_COPY, value) ? (value as AuthErrorCode) : null;
}
