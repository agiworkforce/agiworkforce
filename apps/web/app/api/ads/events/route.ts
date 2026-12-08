import 'server-only';

import { AdEventRequestSchema } from '@agiworkforce/cloud-contracts';
import { NextResponse, type NextRequest } from 'next/server';

import { recordAdEvent } from '@/lib/ads/events';
import { openAdsRoute } from '@/lib/ads/route-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';

export const runtime = 'nodejs';

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const gate = await openAdsRoute(request, {
    rateLimitKey: 'ads-event',
    mutating: true,
    ownedRows: false,
    scopedDb: getUserScopedDb,
  });
  if ('response' in gate) return gate.response as NextResponse;

  const event = AdEventRequestSchema.safeParse(await request.json().catch(() => null));
  if (!event.success) throw createError.badRequest('Invalid ads event');

  const outcome = await recordAdEvent(gate.open.scoped.db, gate.open.scoped.userId, event.data);
  if (outcome === 'unknown_decision') throw createError.notFound('Not found');
  return new NextResponse(null, { status: 204 });
}

export const POST = withErrorHandler(handlePost);
