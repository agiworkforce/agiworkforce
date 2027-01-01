import { describe, expect, it, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/logger');
type ScanModule1 = typeof import('@/lib/cors');
type ScanModule2 = typeof import('@/lib/services/llm-cost-calculator');
type ScanModule3 = typeof import('@/lib/prompt-cache-helper');
type ScanModule4 = typeof import('@/lib/cost-tracker');
type ScanModule5 = typeof import('@/lib/services/free-lane/runtime-state-service');
type ScanModule6 = typeof import('@/lib/services/model-rollout/routing-decision-trace-service');
type ScanModule7 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule8 = typeof import('@/lib/services/free-trial-service');
type ScanModule9 = typeof import('./assistant-turn-persistence');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getCorsHeaders: () => ({}),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  LLMCostCalculator: {
    calculateListCostMicrousd: vi.fn(() => null),
    calculateCostMicrousd: vi.fn(() => 0),
    calculateCost: () => 0,
  },
  normalizeProviderId: (p: string | null | undefined) => (typeof p === 'string' ? p : null),
}));
vi.mock('@/lib/prompt-cache-helper', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  calculateCacheSavings: () => null,
  logCacheAnalytics: vi.fn(),
}));
vi.mock('@/lib/cost-tracker', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  toOtelAttributes: () => ({}),
}));
vi.mock('@/lib/services/free-lane/runtime-state-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  observeFreeLaneSettlement: vi.fn(),
  recordRouteOutcome: vi.fn(),
  recordServedRouteAffinity: vi.fn(),
  routeAffinityTtlMs: () => 0,
}));
vi.mock('@/lib/services/model-rollout/routing-decision-trace-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  persistRoutingDecisionOutcome: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  finalizeManagedUsageRequest: vi.fn(() => Promise.resolve()),
  markManagedUsageClientDelivered: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  settleFreeTrialRequest: vi.fn(() => Promise.resolve()),
  isFreePlanTier: () => false,
}));
vi.mock('./assistant-turn-persistence', async (importOriginal) => ({
  ...(await importOriginal<ScanModule9>()),
  canPersistAssistantTurn: () => true,
  persistAssistantTurn: vi.fn(() => Promise.resolve()),
}));

import { buildNonStreamResponse } from './response-builder';
import { persistAssistantTurn } from './assistant-turn-persistence';
import { recordRouteOutcome } from '@/lib/services/free-lane/runtime-state-service';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import {
  finalizeManagedUsageRequest,
  markManagedUsageClientDelivered,
} from '@/lib/services/managed-usage-request-service';
import type { ProcessedRequest } from './request-processor';

const mockPersist = persistAssistantTurn as ReturnType<typeof vi.fn>;

function makeProcessed(): ProcessedRequest {
  return {
    requestId: 'req-nonstream-001',
    chatRequest: { model: 'fixture-model', messages: [] },
    llmRequest: { model: 'fixture-model', messages: [] },
    requestedModel: 'fixture-model',
    provider: 'anthropic',
    conversationId: 'conv-1',
    assistantMessageId: 'msg-1',
    estimatedCostCents: 0,
    quotaWarningHeader: null,
    quotaFeature: 'standard',
    isFlagshipRequest: false,
    usedFallback: false,
    resolvedTaskType: null,
    classifierConfidence: null,
    resolvedSlot: null,
    indicResult: { isIndic: false, dominantScript: null, indicRatio: 0 },
    managedUsage: {
      db: {},
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.send.nonstream-1',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 0,
    },
  } as unknown as ProcessedRequest;
}

async function persistedTurn(
  content: string,
  finishReason: string,
): Promise<{ truncated: boolean }> {
  await buildNonStreamResponse(
    new Request('https://example.com/api/llm/v1/chat/completions', { method: 'POST' }) as never,
    {
      model: 'fixture-model',
      content,
      finishReason,
      promptTokens: 5,
      completionTokens: 0,
      totalTokens: 5,
    },
    makeProcessed(),
    'user-1',
  );
  return mockPersist.mock.calls[0]?.[0].snapshot as { truncated: boolean };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('buildNonStreamResponse, a turn with nothing in it', () => {
  it('does not record an answerless turn as a complete one', async () => {
    expect(await persistedTurn('', 'stop')).toMatchObject({ truncated: true });
  });

  it('records a real answer as complete', async () => {
    expect(await persistedTurn('Here it is.', 'stop')).toMatchObject({ truncated: false });
  });
});

describe('buildNonStreamResponse, the finish reason stored with the turn', () => {
  it('stores the finish reason the response carries', async () => {
    expect(await persistedTurn('Here it is, cut', 'length')).toMatchObject({
      finishReason: 'length',
    });
  });
});

describe('buildNonStreamResponse, what an answerless turn is charged', () => {
  const answer = (over: Record<string, unknown> = {}) => ({
    model: 'fixture-model',
    content: '',
    finishReason: 'stop',
    promptTokens: 4_000,
    completionTokens: 600,
    totalTokens: 4_600,
    ...over,
  });
  const reply = async (
    llmResponse: ReturnType<typeof answer>,
    over: Partial<ProcessedRequest> = {},
  ) => {
    const onSuccessfulTurn = vi.fn(async () => {});
    await buildNonStreamResponse(
      new Request('https://example.com/api/llm/v1/chat/completions', { method: 'POST' }) as never,
      llmResponse,
      { ...makeProcessed(), ...over } as ProcessedRequest,
      'user-1',
      onSuccessfulTurn,
    );
    return onSuccessfulTurn;
  };
  const settled = () => vi.mocked(finalizeManagedUsageRequest).mock.calls[0]?.[0];
  const API = { chatSurface: 'api' } as Partial<ProcessedRequest>;

  beforeEach(() => {
    vi.mocked(LLMCostCalculator.calculateCostMicrousd).mockReturnValue(9_000);
    vi.mocked(LLMCostCalculator.calculateListCostMicrousd).mockReturnValue(12_000);
  });

  it('charges nothing, books our cost and credits no route', async () => {
    const onSuccessfulTurn = await reply(answer());

    expect(finalizeManagedUsageRequest).toHaveBeenCalledTimes(1);
    expect(settled()).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: 9_000,
      attempt: { outcome: 'failed', errorClass: 'empty_response' },
    });
    expect(markManagedUsageClientDelivered).not.toHaveBeenCalled();
    expect(recordRouteOutcome).not.toHaveBeenCalled();
    expect(onSuccessfulTurn).not.toHaveBeenCalled();
  });

  it('books an estimate when the answer came without counts', async () => {
    await reply(answer({ promptTokens: 0, completionTokens: 0, totalTokens: 0 }), {
      estimatedPromptTokens: 700,
    });

    expect(settled()).toMatchObject({ outcome: 'failed', absorbedProviderCostMicrousd: 9_000 });
    expect(LLMCostCalculator.calculateCostMicrousd).toHaveBeenLastCalledWith(
      'anthropic',
      'fixture-model',
      expect.objectContaining({ promptTokens: 700 }),
      undefined,
      expect.anything(),
    );
  });

  it('charges a Free turn nothing, and books our cost', async () => {
    await reply(answer(), {
      managedUsage: undefined,
      freeTrial: { kind: 'free_trial', userId: 'user-1', requestId: 'r', reservedMicrousd: 50_000 },
    } as unknown as Partial<ProcessedRequest>);

    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 9_000 },
      }),
    );
  });

  it.each<[string, Record<string, unknown>, Partial<ProcessedRequest>]>([
    ['one word', { content: 'No.' }, {}],
    ['a tool call', { tool_calls: [{ id: 'call_1' }], finishReason: 'tool_calls' }, {}],
    ['nothing for an API call that ran out of room', { finishReason: 'length' }, API],
    ['nothing for an API call that ended', {}, API],
    ['one space for an API call that ended', { content: ' ' }, API],
    ['a refusal of the safety layer', { finishReason: 'content_filter' }, {}],
  ])('charges as before a turn that delivered %s', async (_what, over, processed) => {
    await reply(answer(over), processed);

    expect(settled()).toMatchObject({ outcome: 'completed', actualCostMicrousd: 12_000 });
    expect(settled()).not.toHaveProperty('absorbedProviderCostMicrousd');
    expect(markManagedUsageClientDelivered).toHaveBeenCalledTimes(1);
  });
});
