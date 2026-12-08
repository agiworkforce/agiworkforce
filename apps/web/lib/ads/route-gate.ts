import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';

import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { withRateLimit, type RateLimitKey } from '@/lib/rate-limit';
import type { getUserScopedDb, UserScopedDb } from '@/lib/server/rls-db';

import {
  adsAvailabilityForSubject,
  adsSwitchesPresent,
  resolveAdsContext,
  type AdsAvailability,
  type AdsRequestContext,
} from './availability';
import { hasAdsData } from './controls';

export interface AdsGateOptions {
  rateLimitKey: Extract<RateLimitKey, 'ads-decision' | 'ads-event' | 'ads-controls'>;
  /** The request changes something: it must carry a CSRF token or a verified bearer. */
  mutating: boolean;
  /**
   * The person's own ads data stays reachable: the route is also open when ads
   * are off for them, provided they still hold a row in any of the four
   * per-user tables. A right to see and delete one's data outranks the switch.
   */
  ownedRows: boolean;
  /**
   * The route's own row-level-security handle, `getUserScopedDb`. Passed in so
   * the route file names the client it reads through, which is what the /trust
   * isolation count measures.
   */
  scopedDb: typeof getUserScopedDb;
}

export interface AdsGateOpen {
  scoped: UserScopedDb;
  context: AdsRequestContext;
  availability: AdsAvailability;
}

export type AdsGateResult = { open: AdsGateOpen } | { response: NextResponse | Response };

const notFound = () => createError.notFound('Not found');

/**
 * The first thing every ads route does. It runs in two stages so that, with the
 * master switch absent or killed, every caller (signed in, signed out or
 * holding an API key) gets the standard not-found answer before anything about
 * the request is read: no authentication, no CSRF check, no rate limit, no body.
 *
 * The one exception is a route that must stay reachable for a person's own
 * data. With the switch absent it authenticates first, answers not-found for
 * anyone it cannot authenticate and for anyone holding no ads rows, and only
 * then applies its CSRF and rate-limit checks.
 */
export async function openAdsRoute(
  request: NextRequest,
  options: AdsGateOptions,
): Promise<AdsGateResult> {
  const switchesPresent = await adsSwitchesPresent();
  if (!switchesPresent && !options.ownedRows) throw notFound();

  const preflight = async (): Promise<Response | null> => {
    if (options.mutating) {
      const csrf = await requireCsrfToken(request);
      if (csrf) return csrf;
    }
    return withRateLimit(request, options.rateLimitKey);
  };

  if (switchesPresent) {
    const refused = await preflight();
    if (refused) return { response: refused };
  }

  let scoped: UserScopedDb;
  try {
    scoped = await options.scopedDb(request);
  } catch (error) {
    // An absent switch must not tell a stranger the route exists.
    if (!switchesPresent) throw notFound();
    throw error;
  }

  const context = await resolveAdsContext(request, scoped);
  const availability = await adsAvailabilityForSubject(context.subject);
  if (!availability.on) {
    if (!options.ownedRows || !(await hasAdsData(scoped.db, scoped.userId))) throw notFound();
  }

  if (!switchesPresent) {
    const refused = await preflight();
    if (refused) return { response: refused };
  }
  return { open: { scoped, context, availability } };
}
