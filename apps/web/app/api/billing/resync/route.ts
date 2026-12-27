import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { BillingResyncResponseSchema } from '@agiworkforce/cloud-contracts';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { BILLING_API_ROUTE_DEADLINE_MS } from '@/lib/deadline-policy';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { getStripeWebhookDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { raiseBillingFault } from '@/lib/services/billing-fault-alert';
import {
  resyncSubscriptionFromStripe,
  type ResyncOutcome,
} from '@/lib/support/actions/resync-subscription';

const CHECK_FAILED_MESSAGE =
  'Your payment could not be checked just now. Nothing was changed; please try again in a minute.';

/** A buyer whose plan did not come on asks us to look at their own payment again. */
async function handleResync(request: NextRequest): Promise<NextResponse> {
  const { userId } = await getUserScopedDb(request, { resolveOrganization: false });
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'portal');
  if (rateLimitResponse) return rateLimitResponse;

  let outcome: ResyncOutcome;
  try {
    // Applying a plan writes tables the user's own database role cannot, and waits
    // on Stripe inside its transaction, which is what the webhook's pool is for.
    outcome = await resyncSubscriptionFromStripe(getStripeWebhookDb(), {
      userId,
      source: 'billing_page',
    });
  } catch (error) {
    logger.error({ error, userId }, 'A paid plan could not be checked against Stripe');
    throw createError.serviceUnavailable(CHECK_FAILED_MESSAGE).asUserSafe();
  }

  if (outcome.kind !== 'refused') {
    return NextResponse.json(
      BillingResyncResponseSchema.parse({
        kind: outcome.kind,
        code: null,
        message: outcome.message,
      }),
    );
  }
  if (outcome.code === 'billing_unavailable') {
    throw createError.serviceUnavailable(CHECK_FAILED_MESSAGE).asUserSafe();
  }
  if (outcome.subscriptionId && outcome.code !== 'payment_processing') {
    await raiseBillingFault({
      key: `paid-plan-not-applied:${outcome.subscriptionId}`,
      event: 'billing_paid_plan_not_applied',
      summary: 'A customer asked for the plan they paid for and it could not be applied',
      subject: 'a paid plan could not be applied for a customer who is waiting',
      lines: [
        `Stripe subscription: ${outcome.subscriptionId}`,
        `Account: ${userId}`,
        `Reason: ${outcome.code} · ${outcome.message}`,
      ],
      nextStep:
        'Open the subscription in the Stripe Dashboard, compare its customer and payment with the account, and settle it with the customer.',
      detail: { stripeSubscriptionId: outcome.subscriptionId, userId, code: outcome.code },
    });
  }
  return NextResponse.json(
    BillingResyncResponseSchema.parse({
      kind: outcome.kind,
      code: outcome.code,
      message: outcome.message,
    }),
  );
}

export const POST = withCorsRoute(
  withErrorHandler(handleResync, {
    idempotencyKey: 'required',
    deadlineMs: BILLING_API_ROUTE_DEADLINE_MS,
    circuit: 'billing.resync',
  }),
);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) || new NextResponse(null, { status: 204 });
}
