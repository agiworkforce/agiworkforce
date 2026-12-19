import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { OpenDisputeResponseSchema } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { handleCorsPreflightRequest } from '@/lib/cors';

interface OpenDisputeRow {
  amount_cents: string | number;
  currency: string;
  reason: string | null;
  opened_at: string | Date;
}

/**
 * The caller's open card dispute, read only. A dispute hold keeps the
 * subscription row looking like a failed payment, so the Billing page needs
 * this to say what is actually happening. RLS limits the rows to the caller.
 */
async function handleGetDispute(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'billing-invoices');
  if (rateLimitResponse) return rateLimitResponse;

  let scoped: Awaited<ReturnType<typeof getUserScopedDb>>;
  try {
    scoped = await getUserScopedDb(request, { resolveOrganization: false });
  } catch (authError) {
    if (isAuthGateRefusal(authError)) return unauthorizedResponseFor(authError);
    throw createError.unauthorized('Authentication required');
  }

  try {
    const rows = await scoped.db.query<OpenDisputeRow>(
      `select amount_cents, currency, reason, opened_at
         from public.billing_disputes
        where user_id = $1 and outcome = 'open'
        order by opened_at desc
        limit 1`,
      [scoped.userId],
    );
    const row = rows[0];
    return NextResponse.json(
      OpenDisputeResponseSchema.parse({
        dispute: row
          ? {
              amountCents: Number(row.amount_cents),
              currency: row.currency,
              reason: row.reason,
              openedAt: new Date(row.opened_at).toISOString(),
            }
          : null,
      }),
    );
  } catch (error) {
    logger.error({ error, userId: scoped.userId }, 'Reading the open dispute failed');
    throw createError
      .serviceUnavailable('Your dispute status could not be loaded. Please try again.')
      .asUserSafe();
  }
}

export const GET = withErrorHandler(handleGetDispute);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) || new NextResponse(null, { status: 204 });
}
