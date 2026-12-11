import 'server-only';

import type { AdControlsResponse } from '@agiworkforce/cloud-contracts';
import { headers } from 'next/headers';
import { NextRequest } from 'next/server';

import { adsAvailabilityForSubject, resolveAdsContext } from '@/lib/ads/availability';
import { hasAdsData, readAdControls } from '@/lib/ads/controls';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';

export interface AdsControlsAccess {
  /** Ads are on for this person. Off, the page shows history and the delete action only. */
  adsOn: boolean;
  controls: AdControlsResponse;
}

/**
 * The Ads controls page's availability rule, the same one the controls route
 * applies: ads on for this person, or the person still holds ads rows (then
 * history and delete only). It resolves the person, the surface and the plan
 * through the route's own gate helpers, from a request rebuilt from the page's
 * headers, so the page cannot say "on" where the route answers not-found.
 *
 * Null means the page is not found: signed out, ads off with no rows, or
 * anything unreadable. It fails closed.
 */
export async function resolveAdsControlsAccess(): Promise<AdsControlsAccess | null> {
  try {
    const requestHeaders = await headers();
    const host = requestHeaders.get('host') ?? 'localhost';
    const protocol = requestHeaders.get('x-forwarded-proto') ?? 'http';
    const request = new NextRequest(`${protocol}://${host}/settings/ads`, {
      headers: new Headers(requestHeaders),
    });
    const scoped = await getUserScopedDb(request);
    const context = await resolveAdsContext(request, scoped);
    const availability = await adsAvailabilityForSubject(context.subject);
    if (!availability.on && !(await hasAdsData(scoped.db, scoped.userId))) return null;
    return { adsOn: availability.on, controls: await readAdControls(scoped.db, scoped.userId) };
  } catch (error) {
    logger.warn({ error }, '[ads] controls page unavailable');
    return null;
  }
}
