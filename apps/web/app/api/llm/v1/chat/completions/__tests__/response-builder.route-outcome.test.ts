import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule1 = typeof import('@agiworkforce/model-registry');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/cors', () => ({
  getCorsHeaders: vi.fn(() => ({})),
  getSecurityHeaders: vi.fn(() => ({})),
}));
vi.mock('@/lib/secure-random', () => ({
  secureToken: vi.fn(() => 'FIXEDTOKEN'),
  secureRandomFloat: vi.fn(() => 0.5),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  finalizeManagedUsageRequest: vi.fn(() => Promise.resolve()),
  markManagedUsageClientDelivered: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/services/llm-cost-calculator', () => ({
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    calculateCost: vi.fn(() => 123),
    calculateCostMicrousd: vi.fn(() => 1230000),
    getInputCostPerMtok: vi.fn(() => 300),
    getCacheWriteCostPerMtok: vi.fn(() => 300),
    getCacheReadCostPerMtok: vi.fn(() => 30),
  },
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  CACHE_WRITE_FALLBACK_MULTIPLIERS: { write5m: 1.25, write1h: 2 },
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
}));
vi.mock('@/lib/prompt-cache-helper', () => ({
  calculateCacheSavings: vi.fn(() => ({
    tokensSavedByCache: 0,
    savedCostCents: 0,
    cacheWriteCostCents: 0,
  })),
  logCacheAnalytics: vi.fn(),
}));
vi.mock('@/lib/cost-tracker', () => ({
  toOtelAttributes: vi.fn(() => ({})),
}));
vi.mock('@/lib/services/free-trial-service', () => ({
  getFreeTrialPublicUsage: vi.fn(),
  estimateFreeTurnHoldMicrousd: () => 0,
  FREE_BUDGET_REACHED_ERROR_CLASS: 'free_trial_token_budget_reached',
  isEventPromotedRequest: () => false,
  settleFreeTrialRequest: vi.fn(() => Promise.resolve()),
  FREE_TRIAL_MODEL: 'fixture-free-trial-model',
  isFreePlanTier: () => false,
  isFreeTrialRequest: () => false,
  beginFreeTrialRequest: vi.fn(),
  applyFreeTrialProviderBudget: vi.fn(),
  createFreeTrialToolSpend: vi.fn(),
  fitsFreeTrialWindow: vi.fn(() => true),
  freeTrialResetAt: vi.fn(async () => null),
  freeTrialRetryAfterSeconds: vi.fn(() => undefined),
  scopeFreeTrialToolSpend: vi.fn(),
}));

const reportProviderAccountWorks = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/incident/provider-account', () => ({
  reportProviderAccountWorks,
  reportProviderAccountFault: vi.fn(),
}));

const mockRecordRouteOutcome = vi.fn(async (..._args: unknown[]) => undefined);
const mockRecordServedRouteAffinity = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/services/free-lane/runtime-state-service', () => ({
  recordShadowRouteOutcome: vi.fn(async () => undefined),
  getCredentialCooldownSnapshot: vi.fn(async () => ({})),
  providerOfRouteId: (routeId: string) => routeId.split('/')[0],
  observeFreeLaneSettlement: vi.fn(),
  recordRouteOutcome: (...args: unknown[]) => mockRecordRouteOutcome(...args),
  recordServedRouteAffinity: (...args: unknown[]) => mockRecordServedRouteAffinity(...args),
  routeAffinityTtlMs: () => 3_600_000,
  getRouteHealthSnapshot: vi.fn(async () => ({})),
  getServedRouteAffinity: vi.fn(async () => null),
  getFreeLaneRuntimeState: vi.fn(async () => ({})),
}));

vi.mock('@agiworkforce/model-registry', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, getRoutePricing: () => ({ cacheClass: 'gateway_prompt_cache' }) };
});

import { requireProviderDefaultModel } from '@agiworkforce/types';
import { getRoutePricingForModel } from '@agiworkforce/model-registry';

import { buildNonStreamResponse, buildUpstreamErrorResponse } from '../lib/response-builder';
import type { ProcessedRequest } from '../lib/request-processor';

const MODEL = requireProviderDefaultModel('zhipu');
const OPEN_ROUTER_ROUTE = getRoutePricingForModel(MODEL).find(
  (route) => route.provider === 'open_router',
);
if (!OPEN_ROUTER_ROUTE) {
  throw new Error('The zhipu default model must carry an open_router route');
}
const OPEN_ROUTER_PROVIDER = OPEN_ROUTER_ROUTE.provider;
const OPEN_ROUTER_ROUTE_ID = OPEN_ROUTER_ROUTE.routeId;

function makeProcessed(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'req-non-stream-route-outcome',
    chatRequest: { model: MODEL, messages: [], stream: false } as any,
    llmRequest: { model: MODEL, messages: [], stream: false } as any,
    requestedModel: MODEL,
    provider: OPEN_ROUTER_PROVIDER,
    estimatedCostCents: 100,
    quotaWarningHeader: null,
    quotaFeature: 'standard' as any,
    isFlagshipRequest: false,
    usedFallback: false,
    resolvedTaskType: 'general' as any,
    classifierConfidence: 0.9,
    resolvedSlot: null,
    indicResult: { isIndic: false, dominantScript: null, indicRatio: 0 },
    originalModel: undefined,
    fallbackReason: undefined,
    managedUsage: {
      db: {} as never,
      userId: 'user-paid',
      idempotencyKey: 'managed-request-non-stream',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-non-stream',
      estimatedCostCents: 100,
    },
    ...overrides,
  } as ProcessedRequest;
}

function makeRequest(): Request {
  return new Request('https://example.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

function upstreamError(message: string, status?: number): Error {
  const error = new Error(message) as Error & { status?: number };
  if (status !== undefined) error.status = status;
  return error;
}

beforeEach(() => {
  mockRecordRouteOutcome.mockClear();
  mockRecordServedRouteAffinity.mockClear();
});

describe('buildNonStreamResponse, route outcome recording', () => {
  it('records a success outcome for the serving route', async () => {
    await buildNonStreamResponse(
      makeRequest() as any,
      {
        model: MODEL,
        content: 'Hello there',
        finishReason: 'stop',
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
      },
      makeProcessed(),
      'user-non-stream',
    );

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      OPEN_ROUTER_ROUTE_ID,
      { class: 'success', outputTokens: 20 },
      expect.any(Number),
    );
  });

  it('says the account works, unless another credential on the same provider paid', async () => {
    const reply = {
      model: MODEL,
      content: 'Hello there',
      finishReason: 'stop',
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
    };
    reportProviderAccountWorks.mockClear();

    const promoted = {
      ...makeProcessed(),
      freeTrial: { promotion: { isolated: true } },
    } as unknown as ProcessedRequest;
    await buildNonStreamResponse(makeRequest() as any, reply, promoted, 'user-non-stream');
    expect(reportProviderAccountWorks).not.toHaveBeenCalled();

    await buildNonStreamResponse(makeRequest() as any, reply, makeProcessed(), 'user-non-stream');
    expect(reportProviderAccountWorks).toHaveBeenCalledExactlyOnceWith(makeProcessed().provider);
  });

  it('records served-route affinity when the turn has a conversation', async () => {
    await buildNonStreamResponse(
      makeRequest() as any,
      {
        model: MODEL,
        content: 'Hello there',
        finishReason: 'stop',
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
      },
      makeProcessed({ conversationId: 'conversation-non-stream' }),
      'user-non-stream',
    );

    expect(mockRecordServedRouteAffinity).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conversation-non-stream',
        routeId: OPEN_ROUTER_ROUTE_ID,
        ttlMs: 3_600_000,
      }),
    );
  });

  it('records no affinity for a turn with no conversation', async () => {
    await buildNonStreamResponse(
      makeRequest() as any,
      {
        model: MODEL,
        content: 'Hello there',
        finishReason: 'stop',
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
      },
      makeProcessed(),
      'user-non-stream',
    );

    expect(mockRecordServedRouteAffinity).not.toHaveBeenCalled();
  });
});

describe('buildUpstreamErrorResponse, route outcome recording', () => {
  it('maps a rate-limit rejection onto the rate_limit outcome class', () => {
    buildUpstreamErrorResponse(
      upstreamError('slow down', 429),
      OPEN_ROUTER_PROVIDER,
      MODEL,
      MODEL,
      'user-non-stream',
      'req-1',
      'non-streaming',
    );

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      OPEN_ROUTER_ROUTE_ID,
      { class: 'rate_limit' },
      expect.any(Number),
    );
  });

  it('records nothing when the workspace’s own zero-retention flag was refused (S-F78)', () => {
    buildUpstreamErrorResponse(
      upstreamError('No endpoints found matching your data policy (ZDR violation)', 404),
      OPEN_ROUTER_PROVIDER,
      MODEL,
      MODEL,
      'user-non-stream',
      'req-1',
      'non-streaming',
      { zeroDataRetentionOnly: true },
    );

    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });

  it('withdraws the route for a data-policy refusal no workspace flag caused', () => {
    buildUpstreamErrorResponse(
      upstreamError('No endpoints found matching your data policy (ZDR violation)', 404),
      OPEN_ROUTER_PROVIDER,
      MODEL,
      MODEL,
      'user-non-stream',
      'req-1',
      'non-streaming',
    );

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      OPEN_ROUTER_ROUTE_ID,
      { class: 'policy_excluded' },
      expect.any(Number),
    );
  });

  it('records nothing for a request-shaped failure that says nothing about the route', () => {
    buildUpstreamErrorResponse(
      Object.assign(new Error('content_filter triggered'), { status: 400 }),
      OPEN_ROUTER_PROVIDER,
      MODEL,
      MODEL,
      'user-non-stream',
      'req-1',
      'non-streaming',
    );

    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });
});
