import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { OperatorRegionMoveCompleteSchema } from '@agiworkforce/cloud-contracts';
import { DATA_REGION_IDS } from '@agiworkforce/compliance';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  RegionMoveNotRequestedError,
  completeOrganizationRegionMove,
  listPendingRegionMoves,
} from '@/lib/server/data-region';

// The shared contract carries the shape; the residency registry owns the region list.
const CompleteSchema = OperatorRegionMoveCompleteSchema.extend({
  region: z.enum(DATA_REGION_IDS),
}).strict();

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-security');
  if (rateLimitResponse) return rateLimitResponse;

  await requirePlatformAdmin(request);

  return NextResponse.json(
    { moves: await listPendingRegionMoves(getNeonDb()) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

async function handleComplete(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'admin-security');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await requirePlatformAdmin(request);

  const parsed = CompleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid region move completion', parsed.error.flatten());
  }

  try {
    const region = await completeOrganizationRegionMove({
      db: getNeonDb(),
      organizationId: parsed.data.organizationId,
      actorUserId: userId,
      target: parsed.data.region,
    });
    return NextResponse.json({ region });
  } catch (error) {
    if (error instanceof RegionMoveNotRequestedError) {
      throw createError.conflict(error.message);
    }
    throw error;
  }
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleComplete);
