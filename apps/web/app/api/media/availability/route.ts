import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { ManagedMediaModelAvailabilityReply } from '@agiworkforce/cloud-contracts';
import { findRoutingSlotModel } from '@agiworkforce/types';
import { getClerkAuthUser } from '@/lib/api-auth';
import { handleCorsPreflightRequest, getSecurityHeaders, withCorsRoute } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';
import { chosenMediaModel } from '@/lib/server/platform-services';
import { resolveMediaModelAvailability } from '@/lib/services/media-model-availability-service';
import { resolveUserMediaModelPreferences } from '@/lib/services/user-routing-preferences';

export const runtime = 'nodejs';

/** The person's saved models; an unreadable store names none, so the list still answers. */
async function savedMediaModels(userId: string) {
  try {
    const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
    return await resolveUserMediaModelPreferences(db, userId);
  } catch {
    return { imageModel: null, videoModel: null };
  }
}

async function handleGetAvailability(request: NextRequest): Promise<NextResponse> {
  const preflight = handleCorsPreflightRequest(request);
  if (preflight) return preflight;

  const limited = await withRateLimit(request, 'model-catalog');
  if (limited) return limited;

  const { userId } = await getClerkAuthUser(request);
  const [saved, image, video] = await Promise.all([
    savedMediaModels(userId),
    chosenMediaModel('image'),
    chosenMediaModel('video'),
  ]);

  const availability: ManagedMediaModelAvailabilityReply = resolveMediaModelAvailability(
    {},
    {
      image: saved.imageModel ?? image ?? findRoutingSlotModel('image_generation'),
      video: saved.videoModel ?? video ?? findRoutingSlotModel('video_generation'),
    },
  );
  return NextResponse.json(availability);
}

const getWithErrors = withErrorHandler(handleGetAvailability);

export const GET = withCorsRoute(async (request: NextRequest) => {
  const response = await getWithErrors(request);
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
});

export function OPTIONS(request: NextRequest): NextResponse {
  const response =
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}
