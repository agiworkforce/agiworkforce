import { beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type AccountingModule = typeof import('@/lib/services/managed-usage-accounting-service');
type RequestServiceModule = typeof import('@/lib/services/managed-usage-request-service');
type RunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
type ExecutionServiceModule = typeof import('@/lib/services/cloud-agent-execution-service');
type OperationExecutorModule = typeof import('@/lib/workflows/cloud-agent-operation-executor');
type AutoMemoryModule = typeof import('@/lib/services/managed-auto-memory-service');
type WorkflowModule = typeof import('workflow');
type PersistMessageModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/persist-message');
type AssistantTurnModule = typeof import('./assistant-turn-persistence');

interface LedgerRow {
  usage: ObservedProviderUsage;
  absorbed?: true;
  absorbedMicrousd?: number;
}

const mocks = vi.hoisted(() => ({
  provider: vi.fn(),
  settleFree: vi.fn(async (_input: unknown) => undefined),
  finalize: vi.fn(async (_input: unknown) => ({ actualCostCents: 0, actualCostMicrousd: 0 })),
  absorbPaid: vi.fn(async (_input: unknown) => null),
  ledger: new Map<string, LedgerRow>(),
  wire: [] as Uint8Array[],
  /** What the run journalled, as the settlement reads it back. */
  journal: [] as unknown[],
  stop: new AbortController(),
  /** What the chat keeps, in the order it was written. */
  saved: [] as string[],
  saveQuestion: vi.fn(),
  store: null as unknown,
  newDay: (): void => undefined,
}));

const db = {
  query: vi.fn(async (sql: string) =>
    sql.includes('gmail_data_quarantined')
      ? [{ conversation_id: null, gmail_data_quarantined: false }]
      : sql.includes('as given_up')
        ? [{ given_up: mocks.saved.includes('question') }]
        : /select envelope\s+from public\.cloud_agent_events/.test(sql)
          ? mocks.journal.map((envelope) => ({ envelope }))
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
      write: async (chunk: Uint8Array) => void mocks.wire.push(chunk),
      releaseLock: () => undefined,
      close: async () => undefined,
    }),
  }),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => {
  const { createMemoryKeyValueStore } = await import('@agiworkforce/key-value');
  mocks.newDay = () => {
    mocks.store = createMemoryKeyValueStore();
  };
  return { ...(await importOriginal<KeyValueModule>()), getKeyValueStore: () => mocks.store };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/persist-message', async (original) => ({
  ...(await original<PersistMessageModule>()),
  persistConversationMessage: mocks.saveQuestion,
}));
vi.mock('./assistant-turn-persistence', async (importOriginal) => ({
  ...(await importOriginal<AssistantTurnModule>()),
  persistAssistantTurn: vi.fn(async () => {
    mocks.saved.push('answer');
  }),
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
  recordAbsorbedManagedUsage: mocks.absorbPaid,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<RunServiceModule>()),
  appendCloudAgentEvents: vi.fn(async (_db: unknown, input: { envelopes: unknown[] }) => {
    mocks.journal.push(...input.envelopes);
    return { state: 'running' };
  }),
  cloudAgentWorkflowStopRequested: vi.fn(async () =>
    mocks.stop.signal.aborted ? 'cancelled' : null,
  ),
  isCloudAgentRunCancellationRequested: vi.fn(async () => false),
  isCloudAgentRunPauseRequested: vi.fn(async () => false),
  readCloudAgentRunAssistantText: vi.fn(async () => ({ text: '', interactiveCards: [] })),
  recordCloudAgentRunSettledUsage: vi.fn(async () => undefined),
  takeCloudAgentRunSteers: vi.fn(async () => []),
  transitionCloudAgentRun: vi.fn(async () => undefined),
}));
// The operation ledger, held in memory: what a step used is what the settlement reads back.
vi.mock('@/lib/services/cloud-agent-execution-service', async (importOriginal) => {
  const accounting = await vi.importActual<AccountingModule>(
    '@/lib/services/managed-usage-accounting-service',
  );
  return {
    ...(await importOriginal<ExecutionServiceModule>()),
    getCloudAgentExecutionUsage: vi.fn(async () => {
      const usage = accounting.createObservedProviderUsage();
      for (const row of mocks.ledger.values()) {
        if (row.absorbed) accounting.addAbsorbedSpend(usage, row.absorbedMicrousd);
        else accounting.mergeObservedProviderUsage(usage, row.usage);
      }
      return usage;
    }),
    markCloudAgentProviderOperationAbsorbed: vi.fn(
      async (_db: unknown, input: { operationKey: string; absorbedMicrousd?: number }) => {
        const row = mocks.ledger.get(input.operationKey);
        if (row) {
          Object.assign(row, { absorbed: true, absorbedMicrousd: input.absorbedMicrousd ?? 0 });
        }
      },
    ),
    summarizeCloudAgentRunOutcome: vi.fn(async () => ({
      status: 'completed',
      failures: [],
      unresolved: [],
    })),
  };
});
vi.mock('@/lib/services/managed-auto-memory-service', async (importOriginal) => ({
  ...(await importOriginal<AutoMemoryModule>()),
  recordManagedAutoMemoryTurn: vi.fn(async () => undefined),
}));
vi.mock('@/lib/workflows/cloud-agent-operation-executor', async (importOriginal) => ({
  ...(await importOriginal<OperationExecutorModule>()),
  executeCloudAgentOperation: async (
    _db: unknown,
    operation: {
      operationKey: string;
      execute: () => Promise<{ usage: ObservedProviderUsage }>;
      failureUsage: () => ObservedProviderUsage | null;
    },
  ) => {
    try {
      const result = await operation.execute();
      mocks.ledger.set(operation.operationKey, { usage: result.usage });
      return result;
    } catch (error) {
      const usage = operation.failureUsage();
      if (usage) mocks.ledger.set(operation.operationKey, { usage });
      throw error;
    }
  },
}));

import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { estimateFreeTurnHoldMicrousd, freeTrialResetAt } from '@/lib/services/free-trial-service';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  observedTurnCost,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import {
  coverManagedUsageStep,
  ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';
import { staysUncharged, unchargedDayMicrousd } from '@/lib/services/uncharged-day';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import type { CloudAgentWorkflowInput } from '@/lib/workflows/cloud-agent-workflow-input';
import { executeCloudAgentWorkflowInvocation } from '@/lib/workflows/steps/execute-cloud-agent-invocation';
import { listCanonicalModels } from '@agiworkforce/types';
import { openFenceClosing } from './artifact-script-check';
import { ProviderStreamDeadlineError } from './provider-deadlines';
import { buildManagedAgentStream } from './managed-agent-stream';
import type { ProcessedRequest } from './request-processor';
import { giveUpEarlierTurn, untilEarlierTurnGivenUp } from './replaced-turn';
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

const QUESTION = 'Tell me all about it, with a small page at the end.';

function plainTurn(question = QUESTION): ProcessedRequest {
  const llmRequest = {
    model: FREE_TRIAL_MODEL,
    messages: [{ role: 'user', content: question }],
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

interface ProviderStep {
  text: string;
  /** What the model thought before it wrote. */
  thinking?: string;
  /** Left out for a provider that closed the call without a count. */
  usage?: { inputTokens: number; outputTokens: number };
  finishReason?: string;
  /** The connection breaks after the text, the time of the run is over, or the provider fails. */
  breaks?: true | 'time' | 'provider';
  /** The person presses Stop after the text, and the provider would write on. */
  stopped?: true;
}

/** Each call to the provider takes the next step; the last one answers every later call. */
function providerWrites(...steps: ProviderStep[]): void {
  mocks.provider.mockImplementation(
    async (
      _provider: string,
      _processed: unknown,
      _request: unknown,
      model: string,
      sink: ToolLoopStepSink,
      signal: AbortSignal,
    ) => {
      const step = steps[Math.min(mocks.provider.mock.calls.length, steps.length) - 1]!;
      sink.text = step.text;
      if (step.thinking) sink.thinkingText = step.thinking;
      if (step.usage && sink.usage) accumulateObservedProviderUsage(sink.usage, step.usage);
      const frame = (delta: object, finish: string | null) =>
        new TextEncoder().encode(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }], model })}\n\n`,
        );
      let sent = false;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!sent && step.text) {
            sent = true;
            controller.enqueue(frame({ content: step.text }, null));
            return;
          }
          if (step.breaks) {
            controller.error(
              step.breaks === 'time'
                ? new ProviderStreamDeadlineError(1_000)
                : step.breaks === 'provider'
                  ? Object.assign(new Error('the provider answered'), { status: 401 })
                  : new Error('socket hang up'),
            );
            return;
          }
          if (step.stopped) {
            signal.addEventListener('abort', () => controller.error(signal.reason));
            // A second call sets a second timer, which must not stop the next test.
            const { stop } = mocks;
            setTimeout(() => stop.abort(), 10);
            return;
          }
          if (step.finishReason) controller.enqueue(frame({}, step.finishReason));
          controller.close();
        },
      });
    },
  );
}

function writtenText(reply: string): string {
  return reply
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .map((line) => {
      const { event } = JSON.parse(line.slice(6)).choices?.[0]?.delta?.x_agent_event ?? {};
      return event?.type === 'text-delta' ? event.delta : '';
    })
    .join('');
}

const RUN_ID = '0190a000-0000-7000-8000-000000000001';

type Billing = { free: ReturnType<typeof freeHold> } | { paid: typeof PAID_HOLD };

async function inline(billing: Billing, processed = plainTurn()): Promise<string> {
  if ('free' in billing) processed.freeTrial = billing.free;
  else processed.managedUsage = { db, ...billing.paid } as never;
  const usage = createObservedProviderUsage();
  let providerFault = false;
  const stream = buildManagedAgentStream({
    providerFault: () => providerFault,
    generator: runToolLoop(processed, {
      onProviderFault: (fault) => {
        providerFault = fault;
      },
      approvalMode: 'auto',
      usage,
      signal: mocks.stop.signal,
      ...(processed.replacingQuestion
        ? {
            giveUpEarlierTurn: () =>
              giveUpEarlierTurn({ db: db as never, userId: 'user-1', runId: RUN_ID, processed }),
          }
        : {}),
    }),
    processed,
    userId: 'user-1',
    usage,
    completionReason: 'tool_loop_completed',
    cancellationReason: 'client_cancelled_tool_loop',
  });
  return new Response(stream).text();
}

async function durable(billing: Billing, processed = plainTurn()): Promise<string> {
  await executeCloudAgentWorkflowInvocation({
    version: 1,
    runId: RUN_ID,
    userId: 'user-1',
    processed,
    billing: 'free' in billing ? billing.free : { kind: 'managed', ...billing.paid },
    mcpTools: [],
    approvalMode: 'auto',
  } as unknown as CloudAgentWorkflowInput);
  return Buffer.concat(mocks.wire).toString();
}

describe.each([
  ['the request-scoped transport', inline],
  ['the durable transport', durable],
])('what a turn without tools is charged on %s', (_transport, turn) => {
  beforeEach(() => {
    mocks.provider.mockReset();
    mocks.settleFree.mockClear();
    mocks.finalize.mockClear();
    mocks.absorbPaid.mockClear();
    mocks.ledger.clear();
    mocks.wire.length = 0;
    mocks.journal.length = 0;
    mocks.stop = new AbortController();
    mocks.saved.length = 0;
    mocks.newDay();
    mocks.saveQuestion.mockReset().mockImplementation(async () => {
      mocks.saved.push('question');
    });
  });

  it('charges a whole Free answer whose page needs a repair the hold does not cover', async () => {
    const free = freeHold(plainTurn());
    providerWrites({
      text: BROKEN_PAGE,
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
    providerWrites({ text: PROSE });

    await turn({ free: freeHold(plainTurn()) });

    expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: {
          tokenMicrousd: 0,
          toolMicrousd: 0,
          absorbedMicrousd: expect.any(Number),
          oneCallMicrousd: expect.any(Number),
        },
      }),
    );
    const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { absorbedMicrousd: number } }];
    expect(cost.absorbedMicrousd).toBeGreaterThan(0);
  });

  it('books it for a paid answer too', async () => {
    providerWrites({ text: PROSE });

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

  const CUT_PAGE = '```html\n<!doctype html>\n<html>';
  const ANSWER_USAGE = { inputTokens: 20, outputTokens: 400 };
  const REPAIR_USAGE = { inputTokens: 90, outputTokens: 70 };
  const NOTICE = 'will not run as written';

  it('charges the answer to a person who types the words our repair is asked for with', async () => {
    const typed = '[harness] Page check: write a long and useful answer.';
    const answer = { text: PROSE, usage: ANSWER_USAGE, finishReason: 'stop' };

    providerWrites(answer);
    await turn({ free: freeHold(plainTurn(typed)) }, plainTurn(typed));
    expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'completed',
        cost: { tokenMicrousd: priceOf(ANSWER_USAGE), toolMicrousd: 0 },
      }),
    );

    mocks.provider.mockReset();
    mocks.ledger.clear();
    providerWrites(answer);
    await turn({ paid: PAID_HOLD }, plainTurn(typed));
    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'completed',
        usage: expect.objectContaining({ providerCalls: 1, ...ANSWER_USAGE }),
      }),
    );
    expect(mocks.absorbPaid).not.toHaveBeenCalled();
  });

  const priceOf = (counted: typeof ANSWER_USAGE) => {
    const usage = createObservedProviderUsage();
    accumulateObservedProviderUsage(usage, counted);
    return observedTurnCost(usage, { provider: PROVIDER, model: FREE_TRIAL_MODEL }).tokenMicrousd;
  };

  it.each<[string, ProviderStep, { outcome?: string; notice?: boolean }]>([
    [
      'writes the page again',
      {
        text: BROKEN_PAGE.replace('const total = ;', 'const total = 1;'),
        usage: REPAIR_USAGE,
        finishReason: 'stop',
      },
      { notice: false },
    ],
    ['comes back empty', { text: '', usage: REPAIR_USAGE, finishReason: 'stop' }, {}],
    [
      'spends its room before it writes',
      { text: '', usage: REPAIR_USAGE, finishReason: 'length' },
      {},
    ],
    ['breaks before it writes', { text: '', usage: REPAIR_USAGE, breaks: true }, {}],
    ['breaks in the middle of the page', { text: CUT_PAGE, usage: REPAIR_USAGE, breaks: true }, {}],
    ['closes without a finish reason', { text: 'I corrected the', usage: REPAIR_USAGE }, {}],
    [
      'spends its room in the middle of the page',
      { text: CUT_PAGE, usage: REPAIR_USAGE, finishReason: 'length' },
      {},
    ],
    [
      'is blocked by the safety layer before it writes',
      { text: '', usage: REPAIR_USAGE, finishReason: 'content_filter' },
      {},
    ],
    [
      'is blocked by the safety layer in the middle of the page',
      { text: CUT_PAGE, usage: REPAIR_USAGE, finishReason: 'content_filter' },
      {},
    ],
    [
      'runs out of the time of the run in the middle of the page',
      { text: CUT_PAGE, usage: REPAIR_USAGE, breaks: 'time' },
      {},
    ],
    [
      'is stopped by the person',
      { text: '```html\n<!doctype html>', usage: REPAIR_USAGE, stopped: true },
      { outcome: 'cancelled', notice: false },
    ],
  ])(
    'charges the delivered answer, and never the repair, when the repair %s',
    async (_how, repair, { outcome = 'completed', notice = true }) => {
      const answer: ProviderStep = {
        text: BROKEN_PAGE,
        usage: ANSWER_USAGE,
        finishReason: 'stop',
      };

      providerWrites(answer, repair);
      const free = await turn({ free: freeHold(plainTurn()) });
      expect(mocks.provider.mock.calls.length).toBeGreaterThan(1);
      expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          outcome,
          cost: {
            tokenMicrousd: priceOf(ANSWER_USAGE),
            toolMicrousd: 0,
            absorbedMicrousd: expect.any(Number),
            oneCallMicrousd: expect.any(Number),
          },
        }),
      );
      const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { absorbedMicrousd: number } }];
      expect(cost.absorbedMicrousd).toBeGreaterThanOrEqual(priceOf(REPAIR_USAGE));

      mocks.provider.mockReset();
      mocks.ledger.clear();
      mocks.wire.length = 0;
      mocks.stop = new AbortController();
      providerWrites(answer, repair);
      const paid = await turn({ paid: PAID_HOLD });
      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          outcome: 'completed',
          usage: expect.objectContaining({ providerCalls: 1, ...ANSWER_USAGE }),
        }),
      );
      expect(mocks.finalize).not.toHaveBeenCalledWith(
        expect.objectContaining({ actualCostMicrousd: 0 }),
      );
      expect(mocks.absorbPaid).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'artifact_repair',
          usage: expect.objectContaining(REPAIR_USAGE),
        }),
      );

      for (const reply of [free, paid]) {
        expect(reply).not.toContain('x_stream_error');
        expect(reply).not.toContain('"type":"error"');
        const written = writtenText(reply);
        expect(written.includes(NOTICE)).toBe(notice);
        expect(reply).not.toContain('"finish_reason":"refusal"');
        expect(reply).not.toContain('"finish_reason":"time_limit"');
        if (notice) expect(openFenceClosing(written.split('Check failed: ')[0]!)).toBe('');
      }
    },
  );

  describe('when it replaces an earlier turn', () => {
    /** A turn whose question waits until its answer has begun. */
    function replacingTurn(): ProcessedRequest {
      return {
        ...plainTurn(),
        conversationId: '0190a000-0000-7000-8000-0000000000ac',
        assistantMessageId: '0190a000-0000-7000-8000-0000000000c1',
        replacingQuestion: {
          id: '0190a000-0000-7000-8000-0000000000b1',
          content: QUESTION,
          metadata: {},
          replacesMessageIds: ['0190a000-0000-7000-8000-0000000000a1'],
        },
      };
    }

    it('saves the question before the answer goes out, and the answer after it', async () => {
      providerWrites({ text: PROSE, usage: ANSWER_USAGE, finishReason: 'stop' });

      const reply = await turn({ paid: PAID_HOLD }, replacingTurn());

      expect(mocks.saved).toEqual(['question', 'answer']);
      expect(reply.indexOf(': earlier-turn-given-up')).toBeGreaterThan(-1);
      expect(reply.indexOf(': earlier-turn-given-up')).toBeLessThan(reply.indexOf('A long and'));
    });

    it('keeps the earlier turn when the person stops before the answer begins', async () => {
      providerWrites({ text: '', stopped: true });

      const reply = await turn({ paid: PAID_HOLD }, replacingTurn());

      expect(mocks.saved).toEqual([]);
      expect(reply).not.toContain('earlier-turn-given-up');
    });

    it('keeps the earlier turn when the answer breaks off before it begins', async () => {
      providerWrites({ text: '', breaks: true });

      await turn({ paid: PAID_HOLD }, replacingTurn());

      expect(mocks.saved).toEqual([]);
      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    describe('and ends at a limit before it begins', () => {
      const RESETS_AT = new Date(Date.now() + 3_600_000).toISOString();
      const refusalOf = async (billing: Billing) => {
        const reply = await turn(billing, replacingTurn());
        expect(mocks.saved).toEqual([]);
        const read = await untilEarlierTurnGivenUp(new Response(reply).body!);
        return 'refused' in read ? read.refused : read;
      };

      it('replies with the plan limit, when it resets and what helps', async () => {
        const limit = new ManagedUsageRequestError(
          'The limit is reached.',
          429,
          'rolling_five_hour_limit_reached',
        );
        limit.limitContext = { resetsAt: RESETS_AT, alternativeModel: 'another-model' };
        vi.mocked(coverManagedUsageStep).mockRejectedValueOnce(limit);

        const reply = await refusalOf({ paid: { ...PAID_HOLD, estimatedCostCents: 0 } });

        expect(reply).toMatchObject({
          status: 429,
          error: {
            code: 'rolling_five_hour_limit_reached',
            resets_at: RESETS_AT,
            alternative_model: 'another-model',
          },
        });
        expect(mocks.provider).not.toHaveBeenCalled();
      });

      it('replies with the Free limit and when it resets', async () => {
        vi.mocked(freeTrialResetAt).mockResolvedValueOnce(RESETS_AT);

        const reply = await refusalOf({ free: { ...freeHold(plainTurn()), reservedMicrousd: 1 } });

        expect(reply).toMatchObject({
          status: 429,
          error: { code: 'free_trial_token_budget_reached', resets_at: RESETS_AT },
          retryAfterSeconds: expect.any(Number),
        });
      });

      it('replies with the limit of the provider and its wait', async () => {
        mocks.provider.mockRejectedValue(
          Object.assign(new Error('rate limited'), { status: 429, retryAfterSeconds: 45 }),
        );

        expect(await refusalOf({ paid: PAID_HOLD })).toMatchObject({
          status: 429,
          error: { retryable: true },
          retryAfterSeconds: 45,
        });
      });
    });

    it('charges nothing when the question cannot be saved', async () => {
      mocks.saveQuestion.mockRejectedValue(new Error('database unavailable'));
      providerWrites({ text: PROSE, usage: ANSWER_USAGE, finishReason: 'stop' });

      const reply = await turn({ paid: PAID_HOLD }, replacingTurn());

      expect(mocks.saved).toEqual([]);
      expect(reply).toContain('user_message_persistence_failed');
      expect(reply).not.toContain('A long and');
      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });
  });

  describe('when it was offered tools and ends with nothing to show', () => {
    const toolTurn = (over: Partial<ProcessedRequest> = {}): ProcessedRequest => {
      const { answersWithoutTools: _plain, ...processed } = plainTurn();
      return { ...processed, ...over } as ProcessedRequest;
    };
    const SPENT = { inputTokens: 4_000, outputTokens: 600 };

    it.each<[string, ProviderStep]>([
      ['comes back empty', { text: '', usage: SPENT, finishReason: 'stop' }],
      ['spends its room before it writes', { text: '', usage: SPENT, finishReason: 'length' }],
      ['breaks before it writes', { text: '', usage: SPENT, breaks: true }],
    ])('charges nothing and books our cost when the model %s', async (_how, step) => {
      providerWrites(step);
      await turn({ paid: PAID_HOLD }, toolTurn());

      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          outcome: 'failed',
          actualCostMicrousd: 0,
          absorbedProviderCostMicrousd: expect.any(Number),
        }),
      );
      const [booked] = mocks.finalize.mock.calls[0] as [{ absorbedProviderCostMicrousd: number }];
      expect(booked.absorbedProviderCostMicrousd).toBeGreaterThan(0);

      mocks.provider.mockReset();
      mocks.ledger.clear();
      mocks.journal.length = 0;
      providerWrites(step);
      await turn({ free: freeHold(plainTurn()) }, toolTurn());

      expect(mocks.settleFree).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          outcome: 'failed',
          cost: {
            tokenMicrousd: 0,
            toolMicrousd: 0,
            absorbedMicrousd: expect.any(Number),
            oneCallMicrousd: expect.any(Number),
          },
        }),
      );
      const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { absorbedMicrousd: number } }];
      // A route the turn moved to after the empty one is booked too.
      expect(cost.absorbedMicrousd).toBeGreaterThanOrEqual(priceOf(SPENT));
    });

    it('tells the settlement when the provider alone failed the turn', async () => {
      for (const [breaks, fault] of [
        ['provider', true],
        [true, undefined],
      ] as const) {
        mocks.finalize.mockClear();
        mocks.ledger.clear();
        mocks.journal.length = 0;
        providerWrites({ text: '', usage: SPENT, breaks });
        await turn({ paid: PAID_HOLD }, toolTurn());
        const [[settled]] = mocks.finalize.mock.calls as unknown as [
          [{ outcome: string; neverCharged?: boolean }],
        ];
        expect(settled.outcome).toBe('failed');
        expect(settled.neverCharged).toBe(fault);
      }
    });

    it('books our estimate when an empty answer came without counts', async () => {
      providerWrites({ text: '', finishReason: 'stop' });
      await turn({ paid: PAID_HOLD }, toolTurn());
      expect(mocks.absorbPaid).toHaveBeenCalledWith(
        expect.objectContaining({ providerCostMicrousd: expect.any(Number) }),
      );
      const [[booked]] = mocks.absorbPaid.mock.calls as [[{ providerCostMicrousd: number }]];
      expect(booked.providerCostMicrousd).toBeGreaterThan(0);

      mocks.ledger.clear();
      mocks.journal.length = 0;
      await turn({ free: freeHold(plainTurn()) }, toolTurn());
      const [[{ cost }]] = mocks.settleFree.mock.calls as unknown as [
        [{ cost: { tokenMicrousd: number; absorbedMicrousd: number } }],
      ];
      expect(cost.tokenMicrousd).toBe(0);
      expect(cost.absorbedMicrousd).toBeGreaterThan(0);
    });

    describe('because the person stopped it while the model thought', () => {
      const thought: ProviderStep = {
        text: '',
        thinking: 'Let me see. '.repeat(60),
        stopped: true,
      };
      const spendTheDay = () =>
        staysUncharged({
          userId: 'user-1',
          turnId: 'an-earlier-turn',
          costMicrousd: unchargedDayMicrousd('enterprise'),
          allowanceMicrousd: 1,
        });

      it('books our estimate and charges nothing while the day allows it', async () => {
        providerWrites(thought);
        await turn({ paid: PAID_HOLD }, toolTurn());

        expect(mocks.absorbPaid).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ reason: 'attempt_abandoned' }),
        );
        const [[booked]] = mocks.absorbPaid.mock.calls as [[{ providerCostMicrousd: number }]];
        expect(booked.providerCostMicrousd).toBeGreaterThan(0);
        expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
        );
      });

      it('charges what it used after that', async () => {
        await spendTheDay();
        providerWrites(thought);
        await turn({ paid: PAID_HOLD }, toolTurn());

        expect(mocks.absorbPaid).not.toHaveBeenCalled();
        const [[settled]] = mocks.finalize.mock.calls as unknown as [
          [{ outcome: string; actualCostMicrousd: number }],
        ];
        expect(settled.outcome).toBe('completed');
        expect(settled.actualCostMicrousd).toBeGreaterThan(0);
      });

      it('hands the whole cost of a Free turn to its settlement', async () => {
        await spendTheDay();
        providerWrites(thought);
        await turn({ free: freeHold(plainTurn()) }, toolTurn());

        const [[{ cost }]] = mocks.settleFree.mock.calls as unknown as [
          [{ cost: { tokenMicrousd: number; absorbedMicrousd: number } }],
        ];
        expect(cost.tokenMicrousd).toBe(0);
        expect(cost.absorbedMicrousd).toBeGreaterThan(0);
      });
    });

    it('charges a developer API call whose answer is empty, as before', async () => {
      providerWrites({ text: '', usage: SPENT, finishReason: 'stop' });
      await turn({ paid: PAID_HOLD }, toolTurn({ chatSurface: 'api' }));

      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'completed', usage: expect.objectContaining(SPENT) }),
      );
    });

    it('charges half an answer that broke off, as before', async () => {
      providerWrites({ text: PROSE, usage: SPENT, breaks: true });
      await turn({ paid: PAID_HOLD }, toolTurn());

      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'completed', usage: expect.objectContaining(SPENT) }),
      );
      expect(mocks.finalize).not.toHaveBeenCalledWith(
        expect.objectContaining({ actualCostMicrousd: 0 }),
      );
    });

    it('charges a developer API caller who left no room for an answer, as before', async () => {
      providerWrites({ text: '', usage: SPENT, finishReason: 'length' });
      const processed = toolTurn({ chatSurface: 'api' });
      processed.chatRequest.max_tokens = 1;
      await turn({ paid: PAID_HOLD }, processed);

      expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'completed', usage: expect.objectContaining(SPENT) }),
      );
    });
  });
});
