import { COMPANY_SITE_NAME, PRODUCT_BRAND } from '@agiworkforce/types';
import {
  AUTH_ROUTE_PREFIXES,
  PRODUCT_ROUTE_PREFIXES,
  SIGN_IN_ENTRY_ROUTES,
} from '@agiworkforce/types/product-routes';

import { CONTACT_EMAIL, LEGAL_ENTITY } from '@/lib/legal-constants';

export const CANONICAL_SITE_URL = 'https://agiworkforce.com';

export const SITE_URL = (process.env['NEXT_PUBLIC_APP_URL'] ?? CANONICAL_SITE_URL).replace(
  /\/$/,
  '',
);

/** The wordmark. Authenticator entries and passkey prompts store it, so it does not change with search copy. */
export const SITE_NAME = PRODUCT_BRAND;

/** The name search results, share cards and structured data use: the one people write and search for. */
export const SITE_DISPLAY_NAME = COMPANY_SITE_NAME;

export const SITE_ALTERNATE_NAMES = [PRODUCT_BRAND, new URL(CANONICAL_SITE_URL).hostname] as const;

export const SITE_LEGAL_NAME = LEGAL_ENTITY;

export const OG_IMAGE_PATH = '/api/og';

export const OG_IMAGE = {
  url: `${OG_IMAGE_PATH}?v=2`,
  width: 1200,
  height: 630,
  alt: `${COMPANY_SITE_NAME}: models from OpenAI, Anthropic, Google and more in one AI workspace, beside a preview of the chat`,
} as const;

export const OG_IMAGE_URL = `${SITE_URL}${OG_IMAGE.url}`;

export const SUPPORT_EMAIL = CONTACT_EMAIL;

const NON_ROUTE_DISALLOW = [
  '/api/',
  '/dashboard/',
  '/account/',
  '/user',
  '/dev/',
  '/qa-artifacts',
] as const;

/**
 * robots.txt matches by plain string prefix, so a bare `/open` would also
 * block `/openapi.json`. Each product and auth prefix is therefore spelled at
 * the segment boundary the proxy uses: the route itself, the route with a
 * query, and everything beneath it.
 */
function segmentBoundaryPatterns(prefix: string): string[] {
  return [`${prefix}$`, `${prefix}?`, `${prefix}/`];
}

const SIGN_IN_ENTRIES: ReadonlySet<string> = new Set(SIGN_IN_ENTRY_ROUTES);

/**
 * Sign-in entry pages stay crawlable. Each renders with noindex or redirects to
 * a page that does, and a crawler obeys a noindex only on a page it may fetch;
 * blocking `/login`, which every marketing page links to, would let its bare
 * URL appear in results. The rest of the sign-in flow (callbacks, device and
 * phone handoffs, the identity provider's own path) is blocked.
 */
const SIGN_IN_FLOW_BEHIND_ENTRY = AUTH_ROUTE_PREFIXES.filter(
  (prefix) => !SIGN_IN_ENTRIES.has(prefix),
);

/**
 * Paths no crawler should fetch: the signed-in product the proxy sends a
 * signed-out visitor away from, the sign-in flow behind its entry pages, and
 * non-page paths.
 */
export const DISALLOW_APP: readonly string[] = [
  ...NON_ROUTE_DISALLOW,
  ...[...PRODUCT_ROUTE_PREFIXES, ...SIGN_IN_FLOW_BEHIND_ENTRY].flatMap(segmentBoundaryPatterns),
];

export function absoluteUrl(path: string): string {
  if (!path || path === '/') return SITE_URL;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
