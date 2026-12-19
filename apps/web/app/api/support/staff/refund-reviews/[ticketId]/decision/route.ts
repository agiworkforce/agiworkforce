import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { withErrorHandler } from '@/lib/error-handler';
import { AppError, ErrorCode, createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { RefundReviewRefusal, decideRefundReview } from '@/lib/support/actions/refund-review';

import {
  NO_STORE,
  dispatchNotificationsAfterResponse,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../../desk-http';
import {
  SupportRefundReviewDecisionRequestSchema,
  type SupportRefundReviewDecisionResponse,
} from '@agiworkforce/cloud-contracts/support';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REFUSAL_CODE: Readonly<
  Record<RefundReviewRefusal['status'], (typeof ErrorCode)[keyof typeof ErrorCode]>
> = {
  400: ErrorCode.VALIDATION_ERROR,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
};

/**
 * Finance (within its limits) or the CEO decides a refund on a support case. The
 * refund engine checks the capability again, the limits, the step-up proof bound to the
 * request, and that the request is still undecided, so a repeated click refunds once.
 */
async function handleDecision(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: true, capability: 'billing.refund' });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const parsed = SupportRefundReviewDecisionRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('The refund decision is not complete', parsed.error.flatten());
  }

  try {
    const result = await decideRefundReview(getNeonDb(), {
      ticketId,
      ...parsed.data,
      auth,
      request,
    });
    dispatchNotificationsAfterResponse();
    const body: SupportRefundReviewDecisionResponse = {
      outcome: result.outcome,
      review: result.request,
      replayed: result.replayed,
    };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof RefundReviewRefusal) {
      throw new AppError(REFUSAL_CODE[error.status], error.message, error.status, {
        reason: error.code,
      }).asUserSafe();
    }
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleDecision);
