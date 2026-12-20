import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { MAX_PURCHASABLE_SEATS, MIN_PURCHASABLE_SEATS } from '@agiworkforce/types';
import { IDEMPOTENCY_KEY_HEADER } from '@/lib/api-gateway-policy';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { invalidateActiveOrganizationCache } from '@/lib/server/request-context-cache';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { getStripeClient } from '@/lib/server/stripe-client';
import { previewSeatReduction, reduceTeamSeats } from '@/lib/services/team-seat-type-service';
import { requireTeamAdminAccess } from '../team-admin-access';

const SeatsSchema = z.coerce.number().int().min(MIN_PURCHASABLE_SEATS).max(MAX_PURCHASABLE_SEATS);

const PreviewQuerySchema = z.object({
  organizationId: z.string().uuid(),
  seats: SeatsSchema,
});

const ReduceBodySchema = z
  .object({
    organizationId: z.string().uuid(),
    seats: SeatsSchema,
    prorationDate: z.number().int().positive(),
  })
  .strict();

async function handlePreview(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-team-list');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request);
  const url = new URL(request.url);
  const parsed = PreviewQuerySchema.safeParse({
    organizationId: url.searchParams.get('organizationId'),
    seats: url.searchParams.get('seats'),
  });
  if (!parsed.success) {
    throw createError.validation('Invalid request', parsed.error.issues);
  }
  await requireTeamAdminAccess(db, userId, parsed.data.organizationId);

  const preview = await previewSeatReduction(getNeonDb(), getStripeClient(), {
    organizationId: parsed.data.organizationId,
    actorId: userId,
    seats: parsed.data.seats,
  });
  return NextResponse.json({ preview });
}

async function handleReduce(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'settings-team-patch');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId } = await getUserScopedDb(request);
  const parsed = ReduceBodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error.issues);
  }
  const { organizationId, seats, prorationDate } = parsed.data;
  await requireTeamAdminAccess(db, userId, organizationId);

  const idempotencyKey = request.headers.get(IDEMPOTENCY_KEY_HEADER)?.trim();
  if (!idempotencyKey) {
    throw createError.validation(`${IDEMPOTENCY_KEY_HEADER} header is required`);
  }

  const applied = await reduceTeamSeats(
    db,
    { privileged: getNeonDb(), stripe: getStripeClient() },
    { organizationId, actorId: userId, seats, prorationDate, idempotencyKey },
  );

  await invalidateActiveOrganizationCache(userId);
  logger.info({ userId, organizationId, seats }, 'Team seats reduced');
  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    request,
    organizationId,
    severity: 'warning',
    detail: {
      resourceType: 'organization',
      resourceId: organizationId,
      organizationId,
      source: 'seat_reduction',
      count: seats,
      status: 'reduced',
    },
  });

  return NextResponse.json({ seats: applied });
}

export const GET = withErrorHandler(handlePreview);
export const POST = withErrorHandler(handleReduce);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
