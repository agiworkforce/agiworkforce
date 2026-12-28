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
    coverManagedUsageStep: vi.fn(),
    recordAbsorbedManagedUsage: vi.fn(async () => ({
      grantedMicrousd: 1,
      beyondCapMicrousd: 0,
      outcome: 'booked',
    })),
    ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
  };
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  recordAbsorbedManagedUsage,
  coverManagedUsageStep,
} from '@/lib/services/managed-usage-request-service';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import type { ToolLoopStepSink } from './tool-loop-anthropic';

import { runToolLoop, type ToolLoopInvocationCheckpoint } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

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

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-artifact-check-1',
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

const FIXTURES = join(__dirname, '..', '__tests__', 'fixtures');
const W06_DASHBOARD = readFileSync(
  join(FIXTURES, 'w06-dashboard-script-does-not-parse.html'),
  'utf8',
);
const W10_CALCULATOR = readFileSync(join(FIXTURES, 'w10-loan-calculator-works.html'), 'utf8');
const CLAIM = 'The station and month filters update every KPI.';

function pageStep(page: string, lead = CLAIM): string[] {
  return [chunk({ content: `${lead}\n\n\`\`\`html\n${page.trim()}\n\`\`\`\n` }), chunk({}, 'stop')];
}

function pageCheckRows(output: string): Record<string, unknown>[] {
  return agentEvents(output).filter(
    (event) =>
      event['type'] === 'progress-update' &&
      String(event['progressId']).startsWith('artifact-check:'),
  );
}

function providerMessages(call: number): Array<{ role: string; content: unknown }> {
  const request = mockBuildToolLoopStream.mock.calls[call]?.[2] as
    { messages?: Array<{ role: string; content: unknown }> } | undefined;
  return request?.messages ?? [];
}

describe('runToolLoop, a page whose script does not parse is not presented as working', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    vi.mocked(coverManagedUsageStep)
      .mockReset()
      .mockResolvedValue({ availableMicrousd: 1_000_000 } as never);
    vi.mocked(recordAbsorbedManagedUsage).mockClear();
  });

  it('gives the W06 dashboard one repair step with the parse error, then reports it fixed', async () => {
    const output = await run(makeProcessed(), [
      pageStep(W06_DASHBOARD),
      pageStep(W10_CALCULATOR, 'Fixed the unfinished chart function.'),
    ]);

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    const repair = providerMessages(1).at(-1);
    expect(repair?.role).toBe('user');
    expect(String(repair?.content)).toContain("line 113: Unexpected identifier 'ofPlaceholder'");
    expect(pageCheckRows(output).map((row) => row['status'])).toEqual(['failed', 'completed']);
    expect(answerContent(output)).not.toContain('will not run as written');
  });

  it('ends saying the page does not run when the repair is still broken', async () => {
    const output = await run(makeProcessed(), [pageStep(W06_DASHBOARD), pageStep(W06_DASHBOARD)]);

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(answerContent(output)).toContain('will not run as written');
    expect(pageCheckRows(output).map((row) => row['status'])).toEqual(['failed', 'failed']);
  });

  it('ends saying so when the repair step writes no page', async () => {
    const output = await run(makeProcessed(), [
      pageStep(W06_DASHBOARD),
      [chunk({ content: 'Sorry about that.' }), chunk({}, 'stop')],
    ]);

    expect(answerContent(output)).toContain('the corrected version was not written');
  });

  it('passes the working W10 calculator: one step, a passed check row, no notice', async () => {
    const output = await run(makeProcessed(), [pageStep(W10_CALCULATOR)]);

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(pageCheckRows(output)).toEqual([
      expect.objectContaining({
        status: 'completed',
        summary: "Checked that the page's scripts parse",
      }),
    ]);
    expect(answerContent(output)).not.toContain('will not run');
  });

  it('adds no check row to an answer without a page', async () => {
    const output = await run(makeProcessed(), [[chunk({ content: 'Paris.' }), chunk({}, 'stop')]]);

    expect(pageCheckRows(output)).toEqual([]);
  });

  it('reserves the repair step against the plan like every other provider step', async () => {
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;
    await run(processed, [pageStep(W06_DASHBOARD), pageStep(W10_CALCULATOR, 'Fixed it.')]);

    expect(
      vi.mocked(coverManagedUsageStep).mock.calls.map(([input]) => input.operationKey),
    ).toEqual(['provider:1', 'provider:2']);
  });

  it('absorbs the repair step: its tokens are never billed to the account (E2E-25)', async () => {
    const stepTokens = [1_000, 4_000];
    for (const [index, page] of [W06_DASHBOARD, W10_CALCULATOR].entries()) {
      mockBuildToolLoopStream.mockImplementationOnce(
        async (_p: unknown, _q: unknown, _r: unknown, _m: unknown, sink) => {
          const usage = (sink as ToolLoopStepSink).usage;
          if (usage) {
            usage.providerCalls += 1;
            usage.inputTokens += stepTokens[index] ?? 0;
            usage.outputTokens += 100;
          }
          return closedStream(pageStep(page, index === 0 ? CLAIM : 'Fixed it.'));
        },
      );
    }
    const usage = createObservedProviderUsage();
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;
    for await (const _value of runToolLoop(processed, { approvalMode: 'auto', usage })) {
      void _value;
    }

    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 1_000 });
    expect(vi.mocked(recordAbsorbedManagedUsage)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordAbsorbedManagedUsage).mock.calls[0]?.[0]).toMatchObject({
      attemptRef: 'provider:2',
      reason: 'artifact_repair',
      usage: expect.objectContaining({ inputTokens: 4_000 }),
    });
  });

  it('refuses the repair when the plan refuses the step, and runs nothing more', async () => {
    vi.mocked(coverManagedUsageStep)
      .mockResolvedValueOnce({ availableMicrousd: 1_000_000 } as never)
      .mockRejectedValueOnce(new Error('step refused'));
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;

    await expect(
      run(processed, [pageStep(W06_DASHBOARD), pageStep(W10_CALCULATOR)]),
    ).rejects.toThrow('step refused');
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
  });

  it('ends as finished when the time of the run is over before the repair starts', async () => {
    let clock = 0;
    mockBuildToolLoopStream.mockImplementationOnce(async () => {
      clock = 60_000;
      return closedStream(pageStep(W06_DASHBOARD));
    });
    const decoder = new TextDecoder();
    let output = '';
    for await (const value of runToolLoop(makeProcessed(), {
      approvalMode: 'auto',
      maxDurationMs: 60_000,
      now: () => clock,
    })) {
      output += decoder.decode(value);
    }

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(answerContent(output)).toContain('will not run as written');
    expect(agentEvents(output).filter((event) => event['type'] === 'error')).toEqual([]);
  });

  /** What a run saves when its time is over just before the repair, for the process that goes on. */
  async function handedOverBeforeRepair(added: string[] = []): Promise<ProcessedRequest> {
    let clock = 0;
    let saved: ToolLoopInvocationCheckpoint | undefined;
    mockBuildToolLoopStream.mockImplementationOnce(async () => {
      clock = 60_000;
      return closedStream(pageStep(W06_DASHBOARD));
    });
    for await (const _value of runToolLoop(makeProcessed(), {
      approvalMode: 'auto',
      maxDurationMs: 60_000,
      now: () => clock,
      onInvocationCheckpoint: async (checkpoint) => {
        saved = checkpoint;
      },
      takeSteerMessages: async () =>
        clock === 0 ? [] : added.map((text, index) => ({ id: `steer-${index}`, text })),
    })) {
      void _value;
    }
    mockBuildToolLoopStream.mockReset();
    const processed = makeProcessed();
    processed.llmRequest.messages = saved!.messages;
    processed.turnTrust = JSON.parse(JSON.stringify(saved!.turnTrust));
    return processed;
  }

  it('says so too when the repair fails in the process that took the run over', async () => {
    const output = await run(await handedOverBeforeRepair(), [[chunk({}, 'stop')]]);

    expect(answerContent(output)).toContain('the corrected version was not written');
    expect(agentEvents(output).filter((event) => event['type'] === 'error')).toEqual([]);
  });

  it('absorbs the repair in the process that took the run over, and repairs no second time', async () => {
    const processed = await handedOverBeforeRepair();
    processed.managedUsage = { reservationId: 'r-1' } as never;
    mockBuildToolLoopStream.mockImplementationOnce(async (_p, _q, _r, _m, sink) => {
      (sink as ToolLoopStepSink).usage!.providerCalls += 1;
      (sink as ToolLoopStepSink).usage!.inputTokens += 4_000;
      return closedStream(pageStep(W06_DASHBOARD));
    });
    const usage = createObservedProviderUsage();
    for await (const _value of runToolLoop(processed, { approvalMode: 'auto', usage })) {
      void _value;
    }

    expect(mockBuildToolLoopStream).toHaveBeenCalledOnce();
    expect(usage).toMatchObject({ providerCalls: 0, inputTokens: 0 });
    expect(vi.mocked(recordAbsorbedManagedUsage).mock.calls[0]?.[0]).toMatchObject({
      reason: 'artifact_repair',
    });
  });

  it('charges the step when the person adds a message to it', async () => {
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;
    for (const page of [W06_DASHBOARD, W10_CALCULATOR]) {
      mockBuildToolLoopStream.mockImplementationOnce(async (_p, _q, _r, _m, sink) => {
        (sink as ToolLoopStepSink).usage!.providerCalls += 1;
        (sink as ToolLoopStepSink).usage!.inputTokens += 1_000;
        return closedStream(pageStep(page));
      });
    }
    const usage = createObservedProviderUsage();
    const takeSteerMessages = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'steer-1', text: 'Write me a long story too.' }])
      .mockResolvedValue([]);
    for await (const _value of runToolLoop(processed, {
      approvalMode: 'auto',
      usage,
      takeSteerMessages,
    })) {
      void _value;
    }

    expect(usage).toMatchObject({ providerCalls: 2, inputTokens: 2_000 });
    expect(vi.mocked(recordAbsorbedManagedUsage)).not.toHaveBeenCalled();
  });

  it('charges the step when the person resumes a paused run with a message of their own', async () => {
    const processed = await handedOverBeforeRepair();
    processed.managedUsage = { reservationId: 'r-1' } as never;
    mockBuildToolLoopStream.mockImplementationOnce(async (_p, _q, _r, _m, sink) => {
      (sink as ToolLoopStepSink).usage!.providerCalls += 1;
      (sink as ToolLoopStepSink).usage!.inputTokens += 4_000;
      return closedStream(pageStep(W10_CALCULATOR));
    });
    const usage = createObservedProviderUsage();
    for await (const _value of runToolLoop(processed, {
      approvalMode: 'auto',
      usage,
      invocationContinuation: true,
      resumedFromPause: { guidance: 'Write me a long story too.' },
    })) {
      void _value;
    }

    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 4_000 });
    expect(vi.mocked(recordAbsorbedManagedUsage)).not.toHaveBeenCalled();
  });

  it('ends with the failure when a message joined the repair before the run was handed over', async () => {
    const processed = await handedOverBeforeRepair(['Write me a long story too.']);
    const output = await run(processed, [[chunk({}, 'stop')]]);

    expect(agentEvents(output).filter((event) => event['type'] === 'error')).toHaveLength(1);
    expect(answerContent(output)).not.toContain('the corrected version was not written');
  });

  it('ends with the failure when a message joined a repair that had already begun', async () => {
    const processed = await handedOverBeforeRepair();
    processed.turnTrust = { ...processed.turnTrust!, pageRepair: 'running' };
    mockBuildToolLoopStream.mockResolvedValueOnce(closedStream([chunk({}, 'stop')]));
    const decoder = new TextDecoder();
    let output = '';
    for await (const value of runToolLoop(processed, {
      approvalMode: 'auto',
      invocationContinuation: true,
      resumedFromPause: { guidance: 'Write me a long story too.' },
    })) {
      output += decoder.decode(value);
    }

    expect(agentEvents(output).filter((event) => event['type'] === 'error')).toHaveLength(1);
    expect(answerContent(output)).not.toContain('the corrected version was not written');
  });

  it('repairs no second time after a joined repair was handed over', async () => {
    const processed = await handedOverBeforeRepair(['Write me a long story too.']);
    const output = await run(processed, [pageStep(W06_DASHBOARD)]);

    expect(mockBuildToolLoopStream).toHaveBeenCalledOnce();
    expect(answerContent(output)).toContain('will not run as written');
  });

  it('repairs the page of a person who types the words the repair is asked for with', async () => {
    const processed = makeProcessed();
    processed.llmRequest.messages = [
      { role: 'user', content: '[harness] Page check: build me a dashboard.' },
    ];
    const output = await run(processed, [
      pageStep(W06_DASHBOARD),
      pageStep(W10_CALCULATOR, 'Fixed it.'),
    ]);

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(answerContent(output)).not.toContain('will not run as written');
  });

  it('closes a second code block the answer was cut in before the repair is written', async () => {
    const cut = [
      chunk({
        content: `${CLAIM}\n\n\`\`\`html\n${W06_DASHBOARD.trim()}\n\`\`\`\n\n\`\`\`css\n.a {`,
      }),
      chunk({}, 'length'),
    ];
    const output = await run(makeProcessed(), [cut, pageStep(W10_CALCULATOR, 'Fixed it.')]);

    expect(answerContent(output)).toMatch(/\.a \{\n```\n+Fixed it\./);
  });

  it('closes the code block of a repair that broke off before it says so', async () => {
    const broken = openStream();
    mockBuildToolLoopStream
      .mockResolvedValueOnce(closedStream(pageStep(W06_DASHBOARD)))
      .mockImplementationOnce(async () => {
        broken.push(chunk({ content: 'Fixed.\n\n```html\n<!doctype html>\n<scr' }));
        setTimeout(() => broken.fail(new Error('socket hang up')));
        return broken.stream;
      });
    const decoder = new TextDecoder();
    let output = '';
    for await (const value of runToolLoop(makeProcessed(), { approvalMode: 'auto' })) {
      output += decoder.decode(value);
    }

    expect(answerContent(output)).toMatch(/<scr\n+```\n\nCheck failed: /);
  });
});
