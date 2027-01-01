import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/logger');
type ScanModule1 = typeof import('@/lib/cors');
type ScanModule2 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule3 = typeof import('@/lib/services/llm-cost-calculator');
type ScanModule4 = typeof import('@/lib/cost-tracker');
type ScanModule5 = typeof import('@/lib/services/free-trial-service');
type ScanModule6 = typeof import('../lib/assistant-turn-persistence');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getCorsHeaders: vi.fn(() => ({})),
  getSecurityHeaders: vi.fn(() => ({})),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  finalizeManagedUsageRequest: vi.fn(() => Promise.resolve()),
  markManagedUsageClientDelivered: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    calculateCost: vi.fn(() => 0),
    calculateCostMicrousd: vi.fn(() => 0),
  },
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
}));
vi.mock('@/lib/cost-tracker', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  toOtelAttributes: vi.fn(() => ({})),
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  isEventPromotedRequest: () => false,
  settleFreeTrialRequest: vi.fn(() => Promise.resolve()),
  FREE_TRIAL_MODEL: 'fixture-free-trial-model',
  isFreePlanTier: () => false,
  isFreeTrialRequest: () => false,
  beginFreeTrialRequest: vi.fn(),
  applyFreeTrialProviderBudget: vi.fn(),
}));
vi.mock('../lib/assistant-turn-persistence', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  canPersistAssistantTurn: vi.fn(() => true),
  persistAssistantTurn: vi.fn(() => Promise.resolve()),
  patchAssistantTurnSourceUrls: vi.fn(() => Promise.resolve()),
  extractAssistantTextDelta: vi.fn(() => ''),
}));

import { buildAdapterStreamResponse } from '../lib/stream-transform';
import { persistAssistantTurn } from '../lib/assistant-turn-persistence';
import {
  finalizeManagedUsageRequest,
  markManagedUsageClientDelivered,
} from '@/lib/services/managed-usage-request-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import type { ProcessedRequest } from '../lib/request-processor';
import { SAFETY_DECLINED_ANSWER, type StreamChunk } from '@agiworkforce/types';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  CLARIFY_TOOL_NAME,
  createClarifyToolDefinition,
} from '@/lib/services/clarify-tool-service';

const mockPersistAssistantTurn = persistAssistantTurn as ReturnType<typeof vi.fn>;

function makeProcessed(): ProcessedRequest {
  return {
    requestId: 'req-empty-turn-001',
    chatRequest: { model: 'fixture-model', messages: [], stream: true },
    llmRequest: { model: 'fixture-model', messages: [], max_tokens: 1024, stream: true },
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
  } as unknown as ProcessedRequest;
}

async function* chunksOf(chunks: StreamChunk[]): AsyncIterable<StreamChunk> {
  for (const chunk of chunks) yield chunk;
}

function makeRequest(): Request {
  return new Request('https://example.com/api/llm/v1/chat/completions', { method: 'POST' });
}

async function drain(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

async function run(
  chunks: StreamChunk[],
  processed: ProcessedRequest = makeProcessed(),
): Promise<{ body: string; successfulTurns: number; persisted: { truncated: boolean }[] }> {
  let successfulTurns = 0;
  const response = await buildAdapterStreamResponse(
    makeRequest() as never,
    chunksOf(chunks),
    processed,
    'user-1',
    Date.now(),
    'legacy-web',
    async () => {
      successfulTurns += 1;
    },
  );
  const body = await drain(response);
  return {
    body,
    successfulTurns,
    persisted: mockPersistAssistantTurn.mock.calls.map(
      (call) => call[0].snapshot as { truncated: boolean },
    ),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('buildAdapterStreamResponse, a turn with nothing in it', () => {
  it('does not record a completion the reader never saw', async () => {
    const { successfulTurns, persisted } = await run([{ type: 'stop', reason: 'end_turn' }]);

    expect(persisted).toEqual([{ ...persisted[0], truncated: true }]);
    expect(successfulTurns).toBe(0);
  });

  it('stores and announces a turn that produced nothing as a failure, never an empty reply', async () => {
    const { body, persisted } = await run([{ type: 'stop', reason: 'end_turn' }]);

    expect(persisted[0]).toMatchObject({
      truncated: true,
      content: '',
      streamError: { code: 'empty_response' },
    });
    expect(body).toContain('"x_stream_error":{"message":');
    expect(body).toContain('"code":"empty_response"');
  });

  it('shows and stores a refusal with no text as a declined answer, not a failure', async () => {
    const { body, persisted, successfulTurns } = await run([{ type: 'stop', reason: 'refusal' }]);

    expect(persisted[0]).toMatchObject({
      truncated: false,
      content: SAFETY_DECLINED_ANSWER,
      finishReason: 'stop',
    });
    expect(persisted[0]).not.toHaveProperty('streamError');
    expect(body).toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(body).not.toContain('x_stream_error');
    // No auto-memory and no ad facts for a prompt the safety layer refused.
    expect(successfulTurns).toBe(0);
    expect(mockPersistAssistantTurn.mock.calls[0]?.[0]).not.toHaveProperty('recordAdTurnFacts');
  });

  it('keeps the contentless refusal a developer API caller asked the wire for', async () => {
    const { body } = await run([{ type: 'stop', reason: 'refusal' }], {
      ...makeProcessed(),
      chatSurface: 'api',
    } as ProcessedRequest);

    expect(body).not.toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(body).toContain('"code":"content_blocked"');
    expect(body).not.toMatch(/different model|Rephrase/i);
  });

  it('keeps a partial answer the safety layer stopped as a refusal finish, with no failure', async () => {
    const { body, persisted } = await run([
      { type: 'text-delta', delta: 'Part of it.' },
      { type: 'stop', reason: 'refusal' },
    ]);

    expect(persisted[0]).toMatchObject({ truncated: false, content: 'Part of it.' });
    expect(persisted[0]).not.toHaveProperty('streamError');
    expect(body).not.toContain(JSON.stringify(SAFETY_DECLINED_ANSWER));
    expect(body).not.toContain('x_stream_error');
  });

  it('stores the provider error a turn ended on when it produced nothing', async () => {
    const { persisted } = await run([
      { type: 'error', message: 'Gone', code: '410', retryable: false },
      { type: 'stop', reason: 'error' },
    ]);

    // The provider's failure, in the shared copy, not an "empty response".
    const stored = (persisted[0] as { streamError?: { code: string; message: string } })
      .streamError;
    expect(persisted[0]).toMatchObject({ truncated: true });
    expect(stored?.message.length).toBeGreaterThan(0);
    expect(stored?.code).not.toBe('empty_response');
  });

  it('keeps no failure on a turn that delivered text before it was cut short', async () => {
    const { persisted } = await run([
      { type: 'text-delta', delta: 'Half an ans' },
      { type: 'stop', reason: 'error' },
    ]);

    expect(persisted[0]).not.toHaveProperty('streamError');
  });

  it('records a turn the provider cut short as truncated, keeping the text it delivered', async () => {
    const { successfulTurns, persisted } = await run([
      { type: 'text-delta', delta: 'Half an ans' },
      { type: 'stop', reason: 'error' },
    ]);

    expect(persisted[0]).toMatchObject({ truncated: true, content: 'Half an ans' });
    expect(successfulTurns).toBe(0);
  });

  it('records a real answer as the complete turn it is', async () => {
    const { successfulTurns, persisted } = await run([
      { type: 'text-delta', delta: 'Here is the answer.' },
      { type: 'stop', reason: 'end_turn' },
    ]);

    expect(persisted[0]).toMatchObject({ truncated: false, content: 'Here is the answer.' });
    expect(successfulTurns).toBe(1);
  });

  it('keeps counting a turn whose only output was a tool call as complete', async () => {
    const { persisted, successfulTurns } = await run([
      { type: 'tool-use-start', toolUseId: 'call_1', name: 'lookup' },
      { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{}' },
      { type: 'tool-use-end', toolUseId: 'call_1' },
      { type: 'stop', reason: 'tool_use' },
    ]);

    expect(persisted[0]).toMatchObject({ truncated: false });
    expect(successfulTurns).toBe(1);
  });

  it('stores a partial answer the provider failed with the failure the reader was shown', async () => {
    const { body, persisted } = await run([
      { type: 'text-delta', delta: 'Half' },
      { type: 'error', message: 'upstream went away', code: '502', retryable: true },
      { type: 'stop', reason: 'error' },
    ]);

    const shown = body
      .split('\n\n')
      .map((block) => block.replace(/^data: /, ''))
      .filter((data) => data.includes('x_stream_error'))
      .map((data) => JSON.parse(data).choices[0].delta.x_stream_error)[0];
    expect(shown?.message).toBeTruthy();
    expect(persisted[0]).toMatchObject({
      truncated: true,
      content: 'Half',
      truncationReason: 'stream_failed',
      streamError: { message: shown.message, code: shown.code, retryable: shown.retryable },
    });
    expect(JSON.stringify(persisted[0])).not.toContain('upstream went away');
  });

  it('stores a partial answer whose provider stream threw with a failure in gateway copy', async () => {
    async function* thrown(): AsyncIterable<StreamChunk> {
      yield { type: 'text-delta', delta: 'The first half' };
      throw Object.assign(new Error('socket hang up'), { status: 503 });
    }
    const response = await buildAdapterStreamResponse(
      makeRequest() as never,
      thrown(),
      makeProcessed(),
      'user-1',
      Date.now(),
      'legacy-web',
    );
    await drain(response).catch(() => undefined);

    const stored = mockPersistAssistantTurn.mock.calls[0]?.[0].snapshot;
    expect(stored).toMatchObject({
      truncated: true,
      content: 'The first half',
      truncationReason: 'stream_failed',
      streamError: { message: expect.any(String), code: expect.any(String) },
    });
    expect(stored.streamError.message).not.toContain('socket hang up');
  });

  it('stores a provider stop that reports cancellation as the reader going away, not a failure', async () => {
    const { persisted } = await run([
      { type: 'text-delta', delta: 'Half an ans' },
      { type: 'stop', reason: 'cancel' },
    ]);

    expect(persisted[0]).toMatchObject({
      truncated: true,
      truncationReason: 'stream_cancelled',
    });
    expect(persisted[0]).not.toHaveProperty('streamError');
  });

  it('records a stream that reported a failure as truncated', async () => {
    const { successfulTurns, persisted } = await run([
      { type: 'text-delta', delta: 'Half' },
      { type: 'error', message: 'upstream went away', code: '502', retryable: true },
      { type: 'stop', reason: 'error' },
    ]);

    expect(persisted[0]).toMatchObject({ truncated: true });
    expect(successfulTurns).toBe(0);
  });
});

function makeClarifyCardProcessed(): ProcessedRequest {
  const processed = makeProcessed();
  return {
    ...processed,
    chatRequest: {
      ...processed.chatRequest,
      messages: [{ role: 'user', content: 'plan my trip' }],
      tools: [createClarifyToolDefinition()],
      x_interactive_cards: { supported: ['clarify.v1'], canRespond: true },
    },
  } as unknown as ProcessedRequest;
}

function clarifyCallChunks(args: unknown): StreamChunk[] {
  return [
    { type: 'tool-use-start', toolUseId: 'toolu_clarify', name: CLARIFY_TOOL_NAME },
    { type: 'tool-use-delta', toolUseId: 'toolu_clarify', deltaJson: JSON.stringify(args) },
    { type: 'tool-use-end', toolUseId: 'toolu_clarify' },
    { type: 'stop', reason: 'tool_use' },
  ];
}

const DESTINATION_QUESTION = {
  questions: [
    {
      header: 'Destination',
      question: 'Where are you going?',
      options: [{ label: 'Europe' }, { label: 'Asia' }],
    },
  ],
};

function frames(body: string): Array<{
  choices?: Array<{ delta?: Record<string, unknown>; finish_reason?: string | null }>;
}> {
  return body
    .split('\n\n')
    .map((line) => line.replace(/^data: /, ''))
    .filter((data) => data.startsWith('{'))
    .map((data) => JSON.parse(data));
}

describe('buildAdapterStreamResponse, a clarify call on a turn answered inline', () => {
  it('shows the person the clarify card instead of a tool call nobody runs', async () => {
    const { body, persisted, successfulTurns } = await run(
      clarifyCallChunks(DESTINATION_QUESTION),
      makeClarifyCardProcessed(),
    );
    const sent = frames(body);
    const cards = sent.flatMap((frame) => {
      const card = parseInteractiveCardDelta(frame.choices?.[0]?.delta?.['x_interactive_card']);
      return card ? [card] : [];
    });

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      kind: 'clarify.v1',
      producedBy: { toolCallId: 'toolu_clarify', toolName: CLARIFY_TOOL_NAME },
    });
    expect(sent.some((frame) => frame.choices?.[0]?.delta?.['tool_calls'] !== undefined)).toBe(
      false,
    );
    expect(sent.map((frame) => frame.choices?.[0]?.finish_reason).filter(Boolean)).toEqual([
      'stop',
    ]);
    expect(persisted[0]).toMatchObject({ truncated: false, interactiveCards: cards });
    expect(successfulTurns).toBe(1);
  });

  it('leaves the call raw for a caller that never asked for clarify cards', async () => {
    const { body } = await run(clarifyCallChunks(DESTINATION_QUESTION));

    expect(frames(body).some((frame) => frame.choices?.[0]?.delta?.['tool_calls'])).toBe(true);
    expect(body).not.toContain('x_interactive_card');
  });
});

describe('buildAdapterStreamResponse, the finish reason stored with the turn', () => {
  async function persistedFinishReason(
    chunks: StreamChunk[],
    wireMode: 'legacy-web' | 'openai-passthrough',
  ): Promise<unknown> {
    const response = await buildAdapterStreamResponse(
      makeRequest() as never,
      chunksOf(chunks),
      makeProcessed(),
      'user-1',
      Date.now(),
      wireMode,
    );
    await drain(response);
    return mockPersistAssistantTurn.mock.calls[0]?.[0].snapshot.finishReason;
  }

  it('stores the finish reason the client was sent', async () => {
    const answer: StreamChunk = { type: 'text-delta', delta: 'Here is the answer.' };
    await expect(
      persistedFinishReason([answer, { type: 'stop', reason: 'end_turn' }], 'legacy-web'),
    ).resolves.toBe('stop');
    vi.clearAllMocks();
    await expect(
      persistedFinishReason([answer, { type: 'stop', reason: 'max_tokens' }], 'legacy-web'),
    ).resolves.toBe('max_tokens');
    vi.clearAllMocks();
    await expect(
      persistedFinishReason([answer, { type: 'stop', reason: 'max_tokens' }], 'openai-passthrough'),
    ).resolves.toBe('length');
  });

  it('stores no reason for a stream that ended without one', async () => {
    await expect(
      persistedFinishReason([{ type: 'text-delta', delta: 'Half an ans' }], 'legacy-web'),
    ).resolves.toBeNull();
  });

  it('leaves the reason of a turn the reader stopped to the client', async () => {
    async function* stalled(): AsyncIterable<StreamChunk> {
      yield { type: 'text-delta', delta: 'The first half' };
      await new Promise(() => undefined);
    }
    const response = await buildAdapterStreamResponse(
      makeRequest() as never,
      stalled(),
      makeProcessed(),
      'user-1',
      Date.now(),
      'legacy-web',
    );
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel();

    expect(mockPersistAssistantTurn).toHaveBeenCalledTimes(1);
    const stored = mockPersistAssistantTurn.mock.calls[0]?.[0].snapshot;
    expect(stored).toMatchObject({ truncated: true, truncationReason: 'stream_cancelled' });
    expect(stored).not.toHaveProperty('finishReason');
    // A Stop and a dropped connection look the same here, so neither is a failure.
    expect(stored).not.toHaveProperty('streamError');
  });
});

describe('buildAdapterStreamResponse, a paid turn whose settlement write fails', () => {
  const paid = (): ProcessedRequest => ({
    ...makeProcessed(),
    managedUsage: {
      db: {} as never,
      userId: 'user-1',
      idempotencyKey: 'settlement-write-fails',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-settlement-write-fails',
      estimatedCostCents: 5,
    },
  });

  beforeEach(() => {
    vi.mocked(finalizeManagedUsageRequest).mockRejectedValue(new Error('the ledger is down'));
  });

  afterEach(() => {
    vi.mocked(finalizeManagedUsageRequest).mockReset();
  });

  it('still stores the whole answer and ends the stream', async () => {
    const { body, persisted } = await run(
      [
        { type: 'text-delta', delta: 'The complete answer.' },
        { type: 'usage', inputTokens: 10, outputTokens: 20 },
        { type: 'stop', reason: 'end_turn' },
      ],
      paid(),
    );

    expect(finalizeManagedUsageRequest).toHaveBeenCalled();
    expect(body.trimEnd().endsWith('data: [DONE]')).toBe(true);
    expect(persisted).toEqual([
      expect.objectContaining({ content: 'The complete answer.', truncated: false }),
    ]);
  });

  it('still stores what arrived before the reader left', async () => {
    async function* stalled(): AsyncIterable<StreamChunk> {
      yield { type: 'text-delta', delta: 'The first half' };
      await new Promise(() => undefined);
    }
    const response = await buildAdapterStreamResponse(
      makeRequest() as never,
      stalled(),
      paid(),
      'user-1',
      Date.now(),
      'legacy-web',
    );
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel().catch(() => undefined);

    expect(mockPersistAssistantTurn).toHaveBeenCalledTimes(1);
    expect(mockPersistAssistantTurn.mock.calls[0]?.[0].snapshot).toMatchObject({
      content: 'The first half',
      truncated: true,
    });
  });
});

describe('buildAdapterStreamResponse, what an answerless turn is charged', () => {
  const COUNTS: StreamChunk = { type: 'usage', inputTokens: 4_000, outputTokens: 600 };
  const paid = (over: Partial<ProcessedRequest> = {}): ProcessedRequest => ({
    ...makeProcessed(),
    managedUsage: {
      db: {} as never,
      userId: 'user-1',
      idempotencyKey: 'an-answerless-turn',
      requestHash: 'b'.repeat(64),
      leaseToken: 'lease-an-answerless-turn',
      estimatedCostCents: 5,
    },
    ...over,
  });
  const settled = () => vi.mocked(finalizeManagedUsageRequest).mock.calls[0]?.[0];

  beforeEach(() => {
    vi.mocked(finalizeManagedUsageRequest)
      .mockReset()
      .mockResolvedValue({} as never);
    vi.mocked(LLMCostCalculator.calculateCostMicrousd).mockReturnValue(9_000);
    vi.mocked(LLMCostCalculator.calculateListCostMicrousd).mockReturnValue(12_000);
  });

  afterEach(() => {
    vi.mocked(finalizeManagedUsageRequest).mockReset();
    vi.mocked(LLMCostCalculator.calculateCostMicrousd).mockReturnValue(0);
    vi.mocked(LLMCostCalculator.calculateListCostMicrousd).mockReturnValue(null);
  });

  it.each<[string, StreamChunk[], string]>([
    ['said nothing', [COUNTS, { type: 'stop', reason: 'end_turn' }], 'empty_response'],
    [
      'only thought',
      [
        { type: 'thinking-delta', delta: 'Let me see.' },
        COUNTS,
        { type: 'stop', reason: 'end_turn' },
      ],
      'empty_response',
    ],
    [
      'spent its room thinking',
      [
        { type: 'thinking-delta', delta: 'Let me see.' },
        COUNTS,
        { type: 'stop', reason: 'max_tokens' },
      ],
      'max_output_tokens_exceeded',
    ],
    ['ended without a word why', [COUNTS], 'stream_interrupted'],
  ])(
    'charges a paid turn nothing when the model %s, and books our cost',
    async (_how, chunks, errorClass) => {
      const { body } = await run(chunks, paid());

      expect(body).toContain('x_stream_error');
      expect(finalizeManagedUsageRequest).toHaveBeenCalledTimes(1);
      expect(settled()).toMatchObject({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: 9_000,
        attempt: { outcome: 'failed', errorClass },
      });
      expect(markManagedUsageClientDelivered).not.toHaveBeenCalled();
    },
  );

  it('books an estimate when the provider closed an answerless stream without counts', async () => {
    await run([{ type: 'stop', reason: 'end_turn' }], paid({ estimatedPromptTokens: 700 }));

    expect(settled()).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: 9_000,
    });
    expect(LLMCostCalculator.calculateCostMicrousd).toHaveBeenCalledWith(
      'anthropic',
      'fixture-model',
      expect.objectContaining({ promptTokens: 700 }),
      undefined,
      expect.anything(),
    );
  });

  const freeTurn = () =>
    ({
      ...makeProcessed(),
      estimatedPromptTokens: 700,
      freeTrial: { kind: 'free_trial', userId: 'user-1', requestId: 'r', reservedMicrousd: 50_000 },
    }) as unknown as ProcessedRequest;
  /** The chunks arrive, and then the reader leaves while the provider works on. */
  const leftAfter = async (chunks: StreamChunk[], processed: ProcessedRequest) => {
    async function* working(): AsyncIterable<StreamChunk> {
      yield* chunks;
      await new Promise(() => undefined);
    }
    const response = await buildAdapterStreamResponse(
      makeRequest() as never,
      working(),
      processed,
      'user-1',
      Date.now(),
      'legacy-web',
    );
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel().catch(() => undefined);
  };

  it('books an estimate when the reader leaves while the model only thought', async () => {
    const thought: StreamChunk[] = [{ type: 'thinking-delta', delta: 'Let me see. '.repeat(40) }];
    await leftAfter(thought, paid({ estimatedPromptTokens: 700 }));
    expect(settled()).toMatchObject({
      outcome: 'failed',
      absorbedProviderCostMicrousd: 9_000,
      absorbedReason: 'attempt_abandoned',
    });
    const counted = { promptTokens: 700, completionTokens: expect.any(Number) };
    expect(LLMCostCalculator.calculateCostMicrousd).toHaveBeenLastCalledWith(
      'anthropic',
      'fixture-model',
      expect.objectContaining(counted),
      undefined,
      expect.anything(),
    );

    await leftAfter(thought, freeTurn());
    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'cancelled',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 9_000 },
        usage: expect.objectContaining(counted),
      }),
    );
  });

  it.each([
    ['503', true],
    ['400', false],
  ])('says whether the provider alone failed the turn, for status %s', async (code, fault) => {
    const broken: StreamChunk[] = [
      { type: 'thinking-delta', delta: 'Let me see.' },
      { type: 'error', message: 'the provider answered', code, retryable: false },
      { type: 'stop', reason: 'error' },
    ];
    await run(broken, paid({ estimatedPromptTokens: 700 }));
    expect(settled()).toMatchObject({ outcome: 'failed', absorbedProviderCostMicrousd: 9_000 });
    expect((settled() as { neverCharged?: boolean }).neverCharged).toBe(fault ? true : undefined);

    await run(broken, freeTurn());
    const [free] = vi.mocked(settleFreeTrialRequest).mock.calls[0]!;
    expect(free.neverCharged).toBe(fault ? true : undefined);
  });

  it('books nothing for a call the provider refused', async () => {
    await run(
      [
        { type: 'error', message: 'the provider answered', code: '400', retryable: false },
        { type: 'stop', reason: 'error' },
      ],
      paid({ estimatedPromptTokens: 700 }),
    );
    expect(settled()).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    expect(settled()).not.toHaveProperty('absorbedProviderCostMicrousd');
  });

  it('charges a Free turn nothing, and books our cost', async () => {
    await run([COUNTS, { type: 'stop', reason: 'end_turn' }], {
      ...makeProcessed(),
      freeTrial: { kind: 'free_trial', userId: 'user-1', requestId: 'r', reservedMicrousd: 50_000 },
    } as unknown as ProcessedRequest);

    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 9_000 },
      }),
    );
  });

  it.each<[string, StreamChunk[], Partial<ProcessedRequest>]>([
    [
      'one word',
      [{ type: 'text-delta', delta: 'No.' }, COUNTS, { type: 'stop', reason: 'end_turn' }],
      {},
    ],
    [
      'half an answer that ran out of room',
      [{ type: 'text-delta', delta: 'Half' }, COUNTS, { type: 'stop', reason: 'max_tokens' }],
      {},
    ],
    [
      'a tool call',
      [
        { type: 'tool-use-start', toolUseId: 'call_1', name: 'lookup' },
        { type: 'tool-use-end', toolUseId: 'call_1' },
        COUNTS,
        { type: 'stop', reason: 'tool_use' },
      ],
      {},
    ],
    [
      'nothing for an API call that ran out of room',
      [COUNTS, { type: 'stop', reason: 'max_tokens' }],
      { chatSurface: 'api' },
    ],
    [
      'nothing for an API call that ended',
      [COUNTS, { type: 'stop', reason: 'end_turn' }],
      { chatSurface: 'api' },
    ],
    [
      'one space for an API call that ended',
      [{ type: 'text-delta', delta: ' ' }, COUNTS, { type: 'stop', reason: 'end_turn' }],
      { chatSurface: 'api' },
    ],
    [
      'the reasoning a developer API caller keeps',
      [
        { type: 'thinking-delta', delta: 'The answer is 42.' },
        COUNTS,
        { type: 'stop', reason: 'end_turn' },
      ],
      { chatSurface: 'api' },
    ],
    ['a refusal of the safety layer', [COUNTS, { type: 'stop', reason: 'refusal' }], {}],
  ])('charges as before a turn that delivered %s', async (_what, chunks, over) => {
    await run(chunks, paid(over));

    expect(settled()).toMatchObject({ outcome: 'completed', actualCostMicrousd: 12_000 });
    expect(settled()).not.toHaveProperty('absorbedProviderCostMicrousd');
  });
});
