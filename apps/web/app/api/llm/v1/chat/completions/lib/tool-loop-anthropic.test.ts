import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const mockGetOptionalEnv = vi.fn((key: string) =>
  key === 'ANTHROPIC_API_KEY' ? 'mock-anthropic-key' : undefined,
);
vi.mock('@shared/utils/env', () => ({
  getOptionalEnv: (...args: [string]) => mockGetOptionalEnv(...args),
  requireEnv: (key: string) => mockGetOptionalEnv(key) ?? `mock-${key}`,
}));

const mockAnthropicStream = vi.fn();
vi.mock('@agiworkforce/providers-anthropic', () => ({
  createAnthropicAdapter: vi.fn(() => ({
    id: 'anthropic',
    label: 'Anthropic',
    auth: [],
    config: {},
    async catalog() {
      return [];
    },
    stream: (...args: unknown[]) => mockAnthropicStream(...args),
  })),
}));

vi.mock('@/lib/llm-providers/factory', () => ({
  LLMProviderFactory: {
    streamRequest: vi.fn(() => {
      throw new Error('unexpected: legacy LLMProviderFactory.streamRequest called for anthropic');
    }),
  },
}));

const mockExecuteWebMcpTool = vi.fn();
vi.mock('@/lib/mcp-tool-executor', async () => {
  const actual = await vi.importActual<ImportedModule0>('@/lib/mcp-tool-executor');
  return {
    ...actual,
    executeWebMcpTool: (...args: unknown[]) => mockExecuteWebMcpTool(...args),
  };
});

const mockGetE2BExecutor = vi.fn();
const mockPauseE2BSession = vi.fn();
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: (...args: unknown[]) => mockGetE2BExecutor(...args),
  pauseE2BSession: (...args: unknown[]) => mockPauseE2BSession(...args),
}));

import { runToolLoop } from './tool-loop';
import {
  anthropicPromptCacheTtls,
  buildServingRouteId,
  chunksToOpenAiSse,
  type ToolLoopStepSink,
} from './tool-loop-anthropic';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import { setRouteRegistryPricingLookup } from '@/lib/services/llm-cost-calculator';
import { requireProviderDefaultModel, type StreamChunk } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { ServerSentEventDecoder, SSE_DONE_DATA } from '@agiworkforce/client-runtime';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const ANTHROPIC_MODEL = requireProviderDefaultModel('anthropic');

function offeredTool(serverId: string, toolName: string): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__${toolName}`,
    serverId,
    toolName,
    description: toolName,
    origin: 'operator',
    inputSchema: { type: 'object' },
  };
}

function fakeAdapterStream(chunks: unknown[]) {
  return async function* () {
    for (const chunk of chunks) yield chunk;
  };
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-anthropic-1',
    chatRequest: { model: ANTHROPIC_MODEL, messages: [], stream: true } as never,
    conversationId: undefined,
    requestedModel: ANTHROPIC_MODEL,
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: ANTHROPIC_MODEL,
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: ANTHROPIC_MODEL,
      messages: [{ role: 'user', content: 'search the web and fetch a page' }],
      max_tokens: 1000,
      stream: true,
    },
  };
}

type AnthropicProviderModule = typeof import('@agiworkforce/providers-anthropic');

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of gen) {
    out += decoder.decode(value);
  }
  return out;
}

describe('provider stream shape', () => {
  it('retains interrupted answer text and reported usage without retaining reasoning in the receipt', async () => {
    const sink: ToolLoopStepSink = {
      thinkingBlocks: [],
      text: '',
      usage: createObservedProviderUsage(),
    };
    const failure = new Error('interrupted stream');
    const chunks = (async function* (): AsyncGenerator<StreamChunk> {
      yield { type: 'thinking-delta', delta: 'private reasoning' };
      yield { type: 'text-delta', delta: 'partial answer' };
      yield { type: 'usage', inputTokens: 12, outputTokens: 7 };
      throw failure;
    })();
    await expect(
      new Response(chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, 'openai-passthrough', sink)).text(),
    ).rejects.toBe(failure);
    expect(sink.text).toBe('partial answer');
    expect(sink.usage).toMatchObject({
      providerCalls: 1,
      inputTokens: 12,
      outputTokens: 7,
      providerCallObservations: [expect.objectContaining({ tokenSource: 'provider_reported' })],
    });
    expect(JSON.stringify(sink.usage)).not.toContain('private reasoning');
    expect(JSON.stringify(sink.usage)).not.toContain('partial answer');
  });

  it('keeps the opening prompt counts and the thinking of a stream that was cut, as no usage', async () => {
    const sink: ToolLoopStepSink = {
      thinkingBlocks: [],
      text: '',
      usage: createObservedProviderUsage(),
    };
    const { translateAnthropicStream } = await vi.importActual<AnthropicProviderModule>(
      '@agiworkforce/providers-anthropic',
    );
    const events = (async function* () {
      yield {
        type: 'message_start',
        message: { usage: { input_tokens: 12, cache_read_input_tokens: 40_000 } },
      };
      yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } };
      yield {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'thinking_delta', thinking: 'Let me see.' },
      };
      yield {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'text_delta', text: 'Half an ans' },
      };
      throw new Error('Request was aborted.');
    })() as unknown as Parameters<typeof translateAnthropicStream>[0];

    await expect(
      new Response(
        chunksToOpenAiSse(translateAnthropicStream(events), ANTHROPIC_MODEL, 'legacy-web', sink),
      ).text(),
    ).rejects.toThrow('aborted');

    expect(sink.openingUsage).toEqual({ inputTokens: 12, cacheReadTokens: 40_000 });
    expect(sink.thinkingText).toBe('Let me see.');
    expect(sink.text).toBe('Half an ans');
    expect(sink.usage?.providerCalls).toBe(0);
  });

  it('records metadata and counts without retaining response content', async () => {
    const sink: ToolLoopStepSink = { thinkingBlocks: [], text: '' };
    const chunks = fakeAdapterStream([
      { type: 'response-meta', model: ANTHROPIC_MODEL, provider: 'upstream-route' },
      { type: 'thinking-delta', delta: 'private reasoning' },
      { type: 'text-delta', delta: 'private answer' },
      { type: 'stop', reason: 'end_turn' },
    ])() as AsyncIterable<StreamChunk>;

    await new Response(
      chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, 'openai-passthrough', sink),
    ).text();

    expect(sink.providerTrace).toEqual({
      chunks: 4,
      textChunks: 1,
      textChars: 14,
      thinkingChunks: 1,
      thinkingChars: 17,
      toolStarts: 0,
      stopChunks: 1,
      wireEvents: expect.any(Number),
      upstreamModel: ANTHROPIC_MODEL,
      upstreamProvider: 'upstream-route',
    });
    expect(JSON.stringify(sink.providerTrace)).not.toMatch(/private reasoning|private answer/u);
  });

  it('omits upstream metadata that is not a route identifier', async () => {
    const sink: ToolLoopStepSink = { thinkingBlocks: [], text: '' };
    const chunks = fakeAdapterStream([
      { type: 'response-meta', model: 'private answer with spaces', provider: 'private data' },
      { type: 'stop', reason: 'end_turn' },
    ])() as AsyncIterable<StreamChunk>;

    await new Response(
      chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, 'openai-passthrough', sink),
    ).text();

    expect(sink.providerTrace?.upstreamModel).toBeUndefined();
    expect(sink.providerTrace?.upstreamProvider).toBeUndefined();
    expect(JSON.stringify(sink.providerTrace)).not.toMatch(/private/u);
  });

  it('retains only upstream frame counts in the provider trace', async () => {
    const sink: ToolLoopStepSink = { thinkingBlocks: [], text: '' };
    const chunks = fakeAdapterStream([
      { type: 'response-meta', model: ANTHROPIC_MODEL },
      { type: 'stop', reason: 'end_turn' },
      {
        type: 'response-meta',
        upstreamFrameShape: {
          frames: 2,
          contentFrames: 0,
          contentChars: 0,
          reasoningFrames: 1,
          reasoningChars: 17,
          reasoningDetailFrames: 1,
          reasoningDetailItems: 1,
          toolCallFrames: 0,
          finishFrames: 1,
        },
      },
    ])() as AsyncIterable<StreamChunk>;

    const wire = await new Response(
      chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, 'openai-passthrough', sink),
    ).text();

    expect(sink.providerTrace?.upstreamFrameShape).toMatchObject({
      frames: 2,
      reasoningFrames: 1,
      contentFrames: 0,
    });
    expect(wire).not.toContain('upstreamFrameShape');
  });

  it('keeps adapter error classification in the server-only sink, not the public wire', async () => {
    const sink: ToolLoopStepSink = { thinkingBlocks: [], text: '' };
    const classification = {
      category: 'server_overload',
      code: 'overloaded_503',
      retryable: true,
      fallbackable: true,
      status: 503,
    };
    const chunks = fakeAdapterStream([
      {
        type: 'error',
        message: 'Upstream at capacity',
        code: '503',
        classification,
      },
    ])() as AsyncIterable<StreamChunk>;

    const wire = await new Response(
      chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, 'openai-passthrough', sink),
    ).text();

    expect(sink.providerErrorClassification).toEqual(classification);
    expect(wire).toContain('x_stream_error');
    expect(wire).not.toContain('classification');
  });
});

describe('runToolLoop Anthropic dispatch (mocked adapter)', () => {
  beforeEach(() => {
    mockAnthropicStream.mockReset();
    mockExecuteWebMcpTool.mockReset();
    mockGetE2BExecutor.mockReset();
    mockPauseE2BSession.mockReset();
  });

  afterEach(() => {
    setRouteRegistryPricingLookup(null);
  });

  it('logs only the provider stream shape when an adapter returns no answer', async () => {
    mockAnthropicStream.mockImplementationOnce(
      fakeAdapterStream([
        { type: 'response-meta', model: ANTHROPIC_MODEL, provider: 'upstream-route' },
        { type: 'stop', reason: 'end_turn' },
      ]),
    );
    const warn = vi.spyOn(logger, 'warn');

    try {
      await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'llm_empty_provider_trace',
          providerTrace: expect.objectContaining({
            chunks: 2,
            textChunks: 0,
            upstreamModel: ANTHROPIC_MODEL,
            upstreamProvider: 'upstream-route',
          }),
        }),
        '[tool-loop] empty provider step stream shape',
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('extracts and executes two vendor-indexed tool calls from a single Anthropic step', async () => {
    mockAnthropicStream
      .mockImplementationOnce(
        fakeAdapterStream([
          {
            type: 'tool-use-start',
            toolUseId: 'call_1',
            name: 'mcp__github__get_pull_request_diff',
            vendorIndex: 4,
          },
          { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{"pull_number":' },
          { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '4}' },
          { type: 'tool-use-end', toolUseId: 'call_1' },
          {
            type: 'tool-use-start',
            toolUseId: 'call_2',
            name: 'mcp__github__get_pull_request_diff',
            vendorIndex: 7,
          },
          {
            type: 'tool-use-delta',
            toolUseId: 'call_2',
            deltaJson: '{"pull_number":7}',
          },
          { type: 'tool-use-end', toolUseId: 'call_2' },
          { type: 'stop', reason: 'tool_use' },
        ]),
      )
      // Step 2: after both tool results are fed back, the model answers.
      .mockImplementationOnce(
        fakeAdapterStream([
          { type: 'text-delta', delta: "Here's what I found." },
          { type: 'stop', reason: 'end_turn' },
        ]),
      );

    mockExecuteWebMcpTool.mockImplementation(
      (serverId: string, toolName: string, args: { pull_number?: number }) => {
        if (toolName === 'get_pull_request_diff' && args.pull_number === 4) {
          return Promise.resolve({ content: [{ type: 'text', text: 'diff of #4' }] });
        }
        if (toolName === 'get_pull_request_diff' && args.pull_number === 7) {
          return Promise.resolve({ content: [{ type: 'text', text: 'diff of #7' }] });
        }
        throw new Error(`unexpected tool ${serverId}/${toolName}`);
      },
    );

    const processed = makeProcessed();
    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'auto',
        mcpTools: [offeredTool('github', 'get_pull_request_diff')],
      }),
    );

    expect(mockExecuteWebMcpTool).toHaveBeenCalledWith(
      'github',
      'get_pull_request_diff',
      {
        pull_number: 4,
      },
      {
        signal: expect.any(AbortSignal),
      },
    );
    expect(mockExecuteWebMcpTool).toHaveBeenCalledWith(
      'github',
      'get_pull_request_diff',
      {
        pull_number: 7,
      },
      {
        signal: expect.any(AbortSignal),
      },
    );

    expect(mockAnthropicStream).toHaveBeenCalledTimes(2);
    const secondStepChatRequest = mockAnthropicStream.mock.calls[1]?.[0] as {
      messages: Array<{ role: string; content: unknown }>;
    };
    const toolMessages = secondStepChatRequest.messages.filter((m) => m.role === 'user');
    expect(toolMessages.length).toBeGreaterThan(0);

    expect(mockExecuteWebMcpTool).toHaveBeenCalledTimes(2);
    expect(output).toContain('"name":"mcp__github__get_pull_request_diff"');
    expect(output).toContain('"status":"completed"');
    expect(output).toContain("Here's what I found.");
    expect(output).toContain('data: [DONE]');
  });

  it('keeps a fresh per-step assembler: step 2 tool call gets its own index, unaffected by step 1', async () => {
    mockAnthropicStream
      .mockImplementationOnce(
        fakeAdapterStream([
          {
            type: 'tool-use-start',
            toolUseId: 'call_1',
            name: 'mcp__fs__list_directory',
            vendorIndex: 2,
          },
          { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{"path":"/"}' },
          { type: 'tool-use-end', toolUseId: 'call_1' },
          { type: 'stop', reason: 'tool_use' },
        ]),
      )
      .mockImplementationOnce(
        fakeAdapterStream([
          {
            type: 'tool-use-start',
            toolUseId: 'call_2',
            name: 'mcp__github__get_pull_request_diff',
            vendorIndex: 0,
          },
          { type: 'tool-use-delta', toolUseId: 'call_2', deltaJson: '{"pull_number":1}' },
          { type: 'tool-use-end', toolUseId: 'call_2' },
          { type: 'stop', reason: 'tool_use' },
        ]),
      )
      .mockImplementationOnce(
        fakeAdapterStream([
          { type: 'text-delta', delta: 'Done.' },
          { type: 'stop', reason: 'end_turn' },
        ]),
      );

    mockExecuteWebMcpTool.mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] });

    const processed = makeProcessed();
    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'auto',
        mcpTools: [
          offeredTool('fs', 'list_directory'),
          offeredTool('github', 'get_pull_request_diff'),
        ],
      }),
    );

    expect(mockExecuteWebMcpTool).toHaveBeenCalledWith(
      'fs',
      'list_directory',
      { path: '/' },
      {
        signal: expect.any(AbortSignal),
      },
    );
    expect(mockExecuteWebMcpTool).toHaveBeenCalledWith(
      'github',
      'get_pull_request_diff',
      {
        pull_number: 1,
      },
      {
        signal: expect.any(AbortSignal),
      },
    );
    expect(mockAnthropicStream).toHaveBeenCalledTimes(3);
    expect(output).toContain('Done.');
    expect(output).toContain('data: [DONE]');
  });

  it('surfaces an adapter-level error on structured SSE channels, asks the route once more, then flushes terminal and stops', async () => {
    mockAnthropicStream.mockImplementation(
      fakeAdapterStream([{ type: 'error', message: 'rate limited', code: '429' }]),
    );

    const processed = makeProcessed();
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto' }));

    expect(output).not.toContain('"content":"\\n\\nError:');
    expect(output).toContain('"type":"error"');
    expect(output).toContain('is busy right now.');
    expect(output).not.toContain('rate limited');
    expect(output).toContain('[DONE]');
    expect(mockAnthropicStream).toHaveBeenCalledTimes(2);
  });

  it('emits an x_stream_error marker alongside the canonical error event (Finding 3: tool-loop hand-rolls its own SSE, so the base-path marker does not cover it without this)', async () => {
    mockAnthropicStream.mockImplementation(
      fakeAdapterStream([{ type: 'error', message: 'rate limited', code: '429' }]),
    );

    const processed = makeProcessed();
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto' }));

    const errorMarkerLine = output.split('\n').find((line) => line.includes('x_stream_error'));
    expect(errorMarkerLine).toBeDefined();
    const parsed = JSON.parse(errorMarkerLine!.replace(/^data: /, ''));
    expect(parsed.choices[0].delta.x_stream_error).toMatchObject({
      message: expect.stringContaining('is busy right now.'),
      code: 'provider_rate_limited',
    });
    expect(errorMarkerLine).not.toContain('rate limited');
  });

  it('never touches E2B for an Anthropic turn with no tool calls', async () => {
    mockAnthropicStream.mockImplementationOnce(
      fakeAdapterStream([
        { type: 'text-delta', delta: 'Hi there.' },
        { type: 'stop', reason: 'end_turn' },
      ]),
    );

    const processed = makeProcessed();
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto' }));

    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    expect(output).toContain('Hi there.');
    expect(output).toContain('data: [DONE]');
  });

  it('aggregates canonical usage across every provider step, including cache dimensions', async () => {
    mockAnthropicStream
      .mockImplementationOnce(
        fakeAdapterStream([
          {
            type: 'tool-use-start',
            toolUseId: 'call_1',
            name: 'mcp__clock__get_time',
            vendorIndex: 1,
          },
          { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{}' },
          { type: 'tool-use-end', toolUseId: 'call_1' },
          {
            type: 'usage',
            inputTokens: 100,
            outputTokens: 20,
            cacheReadTokens: 40,
            cacheWriteTokens: 10,
            cacheWrite1hTokens: 3,
            reasoningTokens: 5,
          },
          { type: 'stop', reason: 'tool_use' },
        ]),
      )
      .mockImplementationOnce(
        fakeAdapterStream([
          { type: 'text-delta', delta: 'It is noon.' },
          {
            type: 'usage',
            inputTokens: 200,
            outputTokens: 30,
            cacheReadTokens: 50,
            cacheWriteTokens: 20,
            cacheWrite1hTokens: 4,
            reasoningTokens: 6,
          },
          { type: 'stop', reason: 'end_turn' },
        ]),
      );
    mockExecuteWebMcpTool.mockResolvedValue({ content: [{ type: 'text', text: '12:00' }] });

    const usage = createObservedProviderUsage();
    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', usage }));

    expect(usage).toMatchObject({
      providerCalls: 2,
      inputTokens: 300,
      outputTokens: 50,
      cacheReadTokens: 90,
      cacheWriteTokens: 30,
      cacheWrite1hTokens: 7,
      reasoningTokens: 11,
    });
    expect(usage.providerCallObservations).toHaveLength(2);
    expect(usage.providerCallObservations?.map((call) => call.inputTokens)).toEqual([100, 200]);
    expect(usage.providerCallObservations?.every((call) => call.costDollars !== undefined)).toBe(
      true,
    );
    expect(
      usage.providerCallObservations?.every(
        (call) => call.routeId === `anthropic/${ANTHROPIC_MODEL}`,
      ),
    ).toBe(true);
  });

  it('records the OpenRouter upstream-provider attribution reported on a response-meta chunk', async () => {
    mockAnthropicStream.mockImplementationOnce(
      fakeAdapterStream([
        { type: 'response-meta', provider: `anthropic/${ANTHROPIC_MODEL}` },
        { type: 'text-delta', delta: 'Hi there.' },
        { type: 'usage', inputTokens: 10, outputTokens: 2 },
        { type: 'stop', reason: 'end_turn' },
      ]),
    );

    const usage = createObservedProviderUsage();
    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', usage }));

    expect(usage.providerCallObservations?.[0]).toMatchObject({
      upstreamProvider: `anthropic/${ANTHROPIC_MODEL}`,
      routeId: `anthropic/${ANTHROPIC_MODEL}`,
    });
  });

  it('prefers a gateway-reported cost over the calculator estimate for the actual charge', async () => {
    setRouteRegistryPricingLookup({
      getRoutePricing: (routeId) =>
        routeId === buildServingRouteId('anthropic', ANTHROPIC_MODEL)
          ? {
              provider: 'anthropic',
              isDefault: true,
              inputPerMillion: 20,
              outputPerMillion: 20,
              cacheReadPerMillion: null,
              cacheWritePerMillion: null,
              cacheWrite1hPerMillion: null,
            }
          : null,
    });
    mockAnthropicStream.mockImplementationOnce(
      fakeAdapterStream([
        { type: 'text-delta', delta: 'Hi there.' },
        { type: 'usage', inputTokens: 10, outputTokens: 2, costUsd: 0.0007 },
        { type: 'stop', reason: 'end_turn' },
      ]),
    );

    const usage = createObservedProviderUsage();
    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', usage }));

    expect(usage.providerCallObservations?.[0]).toMatchObject({
      providerReportedCostUsd: 0.0007,
      costDollars: 0.0007,
      costSource: 'provider_reported',
    });
  });

  it('replays the signed thinking block before tool_use on the follow-up request, with tag-free text', async () => {
    mockAnthropicStream
      .mockImplementationOnce(
        fakeAdapterStream([
          { type: 'thinking-delta', delta: 'I should ' },
          { type: 'thinking-delta', delta: 'call get_time.' },
          { type: 'thinking-delta', delta: '', signature: 'sig-live-001' },
          { type: 'text-delta', delta: 'Let me check.' },
          {
            type: 'tool-use-start',
            toolUseId: 'call_1',
            name: 'mcp__clock__get_time',
            vendorIndex: 1,
          },
          { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{}' },
          { type: 'tool-use-end', toolUseId: 'call_1' },
          { type: 'stop', reason: 'tool_use' },
        ]),
      )
      .mockImplementationOnce(
        fakeAdapterStream([
          { type: 'text-delta', delta: 'It is noon.' },
          { type: 'stop', reason: 'end_turn' },
        ]),
      );

    mockExecuteWebMcpTool.mockResolvedValue({ content: [{ type: 'text', text: '12:00' }] });

    const processed = makeProcessed();
    // The follow-up offers the tool the model called, as a real turn does; a
    // request that offers none tells the calls as text instead.
    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'auto',
        mcpTools: [offeredTool('clock', 'get_time')],
      }),
    );

    expect(mockAnthropicStream).toHaveBeenCalledTimes(2);
    const step2 = mockAnthropicStream.mock.calls[1]?.[0] as {
      messages: Array<{ role: string; content: unknown }>;
    };
    const assistant = step2.messages.find((m) => m.role === 'assistant');
    expect(assistant?.content).toEqual([
      { type: 'thinking', thinking: 'I should call get_time.', signature: 'sig-live-001' },
      { type: 'text', text: 'Let me check.' },
      { type: 'tool_use', id: 'call_1', name: 'mcp__clock__get_time', input: {} },
    ]);
    expect(JSON.stringify(assistant?.content)).not.toContain('<thinking>');

    expect(output).toContain('<thinking>');
    expect(output).toContain('It is noon.');
    expect(output).toContain('data: [DONE]');
    expect(output).not.toContain('sig-live-001');
  });

  describe('a reply with reasoning between its text and its call', () => {
    // A model that writes progress updates, after a tool result: reasoning, the text it shows, a
    // progress update (a second signed thinking block), then the call. A
    // replay that moved the progress update ahead of the text was refused with
    // "thinking blocks in the latest assistant message cannot be modified".
    const DIFF_TOOL = 'mcp__github__get_pull_request_diff';
    const interleavedReply = (callId: string) =>
      fakeAdapterStream([
        { type: 'thinking-delta', delta: '' },
        { type: 'thinking-delta', delta: '', signature: `sig-${callId}-reasoning` },
        { type: 'text-delta', delta: "The listing has no diff, so I'll " },
        { type: 'text-delta', delta: 'open the pull request.' },
        {
          type: 'vendor-raw',
          payload: { type: 'content_block_start', index: 2 },
          replay: { type: 'redacted_thinking', data: `enc-${callId}-redacted` },
        },
        { type: 'thinking-delta', delta: 'Reading the diff next.' },
        { type: 'thinking-delta', delta: '', signature: `sig-${callId}-progress` },
        { type: 'tool-use-start', toolUseId: callId, name: DIFF_TOOL, vendorIndex: 3 },
        { type: 'tool-use-delta', toolUseId: callId, deltaJson: '{"pull_number":1}' },
        { type: 'tool-use-end', toolUseId: callId },
        { type: 'stop', reason: 'tool_use' },
      ]);
    const asProduced = (callId: string) => [
      { type: 'thinking', thinking: '', signature: `sig-${callId}-reasoning` },
      { type: 'text', text: "The listing has no diff, so I'll open the pull request." },
      { type: 'redacted_thinking', data: `enc-${callId}-redacted` },
      { type: 'thinking', thinking: 'Reading the diff next.', signature: `sig-${callId}-progress` },
      { type: 'tool_use', id: callId, name: DIFF_TOOL, input: { pull_number: 1 } },
    ];
    const answer = () =>
      fakeAdapterStream([
        { type: 'text-delta', delta: 'Done.' },
        { type: 'stop', reason: 'end_turn' },
      ]);

    function reasoningReplies(request: ChatRequest) {
      return request.messages
        .filter(
          (message) =>
            message.role === 'assistant' &&
            Array.isArray(message.content) &&
            message.content.some(
              (block) => block.type === 'thinking' || block.type === 'redacted_thinking',
            ),
        )
        .map((message) => message.content);
    }

    async function latestOnTheWire(request: ChatRequest) {
      const { translateChatRequest } = await vi.importActual<
        typeof import('@agiworkforce/providers-anthropic')
      >('@agiworkforce/providers-anthropic');
      return translateChatRequest(request)
        .messages.filter((message) => message.role === 'assistant')
        .at(-1)?.content;
    }

    it('keeps every step of a three-step loop in the order it was produced', async () => {
      mockAnthropicStream
        .mockImplementationOnce(
          fakeAdapterStream([
            { type: 'thinking-delta', delta: 'List the repository.' },
            { type: 'thinking-delta', delta: '', signature: 'sig-step-1' },
            { type: 'text-delta', delta: 'Listing the files.' },
            {
              type: 'tool-use-start',
              toolUseId: 'call_1',
              name: 'mcp__fs__list_directory',
              vendorIndex: 2,
            },
            { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{"path":"/"}' },
            { type: 'tool-use-end', toolUseId: 'call_1' },
            { type: 'stop', reason: 'tool_use' },
          ]),
        )
        .mockImplementationOnce(interleavedReply('call_2'))
        .mockImplementationOnce(answer());
      mockExecuteWebMcpTool.mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] });

      await drain(
        runToolLoop(makeProcessed(), {
          approvalMode: 'auto',
          mcpTools: [
            offeredTool('fs', 'list_directory'),
            offeredTool('github', 'get_pull_request_diff'),
          ],
        }),
      );

      expect(mockAnthropicStream).toHaveBeenCalledTimes(3);
      const step3 = mockAnthropicStream.mock.calls[2]?.[0] as ChatRequest;
      expect(reasoningReplies(step3)).toEqual([
        [
          { type: 'thinking', thinking: 'List the repository.', signature: 'sig-step-1' },
          { type: 'text', text: 'Listing the files.' },
          { type: 'tool_use', id: 'call_1', name: 'mcp__fs__list_directory', input: { path: '/' } },
        ],
        asProduced('call_2'),
      ]);
      // Byte for byte: the same blocks, in the same order, with the same keys.
      expect(JSON.stringify(await latestOnTheWire(step3))).toBe(
        JSON.stringify(asProduced('call_2')),
      );
    });

    it('keeps it so after an earlier turn whose tool calls are replayed', async () => {
      mockAnthropicStream
        .mockImplementationOnce(interleavedReply('call_1'))
        .mockImplementationOnce(answer());
      mockExecuteWebMcpTool.mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] });

      const processed = makeProcessed();
      // An earlier turn that called a tool, as the history builder replays it.
      const earlierCall = {
        role: 'assistant' as const,
        content: '',
        tool_calls: [
          {
            id: 'call_earlier',
            type: 'function',
            function: { name: 'create_schedule', arguments: '{"everyMinutes":60}' },
          },
        ],
      };
      processed.llmRequest.messages = [
        { role: 'user', content: 'Remind me to review pull requests every hour.' },
        earlierCall,
        { role: 'tool', tool_call_id: 'call_earlier', content: '{"created":true}' },
        { role: 'assistant', content: 'Scheduled.' },
        { role: 'user', content: 'Now show me the diff of the first one.' },
      ];
      await drain(
        runToolLoop(processed, {
          approvalMode: 'auto',
          mcpTools: [offeredTool('github', 'get_pull_request_diff')],
        }),
      );

      expect(mockAnthropicStream).toHaveBeenCalledTimes(2);
      const step2 = mockAnthropicStream.mock.calls[1]?.[0] as ChatRequest;
      expect(reasoningReplies(step2)).toEqual([asProduced('call_1')]);
      expect(step2.messages.slice(1, 4).map((message) => message.content)).toEqual([
        [
          {
            type: 'tool_use',
            id: 'call_earlier',
            name: 'create_schedule',
            input: { everyMinutes: 60 },
          },
        ],
        [{ type: 'tool_result', toolUseId: 'call_earlier', content: '{"created":true}' }],
        [{ type: 'text', text: 'Scheduled.' }],
      ]);
      expect(JSON.stringify(await latestOnTheWire(step2))).toBe(
        JSON.stringify(asProduced('call_1')),
      );
    });
  });

  it('does not attach thinking continuity when the thinking turn has no tool_use', async () => {
    mockAnthropicStream.mockImplementationOnce(
      fakeAdapterStream([
        { type: 'thinking-delta', delta: 'pondering' },
        { type: 'thinking-delta', delta: '', signature: 'sig-x' },
        { type: 'text-delta', delta: 'Final answer.' },
        { type: 'stop', reason: 'end_turn' },
      ]),
    );

    const processed = makeProcessed();
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto' }));

    expect(mockAnthropicStream).toHaveBeenCalledTimes(1);
    expect(output).toContain('Final answer.');
    expect(output).toContain('data: [DONE]');
  });
});

describe('SSE framing', () => {
  function decodeWithSpecParser(text: string): unknown[] {
    const decoder = new ServerSentEventDecoder();
    const events = [...decoder.push(text), ...decoder.finish().events];
    return events
      .filter((event) => event.data !== SSE_DONE_DATA)
      .map((event) => JSON.parse(event.data) as unknown);
  }

  it.each(['legacy-web', 'openai-passthrough'] as const)(
    'ends every %s wire event with its own blank line, so the first tool call after thinking survives',
    async (wireMode) => {
      const chunks = fakeAdapterStream([
        { type: 'thinking-delta', delta: 'deciding where to click' },
        { type: 'tool-use-start', toolUseId: 'toolu_click', name: 'click', vendorIndex: 1 },
        { type: 'tool-use-delta', toolUseId: 'toolu_click', deltaJson: '{"x":1}' },
        { type: 'tool-use-end', toolUseId: 'toolu_click' },
        { type: 'stop', reason: 'tool_use' },
      ])() as AsyncIterable<StreamChunk>;

      const text = await new Response(chunksToOpenAiSse(chunks, ANTHROPIC_MODEL, wireMode)).text();
      const events = decodeWithSpecParser(text);
      const dataLines = text.split('\n').filter((line) => line.startsWith('data: '));

      expect(events.length).toBe(
        dataLines.filter((line) => line !== `data: ${SSE_DONE_DATA}`).length,
      );
      const toolStart = events.find((event) =>
        JSON.stringify(event).includes('"id":"toolu_click"'),
      );
      expect(JSON.stringify(toolStart)).toContain('"name":"click"');
    },
  );
});

describe('prompt cache diagnostics per provider call', () => {
  const routeId = `anthropic/${ANTHROPIC_MODEL}`;

  async function runCall(chunks: unknown[]): Promise<ToolLoopStepSink> {
    const sink: ToolLoopStepSink = {
      thinkingBlocks: [],
      text: '',
      usage: createObservedProviderUsage(),
    };
    await new Response(
      chunksToOpenAiSse(
        fakeAdapterStream(chunks)() as AsyncIterable<StreamChunk>,
        ANTHROPIC_MODEL,
        'legacy-web',
        sink,
        {
          provider: 'anthropic',
          model: ANTHROPIC_MODEL,
          routeId,
          promptCacheTtls: { system: '1h', conversation: '5m' },
        },
      ),
    ).text();
    return sink;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs read and write counts with the breakpoint TTLs and no content', async () => {
    const info = vi.spyOn(logger, 'info');

    await runCall([
      { type: 'thinking-delta', delta: 'private reasoning' },
      { type: 'text-delta', delta: 'private answer' },
      {
        type: 'usage',
        inputTokens: 145,
        outputTokens: 502,
        cacheReadTokens: 6697,
        cacheWriteTokens: 9516,
        cacheWrite1hTokens: 0,
      },
      { type: 'stop', reason: 'end_turn' },
    ]);

    const call = info.mock.calls.find(
      ([, message]) => message === 'Provider call prompt cache usage',
    );
    expect(call?.[0]).toMatchObject({
      provider: 'anthropic',
      model: ANTHROPIC_MODEL,
      routeId,
      inputTokens: 145,
      cacheReadTokens: 6697,
      cacheWrite5mTokens: 9516,
      cacheWrite1hTokens: 0,
      systemBreakpointTtl: '1h',
      conversationBreakpointTtl: '5m',
    });
    expect(JSON.stringify(call?.[0])).not.toMatch(/private reasoning|private answer/u);
  });

  it('records reasoning estimated from the streamed thinking without changing the charge', async () => {
    const usage = {
      type: 'usage',
      inputTokens: 100,
      outputTokens: 500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
    };
    const thinking = await runCall([
      { type: 'thinking-delta', delta: 'a'.repeat(240) },
      { type: 'thinking-delta', delta: 'b'.repeat(160) },
      { type: 'text-delta', delta: 'Done.' },
      usage,
      { type: 'stop', reason: 'end_turn' },
    ]);
    const plain = await runCall([
      { type: 'text-delta', delta: 'Done.' },
      usage,
      { type: 'stop', reason: 'end_turn' },
    ]);

    expect(thinking.usage?.reasoningTokens).toBe(100);
    expect(plain.usage?.reasoningTokens).toBe(0);
    expect(thinking.usage?.providerCallObservations?.[0]?.costDollars).toBe(
      plain.usage?.providerCallObservations?.[0]?.costDollars,
    );
  });

  it('keeps a reasoning count the provider reported', async () => {
    const sink = await runCall([
      { type: 'thinking-delta', delta: 'a'.repeat(400) },
      { type: 'usage', inputTokens: 10, outputTokens: 300, reasoningTokens: 250 },
      { type: 'stop', reason: 'end_turn' },
    ]);

    expect(sink.usage?.reasoningTokens).toBe(250);
  });
});

describe('anthropicPromptCacheTtls', () => {
  function processedWith(llmRequest: Partial<ProcessedRequest['llmRequest']>): ProcessedRequest {
    const base = makeProcessed() as unknown as ProcessedRequest;
    return { ...base, llmRequest: { ...base.llmRequest, usePromptCache: true, ...llmRequest } };
  }

  it('holds the system prefix for an hour and the conversation for five minutes on a tool turn', () => {
    const processed = processedWith({ tools: [{ type: 'function' }] });
    expect(
      anthropicPromptCacheTtls(processed, {
        model: ANTHROPIC_MODEL,
        messages: [{ role: 'user', content: 'read this page' }],
        tools: [{ name: 'browser_read_page', description: '', inputSchema: {} }],
      }),
    ).toEqual({ system: '1h', conversation: '5m' });
  });

  it('writes the conversation entry on a first turn with no tools, which a quick reply reads', () => {
    expect(
      anthropicPromptCacheTtls(processedWith({}), {
        model: ANTHROPIC_MODEL,
        messages: [
          { role: 'system', content: 'You are a coding assistant.' },
          { role: 'user', content: 'Fix the issues in this function.' },
        ],
      }),
    ).toEqual({ system: '5m', conversation: '5m' });
  });

  it('places nothing on a turn that may not be cached', () => {
    expect(
      anthropicPromptCacheTtls(processedWith({ usePromptCache: false }), {
        model: ANTHROPIC_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).toEqual({ system: 'none', conversation: 'none' });
  });
});

type ImportedModule0 = typeof import('@/lib/mcp-tool-executor');
