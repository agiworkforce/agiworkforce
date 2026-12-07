import { beforeEach, describe, expect, it, vi } from 'vitest';
type ClaimedScopeModule = typeof import('@/lib/server/claimed-user-scope-db');
type MemoryToolsModule = typeof import('@/lib/server/tools/memory-tools');

const mocks = vi.hoisted(() => ({
  stream: vi.fn(),
  executeMemoryTool: vi.fn(),
}));

vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: mocks.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedScopeModule>()),
  createClaimedUserScopedDb: () => ({ query: async () => [] }),
}));
vi.mock('@/lib/server/tools/memory-tools', async (importOriginal) => ({
  ...(await importOriginal<MemoryToolsModule>()),
  executeMemoryTool: mocks.executeMemoryTool,
}));

import { memoryToolDefinitions, SAVE_MEMORY_TOOL_NAME } from '@/lib/server/tools/memory-tools';
import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type RuntimeModule = typeof import('@/lib/e2b/runtime');

const FACT = { fact: 'Prefers tea over coffee' };

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

const SAVE_CALL = {
  choices: [
    {
      delta: {
        tool_calls: [
          {
            index: 0,
            id: 'call-memory-1',
            type: 'function',
            function: { name: SAVE_MEMORY_TOOL_NAME, arguments: JSON.stringify(FACT) },
          },
        ],
      },
      index: 0,
    },
  ],
  model: 'fixture-model',
};
const TOOL_CALLS_DONE = { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }] };
const ANSWER = [
  { choices: [{ delta: { content: 'Noted.' }, index: 0 }], model: 'fixture-model' },
  { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] },
];

function makeProcessed(
  messages: ProcessedRequest['llmRequest']['messages'],
  extra: Partial<ProcessedRequest> = {},
): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    requestId: 'fixture-memory-origin',
    chatRequest: { model: 'fixture-model', messages, stream: true },
    conversationId: undefined,
    requestedModel: 'fixture-model',
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'fixture-model',
      messages,
      max_tokens: 512,
      stream: true,
      tools: memoryToolDefinitions(),
    },
    ...extra,
  } as ProcessedRequest;
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<void> {
  for await (const _chunk of generator) {
    // drained for its side effects
  }
}

beforeEach(() => {
  mocks.stream.mockReset();
  mocks.executeMemoryTool
    .mockReset()
    .mockResolvedValue({ content: '{"saved":true}', isError: false });
});

describe('save_memory records whether outside content was in the turn (S-F126)', () => {
  it('saves as trusted when the turn held only the person’s own words', async () => {
    mocks.stream
      .mockResolvedValueOnce(stream([SAVE_CALL, TOOL_CALLS_DONE]))
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(makeProcessed([{ role: 'user', content: 'Remember that I prefer tea.' }]), {
        approvalMode: 'auto',
        toolApprovalPolicy: 'autonomous',
        userId: 'user-1',
      }),
    );

    expect(mocks.executeMemoryTool).toHaveBeenCalledWith(
      SAVE_MEMORY_TOOL_NAME,
      FACT,
      expect.objectContaining({ userId: 'user-1', untrustedContextPresent: false }),
    );
  });

  it('marks the saved fact as coming from a turn with outside content when an approved save resumes', async () => {
    mocks.stream.mockResolvedValueOnce(stream(ANSWER));
    const processed = makeProcessed(
      [
        { role: 'user', content: 'Read the shared notes and remember what matters.' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call-memory-1',
              type: 'function',
              function: { name: SAVE_MEMORY_TOOL_NAME, arguments: JSON.stringify(FACT) },
            },
          ],
        },
      ],
      { untrustedContextPresent: true },
    );

    await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        userId: 'user-1',
        resume: { approvals: [{ toolCallId: 'call-memory-1', decision: 'approved' }] },
      }),
    );

    expect(mocks.executeMemoryTool).toHaveBeenCalledWith(
      SAVE_MEMORY_TOOL_NAME,
      FACT,
      expect.objectContaining({ userId: 'user-1', untrustedContextPresent: true }),
    );
  });
});
