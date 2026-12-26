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
    calculateCost: vi.fn(() => 4),
    calculateCostMicrousd: vi.fn(() => 40000),
  },
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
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

import { buildAdapterStreamResponse } from '../lib/stream-transform';
import {
  finalizeManagedUsageRequest,
  markManagedUsageClientDelivered,
} from '@/lib/services/managed-usage-request-service';
import type { ProcessedRequest } from '../lib/request-processor';
import { requireProviderDefaultModel, SAFETY_DECLINED_ANSWER } from '@agiworkforce/types';
import type { StreamChunk } from '@agiworkforce/types';
import { getRoutePricingForModel } from '@agiworkforce/model-registry';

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
    requestId: 'req-route-outcome-001',
    chatRequest: { model: MODEL, messages: [], stream: true } as any,
    llmRequest: { model: MODEL, messages: [], stream: true } as any,
    requestedModel: MODEL,
    provider: OPEN_ROUTER_PROVIDER,
    estimatedCostCents: 5,
    quotaWarningHeader: null,
    quotaFeature: 'standard' as any,
    isFlagshipRequest: false,
    usedFallback: false,
    resolvedTaskType: null,
    classifierConfidence: null,
    resolvedSlot: null,
    indicResult: { isIndic: false, dominantScript: null, indicRatio: 0 },
    originalModel: undefined,
    fallbackReason: undefined,
    freeTrial: undefined,
    managedUsage: {
      db: {} as never,
      userId: 'user-paid',
      idempotencyKey: 'managed-request-route-outcome',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-route-outcome',
      estimatedCostCents: 5,
    },
    ...overrides,
  } as ProcessedRequest;
}

async function* chunksOf(chunks: StreamChunk[]): AsyncIterable<StreamChunk> {
  for (const chunk of chunks) yield chunk;
}

function makeRequest(): Request {
  return new Request('https://example.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

async function drainResponse(response: Response): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  while (true) {
    const { done } = await reader.read();
    if (done) break;
  }
}

const SUCCESSFUL_CHUNKS: StreamChunk[] = [
  { type: 'response-meta', provider: 'Together' },
  { type: 'text-delta', delta: 'Hello' },
  { type: 'usage', inputTokens: 10, outputTokens: 5 },
  { type: 'stop', reason: 'end_turn' },
];

describe('buildAdapterStreamResponse, route outcome recording', () => {
  beforeEach(() => {
    mockRecordRouteOutcome.mockClear();
    mockRecordServedRouteAffinity.mockClear();
  });

  it('records a success outcome for the serving route on the direct (no-MCP-tool) path', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf(SUCCESSFUL_CHUNKS),
      makeProcessed(),
      'user-direct',
      1_700_000_000_000,
    );
    await drainResponse(response as any);

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      OPEN_ROUTER_ROUTE_ID,
      expect.objectContaining({
        class: 'success',
        outputTokens: 5,
        durationMs: expect.any(Number),
      }),
      expect.any(Number),
    );
  });

  it('says the account works, unless another credential on the same provider paid', async () => {
    const play = async (processed: ProcessedRequest) =>
      drainResponse(
        (await buildAdapterStreamResponse(
          makeRequest() as any,
          chunksOf(SUCCESSFUL_CHUNKS),
          processed,
          'user-direct',
          1_700_000_000_000,
        )) as any,
      );
    reportProviderAccountWorks.mockClear();

    await play({
      ...makeProcessed(),
      freeTrial: { promotion: { isolated: true } },
    } as unknown as ProcessedRequest);
    expect(reportProviderAccountWorks).not.toHaveBeenCalled();

    await play(makeProcessed());
    expect(reportProviderAccountWorks).toHaveBeenCalledExactlyOnceWith(makeProcessed().provider);
  });

  it('records served-route affinity, including the observed upstream provider, when the turn has a conversation', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf(SUCCESSFUL_CHUNKS),
      makeProcessed({ conversationId: 'conversation-route-outcome' }),
      'user-direct',
      1_700_000_000_000,
    );
    await drainResponse(response as any);

    expect(mockRecordServedRouteAffinity).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conversation-route-outcome',
        routeId: OPEN_ROUTER_ROUTE_ID,
        ttlMs: 3_600_000,
        upstreamProvider: 'Together',
      }),
    );
  });

  it('records no affinity for a turn with no conversation', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf(SUCCESSFUL_CHUNKS),
      makeProcessed(),
      'user-direct',
      1_700_000_000_000,
    );
    await drainResponse(response as any);

    expect(mockRecordServedRouteAffinity).not.toHaveBeenCalled();
  });

  it('records nothing when the stream errors before producing content', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf([{ type: 'error', code: '503', message: 'upstream failed', retryable: true }]),
      makeProcessed(),
      'user-direct',
      1_700_000_000_000,
    );
    await drainResponse(response as any);

    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
    expect(mockRecordServedRouteAffinity).not.toHaveBeenCalled();
  });
});

describe('buildAdapterStreamResponse, a turn the provider blocked before any content', () => {
  beforeEach(() => {
    mockRecordRouteOutcome.mockClear();
    vi.mocked(finalizeManagedUsageRequest).mockClear();
    vi.mocked(markManagedUsageClientDelivered).mockClear();
  });

  async function declined(chunks: StreamChunk[]) {
    const onSuccessfulTurn = vi.fn(async () => undefined);
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf(chunks),
      makeProcessed({ conversationId: 'conversation-declined' }),
      'user-direct',
      1_700_000_000_000,
      'legacy-web',
      onSuccessfulTurn,
    );
    const body = await new Response(response.body).text();
    return { body, onSuccessfulTurn };
  }

  it('releases the whole hold when the provider reported no usage, and writes nothing else', async () => {
    const { body, onSuccessfulTurn } = await declined([{ type: 'stop', reason: 'refusal' }]);

    expect(body).toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(body).toContain('"reason":"refusal"');
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: 'content_blocked' },
      }),
    );
    expect(markManagedUsageClientDelivered).not.toHaveBeenCalled();
    expect(onSuccessfulTurn).not.toHaveBeenCalled();
    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });

  it('bills the usage the provider reported, and still marks nothing delivered', async () => {
    const { onSuccessfulTurn } = await declined([
      { type: 'usage', inputTokens: 120, outputTokens: 0 },
      { type: 'stop', reason: 'refusal' },
    ]);

    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'completed', actualCostMicrousd: 40000 }),
    );
    expect(markManagedUsageClientDelivered).not.toHaveBeenCalled();
    expect(onSuccessfulTurn).not.toHaveBeenCalled();
    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });
});

describe('buildAdapterStreamResponse, a developer API turn the provider blocked before any content', () => {
  beforeEach(() => {
    vi.mocked(finalizeManagedUsageRequest).mockClear();
    vi.mocked(markManagedUsageClientDelivered).mockClear();
  });

  it('keeps the contentless finish on the wire but releases the whole hold', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf([{ type: 'stop', reason: 'refusal' }]),
      makeProcessed({ chatSurface: 'api' } as Partial<ProcessedRequest>),
      'user-api',
      1_700_000_000_000,
    );
    const body = await new Response(response.body).text();

    expect(body).not.toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: 'content_blocked' },
      }),
    );
    expect(markManagedUsageClientDelivered).not.toHaveBeenCalled();
  });
});

describe('buildAdapterStreamResponse, a Continue leg the provider blocked before any new text', () => {
  beforeEach(() => {
    mockRecordRouteOutcome.mockClear();
    vi.mocked(finalizeManagedUsageRequest).mockClear();
  });

  it('ends on the stop the person already saw text for, never the declined sentence, and still settles as a block', async () => {
    const response = await buildAdapterStreamResponse(
      makeRequest() as any,
      chunksOf([{ type: 'stop', reason: 'refusal' }]),
      makeProcessed({
        conversationId: 'conversation-continued',
        assistantContinuationSeed: 'The first half',
      } as Partial<ProcessedRequest>),
      'user-direct',
      1_700_000_000_000,
    );
    const body = await new Response(response.body).text();

    expect(body).not.toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: { outcome: 'failed', errorClass: 'content_blocked' } }),
    );
    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });
});
