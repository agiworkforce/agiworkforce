import { beforeEach, describe, expect, it, vi } from 'vitest';

type NextServerModule = typeof import('next/server');

/**
 * The durable workflow serves nearly every plain web chat turn on a model that
 * can call tools. Its settle step must give such a turn an eligible ads facts
 * row, and every other kind of turn an ineligible one or none.
 */
const mocks = vi.hoisted(() => ({
  journal: [] as unknown[],
  calls: [] as Array<{ sql: string; params: unknown[] }>,
  definitions: vi.fn(async (): Promise<unknown[]> => []),
  afterTasks: [] as Array<() => unknown>,
  summarize: vi.fn(),
}));

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const db = {
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    mocks.calls.push({ sql, params });
    if (/select envelope\s+from public\.cloud_agent_events/.test(sql)) return mocks.journal;
    if (/cloud_agent_events/.test(sql)) return [];
    if (/select active_leaf_message_id/.test(sql)) return [{ active_leaf_message_id: null }];
    if (/insert into public\.ad_turn_facts/.test(sql)) return [{ message_id: params[0] }];
    return [];
  }),
  execute: vi.fn(async (sql: string, params: unknown[] = []) => {
    mocks.calls.push({ sql, params });
    return /insert into web_messages/.test(sql) ? 1 : 0;
  }),
  transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) => run(db)),
  withUser: vi.fn(),
  dispose: vi.fn(),
};

vi.mock('workflow', () => ({
  FatalError: class FatalError extends Error {},
  RetryableError: class RetryableError extends Error {},
  getWritable: vi.fn(),
}));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getActiveFlagDefinitions: mocks.definitions,
  getSubjectOverrides: vi.fn(async () => []),
}));
type ServerModule = typeof import('next/server');
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: vi.fn((task: () => unknown) => {
    mocks.afterTasks.push(task);
  }),
}));
vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts',
  async (importOriginal) => ({
    ...(await importOriginal<ServerModule>()),
    scheduleArtifactIndexing: vi.fn(),
  }),
);
vi.mock('@/lib/services/research-report-settlement', () => ({
  readRunResearchReport: vi.fn(async () => null),
  recordResearchRunSettledCost: vi.fn(async () => true),
}));
type CloudAgentExecutionServiceModule =
  typeof import('@/lib/services/cloud-agent-execution-service');
vi.mock('@/lib/services/cloud-agent-execution-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentExecutionServiceModule>()),
  getCloudAgentExecutionUsage: vi.fn(async () => ({
    providerCalls: 1,
    inputTokens: 100,
    outputTokens: 20,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    cacheWrite1hTokens: 0,
    reasoningTokens: 0,
  })),
  summarizeCloudAgentRunOutcome: mocks.summarize,
}));
type ManagedUsageAccountingServiceModule =
  typeof import('@/lib/services/managed-usage-accounting-service');
vi.mock('@/lib/services/managed-usage-accounting-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageAccountingServiceModule>()),
  finalizeObservedManagedUsage: vi.fn(async () => ({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostCents: 1,
  })),
  observedTurnCost: vi.fn(() => ({ tokenMicrousd: 0, toolMicrousd: 0 })),
}));
type FreeTrialServiceModule = typeof import('@/lib/services/free-trial-service');
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialServiceModule>()),
  settleFreeTrialRequest: vi.fn(),
}));
vi.mock('@/lib/services/managed-auto-memory-service', () => ({
  recordManagedAutoMemoryTurn: vi.fn(async () => undefined),
}));
type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  completeCloudAgentApprovalCheckpoint: vi.fn(async () => undefined),
  readCloudAgentRunAssistantText: vi.fn(async () => ({
    text: 'Paris is the capital.',
    lastSequence: 9,
    interactiveCards: [],
  })),
  recordCloudAgentRunSettledUsage: vi.fn(async () => undefined),
  transitionCloudAgentRun: vi.fn(async () => undefined),
}));

import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';

import { adTurnFactsEligible, type AdTurnFactsRow } from '@/lib/ads/eligibility';
import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';

import type { CloudAgentWorkflowInput } from './cloud-agent-workflow-input';
import {
  settleWorkflowInvocation,
  type WorkflowTerminalOutcome,
} from './steps/settle-workflow-invocation';

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000003';
const MESSAGE_ID = '0190a000-0000-7000-8000-000000000004';
const USER_ID = 'user-1';

const SERVING_ON: FlagDefinition = {
  ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
  defaultVariant: 'on',
  version: 1,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function journalled(sequence: number, event: Record<string, unknown>) {
  return {
    envelope: {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: CONVERSATION_ID,
      turnId: 'turn-1',
      sequence,
      emittedAtMs: 1_795_800_212_868 + sequence * 10,
      event,
    },
  };
}

const TEXT = journalled(1, { type: 'text-delta', delta: 'Paris is the capital.' });
const STOP = journalled(9, { type: 'stop', reason: 'end-turn' });
const MEMORY_CALL = [
  journalled(2, {
    type: 'tool-execution-start',
    toolCallId: 'call-1',
    name: 'memory_search',
    category: 'memory',
    summary: 'Checking memory',
    input: { query: 'home town' },
  }),
  journalled(3, {
    type: 'tool-execution-end',
    toolCallId: 'call-1',
    name: 'memory_search',
    output: 'No memories matched.',
    isError: false,
    elapsedMs: 40,
  }),
];

/**
 * A plain chat turn as the chat route hands it to the workflow: card, memory and
 * schedule tools offered on every turn, none of them used.
 */
function input(
  processed: Record<string, unknown> = {},
  extra: Partial<CloudAgentWorkflowInput> = {},
): CloudAgentWorkflowInput {
  return {
    version: 1,
    runId: RUN_ID,
    userId: USER_ID,
    processed: {
      requestId: 'agi.chat.web.send.turn-1',
      chatSurface: 'web',
      killSwitchSubject: {
        userId: USER_ID,
        workspaceId: null,
        role: null,
        plan: 'free',
        region: null,
        country: null,
        surface: 'web',
        clientVersion: null,
      },
      organizationId: null,
      conversationId: CONVERSATION_ID,
      conversationIsTemporary: false,
      assistantMessageId: MESSAGE_ID,
      subscriptionTier: 'free',
      resolvedTaskType: 'general',
      workModeResolution: {
        requested: undefined,
        resolved: 'chat',
        autoPromoted: false,
        withheld: null,
      },
      researchMode: false,
      googleUserData: false,
      healthSpaceProjectId: null,
      turnAttachments: [],
      memoryInContext: false,
      zeroDataRetentionOnly: false,
      chatRequest: { model: 'claude-test', messages: [{ role: 'user', content: 'Capital?' }] },
      requestedModel: 'claude-test',
      provider: 'anthropic',
      llmRequest: {
        model: 'claude-test',
        messages: [],
        max_tokens: 1024,
        tools: [{ function: { name: 'get_weather' } }, { function: { name: 'memory_search' } }],
      },
      ...processed,
    } as unknown as CloudAgentWorkflowInput['processed'],
    billing: {
      kind: 'managed',
      userId: USER_ID,
      idempotencyKey: 'agi.chat.web.turn-1',
      requestHash: 'hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000002',
      estimatedCostCents: 1,
    },
    mcpTools: [],
    approvalMode: 'manual',
    ...extra,
  };
}

function factsRows(): AdTurnFactsRow[] {
  return mocks.calls
    .filter((call) => /insert into public\.ad_turn_facts/.test(call.sql))
    .map((call) => {
      const columns =
        /\(([^)]+)\)\s+values/
          .exec(call.sql)?.[1]
          ?.split(',')
          .map((name) => name.trim()) ?? [];
      return Object.fromEntries(
        columns.map((name, index) => [name, call.params[index]]),
      ) as unknown as AdTurnFactsRow;
    });
}

async function settle(
  turn: CloudAgentWorkflowInput,
  journal: unknown[] = [TEXT, STOP],
  outcome: WorkflowTerminalOutcome = 'completed',
): Promise<AdTurnFactsRow[]> {
  mocks.journal = journal;
  await settleWorkflowInvocation(turn, outcome);
  await Promise.all(mocks.afterTasks.splice(0).map((task) => task()));
  return factsRows();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.afterTasks.length = 0;
  mocks.definitions.mockImplementation(async () => [SERVING_ON]);
  mocks.summarize.mockResolvedValue({
    status: 'completed',
    outcomes: [],
    failures: [],
    unresolved: [],
  });
});

describe('ads turn facts from the durable workflow', () => {
  it('gives a plain chat turn that was offered tools and used none an eligible row', async () => {
    const rows = await settle(input());

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ cloud_run: false, tool_used: false, sources_cited: false });
    expect(adTurnFactsEligible(rows[0]!)).toBe(true);
  });

  it('writes nothing with the switch absent', async () => {
    mocks.definitions.mockImplementation(async () => []);

    expect(await settle(input())).toHaveLength(0);
    expect(mocks.calls.some((call) => /ad_turn_facts/.test(call.sql))).toBe(false);
  });

  it('records a turn that called a tool, the memory tool included, as having used one', async () => {
    const rows = await settle(input(), [TEXT, ...MEMORY_CALL, STOP]);

    expect(rows[0]).toMatchObject({ tool_used: true });
    expect(adTurnFactsEligible(rows[0]!)).toBe(false);
  });

  it('records a turn whose journal carried sources as having cited them', async () => {
    const rows = await settle(input(), [
      TEXT,
      journalled(4, {
        type: 'source-list',
        toolCallId: 'call-2',
        sources: [{ url: 'https://example.com/a', title: 'A', snippet: 'a', position: 1 }],
      }),
      STOP,
    ]);

    expect(rows[0]).toMatchObject({ sources_cited: true });
    expect(adTurnFactsEligible(rows[0]!)).toBe(false);
  });

  it('leaves tool use and sources unknown when the journal holds no normal close', async () => {
    const rows = await settle(input(), [TEXT]);

    expect(rows[0]).toMatchObject({ tool_used: null, sources_cited: null });
    expect(adTurnFactsEligible(rows[0]!)).toBe(false);
  });

  it('keeps a turn with memory in its prompt ineligible', async () => {
    const rows = await settle(input({ memoryInContext: true }));

    expect(adTurnFactsEligible(rows[0]!)).toBe(false);
  });

  it('marks Work, an agent and a cloud computer run as cloud runs, each ineligible', async () => {
    const kinds = [
      {
        chatRequest: { model: 'claude-test', messages: [], work_mode: 'agiwork' },
        workModeResolution: {
          requested: 'agiwork',
          resolved: 'agiwork',
          autoPromoted: false,
          withheld: null,
        },
      },
      { agentTurn: { agentId: 'agent-1' } },
      { cloudHost: { kind: 'computer' } },
    ];
    for (const kind of kinds) {
      mocks.calls.length = 0;
      const rows = await settle(input(kind));

      expect(rows[0]).toMatchObject({ cloud_run: true });
      expect(adTurnFactsEligible(rows[0]!)).toBe(false);
    }
  });

  it('writes no row for a resumed leg, a research run, or a run that failed, paused or finished partly', async () => {
    await settle(
      input(
        {},
        {
          continuation: {
            eventSessionId: CONVERSATION_ID,
            eventTurnId: 'turn-1',
            initialEventSequence: 5,
            initialCompletedSteps: 1,
            invocationContinuation: true,
          },
        },
      ),
    );
    await settle(input({}, { research: { connectorIds: [], fileSources: [] } }));
    await settle(input(), [TEXT, STOP], 'failed');
    await settle(input(), [TEXT], 'awaiting_input');
    mocks.summarize.mockResolvedValue({
      status: 'completed_partial',
      outcomes: [],
      failures: [{ reason: 'A step did not finish.' }],
      unresolved: [],
    });
    await settle(input());

    expect(mocks.calls.some((call) => /ad_turn_facts/.test(call.sql))).toBe(false);
  });
});
