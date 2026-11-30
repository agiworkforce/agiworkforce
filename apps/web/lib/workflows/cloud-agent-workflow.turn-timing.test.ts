import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type LibServicesContextPolicySnapshotModule =
  typeof import('@/lib/services/context-policy-snapshot');
type LibLoggerModule = typeof import('@/lib/logger');
type LibServerNeonDbModule = typeof import('@/lib/server/neon-db');
type AppApiLlmV1ChatCompletionsLibToolLoopModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type CloudAgentOperationExecutorModule = typeof import('./cloud-agent-operation-executor');
type StepsSettleWorkflowInvocationModule = typeof import('./steps/settle-workflow-invocation');
type LibServicesCloudAgentRunServiceModule =
  typeof import('@/lib/services/cloud-agent-run-service');
type LibUserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

const mocks = vi.hoisted(() => ({
  policyCurrent: vi.fn(),
  order: [] as string[],
  runToolLoop: vi.fn(),
  executeOperation: vi.fn(),
  settle: vi.fn(),
  appendEvent: vi.fn(),
  projectChunk: vi.fn(),
  writer: {
    write: vi.fn(async () => {
      mocks.order.push('frame');
    }),
    releaseLock: vi.fn(),
    close: vi.fn(async () => undefined),
  },
}));

const db = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/context-policy-snapshot', async (importOriginal) => {
  const actual = await importOriginal<LibServicesContextPolicySnapshotModule>();
  return { ...actual, contextPolicySnapshotIsCurrent: mocks.policyCurrent };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LibLoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('workflow', () => ({
  FatalError: class FatalError extends Error {},
  RetryableError: class RetryableError extends Error {},
  getWritable: () => ({ getWriter: () => mocks.writer }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerNeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<AppApiLlmV1ChatCompletionsLibToolLoopModule>()),
  applyToolResultSecretPolicy: vi.fn(
    async (_userId: string, _name: string, content: string) => content,
  ),
  hasPrivateContext: vi.fn(() => false),
  hasUntrustedContext: vi.fn(() => false),
  toolResultEvent: vi.fn(() => ''),
  toolStatusEvent: vi.fn(() => ''),
  trimToolResultHistory: vi.fn(),
  toolCallIdsIn: vi.fn(() => new Set<string>()),
  runToolLoop: mocks.runToolLoop,
  mapWithConcurrency: vi.fn(),
}));
vi.mock('./cloud-agent-operation-executor', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentOperationExecutorModule>()),
  executeCloudAgentOperation: mocks.executeOperation,
}));
vi.mock('./steps/settle-workflow-invocation', async (importOriginal) => ({
  ...(await importOriginal<StepsSettleWorkflowInvocationModule>()),
  settleWorkflowInvocation: mocks.settle,
}));
vi.mock('./cloud-agent-workflow-stream', () => ({
  projectCloudAgentWorkflowChunk: mocks.projectChunk,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesCloudAgentRunServiceModule>()),
  takeCloudAgentRunSteers: vi.fn(async () => []),
  APPROVAL_CHECKPOINT_TTL_HOURS: 24,
  appendCloudAgentEvent: mocks.appendEvent,
  appendCloudAgentEvents: vi.fn(),
  getCloudAgentRun: vi.fn(),
  isCloudAgentRunCancellationRequested: vi.fn(async () => false),
  cloudAgentWorkflowStopRequested: vi.fn(async () => null),
  isCloudAgentRunPauseRequested: vi.fn(async () => false),
  saveCloudAgentPauseCheckpoint: vi.fn(),
  saveCloudAgentApprovalCheckpoint: vi.fn(),
  saveCloudAgentInputCheckpoint: vi.fn(),
  saveCloudAgentDeviceCheckpoint: vi.fn(),
  saveCloudAgentCallerCheckpoint: vi.fn(),
  completeCloudAgentApprovalCheckpoint: vi.fn(),
  readCloudAgentRunAssistantText: vi.fn(),
  recordCloudAgentRunSettledUsage: vi.fn(),
  transitionCloudAgentRun: vi.fn(),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<LibUserConnectorToolsModule>()),
  makeUserConnectorExecutor: vi.fn(),
  withUserConnectorMcpHandle: vi.fn(),
}));

import { logger } from '@/lib/logger';
import { CONTEXT_POLICY_RESTART_CODE } from '@/lib/services/context-policy-snapshot';
import { DURABLE_STREAM_OPEN_FRAME } from './durable-stream-liveness';
import { executeCloudAgentWorkflowInvocation } from './steps/execute-cloud-agent-invocation';
import type { CloudAgentWorkflowInput } from './cloud-agent-workflow-input';

const RUN_ID = '0190a000-0000-7000-8000-000000000011';

function makeInput(overrides: Partial<CloudAgentWorkflowInput> = {}): CloudAgentWorkflowInput {
  return {
    version: 1,
    runId: RUN_ID,
    userId: 'user-1',
    processed: {
      contextPolicySnapshot: contextPolicySnapshotFixture(),
      requestId: 'agi.chat.web.send.turn-timing',
      chatRequest: { model: 'gpt-test', messages: [] },
      requestedModel: 'gpt-test',
      provider: 'openai',
      estimatedCostCents: 0,
      estimatedPromptTokens: 100,
      maxTokens: 4096,
      usedFallback: false,
      originalModel: 'gpt-test',
      resolvedTaskType: 'general',
      classifierConfidence: 1,
      resolvedSlot: null,
      quotaFeature: 'chat',
      quotaWarningHeader: null,
      isFlagshipRequest: false,
      indicResult: {},
      llmRequest: { model: 'gpt-test', messages: [], max_tokens: 4096 },
    } as unknown as CloudAgentWorkflowInput['processed'],
    billing: {
      kind: 'managed',
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.send.turn-timing',
      requestHash: 'hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000012',
      estimatedCostCents: 12,
    },
    mcpTools: [],
    approvalMode: 'auto',
    ...overrides,
  };
}

function stepTimingEvents(): Array<Record<string, unknown>> {
  return vi
    .mocked(logger.info)
    .mock.calls.map((call) => call[0] as Record<string, unknown>)
    .filter((fields) => fields?.['event'] === 'chat_turn_step_timing');
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order.length = 0;
  db.query.mockResolvedValue([]);
  db.transaction.mockImplementation(async (operation: (tx: typeof db) => Promise<unknown>) =>
    operation(db),
  );
  mocks.runToolLoop.mockImplementation(() => {
    mocks.order.push('loop');
    return (async function* () {})();
  });
  mocks.settle.mockResolvedValue(undefined);
  mocks.executeOperation.mockImplementation(
    async (_db: unknown, { execute }: { execute: () => Promise<unknown> }) => execute(),
  );
});

describe('the durable step before the provider call', () => {
  it('never starts the tool loop when the context policy changed, and still writes the open frame', async () => {
    mocks.policyCurrent.mockResolvedValue(false);

    await expect(executeCloudAgentWorkflowInvocation(makeInput())).rejects.toMatchObject({
      code: CONTEXT_POLICY_RESTART_CODE,
    });

    expect(mocks.runToolLoop).not.toHaveBeenCalled();
    expect(mocks.writer.write).toHaveBeenCalledWith(
      new TextEncoder().encode(DURABLE_STREAM_OPEN_FRAME),
    );
  });

  it('writes the open frame before the tool loop starts', async () => {
    mocks.policyCurrent.mockResolvedValue(true);

    await executeCloudAgentWorkflowInvocation(makeInput());

    expect(mocks.order.indexOf('frame')).toBeGreaterThanOrEqual(0);
    expect(mocks.order.indexOf('frame')).toBeLessThan(mocks.order.indexOf('loop'));
  });

  it('reports one step timing event for a first invocation, with segments that sum to its total', async () => {
    mocks.policyCurrent.mockResolvedValue(true);

    await executeCloudAgentWorkflowInvocation(makeInput());

    const events = stepTimingEvents();
    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event).toMatchObject({
      turnId: 'agi.chat.web.send.turn-timing',
      provider: 'openai',
      model: 'gpt-test',
      answered: false,
    });
    expect(event).toHaveProperty(['segment.step_restore_ms']);
    expect(event).toHaveProperty(['segment.step_policy_ms']);
    const segmentSum = Object.entries(event)
      .filter(([key]) => key.startsWith('segment.'))
      .reduce((sum, [, value]) => sum + (value as number), 0);
    expect(segmentSum).toBeCloseTo(event['totalMs'] as number, 0);
  });

  it('reports no step timing for a continuation invocation', async () => {
    mocks.policyCurrent.mockResolvedValue(true);

    await executeCloudAgentWorkflowInvocation(
      makeInput({ continuation: {} } as unknown as Partial<CloudAgentWorkflowInput>),
    ).catch(() => undefined);

    expect(stepTimingEvents()).toHaveLength(0);
  });
});
