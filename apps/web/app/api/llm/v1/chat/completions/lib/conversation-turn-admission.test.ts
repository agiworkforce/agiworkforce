import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getPlanMaxConcurrentTurns, requireProviderDefaultModel } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/server/terms');
type StartCloudAgentWorkflowModule = typeof import('@/lib/workflows/start-cloud-agent-workflow');
type ScanModule1 = typeof import('@/lib/server/neon-db');
type ScanModule2 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule3 = typeof import('@/lib/user-connector-tools');
type ScanModule4 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule6 = typeof import('@/lib/services/provider-adapter-service');
type PersistMessageModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/persist-message');
type ScanModule7 = typeof import('@/lib/server/adult-eligibility');

const ZHIPU_MODEL_ID = requireProviderDefaultModel('zhipu');
const USER_ID = 'user-1';
const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000ab';
const RENDEZVOUS_TIMEOUT_MS = 25;
const REQUIRED_ARRIVALS = 2;
const SUCCESS_STATUS = 200;
const CONFLICT_STATUS = 409;

// Terms standing and the age decision are the auth gate's own concern (auth-gate.test.ts);
// these turns run for an account that accepted the current version and is confirmed 18 and over.
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  readTermsStanding: async () => ({ kind: 'current' }),
}));
const ageDecision = vi.hoisted(() => ({
  row: { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 } as {
    adult_eligibility_outcome: string | null;
    adult_eligibility_minimum_age: number | null;
  },
  asked: [] as string[],
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => {
  const actual = await importOriginal<ScanModule7>();
  return {
    ...actual,
    readAdultEligibilityState: async (userId: string) => {
      ageDecision.asked.push(userId);
      return actual.adultEligibilityStateOf(ageDecision.row);
    },
  };
});
beforeEach(() => {
  ageDecision.row = { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 };
  ageDecision.asked = [];
});

vi.mock('@/lib/rate-limit', () => ({
  clientIpRateLimitIdentifier: vi.fn(() => 'client-ip'),
  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: vi.fn(async () => ({
    admitted: true,
    limit: null,
    active: 0,
    slot: { release: async () => {} },
  })),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule1>()),
  withErrorHandler: <T extends (...args: never[]) => unknown>(handler: T) => handler,
}));
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: () => true,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<ScanModule1>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule2>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/prompt-cache-helper', () => ({
  calculateCacheSavings: vi.fn(() => ({
    tokensSavedByCache: 0,
    savedCostCents: 0,
    cacheWriteCostCents: 0,
  })),
  logCacheAnalytics: vi.fn(),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule3>()),
  handleCorsPreflightRequest: vi.fn().mockReturnValue(null),
  getCorsHeaders: vi.fn().mockReturnValue({}),
  getSecurityHeaders: vi.fn().mockReturnValue({}),
  withCorsRoute: (handler: (...args: unknown[]) => unknown) => handler,
}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule4>()),
  requireEnv: vi.fn((key: string) => `mock-${key}`),
  getOptionalEnv: vi.fn((key: string) => `mock-${key}`),
}));
vi.mock('@agiworkforce/providers-zhipu', () => ({
  createZhipuAdapter: vi.fn(() => ({
    id: 'zhipu',
    label: 'Zhipu',
    auth: [],
    config: {},
    async catalog() {
      return [];
    },
    async *stream() {
      yield { type: 'stop', reason: 'end_turn' };
    },
  })),
}));

const mockGetClerkAuthUser = vi.fn();
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<CompleteMockModule0>()),
  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));
vi.mock('@/services/neon-db', () => ({ createNeonServerClient: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/neon-db', () => ({
  getUserClient: vi.fn().mockReturnValue({}),
  getServiceClient: vi.fn(() => ({})),
}));

const managedUsageMocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  providerStarted: vi.fn(() => Promise.resolve()),
  finalize: vi.fn(() =>
    Promise.resolve({
      requestStatus: 'completed',
      operationResult: 'finalized',
      settlementStatus: 'succeeded',
      actualCostCents: 4,
    }),
  ),
  delivered: vi.fn(() => Promise.resolve()),
}));
const rlsMocks = vi.hoisted(() => ({ getUserScopedDb: vi.fn() }));
const runServiceMocks = vi.hoisted(() => ({ createRun: vi.fn(), findActive: vi.fn() }));
const workflowMocks = vi.hoisted(() => ({
  start: vi.fn(),
  loadMcpTools: vi.fn(),
  loadConnectorTools: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: rlsMocks.getUserScopedDb,
  getVerifiedBearerUserScopedDb: rlsMocks.getUserScopedDb,
}));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<StartCloudAgentWorkflowModule>()),
  startCloudAgentWorkflowExecution: workflowMocks.start,
  handOverStalledCloudAgentWorkflow: vi.fn(async () => true),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  createCloudAgentRun: runServiceMocks.createRun,
  findActiveCloudAgentRunForConversation: runServiceMocks.findActive,
}));
const questionMocks = vi.hoisted(() => ({
  save: vi.fn(async () => ({ inserted: true })),
  withdraw: vi.fn(async (_input: { messageId: string }) => true),
}));
vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/persist-message',
  async (importOriginal) => ({
    ...(await importOriginal<PersistMessageModule>()),
    persistConversationMessage: questionMocks.save,
    withdrawConversationQuestion: questionMocks.withdraw,
  }),
);
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  loadUserConnectorToolCatalog: workflowMocks.loadConnectorTools,
  makeUserConnectorExecutor: vi.fn(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadMcpToolDefs: workflowMocks.loadMcpTools,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  reserveManagedUsageRequest: managedUsageMocks.reserve,
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  finalizeManagedUsageRequest: managedUsageMocks.finalize,
  markManagedUsageClientDelivered: managedUsageMocks.delivered,
}));

const mockGetSubscription = vi.fn();
const mockCheckAvailable = vi.fn();
const mockDeductCredits = vi.fn();
const mockGetBalance = vi.fn();
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: (...args: unknown[]) => mockGetSubscription(...args),
    allocateCreditsForPeriod: vi.fn().mockResolvedValue('mock-account-id'),
  },
}));
vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    checkAvailable: (...args: unknown[]) => mockCheckAvailable(...args),
    checkAvailableMicrousd: (...args: unknown[]) => mockCheckAvailable(...args),
    deductCredits: (...args: unknown[]) => mockDeductCredits(...args),
    getBalance: (...args: unknown[]) => mockGetBalance(...args),
    generateIdempotencyKey: (userId: string, operationType: string, requestId: string) =>
      `${userId}:${operationType}:${requestId}`,
  },
}));

const mockGetProviderFromModel = vi.fn();
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return {
    ...actual,
    resolveProviderFromModel: (...args: unknown[]) => mockGetProviderFromModel(...args),
  };
});
vi.mock('@/lib/services/llm-cost-calculator', () => ({
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    estimateCost: vi.fn(() => 5),
    estimateCostMicrousd: vi.fn(() => 50000),
    calculateCost: vi.fn(() => 4),
    calculateCostMicrousd: vi.fn(() => 40000),
    getInputCostPerMtok: vi.fn(() => 3.0),
    getCacheWriteCostPerMtok: vi.fn(() => 3.0),
  },
  CACHE_WRITE_FALLBACK_MULTIPLIERS: { write5m: 1.25, write1h: 2 },
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
}));

import { POST } from '@/app/api/llm/v1/chat/completions/route';
import { conversationTurnLockKey, userTurnsLockKey } from './conversation-turn-admission';
type ModelTiersModule = typeof import('@/lib/model-tiers');

interface StoredRun {
  id: string;
  userId: string;
  requestId: string;
  conversationId: string;
  state: string;
  originSurface: string;
  workMode: string;
  provider: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function makeAgiWorkRequest(
  idempotencyKey: string,
  questionId?: string,
  asksAgain = false,
): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: ZHIPU_MODEL_ID,
      messages: [{ role: 'user', content: 'complete this durable task' }],
      stream: true,
      work_mode: 'agiwork',
      conversation_id: CONVERSATION_ID,
      ...(questionId
        ? asksAgain
          ? { assistant_parent_id: questionId }
          : { user_message: { id: questionId } }
        : {}),
    }),
  });
}

function makeSubscription() {
  return {
    id: 'sub_1',
    status: 'active',
    plan_tier: 'max',
    stripe_price_id: 'price_pro',
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  };
}

/**
 * Models the two Postgres guarantees the fix depends on: a transaction runs on
 * one session, and `pg_advisory_xact_lock` queues callers on the same key until
 * the holding transaction commits or rolls back.
 */
function makeLockingDb(
  advisoryKeys: string[],
  liveChatRuns = 0,
  answering = new Map<string, string>(),
) {
  const lockTails = new Map<string, Promise<void>>();

  const baseQuery = async (sql: string, params?: unknown[]): Promise<Record<string, unknown>[]> => {
    if (/from public\.cloud_agent_runs runs/i.test(sql)) return [{ active: liveChatRuns }];
    if (sql.includes('as answering_run_id')) {
      const runId = answering.get(String(params?.[0]));
      return runId ? [{ answering_run_id: runId }] : [];
    }
    return /web_conversations/i.test(sql) ? [{ id: CONVERSATION_ID, user_id: USER_ID }] : [];
  };

  const makeAdapter = (
    query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>,
  ): Record<string, unknown> => ({
    query,
    execute: async (sql: string, params?: unknown[]) => {
      if (sql.includes('answeringRunId')) answering.set(String(params?.[0]), String(params?.[2]));
      return 0;
    },
    withUser: () => makeAdapter(query),
    withOrg: () => makeAdapter(query),
    dispose: async () => undefined,
    transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const heldLocks: Array<() => void> = [];
      const txQuery = async (
        sql: string,
        params?: unknown[],
      ): Promise<Record<string, unknown>[]> => {
        if (!/pg_advisory_xact_lock/i.test(sql)) return query(sql, params);
        const key = String(params?.[0] ?? '');
        advisoryKeys.push(key);
        const ahead = lockTails.get(key) ?? Promise.resolve();
        let release!: () => void;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        lockTails.set(
          key,
          ahead.then(() => held),
        );
        await ahead;
        heldLocks.push(release);
        return [];
      };
      try {
        return await fn(makeAdapter(txQuery));
      } finally {
        for (const release of heldLocks) release();
      }
    },
  });

  return makeAdapter(baseQuery);
}

describe('WEB-ROUTE-NEAR-SIMULTANEOUS-TURNS-SAME-01', () => {
  it.each([
    ['two questions', '0190a000-0000-7000-8000-0000000000c2'],
    ['one question sent again', '0190a000-0000-7000-8000-0000000000c1'],
  ])('starts one billed run and refuses the other for %s', async (_name, secondQuestion) => {
    vi.clearAllMocks();
    const advisoryKeys: string[] = [];
    const answering = new Map<string, string>();
    const runs: StoredRun[] = [];
    let arrivals = 0;
    let openRendezvous!: () => void;
    const rendezvous = new Promise<void>((resolve) => {
      openRendezvous = resolve;
    });

    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: makeLockingDb(advisoryKeys, 0, answering),
      userId: USER_ID,
      organizationId: null,
    });
    mockCheckAvailable.mockResolvedValue(true);
    mockDeductCredits.mockResolvedValue({ success: true, remaining_cents: 10000 });
    mockGetBalance.mockResolvedValue({
      account_id: 'acct-1',
      credits_remaining_cents: 10000,
      credits_allocated_cents: 20000,
    });
    managedUsageMocks.reserve.mockImplementation(async (input) => ({
      db: input.db,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      leaseToken: 'lease-test',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }));
    mockGetProviderFromModel.mockReturnValue('zhipu');
    workflowMocks.loadMcpTools.mockResolvedValue([]);
    workflowMocks.loadConnectorTools.mockResolvedValue({ tools: [], dropped: [], limit: 32 });
    workflowMocks.start.mockResolvedValue({
      workflowRunId: 'wrun_race_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });

    // Both turns are held at the existence check until either the second one
    // arrives or the window closes, so an unserialised route observes an empty
    // table twice and a serialised one never gets a second caller in.
    runServiceMocks.findActive.mockImplementation(
      async (_db: unknown, input: { requestId?: string; excludeRequestId?: string }) => {
        arrivals += 1;
        if (arrivals >= REQUIRED_ARRIVALS) openRendezvous();
        await Promise.race([rendezvous, delay(RENDEZVOUS_TIMEOUT_MS)]);
        return (
          runs.find(
            (run) =>
              run.conversationId === CONVERSATION_ID &&
              run.state !== 'completed' &&
              run.requestId !== input.excludeRequestId,
          ) ?? null
        );
      },
    );
    runServiceMocks.createRun.mockImplementation(
      async (_db: unknown, input: { requestId: string }) => {
        const run: StoredRun = {
          id: `run-${runs.length + 1}`,
          userId: USER_ID,
          requestId: input.requestId,
          conversationId: CONVERSATION_ID,
          state: 'running',
          originSurface: 'web',
          workMode: 'agiwork',
          provider: 'zhipu',
          model: ZHIPU_MODEL_ID,
          createdAt: '2026-09-07T00:00:00.000Z',
          updatedAt: '2026-09-07T00:00:00.000Z',
        };
        runs.push(run);
        return run;
      },
    );

    const questions = ['0190a000-0000-7000-8000-0000000000c1', secondQuestion];
    const own = questions[0] === questions[1];
    questionMocks.withdraw.mockResolvedValueOnce(!own);
    const responses = await Promise.all([
      POST(makeAgiWorkRequest('race-turn-a', questions[0])),
      POST(makeAgiWorkRequest('race-turn-b', questions[1])),
    ]);
    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);

    expect(statuses).toEqual([SUCCESS_STATUS, CONFLICT_STATUS]);
    expect(runServiceMocks.createRun).toHaveBeenCalledTimes(1);
    expect(runs).toHaveLength(1);

    const conflict = responses.find((response) => response.status === CONFLICT_STATUS);
    await expect(conflict?.json()).resolves.toMatchObject({
      error: {
        code: 'conversation_run_in_progress',
        question_saved: own,
        question_being_answered: own,
      },
    });
    const answered = questions[responses.findIndex(({ status }) => status === SUCCESS_STATUS)]!;
    expect([...answering]).toEqual([[answered, runs[0]!.id]]);
    // Both questions were saved before either turn was admitted; the refused one is taken back.
    expect(questionMocks.save).toHaveBeenCalledTimes(2);
    expect(questionMocks.withdraw).toHaveBeenCalledTimes(1);
    expect(questionMocks.withdraw.mock.calls[0]?.[0]).toMatchObject({
      messageId: questions[responses.indexOf(conflict!)],
    });
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
  });

  it('scopes the admission lock to the chat, and ties an answer asked again to its question', async () => {
    vi.clearAllMocks();
    const advisoryKeys: string[] = [];
    const answering = new Map<string, string>();
    const askedAgain = '0190a000-0000-7000-8000-0000000000c1';

    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: makeLockingDb(advisoryKeys, 0, answering),
      userId: USER_ID,
      organizationId: null,
    });
    mockCheckAvailable.mockResolvedValue(true);
    mockDeductCredits.mockResolvedValue({ success: true, remaining_cents: 10000 });
    mockGetBalance.mockResolvedValue({
      account_id: 'acct-1',
      credits_remaining_cents: 10000,
      credits_allocated_cents: 20000,
    });
    managedUsageMocks.reserve.mockImplementation(async (input) => ({
      db: input.db,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      leaseToken: 'lease-test',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }));
    mockGetProviderFromModel.mockReturnValue('zhipu');
    workflowMocks.loadMcpTools.mockResolvedValue([]);
    workflowMocks.loadConnectorTools.mockResolvedValue({ tools: [], dropped: [], limit: 32 });
    workflowMocks.start.mockResolvedValue({
      workflowRunId: 'wrun_race_2',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });
    runServiceMocks.findActive.mockResolvedValue(null);
    runServiceMocks.createRun.mockResolvedValue({
      id: 'run-solo-1',
      userId: USER_ID,
      requestId: 'solo-turn',
      conversationId: CONVERSATION_ID,
      state: 'running',
      originSurface: 'web',
      workMode: 'agiwork',
      provider: 'zhipu',
      model: ZHIPU_MODEL_ID,
      createdAt: '2026-09-07T00:00:00.000Z',
      updatedAt: '2026-09-07T00:00:00.000Z',
    });

    const response = await POST(makeAgiWorkRequest('solo-turn', askedAgain, true));

    expect(response.status).toBe(SUCCESS_STATUS);
    expect(advisoryKeys).toEqual([
      userTurnsLockKey(USER_ID),
      conversationTurnLockKey(USER_ID, CONVERSATION_ID),
    ]);
    expect([...answering]).toEqual([[askedAgain, 'run-solo-1']]);
  });

  it('refuses a turn while detached runs hold every turn the plan allows', async () => {
    vi.clearAllMocks();
    const ceiling = getPlanMaxConcurrentTurns(makeSubscription().plan_tier);
    if (ceiling === null) throw new Error('the test plan has no finite concurrent-turn ceiling');

    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: makeLockingDb([], ceiling),
      userId: USER_ID,
      organizationId: null,
    });
    mockCheckAvailable.mockResolvedValue(true);
    mockGetBalance.mockResolvedValue({
      account_id: 'acct-1',
      credits_remaining_cents: 10000,
      credits_allocated_cents: 20000,
    });
    managedUsageMocks.reserve.mockImplementation(async (input) => ({
      db: input.db,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      leaseToken: 'lease-test',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }));
    mockGetProviderFromModel.mockReturnValue('zhipu');
    workflowMocks.loadMcpTools.mockResolvedValue([]);
    workflowMocks.loadConnectorTools.mockResolvedValue({ tools: [], dropped: [], limit: 32 });
    runServiceMocks.findActive.mockResolvedValue(null);

    const response = await POST(makeAgiWorkRequest('over-ceiling-turn'));

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'concurrent_turn_limit_reached', concurrent_turn_limit: ceiling },
    });
    expect(runServiceMocks.createRun).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
  });
});

describe('a signed-in client with no 18 and over decision on record', () => {
  const LEGACY_MINIMUM_AGE = 13;

  function arrangeValidSession(): void {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    mockCheckAvailable.mockResolvedValue(true);
    mockDeductCredits.mockResolvedValue({ success: true, remaining_cents: 10000 });
    mockGetProviderFromModel.mockReturnValue('zhipu');
  }

  it.each([
    ['has never been asked its age', null, null],
    ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
  ])(
    'cannot send a Cloud chat when it %s, and nothing is reserved, billed, run or sent to a model',
    async (_label, outcome, minimumAge) => {
      arrangeValidSession();
      ageDecision.row = {
        adult_eligibility_outcome: outcome,
        adult_eligibility_minimum_age: minimumAge,
      };

      const response = await POST(makeAgiWorkRequest('older-client-turn'));

      expect(response.status).toBe(403);
      const body = await response.json();
      expect(body.error.code).toBe('age_confirmation_required');
      expect(body.review_url).toBe('http://localhost/login/complete?redirectTo=%2Fchat');
      expect(body.error.review_url).toBe(body.review_url);
      expect(body.minimum_age).toBe(18);
      expect(ageDecision.asked).toEqual([USER_ID]);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockCheckAvailable).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(mockGetProviderFromModel).not.toHaveBeenCalled();
      expect(runServiceMocks.createRun).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
      expect(rlsMocks.getUserScopedDb).not.toHaveBeenCalled();
    },
  );

  it('cannot send a Cloud chat once it declared an age under the minimum', async () => {
    arrangeValidSession();
    ageDecision.row = {
      adult_eligibility_outcome: 'ineligible',
      adult_eligibility_minimum_age: 18,
    };

    const response = await POST(makeAgiWorkRequest('refused-client-turn'));

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('age_ineligible');
    expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    expect(mockDeductCredits).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });
});

type CompleteMockModule0 = typeof import('@/lib/api-auth');

type RetainedMockModule1 = typeof import('@/lib/error-handler');
type RetainedMockModule2 = typeof import('@/lib/logger');
type RetainedMockModule3 = typeof import('@/lib/cors');
type RetainedMockModule4 = typeof import('@shared/utils/env');
