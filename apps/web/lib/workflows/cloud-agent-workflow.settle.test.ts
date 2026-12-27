import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  query: vi.fn(),
  usage: vi.fn(),
  finalize: vi.fn(),
  settleFreeTrial: vi.fn(),
  autoMemory: vi.fn(),
  transition: vi.fn(),
  completeCheckpoint: vi.fn(),
  assistantText: vi.fn(),
  recordRunUsage: vi.fn(),
  summarize: vi.fn(),
  observedTurnCost: vi.fn(),
  observeFreeLane: vi.fn(),
}));

const db = {
  execute: mocks.execute,
  query: mocks.query,
  transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(db)),
  withUser: vi.fn(),
  dispose: vi.fn(),
};

vi.mock('workflow', () => ({
  FatalError: class FatalError extends Error {},
  RetryableError: class RetryableError extends Error {},
  getWritable: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => db }));
vi.mock('@/lib/services/research-report-settlement', () => ({
  readRunResearchReport: vi.fn(async () => null),
  recordResearchRunSettledCost: vi.fn(async () => true),
}));
vi.mock('@/lib/services/cloud-agent-execution-service', () => ({
  markCloudAgentProviderOperationAbsorbed: vi.fn(async () => undefined),
  getCloudAgentExecutionUsage: mocks.usage,
  summarizeCloudAgentRunOutcome: mocks.summarize,
  OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS: 30,
  claimCloudAgentExecutionOperation: vi.fn(),
  completeCloudAgentExecutionOperation: vi.fn(),
  failCloudAgentExecutionOperation: vi.fn(),
  fingerprintCloudAgentOperation: vi.fn(),
  renewCloudAgentExecutionOperationLease: vi.fn(),
}));
vi.mock('@/lib/services/managed-usage-accounting-service', () => ({
  finalizeObservedManagedUsage: mocks.finalize,
  calculateObservedProviderUsageCostDollars: () => 0.0042,
  createObservedProviderUsage: vi.fn(),
  mergeObservedProviderUsage: vi.fn(),
  addToolSpend: vi.fn(),
  addAbsorbedSpend: vi.fn(),
  observedTurnCost: mocks.observedTurnCost,
  absorbedTurnCost: () => ({ tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 14_200 }),
}));
type FreeLaneStateModule = typeof import('@/lib/services/free-lane/runtime-state-service');
vi.mock('@/lib/services/free-lane/runtime-state-service', async (importOriginal) => ({
  ...(await importOriginal<FreeLaneStateModule>()),
  observeFreeLaneSettlement: mocks.observeFreeLane,
}));
vi.mock('@/lib/services/free-trial-service', () => ({
  FREE_BUDGET_REACHED_ERROR_CLASS: 'free_trial_token_budget_reached',
  settleFreeTrialRequest: mocks.settleFreeTrial,
  applyFreeTrialProviderBudget: vi.fn(),
}));
vi.mock('@/lib/services/managed-auto-memory-service', () => ({
  recordManagedAutoMemoryTurn: mocks.autoMemory,
}));
vi.mock('@/lib/services/cloud-agent-run-service', () => ({
  takeCloudAgentRunSteers: vi.fn(async () => []),
  saveCloudAgentDeviceCheckpoint: vi.fn(),
  saveCloudAgentCallerCheckpoint: vi.fn(),
  appendCloudAgentEvent: vi.fn(),
  appendCloudAgentEvents: vi.fn(),
  completeCloudAgentApprovalCheckpoint: mocks.completeCheckpoint,
  getCloudAgentRun: vi.fn(),
  isCloudAgentRunCancellationRequested: vi.fn(),
  cloudAgentWorkflowStopRequested: vi.fn(async () => null),
  isCloudAgentRunPauseRequested: vi.fn(async () => false),
  saveCloudAgentPauseCheckpoint: vi.fn(),
  readCloudAgentRunAssistantText: mocks.assistantText,
  recordCloudAgentRunSettledUsage: mocks.recordRunUsage,
  saveCloudAgentApprovalCheckpoint: vi.fn(),
  saveCloudAgentInputCheckpoint: vi.fn(),
  transitionCloudAgentRun: mocks.transition,
}));

import {
  PARTIAL_COMPLETION_HEADING,
  settleWorkflowInvocation,
} from './steps/settle-workflow-invocation';
import {
  UNCONFIRMED_STEP_MESSAGE,
  UNFINISHED_MODEL_STEP_MESSAGE,
  UNFINISHED_TOOL_STEP_MESSAGE,
} from '@/app/api/llm/v1/chat/completions/lib/upstream-error-copy';
import { readPersistedAssistantTurn } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence';
import type { CloudAgentWorkflowInput } from './cloud-agent-workflow-input';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  parseInteractiveCardDelta,
} from '@agiworkforce/cloud-contracts';

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000003';
const ASSISTANT_MESSAGE_ID = '0190a000-0000-7000-8000-000000000004';

function makeInput(
  overrides: Partial<CloudAgentWorkflowInput['processed']> = {},
): CloudAgentWorkflowInput {
  return {
    version: 1,
    runId: RUN_ID,
    userId: 'user-1',
    processed: {
      requestId: 'agi.chat.desktop.send.turn-1',
      chatRequest: { model: 'claude-test', messages: [], work_mode: 'agiwork' },
      conversationId: CONVERSATION_ID,
      assistantMessageId: ASSISTANT_MESSAGE_ID,
      requestedModel: 'claude-test',
      provider: 'anthropic',
      llmRequest: { model: 'claude-test', messages: [], max_tokens: 4096 },
      ...overrides,
    } as unknown as CloudAgentWorkflowInput['processed'],
    billing: {
      kind: 'managed' as const,
      userId: 'user-1',
      idempotencyKey: 'agi.chat.desktop.turn-1',
      requestHash: 'hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000002',
      estimatedCostCents: 12,
    },
    mcpTools: [],
    approvalMode: 'manual',
  };
}

function persistedTurn() {
  const call = mocks.execute.mock.calls.find(([sql]) =>
    String(sql).includes('insert into web_messages'),
  );
  if (!call) return null;
  const params = call[1] as unknown[];
  return {
    messageId: params[0],
    conversationId: params[1],
    content: params[2],
    model: params[3],
    provider: params[4],
    inputTokens: params[5],
    outputTokens: params[6],
    metadata: JSON.parse(String(params[7])) as Record<string, unknown>,
  };
}

describe('durable cloud agent workflow settlement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // A conversation that has never branched: the single-statement write.
    mocks.query.mockResolvedValue([{ active_leaf_message_id: null }]);
    mocks.summarize.mockResolvedValue({
      status: 'completed',
      outcomes: [],
      failures: [],
      unresolved: [],
      superseded: [],
    });
    mocks.usage.mockResolvedValue({
      providerCalls: 2,
      inputTokens: 1_200,
      outputTokens: 340,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 96,
    });
    mocks.finalize.mockResolvedValue({
      requestStatus: 'completed',
      operationResult: 'finalized',
      settlementStatus: 'succeeded',
      actualCostCents: 37,
    });
    mocks.observedTurnCost.mockReturnValue({ tokenMicrousd: 4_200, toolMicrousd: 10_000 });
    mocks.assistantText.mockResolvedValue({
      text: 'The audit is clean.',
      lastSequence: 41,
      interactiveCards: [],
    });
    mocks.execute.mockResolvedValue(undefined);
  });

  it.each(['managed', 'free_trial'] as const)(
    'settles prior observed %s spend and fails the predecessor after policy refusal',
    async (kind) => {
      const input = makeInput();
      input.predecessorApproval = {
        checkpointId: '0190a000-0000-7000-8000-000000000005',
        leaseToken: '0190a000-0000-7000-8000-000000000006',
      };
      if (kind === 'free_trial') {
        input.billing = {
          kind: 'free_trial',
          userId: 'user-1',
          requestId: 'agi.chat.desktop.turn-1',
          reservedMicrousd: 20_000,
        };
      }
      await settleWorkflowInvocation(input, 'failed', undefined, 'context_policy_restart_required');
      const attempt = { outcome: 'failed', errorClass: 'context_policy_restart_required' };
      if (kind === 'managed') {
        expect(mocks.finalize).toHaveBeenCalledWith(
          expect.objectContaining({
            attempt,
            usage: expect.objectContaining({
              providerCalls: 2,
              inputTokens: 1_200,
              outputTokens: 340,
            }),
          }),
        );
      } else {
        expect(mocks.settleFreeTrial).toHaveBeenCalledWith(
          expect.objectContaining({
            outcome: 'failed',
            attempt,
            cost: { tokenMicrousd: 4_200, toolMicrousd: 10_000 },
            usage: expect.objectContaining({ promptTokens: 1_200, completionTokens: 340 }),
          }),
        );
      }
      expect(mocks.completeCheckpoint).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        ...input.predecessorApproval,
        outcome: 'failed',
      });
      expect(mocks.transition).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        runId: RUN_ID,
        state: 'failed',
      });
    },
  );

  describe('a turn the provider blocked before any content', () => {
    const declined = { safetyDeclined: true };

    it('bills reported usage under the block, shows a finished turn, and starts no auto-memory', async () => {
      await settleWorkflowInvocation(makeInput(), 'completed', undefined, undefined, declined);

      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'cloud_agent_workflow_failed',
          cancelled: true,
          attempt: { outcome: 'failed', errorClass: 'content_blocked' },
          usage: expect.objectContaining({ providerCalls: 2, inputTokens: 1_200 }),
        }),
      );
      expect(mocks.autoMemory).not.toHaveBeenCalled();
      expect(mocks.transition).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        runId: RUN_ID,
        state: 'ready_for_review',
      });
      expect(persistedTurn()?.metadata['truncated']).toBe(false);
    });

    it('saves the declined sentence with the finish the client saw, not the journal refusal', async () => {
      mocks.query.mockImplementation(async (sql: string) => {
        if (String(sql).includes('cloud_agent_events')) return [{ reason: 'refusal' }];
        return [{ active_leaf_message_id: null }];
      });

      await settleWorkflowInvocation(makeInput(), 'completed', undefined, undefined, declined);

      expect(persistedTurn()?.metadata['finishReason']).toBe('stop');
    });

    it('keeps the refusal finish of a continued leg that showed no sentence of its own', async () => {
      mocks.query.mockImplementation(async (sql: string) => {
        if (String(sql).includes('cloud_agent_events')) return [{ reason: 'refusal' }];
        return [{ active_leaf_message_id: null }];
      });
      const continued: CloudAgentWorkflowInput = {
        ...makeInput(),
        continuation: {
          eventSessionId: CONVERSATION_ID,
          eventTurnId: 'turn-1',
          initialEventSequence: 5,
          initialCompletedSteps: 1,
          invocationContinuation: true,
        },
      };

      await settleWorkflowInvocation(continued, 'completed', undefined, undefined, {
        safetyDeclined: true,
        declinedSentenceShown: false,
        safetyStopped: true,
      });

      // The journal's refusal, saved as the stopped finish, not the declined sentence's 'stop'.
      expect(persistedTurn()?.metadata['finishReason']).toBe('content_filter');
      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          cancelled: true,
          attempt: { outcome: 'failed', errorClass: 'content_blocked' },
        }),
      );
      expect(mocks.autoMemory).not.toHaveBeenCalled();
    });

    it('releases the hold when the provider reported no usage', async () => {
      mocks.usage.mockResolvedValueOnce({
        providerCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
        reasoningTokens: 0,
      });

      await settleWorkflowInvocation(makeInput(), 'completed', undefined, undefined, declined);

      // `cancelled` with no observed usage is the release path of
      // finalizeObservedManagedUsage (managed-usage-accounting-service.ts).
      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          cancelled: true,
          usage: expect.objectContaining({ providerCalls: 0 }),
        }),
      );
      expect(mocks.autoMemory).not.toHaveBeenCalled();
    });

    it('settles Free the same way', async () => {
      const input = makeInput();
      input.billing = {
        kind: 'free_trial',
        userId: 'user-1',
        requestId: 'agi.chat.desktop.turn-1',
        reservedMicrousd: 20_000,
      };

      await settleWorkflowInvocation(input, 'completed', undefined, undefined, declined);

      expect(mocks.settleFreeTrial).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'failed',
          attempt: { outcome: 'failed', errorClass: 'content_blocked' },
        }),
      );
      expect(mocks.autoMemory).not.toHaveBeenCalled();
    });

    it('leaves an ordinary completed turn as it was', async () => {
      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'cloud_agent_workflow_completed',
          attempt: { outcome: 'completed', errorClass: undefined },
        }),
      );
      expect(mocks.autoMemory).toHaveBeenCalled();
    });
  });

  it('persists the journalled assistant text with a reattachable run reference', async () => {
    await settleWorkflowInvocation(makeInput(), 'completed');

    const turn = persistedTurn();
    expect(turn).not.toBeNull();
    expect(turn).toMatchObject({
      messageId: ASSISTANT_MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      content: 'The audit is clean.',
      model: 'claude-test',
      provider: 'anthropic',
      inputTokens: 1_200,
      outputTokens: 340,
    });
    expect(turn?.metadata['cloudAgentRun']).toEqual({
      runId: RUN_ID,
      runPath: `/api/llm/v1/chat/completions/runs/${RUN_ID}`,
      lastSequence: 41,
      state: 'ready_for_review',
    });
    expect(turn?.metadata['truncated']).toBe(false);
  });

  describe('generated files', () => {
    const FILE_ID = '0190a000-0000-7000-8000-0000000000f1';
    const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const CHECKSUM = 'f27ac13f3ddcc037b5f81a4c5ddebb68ac6d7e19d61d096448481fbab492ebf0';

    function artifactReceipt(sequence: number, overrides: Record<string, unknown> = {}) {
      return {
        envelope: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: CONVERSATION_ID,
          turnId: 'agi.chat.web.send.turn-1',
          sequence,
          emittedAtMs: 1_795_793_318_032,
          event: {
            type: 'artifact-produced',
            artifactId: FILE_ID,
            name: 'Picnic_Grocery_List.docx',
            mimeType: DOCX_MIME,
            uri: `/api/files/${FILE_ID}`,
            sizeBytes: 37_201,
            ...overrides,
          },
        },
        byte_size: 37_201,
        asset_metadata: {
          origin: 'e2b-execution',
          surface: 'file',
          filename: 'Picnic_Grocery_List.docx',
          previewable: true,
          sandboxPath: '/home/user/Picnic_Grocery_List.docx',
          checksumSha256: CHECKSUM,
        },
      };
    }

    function journalReceipts(rows: unknown[]) {
      const reads: unknown[][] = [];
      mocks.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (String(sql).includes("'artifact-produced'")) {
          reads.push(params);
          return rows;
        }
        if (String(sql).includes('cloud_agent_events')) return [{ reason: 'end-turn' }];
        return [{ active_leaf_message_id: null }];
      });
      return reads;
    }

    it('persists the file a detached turn generated from the run journal', async () => {
      const reads = journalReceipts([artifactReceipt(125)]);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(reads).toEqual([[RUN_ID, 'user-1']]);
      expect(persistedTurn()?.metadata['generatedFiles']).toEqual([
        {
          id: FILE_ID,
          fileName: 'Picnic_Grocery_List.docx',
          mimeType: DOCX_MIME,
          uri: `/api/files/${FILE_ID}`,
          byteCount: 37_201,
          kind: 'docx',
          checksumSha256: CHECKSUM,
          surface: 'file',
          previewable: true,
        },
      ]);
      expect(persistedTurn()?.metadata['toolInvocations']).toMatchObject({
        evidenced: ['generatedFiles'],
      });
    });

    it('keeps one entry per file when a later leg replays its receipt', async () => {
      journalReceipts([artifactReceipt(125), artifactReceipt(131)]);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.metadata['generatedFiles']).toHaveLength(1);
    });

    it('drops a receipt the journal cannot vouch for and saves no file key without one', async () => {
      journalReceipts([
        { ...artifactReceipt(125), envelope: { event: { type: 'artifact-produced' } } },
        artifactReceipt(126, { uri: '' }),
      ]);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.content).toBe('The audit is clean.');
      expect(persistedTurn()?.metadata).not.toHaveProperty('generatedFiles');
    });

    it('saves the turn without files when the receipt read fails', async () => {
      mocks.query.mockImplementation(async (sql: string) => {
        if (String(sql).includes("'artifact-produced'")) throw new Error('journal unavailable');
        return [{ active_leaf_message_id: null }];
      });

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.content).toBe('The audit is clean.');
      expect(persistedTurn()?.metadata).not.toHaveProperty('generatedFiles');
    });
  });

  describe('steps and sources', () => {
    const TURN_ID = 'agi.chat.web.send.29987584-14d9-4a5a-ace3-be525c59989d';
    const CALL_ID = 'call_deed9e0dcab944f7af64cc7eb16c8165';
    const SOURCES = [
      { url: 'https://news.microsoft.com/source/exec/satya-nadella/', title: 'Satya Nadella' },
      {
        url: 'https://blogs.microsoft.com/blog/2014/02/04/introducing-microsofts-new-ceo-satya-nadella/',
        title: 'Introducing Microsoft’s new CEO',
      },
      {
        url: 'https://www.sec.gov/Archives/edgar/data/789019/000119312514035080/d669538dex991.htm',
        title: 'MICROSOFT CORP 8-K',
      },
    ].map((source, index) => ({ ...source, snippet: `snippet ${index + 1}`, position: index + 1 }));

    function journalled(sequence: number, event: Record<string, unknown>) {
      return {
        envelope: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: CONVERSATION_ID,
          turnId: TURN_ID,
          sequence,
          emittedAtMs: 1_795_800_212_868 + sequence * 10,
          event,
        },
      };
    }

    // Run 0bbe1254's journal for a detached search turn, cut to the events
    // that shape its steps and sources.
    const SEARCH_RUN = [
      journalled(0, {
        type: 'task-state-changed',
        taskId: TURN_ID,
        state: 'queued',
        summary: 'Task accepted by the agent engine.',
      }),
      journalled(2, { type: 'lifecycle', phase: 'started' }),
      journalled(18, {
        type: 'tool-execution-start',
        toolCallId: CALL_ID,
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching the web',
        input: { query: 'Microsoft CEO', max_results: 4 },
      }),
      journalled(19, {
        type: 'tool-execution-end',
        toolCallId: CALL_ID,
        name: 'web_search',
        output: 'Search results for "Microsoft CEO"',
        isError: false,
        elapsedMs: 412,
      }),
      journalled(20, { type: 'source-list', toolCallId: CALL_ID, sources: SOURCES }),
      journalled(21, { type: 'text-delta', delta: 'Satya Nadella. [1] Since 2014. [3]' }),
      journalled(128, {
        type: 'task-state-changed',
        taskId: TURN_ID,
        state: 'ready_for_review',
        previousState: 'running',
        summary: 'Agent work finished and is ready for review.',
      }),
      journalled(129, { type: 'stop', reason: 'end-turn' }),
    ];

    function runJournal(rows: unknown[] | Error) {
      mocks.query.mockImplementation(async (sql: string) => {
        if (/select envelope\s+from public\.cloud_agent_events/.test(String(sql))) {
          if (rows instanceof Error) throw rows;
          return rows;
        }
        if (String(sql).includes('cloud_agent_events')) return [{ reason: 'end-turn' }];
        return [{ active_leaf_message_id: null }];
      });
      mocks.execute.mockResolvedValue(1);
      mocks.assistantText.mockResolvedValue({
        text: 'Satya Nadella. [1] Since 2014. [3]',
        lastSequence: 129,
        interactiveCards: [],
      });
    }

    function evidencePatch() {
      const call = mocks.execute.mock.calls.find(([sql]) =>
        String(sql).includes("jsonb_build_object('agentActivity'"),
      );
      if (!call) return null;
      const params = call[1] as unknown[];
      return {
        params,
        agentActivity: JSON.parse(String(params[3])) as Record<string, unknown>,
        searchResults:
          params[4] === null
            ? null
            : (JSON.parse(String(params[4])) as Array<Record<string, unknown>>),
      };
    }

    it('saves a detached search turn with its numbered sources and its steps', async () => {
      runJournal(SEARCH_RUN);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.content).toBe('Satya Nadella. [1] Since 2014. [3]');
      const patch = evidencePatch();
      expect(patch?.params.slice(0, 3)).toEqual([ASSISTANT_MESSAGE_ID, CONVERSATION_ID, 'user-1']);
      expect(patch?.searchResults?.map((source) => [source['position'], source['url']])).toEqual([
        [1, SOURCES[0]!.url],
        [3, SOURCES[2]!.url],
        [2, SOURCES[1]!.url],
      ]);
      expect(patch?.agentActivity).toMatchObject({
        turnId: TURN_ID,
        status: 'completed',
        lastSequence: 129,
      });
      expect(patch?.agentActivity['entries']).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'tool',
            toolCallId: CALL_ID,
            name: 'web_search',
            category: 'web-search',
            status: 'completed',
          }),
        ]),
      );
      expect(persistedTurn()?.metadata['toolInvocations']).toMatchObject({
        evidenced: ['searchResults'],
      });
      expect(persistedTurn()?.metadata).not.toHaveProperty('searchResults');
      expect(persistedTurn()?.metadata).not.toHaveProperty('agentActivity');
    });

    it('closes the steps of a turn the journal never stopped, the way the turn ended', async () => {
      runJournal(SEARCH_RUN.slice(0, 5));

      await settleWorkflowInvocation(makeInput(), 'cancelled');

      expect(evidencePatch()?.agentActivity).toMatchObject({ status: 'cancelled' });
    });

    it.each(['awaiting_input', 'paused'] as const)(
      'leaves the steps of a %s turn as the journal left them, for the resume to finish',
      async (outcome) => {
        runJournal(SEARCH_RUN.slice(0, 3));

        await settleWorkflowInvocation(makeInput(), outcome);

        expect(evidencePatch()?.agentActivity).toMatchObject({ status: 'running' });
      },
    );

    it('still saves the answer when the steps cannot be rebuilt', async () => {
      runJournal(new Error('journal unavailable'));

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.content).toBe('Satya Nadella. [1] Since 2014. [3]');
      expect(evidencePatch()).toBeNull();
      expect(mocks.transition).toHaveBeenCalled();
    });

    it('still finishes the run when the steps were rebuilt but could not be written', async () => {
      runJournal(SEARCH_RUN);
      mocks.execute.mockImplementation(async (sql: string) => {
        if (String(sql).includes("jsonb_build_object('agentActivity'")) {
          throw new Error('write refused');
        }
        return 1;
      });

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.content).toBe('Satya Nadella. [1] Since 2014. [3]');
      expect(mocks.transition).toHaveBeenCalled();
    });
  });

  describe('finish reason', () => {
    function journalStop(reason: string | null) {
      mocks.query.mockImplementation(async (sql: string) =>
        String(sql).includes('cloud_agent_events')
          ? reason === null
            ? []
            : [{ reason }]
          : [{ active_leaf_message_id: null }],
      );
    }

    it.each([
      ['end-turn', 'stop'],
      ['stop-sequence', 'stop'],
      ['max-tokens', 'length'],
      ['refusal', 'content_filter'],
      ['error', 'error'],
    ])('records %s from the journalled stop as %s on a completed turn', async (stop, wire) => {
      journalStop(stop);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.metadata['finishReason']).toBe(wire);
    });

    it('reads the journal as the run owner, bound to the owner and organization claims', async () => {
      const ORGANIZATION_ID = '55555555-5555-4555-8555-555555555555';
      const calls: string[] = [];
      mocks.execute.mockImplementation(async (sql: string) => {
        calls.push(String(sql));
        return undefined;
      });
      mocks.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (String(sql).includes('set_config')) {
          calls.push(`claims:${String(params[0])}:${String(params[1])}`);
          return [];
        }
        if (String(sql).includes('cloud_agent_events')) {
          calls.push('journal');
          return [{ reason: 'end-turn' }];
        }
        return [{ active_leaf_message_id: null }];
      });

      await settleWorkflowInvocation(makeInput({ organizationId: ORGANIZATION_ID }), 'completed');

      const journalAt = calls.indexOf('journal');
      expect(journalAt).toBeGreaterThan(-1);
      const bound = calls.slice(0, journalAt);
      expect(bound.at(-2)).toBe('set local role app_rls');
      expect(bound.at(-1)).toBe(`claims:user-1:${ORGANIZATION_ID}`);
    });

    it('records no reason when the journal holds no closing stop or one that is not final', async () => {
      journalStop(null);
      await settleWorkflowInvocation(makeInput(), 'completed');
      expect(persistedTurn()?.metadata).not.toHaveProperty('finishReason');

      mocks.execute.mockClear();
      journalStop('tool-use');
      await settleWorkflowInvocation(makeInput(), 'completed');
      expect(persistedTurn()?.metadata).not.toHaveProperty('finishReason');
    });

    it('saves the turn without a reason when the journal read fails', async () => {
      mocks.query.mockImplementation(async (sql: string) => {
        if (String(sql).includes('cloud_agent_events')) throw new Error('journal unavailable');
        return [{ active_leaf_message_id: null }];
      });

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()).not.toBeNull();
      expect(persistedTurn()?.metadata).not.toHaveProperty('finishReason');
      expect(mocks.transition).toHaveBeenCalled();
    });

    it('marks a turn whose closing stop is an error as truncated', async () => {
      journalStop('error');
      await settleWorkflowInvocation(makeInput(), 'completed');
      expect(persistedTurn()?.metadata['truncated']).toBe(true);

      mocks.execute.mockClear();
      journalStop('end-turn');
      await settleWorkflowInvocation(makeInput(), 'completed');
      expect(persistedTurn()?.metadata['truncated']).toBe(false);
    });

    it('records a failed turn as ending on an error, whatever stop the journal last read', async () => {
      journalStop('end-turn');

      await settleWorkflowInvocation(makeInput(), 'failed');

      expect(persistedTurn()?.metadata).toHaveProperty('finishReason', 'error');
    });

    it.each(['cancelled', 'awaiting_input', 'paused'] as const)(
      'leaves the reason a client saved alone on a %s turn',
      async (outcome) => {
        journalStop('end-turn');

        await settleWorkflowInvocation(makeInput(), outcome);

        expect(persistedTurn()?.metadata).not.toHaveProperty('finishReason');
      },
    );
  });

  // WEB-WORKFLOW-FAILED-LEG-REASON-01: a failed leg is stored as the chat stream
  // stores a provider failure, so a reload shows the failure, not a finished answer.
  describe('how a leg ended', () => {
    const FAILURE = {
      type: 'error',
      message: 'The model provider stopped responding. Try again.',
      code: 'provider_unavailable',
      retryable: true,
      retryAfterSeconds: 30,
    };

    function envelope(sequence: number, event: Record<string, unknown>) {
      return {
        envelope: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: CONVERSATION_ID,
          turnId: 'agi.chat.desktop.send.turn-1',
          sequence,
          emittedAtMs: 1_795_800_212_868 + sequence * 10,
          event,
        },
      };
    }

    function journal(stop: string | null, events: Array<Record<string, unknown>> | Error) {
      mocks.query.mockImplementation(async (sql: string) => {
        if (/select envelope\s+from public\.cloud_agent_events/.test(String(sql))) {
          if (events instanceof Error) throw events;
          return events.map((event, index) => envelope(index, event));
        }
        if (String(sql).includes('cloud_agent_events'))
          return stop === null ? [] : [{ reason: stop }];
        return [{ active_leaf_message_id: null }];
      });
      mocks.assistantText.mockResolvedValue({
        text: 'Half an answ',
        lastSequence: 3,
        interactiveCards: [],
      });
    }

    it('stores a failed leg as cut short by the failure the reader was shown', async () => {
      journal('error', [
        { type: 'text-delta', delta: 'Half an answ' },
        FAILURE,
        { type: 'stop', reason: 'error' },
      ]);

      await settleWorkflowInvocation(makeInput(), 'failed', undefined, 'provider_unavailable');

      const turn = persistedTurn();
      expect(turn?.content).toBe('Half an answ');
      expect(turn?.metadata).toMatchObject({
        truncated: true,
        completionStatus: 'truncated',
        truncationReason: 'stream_failed',
        finishReason: 'error',
        streamError: {
          message: FAILURE.message,
          code: FAILURE.code,
          retryable: true,
          retryAfterSeconds: 30,
        },
      });

      // The resume stream replays the turn from this row: it reads back as the failure.
      mocks.query.mockImplementation(async (sql: string) =>
        String(sql).includes('select m.content, m.model, m.metadata')
          ? [{ content: turn?.content, model: turn?.model, metadata: turn?.metadata }]
          : [],
      );
      await expect(
        readPersistedAssistantTurn({
          userId: 'user-1',
          organizationId: null,
          conversationId: CONVERSATION_ID,
          messageId: ASSISTANT_MESSAGE_ID,
        }),
      ).resolves.toMatchObject({
        truncated: true,
        truncationReason: 'stream_failed',
        finishReason: 'error',
        streamError: { message: FAILURE.message, code: FAILURE.code, retryable: true },
      });
    });

    it('stores the last failure the run journalled', async () => {
      journal('error', [
        { ...FAILURE, message: 'An earlier step failed.', code: 'earlier' },
        { type: 'text-delta', delta: 'Half an answ' },
        FAILURE,
      ]);

      await settleWorkflowInvocation(makeInput(), 'failed');

      expect(persistedTurn()?.metadata['streamError']).toMatchObject({ code: FAILURE.code });
    });

    it('gives a completed leg whose journal closed on an error the same failure', async () => {
      journal('error', [{ type: 'text-delta', delta: 'Half an answ' }, FAILURE]);

      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(persistedTurn()?.metadata).toMatchObject({
        truncated: true,
        truncationReason: 'stream_failed',
        finishReason: 'error',
        streamError: { message: FAILURE.message, code: FAILURE.code },
      });
    });

    it.each([
      ['holds no failure', [{ type: 'text-delta', delta: 'Half an answ' }]],
      ['cannot be read', new Error('journal unavailable')],
    ] as const)(
      'still stores a failed leg as failed when the journal %s, with no invented reason',
      async (_case, events) => {
        journal(null, events instanceof Error ? events : [...events]);

        await settleWorkflowInvocation(makeInput(), 'failed');

        const metadata = persistedTurn()?.metadata;
        expect(metadata).toMatchObject({
          truncated: true,
          truncationReason: 'stream_failed',
          finishReason: 'error',
        });
        expect(metadata).not.toHaveProperty('streamError');
      },
    );

    it.each([
      ['with', [FAILURE, { type: 'stop', reason: 'error' }]],
      ['without', [{ type: 'stop', reason: 'error' }]],
    ] as const)(
      'writes a leg that failed before any text %s a journalled failure as a failure, not an empty reply',
      async (journalled, events) => {
        journal('error', [...events]);
        mocks.assistantText.mockResolvedValue({ text: '', lastSequence: 1, interactiveCards: [] });

        await settleWorkflowInvocation(makeInput(), 'failed');

        const turn = persistedTurn();
        expect(turn?.content).toBe('');
        expect(turn?.metadata).toMatchObject({
          truncated: true,
          truncationReason: 'stream_failed',
          finishReason: 'error',
        });
        if (journalled === 'with') {
          expect(turn?.metadata['streamError']).toMatchObject({ message: FAILURE.message });
        } else {
          expect(turn?.metadata).not.toHaveProperty('streamError');
        }
      },
    );

    it('stores a cancelled leg as stopped, never as the failure an earlier step journalled', async () => {
      journal('cancelled', [{ type: 'text-delta', delta: 'Half an answ' }, FAILURE]);

      await settleWorkflowInvocation(makeInput(), 'cancelled');

      const metadata = persistedTurn()?.metadata;
      expect(metadata).toMatchObject({ truncated: true, truncationReason: 'stream_cancelled' });
      expect(metadata).not.toHaveProperty('finishReason');
      expect(metadata).not.toHaveProperty('streamError');
    });

    it('stores a succeeded leg as finished, with no failure', async () => {
      journal('end-turn', [
        { type: 'text-delta', delta: 'The audit is clean.' },
        { type: 'stop', reason: 'end-turn' },
      ]);

      await settleWorkflowInvocation(makeInput(), 'completed');

      const metadata = persistedTurn()?.metadata;
      expect(metadata).toMatchObject({
        truncated: false,
        truncationReason: null,
        finishReason: 'stop',
      });
      expect(metadata).not.toHaveProperty('streamError');
    });
  });

  it('ends a turn whose steps did not all land as partial, in product copy', async () => {
    mocks.summarize.mockResolvedValue({
      status: 'completed_partial',
      outcomes: [],
      failures: [
        {
          operationKey: 'tool:search:2',
          operationKind: 'tool',
          status: 'failed',
          retrySafety: 'safe',
          reason: 'The search provider refused the query.',
        },
      ],
      unresolved: [
        {
          operationKey: 'tool:post:3',
          operationKind: 'tool',
          status: 'outcome_unknown',
          retrySafety: 'unsafe',
          reason: 'This step reached an external system, but its outcome was never confirmed.',
        },
      ],
    });

    await settleWorkflowInvocation(makeInput(), 'completed');

    expect(mocks.transition).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ runId: RUN_ID, state: 'partial' }),
    );
    const turn = persistedTurn();
    expect(turn?.metadata['cloudAgentRun']).toMatchObject({ state: 'partial' });
    expect(turn?.content).toContain(UNFINISHED_TOOL_STEP_MESSAGE);
    expect(turn?.content).toContain(UNCONFIRMED_STEP_MESSAGE);
    expect(turn?.content).not.toContain('The search provider refused the query.');
  });

  // CHAT-WORKFLOW-RAW-FAILURE-REASON-01: the two reasons the final acceptance
  // run found appended to Android replies, from the server log with the model
  // ids replaced.
  it('never appends a provider or gateway reason to the reply', async () => {
    const gatewayReasons = [
      'OpenRouter not found (404): 404 No endpoints found for vendor-a/model-a. Every candidate endpoint was removed during routing: Filter by Regional Surcharge removed google-vertex/europe, google-vertex/us, azure/us, amazon-bedrock/us-east-1',
      'OpenRouter not found (404): 404 No endpoints found for vendor-b/model-b. Every candidate endpoint was removed during routing: Filter by Guardrails removed google-ai-studio (ZDR violation (account settings)); Filter by Fallback removed google-vertex/global.',
    ];
    mocks.summarize.mockResolvedValue({
      status: 'completed_partial',
      outcomes: [],
      failures: gatewayReasons.map((reason, index) => ({
        operationKey: `provider:${index + 1}`,
        operationKind: 'provider',
        status: 'failed',
        retrySafety: 'unsafe',
        reason,
      })),
      unresolved: [],
      superseded: [],
    });

    await settleWorkflowInvocation(makeInput(), 'completed');

    const content = String(persistedTurn()?.content ?? '');
    expect(content).toContain(UNFINISHED_MODEL_STEP_MESSAGE);
    expect(content.split(UNFINISHED_MODEL_STEP_MESSAGE)).toHaveLength(2);
    for (const raw of ['OpenRouter', '404', 'ZDR', 'endpoint', 'Guardrails']) {
      expect(content).not.toContain(raw);
    }
  });

  it('settles a turn whose only failures were superseded provider attempts as complete', async () => {
    mocks.summarize.mockResolvedValue({
      status: 'completed',
      outcomes: [],
      failures: [],
      unresolved: [],
      superseded: [
        {
          operationKey: 'provider:1',
          operationKind: 'provider',
          status: 'failed',
          retrySafety: 'unsafe',
          reason: 'OpenRouter not found (404): 404 No endpoints found',
        },
      ],
    });

    await settleWorkflowInvocation(makeInput(), 'completed');

    const turn = persistedTurn();
    expect(turn?.metadata['cloudAgentRun']).toMatchObject({ state: 'ready_for_review' });
    expect(turn?.content).not.toContain(PARTIAL_COMPLETION_HEADING);
  });

  it('marks a cancelled turn truncated but still saves what was generated', async () => {
    mocks.assistantText.mockResolvedValue({
      text: 'Half an answ',
      lastSequence: 9,
      interactiveCards: [],
    });

    await settleWorkflowInvocation(makeInput(), 'cancelled');

    const turn = persistedTurn();
    expect(turn?.content).toBe('Half an answ');
    expect(turn?.metadata).toMatchObject({ truncated: true, truncationReason: 'stream_cancelled' });
  });

  it('records a cancelled turn as stopped by the person once it is written and the run is cancelled', async () => {
    await settleWorkflowInvocation(makeInput(), 'cancelled');

    const calls = mocks.execute.mock.calls.map(([sql]) => String(sql));
    const written = calls.findIndex((sql) => sql.includes('insert into web_messages'));
    const stopped = calls.findIndex(
      (sql) => sql.includes('update web_messages') && sql.includes('cancellation_requested_at'),
    );
    expect(written).toBeGreaterThanOrEqual(0);
    expect(stopped).toBeGreaterThan(written);
    expect(mocks.execute.mock.calls[stopped]?.[1]).toEqual([
      RUN_ID,
      'user-1',
      null,
      'stopped',
      'agi.chat.desktop.send.turn-1',
      null,
    ]);
    const cancelled = mocks.transition.mock.calls.findIndex(
      ([, input]) => (input as { state?: string }).state === 'cancelled',
    );
    expect(cancelled).toBeGreaterThanOrEqual(0);
    expect(mocks.execute.mock.invocationCallOrder[stopped]).toBeGreaterThan(
      mocks.transition.mock.invocationCallOrder[cancelled] ?? Number.POSITIVE_INFINITY,
    );
  });

  it.each(['completed', 'failed', 'awaiting_input', 'paused'] as const)(
    'records no stop on a %s turn',
    async (outcome) => {
      await settleWorkflowInvocation(makeInput(), outcome);

      expect(
        mocks.execute.mock.calls.some(([sql]) => String(sql).includes('cancellation_requested_at')),
      ).toBe(false);
    },
  );

  it('persists partial text un-truncated while a run waits on approval', async () => {
    mocks.assistantText.mockResolvedValue({
      text: 'I need to run a command',
      lastSequence: 17,
      interactiveCards: [],
    });

    await settleWorkflowInvocation(makeInput(), 'awaiting_input');

    const turn = persistedTurn();
    expect(turn?.content).toBe('I need to run a command');
    expect(turn?.metadata['truncated']).toBe(false);
    expect(turn?.metadata['cloudAgentRun']).toMatchObject({
      lastSequence: 17,
      state: 'awaiting_input',
    });
    expect(mocks.transition).not.toHaveBeenCalled();
  });

  it('keeps a paused run paused and points its saved turn at the paused run', async () => {
    mocks.assistantText.mockResolvedValue({
      text: 'Found three competitors so far',
      lastSequence: 21,
      interactiveCards: [],
    });

    await settleWorkflowInvocation(makeInput(), 'paused');

    const turn = persistedTurn();
    expect(turn?.metadata['truncated']).toBe(false);
    expect(turn?.metadata['cloudAgentRun']).toMatchObject({ lastSequence: 21, state: 'paused' });
    expect(mocks.transition).not.toHaveBeenCalled();
    expect(mocks.autoMemory).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'cancelled' }),
    );
  });

  it('persists validated interactive cards recovered from durable tool receipts', async () => {
    const card = parseInteractiveCardDelta({
      card: {
        schemaVersion: 1,
        cardId: 'tool-call-map-fixture',
        kind: 'map-search.v1',
        createdAt: '2026-08-11T00:00:00.000Z',
        fallback: { headline: 'Map search', text: 'Map search: coffee near Austin' },
        producedBy: { toolCallId: 'tool-call-map-fixture', toolName: 'search_maps' },
        body: {
          title: 'Coffee near Austin',
          query: 'coffee near Austin',
          actions: [
            {
              provider: 'openstreetmap',
              label: 'Open in OpenStreetMap',
              url: 'https://www.openstreetmap.org/search?query=coffee%20near%20Austin',
            },
          ],
        },
      },
    });
    if (!card) throw new Error('card fixture did not parse');
    mocks.assistantText.mockResolvedValue({
      text: 'Choose a map provider.',
      lastSequence: 12,
      interactiveCards: [card],
    });

    await settleWorkflowInvocation(makeInput(), 'completed');

    expect(persistedTurn()?.metadata['interactiveCards']).toEqual([card]);
  });

  it('writes the same row under the same id when a retried step settles twice', async () => {
    // The database counts the row it saved. Without a count the save looks lost and is made again.
    mocks.execute.mockResolvedValue(1);
    await settleWorkflowInvocation(makeInput(), 'completed');
    await settleWorkflowInvocation(makeInput(), 'completed');

    const writes = mocks.execute.mock.calls.filter(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    expect(writes).toHaveLength(2);
    expect(writes[0]?.[1]).toEqual(writes[1]?.[1]);
    expect(String(writes[0]?.[0])).toContain('on conflict (id) do update');
  });

  /**
   * The rotated route has to reach settlement, not merely the stream.
   *
   * `execute-cloud-agent-invocation.ts` keeps a serving view of the request the
   * way the inline transport does, and hands it here. Without it a turn the
   * gateway refused and another route answered was billed to the refusing
   * provider and shown to the user under a model that never replied.
   */
  it('attributes the turn to the route managed failover rotated onto', async () => {
    const input = makeInput();
    const serving = {
      ...input.processed,
      provider: 'google',
      chatRequest: { ...input.processed.chatRequest, model: 'rotated-model' },
      llmRequest: { ...input.processed.llmRequest, model: 'rotated-model' },
      usedFallback: true,
      fallbackReason: 'managed_failover',
    } as unknown as Parameters<typeof settleWorkflowInvocation>[2];

    await settleWorkflowInvocation(input, 'completed', serving);

    expect(persistedTurn()).toMatchObject({ provider: 'google', model: 'rotated-model' });
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'google', model: 'rotated-model' }),
    );
  });

  it('attributes the turn to the opening route when nothing rotated', async () => {
    await settleWorkflowInvocation(makeInput(), 'completed');

    expect(persistedTurn()).toMatchObject({ provider: 'anthropic', model: 'claude-test' });
    expect(mocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'anthropic', model: 'claude-test' }),
    );
  });

  it('skips persistence when the caller supplied no assistant message id', async () => {
    await settleWorkflowInvocation(makeInput({ assistantMessageId: undefined }), 'completed');

    expect(persistedTurn()).toBeNull();
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect(mocks.transition).toHaveBeenCalledTimes(1);
  });

  it('records the charged cost and observed usage on the run under its billing key', async () => {
    await settleWorkflowInvocation(makeInput(), 'completed');

    expect(mocks.recordRunUsage).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      billingIdempotencyKey: 'agi.chat.desktop.turn-1',
      usage: {
        providerCalls: 2,
        inputTokens: 1_200,
        outputTokens: 340,
        reasoningTokens: 96,
        costCents: 37,
        fundedByCredits: false,
      },
    });
  });

  it('records how the attempt ended, and nothing for a turn that only paused', async () => {
    await settleWorkflowInvocation(makeInput(), 'failed', undefined, 'provider_rate_limited');
    expect(mocks.finalize).toHaveBeenLastCalledWith(
      expect.objectContaining({
        attempt: { outcome: 'failed', errorClass: 'provider_rate_limited' },
      }),
    );

    await settleWorkflowInvocation(makeInput(), 'cancelled');
    expect(mocks.finalize).toHaveBeenLastCalledWith(
      expect.objectContaining({ attempt: { outcome: 'cancelled', errorClass: undefined } }),
    );

    await settleWorkflowInvocation(makeInput(), 'awaiting_input');
    expect(mocks.finalize).toHaveBeenLastCalledWith(expect.objectContaining({ attempt: null }));
  });

  it('releases, rather than charging the reservation for, a failed turn with no observed usage', async () => {
    await settleWorkflowInvocation(makeInput(), 'failed', undefined, 'provider_error');
    expect(mocks.finalize).toHaveBeenLastCalledWith(expect.objectContaining({ cancelled: true }));

    await settleWorkflowInvocation(makeInput(), 'cancelled');
    expect(mocks.finalize).toHaveBeenLastCalledWith(expect.objectContaining({ cancelled: true }));

    for (const outcome of ['completed', 'awaiting_input', 'paused'] as const) {
      await settleWorkflowInvocation(makeInput(), outcome);
      expect(mocks.finalize).toHaveBeenLastCalledWith(
        expect.objectContaining({ cancelled: false }),
      );
    }
  });

  it('does not charge the failure of a turn without tools, and still charges a stopped one', async () => {
    const plain = makeInput({ answersWithoutTools: true });
    await settleWorkflowInvocation(plain, 'failed', undefined, 'provider_error');
    expect(mocks.finalize).toHaveBeenLastCalledWith(expect.objectContaining({ uncharged: true }));

    for (const outcome of ['cancelled', 'completed'] as const) {
      await settleWorkflowInvocation(plain, outcome);
      expect(mocks.finalize.mock.lastCall?.[0]).not.toHaveProperty('uncharged');
    }

    const free = makeInput({ answersWithoutTools: true });
    free.billing = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi.chat.web.turn-1',
      reservedMicrousd: 20_000,
    };
    await settleWorkflowInvocation(free, 'failed', undefined, 'provider_error');
    expect(mocks.settleFreeTrial).toHaveBeenLastCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 14_200 },
      }),
    );
  });

  it('charges what a turn without tools was given before our own limit stopped it', async () => {
    const free = makeInput({ answersWithoutTools: true });
    free.billing = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi.chat.web.turn-1',
      reservedMicrousd: 20_000,
    };
    for (const code of ['free_trial_token_budget_reached', 'free_promotion_turn_limit']) {
      await settleWorkflowInvocation(free, 'failed', undefined, code);
      expect(mocks.settleFreeTrial).toHaveBeenLastCalledWith(
        expect.objectContaining({ cost: { tokenMicrousd: 4_200, toolMicrousd: 10_000 } }),
      );
    }
  });

  it('counts what a Free lane turn used against the route that served it', async () => {
    const input = makeInput({ freeLane: { dispatchedRouteId: 'lane/route' } } as never);
    await settleWorkflowInvocation(input, 'completed');
    await settleWorkflowInvocation(input, 'failed');
    await settleWorkflowInvocation(makeInput(), 'completed');

    const observed = (succeeded: boolean) => [
      { routeId: 'lane/route', usage: { inputTokens: 1_200, outputTokens: 340 }, succeeded },
    ];
    expect(mocks.observeFreeLane.mock.calls).toEqual([observed(true), observed(false)]);
  });

  it('settles a turn without tools the provider blocked as a block', async () => {
    await settleWorkflowInvocation(
      makeInput({ answersWithoutTools: true }),
      'completed',
      undefined,
      undefined,
      { safetyDeclined: true },
    );
    expect(mocks.finalize.mock.lastCall?.[0]).not.toHaveProperty('uncharged');
  });

  it('prices a run that was cancelled before any provider call at zero', async () => {
    mocks.usage.mockResolvedValue({
      providerCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    });
    mocks.finalize.mockResolvedValue({
      requestStatus: 'released',
      operationResult: 'finalized',
      settlementStatus: null,
      actualCostCents: 0,
    });

    await settleWorkflowInvocation(makeInput(), 'cancelled');

    expect(mocks.recordRunUsage).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ usage: expect.objectContaining({ costCents: 0 }) }),
    );
  });

  it('releases a failed turn the provider never billed, the way the inline stream does', async () => {
    await settleWorkflowInvocation(makeInput(), 'failed');
    expect(mocks.finalize).toHaveBeenCalledWith(expect.objectContaining({ cancelled: true }));

    mocks.finalize.mockClear();
    await settleWorkflowInvocation(makeInput(), 'completed');
    expect(mocks.finalize).toHaveBeenCalledWith(expect.objectContaining({ cancelled: false }));
  });

  it('never persists a Temporary Chat turn', async () => {
    await settleWorkflowInvocation(makeInput({ conversationIsTemporary: true }), 'completed');

    expect(persistedTurn()).toBeNull();
    expect(mocks.assistantText).not.toHaveBeenCalled();
  });

  /**
   * AGI-126. Making the DEFAULT tier durable is not the same as making it
   * unlimited. Before the billing discriminant, `settleWorkflowInvocation`
   * spread `input.billing` into a managed reservation unconditionally, so a
   * durable free turn would have been finalized against a managed reservation
   * that does not exist while its free reservation row was never released --
   * the free budget would have leaked a little on every turn and the tier's
   * cap would never have been reached.
   */
  describe('free-trial durable settlement', () => {
    function freeInput(): CloudAgentWorkflowInput {
      return {
        ...makeInput(),
        billing: {
          kind: 'free_trial',
          userId: 'user-1',
          requestId: 'agi.chat.web.send.free-turn-1',
          reservedMicrousd: 5_000,
        },
      };
    }

    it('releases the free reservation and never touches managed billing', async () => {
      await settleWorkflowInvocation(freeInput(), 'completed');

      expect(mocks.observedTurnCost).toHaveBeenCalledWith(
        expect.objectContaining({ inputTokens: 1_200, outputTokens: 340 }),
        { provider: 'anthropic', model: 'claude-test' },
      );

      expect(mocks.finalize).not.toHaveBeenCalled();
      expect(mocks.settleFreeTrial).toHaveBeenCalledTimes(1);
      expect(mocks.settleFreeTrial).toHaveBeenCalledWith({
        reservation: {
          kind: 'free_trial',
          userId: 'user-1',
          requestId: 'agi.chat.web.send.free-turn-1',
          reservedMicrousd: 5_000,
        },
        outcome: 'completed',
        attempt: { outcome: 'completed' },
        provider: 'anthropic',
        model: 'claude-test',
        cost: { tokenMicrousd: 4_200, toolMicrousd: 10_000 },
        usage: {
          promptTokens: 1_200,
          completionTokens: 340,
          totalTokens: 1_540,
          cacheReadInputTokens: 0,
          cacheCreationInputTokens: 0,
          cacheCreation1hInputTokens: 0,
        },
      });
    });

    it('reads and records the operation ledger under the free request id', async () => {
      await settleWorkflowInvocation(freeInput(), 'completed');

      expect(mocks.usage).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        runId: RUN_ID,
        billingIdempotencyKey: 'agi.chat.web.send.free-turn-1',
      });
      // Free turns are budgeted in micro-USD, not billed in cents, so the run
      // records no charged cost -- the same `null` the inline free path records.
      expect(mocks.recordRunUsage).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        runId: RUN_ID,
        billingIdempotencyKey: 'agi.chat.web.send.free-turn-1',
        usage: {
          providerCalls: 2,
          inputTokens: 1_200,
          outputTokens: 340,
          reasoningTokens: 96,
          costCents: null,
        },
      });
    });

    it('settles a free turn parked on an approval so its budget is not held hostage', async () => {
      await settleWorkflowInvocation(freeInput(), 'awaiting_input');

      expect(mocks.settleFreeTrial).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'completed' }),
      );
      expect(mocks.finalize).not.toHaveBeenCalled();
    });

    it('settles a free turn the user paused so its budget is released until they resume', async () => {
      await settleWorkflowInvocation(freeInput(), 'paused');

      expect(mocks.settleFreeTrial).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'completed' }),
      );
    });

    it('propagates a cancelled free turn as cancelled, not as a completed charge', async () => {
      await settleWorkflowInvocation(freeInput(), 'cancelled');

      expect(mocks.settleFreeTrial).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'cancelled' }),
      );
    });

    it('leaves the managed path untouched: a managed turn never settles as free', async () => {
      await settleWorkflowInvocation(makeInput(), 'completed');

      expect(mocks.settleFreeTrial).not.toHaveBeenCalled();
      expect(mocks.finalize).toHaveBeenCalledTimes(1);
    });
  });
});
