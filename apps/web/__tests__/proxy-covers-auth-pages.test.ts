import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import {
  PRODUCT_ROUTE_PREFIXES,
  SESSION_AUTH_ROUTE_PREFIXES,
  routeMatcherPatterns,
} from '@agiworkforce/types/product-routes';
import { getIdentityProvider } from '../lib/server/identity';

/**
 * Every page that calls `getRequestIdentity()` must be covered by the proxy
 * matcher.
 *
 * `getRequestIdentity()` in a server component resolves from the session the
 * identity proxy established. On a route the proxy does not match, it cannot resolve, and the
 * `redirect()` the page meant to issue becomes an unhandled error instead, the
 * page answers 200 with an error boundary rather than sending the visitor to
 * sign in.
 *
 * That is not theoretical: `/operator`, the platform console that can read
 * every account, shipped missing from this list. It still refused access
 * because the page re-checks the operator allowlist, so nothing leaked, but a
 * signed-out visitor got a broken page instead of the sign-in gate, and the
 * proxy's session and CSP handling never ran for it.
 */

const APP = join(process.cwd(), 'app');

/**
 * Pages that legitimately call `getRequestIdentity()` while staying public. Each needs a
 * reason, because "it is public" is exactly what someone would write to silence
 * this test about a page that should not be.
 */
const PUBLIC_BY_DESIGN: Record<string, string> = {
  '/apps':
    'A public, indexed page that renders its signed-out explanation in the first response and reads the identity only to open the plugins settings section for a signed-in account; isIdentitySessionRoute matches it so the read resolves, and isProtectedAppRoute must not, or a signed-out visitor and every crawler would be redirected to sign in.',
  '/connectors':
    'A public, indexed page that renders its signed-out explanation in the first response and reads the identity only to open the connectors settings section for a signed-in account; isIdentitySessionRoute matches it so the read resolves, and isProtectedAppRoute must not, or a signed-out visitor and every crawler would be redirected to sign in.',
  '/skills':
    'A public, indexed page that renders its signed-out explanation in the first response and reads the identity only to open the skills settings section for a signed-in account; isIdentitySessionRoute matches it so the read resolves, and isProtectedAppRoute must not, or a signed-out visitor and every crawler would be redirected to sign in.',
  '/login':
    'The sign-in page itself. It reads the identity only to send an already-verified session on to its completion URL and treats a missing session as signed out; isIdentitySessionRoute matches it so the proxy never gates it.',
  '/signup':
    'The sign-up page itself. It reads the identity only to send an already-verified session on to its completion URL and treats a missing session as signed out; isIdentitySessionRoute matches it so the proxy never gates it.',
  '/signup/complete':
    'The sign-up landing itself, reached straight after the identity provider creates the account. It reads the identity only to send an account whose email address is still unconfirmed on to the sign-in completion step, and leaves a missing session to its recorder, which sends the visitor on; isIdentitySessionRoute matches it through /signup, and gating it would send a new account to sign in before its terms acceptance is recorded.',
  '/login/complete':
    'The sign-in landing itself. It is matched by isIdentitySessionRoute rather than isProtectedAppRoute, since gating it would make signing in impossible.',
  '/login/verify':
    'The Advanced Account Security step every refused session lands on. isIdentitySessionRoute matches it through /login, the page sends a missing session to /login itself, and its handoff branch is the browser half of the desktop sign-in, which runs before that browser holds a session, so gating it would break both.',
};

function pagesCallingAuth(dir: string, base = '', out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'api' || entry === '__tests__') continue;
    const full = join(dir, entry);

    if (statSync(full).isDirectory()) {
      const segment = entry.startsWith('(') && entry.endsWith(')') ? '' : `/${entry}`;
      pagesCallingAuth(full, base + segment, out);
      continue;
    }

    if (entry !== 'page.tsx' && entry !== 'layout.tsx') continue;
    if (/await getRequestIdentity\(\)/.test(readFileSync(full, 'utf8'))) out.push(base || '/');
  }
  return out;
}

const proxySource = readFileSync(join(process.cwd(), 'proxy.ts'), 'utf8');

/**
 * The route literals still written inline in one of the proxy's matchers.
 *
 * The product and session-auth prefixes moved to
 * `@agiworkforce/types/product-routes`, which the desktop shell reads too. What
 * stays inline here is proxy-only: share links, the marketing aliases and the
 * API surface.
 */
function inlinePatterns(name: string): string[] {
  const block = new RegExp(
    `${name} = (?:identityMiddleware\\.)?createRouteMatcher\\(\\[([\\s\\S]*?)\\]\\)`,
  ).exec(proxySource);
  const withoutComments = (block?.[1] ?? '').replace(/\/\/[^\n]*/g, '');
  return [...withoutComments.matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

const ORIGIN = 'https://agiworkforce.com';

/**
 * Asks the matcher the proxy builds rather than a translation of its pattern
 * dialect. The translation that stood here read `(.*)` as a segment boundary,
 * which the real matcher does not, so it agreed with the proxy by assumption.
 */
function proxyMatcher(patterns: string[]): (route: string) => boolean {
  const matches = getIdentityProvider().middleware.createRouteMatcher(patterns);
  return (route) => matches(new NextRequest(`${ORIGIN}${route}`));
}

describe('proxy covers every page that calls getRequestIdentity()', () => {
  const routes = [...new Set(pagesCallingAuth(APP))].filter((r) => !r.includes('['));
  const protectedPatterns = routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES);
  const isProtected = proxyMatcher(protectedPatterns);
  const hasIdentitySession = proxyMatcher([
    ...routeMatcherPatterns(SESSION_AUTH_ROUTE_PREFIXES),
    ...protectedPatterns,
    ...inlinePatterns('isIdentitySessionRoute'),
  ]);

  it('finds the pages to check', () => {
    expect(routes.length).toBeGreaterThan(3);
  });

  // The patterns above are only the ones the proxy enforces while it keeps
  // building them from the contract. If it goes back to its own list, this file
  // would be checking a set nothing reads.
  it('builds both matchers from the shared route contract', () => {
    expect(proxySource).toContain(
      'identityMiddleware.createRouteMatcher(\n  routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES),\n)',
    );
    expect(proxySource).toContain('...routeMatcherPatterns(SESSION_AUTH_ROUTE_PREFIXES),');
    expect(proxySource).toContain('...routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES),');
  });

  for (const route of [...routes].sort()) {
    it(`${route} is matched by the proxy, or is public with a stated reason`, () => {
      if (PUBLIC_BY_DESIGN[route]) {
        expect(PUBLIC_BY_DESIGN[route].length).toBeGreaterThan(40);
        return;
      }
      expect(
        isProtected(route),
        `${route} calls getRequestIdentity() but isProtectedAppRoute does not match it, so a signed-out visitor gets an error boundary instead of the sign-in gate`,
      ).toBe(true);
    });
  }

  it('hands an identity session to every page that reads the identity, public by design or not', () => {
    // A route the proxy protects but does not hand an identity session to would
    // redirect every visitor, signed in or not. A public one fails its read on
    // every request and serves a signed-in account the signed-out page, so a
    // stated reason above never stands in for the session.
    for (const route of routes) {
      expect(
        hasIdentitySession(route),
        `${route} reads the identity but gets no identity session`,
      ).toBe(true);
    }
  });
});

/**
 * The public MCP directory reads the identity through `isDirectoryVisitorSignedIn`,
 * which the scan above does not see, so its routes are checked by name. On a
 * route the proxy gives no session the read fails on every request, a signed-in
 * visitor is shown the sign-in call to action, and each visit logs an error.
 */
describe('the public MCP directory reads a session the proxy gives it', () => {
  const protectedPatterns = routeMatcherPatterns(PRODUCT_ROUTE_PREFIXES);
  const isProtected = proxyMatcher(protectedPatterns);
  const hasIdentitySession = proxyMatcher([
    ...routeMatcherPatterns(SESSION_AUTH_ROUTE_PREFIXES),
    ...protectedPatterns,
    ...inlinePatterns('isIdentitySessionRoute'),
  ]);

  it.each(['/connectors/mcp-directory', '/connectors/mcp-directory/io.github/slack'])(
    '%s has a session and stays public',
    (route) => {
      expect(hasIdentitySession(route)).toBe(true);
      expect(isProtected(route)).toBe(false);
    },
  );

  it('names every page that reads the visitor through the helper', () => {
    const readers = pagesCallingVisitor(APP);
    expect(readers).toEqual(['/connectors/mcp-directory', '/connectors/mcp-directory/[...id]']);
  });

  it('hands a session to every page that reads the visitor, whatever it is called', () => {
    for (const reader of pagesCallingVisitor(APP)) {
      const route = reader.replace(/\[\.\.\.[^\]]+\]/gu, 'a/b').replace(/\[[^\]]+\]/gu, 'a');
      expect(hasIdentitySession(route), `${reader} reads the visitor with no session`).toBe(true);
      expect(isProtected(route), `${reader} is public`).toBe(false);
    }
  });
});

function pagesCallingVisitor(dir: string, base = '', out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'api') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      const segment = entry.startsWith('(') && entry.endsWith(')') ? '' : `/${entry}`;
      pagesCallingVisitor(full, `${base}${segment}`, out);
      continue;
    }
    if (
      (entry === 'page.tsx' || entry === 'layout.tsx') &&
      /isDirectoryVisitorSignedIn\(/.test(readFileSync(full, 'utf8'))
    ) {
      out.push(base);
    }
  }
  return out.sort();
}
