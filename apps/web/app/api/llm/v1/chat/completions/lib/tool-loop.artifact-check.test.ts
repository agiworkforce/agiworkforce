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

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { reserveManagedUsageProviderStep } from '@/lib/services/managed-usage-request-service';

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';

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
    vi.mocked(reserveManagedUsageProviderStep).mockReset();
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
      vi.mocked(reserveManagedUsageProviderStep).mock.calls.map(([input]) => input.operationKey),
    ).toEqual(['provider:1', 'provider:2']);
  });

  it('refuses the repair when the plan refuses the step, and runs nothing more', async () => {
    vi.mocked(reserveManagedUsageProviderStep)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new Error('step refused'));
    const processed = { ...makeProcessed(), managedUsage: { reservationId: 'r-1' } } as never;

    await expect(
      run(processed, [pageStep(W06_DASHBOARD), pageStep(W10_CALCULATOR)]),
    ).rejects.toThrow('step refused');
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
  });
});
