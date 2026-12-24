import { isAuthPath, isProductPath } from '@agiworkforce/types/product-routes';

const IDENTITY_AWARE_PUBLIC_PREFIXES = [
  '/apps',
  '/connectors',
  '/gallery',
  '/invite',
  '/plugins',
  '/pricing',
  '/refund-policy',
  '/shared-artifact',
  '/skills',
  '/slack/link',
] as const;

function pathOnly(pathname: string): string {
  const value = pathname.split(/[?#]/u)[0] || '/';
  if (value.length <= 1) return '/';
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

function isRouteGroup(segment: string): boolean {
  return segment.startsWith('(') && segment.endsWith(')');
}

export function needsBrowserIdentityProvider(pathname: string): boolean {
  if (isProductPath(pathname) || isAuthPath(pathname)) return true;
  const path = pathOnly(pathname);
  return IDENTITY_AWARE_PUBLIC_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function renderedRoutePath(segments: readonly string[]): string {
  return `/${segments.filter((segment) => !isRouteGroup(segment)).join('/')}`;
}

/**
 * A public page answers with its own status and puts its text in the first HTML, so the identity
 * provider may not stream ahead of it. The signed-in app and the sign-in flow may.
 */
export function identityMayStreamAhead(
  pathname: string,
  renderedSegments: readonly string[],
): boolean {
  return [pathname, renderedRoutePath(renderedSegments)].some(
    (path) => isProductPath(path) || isAuthPath(path),
  );
}

export function routeNeedsBrowserIdentity(
  pathname: string,
  renderedSegments: readonly string[],
): boolean {
  return (
    needsBrowserIdentityProvider(pathname) ||
    needsBrowserIdentityProvider(renderedRoutePath(renderedSegments))
  );
}
