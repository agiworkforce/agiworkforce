import { describe, it, expect, vi, beforeEach } from 'vitest';
type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');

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

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageModule>()),
  reserveManagedUsageProviderStep: vi.fn(),
  ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

/**
 * The ads facts and the tool-free memory rule read `toolExecutionObserved` as
 * "no tool ran" when it is absent, so every tool the provider runs inside its
 * own turn has to set it, not only a web search.
 */
function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function closedStream(lines: string[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-provider-tool-observed',
    chatRequest: { model: 'claude-test', messages: [], stream: true } as never,
    conversationId: undefined,
    requestedModel: 'claude-test',
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'claude-test',
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'claude-test',
      messages: [{ role: 'user', content: 'What does this page say?' }],
      max_tokens: 1000,
      stream: true,
      tools: [{ type: 'web_fetch_20260209', name: 'web_fetch', allowed_callers: ['direct'] }],
    } as never,
  } as ProcessedRequest;
}

async function run(lines: string[]): Promise<ProcessedRequest> {
  const processed = makeProcessed();
  mockBuildToolLoopStream.mockResolvedValueOnce(closedStream(lines));
  for await (const _ of runToolLoop(processed, { approvalMode: 'auto' })) {
    // drained
  }
  return processed;
}

beforeEach(() => {
  mockBuildToolLoopStream.mockReset();
});

describe('runToolLoop marks a provider-run tool as executed', () => {
  it('leaves a plain answer unmarked', async () => {
    const processed = await run([chunk({ content: 'It is a recipe.' }), chunk({}, 'stop')]);

    expect(processed.toolExecutionObserved).toBeFalsy();
  });

  it.each(['web_fetch', 'code_execution'])(
    'marks a turn in which the provider ran %s, which no search signal names',
    async (name) => {
      const processed = await run([
        chunk({ x_tool_status: { type: 'server_tool_use', name, tool_use_id: 'srvtoolu_1' } }),
        chunk({ content: 'It is a recipe.' }),
        chunk({}, 'stop'),
      ]);

      expect(processed.toolExecutionObserved).toBe(true);
    },
  );
});
