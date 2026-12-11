import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/managed-usage-request-service');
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

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    reserveManagedUsageProviderStep: vi.fn(),
    ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
  };
});

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const SETTLE_TICKS = 6;

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function openStream(): {
  stream: ReadableStream;
  push: (line: string) => void;
  fail: (error: unknown) => void;
  close: () => void;
} {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(self) {
      controller = self;
    },
  });
  return {
    stream,
    push: (line) => controller.enqueue(encoder.encode(line)),
    fail: (error) => controller.error(error),
    close: () => controller.close(),
  };
}

function closedStream(lines: string[]): ReadableStream {
  const provider = openStream();
  for (const line of lines) provider.push(line);
  provider.close();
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
    requestId: 'req-narration-1',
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
      messages: [{ role: 'user', content: 'answer the question' }],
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

function answerContent(output: string): string {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: ') && !line.includes('[DONE]'))
    .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>)
    .map(
      (frame) =>
        (frame['choices'] as Array<{ delta?: Record<string, unknown> }> | undefined)?.[0]?.delta?.[
          'content'
        ],
    )
    .filter((content): content is string => typeof content === 'string')
    .join('');
}

async function run(processed: ProcessedRequest, steps: string[][]): Promise<string> {
  for (const lines of steps) mockBuildToolLoopStream.mockResolvedValueOnce(closedStream(lines));
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of runToolLoop(processed, { approvalMode: 'auto' })) {
    out += decoder.decode(value);
  }
  return out;
}

function narrationEvents(output: string): Record<string, unknown>[] {
  return agentEvents(output).filter(
    (event) =>
      event['type'] === 'progress-update' && String(event['progressId']).startsWith('narration:'),
  );
}

function finishedNarrations(output: string): string[] {
  return narrationEvents(output)
    .filter((event) => event['status'] === 'completed')
    .map((event) => String(event['summary']));
}

function fileCreationTurn(): ProcessedRequest {
  const processed = makeProcessed();
  return {
    ...processed,
    chatRequest: { ...processed.chatRequest, office_creation: true },
  } as ProcessedRequest;
}

function watch(processed: ProcessedRequest) {
  const provider = openStream();
  mockBuildToolLoopStream.mockResolvedValueOnce(provider.stream);
  const decoder = new TextDecoder();
  let out = '';
  const done = (async () => {
    for await (const value of runToolLoop(processed, { approvalMode: 'auto' })) {
      out += decoder.decode(value);
    }
  })();
  return { provider, seen: () => out, done };
}

const UNKNOWN_TOOL_CALL = chunk({
  tool_calls: [
    {
      index: 0,
      id: 'call_1',
      type: 'function',
      function: { name: 'not_offered', arguments: '{}' },
    },
  ],
});
const SEARCH_STARTS = chunk({ x_tool_status: { type: 'server_tool_use', name: 'web_search' } });

describe('runToolLoop, text before a tool call becomes a narration line', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  it('streams the first words of a plain turn at once even though tools are offered', async () => {
    const turn = watch(makeProcessed());
    turn.provider.push(chunk({ content: 'Hi' }));
    await settle();
    expect(answerContent(turn.seen())).toBe('Hi');
    expect(narrationEvents(turn.seen())).toEqual([]);
    turn.provider.push(chunk({}, 'stop'));
    turn.provider.close();
    await turn.done;
  });

  it('keeps a plain first step in the answer when it then calls a tool', async () => {
    const output = await run(makeProcessed(), [
      [
        chunk({ content: 'Let me look.' }),
        SEARCH_STARTS,
        chunk({ content: ' Done.' }),
        chunk({}, 'stop'),
      ],
    ]);
    expect(finishedNarrations(output)).toEqual([]);
    expect(answerContent(output)).toBe('Let me look. Done.');
  });

  it('holds step one of a file-creation turn and shows it live in the steps', async () => {
    const turn = watch(fileCreationTurn());
    turn.provider.push(chunk({ content: 'I will build the deck.' }));
    await settle();
    expect(answerContent(turn.seen())).toBe('');
    expect(
      narrationEvents(turn.seen()).map((event) => [event['status'], event['summary']]),
    ).toEqual([['running', 'I will build the deck.']]);
    turn.provider.push(SEARCH_STARTS);
    turn.provider.push(chunk({ content: 'Here it is.' }));
    turn.provider.push(chunk({}, 'stop'));
    turn.provider.close();
    await turn.done;
    expect(finishedNarrations(turn.seen())).toEqual(['I will build the deck.']);
    expect(answerContent(turn.seen())).toBe('Here it is.');
  });

  it('holds a step that follows a tool call, and hands it to the answer when no tool follows', async () => {
    const output = await run(makeProcessed(), [
      [UNKNOWN_TOOL_CALL, chunk({}, 'tool_calls')],
      [chunk({ content: 'All set.' }), chunk({}, 'stop')],
    ]);
    const events = narrationEvents(output).map((event) => [event['status'], event['summary']]);
    expect(events).toEqual([['running', 'All set.']]);
    expect(answerContent(output)).toBe('All set.');
  });

  it('turns text before a later tool call into a finished narration line', async () => {
    const output = await run(makeProcessed(), [
      [UNKNOWN_TOOL_CALL, chunk({}, 'tool_calls')],
      [chunk({ content: 'Checking the layout.' }), UNKNOWN_TOOL_CALL, chunk({}, 'tool_calls')],
      [chunk({ content: 'Looks clean.' }), chunk({}, 'stop')],
    ]);
    expect(finishedNarrations(output)).toEqual(['Checking the layout.']);
    expect(answerContent(output)).toBe('Looks clean.');
  });

  it('releases an answer-shaped opening at once instead of holding it', async () => {
    const turn = watch(fileCreationTurn());
    turn.provider.push(chunk({ content: '## Summary\n' }));
    await settle();
    expect(answerContent(turn.seen())).toBe('## Summary\n');
    turn.provider.push(chunk({}, 'stop'));
    turn.provider.close();
    await turn.done;
  });

  it('releases an emphasis-marked opening as the answer instead of showing its markup live', async () => {
    const turn = watch(fileCreationTurn());
    turn.provider.push(chunk({ content: '**Spend one day in old Tokyo, one in Harajuku and Sh' }));
    await settle();
    expect(answerContent(turn.seen())).toBe('**Spend one day in old Tokyo, one in Harajuku and Sh');
    expect(narrationEvents(turn.seen())).toEqual([]);
    turn.provider.push(chunk({}, 'stop'));
    turn.provider.close();
    await turn.done;
  });

  it('shows only whole words of a held opening in the live line', async () => {
    const turn = watch(fileCreationTurn());
    turn.provider.push(chunk({ content: 'I will build the dec' }));
    await settle();
    expect(narrationEvents(turn.seen()).map((event) => event['summary'])).toEqual([
      'I will build the',
    ]);
    turn.provider.push(chunk({}, 'stop'));
    turn.provider.close();
    await turn.done;
  });

  it('leaves other surfaces streaming as before', async () => {
    const processed = { ...fileCreationTurn(), chatSurface: 'cli' as const } as ProcessedRequest;
    const output = await run(processed, [
      [chunk({ content: 'Let me check.' }), SEARCH_STARTS, chunk({}, 'stop')],
    ]);
    expect(narrationEvents(output)).toEqual([]);
    expect(answerContent(output)).toBe('Let me check.');
  });
});
