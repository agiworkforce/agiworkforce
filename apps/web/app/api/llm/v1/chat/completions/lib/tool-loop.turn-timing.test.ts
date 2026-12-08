import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/container-files');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: vi.fn(async () => null),
  pauseE2BSession: vi.fn(),
}));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: vi.fn(),
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));
vi.mock('@/lib/server/container-files', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, persistGeneratedFiles: vi.fn(async () => ({ files: [], failedCount: 0 })) };
});

import { runToolLoop } from './tool-loop';
import { createTurnTiming, runWithTurnTiming } from './turn-timing';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

function sseStreamFrom(lines: string[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function makeProcessed(goal?: string): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-timing',
    chatRequest: {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
      ...(goal ? { agi_work_goal: { goal } } : {}),
    } as never,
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
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 1000,
      stream: true,
    },
  };
}

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of gen) out += decoder.decode(value);
  return out;
}

beforeEach(() => {
  mockBuildToolLoopStream.mockReset();
});

describe('runToolLoop before and at the first answer token', () => {
  it('never calls the provider when a stop was requested, even with a pause read alongside it', async () => {
    const isCancellationRequested = vi.fn().mockResolvedValue(true);
    const isPauseRequested = vi.fn().mockResolvedValue(true);
    const onPauseCheckpoint = vi.fn();

    const output = await drain(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        isCancellationRequested,
        isPauseRequested,
        onPauseCheckpoint,
      }),
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(onPauseCheckpoint).not.toHaveBeenCalled();
    expect(output).toContain('data: [DONE]');
  });

  it('never calls the provider when a pause was requested', async () => {
    const onPauseCheckpoint = vi.fn().mockResolvedValue(undefined);

    await drain(
      runToolLoop(makeProcessed(), {
        approvalMode: 'auto',
        isCancellationRequested: vi.fn().mockResolvedValue(false),
        isPauseRequested: vi.fn().mockResolvedValue(true),
        onPauseCheckpoint,
      }),
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(onPauseCheckpoint).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['without failover', {}],
    ['with failover configured', { failover: { next: () => null } }],
  ])(
    'yields the first answer text before the provider sends anything else (%s)',
    async (_label, extra) => {
      let release!: () => void;
      const rest = new Promise<void>((resolve) => {
        release = resolve;
      });
      const encoder = new TextEncoder();
      mockBuildToolLoopStream.mockResolvedValueOnce(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(encoder.encode(chunk({ content: 'Hello' })));
            await rest;
            controller.enqueue(encoder.encode(chunk({ content: ' world' })));
            controller.enqueue(encoder.encode(chunk({}, 'stop')));
            controller.close();
          },
        }),
      );
      const generator = runToolLoop(makeProcessed(), { approvalMode: 'auto', ...extra });
      const decoder = new TextDecoder();
      let seen = '';
      while (!seen.includes('"content":"Hello"')) {
        const next = await generator.next();
        if (next.done) break;
        seen += decoder.decode(next.value);
      }

      expect(seen).toContain('"content":"Hello"');
      expect(seen).not.toContain(' world');
      release();
      for await (const value of generator) seen += decoder.decode(value);
      expect(seen).toContain(' world');
    },
  );

  it('records the provider segments of the first step in order, summing to the total', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ role: 'assistant' }), chunk({ content: 'Hi' }), chunk({}, 'stop')]),
    );
    const timing = createTurnTiming();

    await runWithTurnTiming(timing, () =>
      drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' })),
    );

    const snapshot = timing.snapshot();
    expect(snapshot.segments.map((segment) => segment.name)).toEqual([
      'loop_setup',
      'step_checks',
      'step_reservation',
      'provider_dispatch',
      'provider_connect',
      'provider_first_line',
      'provider_first_text',
      'first_answer_line',
      'unattributed',
    ]);
    expect(snapshot.segments.reduce((sum, segment) => sum + segment.durMs, 0)).toBeCloseTo(
      snapshot.totalMs,
      0,
    );
  });
});
