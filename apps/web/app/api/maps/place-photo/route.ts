import 'server-only';

import { randomUUID } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';
import {
  PLACES_CARD_PHOTO_REFERENCE_MAX_LENGTH,
  resolveFeatureRate,
  type RateCardFeature,
} from '@agiworkforce/types';
import { getClerkAuthUser } from '@/lib/api-auth';
import { getSecurityHeaders, handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import {
  PLACE_PHOTO_DEFAULT_WIDTH_PX,
  PLACE_PHOTO_DETAIL_WIDTH_PX,
  PLACE_PHOTO_REFERENCE_PARAM,
  PLACE_PHOTO_THUMBNAIL_WIDTH_PX,
  PLACE_PHOTO_WIDTH_PARAM,
} from '@agiworkforce/cloud-contracts';
import { logger } from '@/lib/logger';
import { createGooglePlacesProvider } from '@/lib/places/google-places-provider';
import { withRateLimit } from '@/lib/rate-limit';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';

export const runtime = 'nodejs';

const PHOTO_CACHE_CONTROL = 'private, max-age=86400';

const PLACE_PHOTO_FEATURE = 'places_photo' satisfies RateCardFeature;
const PLACE_PHOTO_COST_SOURCE_PREFIX = 'places_photo';

/** The widths the web and mobile cards ask for, smallest first. */
const PUBLISHED_WIDTHS_PX = [PLACE_PHOTO_THUMBNAIL_WIDTH_PX, PLACE_PHOTO_DETAIL_WIDTH_PX].sort(
  (a, b) => a - b,
);

/**
 * Any other width is rounded up to the next published one, so a caller cannot
 * turn one photo into many distinct billed fetches by varying the width.
 */
function parseWidth(raw: string | null): number {
  const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10);
  const requested = Number.isInteger(parsed) ? parsed : PLACE_PHOTO_DEFAULT_WIDTH_PX;
  return PUBLISHED_WIDTHS_PX.find((width) => width >= requested) ?? PUBLISHED_WIDTHS_PX.at(-1)!;
}

/**
 * Each delivered photo is a billed provider request. Nobody is charged for it,
 * so the cost row is the only place the spend is seen.
 */
async function recordPhotoCost(input: {
  userId: string;
  provider: string;
  maxWidthPx: number;
}): Promise<void> {
  const rate = resolveFeatureRate(PLACE_PHOTO_FEATURE);
  const providerCostMicrousd = rate.providerCogsMicrousd ?? 0;
  if (!(providerCostMicrousd > 0)) {
    logger.error(
      { feature: PLACE_PHOTO_FEATURE },
      '[places] place photo has no provider rate; its cost is not recorded',
    );
    return;
  }
  await recordSettledProviderCost({
    userId: input.userId,
    provider: input.provider,
    actualCostCents: ledgerCentsFromMicrousd(providerCostMicrousd),
    providerEstimatedCostMicrousd: providerCostMicrousd,
    customerCanonicalMicrousd: 0,
    billedCents: 0,
    feature: PLACE_PHOTO_FEATURE,
    sourceRef: `${PLACE_PHOTO_COST_SOURCE_PREFIX}:${randomUUID()}`,
    taskOutcome: 'delivered',
    usage: {
      operation: 'tool',
      tool: PLACE_PHOTO_FEATURE,
      requests: 1,
      maxWidthPx: input.maxWidthPx,
    },
  });
}

async function handleGetPlacePhoto(request: NextRequest): Promise<NextResponse> {
  const preflight = handleCorsPreflightRequest(request);
  if (preflight) return preflight;

  const { userId } = await getClerkAuthUser(request);

  const limited = await withRateLimit(request, 'place-photo', `user:${userId}`);
  if (limited) return limited;

  const reference = request.nextUrl.searchParams.get(PLACE_PHOTO_REFERENCE_PARAM) ?? '';
  if (reference.length === 0 || reference.length > PLACES_CARD_PHOTO_REFERENCE_MAX_LENGTH) {
    return NextResponse.json({ error: 'Unknown photo.' }, { status: 400 });
  }

  const provider = createGooglePlacesProvider();
  if (!provider.configured()) {
    return NextResponse.json({ error: 'Place photos are unavailable.' }, { status: 404 });
  }

  const maxWidthPx = parseWidth(request.nextUrl.searchParams.get(PLACE_PHOTO_WIDTH_PARAM));
  const outcome = await provider.photo({ reference, maxWidthPx });

  if (!outcome.ok) {
    return NextResponse.json(
      { error: 'Place photo unavailable.' },
      { status: outcome.errorCode === 'invalid_tool_input' ? 400 : 502 },
    );
  }

  await recordPhotoCost({ userId, provider: provider.id, maxWidthPx });

  return new NextResponse(outcome.body, {
    status: 200,
    headers: {
      ...getSecurityHeaders(),
      'Content-Type': outcome.contentType,
      'Content-Length': String(outcome.body.byteLength),
      'Cache-Control': PHOTO_CACHE_CONTROL,
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
}

const getWithErrors = withErrorHandler(handleGetPlacePhoto);

export const GET = withCorsRoute(getWithErrors);

export function OPTIONS(request: NextRequest): NextResponse {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}
