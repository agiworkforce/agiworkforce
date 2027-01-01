import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';
import type { ToolLoopStepSink } from './tool-loop-anthropic';
import {
  createObservedProviderUsage,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

const mockGetE2BExecutor = vi.fn();
const mockPauseE2BSession = vi.fn();
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: (...args: unknown[]) => mockGetE2BExecutor(...args),
  pauseE2BSession: (...args: unknown[]) => mockPauseE2BSession(...args),
}));

type ManagedUsageRequestModule = typeof import('@/lib/services/managed-usage-request-service');
const mockRecordAbsorbedManagedUsage = vi.fn(async (..._args: unknown[]) => null);
const mockReserveManagedUsageProviderStep = vi.fn(async (..._args: unknown[]) => ({
  availableMicrousd: 1_000_000,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageRequestModule>()),
  recordAbsorbedManagedUsage: (...args: unknown[]) => mockRecordAbsorbedManagedUsage(...args),
  coverManagedUsageStep: (...args: unknown[]) => mockReserveManagedUsageProviderStep(...args),
}));

const mockUngivenStaysUncharged = vi.fn(async (..._args: unknown[]) => true);
vi.mock('./ungiven-step', () => ({
  ungivenStepStaysUncharged: (...args: unknown[]) => mockUngivenStaysUncharged(...args),
}));

const mockExecuteWebMcpTool = vi.fn();
vi.mock('@/lib/mcp-tool-executor', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/mcp-tool-executor')>('@/lib/mcp-tool-executor');
  return {
    ...actual,
    executeWebMcpTool: (...args: unknown[]) => mockExecuteWebMcpTool(...args),
    getWebMcpCatalog: vi.fn(),
  };
});

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-1',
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
      messages: [{ role: 'user', content: 'summarize PR 7 in acme/app' }],
      max_tokens: 1000,
      stream: true,
    },
  };
}

/** The same turn on a model that has a price, for the steps whose cost is asked about. */
function pricedProcessed(): ProcessedRequest {
  const processed = makeProcessed();
  const model = getDefaultModelFor('premium', 'chat')!;
  return {
    ...processed,
    requestedModel: model,
    provider: getModelMetadataById(model)!.provider,
    chatRequest: { ...processed.chatRequest, model },
    llmRequest: { ...processed.llmRequest, model },
  };
}

function emptyAnswer(): ReadableStream {
  const lines = [{ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }].map(
    (frame) => `data: ${JSON.stringify(frame)}\n\n`,
  );
  return new ReadableStream({
    start(controller) {
      for (const line of [...lines, 'data: [DONE]\n\n']) {
        controller.enqueue(new TextEncoder().encode(line));
      }
      controller.close();
    },
  });
}

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<void> {
  for await (const _value of gen) void _value;
}

function stoppedStream(sink: ToolLoopStepSink, inputTokens: number): ReadableStream {
  return new ReadableStream({
    start(controller) {
      controller.error(Object.assign(new Error('Request was aborted.'), { name: 'AbortError' }));
      setTimeout(() => {
        if (sink.usage) {
          sink.usage.providerCalls += 1;
          sink.usage.inputTokens += inputTokens;
        }
      }, 20);
    },
  });
}

function afterLateUsage(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 60));
}

describe('runToolLoop, a provider step that stops before any output', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    mockPauseE2BSession.mockReset();
    mockExecuteWebMcpTool.mockReset();
    mockRecordAbsorbedManagedUsage.mockClear();
    mockUngivenStaysUncharged.mockReset().mockResolvedValue(true);
  });

  it('hands its operation no usage to charge, even when the stream measures some after the stop', async () => {
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) =>
        stoppedStream(sink as ToolLoopStepSink, 7773),
    );
    const seen: (ObservedProviderUsage | null)[] = [];

    await drain(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        userId: 'user-1',
        shouldPropagateExecutionError: () => true,
        providerExecutor: async ({ execute, failureUsage }) => {
          try {
            return await execute();
          } catch (error) {
            seen.push(failureUsage());
            throw error;
          }
        },
      }),
    ).catch(() => undefined);
    await afterLateUsage();

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((usage) => usage === null)).toBe(true);
  });

  it('adds nothing to the turn usage when the loop runs inline', async () => {
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) =>
        stoppedStream(sink as ToolLoopStepSink, 7773),
    );
    const usage = createObservedProviderUsage();

    await drain(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        shouldPropagateExecutionError: () => true,
      }),
    ).catch(() => undefined);
    await afterLateUsage();

    expect(usage).toMatchObject({ providerCalls: 0, inputTokens: 0 });
  });

  it('records an attempt abandoned before any usage as absorbed spend, not a charge (E2E-56)', async () => {
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) =>
        stoppedStream(sink as ToolLoopStepSink, 7773),
    );
    const usage = createObservedProviderUsage();

    await drain(
      runToolLoop({ ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        shouldPropagateExecutionError: () => true,
      }),
    ).catch(() => undefined);

    expect(usage).toMatchObject({ providerCalls: 0, inputTokens: 0 });
    expect(mockRecordAbsorbedManagedUsage).toHaveBeenCalledTimes(1);
    const [booking] = mockRecordAbsorbedManagedUsage.mock.calls[0] as [Record<string, unknown>];
    expect(booking).toMatchObject({
      reason: 'attempt_abandoned',
      attemptRef: expect.stringMatching(/^provider:1/),
    });
    expect(booking['providerCostMicrousd']).toEqual(expect.any(Number));
    expect(booking['usage']).toMatchObject({ inputTokens: expect.any(Number) });
    expect((booking['usage'] as { inputTokens: number }).inputTokens).toBeGreaterThan(0);
  });

  it('bills an attempt stopped before its answer once the day allows no more uncharged ones', async () => {
    mockUngivenStaysUncharged.mockResolvedValue(false);
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) => {
        Object.assign(sink as ToolLoopStepSink, { thinkingText: 'Let me see. '.repeat(50) });
        return stoppedStream(sink as ToolLoopStepSink, 0);
      },
    );
    const usage = createObservedProviderUsage();
    const receipts: unknown[] = [];

    await drain(
      runToolLoop({ ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        shouldPropagateExecutionError: () => true,
        providerExecutor: async ({ execute, failureUsage }) => {
          try {
            return await execute();
          } catch (error) {
            receipts.push(structuredClone(failureUsage()));
            throw error;
          }
        },
      }),
    ).catch(() => undefined);

    expect(mockUngivenStaysUncharged).toHaveBeenCalledWith(
      expect.objectContaining({ managedUsage: { reservationId: 'r-1' } }),
      expect.objectContaining({
        attemptRef: expect.stringMatching(/^provider:1/),
        neverCharged: false,
      }),
    );
    expect(usage.providerCalls).toBe(1);
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(100);
    // The run's own ledger charges the step as well, when another process settles the run.
    expect(receipts).toEqual([expect.objectContaining({ providerCalls: 1 })]);
    expect(mockRecordAbsorbedManagedUsage).not.toHaveBeenCalled();
  });

  it('has counted a step the reader leaves between two lines before the turn settles', async () => {
    mockBuildToolLoopStream.mockImplementation(async (...args: unknown[]) => {
      const sink = args[4] as ToolLoopStepSink;
      const signal = args[5] as AbortSignal;
      sink.thinkingText = 'Let me see. '.repeat(50);
      return new ReadableStream({
        start(controller) {
          const thought = { choices: [{ index: 0, delta: { content: '<thinking>Let me see.' } }] };
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(thought)}\n\n`));
          signal.addEventListener('abort', () =>
            controller.error(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        },
      });
    });
    const turn = runToolLoop(
      { ...pricedProcessed(), managedUsage: { reservationId: 'r-1' } } as never,
      { approvalMode: 'auto', userId: 'user-1' },
    );
    for (;;) {
      const { value, done } = await turn.next();
      if (done) throw new Error('the turn ended before the model thought');
      if (new TextDecoder().decode(value).includes('Let me see.')) break;
    }
    expect(mockRecordAbsorbedManagedUsage).not.toHaveBeenCalled();

    await turn.return(undefined);

    expect(mockRecordAbsorbedManagedUsage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ reason: 'attempt_abandoned' }),
    );
  });

  it('carries the estimate of a Free step that gave nothing to its settlement', async () => {
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) => {
        Object.assign(sink as ToolLoopStepSink, { thinkingText: 'Let me see. '.repeat(50) });
        return stoppedStream(sink as ToolLoopStepSink, 0);
      },
    );
    const usage = createObservedProviderUsage();
    const receipts: Array<ObservedProviderUsage | null> = [];
    const free = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'req-1',
      reservedMicrousd: 50_000,
    };

    await drain(
      runToolLoop({ ...pricedProcessed(), freeTrial: free } as never, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        shouldPropagateExecutionError: () => true,
        providerExecutor: async ({ execute, failureUsage }) => {
          try {
            return await execute();
          } catch (error) {
            receipts.push(structuredClone(failureUsage()));
            throw error;
          }
        },
      }),
    ).catch(() => undefined);

    expect(usage.providerCalls).toBe(0);
    expect(usage.absorbedMicrousd).toBeGreaterThan(0);
    expect(receipts).toEqual([
      expect.objectContaining({ providerCalls: 0, absorbedMicrousd: usage.absorbedMicrousd }),
    ]);
  });

  it.each([
    ['an app', 'web', 0],
    ['the developer API', 'api', 1],
  ] as const)(
    'counts an empty answer that came without counts for %s',
    async (_name, chatSurface, billedCalls) => {
      mockBuildToolLoopStream.mockImplementation(async () => emptyAnswer());
      const usage = createObservedProviderUsage();

      await drain(
        runToolLoop(
          { ...pricedProcessed(), chatSurface, managedUsage: { reservationId: 'r-1' } } as never,
          { approvalMode: 'auto', userId: 'user-1', usage },
        ),
      );

      expect(usage.providerCalls).toBe(billedCalls);
      expect(mockRecordAbsorbedManagedUsage).toHaveBeenCalledTimes(1 - billedCalls);
    },
  );

  it('says when the provider alone failed the step that ends the run', async () => {
    const faults: boolean[] = [];
    const end = async (status: number) => {
      faults.length = 0;
      mockBuildToolLoopStream.mockImplementation(
        async (
          _provider: unknown,
          _processed: unknown,
          _request: unknown,
          _model: unknown,
          sink,
        ) => {
          Object.assign(sink as ToolLoopStepSink, { thinkingText: 'Let me see.' });
          throw Object.assign(new Error('the provider answered'), { status });
        },
      );
      await drain(
        runToolLoop({ ...pricedProcessed(), managedUsage: { reservationId: 'r-1' } } as never, {
          approvalMode: 'auto',
          userId: 'user-1',
          onProviderFault: (fault) => faults.push(fault),
        }),
      );
      return [...faults];
    };
    expect(await end(401)).toEqual([true]);
    expect(mockUngivenStaysUncharged.mock.calls.at(-1)?.[1]).toMatchObject({ neverCharged: true });
    expect(await end(400)).toEqual([]);
    expect(mockUngivenStaysUncharged.mock.calls.at(-1)?.[1]).toMatchObject({ neverCharged: false });
  });

  it('absorbs the counts and the thinking of an attempt stopped before its answer', async () => {
    mockBuildToolLoopStream.mockImplementation(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) => {
        Object.assign(sink as ToolLoopStepSink, {
          openingUsage: { inputTokens: 12, cacheReadTokens: 40_000, cacheWriteTokens: 9_000 },
          thinkingText: 'Let me see. '.repeat(50),
        });
        return stoppedStream(sink as ToolLoopStepSink, 0);
      },
    );
    const usage = createObservedProviderUsage();

    await drain(
      runToolLoop({ ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        shouldPropagateExecutionError: () => true,
      }),
    ).catch(() => undefined);

    expect(usage).toMatchObject({ providerCalls: 0, inputTokens: 0, outputTokens: 0 });
    const [booking] = mockRecordAbsorbedManagedUsage.mock.calls[0] as [Record<string, unknown>];
    expect(booking['usage']).toMatchObject({
      inputTokens: 12,
      cacheReadTokens: 40_000,
      cacheWriteTokens: 9_000,
    });
    expect((booking['usage'] as { outputTokens: number }).outputTokens).toBeGreaterThan(100);
  });

  it('absorbs a failed attempt that is rotated away from instead of billing it (item 7)', async () => {
    const encoder = new TextEncoder();
    mockBuildToolLoopStream
      .mockImplementationOnce(
        async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) =>
          new ReadableStream({
            start(controller) {
              const usage = (sink as ToolLoopStepSink).usage;
              if (usage) {
                usage.providerCalls += 1;
                usage.inputTokens += 5_000;
                usage.outputTokens += 40;
              }
              controller.error(Object.assign(new Error('upstream overloaded'), { status: 529 }));
            },
          }),
      )
      .mockImplementationOnce(
        async (
          _provider: unknown,
          _processed: unknown,
          _request: unknown,
          _model: unknown,
          sink,
        ) => {
          const usage = (sink as ToolLoopStepSink).usage;
          if (usage) {
            usage.providerCalls += 1;
            usage.inputTokens += 1_200;
            usage.outputTokens += 30;
          }
          return new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Done.' }, finish_reason: 'stop' }] })}\n\n`,
                ),
              );
              controller.close();
            },
          });
        },
      );
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;
    const rotatedTo = {
      ...makeProcessed(),
      provider: 'anthropic',
      managedUsage: { reservationId: 'r-1' },
    } as never;
    const usage = createObservedProviderUsage();
    const absorbedOperations: string[] = [];

    await drain(
      runToolLoop(processed, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        failover: { next: () => ({ provider: 'anthropic', processed: rotatedTo }) },
        onProviderAttemptAbsorbed: async (operationKey) => {
          absorbedOperations.push(operationKey);
        },
      }),
    );

    // Billed: the attempt that answered, and only it.
    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 1_200, outputTokens: 30 });
    expect(mockRecordAbsorbedManagedUsage).toHaveBeenCalledTimes(1);
    const [booking] = mockRecordAbsorbedManagedUsage.mock.calls[0] as [Record<string, unknown>];
    expect(booking).toMatchObject({
      attemptRef: 'provider:1',
      reason: 'attempt_rotated',
      provider: 'openai',
      usage: expect.objectContaining({ inputTokens: 5_000, outputTokens: 40 }),
    });
    expect(absorbedOperations).toEqual(['provider:1']);
  });

  it('still bills a failed attempt when no other attempt follows', async () => {
    mockBuildToolLoopStream.mockImplementationOnce(
      async (_provider: unknown, _processed: unknown, _request: unknown, _model: unknown, sink) =>
        new ReadableStream({
          start(controller) {
            const usage = (sink as ToolLoopStepSink).usage;
            if (usage) {
              usage.providerCalls += 1;
              usage.inputTokens += 5_000;
            }
            controller.error(Object.assign(new Error('request refused'), { status: 400 }));
          },
        }),
    );
    const usage = createObservedProviderUsage();

    await drain(
      runToolLoop({ ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never, {
        approvalMode: 'auto',
        userId: 'user-1',
        usage,
        failover: { next: () => null },
      }),
    ).catch(() => undefined);

    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 5_000 });
    expect(mockRecordAbsorbedManagedUsage).not.toHaveBeenCalled();
  });
});
