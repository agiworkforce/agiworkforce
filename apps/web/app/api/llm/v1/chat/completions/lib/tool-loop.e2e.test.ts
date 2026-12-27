import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import {
  chargeMicrousdForProviderCost,
  listCanonicalModels,
  type ModelMetadata,
} from '@agiworkforce/types';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
type ScanModule0 = typeof import('@/lib/server/container-files');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');
type ToolResultStoreModule = typeof import('./tool-result-store');
type FreeTrialServiceModule = typeof import('@/lib/services/free-trial-service');

function requireCatalogModelId(predicate: (model: ModelMetadata) => boolean): string {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error('Canonical tool-loop billing fixture is missing');
  return model.id;
}

const FREE_QWEN_MODEL = requireCatalogModelId(
  (model) => model.provider === 'qwen' && model.capabilities.tools,
);
const BILLED_OPENAI_MODEL = requireCatalogModelId(
  (model) => model.provider === 'openai' && model.tierPolicy?.minTier === 'free',
);
const PAID_OPENAI_MODEL = requireCatalogModelId(
  (model) => model.provider === 'openai' && model.tierPolicy?.minTier === 'premium',
);
// The Free budget below is half of one full turn at this cap, so the first
// provider turn spends it whatever the catalogue price of the model is.
const FREE_TURN_MAX_TOKENS = 8_192;

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

const mockReadStoredToolResult = vi.fn();
vi.mock('./tool-result-store', async (importOriginal) => {
  const actual = await importOriginal<ToolResultStoreModule>();
  return {
    ...actual,
    readStoredToolResult: (...args: unknown[]) => mockReadStoredToolResult(...args),
  };
});

const mockGetE2BExecutor = vi.fn();
const mockPauseE2BSession = vi.fn();
const mockResolveCloudCodeExecutionPolicy = vi.fn();
vi.mock('@/lib/server/code-execution-policy', () => ({
  resolveCloudCodeExecutionPolicy: (...args: unknown[]) =>
    mockResolveCloudCodeExecutionPolicy(...args),
}));
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: (...args: unknown[]) => mockGetE2BExecutor(...args),
  pauseE2BSession: (...args: unknown[]) => mockPauseE2BSession(...args),
}));

const mockPersistGeneratedFileBytes = vi.fn();
vi.mock('@/lib/server/generated-file-persist', () => ({
  persistGeneratedFileBytes: (...args: unknown[]) => mockPersistGeneratedFileBytes(...args),
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

type MediaStorageModule = typeof import('@/lib/server/media-storage');
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<MediaStorageModule>()),
  isGeneratedMediaStorageConfigured: () => true,
}));

const mockPersistGeneratedFiles = vi.fn();
vi.mock('@/lib/server/container-files', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    persistGeneratedFiles: (...args: unknown[]) => mockPersistGeneratedFiles(...args),
  };
});

const mockReserveManagedUsageProviderStep = vi.fn();
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    coverManagedUsageStep: (...args: unknown[]) => mockReserveManagedUsageProviderStep(...args),
  };
});

const mockFreeTrialResetAt = vi.hoisted(() => vi.fn<(userId: string) => Promise<string | null>>());
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialServiceModule>()),
  freeTrialResetAt: mockFreeTrialResetAt,
}));

import { runToolLoop, type ToolLoopProviderExecutor } from './tool-loop';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

const SANDBOX_OWNER = 'user-sandbox-owner';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
import { MAX_ATTACHED_SANDBOX_FILES, type E2BExecutor } from '@/lib/e2b/types';
import { EXECUTE_CODE_TOOL, e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import { CHAT_TOOL_LOOP_BUDGET_MS, FUNCTION_TEARDOWN_RESERVE_MS } from '@/lib/deadline-policy';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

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
    model: 'fixture-model',
  })}\n\n`;
}

function makeProcessed(conversationId?: string): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    requestId: 'req-1',
    chatRequest: { model: 'fixture-model', messages: [], stream: true } as never,
    conversationId,
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'run print(1+1)' }],
      max_tokens: 1000,
      stream: true,
      tools: e2bExecutionToolDefs(),
    },
  };
}

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of gen) {
    out += decoder.decode(value);
  }
  return out;
}

function agentEvents(output: string): AgentEventEnvelope[] {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .flatMap((line) => {
      const payload = JSON.parse(line.slice('data: '.length)) as {
        choices?: Array<{ delta?: { x_agent_event?: unknown } }>;
      };
      const event = parseAgentEventDelta(payload.choices?.[0]?.delta?.x_agent_event);
      return event ? [event] : [];
    });
}

describe('runToolLoop end-to-end (mocked provider + mocked E2B executor)', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockReadStoredToolResult.mockReset();
    mockGetE2BExecutor.mockReset();
    mockPauseE2BSession.mockReset();
    mockResolveCloudCodeExecutionPolicy.mockReset();
    mockResolveCloudCodeExecutionPolicy.mockResolvedValue({ allowed: true });
    mockPersistGeneratedFileBytes.mockReset();
    mockPersistGeneratedFiles.mockReset();
    mockReserveManagedUsageProviderStep.mockReset();
    mockFreeTrialResetAt.mockReset();
    mockFreeTrialResetAt.mockResolvedValue(null);
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('executes an execute_code tool call via the E2B interception point and re-invokes the model', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'print(1+1)' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);

    const step2 = sseStreamFrom([chunk({ content: 'The answer is 2.' }), chunk({}, 'stop')]);

    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '2\n' });
    const dispose = vi.fn().mockResolvedValue(undefined);
    const executor: E2BExecutor = {
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose,
    };
    mockGetE2BExecutor.mockResolvedValue(executor);

    const processed = makeProcessed();
    processed.chatRequest.code_execution = true;
    processed.llmRequest.tool_choice = { type: 'function', function: { name: EXECUTE_CODE_TOOL } };
    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(runCode).toHaveBeenCalledWith({
      language: 'python',
      code: 'print(1+1)',
      signal: expect.any(AbortSignal),
    });
    expect(mockGetE2BExecutor).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: SANDBOX_OWNER,
        resource: { kind: 'chat_run', id: 'req-1' },
      }),
      expect.any(Function),
    );
    expect(mockGetE2BExecutor.mock.calls[0]?.[0]).not.toHaveProperty('conversationId');
    expect(dispose).toHaveBeenCalled();

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    const secondCallRequest = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string; tool_call_id?: string }>;
      tool_choice?: unknown;
    };
    const firstCallRequest = mockBuildToolLoopStream.mock.calls[0]?.[2] as {
      tool_choice?: unknown;
    };
    expect(firstCallRequest.tool_choice).toEqual({
      type: 'function',
      function: { name: EXECUTE_CODE_TOOL },
    });
    expect(secondCallRequest.tool_choice).toBe('auto');
    const toolResultMessage = secondCallRequest.messages.find((m) => m.role === 'tool');
    expect(toolResultMessage?.content).toBe('2\n');
    expect(toolResultMessage?.tool_call_id).toBe('call_1');

    expect(output).toContain('"name":"execute_code"');
    expect(output).toContain('"status":"completed"');
    expect(output).toContain('The answer is 2.');
    expect(output).toContain('data: [DONE]');

    const activity = agentEvents(output);
    expect(activity.map((entry) => entry.sequence)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(activity.map((entry) => entry.event.type)).toEqual([
      'task-state-changed',
      'task-state-changed',
      'lifecycle',
      'progress-update',
      'tool-execution-start',
      'tool-execution-end',
      'progress-update',
      'text-delta',
      'task-state-changed',
      'stop',
    ]);
    expect(activity[0]).toMatchObject({
      sessionId: 'req-1',
      turnId: 'req-1',
      event: {
        type: 'task-state-changed',
        taskId: 'req-1',
        state: 'queued',
      },
    });
    expect(activity[1]).toMatchObject({
      event: {
        type: 'task-state-changed',
        taskId: 'req-1',
        previousState: 'queued',
        state: 'running',
      },
    });
    expect(activity[2]).toMatchObject({
      event: { type: 'lifecycle', phase: 'started' },
    });
    // The tool call is announced once as a draft when its name first streams (97173dd436).
    expect(activity[3]?.event).toEqual({
      type: 'progress-update',
      progressId: 'tool-draft:1',
      summary: 'Running code',
      status: 'running',
    });
    expect(activity[4]?.event).toEqual({
      type: 'tool-execution-start',
      toolCallId: 'call_1',
      name: 'execute_code',
      category: 'code-execution',
      summary: 'Running code',
      input: { language: 'python', code: 'print(1+1)' },
    });
    expect(activity[5]?.event).toMatchObject({
      type: 'tool-execution-end',
      toolCallId: 'call_1',
      name: 'execute_code',
      output: '2\n',
      isError: false,
    });
    expect(activity[6]?.event).toMatchObject({
      type: 'progress-update',
      summary: 'The answer is 2.',
      status: 'running',
    });
    expect(activity[7]?.event).toEqual({
      type: 'text-delta',
      delta: 'The answer is 2.',
    });
    expect(activity[8]?.event).toMatchObject({
      type: 'task-state-changed',
      taskId: 'req-1',
      previousState: 'running',
      state: 'ready_for_review',
    });
    expect(activity[9]?.event).toEqual({ type: 'stop', reason: 'end-turn' });
  });

  it('tells the model that a failed notebook cell has no process exit code', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_cell_error',
                function: {
                  name: EXECUTE_CODE_TOOL,
                  arguments: JSON.stringify({
                    language: 'python',
                    code: "raise RuntimeError('EXPECTED_ERROR')",
                  }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'The cell raised an exception.' }), chunk({}, 'stop')]),
      );
    mockGetE2BExecutor.mockResolvedValue({
      runCode: vi.fn().mockResolvedValue({
        ok: false,
        output: '',
        error: 'RuntimeError: EXPECTED_ERROR',
      }),
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn(),
    } satisfies E2BExecutor);

    const processed = makeProcessed();
    processed.chatRequest.code_execution = true;
    await drain(runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }));

    const continuation = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const toolResult = continuation.messages.find((message) => message.role === 'tool');
    expect(toolResult?.content).toContain('RuntimeError: EXPECTED_ERROR');
    expect(toolResult?.content).toContain('No process exit code is available');
    expect(toolResult?.content).not.toMatch(/exit code [1-9]/i);
  });

  it('does not provision a sandbox when the account execution setting is unavailable', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_unavailable_policy',
                function: {
                  name: EXECUTE_CODE_TOOL,
                  arguments: JSON.stringify({ language: 'python', code: 'print(1)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Try again later.' }), chunk({}, 'stop')]),
      );
    mockResolveCloudCodeExecutionPolicy.mockResolvedValue({
      allowed: false,
      reason: 'unavailable',
    });

    const processed = makeProcessed();
    processed.chatRequest.code_execution = true;
    await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-1' }));

    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    const continuation = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(continuation.messages.find((message) => message.role === 'tool')?.content).toContain(
      'account setting is temporarily unavailable',
    );
  });

  it('retries one empty Free model continuation after code ran without executing the code twice', async () => {
    const toolCall = sseStreamFrom([
      chunk({
        tool_calls: [
          {
            index: 0,
            id: 'call_free_code',
            function: {
              name: 'execute_code',
              arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
            },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCall)
      .mockResolvedValueOnce(sseStreamFrom([chunk({}, 'stop')]))
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Actual stdout: 42' }), chunk({}, 'stop')]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output).toContain('Actual stdout: 42');
    expect(output).not.toContain('x_stream_error');
  });

  it('retries a reasoning-only Free continuation after a tool result without repeating the tool', async () => {
    const toolCall = sseStreamFrom([
      chunk({
        tool_calls: [
          {
            index: 0,
            id: 'call_free_reasoning',
            function: {
              name: 'execute_code',
              arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
            },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCall)
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ content: '<thinking>Working through the result.</thinking>' }, 'stop'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Actual stdout: 42' }), chunk({}, 'stop')]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output).toContain('Actual stdout: 42');
    expect(output).not.toContain('x_stream_error');
  });

  it('retries a whitespace-only Free continuation without repeating the completed tool', async () => {
    const toolCall = sseStreamFrom([
      chunk({
        tool_calls: [
          {
            index: 0,
            id: 'call_free_whitespace',
            function: {
              name: 'execute_code',
              arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
            },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream
      .mockResolvedValueOnce(toolCall)
      .mockResolvedValueOnce(sseStreamFrom([chunk({ content: '  \n  ' }, 'stop')]))
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Actual stdout: 42' }), chunk({}, 'stop')]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(runCode).toHaveBeenCalledOnce();
    expect(output).toContain('Actual stdout: 42');
    expect(output).not.toContain('x_stream_error');
  });

  it('expands one output-limited Free continuation after code ran without rerunning code', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_free_length',
                function: {
                  name: 'execute_code',
                  arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(sseStreamFrom([chunk({ reasoning: 'Checking stdout.' }, 'length')]))
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Actual stdout: 42' }), chunk({}, 'stop')]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(runCode).toHaveBeenCalledTimes(1);
    const firstContinuation = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string }>;
      max_tokens: number;
    };
    const retriedContinuation = mockBuildToolLoopStream.mock.calls[2]?.[2] as {
      messages: Array<{ role: string }>;
      max_tokens: number;
    };
    expect(retriedContinuation.max_tokens).toBe(firstContinuation.max_tokens * 2);
    expect(retriedContinuation.messages).toEqual(firstContinuation.messages);
    expect(retriedContinuation.messages.filter((message) => message.role === 'tool')).toHaveLength(
      1,
    );
    expect(output).toContain('Actual stdout: 42');
    expect(output).not.toContain('Checking stdout.');
    expect(output).not.toContain('x_stream_error');
  });

  it('honors an explicit Free output cap after a completed tool', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_free_capped',
                function: {
                  name: 'execute_code',
                  arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(sseStreamFrom([chunk({ reasoning: 'Checking stdout.' }, 'length')]));
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;
    processed.chatRequest.max_tokens = 1000;

    await drain(runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }));

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(runCode).toHaveBeenCalledTimes(1);
  });

  it('stops after one larger-budget Free continuation when it still has no answer', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_free_bounded',
                function: {
                  name: 'execute_code',
                  arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(sseStreamFrom([chunk({ reasoning: 'First attempt.' }, 'length')]))
      .mockResolvedValueOnce(sseStreamFrom([chunk({ reasoning: 'Second attempt.' }, 'length')]));
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output).not.toContain('First attempt.');
  });

  it.each([
    ['an overload', { status: 529 }, 3],
    ['a short rate limit', { status: 429, retryAfterSeconds: 1 }, 3],
    ['a rate limit longer than the step can wait', { status: 429, retryAfterSeconds: 120 }, 2],
    ['a refused request', { status: 400 }, 2],
  ])('on a paid turn, after a tool ran, %s', async (_label, failure, calls) => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_paid_busy',
                function: {
                  name: 'execute_code',
                  arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockRejectedValueOnce(Object.assign(new Error('busy'), failure))
      .mockResolvedValueOnce(sseStreamFrom([chunk({ content: 'Actual stdout: 42' }, 'stop')]));
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.chatRequest.code_execution = true;
    const next = vi.fn(() => null);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        failover: { next },
      }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(calls);
    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output.includes('Actual stdout: 42')).toBe(calls === 3);
    expect(output.includes('x_stream_error')).toBe(calls !== 3);
  });

  it('releases a Free post-tool reasoning prelude when the same stream produces an answer', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_free_reasoning_answer',
                function: {
                  name: 'execute_code',
                  arguments: JSON.stringify({ language: 'python', code: 'print(7 * 6)' }),
                },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ content: '<thinking>Checking stdout.</thinking>' }),
          chunk({ content: 'Actual stdout: 42' }, 'stop'),
        ]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '42\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output).toContain('Actual stdout: 42');
    expect(output).not.toContain('x_stream_error');
  });

  it('adapts a Free model textual code call through the normal sandbox path without showing markup', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({ content: '<tool_call>execute_code <arg_key>code</arg_key>' }),
          chunk({ content: " <arg_value>print('CANCEL_RECOVERY_OK')</arg_value>" }),
          chunk(
            { content: ' <arg_key>language</arg_key> <arg_value>python</arg_value> </tool_call>' },
            'stop',
          ),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'CANCEL_RECOVERY_OK' }), chunk({}, 'stop')]),
      );
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: 'CANCEL_RECOVERY_OK\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
    expect(runCode).toHaveBeenCalledExactlyOnceWith({
      language: 'python',
      code: "print('CANCEL_RECOVERY_OK')",
      signal: expect.any(AbortSignal),
    });
    expect(output).toContain('CANCEL_RECOVERY_OK');
    expect(output).not.toContain('<tool_call>');
    expect(output).not.toContain('x_stream_error');
  });

  it('refuses a malformed Free model textual code call without executing or showing markup', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({ content: '<tool_call>execute_code <arg_key>code</arg_key>' }),
        chunk({ content: ' <arg_value>print(42)</arg_value> </tool_call>' }, 'stop'),
      ]),
    );
    const runCode = vi.fn();
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.freeLane = {} as NonNullable<ProcessedRequest['freeLane']>;
    processed.chatRequest.code_execution = true;

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(1);
    expect(runCode).not.toHaveBeenCalled();
    expect(output).toContain('code_execution_not_performed');
    expect(output).not.toContain('<tool_call>');
  });

  it('fail-closes a model-emitted execute_code when the cut-over flag is OFF (gate-bypass guard)', async () => {
    vi.stubEnv('AGI_E2B_EXECUTION', '');

    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'print(1)' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([chunk({ content: 'ok' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const runCode = vi.fn().mockResolvedValue({ ok: true, output: 'should-not-run' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } as E2BExecutor);

    await drain(runToolLoop(makeProcessed(), { userId: SANDBOX_OWNER, approvalMode: 'auto' }));

    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    expect(runCode).not.toHaveBeenCalled();
    const secondCallRequest = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const toolResultMessage = secondCallRequest.messages.find((m) => m.role === 'tool');
    expect(toolResultMessage?.content).toContain('not available');
  });

  it('re-fits every Free provider turn against cumulative observed usage', async () => {
    const processed = makeProcessed();
    processed.provider = 'qwen';
    processed.chatRequest.model = FREE_QWEN_MODEL;
    processed.llmRequest.model = FREE_QWEN_MODEL;
    processed.llmRequest.max_tokens = 8_192;
    processed.maxTokens = 8_192;
    // Room for the first step's observed usage and about half its output cap
    // again, priced on the model the fixture picked, so the second step is
    // re-fitted below the first whatever that model costs.
    const reservedMicrousd = chargeMicrousdForProviderCost(
      LLMCostCalculator.calculateCostMicrousd('qwen', FREE_QWEN_MODEL, {
        promptTokens: 10_000,
        completionTokens: 9_000 + 4_096,
        totalTokens: 10_000 + 9_000 + 4_096,
      }),
    );
    processed.freeTrial = {
      kind: 'free_trial',
      userId: 'free-user',
      requestId: 'free-loop',
      reservedMicrousd,
    };

    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(async (input) => {
      if (input.step === 1) {
        return {
          lines: [],
          finishReason: 'tool_calls',
          pendingToolCalls: [{ id: 'call_1', qualifiedName: 'execute_code', args: {} }],
          textContent: '',
          publicTextTail: '',
          generatedFileRefs: [],
          thinkingBlocks: [],
          canonicalText: '',
          usage: {
            providerCalls: 1,
            inputTokens: 10_000,
            outputTokens: 9_000,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            cacheWrite1hTokens: 0,
            reasoningTokens: 0,
          },
        };
      }
      return {
        lines: [],
        finishReason: 'stop',
        pendingToolCalls: [],
        textContent: 'done',
        publicTextTail: '',
        generatedFileRefs: [],
        thinkingBlocks: [],
        canonicalText: 'done',
        usage: {
          providerCalls: 1,
          inputTokens: 100,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cacheWrite1hTokens: 0,
          reasoningTokens: 0,
        },
      };
    });

    await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(providerExecutor).toHaveBeenCalledTimes(2);
    const firstMax = providerExecutor.mock.calls[0]?.[0].request.max_tokens;
    const secondMax = providerExecutor.mock.calls[1]?.[0].request.max_tokens;
    expect(secondMax).toBeLessThan(firstMax ?? 0);
  });

  function exhaustingFreeTurn(heldAtCap: boolean) {
    const processed = makeProcessed();
    processed.chatRequest.model = BILLED_OPENAI_MODEL;
    processed.llmRequest.model = BILLED_OPENAI_MODEL;
    processed.llmRequest.max_tokens = FREE_TURN_MAX_TOKENS;
    processed.maxTokens = FREE_TURN_MAX_TOKENS;
    const outputPerMillion = listCanonicalModels().find(
      (model) => model.id === BILLED_OPENAI_MODEL,
    )?.outputCost;
    if (!outputPerMillion) throw new Error('Billed tool-loop fixture has no output price');
    const reservedMicrousd = Math.floor((FREE_TURN_MAX_TOKENS * outputPerMillion) / 2);
    processed.freeTrial = {
      kind: 'free_trial',
      userId: 'free-user',
      requestId: 'free-exhausted',
      reservedMicrousd,
      ...(heldAtCap ? { heldAtCap: true as const } : {}),
    };

    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(async (input) => ({
      lines: [],
      finishReason: 'tool_calls',
      pendingToolCalls: [{ id: 'call_1', qualifiedName: 'execute_code', args: {} }],
      textContent: '',
      publicTextTail: '',
      generatedFileRefs: [],
      thinkingBlocks: [],
      canonicalText: '',
      usage: {
        providerCalls: 1,
        inputTokens: 100,
        outputTokens: input.request.max_tokens,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
        reasoningTokens: 0,
      },
    }));
    return { processed, providerExecutor, reservedMicrousd };
  }

  it('stops a Free tool loop before a provider turn that cannot fit, with the account reset time', async () => {
    const resetAt = new Date(Date.now() + 3 * 3_600_000).toISOString();
    mockFreeTrialResetAt.mockResolvedValueOnce(resetAt);
    const { processed, providerExecutor, reservedMicrousd } = exhaustingFreeTurn(false);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(providerExecutor).toHaveBeenCalledOnce();
    expect(output).toContain('free_trial_token_budget_reached');
    expect(mockFreeTrialResetAt).toHaveBeenCalledWith('free-user');
    expect(output).toMatch(/"retryAfterSeconds":\d+/);
    expect(output).not.toMatch(/microusd|reservedMicrousd/i);
    expect(output).not.toContain(String(reservedMicrousd));
    expect(output).toContain('data: [DONE]');
  });

  it('gives no retry time when the hold that ran out was cut to the per-hold cap', async () => {
    mockFreeTrialResetAt.mockResolvedValue(new Date(Date.now() + 3 * 3_600_000).toISOString());
    const { processed, providerExecutor } = exhaustingFreeTurn(true);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(providerExecutor).toHaveBeenCalledOnce();
    expect(output).toContain('free_trial_token_budget_reached');
    expect(mockFreeTrialResetAt).not.toHaveBeenCalled();
    expect(output).not.toContain('retryAfterSeconds');
    expect(output).toContain('data: [DONE]');
  });

  it('asks for every paid provider operation admission does not cover before egress and extends later steps', async () => {
    const order: string[] = [];
    const processed = makeProcessed();
    processed.provider = 'openai';
    processed.chatRequest.model = PAID_OPENAI_MODEL;
    processed.llmRequest.model = PAID_OPENAI_MODEL;
    processed.subscriptionTier = 'premium';
    processed.managedUsage = {
      db: {} as never,
      userId: 'user-1',
      idempotencyKey: 'managed-paid-turn-1',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-paid-1',
      estimatedCostCents: 7,
      estimatedCostMicrousd: 1,
    };
    mockReserveManagedUsageProviderStep.mockImplementation(async (input) => {
      const operationKey = input.operationKey as string;
      order.push(`reserve:${operationKey}`);
      const estimatedCostCents = operationKey === 'provider:1' ? 7 : 12;
      input.reservation.estimatedCostCents = estimatedCostCents;
      return {
        operationResult: operationKey === 'provider:1' ? 'covered' : 'extended',
        estimatedCostCents,
        availableMicrousd: 1_000_000,
      };
    });
    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(async ({ step }) => {
      order.push(`provider:${step}`);
      return {
        lines: [],
        finishReason: step === 1 ? 'tool_calls' : 'stop',
        pendingToolCalls:
          step === 1 ? [{ id: 'call_paid', qualifiedName: 'execute_code', args: {} }] : [],
        textContent: step === 1 ? '' : 'done',
        publicTextTail: '',
        generatedFileRefs: [],
        thinkingBlocks: [],
        canonicalText: step === 1 ? '' : 'done',
        usage: {
          providerCalls: 1,
          inputTokens: 10,
          outputTokens: 5,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cacheWrite1hTokens: 0,
          reasoningTokens: 0,
        },
      };
    });

    await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(order).toEqual(['reserve:provider:1', 'provider:1', 'reserve:provider:2', 'provider:2']);
    expect(processed.managedUsage.estimatedCostCents).toBe(12);
  });

  function paidProcessed(): ProcessedRequest {
    const processed = makeProcessed();
    processed.provider = 'openai';
    processed.chatRequest.model = PAID_OPENAI_MODEL;
    processed.llmRequest.model = PAID_OPENAI_MODEL;
    processed.subscriptionTier = 'premium';
    processed.managedUsage = {
      db: {} as never,
      userId: 'user-1',
      idempotencyKey: 'managed-paid-turn-limit',
      requestHash: 'b'.repeat(64),
      leaseToken: 'lease-paid-limit',
      estimatedCostCents: 7,
      estimatedCostMicrousd: 1,
    };
    return processed;
  }

  function windowRefusal(): ManagedUsageRequestError {
    const refusal = new ManagedUsageRequestError(
      'You have used your rolling 5-hour capacity.',
      429,
      'rolling_five_hour_limit_reached',
    );
    refusal.limitContext = { resetsAt: '2026-11-28T22:00:00.000Z', alternativeModel: null };
    return refusal;
  }

  const firstStepWithTool: ToolLoopProviderExecutor = async () => ({
    lines: [
      {
        line: chunk({ content: 'Here is the first part.' }),
        publicTextDelta: 'Here is the first part.',
      },
    ],
    finishReason: 'tool_calls',
    pendingToolCalls: [{ id: 'call_limit', qualifiedName: 'execute_code', args: {} }],
    textContent: 'Here is the first part.',
    publicTextTail: 'Here is the first part.',
    generatedFileRefs: [],
    thinkingBlocks: [],
    canonicalText: 'Here is the first part.',
    usage: {
      providerCalls: 1,
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    },
  });

  it('stops a paid turn at a plan limit between steps with the work kept, the reset and no error', async () => {
    mockReserveManagedUsageProviderStep.mockImplementation(async (input) => {
      if (input.operationKey === 'provider:2') throw windowRefusal();
      return { operationResult: 'covered', availableMicrousd: 1_000_000 };
    });

    const output = await drain(
      runToolLoop(paidProcessed(), {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor: vi.fn<ToolLoopProviderExecutor>(firstStepWithTool),
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(output).toContain('Here is the first part.');
    expect(output).toContain('"x_usage_limit":{"code":"rolling_five_hour_limit_reached"');
    expect(output).toContain('"resets_at":"2026-11-28T22:00:00.000Z"');
    expect(output).toContain('"finish_reason":"usage_limit"');
    expect(agentEvents(output).some((event) => event.event.type === 'error')).toBe(false);
  });

  it('still refuses with the limit error when the first step is refused and nothing was done', async () => {
    mockReserveManagedUsageProviderStep.mockRejectedValue(windowRefusal());
    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(firstStepWithTool);

    const output = await drain(
      runToolLoop(paidProcessed(), {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor: vi.fn().mockResolvedValue({ content: 'ok', isError: false }),
      }),
    );

    expect(providerExecutor).not.toHaveBeenCalled();
    expect(output).not.toContain('x_usage_limit');
    expect(
      agentEvents(output).some(
        (event) =>
          event.event.type === 'error' && event.event.code === 'rolling_five_hour_limit_reached',
      ),
    ).toBe(true);
  });

  it('uses the stable global provider operation key on a durable continuation', async () => {
    const processed = makeProcessed();
    processed.subscriptionTier = 'premium';
    processed.managedUsage = {
      db: {} as never,
      userId: 'user-1',
      idempotencyKey: 'managed-paid-turn-2',
      requestHash: 'b'.repeat(64),
      leaseToken: 'lease-paid-2',
      estimatedCostCents: 7,
    };
    mockReserveManagedUsageProviderStep.mockResolvedValue({
      operationResult: 'covered',
      availableMicrousd: 1_000_000,
    });

    await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        initialCompletedSteps: 2,
        providerExecutor: vi.fn().mockResolvedValue({
          lines: [],
          finishReason: 'stop',
          pendingToolCalls: [],
          textContent: 'done',
          publicTextTail: '',
          generatedFileRefs: [],
          thinkingBlocks: [],
          canonicalText: 'done',
          usage: {
            providerCalls: 1,
            inputTokens: 10,
            outputTokens: 5,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            cacheWrite1hTokens: 0,
            reasoningTokens: 0,
          },
        }),
      }),
    );

    expect(mockReserveManagedUsageProviderStep).toHaveBeenCalledWith(
      expect.objectContaining({ operationKey: 'provider:3' }),
    );
  });

  it('fails closed with an explicit error when no E2B executor is available (no key configured)', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: '1/0' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([
      chunk({ content: 'Execution is unavailable.' }),
      chunk({}, 'stop'),
    ]);

    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);
    mockGetE2BExecutor.mockResolvedValue(null);

    const processed = makeProcessed();
    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );

    expect(output).toContain('"status":"failed"');
    expect(output).toContain('Code execution is unavailable');

    const secondCallRequest = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const toolResultMessage = secondCallRequest.messages.find((m) => m.role === 'tool');
    expect(toolResultMessage?.content).toContain('Code execution is unavailable');
  });

  it('pauses (not kills) the conversation-scoped sandbox at turn end instead of disposing it', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          { index: 0, function: { arguments: JSON.stringify({ language: 'python', code: '1' }) } },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([chunk({ content: 'Done.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const dispose = vi.fn().mockResolvedValue(undefined);
    const executor: E2BExecutor = {
      runCode: vi.fn().mockResolvedValue({ ok: true, output: '1' }),
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose,
    };
    mockGetE2BExecutor.mockResolvedValue(executor);

    const processed = makeProcessed('conv-123');
    const turnStartedMs = Date.now();
    await drain(runToolLoop(processed, { approvalMode: 'auto', userId: 'user-123' }));
    const turnEndedMs = Date.now();

    expect(mockGetE2BExecutor).toHaveBeenCalledTimes(1);
    expect(mockGetE2BExecutor).toHaveBeenCalledWith(
      {
        tenantId: 'managed-cloud',
        userId: 'user-123',
        conversationId: 'conv-123',
        releaseByMs: expect.any(Number),
      },
      expect.any(Function),
    );
    const { releaseByMs } = mockGetE2BExecutor.mock.calls[0]![0] as { releaseByMs: number };
    const turnRelease = CHAT_TOOL_LOOP_BUDGET_MS + FUNCTION_TEARDOWN_RESERVE_MS;
    expect(releaseByMs).toBeGreaterThanOrEqual(turnStartedMs + turnRelease);
    expect(releaseByMs).toBeLessThanOrEqual(turnEndedMs + turnRelease);
    expect(mockPauseE2BSession).toHaveBeenCalledWith({
      tenantId: 'managed-cloud',
      userId: 'user-123',
      conversationId: 'conv-123',
      releaseByMs,
    });
    expect(dispose).not.toHaveBeenCalled();
  });

  it('never touches E2B when no execution tool is invoked in the turn', async () => {
    const step1 = sseStreamFrom([chunk({ content: 'Hi there.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1);

    const processed = makeProcessed('conv-789');
    await drain(runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }));

    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    expect(mockPauseE2BSession).not.toHaveBeenCalled();
  });

  it('streams durable, display-safe work phases for AGI Work without exposing reasoning', async () => {
    const step1 = sseStreamFrom([chunk({ content: 'Final answer.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1);

    const processed = makeProcessed('conv-work');
    processed.chatRequest.work_mode = 'agiwork';

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );
    const progress = agentEvents(output)
      .map((entry) => entry.event)
      .filter((event) => event.type === 'progress-update');

    expect(progress).toEqual([
      {
        type: 'progress-update',
        progressId: 'provider-step:1',
        summary: 'Planning the work',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: expect.stringMatching(/^narration:/),
        summary: 'Final answer.',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: 'provider-step:1',
        summary: 'Prepared the response',
        status: 'completed',
      },
    ]);
    expect(JSON.stringify(progress)).not.toContain('run print(1+1)');
    expect(output).toContain('Final answer.');
  });

  it('adds a separate safe work phase after tool results in a multi-step AGI Work run', async () => {
    const toolStep = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: '2+2' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const answerStep = sseStreamFrom([chunk({ content: 'Four.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(toolStep).mockResolvedValueOnce(answerStep);

    const processed = makeProcessed('conv-work');
    processed.chatRequest.work_mode = 'agiwork';
    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        toolExecutor: vi.fn().mockResolvedValue({ content: '4', isError: false }),
      }),
    );

    expect(
      agentEvents(output)
        .map((entry) => entry.event)
        .filter((event) => event.type === 'progress-update'),
    ).toEqual([
      {
        type: 'progress-update',
        progressId: 'provider-step:1',
        summary: 'Planning the work',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: 'tool-draft:1',
        summary: 'Running code',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: 'provider-step:1',
        summary: 'Selected 1 next action',
        status: 'completed',
      },
      {
        type: 'progress-update',
        progressId: 'provider-step:2',
        summary: 'Reviewing results and choosing next steps',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: expect.stringMatching(/^narration:/),
        summary: 'Four.',
        status: 'running',
      },
      {
        type: 'progress-update',
        progressId: 'provider-step:2',
        summary: 'Prepared the response',
        status: 'completed',
      },
    ]);
  });

  it('closes the visible AGI Work phase when a provider step fails', async () => {
    mockBuildToolLoopStream.mockRejectedValueOnce(new Error('provider unavailable'));
    const processed = makeProcessed('conv-work');
    processed.chatRequest.work_mode = 'agiwork';

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }),
    );
    const progress = agentEvents(output)
      .map((entry) => entry.event)
      .filter((event) => event.type === 'progress-update');

    expect(progress.at(-1)).toEqual({
      type: 'progress-update',
      progressId: 'provider-step:1',
      summary: 'Could not complete this step',
      status: 'failed',
    });
  });

  it('stops AGI Work cleanly before another provider call when its time budget is exhausted', async () => {
    const processed = makeProcessed();
    processed.chatRequest.work_mode = 'agiwork';
    const now = vi
      .fn()
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(4 * 60_000);

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto', now }),
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(output).toContain('agent_time_budget_reached');
    expect(output).toContain('Continue in the conversation to resume from the visible results.');
    expect(output).toContain('"retryable":true');
    expect(output).toContain('data: [DONE]');

    const activity = agentEvents(output);
    expect(activity.map((entry) => entry.event.type)).toEqual([
      'task-state-changed',
      'task-state-changed',
      'lifecycle',
      'error',
      'task-state-changed',
      'stop',
    ]);
    expect(activity[3]?.event).toMatchObject({
      type: 'error',
      code: 'agent_time_budget_reached',
      retryable: true,
    });
    expect(activity[4]?.event).toMatchObject({
      type: 'task-state-changed',
      previousState: 'running',
      state: 'timed_out',
    });
    expect(activity[5]?.event).toEqual({ type: 'stop', reason: 'error' });
  });

  it('checkpoints AGI Work at the invocation budget without failing or closing the workflow stream', async () => {
    const processed = makeProcessed();
    processed.chatRequest.work_mode = 'agiwork';
    const now = vi
      .fn()
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(4 * 60_000);
    const onInvocationCheckpoint = vi.fn().mockResolvedValue(undefined);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        now,
        onInvocationCheckpoint,
      }),
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(onInvocationCheckpoint).toHaveBeenCalledWith({
      sessionId: 'req-1',
      turnId: 'req-1',
      nextEventSequence: 3,
      completedSteps: 0,
      messages: [{ role: 'user', content: 'run print(1+1)' }],
      toolSchemaState: { loadedQualifiedNames: [] },
      turnTrust: { untrusted: false, shownUrls: [] },
    });
    expect(output).not.toContain('agent_time_budget_reached');
    expect(output).not.toContain('data: [DONE]');
    expect(agentEvents(output).map((entry) => entry.event.type)).toEqual([
      'task-state-changed',
      'task-state-changed',
      'lifecycle',
    ]);
  });

  function stepBudgetFixture(): { processed: ProcessedRequest; runCode: ReturnType<typeof vi.fn> } {
    const toolStep = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'print(1+1)' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream.mockResolvedValue(toolStep);
    const runCode = vi.fn().mockResolvedValue({ ok: true, output: '2\n' });
    mockGetE2BExecutor.mockResolvedValue({
      runCode,
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    } satisfies E2BExecutor);
    const processed = makeProcessed();
    processed.chatRequest.code_execution = true;
    return { processed, runCode };
  }

  it('checkpoints the run when the cumulative step budget is spent instead of killing it', async () => {
    const { processed, runCode } = stepBudgetFixture();
    const onStepBudgetCheckpoint = vi.fn().mockResolvedValue(undefined);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        maxSteps: 1,
        onStepBudgetCheckpoint,
      }),
    );

    expect(runCode).toHaveBeenCalledTimes(1);
    expect(onStepBudgetCheckpoint).toHaveBeenCalledTimes(1);
    const checkpoint = onStepBudgetCheckpoint.mock.calls[0]?.[0] as {
      sessionId: string;
      turnId: string;
      completedSteps: number;
      stepBudget: number;
      messages: Array<{ role: string; tool_call_id?: string }>;
      events: AgentEventEnvelope[];
    };
    expect(checkpoint.sessionId).toBe('req-1');
    expect(checkpoint.turnId).toBe('req-1');
    expect(checkpoint.completedSteps).toBe(1);
    expect(checkpoint.stepBudget).toBe(1);
    // The whole thread the run would otherwise have thrown away.
    expect(checkpoint.messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
    ]);
    expect(checkpoint.messages[2]?.tool_call_id).toBe('call_1');
    expect(checkpoint.events.map((entry) => entry.event.type)).toEqual([
      'progress-update',
      'task-state-changed',
      'lifecycle',
    ]);

    // Paused, not failed: no error event and no terminal stop.
    expect(output).not.toContain('max_agent_steps_reached');
    const types = agentEvents(output).map((entry) => entry.event.type);
    expect(types).not.toContain('error');
    expect(types).not.toContain('stop');
    expect(types.slice(-3)).toEqual(['progress-update', 'task-state-changed', 'lifecycle']);
    const activity = agentEvents(output);
    expect(activity[activity.length - 2]?.event).toMatchObject({
      type: 'task-state-changed',
      previousState: 'running',
      state: 'awaiting_input',
    });
    expect(activity[activity.length - 1]?.event).toEqual({ type: 'lifecycle', phase: 'paused' });
    expect(output).toContain('Paused at the 1-step execution limit');
    expect(output).toContain('data: [DONE]');
  });

  it('refuses to pause again when a resume carried the spent steps without raising the budget', async () => {
    const { processed } = stepBudgetFixture();
    const onStepBudgetCheckpoint = vi.fn().mockResolvedValue(undefined);

    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        maxSteps: 1,
        initialCompletedSteps: 1,
        onStepBudgetCheckpoint,
      }),
    );

    // A second checkpoint would hand the caller the same dead resume forever.
    expect(onStepBudgetCheckpoint).not.toHaveBeenCalled();
    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(output).toContain('max_agent_steps_reached');
    expect(output).toContain('"retryable":false');
    const activity = agentEvents(output);
    expect(activity[activity.length - 1]?.event).toEqual({ type: 'stop', reason: 'error' });
  });

  it('still fails terminally at the step limit when the caller cannot store a checkpoint', async () => {
    const { processed } = stepBudgetFixture();

    const output = await drain(
      runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto', maxSteps: 1 }),
    );

    expect(output).toContain('max_agent_steps_reached');
    expect(output).toContain('Agent stopped after reaching the 1-step execution limit.');
    const activity = agentEvents(output);
    expect(activity[activity.length - 1]?.event).toEqual({ type: 'stop', reason: 'error' });
  });

  it('makes the last step of a chat turn an answer step instead of stopping at the limit', async () => {
    const { processed, runCode } = stepBudgetFixture();
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              { index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } },
            ],
          }),
          chunk({
            tool_calls: [
              {
                index: 0,
                function: { arguments: JSON.stringify({ language: 'python', code: 'print(1+1)' }) },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'The workbook is ready.' }), chunk({}, 'stop')]),
      );

    // Web chat always passes a caller-tool checkpoint; only a caller-tool run keeps its last step.
    // The owner scope is required: getE2BExecutor refuses a call with no owner (WEB-E2B-UNSCOPED-COMPUTE-01).
    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        maxSteps: 2,
        onCallerToolCheckpoint: vi.fn().mockResolvedValue(undefined),
      }),
    );

    expect(runCode).toHaveBeenCalledTimes(1);
    expect(output).toContain('The workbook is ready.');
    expect(output).not.toContain('max_agent_steps_reached');
    const first = mockBuildToolLoopStream.mock.calls[0]?.[2] as { tool_choice?: unknown };
    const last = mockBuildToolLoopStream.mock.calls[1]?.[2] as {
      tool_choice?: unknown;
      tools?: unknown[];
      messages: Array<{ content?: unknown }>;
    };
    expect(first.tool_choice).not.toBe('none');
    expect(last.tool_choice).toBe('none');
    expect(last.tools?.length).toBeGreaterThan(0);
    expect(String(last.messages.at(-1)?.content)).toContain('This is the last step of this reply');
  });

  it('delegates provider and tool operations through replay-aware executors', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'print(1+1)' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([chunk({ content: 'Cached answer.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(async (input) => input.execute());
    const toolExecutor = vi.fn().mockResolvedValue({
      content: '2\n',
      isError: false,
    });

    const output = await drain(
      runToolLoop(makeProcessed(), {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        toolExecutor,
      }),
    );

    expect(providerExecutor).toHaveBeenCalledTimes(2);
    expect(providerExecutor.mock.calls.map((call) => call[0].operationKey)).toEqual([
      'provider:1',
      'provider:2',
    ]);
    expect(toolExecutor).toHaveBeenCalledWith(
      expect.objectContaining({
        operationKey: 'tool:call_1',
        retrySafety: 'unsafe',
        toolCall: expect.objectContaining({ id: 'call_1', qualifiedName: 'execute_code' }),
      }),
    );
    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    expect(output).toContain('Cached answer.');
  });

  it('propagates workflow control errors instead of converting them into a terminal chat error', async () => {
    const controlError = new Error('durable provider receipt is still leased');
    const providerExecutor = vi.fn().mockRejectedValue(controlError);

    await expect(
      drain(
        runToolLoop(makeProcessed(), {
          userId: SANDBOX_OWNER,
          approvalMode: 'auto',
          providerExecutor,
          shouldPropagateExecutionError: (error) => error === controlError,
        }),
      ),
    ).rejects.toBe(controlError);
  });

  it.each([
    { name: 'read_file', args: { path: 'report.txt' } },
    { name: 'execute_code', args: { language: 'python', code: 'print(1)' } },
  ])('propagates durable $name executor errors unchanged', async ({ name, args }) => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          tool_calls: [
            { index: 0, id: 'control-tool', function: { name, arguments: JSON.stringify(args) } },
          ],
        }),
        chunk({}, 'tool_calls'),
      ]),
    );
    const controlError = new Error('durable tool receipt is leased');
    const toolExecutor = vi.fn().mockRejectedValue(controlError);
    await expect(
      drain(
        runToolLoop(makeProcessed(), {
          userId: SANDBOX_OWNER,
          approvalMode: 'auto',
          toolExecutor,
          shouldPropagateExecutionError: (error) => error === controlError,
        }),
      ),
    ).rejects.toBe(controlError);
    expect(toolExecutor).toHaveBeenCalledOnce();
    expect(mockBuildToolLoopStream).toHaveBeenCalledOnce();
    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
  });

  it('propagates durable planning errors without starting the execution turn', async () => {
    const processed = makeProcessed();
    processed.chatRequest.work_mode = 'agiwork';
    processed.chatRequest.agi_work_goal = { goal: 'Prepare the report' };
    const controlError = new Error('planning receipt is leased');
    const providerExecutor = vi.fn().mockRejectedValue(controlError);
    await expect(
      drain(
        runToolLoop(processed, {
          userId: SANDBOX_OWNER,
          approvalMode: 'auto',
          providerExecutor,
          shouldPropagateExecutionError: (error) => error === controlError,
        }),
      ),
    ).rejects.toBe(controlError);
    expect(providerExecutor).toHaveBeenCalledOnce();
    expect(providerExecutor.mock.calls[0]?.[0].step).toBe(0);
    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
  });

  it('continues after an ordinary planning failure', async () => {
    const processed = makeProcessed();
    processed.chatRequest.work_mode = 'agiwork';
    processed.chatRequest.agi_work_goal = { goal: 'Prepare the report' };
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'Report ready.' }), chunk({}, 'stop')]),
    );
    const providerExecutor = vi.fn<ToolLoopProviderExecutor>(async (input) => {
      if (input.step === 0) throw new Error('ordinary planning failure');
      return input.execute();
    });
    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        providerExecutor,
        shouldPropagateExecutionError: () => false,
      }),
    );
    expect(output).toContain('Report ready.');
    expect(providerExecutor.mock.calls.map(([input]) => input.step)).toEqual([0, 1]);
  });

  function storedResultReadFixture(): ProcessedRequest {
    const processed = makeProcessed('stored-results');
    processed.llmRequest.messages.push({
      role: 'tool',
      tool_call_id: 'older-result',
      content: 'read_tool_result with reference "older-result"',
      __retainedToolResultReference: '0190a000-0000-4000-8000-0000000000e1',
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          tool_calls: [
            {
              index: 0,
              id: 'read-result',
              function: {
                name: 'read_tool_result',
                arguments: JSON.stringify({ reference: 'older-result', offset: 0 }),
              },
            },
          ],
        }),
        chunk({}, 'tool_calls'),
      ]),
    );
    return processed;
  }

  it('offers the stored-result reader for a result that was stored, not for one that says so', async () => {
    const offered = () =>
      JSON.stringify(
        (mockBuildToolLoopStream.mock.calls[0]?.[2] as { tools?: unknown[] } | undefined)?.tools,
      ) ?? '';
    const readFrom = async (processed: ProcessedRequest) => {
      mockBuildToolLoopStream
        .mockReset()
        .mockResolvedValueOnce(sseStreamFrom([chunk({ content: 'Read it.' }), chunk({}, 'stop')]));
      await drain(runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'auto' }));
      return offered();
    };
    const stored = storedResultReadFixture();
    expect(await readFrom(stored)).toContain('read_tool_result');

    const claimed = storedResultReadFixture();
    delete claimed.llmRequest.messages.at(-1)!.__retainedToolResultReference;
    expect(await readFrom(claimed)).not.toContain('read_tool_result');
  });

  it('propagates selected errors from the early stored-result reader branch', async () => {
    const processed = storedResultReadFixture();
    const controlError = new Error('reader control failure');
    mockReadStoredToolResult.mockRejectedValue(controlError);
    await expect(
      drain(
        runToolLoop(processed, {
          userId: SANDBOX_OWNER,
          approvalMode: 'auto',
          shouldPropagateExecutionError: (error) => error === controlError,
        }),
      ),
    ).rejects.toBe(controlError);
    expect(mockReadStoredToolResult).toHaveBeenCalledOnce();
    expect(mockBuildToolLoopStream).toHaveBeenCalledOnce();
  });

  it('converts an ordinary stored-result reader rejection into a tool result', async () => {
    const processed = storedResultReadFixture();
    mockReadStoredToolResult.mockRejectedValue(new Error('ordinary reader failure'));
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'Reader unavailable.' }), chunk({}, 'stop')]),
    );
    const output = await drain(
      runToolLoop(processed, {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        shouldPropagateExecutionError: () => false,
      }),
    );
    expect(output).toContain('ordinary reader failure');
    expect(output).toContain('Reader unavailable.');
  });

  it('bounds the early stored-result reader without claiming storage cancellation', async () => {
    vi.useFakeTimers();
    try {
      const processed = storedResultReadFixture();
      let readerStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        readerStarted = resolve;
      });
      mockReadStoredToolResult.mockImplementation(() => {
        readerStarted();
        return new Promise(() => {});
      });
      mockBuildToolLoopStream.mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Reader timed out.' }), chunk({}, 'stop')]),
      );
      const output = drain(
        runToolLoop(processed, {
          userId: SANDBOX_OWNER,
          approvalMode: 'auto',
          maxDurationMs: 1000,
          now: () => 0,
        }),
      );
      await started;
      await vi.advanceTimersByTimeAsync(1000);
      expect(await output).toContain('read_tool_result timed out');
      expect(mockReadStoredToolResult).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('honors durable cancellation before provider or tool side effects', async () => {
    const isCancellationRequested = vi.fn().mockResolvedValue(true);

    const output = await drain(
      runToolLoop(makeProcessed(), {
        userId: SANDBOX_OWNER,
        approvalMode: 'auto',
        isCancellationRequested,
      }),
    );

    expect(isCancellationRequested).toHaveBeenCalledOnce();
    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
    expect(output).toContain('data: [DONE]');
    expect(agentEvents(output).map((entry) => entry.event)).toEqual([
      expect.objectContaining({ type: 'task-state-changed', state: 'queued' }),
      expect.objectContaining({ type: 'task-state-changed', state: 'running' }),
      { type: 'lifecycle', phase: 'started' },
      expect.objectContaining({ type: 'task-state-changed', state: 'cancelled' }),
      { type: 'stop', reason: 'cancelled' },
    ]);
  });

  it('pauses the sandbox even when the loop exits via the manual-approval `return` path', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          { index: 0, function: { arguments: JSON.stringify({ language: 'python', code: '1' }) } },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1);

    const processed = makeProcessed('conv-manual');
    await expect(
      drain(runToolLoop(processed, { userId: SANDBOX_OWNER, approvalMode: 'manual' })),
    ).resolves.toContain('x_tool_approval_request');
    expect(mockPauseE2BSession).not.toHaveBeenCalled();
  });

  it('persists runCode chart PNGs through the generated-file pipeline and emits x_generated_files', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'plt.plot()' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([chunk({ content: 'Chart attached.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const pngBase64 = Buffer.from('png-bytes').toString('base64');
    const executor: E2BExecutor = {
      runCode: vi.fn().mockResolvedValue({ ok: true, output: '(chart)', pngResults: [pngBase64] }),
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    };
    mockGetE2BExecutor.mockResolvedValue(executor);
    mockPersistGeneratedFileBytes.mockResolvedValue({
      ok: true,
      file: {
        id: 'asset-png',
        file_name: 'chart.png',
        mime_type: 'image/png',
        uri: '/api/files/asset-png',
        byte_count: 9,
        kind: 'image',
        checksum_sha256: 'c'.repeat(64),
      },
    });

    const output = await drain(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(mockPersistGeneratedFileBytes).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        mimeType: 'image/png',
        filename: 'chart.png',
        provider: 'e2b',
      }),
    );
    const persisted = mockPersistGeneratedFileBytes.mock.calls[0]?.[0] as { data: Buffer };
    expect(persisted.data.toString('utf8')).toBe('png-bytes');

    expect(output).toContain('x_generated_files');
    expect(output).toContain('/api/files/asset-png');
    expect(output.indexOf('x_generated_files')).toBeLessThan(output.lastIndexOf('data: [DONE]'));

    const artifactEvent = agentEvents(output).find(
      (entry) => entry.event.type === 'artifact-produced',
    );
    expect(artifactEvent?.event).toEqual({
      type: 'artifact-produced',
      artifactId: 'asset-png',
      name: 'chart.png',
      mimeType: 'image/png',
      uri: '/api/files/asset-png',
      sizeBytes: 9,
    });
  });

  it('persists provider-native file refs and emits a downloadable artifact before DONE', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          x_code_result: {
            content: [{ type: 'code_execution_output', file_id: 'file_provider' }],
          },
        }),
        chunk({}, 'stop'),
      ]),
    );
    mockPersistGeneratedFiles.mockResolvedValue({
      failedCount: 0,
      files: [
        {
          wire: {
            id: 'asset-provider',
            file_name: 'analysis.csv',
            mime_type: 'text/csv',
            uri: '/api/files/asset-provider',
            byte_count: 18,
            kind: 'document',
            checksum_sha256: 'd'.repeat(64),
          },
        },
      ],
    });

    const output = await drain(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(mockPersistGeneratedFiles).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        refs: [{ provider: 'anthropic', fileId: 'file_provider' }],
      }),
    );
    expect(output).toContain('x_generated_files');
    expect(output).toContain('/api/files/asset-provider');
    expect(output.indexOf('x_generated_files')).toBeLessThan(output.lastIndexOf('data: [DONE]'));
    expect(agentEvents(output).some((entry) => entry.event.type === 'artifact-produced')).toBe(
      true,
    );
  });

  it('names the files one reply has no room for at the end of the turn', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'split()' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    mockBuildToolLoopStream
      .mockResolvedValueOnce(step1)
      .mockResolvedValueOnce(sseStreamFrom([chunk({ content: 'All split.' }), chunk({}, 'stop')]));
    const names = Array.from({ length: MAX_ATTACHED_SANDBOX_FILES + 1 }, (_, i) => `part-${i}.csv`);
    let ran = false;
    mockGetE2BExecutor.mockResolvedValue({
      runCode: vi.fn(async () => {
        ran = true;
        return { ok: true, output: 'done' };
      }),
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
      listFiles: async () =>
        ran
          ? names.map((name) => ({ path: `/home/user/${name}`, name, isDir: false, byteSize: 3 }))
          : [],
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    } satisfies E2BExecutor);
    mockPersistGeneratedFileBytes.mockImplementation(async ({ filename }) => ({
      ok: true,
      file: {
        id: filename,
        file_name: filename,
        mime_type: 'text/csv',
        uri: `/api/files/${filename}`,
        byte_count: 3,
        kind: 'document',
        checksum_sha256: 'e'.repeat(64),
      },
    }));

    const output = await drain(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(mockPersistGeneratedFileBytes).toHaveBeenCalledTimes(MAX_ATTACHED_SANDBOX_FILES);
    expect(output).toContain('1 more file was made but is not attached');
    expect(output).toContain(names.at(-1));
    expect(output).not.toContain('could not be retrieved');
  });

  it('emits an honest inline note (never silence) when chart persistence fails', async () => {
    const step1 = sseStreamFrom([
      chunk({
        tool_calls: [{ index: 0, id: 'call_1', function: { name: 'execute_code', arguments: '' } }],
      }),
      chunk({
        tool_calls: [
          {
            index: 0,
            function: { arguments: JSON.stringify({ language: 'python', code: 'plt.plot()' }) },
          },
        ],
      }),
      chunk({}, 'tool_calls'),
    ]);
    const step2 = sseStreamFrom([chunk({ content: 'Chart attached.' }), chunk({}, 'stop')]);
    mockBuildToolLoopStream.mockResolvedValueOnce(step1).mockResolvedValueOnce(step2);

    const executor: E2BExecutor = {
      runCode: vi.fn().mockResolvedValue({
        ok: true,
        output: '(chart)',
        pngResults: [Buffer.from('x').toString('base64')],
      }),
      writeFile: vi.fn(),
      createFolder: vi.fn(),
      dispose: vi.fn().mockResolvedValue(undefined),
    };
    mockGetE2BExecutor.mockResolvedValue(executor);
    mockPersistGeneratedFileBytes.mockResolvedValue({ ok: false, reason: 'storage_error' });

    const output = await drain(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(output).not.toContain('x_generated_files');
    expect(output).toContain('could not be retrieved');
  });
});
