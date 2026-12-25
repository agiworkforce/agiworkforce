import {
  objectStorageUploadOrigins,
  resolveObjectStorageConfig,
} from '@agiworkforce/object-storage/config';
import {
  PRODUCT_ROUTE_PREFIXES,
  SESSION_AUTH_ROUTE_PREFIXES,
  routeMatcherPatterns,
} from '@agiworkforce/types/product-routes';
import type { NextMiddleware, NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { withCorsAndSecurityHeaders } from './lib/cors';
import { apiHostRewriteUsesClerk, isApiHostRewriteSource } from './lib/api-host-route-contract';
import {
  REGION_UNAVAILABLE_BODY,
  REGION_UNAVAILABLE_PATH,
  decideRegionAccess,
  isReachableFromAnyRegion,
} from './lib/region-access';
import { getIdentityProvider } from './lib/server/identity';
import { hasBrowserSessionCookie as isBrowserSessionCookiePresent } from './lib/session-cookie';
import { plaidLinkContentSecurityOrigins } from './lib/connectors/plaid-config';
import { e2bSandboxSocketOrigin } from './lib/e2b/domain';
import { OG_IMAGE_PATH } from './lib/seo/site';
import { POSTHOG_US_INGEST_ORIGIN } from './shared/lib/posthog-host';
import { sentryIngestOrigin } from './lib/observability/sentry-ingest-origin';

const CHAT_ROOT_PATH = '/chat';
const AGI_WORK_PATH = '/agi-work';
const AGI_CODE_PATH = '/agi-code';
const CLOUD_CODE_PATH = '/code';

const identityMiddleware = getIdentityProvider().middleware;

const HOSTNAME_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?:\.(?!-)[a-z0-9-]{1,63})+$/u;

function signalingSocketOrigin(): string {
  const configured = process.env['SIGNALING_HTTP_URL']?.trim();
  if (!configured || !URL.canParse(configured)) return '';
  const { protocol, hostname, host } = new URL(configured);
  return protocol === 'https:' && HOSTNAME_PATTERN.test(hostname) ? ` wss://${host}` : '';
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOOPBACK_HOSTNAMES.has(host) || host.endsWith('.localhost');
}

// Safari applies upgrade-insecure-requests to http://localhost too, so every
// fetch and form post on a plain-http loopback build is rewritten to a TLS
// port that does not exist (E2E-75). Only a plain-http loopback request drops
// the two directives; https, any other host and a missing request keep both.
function servesPlainHttpOnLoopback(request: NextRequest | undefined): boolean {
  if (!request) return false;
  const { protocol, hostname } = request.nextUrl;
  return protocol === 'http:' && isLoopbackHostname(hostname);
}

// The live view of an agent's cloud computer is a websocket to its sandbox. A
// policy is fixed when the document loads and soft navigation keeps it, so the
// origin is allowed on the whole /chat shell that hosts the view, not on the
// leaf route that renders it, and nowhere else.
function hostsCloudComputerView(request: NextRequest | undefined): boolean {
  const path = request?.nextUrl.pathname;
  return path === CHAT_ROOT_PATH || (path?.startsWith(`${CHAT_ROOT_PATH}/`) ?? false);
}

// `'strict-dynamic'` trusts a script that a nonced script adds and, in a browser
// that reads it, ignores the host list beside it, so `www.googletagmanager.com`
// and `apis.google.com`, hosts that serve script an injected tag can reuse, are
// not listed. The hosts that remain are the fallback for a browser that does not
// read it. Every script the page itself renders must carry the nonce, the
// identity provider's loader tag included (`BrowserIdentityBoundary.tsx`)
// (WEB-CSP-SCRIPT-GADGET-HOSTS-01).
function buildCspWithNonce(
  nonce: string,
  frameAncestors: "'none'" | "'self'" = "'none'",
  request?: NextRequest,
): string {
  const transportDirectives = servesPlainHttpOnLoopback(request)
    ? ''
    : 'upgrade-insecure-requests; block-all-mixed-content;';
  const sandboxOrigin = process.env['NEXT_PUBLIC_SANDBOX_ORIGIN']?.trim().replace(/\/+$/, '');
  const sandboxFrameSrc = sandboxOrigin ? ` ${sandboxOrigin}` : '';
  // The renderer frame is a child of this page, so what this page's frame-src
  // admits is also where artifact script can navigate that frame. Google Forms
  // takes a whole response in a GET to docs.google.com, so with the renderer on
  // its own origin the Drive picker's frame is admitted by path, not by host.
  const driveFrameSrc = sandboxOrigin
    ? 'https://docs.google.com/picker https://docs.google.com/picker/'
    : 'https://docs.google.com';
  const storageUploadOrigins = objectStorageUploadOrigins(resolveObjectStorageConfig())
    .map((origin) => ` ${origin}`)
    .join('');
  const devUnsafeEval = process.env['NODE_ENV'] === 'production' ? '' : " 'unsafe-eval'";
  const identityOrigins = getIdentityProvider().middleware.contentSecurityPolicyOrigins();
  const identityScript = identityOrigins.script.map((origin) => ` ${origin}`).join('');
  const identityConnect = identityOrigins.connect.map((origin) => ` ${origin}`).join('');
  const plaidOrigins = plaidLinkContentSecurityOrigins();
  const plaidScript = plaidOrigins.script.map((origin) => ` ${origin}`).join('');
  const plaidFrame = plaidOrigins.frame.map((origin) => ` ${origin}`).join('');
  const plaidConnect = plaidOrigins.connect.map((origin) => ` ${origin}`).join('');
  const sentryOrigin = sentryIngestOrigin();
  const sentryConnect = sentryOrigin ? ` ${sentryOrigin}` : '';
  const sandboxSocket = hostsCloudComputerView(request)
    ? ` ${e2bSandboxSocketOrigin()}`.trimEnd()
    : '';
  return `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devUnsafeEval}${identityScript}${plaidScript} https://js.stripe.com https://challenges.cloudflare.com;
    style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://js.stripe.com;
    img-src 'self' data: blob: https:;
    font-src 'self' https://fonts.gstatic.com https://js.stripe.com data:;
    connect-src 'self'${storageUploadOrigins}${identityConnect}${plaidConnect}${sandboxSocket}${signalingSocketOrigin()}${sentryConnect} https://api.stripe.com https://vitals.vercel-insights.com https://www.google-analytics.com https://analytics.google.com https://region1.google-analytics.com ${POSTHOG_US_INGEST_ORIGIN};
    worker-src 'self' blob:;
    frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://challenges.cloudflare.com ${driveFrameSrc}${sandboxFrameSrc}${plaidFrame};
    frame-ancestors ${frameAncestors};
    form-action 'self';
    base-uri 'self';
    object-src 'none';
    ${transportDirectives}
  `
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildCspResponse(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const isPdfPreview =
    request.nextUrl.pathname.startsWith('/api/files/') &&
    request.nextUrl.searchParams.get('preview') === 'pdf';
  const csp = buildCspWithNonce(nonce, isPdfPreview ? "'self'" : "'none'", request);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-agi-pathname', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

function hasBrowserSessionCookie(request: NextRequest): boolean {
  return isBrowserSessionCookiePresent(request.cookies.getAll());
}

// A signed-in visitor to a marketing route that has a real product surface
// behind it gets that surface instead of the pitch for it, the way ChatGPT's
// Work toggle and Claude's Cowork open the product rather than a landing page.
// A signed-out visitor keeps the marketing page. The rewrite (not a redirect)
// leaves the address bar showing the marketing path, matching how `/` already
// resolves to `/chat` for a signed-in session.
// The rewrite target's own query string is invisible to the rendered page:
// `useSearchParams()` reflects the browser's actual address bar (still
// showing the marketing path), not this internal URL. A page that needs to
// know it was reached via this rewrite reads the `x-agi-pathname` header
// this sets below, exactly as `apps/web/app/chat/layout.tsx` already does.
function buildProductRewriteResponse(request: NextRequest, targetPath: string): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCspWithNonce(nonce, "'none'", request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-agi-pathname', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = hasBrowserSessionCookie(request)
    ? NextResponse.rewrite(new URL(targetPath, request.url), {
        request: { headers: requestHeaders },
      })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

function buildHomeResponse(request: NextRequest): NextResponse {
  return buildProductRewriteResponse(request, CHAT_ROOT_PATH);
}

function buildAgiWorkResponse(request: NextRequest): NextResponse {
  return buildProductRewriteResponse(request, CHAT_ROOT_PATH);
}

function buildAgiCodeResponse(request: NextRequest): NextResponse {
  return buildProductRewriteResponse(request, CLOUD_CODE_PATH);
}

function buildSignedOutRedirect(request: NextRequest): NextResponse {
  const requestedPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const signInRoute = identityMiddleware.signInRoute();
  const redirectUrl = new URL(signInRoute.path, request.url);
  redirectUrl.searchParams.set(signInRoute.redirectParam, requestedPath);
  const response = NextResponse.redirect(redirectUrl);
  response.headers.set(
    'Content-Security-Policy',
    buildCspWithNonce(btoa(crypto.randomUUID()), "'none'", request),
  );
  return response;
}

// The prefixes come from @agiworkforce/types/product-routes, which the desktop
// shell reads too: a route this gates but the shell opens in a browser would
// send the user to a sign-in page outside the app.
const isProtectedAppRoute = identityMiddleware.createRouteMatcher(
  routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES),
);

// Served without the identity proxy: a route here that reads the caller's identity
// fails every request (public-api-routes-read-no-identity.test.ts).
export const PUBLIC_API_ROUTE_PATTERNS = [
  '/api/health',
  '/api/download',
  '/api/download/(.*)',
  '/api/models',
  '/api/waitlist/public',
  OG_IMAGE_PATH,
] as const;

const isPublicApiRoute = identityMiddleware.createRouteMatcher([...PUBLIC_API_ROUTE_PATTERNS]);

const isIdentitySessionRoute = identityMiddleware.createRouteMatcher([
  ...routeMatcherPatterns(SESSION_AUTH_ROUTE_PREFIXES),
  ...routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES),
  // A published artifact shared with a workspace is readable only by a member,
  // and the page resolves that through the request's session. Without this the
  // route carries no identity context, `getCurrentUserRlsDb` answers null, and
  // a member sees the same "unavailable" page as a stranger. The route stays
  // public: it is absent from `isProtectedAppRoute`, so a signed-out visitor
  // still reaches it and is refused by the read, not by a redirect.
  '/shared-artifact(.*)',
  // Same reason for a conversation share aimed at a workspace: the page
  // resolves the member read through the request's session, and without this
  // the route carries no identity context and a member sees the same 404 as a
  // stranger. The route stays public, so a signed-out visitor still reaches it
  // and is refused by the read rather than by a redirect.
  '/share/(.*)',
  // Public pages that decide on the server between the signed-out explanation
  // and the signed-in settings section, from the session on the request.
  // Without this the read fails on every request and a signed-in account is
  // served the signed-out page. Exact paths: nothing beneath them reads
  // identity. The public MCP directory is the one page beneath /connectors that
  // does, to offer a signed-in visitor their connectors instead of a sign-in;
  // it stays public, since it is absent from `isProtectedAppRoute`.
  '/apps',
  '/connectors',
  '/connectors/mcp-directory',
  '/connectors/mcp-directory/(.*)',
  '/skills',
  AGI_WORK_PATH,
  AGI_CODE_PATH,
  '/api/(.*)',
]);

const identityAuthorizedParties = ((): readonly string[] | null => {
  try {
    return getIdentityProvider().authorizedParties();
  } catch {
    return null;
  }
})();

// A provider skips the azp check entirely when authorizedParties is empty, so
// an unresolvable allowlist must stop the request instead of authenticating it.
const identityAwareProxy = identityAuthorizedParties
  ? identityMiddleware.withSession(
      (request: NextRequest) => {
        if (request.nextUrl.pathname === '/') return buildHomeResponse(request);
        if (request.nextUrl.pathname === AGI_WORK_PATH) return buildAgiWorkResponse(request);
        if (request.nextUrl.pathname === AGI_CODE_PATH) return buildAgiCodeResponse(request);
        return buildCspResponse(request);
      },
      { authorizedParties: identityAuthorizedParties },
    )
  : null;

function identityUnconfiguredResponse(): NextResponse {
  const response = NextResponse.json(
    { error: 'Authentication is unavailable: no authorized-party allowlist is configured.' },
    { status: 503 },
  );
  response.headers.set('Content-Security-Policy', buildCspWithNonce(btoa(crypto.randomUUID())));
  return response;
}

function attachApiCors(request: NextRequest, response: Response): Response {
  return request.nextUrl.pathname.startsWith('/api/')
    ? withCorsAndSecurityHeaders(response, request)
    : response;
}

function apiHostRedirect(request: NextRequest): NextResponse | null {
  const host = request.headers.get('host');
  if (!host) return null;
  let appHost: string;
  try {
    appHost = new URL(process.env['NEXT_PUBLIC_APP_URL'] ?? 'https://agiworkforce.com').host;
  } catch {
    return null;
  }
  if (host !== `api.${appHost}`) return null;
  if (request.nextUrl.pathname.startsWith('/api/')) return null;
  if (isApiHostRewriteSource(request.nextUrl.pathname)) return null;
  const target = buildApiHostRedirectTarget(
    request.nextUrl.pathname,
    request.nextUrl.search,
    appHost,
  );
  if (!target) return null;
  const response = NextResponse.redirect(target, 307);
  response.headers.set(
    'Content-Security-Policy',
    buildCspWithNonce(btoa(crypto.randomUUID()), "'none'", request),
  );
  return response;
}

export function buildApiHostRedirectTarget(
  pathname: string,
  search: string,
  appHost: string,
): URL | null {
  const origin = `https://${appHost}`;
  try {
    const target = new URL(`${pathname.replace(/^\/+/, '/')}${search}`, origin);
    return target.origin === origin ? target : null;
  } catch {
    return null;
  }
}

function regionBlock(request: NextRequest): NextResponse | null {
  if (isReachableFromAnyRegion(request.nextUrl.pathname)) return null;
  const decision = decideRegionAccess(request.headers, process.env);
  if (!decision.blocked) return null;
  return isMachineRequest(request)
    ? buildRegionBlockJson(decision.place)
    : buildRegionBlockPage(request, decision.place);
}

function isMachineRequest(request: NextRequest): boolean {
  const { pathname } = request.nextUrl;
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/trpc') ||
    pathname.startsWith('/__clerk/') ||
    (request.headers.get('host') ?? '').startsWith('api.')
  );
}

function buildRegionBlockJson(place: string): NextResponse {
  const response = NextResponse.json(REGION_UNAVAILABLE_BODY, { status: 451 });
  response.headers.set('Content-Security-Policy', buildCspWithNonce(btoa(crypto.randomUUID())));
  response.headers.set('x-agi-region-block', place);
  return response;
}

function buildRegionBlockPage(request: NextRequest, place: string): NextResponse {
  const target = request.nextUrl.clone();
  target.pathname = REGION_UNAVAILABLE_PATH;
  target.search = '';
  // This rewrite renders a page. Returning early past buildCspResponse left it
  // as the one page the product serves with no Content-Security-Policy.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCspWithNonce(nonce, "'none'", request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.rewrite(target, {
    status: 451,
    request: { headers: requestHeaders },
  });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-agi-region-block', place);
  return response;
}

export const proxy: NextMiddleware = async (request, event) => {
  const refusal = regionBlock(request);
  if (refusal) return attachApiCors(request, refusal);

  const apiHostBounce = apiHostRedirect(request);
  if (apiHostBounce) return apiHostBounce;

  if (
    isProtectedAppRoute(request) &&
    !hasBrowserSessionCookie(request) &&
    request.nextUrl.pathname !== CHAT_ROOT_PATH
  ) {
    return buildSignedOutRedirect(request);
  }

  if (isPublicApiRoute(request)) {
    return attachApiCors(request, buildCspResponse(request));
  }

  if (
    request.nextUrl.pathname === '/' ||
    isIdentitySessionRoute(request) ||
    apiHostRewriteUsesClerk(request.nextUrl.pathname)
  ) {
    if (!identityAwareProxy) return attachApiCors(request, identityUnconfiguredResponse());
    const response = await identityAwareProxy(request, event);
    return response ? attachApiCors(request, response) : response;
  }

  return buildCspResponse(request);
};

// `/.well-known/workflow/` stays off this matcher. The local workflow world
// fails when proxy reads the callback body, and the hosted queue callback
// carries no inbound signature this app can check. Do not move those paths
// onto the session matcher. The routes run a posted payload with no check of
// their own, so they are safe only while the host keeps queue consumers off the
// public network, as Vercel does (WEB-WORKFLOW-CALLBACK-PLATFORM-TRUST-01); a
// container deployment must refuse them before it serves one.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|\\.well-known/workflow/|api/stripe-webhook|api/media/video/openrouter-webhook|api/mobile/iap/apple-notifications|api/mobile/iap/google-notifications|api/llm/v1/audio/transcriptions$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    '/((?!api/stripe-webhook$|api/media/video/openrouter-webhook$|api/mobile/iap/apple-notifications$|api/mobile/iap/google-notifications$|api/llm/v1/audio/transcriptions$)(?:api|trpc)(?:/.*)?)',
    '/__clerk/(.*)',
  ],
};
