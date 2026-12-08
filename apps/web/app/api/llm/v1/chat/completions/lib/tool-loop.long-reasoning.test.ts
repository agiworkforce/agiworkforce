import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { runToolLoop, type ToolLoopInvocationCheckpoint } from './tool-loop';
import {
  CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
  CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
} from '@/lib/deadline-policy';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const SETTLE_TICKS = 6;
const REASONING_MS = CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS + 40_000;
const DRAIN_STEP_MS = 5_000;
const TOOL_TAKES_MS = 5_000;

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function openStream() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(self) {
      controller = self;
    },
  });
  return {
    stream,
    push: (line: string) => controller.enqueue(encoder.encode(line)),
    close: () => controller.close(),
  };
}

function closedStream(lines: string[]): ReadableStream {
  const provider = openStream();
  for (const line of lines) provider.push(line);
  provider.close();
  return provider.stream;
}

function reasonsThenAnswers(reasoningMs: number): ReadableStream {
  const provider = openStream();
  provider.push(chunk({ content: '<thinking>Laying out the bakery page' }));
  setTimeout(() => {
    provider.push(chunk({ content: '</thinking>' }));
    provider.push(chunk({ content: '<!doctype html><title>Bakery</title>' }));
    provider.push(chunk({}, 'stop'));
    provider.close();
  }, reasoningMs);
  return provider.stream;
}

function reasonsThenSearches(reasoningMs: number): ReadableStream {
  const provider = openStream();
  provider.push(chunk({ content: '<thinking>Checking current bakery prices' }));
  setTimeout(() => {
    provider.push(chunk({ content: '</thinking>' }));
    provider.push(
      chunk({
        tool_calls: [
          {
            index: 0,
            id: 'call_search',
            function: { name: 'web_search', arguments: JSON.stringify({ query: 'menu' }) },
          },
        ],
      }),
    );
    provider.push(chunk({}, 'tool_calls'));
    provider.close();
  }, reasoningMs);
  return provider.stream;
}

async function settle(): Promise<void> {
  for (let tick = 0; tick < SETTLE_TICKS; tick += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-long-reasoning',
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
      messages: [{ role: 'user', content: 'Build a bakery website as one HTML file' }],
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

const SKILL_CALL = chunk({
  tool_calls: [
    {
      index: 0,
      id: 'call_skill',
      type: 'function',
      function: { name: 'not_offered', arguments: '{}' },
    },
  ],
});

function agentEvents(output: string): Record<string, unknown>[] {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: ') && !line.includes('[DONE]'))
    .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>)
    .map(
      (frame) =>
        (frame['choices'] as Array<{ delta?: Record<string, unknown> }> | undefined)?.[0]?.delta?.[
          'x_agent_event'
        ] as Record<string, unknown> | undefined,
    )
    .filter((envelope): envelope is Record<string, unknown> => Boolean(envelope))
    .map((envelope) => envelope['event'] as Record<string, unknown>);
}

describe('runToolLoop, reasoning after a tool call', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  it('reports the reasoning while the model is still thinking, before any answer text', async () => {
    const provider = openStream();
    mockBuildToolLoopStream
      .mockResolvedValueOnce(closedStream([SKILL_CALL, chunk({}, 'tool_calls')]))
      .mockResolvedValueOnce(provider.stream);
    const decoder = new TextDecoder();
    let out = '';
    const done = (async () => {
      for await (const value of runToolLoop(makeProcessed(), { approvalMode: 'auto' })) {
        out += decoder.decode(value);
      }
    })();
    await settle();
    provider.push(chunk({ content: '<thinking>Planning the menu grid' }));
    await settle();

    const reasoning = agentEvents(out).filter((event) => event['type'] === 'reasoning-delta');
    expect(reasoning.map((event) => event['delta']).join('')).toContain('Planning the menu grid');

    provider.push(chunk({ content: '</thinking>' }));
    provider.push(chunk({ content: 'Here is the page.' }));
    provider.push(chunk({}, 'stop'));
    provider.close();
    await done;
  });
});

describe('runToolLoop, a provider stream inside a durable invocation', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function drain(
    options: Parameters<typeof runToolLoop>[1],
  ): Promise<{ out: string; events: Record<string, unknown>[] }> {
    const decoder = new TextDecoder();
    let out = '';
    const drained = (async () => {
      for await (const value of runToolLoop(makeProcessed(), options)) {
        out += decoder.decode(value);
      }
    })();
    for (let elapsed = 0; elapsed <= REASONING_MS + DRAIN_STEP_MS * 4; elapsed += DRAIN_STEP_MS) {
      await vi.advanceTimersByTimeAsync(DRAIN_STEP_MS);
    }
    await drained;
    return { out, events: agentEvents(out) };
  }

  it('gives a tool the model calls after reasoning past the step limit its whole deadline', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(reasonsThenSearches(REASONING_MS));
    const checkpoints: ToolLoopInvocationCheckpoint[] = [];

    await drain({
      approvalMode: 'auto',
      maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
      inFlightWindowMs: CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
      toolExecutor: () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ content: 'Bakery menu prices', isError: false }),
            TOOL_TAKES_MS,
          ),
        ),
      onInvocationCheckpoint: async (checkpoint) => {
        checkpoints.push(checkpoint);
      },
    });

    expect(checkpoints).toHaveLength(1);
    expect(JSON.stringify(checkpoints[0]?.messages)).toContain('Bakery menu prices');
  });

  it('lets a step that is still reasoning run past the step limit inside the in-flight window', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(reasonsThenAnswers(REASONING_MS));

    const { out, events } = await drain({
      approvalMode: 'auto',
      maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
      inFlightWindowMs: CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
    });

    expect(out).toContain('<!doctype html><title>Bakery</title>');
    expect(out).not.toContain('x_stream_error');
    expect(events.filter((event) => event['type'] === 'error')).toEqual([]);
  });

  it('without the window, cuts the same step at the step limit', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(reasonsThenAnswers(REASONING_MS));

    const { out } = await drain({
      approvalMode: 'auto',
      maxDurationMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
    });

    expect(out).not.toContain('<!doctype html><title>Bakery</title>');
  });
});
