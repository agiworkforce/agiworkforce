import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/web-search/web-search-tool');
type ScanModule1 = typeof import('@/lib/web-search/perplexity-search-cost');
type ScanModule2 = typeof import('@/lib/web-search/search-budget');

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

const mockExecuteWebSearch = vi.fn();
vi.mock('@/lib/web-search/web-search-tool', async () => {
  const actual = await vi.importActual<ScanModule0>('@/lib/web-search/web-search-tool');
  return {
    ...actual,
    executeWebSearch: (...args: unknown[]) => mockExecuteWebSearch(...args),
    enrichWebSearchResultTitles: async (sources: unknown) => sources,
  };
});

const mockSettlePerplexitySearchCall = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/web-search/perplexity-search-cost', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  settlePerplexitySearchCall: (...args: unknown[]) => mockSettlePerplexitySearchCall(...args),
}));

const mockResolveSearchBudget = vi.fn();
const mockReserveSearchCharge = vi.fn();
vi.mock('@/lib/web-search/search-budget', async () => {
  const actual = await vi.importActual<ScanModule2>('@/lib/web-search/search-budget');
  return {
    ...actual,
    resolveSearchBudget: (...args: unknown[]) => mockResolveSearchBudget(...args),
    reserveSearchCharge: (...args: unknown[]) => mockReserveSearchCharge(...args),
  };
});

import {
  runToolLoop,
  type ConnectorToolExecutor,
  type ToolLoopApprovalCheckpoint,
} from './tool-loop';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { logger } from '@/lib/logger';
import { REQUIRED_SEARCH_RETRY_DIRECTIVE } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchToolDef } from '@/lib/web-search/web-search-tool';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';
import {
  DECLINED_WEB_SEARCH_ANSWER,
  WEB_SEARCH_NOT_PERFORMED_CODE,
} from '@agiworkforce/cloud-contracts';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const FREE_PLAN_TIER = 'free';
const freePlanModel = getModelMetadataById(getDefaultModelFor(FREE_PLAN_TIER, 'chat'));
if (!freePlanModel) throw new Error('The Free plan model is missing from the catalog');

const SEARCH_TOOL_CHOICE = { type: 'function', function: { name: WEB_SEARCH_TOOL } };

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

function memoryAnswerStep(text: string): ReadableStream {
  return sseStreamFrom([chunk({ content: text }), chunk({}, 'stop')]);
}

function groundedAnswerStep(text: string): ReadableStream {
  return sseStreamFrom([
    chunk({ x_search_results: { content: [{ url: 'https://example.com', title: 'Example' }] } }),
    chunk({ content: text }),
    chunk({}, 'stop'),
  ]);
}

function searchToolCallStep(): ReadableStream {
  return sseStreamFrom([
    chunk({
      tool_calls: [{ index: 0, id: 'call_1', function: { name: WEB_SEARCH_TOOL, arguments: '' } }],
    }),
    chunk({
      tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ query: 'headline' }) } }],
    }),
    chunk({}, 'tool_calls'),
  ]);
}

function makeProcessed(overrides: {
  enforcement: ProcessedRequest['searchEnforcement'];
  toolChoice?: unknown;
  provider?: string;
  requestedModel?: string;
  searchRequired?: boolean;
  requirementSource?: 'explicit_intent' | 'work_mode';
}): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    requestId: 'req-search',
    chatRequest: {
      model: 'gpt-test',
      messages: [
        { role: 'user', content: 'Private earlier context must not become a search query.' },
        { role: 'user', content: "today's top headline" },
      ],
      stream: true,
      web_search: true,
    } as never,
    conversationId: undefined,
    requestedModel: overrides.requestedModel ?? 'gpt-test',
    ...(overrides.requestedModel === freePlanModel?.id ? { subscriptionTier: FREE_PLAN_TIER } : {}),
    provider: overrides.provider ?? 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'gpt-test',
    resolvedTaskType: 'general' as never,
    searchRequirement: {
      required: overrides.searchRequired ?? true,
      source: overrides.requirementSource ?? ('explicit_intent' as const),
    },
    searchEnforcement: overrides.enforcement,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'gpt-test',
      messages: [{ role: 'user', content: "today's top headline" }],
      max_tokens: 1000,
      stream: true,
      tools: [webSearchToolDef()],
      ...(overrides.toolChoice !== undefined ? { tool_choice: overrides.toolChoice } : {}),
    },
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  } as unknown as ProcessedRequest;
}

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of gen) out += decoder.decode(value);
  return out;
}

function wireDeltas(output: string): Array<Record<string, unknown>> {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => JSON.parse(line.slice('data: '.length)) as Record<string, unknown>)
    .map(
      (payload) =>
        ((payload['choices'] as Array<{ delta?: Record<string, unknown> }> | undefined)?.[0]
          ?.delta ?? {}) as Record<string, unknown>,
    );
}

function agentEventsOf(output: string): Array<Record<string, unknown>> {
  return wireDeltas(output)
    .map(
      (delta) => (delta['x_agent_event'] as { event?: Record<string, unknown> } | undefined)?.event,
    )
    .filter((event): event is Record<string, unknown> => event !== undefined);
}

function expectDeclinedSearchAnswer(output: string): void {
  const events = agentEventsOf(output);
  const deltas = wireDeltas(output);
  const answer = deltas
    .map((delta) => (typeof delta['content'] === 'string' ? delta['content'] : ''))
    .join('');
  expect(answer).toBe(DECLINED_WEB_SEARCH_ANSWER);
  expect(
    events.filter((event) => event['type'] === 'text-delta').map((event) => event['delta']),
  ).toEqual([DECLINED_WEB_SEARCH_ANSWER]);
  expect(events.find((event) => event['type'] === 'tool-execution-end')).toMatchObject({
    isError: false,
  });
  expect(
    deltas.find((delta) => delta['x_tool_result'] !== undefined)?.['x_tool_result'],
  ).toMatchObject({
    is_error: false,
  });
  expect(events.some((event) => event['type'] === 'error')).toBe(false);
  expect(deltas.some((delta) => delta['x_stream_error'] !== undefined)).toBe(false);
  expect(output).not.toContain(WEB_SEARCH_NOT_PERFORMED_CODE);
  expect(
    events.filter((event) => event['type'] === 'task-state-changed').map((event) => event['state']),
  ).not.toContain('failed');
  expect(
    events.filter((event) => event['type'] === 'stop').map((event) => event['reason']),
  ).toEqual(['end-turn']);
}

function stepRequests(): Array<Record<string, unknown>> {
  return mockBuildToolLoopStream.mock.calls.map((call) => call[2] as Record<string, unknown>);
}

describe('runToolLoop, required web search', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    mockPauseE2BSession.mockReset();
    mockExecuteWebSearch.mockReset();
    mockResolveSearchBudget.mockReset();
    mockResolveSearchBudget.mockResolvedValue({ outcome: 'charge' });
    mockReserveSearchCharge.mockReset();
    mockReserveSearchCharge.mockResolvedValue({
      outcome: 'admitted',
      admission: { kind: 'included' },
    });
    mockGetE2BExecutor.mockResolvedValue(null);
    mockSettlePerplexitySearchCall.mockClear();
    mockExecuteWebSearch.mockResolvedValue({
      ok: true,
      query: "today's top headline",
      results: [{ url: 'https://example.com', title: 'Example', snippet: 'x' }],
      providerId: 'perplexity',
      retrievedAt: '2026-09-22T00:00:00.000Z',
      billableCalls: 1,
    });
  });

  it('releases the forced search choice once the search step is done', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Here is the headline.'));

    await drain(
      runToolLoop(
        makeProcessed({
          enforcement: {
            mode: 'tool-choice',
            toolChoice: SEARCH_TOOL_CHOICE as never,
            attachedTool: 'generic-function',
          },
          toolChoice: SEARCH_TOOL_CHOICE,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    const requests = stepRequests();
    expect(requests).toHaveLength(2);
    expect(requests[0]?.['tool_choice']).toEqual(SEARCH_TOOL_CHOICE);
    expect(requests[1]?.['tool_choice']).toBe('auto');
  });

  it("hands the search the user's message, so it runs in the user's language", async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Here is the headline.'));

    await drain(
      runToolLoop(
        makeProcessed({
          enforcement: {
            mode: 'tool-choice',
            toolChoice: SEARCH_TOOL_CHOICE as never,
            attachedTool: 'generic-function',
          },
          toolChoice: SEARCH_TOOL_CHOICE,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    const overrides = mockExecuteWebSearch.mock.calls[0]?.[1] as { userMessage?: string };
    expect(overrides.userMessage).toBe("today's top headline");
  });

  it('discards a memory answer and asks once more when search can only be requested', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('From what I recall, ...'));
    mockBuildToolLoopStream.mockResolvedValueOnce(groundedAnswerStep('Per Reuters, ...'));

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'google-builtin' },
          provider: 'google',
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(output).not.toContain('From what I recall');
    expect(output).toContain('Per Reuters');

    const retryMessages = stepRequests()[1]?.['messages'] as Array<{ content: string }>;
    expect(retryMessages.at(-1)?.content).toBe(REQUIRED_SEARCH_RETRY_DIRECTIVE);
  });

  it('streams a grounded answer without a retry', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(groundedAnswerStep('Per Reuters, ...'));

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'google-builtin' },
          provider: 'google',
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).toContain('Per Reuters');
  });

  it('retries at most once, then delivers the second answer as it stands', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('First from memory.'));
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Second from memory.'));

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'anthropic-server' },
          provider: 'anthropic',
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(output).not.toContain('First from memory');
    expect(output).toContain('Second from memory');
  });

  it('runs the server search when Free Auto emits pseudo tool text instead of a call', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('<tool_call>web_search query=example</tool_call>'),
    );
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('According to [1], here is the answer.'),
    );

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(output).not.toContain('<tool_call>');
    expect(output).toContain('According to [1]');
    expect(output).toContain('x_search_results');
    expect(output).not.toContain('web_search_not_performed');
    expect(mockExecuteWebSearch).toHaveBeenCalledWith(
      { query: "today's top headline" },
      expect.any(Object),
    );
    expect(mockSettlePerplexitySearchCall).toHaveBeenCalledTimes(1);
    expect(mockSettlePerplexitySearchCall).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', billableCalls: 1, answered: true }),
    );
    expect(JSON.stringify(mockExecuteWebSearch.mock.calls)).not.toContain(
      'Private earlier context',
    );
    const followUpMessages = stepRequests()[1]?.['messages'] as Array<Record<string, unknown>>;
    expect(followUpMessages.slice(-2).map((message) => message['role'])).toEqual([
      'assistant',
      'tool',
    ]);
  });

  it('retries a transient Free continuation after search without searching twice', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'))
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ x_stream_error: { message: 'Upstream overloaded', code: '503' } }, 'error'),
        ]),
      )
      .mockResolvedValueOnce(memoryAnswerStep('Answer from [1].'));
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });
    processed.freeTrial = {} as NonNullable<ProcessedRequest['freeTrial']>;

    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(mockExecuteWebSearch).toHaveBeenCalledTimes(1);
    expect(output).toContain('Answer from [1].');
    expect(output).not.toContain('x_stream_error');
    expect(stepRequests()[1]?.['messages']).toEqual(stepRequests()[2]?.['messages']);
  });

  it('does not immediately retry a Free continuation when the provider requests a wait', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'))
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk(
            {
              x_stream_error: {
                message: 'Upstream overloaded',
                code: '503',
                retryAfterSeconds: 60,
              },
            },
            'error',
          ),
        ]),
      );
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });
    processed.freeTrial = {} as NonNullable<ProcessedRequest['freeTrial']>;

    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(mockExecuteWebSearch).toHaveBeenCalledTimes(1);
    expect(output).toContain('x_stream_error');
  });

  it('stops after one transient Free continuation retry', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'))
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ x_stream_error: { message: 'Upstream overloaded', code: '503' } }, 'error'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ x_stream_error: { message: 'Still overloaded', code: '503' } }, 'error'),
        ]),
      );
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });
    processed.freeTrial = {} as NonNullable<ProcessedRequest['freeTrial']>;

    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(mockExecuteWebSearch).toHaveBeenCalledTimes(1);
    expect(output).toContain('x_stream_error');
    expect(output).not.toContain('Still overloaded');
  });

  it('does not replay a Free continuation after answer text has reached the user', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'))
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ content: 'Partial answer from search.' }),
          chunk({ x_stream_error: { message: 'Upstream overloaded', code: '503' } }, 'error'),
        ]),
      );
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });
    processed.freeTrial = {} as NonNullable<ProcessedRequest['freeTrial']>;

    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(mockExecuteWebSearch).toHaveBeenCalledTimes(1);
    expect(output).toContain('Partial answer from search.');
    expect(output).toContain('x_stream_error');
    expect(output).not.toContain('Upstream overloaded');
  });

  it('pauses a server-owned search for approval when the account asks every time', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    const onApprovalCheckpoint = vi.fn(async () => undefined);

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        {
          approvalMode: 'manual',
          toolApprovalPolicy: 'ask_every_time',
          userId: 'user-1',
          onApprovalCheckpoint,
        },
      ),
    );

    expect(output).not.toContain('Unsourced answer.');
    expect(output).toContain('x_tool_approval_request');
    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(onApprovalCheckpoint).toHaveBeenCalledWith(
      expect.objectContaining({
        pendingToolCalls: [
          expect.objectContaining({
            qualifiedName: WEB_SEARCH_TOOL,
            args: { query: "today's top headline" },
          }),
        ],
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'assistant', tool_calls: expect.any(Array) }),
        ]),
      }),
    );
  });

  it('resumes an approved server-owned search before asking the model to answer', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    let checkpoint: ToolLoopApprovalCheckpoint | undefined;
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });

    await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        toolApprovalPolicy: 'ask_every_time',
        userId: 'user-1',
        onApprovalCheckpoint: async (value) => {
          checkpoint = value;
        },
      }),
    );

    expect(checkpoint).toBeDefined();
    const pending = checkpoint!.pendingToolCalls[0]!;
    processed.llmRequest.messages = checkpoint!.messages;
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Answer from [1].'));

    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        toolApprovalPolicy: 'ask_every_time',
        userId: 'user-1',
        resume: { approvals: [{ toolCallId: pending.id, decision: 'approved' }] },
        eventSessionId: checkpoint!.sessionId,
        eventTurnId: checkpoint!.turnId,
        initialCompletedSteps: checkpoint!.completedSteps,
        initialEventSequence: checkpoint!.nextEventSequence,
      }),
    );

    expect(mockExecuteWebSearch).toHaveBeenCalledTimes(1);
    expect(output).toContain('x_search_results');
    expect(output).toContain('Answer from [1].');
    const continuation = stepRequests()[1]?.['messages'] as Array<Record<string, unknown>>;
    expect(continuation.slice(-2).map((message) => message['role'])).toEqual(['assistant', 'tool']);
  });

  it('does not continue with an unsourced answer after server-owned search is denied', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    let checkpoint: ToolLoopApprovalCheckpoint | undefined;
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });

    await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        toolApprovalPolicy: 'ask_every_time',
        userId: 'user-1',
        onApprovalCheckpoint: async (value) => {
          checkpoint = value;
        },
      }),
    );

    expect(checkpoint).toBeDefined();
    processed.llmRequest.messages = checkpoint!.messages;
    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        userId: 'user-1',
        resume: {
          approvals: [{ toolCallId: checkpoint!.pendingToolCalls[0]!.id, decision: 'rejected' }],
        },
        eventSessionId: checkpoint!.sessionId,
        eventTurnId: checkpoint!.turnId,
        initialCompletedSteps: checkpoint!.completedSteps,
      }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(output).not.toContain('Unsourced answer.');
    expect(output).not.toContain('not approved or available');
    expectDeclinedSearchAnswer(output);
  });

  it('does not ask for a second search after a model-requested search is denied', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    let checkpoint: ToolLoopApprovalCheckpoint | undefined;
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });

    await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        toolApprovalPolicy: 'ask_every_time',
        userId: 'user-1',
        onApprovalCheckpoint: async (value) => {
          checkpoint = value;
        },
      }),
    );

    expect(checkpoint?.pendingToolCalls[0]?.qualifiedName).toBe(WEB_SEARCH_TOOL);
    processed.llmRequest.messages = checkpoint!.messages;
    const onSecondApprovalCheckpoint = vi.fn(async () => undefined);
    const output = await drain(
      runToolLoop(processed, {
        approvalMode: 'manual',
        toolApprovalPolicy: 'ask_every_time',
        userId: 'user-1',
        resume: {
          approvals: [{ toolCallId: checkpoint!.pendingToolCalls[0]!.id, decision: 'rejected' }],
        },
        eventSessionId: checkpoint!.sessionId,
        eventTurnId: checkpoint!.turnId,
        initialCompletedSteps: checkpoint!.completedSteps,
        onApprovalCheckpoint: onSecondApprovalCheckpoint,
      }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(onSecondApprovalCheckpoint).not.toHaveBeenCalled();
    expect(output).toContain('"decision":"denied"');
    expectDeclinedSearchAnswer(output);
  });

  it('answers plainly when a server-owned search succeeds with no results', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    mockExecuteWebSearch.mockResolvedValueOnce({
      ok: true,
      query: "today's top headline",
      results: [],
      providerId: 'perplexity',
      retrievedAt: '2026-09-22T00:00:00.000Z',
    });

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).not.toContain('Unsourced answer.');
    expect(output).toContain('I searched the web, but found no results for that query.');
    expect(output).not.toContain('x_stream_error');
    expect(output).not.toContain('source-list');
  });

  it('answers plainly when a model-called required search succeeds with no results', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockExecuteWebSearch.mockResolvedValueOnce({
      ok: true,
      query: 'headline',
      results: [],
      providerId: 'perplexity',
      retrievedAt: '2026-09-22T00:00:00.000Z',
    });

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).toContain('I searched the web, but found no results for that query.');
    expect(output).not.toContain('x_stream_error');
    expect(output).not.toContain('source-list');
  });

  it('lets a Work run go on after its first search finds nothing', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(searchToolCallStep())
      .mockResolvedValueOnce(memoryAnswerStep('Here is the comparison sheet.'));
    mockExecuteWebSearch.mockResolvedValueOnce({
      ok: true,
      query: 'headline',
      results: [],
      providerId: 'perplexity',
      retrievedAt: '2026-09-22T00:00:00.000Z',
    });

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          requirementSource: 'work_mode',
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(output).toContain('Here is the comparison sheet.');
    expect(output).not.toContain('found no results for that query');
  });

  it('never says nothing was found when site rules or the language left the results out', async () => {
    const leftOut = {
      ok: true,
      query: 'headline',
      results: [],
      leftOut: { bySiteRules: 3, byLanguage: 0 },
      providerId: 'perplexity',
      retrievedAt: '2026-09-22T00:00:00.000Z',
    };
    mockBuildToolLoopStream
      .mockResolvedValueOnce(searchToolCallStep())
      .mockResolvedValueOnce(memoryAnswerStep('Every page found is on a blocked site.'));
    mockExecuteWebSearch.mockResolvedValueOnce(leftOut);
    const asked = await drain(
      runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );
    expect(asked).toContain('Every page found is on a blocked site.');
    expect(asked).not.toContain('found no results for that query');

    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    mockExecuteWebSearch.mockResolvedValueOnce(leftOut);
    const serverOwned = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );
    expect(serverOwned).toContain('none of them is on a site or in a language this chat can use');
    expect(serverOwned).not.toContain('found no results for that query');
    expect(serverOwned).not.toContain('x_stream_error');
  });

  it('marks an account-bound search refusal unavailable without invoking the provider', async () => {
    mockResolveSearchBudget.mockResolvedValue({
      outcome: 'blocked',
      reason: 'plan_bound',
      refusal: {
        feature: 'web_search',
        window: 'day',
        limit: 50,
        used: 50,
        resetsAt: '2026-12-03T00:00:00.000Z',
        message:
          'Free plans include 50 web searches a day, and today’s are used. More are available on Thursday, 3 December at 00:00 UTC.',
      },
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('I could not search because the account reached its included search limit.'),
    );

    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
    });
    processed.subscriptionTier = 'free';
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(output).toContain('More are available on Thursday, 3 December at 00:00 UTC.');
    expect(output).toContain('"name":"web_search","status":"failed"');
    expect(output).toContain('"isError":true');
    expect(output).toContain(
      'I could not search because the account reached its included search limit.',
    );
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      'a Free search with no Free window to hold it against',
      () => mockResolveSearchBudget.mockResolvedValue({ outcome: 'free_windows' }),
    ],
    [
      'a search whose budget cannot be resolved',
      () => mockResolveSearchBudget.mockRejectedValue(new Error('ledger down')),
    ],
  ])('refuses %s instead of running it free', async (_label, arrange) => {
    arrange();
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('No search this time.'));

    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
    });
    processed.subscriptionTier = 'free';
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(mockReserveSearchCharge).not.toHaveBeenCalled();
    expect(output).toContain('"name":"web_search","status":"failed"');
  });

  it('marks a refused search charge unavailable without charging or invoking search', async () => {
    mockResolveSearchBudget.mockResolvedValue({
      outcome: 'charge',
      feature: 'web_search_perplexity',
      chargeMicrousd: 10_000,
      chargeCents: 1,
    });
    mockReserveSearchCharge.mockResolvedValue({
      outcome: 'refused',
      error: new ManagedUsageRequestError('No credits.', 402, 'insufficient_credits'),
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('I could not search because the account has no credits for this call.'),
    );

    const output = await drain(
      runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockReserveSearchCharge).toHaveBeenCalledTimes(1);
    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(output).toContain('account has no credits left');
    expect(output).toContain('"name":"web_search","status":"failed"');
    expect(output).toContain('"isError":true');
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
  });

  it('keys each parallel search on its own tool call id', async () => {
    mockResolveSearchBudget.mockResolvedValue({ outcome: 'charge' });
    mockReserveSearchCharge.mockResolvedValue({
      outcome: 'admitted',
      admission: { kind: 'included' },
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          tool_calls: ['call_a', 'call_b', 'call_c'].map((id, index) => ({
            index,
            id,
            function: { name: WEB_SEARCH_TOOL, arguments: JSON.stringify({ query: `q ${id}` }) },
          })),
        }),
        chunk({}, 'tool_calls'),
      ]),
    );
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Done.'));

    await drain(
      runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    const refs = mockReserveSearchCharge.mock.calls.map(
      (call) => (call[0] as { callRef: unknown }).callRef,
    );
    expect(refs).toHaveLength(3);
    expect(new Set(refs)).toEqual(new Set(['call_a', 'call_b', 'call_c']));
  });

  it.each([
    [
      'a replayed billing key',
      new ManagedUsageRequestError('terminal', 409, 'idempotency_replay'),
      'temporarily unavailable',
    ],
    [
      'billing that cannot be reached',
      new ManagedUsageRequestError('down', 503, 'search_billing_unavailable'),
      'temporarily unavailable',
    ],
    [
      'a rolling usage window',
      new ManagedUsageRequestError(
        'Your rolling 5-hour usage limit is reached.',
        429,
        'rolling_five_hour_limit_reached',
      ),
      'Your rolling 5-hour usage limit is reached.',
    ],
  ])('never tells the model credits ran out for %s', async (_label, error, expected) => {
    mockResolveSearchBudget.mockResolvedValue({ outcome: 'charge' });
    mockReserveSearchCharge.mockResolvedValue({ outcome: 'refused', error });
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Answered without search.'));

    const output = await drain(
      runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(output).toContain(expected);
    expect(output).not.toContain('no credits left');
    expect(output).not.toContain('credit balance');
  });

  it('buys no search for a run that was stopped or handed to another transport', async () => {
    mockResolveSearchBudget.mockResolvedValue({ outcome: 'charge' });
    mockBuildToolLoopStream.mockResolvedValueOnce(searchToolCallStep());
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Stopped.'));
    let checks = 0;

    await drain(
      runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        {
          approvalMode: 'auto',
          userId: 'user-1',
          // The run is replaced between the step and its search: only the
          // admission itself sees the stop, which is the window this guards.
          isCancellationRequested: async () => {
            const atAdmission = new Error().stack?.includes('admitSearchCall') === true;
            if (atAdmission) checks += 1;
            return atAdmission;
          },
        },
      ),
    );

    expect(checks).toBe(1);
    expect(mockReserveSearchCharge).not.toHaveBeenCalled();
    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
  });

  it('fails closed when a server-owned search fails before producing sources', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    mockExecuteWebSearch.mockResolvedValueOnce({
      ok: false,
      errorCode: 'upstream_error',
      error: 'Temporary provider failure',
      retryable: true,
    });

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).not.toContain('Unsourced answer.');
    expect(output).toContain('web_search_no_sources');
  });

  it('answers without search when the Free search allowance is spent, instead of refusing the turn', async () => {
    mockResolveSearchBudget.mockResolvedValue({
      outcome: 'blocked',
      reason: 'plan_bound',
      refusal: {
        feature: 'web_search',
        window: 'day',
        limit: 50,
        used: 50,
        resetsAt: '2026-12-03T00:00:00.000Z',
        message:
          'Free plans include 50 web searches a day, and today’s are used. More are available on Thursday, 3 December at 00:00 UTC.',
      },
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('From what I know, without a search: an answer to check.'),
    );

    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
      provider: freePlanModel.provider,
      requestedModel: freePlanModel.id,
    });
    processed.subscriptionTier = 'free';
    const output = await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(output).toContain('More are available on Thursday, 3 December at 00:00 UTC.');
    expect(output).toContain('From what I know, without a search: an answer to check.');
    expect(output).not.toContain('web_search_not_performed');
    expect(output).not.toContain('web_search_no_sources');
    expect(output).not.toContain('Unsourced answer.');
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
  });

  it('runs server-owned search if Free Web ignores a forced search choice', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Unsourced answer.'));
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Answer from [1].'));

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: {
            mode: 'tool-choice',
            toolChoice: SEARCH_TOOL_CHOICE as never,
            attachedTool: 'generic-function',
          },
          toolChoice: SEARCH_TOOL_CHOICE,
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(output).not.toContain('Unsourced answer.');
    expect(output).toContain('Answer from [1].');
    expect(stepRequests()[1]?.['tool_choice']).toBe('auto');
  });

  it('keeps ordinary Free Web answers streaming without a search requirement', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('Ordinary answer.'));

    const output = await drain(
      runToolLoop(
        makeProcessed({
          enforcement: { mode: 'none', attachedTool: null },
          provider: freePlanModel.provider,
          requestedModel: freePlanModel.id,
          searchRequired: false,
        }),
        { approvalMode: 'auto', userId: 'user-1' },
      ),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).toContain('Ordinary answer.');
    expect(output).not.toContain('web_search_not_performed');
  });

  it('leaves a turn that requires no search streaming from the first byte', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(memoryAnswerStep('An ordinary answer.'));

    const output = await drain(
      runToolLoop(makeProcessed({ enforcement: { mode: 'none', attachedTool: null } }), {
        approvalMode: 'auto',
        userId: 'user-1',
      }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(output).toContain('An ordinary answer');
  });

  it('shows the thinking live while a required search step is still held', async () => {
    const encoder = new TextEncoder();
    let provider!: ReadableStreamDefaultController<Uint8Array>;
    mockBuildToolLoopStream.mockResolvedValueOnce(
      new ReadableStream<Uint8Array>({
        start(controller) {
          provider = controller;
        },
      }),
    );
    mockBuildToolLoopStream.mockResolvedValueOnce(groundedAnswerStep('Per Reuters, ...'));
    const decoder = new TextDecoder();
    let output = '';
    const done = (async () => {
      for await (const value of runToolLoop(
        makeProcessed({ enforcement: { mode: 'nudge', attachedTool: 'generic-function' } }),
        { approvalMode: 'auto', userId: 'user-1' },
      )) {
        output += decoder.decode(value);
      }
    })();
    provider.enqueue(encoder.encode(chunk({ content: '<thinking>Finding the headline' })));
    for (let tick = 0; tick < 6; tick += 1) await new Promise((resolve) => setTimeout(resolve, 0));

    const reasoningNow = agentEventsOf(output)
      .filter((event) => event['type'] === 'reasoning-delta')
      .map((event) => event['delta'])
      .join('');
    expect(reasoningNow).toBe('Finding the headline');
    expect(output).not.toContain('"content":"<thinking>');

    provider.enqueue(encoder.encode(chunk({ content: '</thinking>From memory, ...' })));
    provider.enqueue(encoder.encode(chunk({}, 'stop')));
    provider.close();
    await done;
    expect(output).not.toContain('From memory');
    expect(output).toContain('Per Reuters');
  });
});

describe('runToolLoop, a declined required search beside other work', () => {
  const NOTES_TOOL = 'mcp__notes__read_note';
  const NOTES_MCP_TOOLS: WebMcpToolDef[] = [
    {
      qualifiedName: NOTES_TOOL,
      serverId: 'notes',
      toolName: 'read_note',
      description: 'read_note',
      origin: 'connector',
      inputSchema: { type: 'object' },
    },
  ];
  const connectorExecutor: ConnectorToolExecutor = vi.fn(async () => ({
    handled: true,
    content: 'Saved note: the headline desk opens at nine.',
    isError: false,
  }));

  function processedAwaitingDecisions(): ProcessedRequest {
    const processed = makeProcessed({
      enforcement: { mode: 'nudge', attachedTool: 'generic-function' },
    });
    processed.llmRequest.messages = [
      { role: 'user', content: "today's top headline" },
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'call_search',
            type: 'function',
            function: { name: WEB_SEARCH_TOOL, arguments: JSON.stringify({ query: 'headline' }) },
          },
          {
            id: 'call_note',
            type: 'function',
            function: { name: NOTES_TOOL, arguments: JSON.stringify({ id: 'desk' }) },
          },
        ],
      },
    ] as ProcessedRequest['llmRequest']['messages'];
    return processed;
  }

  function stepMessages(callIndex: number): Array<Record<string, unknown>> {
    return (
      mockBuildToolLoopStream.mock.calls[callIndex]?.[2] as {
        messages: Array<Record<string, unknown>>;
      }
    ).messages;
  }

  function offeredToolNames(callIndex: number): string[] {
    const request = mockBuildToolLoopStream.mock.calls[callIndex]?.[2] as
      { tools?: Array<{ function?: { name?: string } }> } | undefined;
    return (request?.tools ?? []).map((tool) => tool.function?.name ?? '');
  }

  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockExecuteWebSearch.mockReset();
    vi.mocked(connectorExecutor).mockClear();
  });

  it('runs the approved sibling call and lets the model answer with its result', async () => {
    const info = vi.spyOn(logger, 'info');
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('Your note says the desk opens at nine.'),
    );

    const output = await drain(
      runToolLoop(processedAwaitingDecisions(), {
        approvalMode: 'manual',
        userId: 'user-1',
        mcpTools: NOTES_MCP_TOOLS,
        connectorExecutor,
        resume: {
          approvals: [
            { toolCallId: 'call_search', decision: 'rejected' },
            { toolCallId: 'call_note', decision: 'approved' },
          ],
        },
      }),
    );

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(connectorExecutor).toHaveBeenCalledTimes(1);
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(offeredToolNames(0)).not.toContain(WEB_SEARCH_TOOL);
    expect(
      stepMessages(0).find((message) => message['tool_call_id'] === 'call_note')?.['content'],
    ).toContain('the headline desk opens at nine');
    const events = agentEventsOf(output);
    expect(
      events.find(
        (event) => event['type'] === 'tool-execution-end' && event['toolCallId'] === 'call_note',
      ),
    ).toMatchObject({ isError: false });
    expect(output).toContain('Your note says the desk opens at nine.');
    expect(output).not.toContain(DECLINED_WEB_SEARCH_ANSWER);
    expect(output).not.toContain(WEB_SEARCH_NOT_PERFORMED_CODE);
    expect(
      events.filter((event) => event['type'] === 'stop').map((event) => event['reason']),
    ).toEqual(['end-turn']);
    const adherence = info.mock.calls
      .map(([fields]) => fields as unknown as Record<string, unknown>)
      .find((fields) => fields?.['event'] === 'web_search_adherence');
    info.mockRestore();
    expect(adherence).toMatchObject({ search_invoked: false, search_declined: true });
  });

  it('adds the guidance given with the decline and lets the model answer from it', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      memoryAnswerStep('Going by what you know, here is a summary.'),
    );

    const output = await drain(
      runToolLoop(processedAwaitingDecisions(), {
        approvalMode: 'manual',
        userId: 'user-1',
        mcpTools: NOTES_MCP_TOOLS,
        connectorExecutor,
        resume: {
          approvals: [
            { toolCallId: 'call_search', decision: 'rejected' },
            { toolCallId: 'call_note', decision: 'rejected' },
          ],
          guidance: 'Answer from what you already know',
        },
      }),
    );

    expect(mockExecuteWebSearch).not.toHaveBeenCalled();
    expect(connectorExecutor).not.toHaveBeenCalled();
    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(stepMessages(0).at(-1)).toMatchObject({
      role: 'user',
      content: 'Answer from what you already know',
    });
    expect(output).toContain('Going by what you know, here is a summary.');
    expect(output).not.toContain(DECLINED_WEB_SEARCH_ANSWER);
    expect(output).not.toContain(WEB_SEARCH_NOT_PERFORMED_CODE);
    expect(output).not.toContain(REQUIRED_SEARCH_RETRY_DIRECTIVE);
  });

  it('ends with the declined sentence when nothing was approved and no guidance was given', async () => {
    const output = await drain(
      runToolLoop(processedAwaitingDecisions(), {
        approvalMode: 'manual',
        userId: 'user-1',
        mcpTools: NOTES_MCP_TOOLS,
        connectorExecutor,
        resume: {
          approvals: [
            { toolCallId: 'call_search', decision: 'rejected' },
            { toolCallId: 'call_note', decision: 'rejected' },
          ],
        },
      }),
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(connectorExecutor).not.toHaveBeenCalled();
    expect(output).toContain(DECLINED_WEB_SEARCH_ANSWER);
    expect(
      agentEventsOf(output)
        .filter((event) => event['type'] === 'stop')
        .map((event) => event['reason']),
    ).toEqual(['end-turn']);
  });
});
