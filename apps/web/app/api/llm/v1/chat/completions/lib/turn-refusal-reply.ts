import 'server-only';

import { NextResponse } from 'next/server';
import { FREE_ALLOWANCE_EXHAUSTED_CODE, type FreeLimit } from '@agiworkforce/cloud-contracts';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import {
  FREE_MODEL_PROMOTION_LIMIT_CODE,
  FREE_MODEL_PROMOTION_LIMIT_STATUS,
} from '@/lib/server/free-model-promotion';
import { FREE_LANE_RECOVERY } from '@/lib/services/free-lane/stage';
import { freeTrialRetryAfterSeconds } from '@/lib/services/free-trial-service';
import {
  createManagedUsageErrorBody,
  type ManagedQuotaRecovery,
  type ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';
import { FREE_MODEL_PROMOTION_LIMIT_MESSAGE, type UpstreamErrorShape } from './upstream-error-copy';

/**
 * What a turn that was refused before any answer replies with: the status, and an error that names
 * the limit, when it resets and what helps. It is data, so a run that found the limit while its
 * stream was open can hand it to the request that still has its status to give.
 */
export interface TurnRefusalReply {
  status: number;
  error: { message: string; code: string } & Record<string, unknown>;
  retryAfterSeconds?: number;
}

const RESERVATION_PERIOD_EXHAUSTED_CODE = 'insufficient_credits';
const MS_PER_SECOND = 1_000;

export function usageRefusalReply(
  refusal: ManagedUsageRequestError,
  recovery: ManagedQuotaRecovery | null,
): TurnRefusalReply {
  const type =
    refusal.code === RESERVATION_PERIOD_EXHAUSTED_CODE
      ? 'insufficient_quota'
      : 'invalid_request_error';
  return {
    status: refusal.status,
    error: createManagedUsageErrorBody(refusal, type, recovery).error,
  };
}

/**
 * Every Free refusal shares one code; `reason` says which limit it was, so a client can word the
 * account's own cap (`FREE_ACCOUNT_CAP_REFUSAL_REASON`) apart from a Free program stop such as the
 * shared daily limit, without reading the sentence.
 */
export function freeBudgetReply(
  refusal: ManagedUsageRequestError,
  recovery: ManagedQuotaRecovery | null,
  reason: string,
): TurnRefusalReply {
  const retryAfterSeconds = freeTrialRetryAfterSeconds(
    refusal.retryAt ?? refusal.limitContext?.resetsAt ?? null,
  );
  return {
    status: refusal.status,
    error: {
      ...createManagedUsageErrorBody(refusal, 'insufficient_quota', recovery).error,
      // The ways out of a full pool: an upgrade or an own key.
      ...(refusal.retryAt ? { recovery: FREE_LANE_RECOVERY } : {}),
      reason,
      trial: { model: FREE_TRIAL_MODEL },
    },
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  };
}

export function freeModelPromotionLimitReply(): TurnRefusalReply {
  return {
    status: FREE_MODEL_PROMOTION_LIMIT_STATUS,
    error: {
      message: FREE_MODEL_PROMOTION_LIMIT_MESSAGE,
      type: 'invalid_request_error',
      code: FREE_MODEL_PROMOTION_LIMIT_CODE,
    },
  };
}

function sharedPoolFreeLimit(requestedModel: string, shape: UpstreamErrorShape): FreeLimit {
  return {
    model: requestedModel,
    reason: 'shared_pool_used',
    ...(shape.retryAfterSeconds !== undefined
      ? {
          resets_at: new Date(Date.now() + shape.retryAfterSeconds * MS_PER_SECOND).toISOString(),
        }
      : {}),
  };
}

export function upstreamErrorReply(
  shape: UpstreamErrorShape,
  input: { retryable: boolean; requestedModel: string },
): TurnRefusalReply {
  return {
    status: shape.status,
    error: {
      message: shape.message,
      type: shape.type,
      code: shape.code,
      retryable: input.retryable,
      ...(shape.code === FREE_ALLOWANCE_EXHAUSTED_CODE
        ? {
            recovery: FREE_LANE_RECOVERY,
            free_limit: sharedPoolFreeLimit(input.requestedModel, shape),
          }
        : {}),
    },
    ...(shape.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: shape.retryAfterSeconds }),
  };
}

export function turnRefusalResponse(
  { status, error, retryAfterSeconds }: TurnRefusalReply,
  headers: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { error },
    {
      status,
      headers: {
        ...headers,
        ...(retryAfterSeconds === undefined ? {} : { 'Retry-After': String(retryAfterSeconds) }),
      },
    },
  );
}
