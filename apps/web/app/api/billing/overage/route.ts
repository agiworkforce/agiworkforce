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

/** Null when the balance cannot be read: 0 would tell a buyer that their credits are gone. */
async function overageResponse(db: DatabaseAdapter, userId: string) {
  const credits = await getSpendableCredits(db, userId);
  if (credits.availableMicrousd === null) return null;
  return NextResponse.json({
    enabled: credits.overageEnabled,
    available_microusd: credits.availableMicrousd,
    on_hold: credits.onHold,
    self_serve: credits.selfServe,
  });
}

async function handleGetOverage(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'billing-payment-methods');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request);
  const response = await overageResponse(db, userId);
  if (!response) {
    throw createError.serviceUnavailable(
      'Your credit balance is not available right now. Try again.',
    );
  }
  return response;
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

  // The switch is saved by now, so an unread balance is left out instead of failing the request.
  return (await overageResponse(db, userId)) ?? NextResponse.json({ enabled: parsed.data.enabled });
}

export const GET = withErrorHandler(handleGetOverage);
export const PUT = withErrorHandler(handlePutOverage);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) || new NextResponse(null, { status: 204 });
}
