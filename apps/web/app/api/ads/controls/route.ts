import 'server-only';

import { AdControlsUpdateSchema } from '@agiworkforce/cloud-contracts';
import { NextResponse, type NextRequest } from 'next/server';

import { readAdControls } from '@/lib/ads/controls';
import { updateAdPreferences } from '@/lib/ads/preferences';
import { openAdsRoute } from '@/lib/ads/route-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** History, hidden ads and hidden topics. Reachable while ads are off for a person who still holds ads data. */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const gate = await openAdsRoute(request, {
    rateLimitKey: 'ads-controls',
    mutating: false,
    ownedRows: true,
    scopedDb: getUserScopedDb,
  });
  if ('response' in gate) return gate.response as NextResponse;
  return NextResponse.json(await readAdControls(gate.open.scoped.db, gate.open.scoped.userId), {
    headers: NO_STORE,
  });
}

/** Unhide an ad, hide or show a topic. With ads off it is not found: nothing here may create ad data. */
async function handlePatch(request: NextRequest): Promise<NextResponse> {
  const gate = await openAdsRoute(request, {
    rateLimitKey: 'ads-controls',
    mutating: true,
    ownedRows: false,
    scopedDb: getUserScopedDb,
  });
  if ('response' in gate) return gate.response as NextResponse;

  const update = AdControlsUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!update.success) throw createError.badRequest('Invalid ads controls update');

  const { db, userId } = gate.open.scoped;
  await updateAdPreferences(db, userId, update.data);
  return NextResponse.json(await readAdControls(db, userId), { headers: NO_STORE });
}

export const GET = withErrorHandler(handleGet);
export const PATCH = withErrorHandler(handlePatch);
