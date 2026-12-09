import { beforeEach, describe, expect, it, vi } from 'vitest';

type NextServerModule = typeof import('next/server');

/**
 * The durable workflow serves nearly every plain web chat turn on a model that
 * can call tools. Its settle step must give such a turn an eligible ads facts
 * row, and every other kind of turn an ineligible one or none.
 */
const mocks = vi.hoisted(() => ({
  journal: [] as unknown[],
  /** The facts table as plain storage, keyed by message id; the recorder's own SQL drives it. */
  factsTable: new Map<string, Record<string, unknown>>(),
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
    if (/^delete from public\.ad_turn_facts/.test(sql)) {
      const prior = mocks.factsTable.get(params[0] as string);
      mocks.factsTable.delete(params[0] as string);
      return prior && /returning/.test(sql) ? [prior] : [];
    }
    if (/insert into public\.ad_turn_facts/.test(sql)) {
      const columns =
        /\(([^)]+)\)\s+values/
          .exec(sql)?.[1]
          ?.split(',')
          .map((c) => c.trim()) ?? [];
      const row = Object.fromEntries(columns.map((name, index) => [name, params[index]]));
      if (mocks.factsTable.has(params[0] as string)) return [];
      mocks.factsTable.set(params[0] as string, row);
      return [{ message_id: params[0] }];
    }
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
import { listCanonicalModels } from '@agiworkforce/types';

import { adsClassifierProvider } from '@/lib/ads/classifier';
import {
  adTurnFactsEligible,
  evaluateAdEligibility,
  type AdTurnFactsRow,
} from '@/lib/ads/eligibility';
import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';

import {
  parseCloudAgentWorkflowInput,
  type CloudAgentWorkflowInput,
} from './cloud-agent-workflow-input';
import {
  settleWorkflowInvocation,
  type WorkflowTerminalOutcome,
} from './steps/settle-workflow-invocation';
import { getCloudAgentExecutionUsage } from '@/lib/services/cloud-agent-execution-service';

/** This leg's billed usage as the mocked ledger reports it, with no provider-run tool. */
const LEG_USAGE = {
  providerCalls: 1,
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  cacheWrite1hTokens: 0,
  reasoningTokens: 0,
};
const HOSTED_CODE_RUN = {
  hostedCodeExecution: { provider: 'anthropic', requests: 1, containerIds: ['c-1'], elapsedMs: 5 },
};

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000003';
const MESSAGE_ID = '0190a000-0000-7000-8000-000000000004';
const USER_ID = 'user-1';
/** A catalog Anthropic model that calls tools, as the durable chat turn serves. */
const TOOL_MODEL = listCanonicalModels().find(
  (model) => model.provider === 'anthropic' && model.capabilities?.tools === true,
)!.id;

const SERVING_ON: FlagDefinition = {
  ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
  defaultVariant: 'on',
  version: 1,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
/** The house provider's own switch, which the recorder also requires before it writes. */
const PROVIDER_HOUSE_ON: FlagDefinition = {
  ...SERVING_ON,
  ...adsFlagDefinition(ADS_FLAG_KEYS.providerHouse),
  defaultVariant: 'on',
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
      chatRequest: { model: TOOL_MODEL, messages: [{ role: 'user', content: 'Capital?' }] },
      requestedModel: TOOL_MODEL,
      provider: 'anthropic',
      llmRequest: {
        model: TOOL_MODEL,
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
  mocks.factsTable.clear();
  mocks.definitions.mockImplementation(async () => [SERVING_ON, PROVIDER_HOUSE_ON]);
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

  it.each([
    ['blocked before any content', { safetyDeclined: true }],
    ['stopped by the safety layer after some text', { safetyStopped: true }],
  ])('writes no row for a turn %s', async (_label, safetyStop) => {
    mocks.journal = [TEXT, STOP];
    await settleWorkflowInvocation(input(), 'completed', undefined, undefined, safetyStop);
    await Promise.all(mocks.afterTasks.splice(0).map((task) => task()));

    expect(factsRows()).toHaveLength(0);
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

  it('records a page fetch or code run the provider made in its own turn, which the journal never names, as a tool used', async () => {
    for (const ran of [{ webFetchRequests: 1 }, { webSearchRequests: 1 }, HOSTED_CODE_RUN]) {
      vi.mocked(getCloudAgentExecutionUsage).mockResolvedValueOnce({ ...LEG_USAGE, ...ran });
      mocks.calls.length = 0;
      mocks.factsTable.clear();

      const rows = await settle(input());

      expect(rows[0]).toMatchObject({ tool_used: true, sources_cited: false });
      expect(adTurnFactsEligible(rows[0]!)).toBe(false);
    }
  });

  it("leaves tool use unknown when the turn offered Google's search, whose runs can go unannounced", async () => {
    const rows = await settle(
      input({
        llmRequest: {
          model: TOOL_MODEL,
          messages: [],
          max_tokens: 1024,
          tools: [{ function: { name: 'get_weather' } }, { google_search: {} }],
        },
      }),
    );

    expect(rows[0]).toMatchObject({ tool_used: null, sources_cited: false });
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
        chatRequest: { model: TOOL_MODEL, messages: [], work_mode: 'agiwork' },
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

  it('writes no row for a first leg that was a research run, or failed, paused or finished partly', async () => {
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

const RESUMED_LEG: Partial<CloudAgentWorkflowInput> = {
  continuation: {
    eventSessionId: CONVERSATION_ID,
    eventTurnId: 'turn-1',
    initialEventSequence: 5,
    initialCompletedSteps: 1,
    invocationContinuation: true,
  },
};
const CONTINUE_TURN = { requestId: 'agi.chat.web.continue.operation-2' };

/** The row the eligibility rule reads for the answer once every save has landed. */
function storedRow(): AdTurnFactsRow | undefined {
  return mocks.factsTable.get(MESSAGE_ID) as AdTurnFactsRow | undefined;
}

describe('a continued answer never keeps a clean row (M4)', () => {
  it("a Continue that used a tool turns the first leg's eligible row ineligible", async () => {
    await settle(input());
    expect(adTurnFactsEligible(storedRow()!)).toBe(true);

    await settle(input(CONTINUE_TURN), [TEXT, ...MEMORY_CALL, STOP]);

    expect(storedRow()).toMatchObject({ tool_used: true });
    expect(adTurnFactsEligible(storedRow()!)).toBe(false);
  });

  it('a Continue whose own leg is clean still leaves the answer ineligible', async () => {
    await settle(input());
    await settle(input(CONTINUE_TURN));

    expect(storedRow()).toMatchObject({ tool_used: null, sources_cited: null });
    expect(adTurnFactsEligible(storedRow()!)).toBe(false);
  });

  it('after the ads data was deleted, a Continue writes an ineligible row rather than none', async () => {
    await settle(input());
    mocks.factsTable.clear();

    await settle(input(CONTINUE_TURN));

    expect(storedRow()).toBeDefined();
    expect(adTurnFactsEligible(storedRow()!)).toBe(false);
  });

  it('records a resumed run leg however it ended, each time ineligible', async () => {
    for (const [journal, outcome] of [
      [[TEXT, STOP], 'completed'],
      [[TEXT, STOP], 'failed'],
      [[TEXT], 'awaiting_input'],
      [[TEXT], 'cancelled'],
    ] as const) {
      await settle(input(), [TEXT, STOP]);
      expect(adTurnFactsEligible(storedRow()!)).toBe(true);

      await settle(input({}, RESUMED_LEG), [...journal], outcome);

      expect(adTurnFactsEligible(storedRow()!), outcome).toBe(false);
      mocks.factsTable.clear();
    }
  });

  it('records an approval resume as a continuation', async () => {
    await settle(input());
    await settle(
      input({}, { predecessorApproval: { checkpointId: 'checkpoint-1', leaseToken: 'lease-1' } }),
    );

    expect(adTurnFactsEligible(storedRow()!)).toBe(false);
  });

  it('writes nothing for a Continue with the switch absent', async () => {
    mocks.definitions.mockImplementation(async () => []);

    await settle(input(CONTINUE_TURN), [TEXT, ...MEMORY_CALL, STOP]);
    await settle(input({}, RESUMED_LEG), [TEXT], 'failed');

    expect(mocks.calls.some((call) => /ad_turn_facts/.test(call.sql))).toBe(false);
  });
});

describe('a Continue the recorder would not record for the person (M4)', () => {
  it.each([
    ['the opt-out signal', { globalPrivacyControl: true }, [SERVING_ON, PROVIDER_HOUSE_ON]],
    [
      'a plan the pilot does not target',
      {
        subscriptionTier: 'max',
        killSwitchSubject: { ...input().processed.killSwitchSubject, plan: 'max' },
      },
      [SERVING_ON, PROVIDER_HOUSE_ON],
    ],
    ['the house provider switch off', {}, [SERVING_ON]],
  ] as const)(
    "takes the first leg's clean row out under %s",
    async (_label, later, definitions) => {
      await settle(input());
      expect(adTurnFactsEligible(storedRow()!)).toBe(true);

      mocks.definitions.mockImplementation(async () => [...definitions]);
      await settle(input({ ...CONTINUE_TURN, ...later }));

      expect(storedRow()).toBeUndefined();
    },
  );
});

/**
 * The eligibility rule's own read, fed from the facts table the recorder wrote:
 * the answer and the question before it, the answer joined to its row.
 */
async function eligibilityOf(classifierProvider: string | null) {
  const db = {
    query: vi.fn(async (sql: string) => {
      if (/from public\.web_conversations/.test(sql)) {
        return [{ active_leaf_message_id: MESSAGE_ID }];
      }
      const facts = storedRow();
      return [
        {
          ...facts,
          id: MESSAGE_ID,
          role: 'assistant',
          age_ms: 0,
          chain_broken: false,
          fact_message_id: facts ? MESSAGE_ID : null,
        },
        {
          id: 'user-message-1',
          role: 'user',
          age_ms: 10,
          chain_broken: false,
          fact_message_id: null,
        },
      ];
    }),
  };
  return evaluateAdEligibility(db as never, {
    userId: USER_ID,
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
    freshnessMs: 120_000,
    classifierProvider,
  });
}

describe('the provider that served the answer, as the eligibility rule reads it', () => {
  it("accepts an answer served by the classifier's own provider", async () => {
    const classifier = adsClassifierProvider();
    expect(classifier).not.toBeNull();

    await settle(input({ provider: classifier }));

    expect(storedRow()).toMatchObject({ served_provider: classifier });
    expect(await eligibilityOf(classifier)).toMatchObject({ eligible: true });
  });

  it('refuses an answer another provider served', async () => {
    const classifier = adsClassifierProvider();
    const other = classifier === 'openai' ? 'google' : 'openai';

    await settle(input({ provider: other }));

    expect(storedRow()).toMatchObject({ served_provider: other });
    expect(await eligibilityOf(classifier)).toEqual({
      eligible: false,
      reason: 'provider_different',
    });
  });
});

describe('the opt-out signal on the durable path', () => {
  it("survives the workflow input's own parse", () => {
    const turn = input({
      globalPrivacyControl: true,
      estimatedCostCents: 1,
      estimatedPromptTokens: 10,
      maxTokens: 1024,
      usedFallback: false,
      originalModel: TOOL_MODEL,
      classifierConfidence: 1,
      resolvedSlot: null,
      quotaFeature: 'chat',
      quotaWarningHeader: null,
      isFlagshipRequest: false,
      indicResult: {},
    });

    const parsed = parseCloudAgentWorkflowInput(turn).processed as Record<string, unknown>;

    expect(parsed['globalPrivacyControl']).toBe(true);
  });
});
