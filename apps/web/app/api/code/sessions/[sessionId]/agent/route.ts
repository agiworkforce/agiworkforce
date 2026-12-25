import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  CLOUD_CODE_LIMITS,
  getBillingPlanPricing,
  getMinimumRequiredTier,
  getModelMetadataById,
  modelDisplayNameById,
  CLOUD_CODE_DEFAULT_TURN_MODE,
  CLOUD_CODE_TURN_MODES,
  CLOUD_CODE_TURN_STEP_BOUNDS,
  isCloudCodeTurnMode,
  isCloudCodeTurnStepBound,
} from '@agiworkforce/types';
import { CLOUD_CODE_TURN_STILL_RUNNING_CODE } from '@agiworkforce/cloud-contracts';
import { canAccessModel } from '@/lib/model-tiers';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { AppError, ErrorCode, createError } from '@/lib/errors';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  CloudCodeTurnStillRunningError,
  runCloudCodeTurn,
} from '@/lib/services/cloud-code-turn-transport';
import { CloudCodeModelMayTrainError } from '@/lib/services/cloud-code-agent-service';
import {
  ManagedUsageRequestError,
  parseManagedUsageIdempotencyKey,
} from '@/lib/services/managed-usage-request-service';
import { managedUsageErrorResponse } from '@/lib/services/cloud-code-route-errors';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { isManagedComputePrivateBetaEnabled } from '@/lib/managed-compute-gate';
import { MANAGED_COMPUTE_UNAVAILABLE_MESSAGE } from '@/lib/managed-compute-unavailable';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeAccess,
} from '@/lib/services/managed-compute-access';
import { rethrowCloudCodeError } from '@/lib/services/cloud-code-session-errors';
import { nameCodeSessionFromTask } from './lib/name-session';

export const runtime = 'nodejs';

/**
 * Same budget the managed agent stream asks for in
 * app/api/llm/v1/chat/completions/route.ts, the longest this codebase declares.
 *
 * This is the OUTER budget, and the agent loop's own budget sits under it:
 * cloud-code-agent-service.ts derives CLOUD_CODE_AGENT_TURN_BUDGET_MS from this
 * number minus a teardown reserve, so a long turn ends at the loop's `timeout`
 * stop reason with time left to settle its reservation, write its terminal row
 * and pause its sandbox, rather than at the platform kill, which runs no unwind
 * code. Next.js needs this to be a literal, so the two are kept in step by
 * hand; change one and change the other.
 */
export const maxDuration = 800;

const MAX_GOAL_LENGTH = CLOUD_CODE_LIMITS.task;

type RouteContext = { params: Promise<{ sessionId: string }> };

function modelNotOnPlanResponse(model: string): NextResponse {
  const modelName = modelDisplayNameById(model) ?? model;
  const requiredTier = getMinimumRequiredTier(model);
  return NextResponse.json(
    {
      error: {
        message: requiredTier
          ? `${modelName} needs the ${getBillingPlanPricing(requiredTier).label} plan. Choose a model your plan includes.`
          : `${modelName} is not available on your plan. Choose a model your plan includes.`,
        type: 'invalid_request_error',
        code: 'model_not_available',
        ...(requiredTier ? { requiredTier } : {}),
      },
    },
    { status: 403 },
  );
}

function rethrowRouteError(error: unknown): never {
  // A durable turn outlives this request. Saying so is the honest answer, and a
  // conflict is the status whose message reaches the reader intact.
  if (error instanceof CloudCodeTurnStillRunningError) {
    throw new AppError(ErrorCode.CONFLICT, error.message, 409, {
      reason: CLOUD_CODE_TURN_STILL_RUNNING_CODE,
    });
  }
  rethrowCloudCodeError(error);
}

async function handleAgentTurn(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const limited = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (limited) return limited;

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable('Managed Code is not enabled for this deployment');
  }
  if (!isManagedComputePrivateBetaEnabled()) {
    throw createError.capabilityUnavailable(MANAGED_COMPUTE_UNAVAILABLE_MESSAGE);
  }

  let idempotencyKey: string;
  try {
    idempotencyKey = parseManagedUsageIdempotencyKey(request.headers.get('idempotency-key'));
  } catch (error) {
    if (error instanceof ManagedUsageRequestError)
      return managedUsageErrorResponse(error, {
        db,
        userId,
        surface: authenticatedRequestSurface(request),
      });
    throw error;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw createError.validation('Invalid JSON request body');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw createError.validation('Request body must be an object');
  }
  const record = body as Record<string, unknown>;

  const goal = typeof record['goal'] === 'string' ? record['goal'].trim() : '';
  if (!goal || goal.length > MAX_GOAL_LENGTH || goal.includes('\0')) {
    throw createError.validation(
      `"goal" must be 1-${MAX_GOAL_LENGTH} characters and contain no null bytes`,
    );
  }
  const model = typeof record['model'] === 'string' ? record['model'].trim() : '';
  if (!model) throw createError.validation('"model" is required');
  const maxSteps = record['maxSteps'] ?? null;
  if (maxSteps !== null && !isCloudCodeTurnStepBound(maxSteps)) {
    throw createError.validation(
      `"maxSteps" must be one of ${CLOUD_CODE_TURN_STEP_BOUNDS.join(', ')}`,
    );
  }
  const mode = record['mode'] ?? CLOUD_CODE_DEFAULT_TURN_MODE;
  if (!isCloudCodeTurnMode(mode)) {
    throw createError.validation(`"mode" must be one of ${CLOUD_CODE_TURN_MODES.join(', ')}`);
  }
  if (!getModelMetadataById(model)) {
    throw createError.validation('"model" must name a model from the catalog');
  }

  const { sessionId } = await context.params;
  const entitlement = await resolveEntitlementBundle(db, userId);
  const accessDecision = await evaluateManagedComputeAccess(
    db,
    userId,
    entitlement.subscription,
    authenticatedRequestSurface(request),
    { request },
    'code',
  );
  const accessGateResponse = buildManagedComputeAccessGateResponse(accessDecision);
  if (accessGateResponse) return accessGateResponse;
  const planTier = entitlement.plan;
  if (!canAccessModel(model, planTier)) return modelNotOnPlanResponse(model);

  try {
    const result = await runCloudCodeTurn({
      db,
      owner: { userId, organizationId },
      sessionId,
      goal,
      model,
      planTier,
      idempotencyKey,
      signal: request.signal,
      maxSteps,
      mode,
    });
    await nameCodeSessionFromTask({ db, owner: { userId, organizationId }, sessionId, goal });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ManagedUsageRequestError)
      return managedUsageErrorResponse(error, {
        db,
        userId,
        surface: authenticatedRequestSurface(request),
      });
    if (error instanceof CloudCodeModelMayTrainError) {
      return NextResponse.json(
        {
          error: { message: error.message, type: 'invalid_request_error', code: 'model_may_train' },
        },
        { status: 403 },
      );
    }
    rethrowRouteError(error);
  }
}

export const POST = withErrorHandler(handleAgentTurn);
