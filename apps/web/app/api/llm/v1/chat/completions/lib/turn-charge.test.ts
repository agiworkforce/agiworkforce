import { beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type AccountingModule = typeof import('@/lib/services/managed-usage-accounting-service');
type RequestServiceModule = typeof import('@/lib/services/managed-usage-request-service');
type RunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
type ExecutionServiceModule = typeof import('@/lib/services/cloud-agent-execution-service');
type OperationExecutorModule = typeof import('@/lib/workflows/cloud-agent-operation-executor');
type AutoMemoryModule = typeof import('@/lib/services/managed-auto-memory-service');
type WorkflowModule = typeof import('workflow');

const mocks = vi.hoisted(() => ({
  provider: vi.fn(),
  settleFree: vi.fn(async (_input: unknown) => undefined),
  finalize: vi.fn(async (_input: unknown) => ({ actualCostCents: 0, actualCostMicrousd: 0 })),
  ledger: { usage: null as unknown },
}));

const db = {
  query: vi.fn(async (sql: string) =>
    sql.includes('gmail_data_quarantined')
      ? [{ conversation_id: null, gmail_data_quarantined: false }]
      : [],
  ),
  execute: vi.fn(async () => 0),
  transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(db)),
};

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('workflow', async (importOriginal) => ({
  ...(await importOriginal<WorkflowModule>()),
  getWritable: () => ({
    getWriter: () => ({
      write: async () => undefined,
      releaseLock: () => undefined,
      close: async () => undefined,
    }),
  }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: mocks.provider,
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  freeTrialResetAt: vi.fn(async () => null),
  settleFreeTrialRequest: mocks.settleFree,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<RequestServiceModule>()),
  coverManagedUsageStep: vi.fn(async () => ({ availableMicrousd: 1_000_000 })),
  finalizeManagedUsageRequest: mocks.finalize,
  markManagedUsageClientDelivered: vi.fn(async () => undefined),
  recordAbsorbedManagedUsage: vi.fn(async () => null),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<RunServiceModule>()),
  appendCloudAgentEvents: vi.fn(async () => ({ state: 'running' })),
  cloudAgentWorkflowStopRequested: vi.fn(async () => null),
  isCloudAgentRunCancellationRequested: vi.fn(async () => false),
  isCloudAgentRunPauseRequested: vi.fn(async () => false),
  readCloudAgentRunAssistantText: vi.fn(async () => ({ text: '', interactiveCards: [] })),
  recordCloudAgentRunSettledUsage: vi.fn(async () => undefined),
  takeCloudAgentRunSteers: vi.fn(async () => []),
  transitionCloudAgentRun: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/cloud-agent-execution-service', async (importOriginal) => ({
  ...(await importOriginal<ExecutionServiceModule>()),
  getCloudAgentExecutionUsage: vi.fn(async () => mocks.ledger.usage),
  summarizeCloudAgentRunOutcome: vi.fn(async () => ({
    status: 'completed',
    failures: [],
    unresolved: [],
  })),
}));
vi.mock('@/lib/services/managed-auto-memory-service', async (importOriginal) => ({
  ...(await importOriginal<AutoMemoryModule>()),
  recordManagedAutoMemoryTurn: vi.fn(async () => undefined),
}));
// The operation ledger, held in memory: what a step used is what the settlement reads back.
vi.mock('@/lib/workflows/cloud-agent-operation-executor', async (importOriginal) => {
  const accounting = await vi.importActual<AccountingModule>(
    '@/lib/services/managed-usage-accounting-service',
  );
  return {
    ...(await importOriginal<OperationExecutorModule>()),
    executeCloudAgentOperation: async (
      _db: unknown,
      operation: { execute: () => Promise<{ usage: never }> },
    ) => {
      const result = await operation.execute();
      accounting.mergeObservedProviderUsage(mocks.ledger.usage as never, result.usage);
      return result;
    },
  };
});

import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { estimateFreeTurnHoldMicrousd } from '@/lib/services/free-trial-service';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import type { CloudAgentWorkflowInput } from '@/lib/workflows/cloud-agent-workflow-input';
import { executeCloudAgentWorkflowInvocation } from '@/lib/workflows/steps/execute-cloud-agent-invocation';
import { listCanonicalModels } from '@agiworkforce/types';
import { buildManagedAgentStream } from './managed-agent-stream';
import type { ProcessedRequest } from './request-processor';
import { runToolLoop } from './tool-loop';
import type { ToolLoopStepSink } from './tool-loop-anthropic';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const MAX_TOKENS = 1_000;
const PROVIDER =
  listCanonicalModels().find((model) => model.id === FREE_TRIAL_MODEL)?.provider ?? 'openai';
const PROSE = 'A long and useful answer. '.repeat(40);
const BROKEN_PAGE = `${PROSE}

\`\`\`html
<!doctype html>
<html><body><script>
const total = ;
</script></body></html>
\`\`\`
`;

function plainTurn(): ProcessedRequest {
  const llmRequest = {
    model: FREE_TRIAL_MODEL,
    messages: [{ role: 'user', content: 'Tell me all about it, with a small page at the end.' }],
    max_tokens: MAX_TOKENS,
    stream: true,
  };
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    contextPolicySnapshot: contextPolicySnapshotFixture(),
    answersWithoutTools: true,
    chatSurface: 'web',
    requestId: 'agi.chat.web.send.plain-turn-1',
    chatRequest: { model: FREE_TRIAL_MODEL, messages: [], stream: true },
    requestedModel: FREE_TRIAL_MODEL,
    provider: PROVIDER,
    estimatedCostCents: 0,
    estimatedPromptTokens: 20,
    maxTokens: MAX_TOKENS,
    usedFallback: false,
    originalModel: FREE_TRIAL_MODEL,
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: {},
    llmRequest,
  } as unknown as ProcessedRequest;
}

function freeHold(processed: ProcessedRequest) {
  return {
    kind: 'free_trial' as const,
    userId: 'user-1',
    requestId: processed.requestId,
    reservedMicrousd: estimateFreeTurnHoldMicrousd({
      provider: processed.provider,
      model: processed.llmRequest.model,
      request: processed.llmRequest as never,
    }).estimatedMicrousd,
  };
}

const PAID_HOLD = {
  userId: 'user-1',
  idempotencyKey: 'agi.chat.web.send.plain-turn-1',
  requestHash: 'hash-1',
  leaseToken: '0190a000-0000-7000-8000-000000000002',
  estimatedCostCents: 12,
};

/** One provider step. `usage` is left out for a provider that closed the call without a count. */
function providerWrites(
  text: string,
  end: { usage?: { inputTokens: number; outputTokens: number }; finishReason?: string },
): void {
  mocks.provider.mockImplementation(
    async (
      _provider: string,
      _processed: unknown,
      _request: unknown,
      model: string,
      sink: ToolLoopStepSink,
    ) => {
      sink.text = text;
      if (end.usage && sink.usage) accumulateObservedProviderUsage(sink.usage, end.usage);
      const frame = (delta: object, finish: string | null) =>
        new TextEncoder().encode(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }], model })}\n\n`,
        );
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(frame({ content: text }, null));
          if (end.finishReason) controller.enqueue(frame({}, end.finishReason));
          controller.close();
        },
      });
    },
  );
}

type Billing = { free: ReturnType<typeof freeHold> } | { paid: typeof PAID_HOLD };

async function inline(billing: Billing): Promise<string> {
  const processed = plainTurn();
  if ('free' in billing) processed.freeTrial = billing.free;
  else processed.managedUsage = { db, ...PAID_HOLD } as never;
  const usage = createObservedProviderUsage();
  const stream = buildManagedAgentStream({
    generator: runToolLoop(processed, { approvalMode: 'auto', usage }),
    processed,
    usage,
    completionReason: 'tool_loop_completed',
    cancellationReason: 'client_cancelled_tool_loop',
  });
  return new Response(stream).text();
}

async function durable(billing: Billing): Promise<string> {
  const result = await executeCloudAgentWorkflowInvocation({
    version: 1,
    runId: '0190a000-0000-7000-8000-000000000001',
    userId: 'user-1',
    processed: plainTurn(),
    billing: 'free' in billing ? billing.free : { kind: 'managed', ...PAID_HOLD },
    mcpTools: [],
    approvalMode: 'auto',
  } as unknown as CloudAgentWorkflowInput);
  return JSON.stringify(result);
}

describe.each([
  ['the request-scoped transport', inline],
  ['the durable transport', durable],
])('what a turn without tools is charged on %s', (_transport, turn) => {
  beforeEach(() => {
    mocks.provider.mockReset();
    mocks.settleFree.mockClear();
    mocks.finalize.mockClear();
    mocks.ledger.usage = createObservedProviderUsage();
  });

  it('charges a whole Free answer whose page needs a repair the hold does not cover', async () => {
    const free = freeHold(plainTurn());
    providerWrites(BROKEN_PAGE, {
      usage: { inputTokens: 20, outputTokens: MAX_TOKENS },
      finishReason: 'stop',
    });

    const reply = await turn({ free });

    expect(mocks.provider).toHaveBeenCalledOnce();
    expect(reply).not.toContain('free_trial_token_budget_reached');
    expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'completed',
        cost: { tokenMicrousd: expect.any(Number), toolMicrousd: 0 },
      }),
    );
    const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { tokenMicrousd: number } }];
    expect(cost.tokenMicrousd).toBeGreaterThan(0);
  });

  it('books what a Free answer cost that the provider cut off without a count, and charges nothing', async () => {
    providerWrites(PROSE, {});

    await turn({ free: freeHold(plainTurn()) });

    expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: expect.any(Number) },
      }),
    );
    const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { absorbedMicrousd: number } }];
    expect(cost.absorbedMicrousd).toBeGreaterThan(0);
  });

  it('books it for a paid answer too', async () => {
    providerWrites(PROSE, {});

    await turn({ paid: PAID_HOLD });

    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: expect.any(Number),
        usage: expect.objectContaining({
          accounting: 'released_failed_turn',
          providerCalls: 1,
        }),
      }),
    );
    const [booked] = mocks.finalize.mock.calls[0] as [{ absorbedProviderCostMicrousd: number }];
    expect(booked.absorbedProviderCostMicrousd).toBeGreaterThan(0);
  });
});
