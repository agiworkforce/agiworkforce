import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { requireCsrfToken } from '@/lib/csrf';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getSpendableCredits } from '@/lib/server/spendable-credits';
import { setUsageCreditsEnabled } from '@/lib/services/prepaid-credit-service';

const OverageRequestSchema = z.object({ enabled: z.boolean() }).strict();

async function overageResponse(db: DatabaseAdapter, userId: string) {
  const credits = await getSpendableCredits(db, userId);
  return NextResponse.json({
    enabled: credits.overageEnabled,
    available_microusd: credits.availableMicrousd ?? 0,
    on_hold: credits.onHold,
    self_serve: credits.selfServe,
  });
}

async function handleGetOverage(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'billing-payment-methods');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request);
  return overageResponse(db, userId);
}

async function handlePutOverage(request: NextRequest) {
  const { db, userId } = await getUserScopedDb(request);
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'billing-payment-methods');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = OverageRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.validation('Send { "enabled": true } or { "enabled": false }.');
  }

  if (!(await setUsageCreditsEnabled(db, userId, parsed.data.enabled))) {
    throw createError.serviceUnavailable('Your account could not be updated. Try again.');
  }

  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    request,
    detail: {
      resourceType: 'billing_overage',
      resourceName: parsed.data.enabled ? 'enabled' : 'disabled',
    },
  });
  logger.info({ userId, enabled: parsed.data.enabled }, 'Overage preference updated');

  return overageResponse(db, userId);
}

export const GET = withErrorHandler(handleGetOverage);
export const PUT = withErrorHandler(handlePutOverage);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) || new NextResponse(null, { status: 204 });
}
