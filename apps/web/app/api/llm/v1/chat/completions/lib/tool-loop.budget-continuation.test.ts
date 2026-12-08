import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getE2BExecutor: vi.fn(),
  pauseE2BSession: vi.fn(),
}));

import {
  runToolLoop,
  type ToolLoopInvocationCheckpoint,
  type ToolLoopProviderExecutor,
} from './tool-loop';
import { CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS } from '@/lib/deadline-policy';
import { TURN_TIME_BUDGET_CODE, TURN_TIME_BUDGET_MESSAGE } from './upstream-error-copy';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function sseStreamFrom(lines: string[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

function toolCallStep(): ReadableStream {
  return sseStreamFrom([
    chunk({
      tool_calls: [{ index: 0, id: 'call_1', function: { name: 'web_search', arguments: '' } }],
    }),
    chunk({
      tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ query: 'budget' }) } }],
    }),
    chunk({}, 'tool_calls'),
  ]);
}

function reasoningThatNeverEnds(): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(chunk({ content: '<thinking>Weighing the layout' })));
    },
  });
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-budget-continuation',
    chatRequest: { model: 'gpt-test', messages: [], stream: true } as never,
    conversationId: undefined,
    requestedModel: 'gpt-test',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'gpt-test',
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Build a budget workbook' }],
      max_tokens: 1000,
      stream: true,
      tools: [
        {
          type: 'function',
          function: {
            name: 'web_search',
            description: 'Search the web.',
            parameters: { type: 'object', properties: { query: { type: 'string' } } },
          },
        },
      ],
    } as never,
  } as ProcessedRequest;
}

async function drainWithFakeTimers(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  const drained = (async () => {
    for await (const value of gen) out += decoder.decode(value);
  })();
  for (let i = 0; i < 60; i += 1) {
    await vi.advanceTimersByTimeAsync(5_000);
  }
  await drained;
  return out;
}

function lateClock(startMs: number, lateByMs: number): () => number {
  let reads = 0;
  return () => (reads++ === 0 ? startMs : startMs + lateByMs);
}

describe('runToolLoop, a reasoning step that outruns the durable invocation budget', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hands the step to a fresh invocation with the tool results kept, instead of failing', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCallStep())
      .mockResolvedValueOnce(reasoningThatNeverEnds());
    const checkpoints: ToolLoopInvocationCheckpoint[] = [];

    const output = await drainWithFakeTimers(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
        now: lateClock(7_000_000, 74_000),
        toolExecutor: async () => ({ content: 'Search results for budget', isError: false }),
        onInvocationCheckpoint: async (checkpoint) => {
          checkpoints.push(checkpoint);
        },
      }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0]?.completedSteps).toBe(2);
    const kept = JSON.stringify(checkpoints[0]?.messages);
    expect(kept).toContain('Search results for budget');
    expect(kept).not.toContain('Weighing the layout');
    expect(output).not.toContain('x_stream_error');
    expect(output).not.toContain(TURN_TIME_BUDGET_CODE);
    expect(output).not.toContain('provider_timeout');
  });

  it('stops visibly when the step already had a whole invocation to itself', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(reasoningThatNeverEnds());
    const checkpoints: ToolLoopInvocationCheckpoint[] = [];

    const output = await drainWithFakeTimers(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
        now: () => 8_000_000,
        initialCompletedSteps: 2,
        invocationContinuation: true,
        onInvocationCheckpoint: async (checkpoint) => {
          checkpoints.push(checkpoint);
        },
      }),
    );

    expect(checkpoints).toHaveLength(0);
    expect(output).toContain(TURN_TIME_BUDGET_MESSAGE);
    expect(output).toContain(`"code":"${TURN_TIME_BUDGET_CODE}"`);
    expect(output).toContain('"retryable":true');
    expect(output).not.toContain('faster model');
    expect(output).not.toContain("ran past this turn's remaining time budget");
    expect(output).toContain('[DONE]');
  });

  it('stops visibly with the time budget copy when nothing can carry the step on', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCallStep())
      .mockResolvedValueOnce(reasoningThatNeverEnds());

    const output = await drainWithFakeTimers(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
        now: lateClock(9_000_000, 74_000),
        toolExecutor: async () => ({ content: 'Search results for budget', isError: false }),
      }),
    );

    expect(output).toContain(TURN_TIME_BUDGET_MESSAGE);
    expect(output).toContain(`"code":"${TURN_TIME_BUDGET_CODE}"`);
    expect(output).not.toContain('faster model');
    expect(output).toContain('[DONE]');
  });

  it('reruns the cut step under a key the durable journal has not recorded, and answers', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCallStep())
      .mockResolvedValueOnce(reasoningThatNeverEnds())
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Here is your budget workbook.' }), chunk({}, 'stop')]),
      );
    const journal = new Map<string, 'completed' | 'failed'>();
    const providerExecutor: ToolLoopProviderExecutor = async ({ operationKey, execute }) => {
      if (journal.has(operationKey)) {
        throw new Error(`journal replayed ${operationKey} as ${journal.get(operationKey)}`);
      }
      try {
        const result = await execute();
        journal.set(operationKey, 'completed');
        return result;
      } catch (error) {
        journal.set(operationKey, 'failed');
        throw error;
      }
    };
    const checkpoints: ToolLoopInvocationCheckpoint[] = [];

    await drainWithFakeTimers(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
        now: lateClock(10_000_000, 74_000),
        providerExecutor,
        toolExecutor: async () => ({ content: 'Search results for budget', isError: false }),
        onInvocationCheckpoint: async (checkpoint) => {
          checkpoints.push(checkpoint);
        },
      }),
    );
    const checkpoint = checkpoints[0];
    expect(checkpoint).toBeDefined();
    const continued = makeProcessed();
    continued.llmRequest = { ...continued.llmRequest, messages: checkpoint!.messages };

    const output = await drainWithFakeTimers(
      runToolLoop(continued, {
        approvalMode: 'auto',
        maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
        now: () => 11_000_000,
        providerExecutor,
        initialCompletedSteps: checkpoint!.completedSteps,
        invocationContinuation: true,
        eventSessionId: checkpoint!.sessionId,
        eventTurnId: checkpoint!.turnId,
        initialEventSequence: checkpoint!.nextEventSequence,
        onInvocationCheckpoint: async (next) => {
          checkpoints.push(next);
        },
      }),
    );

    expect([...journal.entries()]).toEqual([
      ['provider:1', 'completed'],
      ['provider:2', 'failed'],
      ['provider:3', 'completed'],
    ]);
    expect(checkpoints).toHaveLength(1);
    expect(output).toContain('Here is your budget workbook.');
    expect(output).not.toContain('journal replayed');
    expect(output).not.toContain('x_stream_error');
  });
});
