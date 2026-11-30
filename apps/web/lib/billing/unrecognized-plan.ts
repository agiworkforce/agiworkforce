import { NextResponse } from 'next/server';
import {
  BILLING_PLAN_UNRECOGNIZED_CODE,
  BILLING_PLAN_UNRECOGNIZED_MESSAGE,
  ErrorCode,
  errorCodeHttpStatus,
  type UnrecognizedBillingPlanError,
} from '@agiworkforce/types';
import { createError, type AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export interface UnrecognizedPlanContext {
  readonly userId?: string | null;
  readonly requestId?: string;
  readonly surface?: string;
}

/**
 * The operator's signal. A refusal below 500 never reaches error monitoring,
 * so this error-level line, tagged for reconciliation, is what an alert reads.
 * The stored spelling stays in the log and never in the response.
 */
function reportUnrecognizedPlan(
  error: Pick<UnrecognizedBillingPlanError, 'code'> & { raw?: unknown },
  context: UnrecognizedPlanContext,
): void {
  logger.error(
    {
      reconcile: BILLING_PLAN_UNRECOGNIZED_CODE,
      storedPlanSpelling: typeof error.raw === 'string' ? error.raw : undefined,
      ...(context.userId ? { userId: context.userId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
      ...(context.surface ? { surface: context.surface } : {}),
    },
    'Request refused: the stored plan key is not in the billing catalog and needs reconciling',
  );
}

/** The error-model refusal for a route behind the shared error handler. */
export function unrecognizedPlanAppError(
  error: Pick<UnrecognizedBillingPlanError, 'code'> & { raw?: unknown },
  context: UnrecognizedPlanContext = {},
): AppError {
  reportUnrecognizedPlan(error, context);
  return createError.billingPlanUnrecognized();
}

/** The same refusal in the OpenAI-shaped gateway's error body. */
export function unrecognizedPlanGatewayResponse(
  error: Pick<UnrecognizedBillingPlanError, 'code'> & { raw?: unknown },
  context: UnrecognizedPlanContext = {},
): NextResponse {
  reportUnrecognizedPlan(error, context);
  return NextResponse.json(
    {
      error: {
        message: BILLING_PLAN_UNRECOGNIZED_MESSAGE,
        type: 'invalid_request_error',
        code: BILLING_PLAN_UNRECOGNIZED_CODE,
      },
    },
    { status: errorCodeHttpStatus(ErrorCode.BILLING_PLAN_UNRECOGNIZED) },
  );
}
