import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels, type ModelMetadata } from '@agiworkforce/types';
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

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

function anthropicModel(predicate: (model: ModelMetadata) => boolean, what: string): string {
  const model = listCanonicalModels().find(
    (candidate) => candidate.provider === 'anthropic' && predicate(candidate),
  );
  if (!model) throw new Error(`the catalogue carries no Anthropic ${what}`);
  return model.id;
}

const REJECTS_FORCED = anthropicModel(
  (model) => model.providerCompatibility?.forcedToolChoice === false,
  'model that rejects a forced tool choice',
);
const ACCEPTS_FORCED = anthropicModel(
  (model) => model.providerCompatibility?.forcedToolChoice !== false,
  'model that accepts a forced tool choice',
);
const CALLER_TOOL = {
  type: 'function',
  function: {
    name: 'write_note',
    description: 'Write a note.',
    parameters: { type: 'object', properties: {} },
  },
};
const FORCED = { type: 'function', function: { name: 'write_note' } };

function processedFor(model: string, thinking?: { type: string }): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-tool-choice-1',
    chatRequest: { model, messages: [], stream: true, tools: [CALLER_TOOL] } as never,
    conversationId: undefined,
    requestedModel: model,
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 4096,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: model,
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model,
      messages: [{ role: 'user', content: 'Run the numbers.' }],
      max_tokens: 4096,
      stream: true,
      tools: [CALLER_TOOL],
      tool_choice: FORCED,
      ...(thinking ? { thinking } : {}),
    } as never,
  } as ProcessedRequest;
}

function answered(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: 'stop' }] })}\n\n`,
        ),
      );
      controller.close();
    },
  });
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of generator) out += decoder.decode(value);
  return out;
}

function sentToolChoice(call: number): unknown {
  return (mockBuildToolLoopStream.mock.calls[call]?.[2] as { tool_choice?: unknown }).tool_choice;
}

describe('the tool choice an attempt sends', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockBuildToolLoopStream.mockResolvedValue(answered('Done.'));
  });

  it('never forces a tool on a Claude model that rejects forced use', async () => {
    await drain(
      runToolLoop(processedFor(REJECTS_FORCED, { type: 'adaptive' }), { approvalMode: 'auto' }),
    );
    expect(sentToolChoice(0)).toBe('auto');
  });

  it('never forces a tool on Claude while manual thinking is on', async () => {
    await drain(
      runToolLoop(processedFor(ACCEPTS_FORCED, { type: 'enabled' }), { approvalMode: 'auto' }),
    );
    expect(sentToolChoice(0)).toBe('auto');
  });

  it('keeps a required forced call where the model accepts it', async () => {
    await drain(
      runToolLoop(processedFor(ACCEPTS_FORCED, { type: 'adaptive' }), { approvalMode: 'auto' }),
    );
    expect(sentToolChoice(0)).toEqual(FORCED);
  });
});

describe('a provider refusing the tool choice field', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  it('resends once with tool_choice auto and answers', async () => {
    mockBuildToolLoopStream
      .mockRejectedValueOnce(
        Object.assign(
          new Error(
            'Anthropic API error (400): 400 {"type":"error","error":{"type":"invalid_request_error","message":"tool_choice: type \\"tool\\" and \\"any\\" are not supported for this model."}}',
          ),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(answered('Answered with auto.'));

    const output = await drain(
      runToolLoop(processedFor(ACCEPTS_FORCED, { type: 'adaptive' }), { approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(sentToolChoice(0)).toEqual(FORCED);
    expect(sentToolChoice(1)).toBe('auto');
    expect(output).toContain('Answered with auto.');
    expect(output).not.toContain('x_stream_error');
  });

  it('shows the rejected-request notice, never the retired-model one, when the resend fails too', async () => {
    const refusal = () =>
      Object.assign(
        new Error(
          'Anthropic API error (400): 400 {"type":"error","error":{"type":"invalid_request_error","message":"tools.0.name: invalid tool name"}}',
        ),
        { status: 400 },
      );
    mockBuildToolLoopStream.mockRejectedValue(refusal());

    const output = await drain(
      runToolLoop(processedFor(ACCEPTS_FORCED, { type: 'adaptive' }), { approvalMode: 'auto' }),
    );

    expect(output).toContain(
      "The provider didn't accept this request. Try again without unusual attachments.",
    );
    expect(output).not.toContain(
      "This model isn't available and may be retired. Choose another or switch to Auto.",
    );
  });
});
