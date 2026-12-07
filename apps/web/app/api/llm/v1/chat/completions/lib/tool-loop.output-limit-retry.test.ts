import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getProviderConfig,
  listCanonicalModels,
  resolveMaxOutputTokens,
  resolveModelOutputTokenLimit,
  resolveTurnOutputTokens,
  type ModelMetadata,
} from '@agiworkforce/types';
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');
type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => {
  const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() };
  return { ...(await importOriginal<LoggerModule>()), logger, default: logger };
});
const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: vi.fn(),
  pauseE2BSession: vi.fn(),
}));

import { outputLimitRetryCeiling, runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const alwaysReasoning: ModelMetadata = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      getProviderConfig(candidate.provider)?.outputLimitIncludesReasoning === true &&
      candidate.reasoning?.canDisableThinking === false &&
      (candidate.reasoning.supportedEfforts ?? []).includes('xhigh') &&
      (candidate.transientSameRouteRetries ?? 0) === 0 &&
      (candidate.maxOutputTokens ?? 0) > resolveMaxOutputTokens(candidate.id),
  );
  if (!model) throw new Error('the catalogue carries no model that always reasons');
  return model;
})();

const xhighCap = resolveTurnOutputTokens(
  alwaysReasoning.id,
  resolveMaxOutputTokens(alwaysReasoning.id),
  { effort: 'xhigh' },
);

function processedAtXhigh(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-reasoning-retry-1',
    chatRequest: { model: alwaysReasoning.id, messages: [], stream: true } as never,
    conversationId: undefined,
    requestedModel: alwaysReasoning.id,
    provider: alwaysReasoning.provider,
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: xhighCap,
    reasoningRoomInOutputCap: true,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: alwaysReasoning.id,
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: alwaysReasoning.id,
      messages: [{ role: 'user', content: 'Prove the theorem.' }],
      max_tokens: xhighCap,
      effort: 'xhigh',
      stream: true,
    } as never,
  } as ProcessedRequest;
}

function sseStream(events: Record<string, unknown>[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

function reasonedOutOfRoom(): ReadableStream<Uint8Array> {
  return sseStream([
    { choices: [{ index: 0, delta: { reasoning: 'Working through the cases.' } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'length' }] },
  ]);
}

function answered(text: string): ReadableStream<Uint8Array> {
  return sseStream([{ choices: [{ index: 0, delta: { content: text }, finish_reason: 'stop' }] }]);
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of generator) out += decoder.decode(value);
  return out;
}

describe('outputLimitRetryCeiling', () => {
  it('lets a reasoning turn retry past the answer ceiling up to the model limit', () => {
    expect(
      outputLimitRetryCeiling(
        { requestedModel: alwaysReasoning.id, reasoningRoomInOutputCap: true },
        { model: alwaysReasoning.id, effort: 'xhigh', thinking: undefined },
      ),
    ).toBe(resolveModelOutputTokenLimit(alwaysReasoning.id));
  });

  it('keeps the answer ceiling on a turn the processor gave no reasoning room', () => {
    expect(
      outputLimitRetryCeiling(
        { requestedModel: alwaysReasoning.id },
        { model: alwaysReasoning.id, effort: 'xhigh', thinking: undefined },
      ),
    ).toBe(resolveMaxOutputTokens(alwaysReasoning.id));
  });

  it('keeps the answer ceiling when the attempt sends no reasoning', () => {
    expect(
      outputLimitRetryCeiling(
        { requestedModel: alwaysReasoning.id, reasoningRoomInOutputCap: true },
        { model: alwaysReasoning.id, effort: 'none', thinking: undefined },
      ),
    ).toBe(resolveMaxOutputTokens(alwaysReasoning.id));
  });
});

describe('runToolLoop when reasoning ran the cap out before any answer', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  it('retries once with a larger cap on a model with no configured same-route retry', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(reasonedOutOfRoom())
      .mockResolvedValueOnce(answered('Proved with more room.'));

    const output = await drain(
      runToolLoop(processedAtXhigh(), { approvalMode: 'auto', failover: { next: vi.fn() } }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    const retried = mockBuildToolLoopStream.mock.calls[1]?.[2] as { max_tokens: number };
    expect(retried.max_tokens).toBe(
      Math.min(resolveModelOutputTokenLimit(alwaysReasoning.id), xhighCap * 2),
    );
    expect(output).toContain('Proved with more room.');
    expect(output).not.toContain('x_stream_error');
  });

  it('tells the reader the model spent its budget thinking, with Try again, when the retry runs out too', async () => {
    const reasoningOutOfRoom = async (...args: unknown[]) => {
      const sink = args[4] as { usage: { reasoningTokens?: number } };
      sink.usage.reasoningTokens = xhighCap;
      return reasonedOutOfRoom();
    };
    mockBuildToolLoopStream
      .mockImplementationOnce(reasoningOutOfRoom)
      .mockImplementationOnce(reasoningOutOfRoom);

    const output = await drain(
      runToolLoop(processedAtXhigh(), { approvalMode: 'auto', failover: { next: vi.fn() } }),
    );

    const line = output.split('\n').find((entry) => entry.includes('x_stream_error'));
    expect(line).toBeDefined();
    const streamError = JSON.parse(line!.replace(/^data: /, '')).choices[0].delta.x_stream_error;
    expect(streamError).toMatchObject({
      code: 'reasoning_budget_exhausted',
      retryable: true,
      message: 'The model used its whole budget thinking before it answered. Try again.',
    });
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
  });
});
