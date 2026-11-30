import { NextRequest, NextResponse } from 'next/server';

import {
  ManagedEmbeddingsRequestSchema,
  toEmbeddingInputs,
  type ManagedEmbeddingsResponse,
} from '@agiworkforce/cloud-contracts';
import {
  getModels,
  getModelMetadataById,
  type ModelMetadata,
  isFlagshipModel,
} from '@agiworkforce/types';

import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { withRateLimit } from '@/lib/rate-limit';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
} from '@/lib/managed-compute-gate';
import { buildManagedRouteGateResponse } from '@/lib/server/managed-cloud-routing/route-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { requireCsrfToken } from '@/lib/csrf';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getCorsHeaders, getSecurityHeaders, handleCorsPreflightRequest } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { MODEL_MAY_TRAIN_MESSAGE } from '@/lib/server/provider-training-opt-out';
import { sideCallProviderAllowed } from '@/lib/server/side-call-training-policy';
import { embedTextsWithGoogle, GoogleEmbeddingError } from '@/lib/server/google-embeddings';
import { estimateEmbeddingCostMicrousd } from '@/lib/services/retrieval-embedding-service';
import { requireCurrentUserId } from '@/lib/server/neon-chat';
import { resolveServerProviderCredentials } from '@/lib/services/provider-adapter-service';
import {
  ManagedUsageRequestError,
  createManagedUsageErrorBody,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  markManagedUsageProviderStarted,
  parseManagedUsageIdempotencyKey,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeSubscriptionAccess,
} from '@/lib/services/managed-compute-access';

function managedUsageErrorResponse(
  request: NextRequest,
  error: ManagedUsageRequestError,
): NextResponse {
  return NextResponse.json(
    createManagedUsageErrorBody(
      error,
      error.status === 402 || error.status === 429 ? 'insufficient_quota' : 'invalid_request_error',
    ),
    {
      status: error.status,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    },
  );
}

function estimateTokens(inputs: readonly string[]): number {
  const characters = inputs.reduce((total, input) => total + input.length, 0);
  return Math.max(1, Math.ceil(characters / 4));
}

function resolveEmbeddingModel(requested: string | undefined): ModelMetadata {
  const embeddingModels = getModels({ modelTypes: ['embedding'] });
  if (embeddingModels.length === 0) {
    throw createError.serviceUnavailable('No embedding model is available.');
  }

  if (!requested) return embeddingModels[0]!;

  const model = getModelMetadataById(requested);
  if (!model || model.modelType !== 'embedding') {
    throw createError.validation(
      `Unknown embedding model. Available: ${embeddingModels.map((entry) => entry.id).join(', ')}.`,
    );
  }
  return model;
}

async function embedWithGoogle(
  inputs: readonly string[],
  model: ModelMetadata,
): Promise<number[][]> {
  const apiKey = resolveServerProviderCredentials('google')?.apiKey;
  if (!apiKey) {
    throw createError.serviceUnavailable('Embeddings are not configured on this deployment.');
  }
  try {
    return await embedTextsWithGoogle({
      apiKey,
      providerModelId: model.apiModelId ?? model.id,
      inputs,
    });
  } catch (error) {
    if (error instanceof GoogleEmbeddingError) {
      throw createError.serviceUnavailable(
        error.status === null
          ? 'The embedding provider returned an incomplete result set.'
          : 'The embedding provider rejected the request.',
      );
    }
    throw error;
  }
}

async function handleEmbeddings(request: NextRequest): Promise<Response> {
  const userId = await requireCurrentUserId(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const ageGateResponse = await buildAdultEligibilityGateResponse({
    userId,
    request,
    gate: 'embeddings',
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
  if (ageGateResponse) return ageGateResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse)
    return NextResponse.json(await rateLimitResponse.json(), {
      status: rateLimitResponse.status,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Request body must be JSON.');
  }

  const parsed = ManagedEmbeddingsRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw createError.validation('Invalid embeddings request', parsed.error);
  }

  const inputs = toEmbeddingInputs(parsed.data.input);
  const model = resolveEmbeddingModel(parsed.data.model);
  const managedGateResponse = buildManagedComputeGateResponse(
    request,
    { provider: model.provider, model: model.id, feature: 'embeddings' },
    { ...getCorsHeaders(request), ...getSecurityHeaders() },
  );
  if (managedGateResponse) return managedGateResponse;

  const policyGateResponse = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    {
      provider: model.provider,
      model: model.id,
      feature: 'embeddings',
      surface: authenticatedRequestSurface(request),
    },
    { ...getCorsHeaders(request), ...getSecurityHeaders() },
  );
  if (policyGateResponse) return policyGateResponse;

  // The workspace budget, checked before any credit is reserved so a turn
  // that a spend cap will refuse never spends anything first.
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;

  const modelPolicyResponse = await buildManagedRouteGateResponse(
    userId,
    request,
    { provider: String(model.provider), modelId: model.id },
    { ...getCorsHeaders(request), ...getSecurityHeaders() },
  );
  if (modelPolicyResponse) return modelPolicyResponse;

  if (!(await sideCallProviderAllowed(null, userId, String(model.provider)))) {
    return NextResponse.json(
      {
        error: {
          message: MODEL_MAY_TRAIN_MESSAGE,
          type: 'invalid_request_error',
          code: 'model_may_train',
        },
      },
      { status: 403, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }

  const estimatedTokens = estimateTokens(inputs);

  let reservation: ManagedUsageRequestReservation;
  try {
    const idempotencyKey = parseManagedUsageIdempotencyKey(request.headers.get('Idempotency-Key'));
    const scoped = await getUserScopedDb(request);
    if (scoped.userId !== userId) {
      throw new ManagedUsageRequestError('Managed usage tenant mismatch.', 403, 'tenant_mismatch');
    }
    const entitlement = await resolveEntitlementBundle(scoped.db, userId);
    const subscriptionAccess = await evaluateManagedComputeSubscriptionAccess(
      scoped.db,
      userId,
      entitlement.subscription,
    );
    if (!subscriptionAccess.allowed) {
      const gateResponse = buildManagedComputeAccessGateResponse(subscriptionAccess, {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      });
      if (gateResponse) return gateResponse;
    }
    reservation = await reserveManagedUsageRequest({
      db: scoped.db,
      userId,
      idempotencyKey,
      requestHash: fingerprintManagedUsageRequest(parsed.data),
      provider: model.provider,
      model: model.id,
      estimatedCostMicrousd: estimateEmbeddingCostMicrousd(model, estimatedTokens),
      planTier: entitlement.plan,
      isFlagship: isFlagshipModel(model.id),
    });
  } catch (error) {
    const managedError =
      error instanceof ManagedUsageRequestError
        ? error
        : new ManagedUsageRequestError(
            'Managed usage billing is temporarily unavailable.',
            503,
            'billing_unavailable',
          );
    return managedUsageErrorResponse(request, managedError);
  }

  let vectors: number[][];
  try {
    await markManagedUsageProviderStarted(reservation);
    vectors = await embedWithGoogle(inputs, model);
  } catch (error) {
    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: { type: 'embeddings', model: model.id, inputs: inputs.length },
    }).catch((releaseError) => {
      logger.error({ releaseError, userId }, 'Failed to release embeddings reservation');
    });
    throw error;
  }

  const actualCostMicrousd = estimateEmbeddingCostMicrousd(model, estimatedTokens);
  await finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'completed',
    actualCostMicrousd,
    usage: {
      type: 'embeddings',
      model: model.id,
      inputs: inputs.length,
      promptTokens: estimatedTokens,
    },
  });

  const body: ManagedEmbeddingsResponse = {
    object: 'list',
    data: vectors.map((embedding, index) => ({
      object: 'embedding' as const,
      index,
      embedding,
    })),
    model: model.id,
    usage: { prompt_tokens: estimatedTokens, total_tokens: estimatedTokens },
  };

  return NextResponse.json(body, {
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
}

export const POST = withAdmittedRateLimitHeaders(withErrorHandler(handleEmbeddings));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
