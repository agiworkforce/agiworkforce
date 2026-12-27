import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  RETRIEVAL_EMBEDDING_DIMENSIONS,
  type EmbeddingPurpose,
} from '@agiworkforce/data-layer/search';
import { MAX_EMBEDDING_INPUTS, MAX_EMBEDDING_INPUT_CHARS } from '@agiworkforce/cloud-contracts';
import {
  createVercelGatewayEmbeddings,
  VercelGatewayEmbeddingError,
} from '@agiworkforce/providers-factory';
import {
  getModelMetadataById,
  getRegistryRoute,
  getRoutingSlotModel,
  listManagedRoutesForModel,
  MICROUSD_PER_USD,
  resolveEffectiveModelPricingForInputTokens,
  type ModelMetadata,
  type PricedModel,
  isFlagshipModel,
} from '@agiworkforce/types';

import { callWithSameRouteRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';
import type { UsageAttribution } from '@/lib/billing/usage-attribution';
import { logger } from '@/lib/logger';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';
import { embedTextsWithGoogle, GoogleEmbeddingError } from '@/lib/server/google-embeddings';
import { admitManagedCloudRoute } from '@/lib/server/managed-cloud-routing/admission';
import { evaluateManagedComputeAccess } from '@/lib/services/managed-compute-access';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import {
  listAvailableManagedProviderIds,
  resolveServerProviderCredentials,
} from '@/lib/services/provider-adapter-service';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { freeDailyLimitError, hasDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import {
  noTrainingProviderIds,
  sideCallTrainingOptOut,
} from '@/lib/server/side-call-training-policy';

const EMBEDDING_SLOT = 'embedding_default';
const EMBEDDING_LEASE_SECONDS = 120;
const CHARS_PER_TOKEN_ESTIMATE = 4;

function operationDigest(operationKey: string): string {
  return createHash('sha256').update(operationKey).digest('hex').slice(0, 32);
}

/**
 * What was sent to the provider, not how much of it. A count and a character
 * total call two different queries of the same length one request, so a key
 * that arrived twice for genuinely different text would be reused rather than
 * refused as a conflict.
 */
function inputDigest(texts: readonly string[]): string {
  const hash = createHash('sha256');
  for (const text of texts) hash.update(String(text.length)).update(':').update(text);
  return hash.digest('hex');
}

type EmbeddingHarness = 'vercel_gateway/embeddings' | 'google/embeddings';

const EMBEDDING_HARNESSES: ReadonlySet<string> = new Set<EmbeddingHarness>([
  'vercel_gateway/embeddings',
  'google/embeddings',
]);

export interface RetrievalEmbeddingRoute {
  routeId: string;
  provider: string;
  harnessId: EmbeddingHarness;
  providerModelId: string;
  model: ModelMetadata;
}

export type RetrievalEmbeddingFailureCode =
  'no_route' | 'not_entitled' | 'billing_refused' | 'provider_failed' | 'daily_limit';

export class RetrievalEmbeddingError extends Error {
  constructor(
    message: string,
    readonly code: RetrievalEmbeddingFailureCode,
  ) {
    super(message);
    this.name = 'RetrievalEmbeddingError';
  }
}

/** Every managed route of the embedding slot this deployment can call, in registry order. */
export function retrievalEmbeddingRouteCandidates(
  availableProviders: ReadonlySet<string> = listAvailableManagedProviderIds(),
): RetrievalEmbeddingRoute[] {
  const modelId = getRoutingSlotModel(EMBEDDING_SLOT);
  const model = getModelMetadataById(modelId);
  if (!model || model.modelType !== 'embedding') return [];
  const candidates: RetrievalEmbeddingRoute[] = [];
  for (const route of listManagedRoutesForModel(modelId)) {
    const registryRoute = getRegistryRoute(route.routeId);
    if (!registryRoute || !EMBEDDING_HARNESSES.has(registryRoute.harnessId)) continue;
    if (!availableProviders.has(route.provider)) continue;
    candidates.push({
      routeId: route.routeId,
      provider: route.provider,
      harnessId: registryRoute.harnessId as EmbeddingHarness,
      providerModelId: route.providerModelId,
      model,
    });
  }
  return candidates;
}

export function resolveRetrievalEmbeddingRoute(
  availableProviders: ReadonlySet<string> = listAvailableManagedProviderIds(),
): RetrievalEmbeddingRoute | null {
  return retrievalEmbeddingRouteCandidates(availableProviders)[0] ?? null;
}

/**
 * The first candidate managed admission admits for this account, judged on its
 * exact route: the workspace's model and operator rules, zero data retention,
 * the training opt-out, the legal exclusion, a region pin and the operator
 * switches. A refused route is skipped, never dispatched; an unreadable policy
 * stops the call.
 */
async function admittedRetrievalEmbeddingRoute(
  input: MeteredEmbeddingInput,
  candidates: readonly RetrievalEmbeddingRoute[],
): Promise<RetrievalEmbeddingRoute> {
  for (const candidate of candidates) {
    const admission = await admitManagedCloudRoute({
      kind: 'fixed_model',
      account: { db: input.db, userId: input.userId, organizationId: input.organizationId },
      need: {
        modelKey: candidate.model.id,
        provider: candidate.provider,
        ...(input.forceNoTraining === true ? { keepOutOfTraining: true } : {}),
      },
    });
    if (admission.status === 'admitted') return candidate;
    if (admission.reason === 'policy_unreadable') {
      throw new RetrievalEmbeddingError(
        'Embedding availability could not be confirmed.',
        'no_route',
      );
    }
  }
  throw new RetrievalEmbeddingError(
    candidates.length === 0
      ? 'No embedding route is configured.'
      : "No embedding route is allowed by this workspace's rules.",
    'no_route',
  );
}

const ASCII_MAX_CODE_POINT = 0x7f;

/**
 * The tokens an embedding call is reserved and settled at when the provider
 * reports no count. A quarter token per ASCII character, as Latin text
 * tokenizes; every other code point counts as a whole token, because dense
 * scripts such as CJK tokenize near one token per character and a quarter
 * would bill them at a fraction of what the provider charges. Each input is
 * capped at the tokens the model accepts.
 */
export function estimateEmbeddingTokens(
  texts: readonly string[],
  maxTokensPerInput?: number,
): number {
  let tokens = 0;
  for (const text of texts) {
    let ascii = 0;
    let other = 0;
    for (const character of text) {
      if (character.codePointAt(0)! <= ASCII_MAX_CODE_POINT) ascii += 1;
      else other += 1;
    }
    const estimate = ascii / CHARS_PER_TOKEN_ESTIMATE + other;
    tokens +=
      maxTokensPerInput !== undefined && maxTokensPerInput > 0
        ? Math.min(estimate, maxTokensPerInput)
        : estimate;
  }
  return Math.max(1, Math.ceil(tokens));
}

export function estimateEmbeddingCostMicrousd(
  model: PricedModel,
  estimatedTokens: number,
  pricedAt: Date = new Date(),
): number {
  const inputRate = resolveEffectiveModelPricingForInputTokens(
    model,
    pricedAt,
    estimatedTokens,
  ).inputCost;
  const costDollars = (inputRate * estimatedTokens) / 1_000_000;
  return costDollars > 0 ? Math.max(1, Math.ceil(costDollars * MICROUSD_PER_USD)) : 0;
}

export function estimateEmbeddingCostCents(
  model: PricedModel,
  estimatedTokens: number,
  pricedAt: Date = new Date(),
): number {
  return Math.ceil(
    estimateEmbeddingCostMicrousd(model, estimatedTokens, pricedAt) / MICROUSD_PER_LEDGER_CENT,
  );
}

async function callEmbeddingRoute(
  route: RetrievalEmbeddingRoute,
  texts: readonly string[],
): Promise<{ vectors: number[][]; promptTokens: number | null }> {
  const credentials = resolveServerProviderCredentials(route.provider);
  if (!credentials) {
    throw new RetrievalEmbeddingError('The embedding route has no credentials.', 'no_route');
  }
  if (route.harnessId === 'vercel_gateway/embeddings') {
    const gateway = createVercelGatewayEmbeddings(credentials);
    return callWithSameRouteRetry(() =>
      gateway.embed({
        model: route.providerModelId,
        input: texts,
        dimensions: RETRIEVAL_EMBEDDING_DIMENSIONS,
      }),
    );
  }
  const vectors = await embedTextsWithGoogle({
    apiKey: credentials.apiKey,
    providerModelId: route.providerModelId,
    inputs: texts,
    dimensions: RETRIEVAL_EMBEDDING_DIMENSIONS,
  });
  return { vectors, promptTokens: null };
}

export interface MeteredEmbeddingInput {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  texts: readonly string[];
  purpose: EmbeddingPurpose;
  /**
   * What names one embedding operation. The reservation's idempotency key is
   * derived from it, so a caller that repeats an operation deliberately must
   * supply a different one, and a caller retrying the same operation must
   * supply the one it used before. Today's callers name a scope rather than an
   * operation, which is why the key still carries a per-call suffix.
   */
  operationKey: string;
  attribution?: UsageAttribution;
  /**
   * The texts carry, or may carry, Google user data, so only a provider that
   * keeps inputs out of training may embed them, whatever the account's own
   * training preference says.
   */
  forceNoTraining?: boolean;
}

export interface MeteredEmbeddingResult {
  vectors: number[][];
  model: string;
  routeId: string;
}

/**
 * One billed embedding call: entitlement, reservation, provider call and
 * settlement, so an index write or a search query costs the user exactly what
 * the ledger records and the provider cost lands in the COGS ledger.
 */
export async function embedTextsMetered(
  input: MeteredEmbeddingInput,
): Promise<MeteredEmbeddingResult> {
  if (input.texts.length === 0) {
    throw new RetrievalEmbeddingError('Nothing to embed.', 'provider_failed');
  }
  if (input.texts.length > MAX_EMBEDDING_INPUTS) {
    throw new RetrievalEmbeddingError('Too many inputs for one embedding call.', 'provider_failed');
  }
  const texts = input.texts.map((text) => text.slice(0, MAX_EMBEDDING_INPUT_CHARS));

  const managedProviders = listAvailableManagedProviderIds();
  const route = await admittedRetrievalEmbeddingRoute(
    input,
    retrievalEmbeddingRouteCandidates(
      input.forceNoTraining === true || (await sideCallTrainingOptOut(input.db, input.userId))
        ? noTrainingProviderIds(managedProviders)
        : managedProviders,
    ),
  );

  const entitlement = await resolveEntitlementBundle(input.db, input.userId);
  const access = await evaluateManagedComputeAccess(
    input.db,
    input.userId,
    entitlement.subscription,
    'web',
    {
      organizationId: input.organizationId,
    },
  );
  if (!access.allowed) {
    throw new RetrievalEmbeddingError(access.reason, 'not_entitled');
  }
  if (
    input.purpose === 'query' &&
    !(await hasDailyAllowance({
      db: input.db,
      userId: input.userId,
      planTier: entitlement.plan,
      unit: 'vector_queries',
      requestedUnits: 1,
    }))
  ) {
    throw new RetrievalEmbeddingError(freeDailyLimitError('vector_queries').message, 'daily_limit');
  }

  const estimatedTokens = estimateEmbeddingTokens(texts, route.model.contextWindow);
  let reservation: Awaited<ReturnType<typeof reserveManagedUsageRequest>>;
  try {
    reservation = await reserveManagedUsageRequest({
      db: input.db,
      userId: input.userId,
      organizationId: input.organizationId,
      idempotencyKey: `retrieval-${input.purpose}:${operationDigest(input.operationKey)}:${randomUUID()}`,
      requestHash: fingerprintManagedUsageRequest({
        kind: 'retrieval_embedding',
        purpose: input.purpose,
        operationKey: input.operationKey,
        inputs: texts.length,
        content: inputDigest(texts),
        route: route.routeId,
      }),
      provider: route.provider,
      model: route.model.id,
      estimatedCostMicrousd: estimateEmbeddingCostMicrousd(route.model, estimatedTokens),
      leaseSeconds: EMBEDDING_LEASE_SECONDS,
      planTier: entitlement.plan,
      isFlagship: isFlagshipModel(route.model.id),
      ...(input.attribution ? { attribution: input.attribution } : {}),
    });
  } catch (error) {
    throw new RetrievalEmbeddingError(
      error instanceof Error ? error.message : 'Embedding billing refused the call.',
      'billing_refused',
    );
  }

  let result: { vectors: number[][]; promptTokens: number | null };
  try {
    await markManagedUsageProviderStarted(reservation);
    result = await callEmbeddingRoute(route, texts);
  } catch (error) {
    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: {
        type: 'retrieval_embedding',
        purpose: input.purpose,
        routeId: route.routeId,
        inputs: texts.length,
      },
    }).catch((releaseError: unknown) => {
      logger.error(
        { releaseError, userId: input.userId },
        '[retrieval] embedding reservation release failed',
      );
    });
    const status =
      error instanceof VercelGatewayEmbeddingError || error instanceof GoogleEmbeddingError
        ? error.status
        : null;
    throw new RetrievalEmbeddingError(
      status === null
        ? 'The embedding provider failed.'
        : `The embedding provider returned ${status}.`,
      'provider_failed',
    );
  }

  const promptTokens = result.promptTokens ?? estimatedTokens;
  const costMicrousd = estimateEmbeddingCostMicrousd(route.model, promptTokens);
  await finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'completed',
    actualCostMicrousd: costMicrousd,
    usage: {
      type: 'retrieval_embedding',
      purpose: input.purpose,
      routeId: route.routeId,
      providerCallObservations: [
        { provider: route.provider, model: route.model.id, routeId: route.routeId },
      ],
      inputs: texts.length,
      promptTokens,
    },
  });

  return { vectors: result.vectors, model: route.model.id, routeId: route.routeId };
}
