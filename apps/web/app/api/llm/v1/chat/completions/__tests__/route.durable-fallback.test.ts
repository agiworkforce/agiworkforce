import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * WEB-DURABLE-FALLBACK-ROUTE-UNTESTED-01: the chat route falls back from a
 * silent durable turn to the request-scoped one only after the durable run has
 * been told the turn is no longer its own. When that mark cannot be written and
 * the durable stream stays silent, the turn must not run here a second time:
 * the reply detaches the client onto the run, as the workflow starter does.
 * The harness is the one `conversation-turn-admission.test.ts` drives.
 */
import { NextRequest } from 'next/server';
import { requireProviderDefaultModel } from '@agiworkforce/types';
import { CloudAgentCapabilityRefusedError } from '@/lib/workflows/cloud-agent-capability-refusal';
import { CloudAgentWorkflowUncertainStartError } from '@/lib/workflows/start-cloud-agent-workflow';
import { admitDeepResearchContinuation } from '@/lib/server/deep-research-count';
import {
  isCloudAgentRunCancellationRequested,
  transitionCloudAgentRun,
} from '@/lib/services/cloud-agent-run-service';
type ScanModule0 = typeof import('@/lib/server/terms');
type ScanModule1 = typeof import('@/lib/server/neon-db');
type ScanModule2 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule3 = typeof import('@/lib/user-connector-tools');
type ScanModule4 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule6 = typeof import('@/lib/services/provider-adapter-service');
type ScanModule7 = typeof import('@/lib/server/adult-eligibility');
type ResearchLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/research-loop');
type DeepResearchCountModule = typeof import('@/lib/server/deep-research-count');
type LivenessModule = typeof import('@/lib/workflows/durable-stream-liveness');
type WorkflowApiModule = typeof import('workflow/api');

const ZHIPU_MODEL_ID = requireProviderDefaultModel('zhipu');
const USER_ID = 'user-1';
const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000ac';
const ANSWER_ID = '00000000-0000-4000-8000-0000000000c1';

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

type RateLimitOriginalModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitOriginalModule>()),
  clientIpRateLimitIdentifier: vi.fn(() => 'client-ip'),
  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: vi.fn(async () => ({
    admitted: true,
    limit: null,
    active: 0,
    slot: { release: async () => {} },
  })),
}));
type CsrfOriginalModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfOriginalModule>()),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
// The request-scoped turn keeps its function alive with `after`, which needs a
// Next request scope this harness does not have.
type ServerOriginalModule = typeof import('next/server');
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ServerOriginalModule>()),
  after: vi.fn(),
}));
vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule1>()),
  withErrorHandler: <T extends (...args: never[]) => unknown>(handler: T) => handler,
}));
const recordFailureMock = vi.hoisted(() => vi.fn());
type MetricsOriginalModule = typeof import('@/lib/observability/metrics');
vi.mock('@/lib/observability/metrics', async (importOriginal) => ({
  ...(await importOriginal<MetricsOriginalModule>()),
  recordFailure: recordFailureMock,
}));
vi.mock('@/lib/model-tiers', () => ({ canAccessModel: () => true }));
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
const zhipu = vi.hoisted(() => ({
  refuses: false,
  thinks: null as (() => Promise<void> | void) | null,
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
      if (zhipu.refuses) throw Object.assign(new Error('invalid key'), { status: 401 });
      await zhipu.thinks?.();
      yield { type: 'text-delta', delta: 'A new answer.' };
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
/**
 * The claims are the real ones with a short timeout, so a second claim on the
 * stream the first one timed out on fails the way it does in production (the
 * cancelled reader keeps the lock). `reopened` is what the run's stream gives
 * when it is opened again by its workflow run id.
 */
const CLAIM_TIMEOUT_MS = 20;
const durable = vi.hoisted(() => {
  const order: string[] = [];
  const real: { liveness: LivenessModule | null } = { liveness: null };
  return {
    order,
    real,
    reopened: vi.fn((): ReadableStream<Uint8Array> => new ReadableStream<Uint8Array>()),
    handOver: vi.fn(async () => {
      order.push('handover');
      return true;
    }),
    claimLive: vi.fn((stream: ReadableStream<Uint8Array>) =>
      real.liveness!.claimLiveDurableStream(stream, CLAIM_TIMEOUT_MS),
    ),
    claimWithinBudget: vi.fn((stream: ReadableStream<Uint8Array>) =>
      real.liveness!.claimDurableStreamWithinBudget(stream, CLAIM_TIMEOUT_MS),
    ),
    runToolLoop: vi.fn(async function* () {
      order.push('inline');
      yield new TextEncoder().encode('data: [DONE]\n\n');
    }),
    runResearchLoop: vi.fn(async function* () {
      order.push('inline');
      yield new TextEncoder().encode('data: [DONE]\n\n');
    }),
  };
});
const persistQuestion = vi.hoisted(() => vi.fn());
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/persist-message', () => ({
  persistConversationMessage: persistQuestion,
  withdrawConversationQuestion: vi.fn(async () => true),
}));
const workflowMocks = vi.hoisted(() => ({
  start: vi.fn(),
  loadMcpTools: vi.fn(),
  loadConnectorTools: vi.fn(),
}));

type RlsDbOriginalModule = typeof import('@/lib/server/rls-db');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbOriginalModule>()),
  getUserScopedDb: rlsMocks.getUserScopedDb,
  getVerifiedBearerUserScopedDb: rlsMocks.getUserScopedDb,
}));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  startCloudAgentWorkflowExecution: workflowMocks.start,
  handOverStalledCloudAgentWorkflow: durable.handOver,
}));
const autoMemory = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/services/managed-auto-memory-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordManagedAutoMemoryTurn: autoMemory,
}));
vi.mock('@/lib/workflows/durable-initial-turns', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  areDurableInitialTurnsEnabled: () => true,
}));
vi.mock('@/lib/workflows/durable-stream-liveness', async (importOriginal) => {
  const actual = await importOriginal<LivenessModule>();
  durable.real.liveness = actual;
  return {
    ...actual,
    isDurableTransportCoolingDown: async () => false,
    isDurableFirstEventBudgetCoolingDown: async () => false,
    claimLiveDurableStream: durable.claimLive,
    claimDurableStreamWithinBudget: durable.claimWithinBudget,
  };
});
vi.mock('workflow/api', async (importOriginal) => ({
  ...(await importOriginal<WorkflowApiModule>()),
  getRun: vi.fn((workflowRunId: string) => ({
    getReadable: () => {
      durable.order.push(`reopen:${workflowRunId}`);
      return durable.reopened();
    },
  })),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  createCloudAgentRun: runServiceMocks.createRun,
  findActiveCloudAgentRunForConversation: runServiceMocks.findActive,
  // The run row is a fixture, so a turn this file drains to its end moves no real row.
  transitionCloudAgentRun: vi.fn(async () => undefined),
  isCloudAgentRunCancellationRequested: vi.fn(async () => false),
  recordCloudAgentRunSettledUsage: vi.fn(async () => undefined),
  appendCloudAgentEvents: vi.fn(async () => ({ state: 'running' })),
  takeCloudAgentRunSteers: vi.fn(async () => []),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  loadUserConnectorToolCatalog: workflowMocks.loadConnectorTools,
  makeUserConnectorExecutor: vi.fn(),
}));
type ToolLoopModule = ScanModule4['runToolLoop'];
const realLoop = vi.hoisted(() => ({ run: null as unknown as ToolLoopModule | null }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  realLoop.run = actual.runToolLoop;
  return {
    ...actual,
    loadMcpToolDefs: workflowMocks.loadMcpTools,
    runToolLoop: durable.runToolLoop,
  };
});
vi.mock('@/app/api/llm/v1/chat/completions/lib/research-loop', async (importOriginal) => ({
  ...(await importOriginal<ResearchLoopModule>()),
  runResearchLoop: durable.runResearchLoop,
}));
// Counting a Deep Research run needs the key-value store; this file tests the
// durable fallback, and deep-research-count.test.ts tests the count.
vi.mock('@/lib/server/deep-research-count', async (importOriginal) => {
  const admitted = async () => ({
    runId: '00000000-0000-4000-8000-000000000001',
    release: async () => undefined,
  });
  return {
    ...(await importOriginal<DeepResearchCountModule>()),
    admitDeepResearchRun: vi.fn(admitted),
    admitDeepResearchContinuation: vi.fn(admitted),
  };
});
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
type CreditServiceOriginalModule = typeof import('@/lib/services/credit-service');
vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<CreditServiceOriginalModule>()),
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
type LlmCostCalculatorOriginalModule = typeof import('@/lib/services/llm-cost-calculator');
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<LlmCostCalculatorOriginalModule>()),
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

import { earlierTurnGivenUpFrame } from '@/app/api/llm/v1/chat/completions/lib/replaced-turn';
import { POST } from '@/app/api/llm/v1/chat/completions/route';

function chatRequest(idempotencyKey: string): NextRequest {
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
      messages: [{ role: 'user', content: 'answer this' }],
      stream: true,
      conversation_id: CONVERSATION_ID,
    }),
  });
}

function agiWorkRequest(idempotencyKey: string, surface = 'web'): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'x-agi-surface': surface,
    },
    body: JSON.stringify({
      model: ZHIPU_MODEL_ID,
      messages: [{ role: 'user', content: 'complete this durable task' }],
      stream: true,
      work_mode: 'agiwork',
      conversation_id: CONVERSATION_ID,
    }),
  });
}

function approvedResearchRequest(idempotencyKey: string): NextRequest {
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
      messages: [{ role: 'user', content: 'research this' }],
      stream: true,
      research: true,
      research_resume: {
        approved_steps: [
          { id: 'step-1', type: 'search', description: 'Find the sources', status: 'pending' },
        ],
      },
      conversation_id: CONVERSATION_ID,
    }),
  });
}

/** The detach frame tells the client to follow the run in its journal. */
async function expectDetachedFromRun(response: Response): Promise<void> {
  expect(response.status).toBe(200);
  expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
  expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
  expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_silent_1');
  const body = await response.text();
  expect(body).toContain('"x_run_detached"');
  expect(body).toContain('"run_id":"run-durable-1"');
  expect(body).toContain('data: [DONE]');
}

function conversationRow(row: Record<string, unknown>, liveRuns = 0): void {
  const query = async (sql: string) =>
    /count\(\*\)::int as active/.test(sql)
      ? [{ active: liveRuns }]
      : /web_conversations/i.test(sql) && !/web_messages/i.test(sql)
        ? [{ id: CONVERSATION_ID, user_id: USER_ID, ...row }]
        : [];
  const tx = { query, execute: async () => 0 };
  const db = {
    ...tx,
    transaction: async <T>(fn: (scoped: unknown) => Promise<T>) => fn(tx),
    withUser() {
      return this;
    },
    withOrg() {
      return this;
    },
    dispose: async () => undefined,
  };
  rlsMocks.getUserScopedDb.mockResolvedValue({ db, userId: USER_ID, organizationId: null });
}

function arrangeTurn(): void {
  vi.clearAllMocks();
  durable.order.length = 0;
  mockGetClerkAuthUser.mockResolvedValue({
    userId: USER_ID,
    email: 'u@example.com',
    boundSurface: 'web',
  });
  mockGetSubscription.mockResolvedValue({
    id: 'sub_1',
    status: 'active',
    plan_tier: 'max',
    stripe_price_id: 'price_pro',
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  });
  rlsMocks.getUserScopedDb.mockResolvedValue({
    db: {
      query: async (sql: string) =>
        /web_conversations/i.test(sql) ? [{ id: CONVERSATION_ID, user_id: USER_ID }] : [],
      execute: async () => 0,
      transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          query: async (sql: string) =>
            /web_conversations/i.test(sql) ? [{ id: CONVERSATION_ID, user_id: USER_ID }] : [],
          execute: async () => 0,
        }),
      withUser() {
        return this;
      },
      withOrg() {
        return this;
      },
      dispose: async () => undefined,
    },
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
    workflowRunId: 'wrun_silent_1',
    readable: new ReadableStream<Uint8Array>(),
  });
  runServiceMocks.findActive.mockResolvedValue(null);
  runServiceMocks.createRun.mockResolvedValue({
    id: 'run-durable-1',
    userId: USER_ID,
    requestId: 'durable-turn',
    conversationId: CONVERSATION_ID,
    state: 'running',
    originSurface: 'web',
    workMode: 'agiwork',
    provider: 'zhipu',
    model: ZHIPU_MODEL_ID,
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  });
}

describe('falling back from a silent durable turn', () => {
  beforeEach(arrangeTurn);

  it('writes the handover mark before the request-scoped turn starts', async () => {
    const response = await POST(agiWorkRequest('durable-handed-over'));

    expect(workflowMocks.start).toHaveBeenCalledOnce();
    expect(durable.claimLive).toHaveBeenCalledOnce();
    expect(durable.handOver).toHaveBeenCalledOnce();
    expect(durable.runToolLoop).toHaveBeenCalledOnce();
    expect(durable.order).toEqual(['handover', 'inline']);
    expect(response.headers.get('X-AGI-Tool-Loop')).not.toBe('durable');
  });

  it('does not run the turn here when the mark cannot be written and the durable stream stays silent', async () => {
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });

    const response = await POST(agiWorkRequest('durable-still-owned'));

    expect(durable.handOver).toHaveBeenCalledOnce();
    expect(durable.claimLive).toHaveBeenCalledTimes(2);
    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(durable.order).toEqual(['handover', 'reopen:wrun_silent_1']);
    await expectDetachedFromRun(response);
    // The 200 detach reply is no 5xx, so the condition is counted on its own.
    expect(recordFailureMock).toHaveBeenCalledOnce();
    expect(recordFailureMock).toHaveBeenCalledWith('worker', 'durable_turn_unreachable');
    // The durable run still holds the turn and settles its own reservation.
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });

  it('tells a caller that cannot reattach that the turn is still running, without running it here', async () => {
    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'cli',
    });
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });

    const response = await POST(agiWorkRequest('durable-still-owned-cli', 'cli'));

    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(durable.order).toEqual(['handover', 'reopen:wrun_silent_1']);
    // Not a 5xx: the CLI resends a 5xx with a new key, which would start the turn again.
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'agent_turn_unreachable', run_id: 'run-durable-1' },
    });
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    // A resend would start the turn again, so SDK auto-retry is switched off.
    expect(response.headers.get('x-should-retry')).toBe('false');
    // The 409 is no 5xx, so the condition is counted on its own.
    expect(recordFailureMock).toHaveBeenCalledOnce();
    expect(recordFailureMock).toHaveBeenCalledWith('worker', 'durable_turn_unreachable');
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });

  it('on a chat turn past its first-event budget, does not run the turn here when the mark cannot be written', async () => {
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });

    const response = await POST(chatRequest('chat-budget-still-owned'));

    expect(workflowMocks.start).toHaveBeenCalledOnce();
    expect(durable.claimWithinBudget).toHaveBeenCalledOnce();
    expect(durable.claimLive).toHaveBeenCalledOnce();
    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(durable.order).toEqual(['handover', 'reopen:wrun_silent_1']);
    await expectDetachedFromRun(response);
  });

  it('on a chat turn past its first-event budget, hands over before running the turn here', async () => {
    await POST(chatRequest('chat-budget-handed-over'));

    expect(durable.claimWithinBudget).toHaveBeenCalledOnce();
    expect(durable.order).toEqual(['handover', 'inline']);
  });

  it('follows the durable turn when the mark cannot be written but the stream then speaks', async () => {
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });
    durable.reopened.mockReturnValueOnce(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    );

    const response = await POST(agiWorkRequest('durable-late'));

    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    const body = await response.text();
    expect(body).toContain('data: [DONE]');
    expect(body).not.toContain('x_run_detached');
  });

  it('does not run the turn here when a started durable turn could not be stopped', async () => {
    workflowMocks.start.mockRejectedValueOnce(
      new CloudAgentWorkflowUncertainStartError('wrun_silent_1', new Error('attach failed')),
    );

    const response = await POST(agiWorkRequest('durable-uncertain-start'));

    expect(durable.claimLive).not.toHaveBeenCalled();
    expect(durable.runToolLoop).not.toHaveBeenCalled();
    await expectDetachedFromRun(response);
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });
});

describe('a turn without tools', () => {
  beforeEach(() => {
    arrangeTurn();
    conversationRow({});
    workflowMocks.start.mockResolvedValue({
      workflowRunId: 'wrun_plain_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });
  });

  function plainRequest(key: string, surface = 'web'): NextRequest {
    return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
        'x-agi-surface': surface,
      },
      body: JSON.stringify({
        model: ZHIPU_MODEL_ID,
        messages: [{ role: 'user', content: 'say hello' }],
        stream: true,
        conversation_id: CONVERSATION_ID,
        assistant_message_id: ANSWER_ID,
        tool_choice: 'none',
        connector_tools_enabled: false,
      }),
    });
  }

  it('runs as an agent run the page can come back to, and says that no tool can run in it', async () => {
    const response = await POST(plainRequest('plain-web'));
    await response.text();

    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    expect(workflowMocks.start).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        runId: 'run-durable-1',
        processed: expect.objectContaining({ answersWithoutTools: true }),
      }),
    );
  });

  it('is written to its end when the page is reloaded, also without the durable transport', async () => {
    workflowMocks.start.mockRejectedValue(new Error('transport down'));
    let signal: AbortSignal | undefined;
    let written = 0;
    durable.runToolLoop.mockImplementationOnce(async function* (
      _processed: unknown,
      options: { signal: AbortSignal },
    ) {
      signal = options.signal;
      for (const word of ['one ', 'two ', 'three']) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        written += 1;
        yield new TextEncoder().encode(`data: {"choices":[{"delta":{"content":"${word}"}}]}\n\n`);
      }
    } as never);
    const page = new AbortController();
    const asked = plainRequest('plain-reload');

    const response = await POST(new NextRequest(asked, { signal: page.signal }));
    const reader = response.body!.getReader();
    await reader.read();
    page.abort();
    await reader.cancel();

    await vi.waitFor(() => expect(managedUsageMocks.finalize).toHaveBeenCalledOnce());
    expect(written).toBe(3);
    expect(signal?.aborted).toBe(false);
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'completed' }),
    );
  });

  /** The page is gone from the given moment on: closed, reloaded, offline or stopped. */
  async function leavePageAt(moment: string, page: AbortController): Promise<void> {
    if (moment === 'admission') {
      workflowMocks.loadMcpTools.mockImplementation(async () => {
        page.abort();
        return [];
      });
      return;
    }
    if (moment === 'transport') {
      workflowMocks.start.mockImplementation(async () => {
        page.abort();
        throw new Error('transport down');
      });
      return;
    }
    const created = await runServiceMocks.createRun();
    runServiceMocks.createRun.mockClear();
    runServiceMocks.createRun.mockImplementation(async () => {
      page.abort();
      return created;
    });
  }

  function expectNothingWritten(): void {
    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
    );
  }

  it.each([
    ['before its run is made', 'admission'],
    ['once its run is made', 'run'],
  ])('is written all the same when the page is left %s', async (_when, moment) => {
    const page = new AbortController();
    await leavePageAt(moment, page);

    const response = await POST(
      new NextRequest(plainRequest(`plain-left-${moment}`), { signal: page.signal }),
    );

    expect(page.signal.aborted).toBe(true);
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    expect(workflowMocks.start).toHaveBeenCalledOnce();
    expect(transitionCloudAgentRun).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });

  it('is written here when the page is left while the durable transport fails', async () => {
    const page = new AbortController();
    await leavePageAt('transport', page);

    const response = await POST(
      new NextRequest(plainRequest('plain-left-fallback'), { signal: page.signal }),
    );
    await response.text();

    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    expect(durable.runToolLoop).toHaveBeenCalledOnce();
  });

  it.each([
    ['once its run is made', 'run', 0],
    ['while the durable transport fails', 'transport', 1],
  ])('is not written when the person stops its run %s', async (_when, moment, starts) => {
    const page = new AbortController();
    await leavePageAt(moment, page);
    vi.mocked(isCloudAgentRunCancellationRequested).mockResolvedValueOnce(true);

    const response = await POST(
      new NextRequest(plainRequest(`plain-stopped-${moment}`), { signal: page.signal }),
    );

    expect(response.status).toBe(499);
    expect(workflowMocks.start).toHaveBeenCalledTimes(starts);
    expect(transitionCloudAgentRun).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ runId: 'run-durable-1', state: 'cancelled' }),
    );
    expectNothingWritten();
  });

  it.each([
    ['before its run is made', 'admission'],
    ['once its run is made', 'run'],
  ])(
    'ends with its reader in a temporary chat, which nobody can come back to, %s',
    async (_when, moment) => {
      conversationRow({ is_temporary: true });
      const page = new AbortController();
      await leavePageAt(moment, page);

      const response = await POST(
        new NextRequest(agiWorkRequest(`temporary-left-${moment}`), { signal: page.signal }),
      );

      expect(response.status).toBe(499);
      expect(workflowMocks.start).not.toHaveBeenCalled();
      expect(runServiceMocks.createRun).toHaveBeenCalledTimes(moment === 'run' ? 1 : 0);
      expectNothingWritten();
    },
  );

  it('is refused under a name that would pass it off as a council', async () => {
    const response = await POST(plainRequest('council:beside-the-other-answer'));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_idempotency_key' } });
    expect(runServiceMocks.createRun).not.toHaveBeenCalled();
  });

  it('is refused while the chat still answers another message, and gives its hold back', async () => {
    runServiceMocks.findActive.mockResolvedValue({ id: 'other', state: 'running' });

    const response = await POST(plainRequest('plain-second'));

    expect(response.status).toBe(409);
    expect(workflowMocks.start).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
    );
  });

  it('keeps no run of a temporary chat', async () => {
    conversationRow({ is_temporary: true });

    const response = await POST(plainRequest('plain-temporary'));
    await response.text();

    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBeNull();
    expect(runServiceMocks.createRun).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it.each([
    ['keeps the turn it replaces when the provider refuses', true],
    ['takes the place of an earlier turn once the provider answers', false],
  ])('%s', async (_name, refuses) => {
    persistQuestion.mockReset();
    persistQuestion.mockResolvedValue({ id: 'saved', content: '' });
    zhipu.refuses = refuses;
    const asked = plainRequest(`plain-replacing-${refuses}`);
    const body = (await asked.json()) as Record<string, unknown>;

    try {
      const response = await POST(
        new NextRequest(asked.url, {
          method: 'POST',
          headers: asked.headers,
          body: JSON.stringify({
            ...body,
            user_message: {
              id: '00000000-0000-4000-8000-0000000000b1',
              metadata: {},
              replaces_message_ids: ['00000000-0000-4000-8000-0000000000a1'],
            },
          }),
        }),
      );

      if (refuses) expect(response.status).toBeGreaterThanOrEqual(400);
      else expect(await response.text()).toContain('A new answer.');
      expect(persistQuestion).toHaveBeenCalledTimes(refuses ? 0 : 1);
      expect(runServiceMocks.createRun).not.toHaveBeenCalled();
    } finally {
      zhipu.refuses = false;
    }
  });

  it('is refused in a temporary chat while answers nobody reads take the whole plan', async () => {
    conversationRow({ is_temporary: true }, 999);

    const response = await POST(plainRequest('plain-temporary-second'));

    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe('concurrent_turn_limit_reached');
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
    );
  });

  it('stays with its reader on a surface that does not come back to a run', async () => {
    mockGetClerkAuthUser.mockResolvedValue({
      userId: USER_ID,
      email: 'u@example.com',
      boundSurface: 'cli',
    });

    const response = await POST(plainRequest('plain-cli', 'cli'));
    await response.text();

    expect(runServiceMocks.createRun).not.toHaveBeenCalled();
  });
});

describe('falling back from a silent durable research run', () => {
  beforeEach(arrangeTurn);

  it('writes the handover mark before the request-scoped research loop starts', async () => {
    const response = await POST(approvedResearchRequest('research-handed-over'));

    expect(workflowMocks.start).toHaveBeenCalledOnce();
    expect(durable.claimLive).toHaveBeenCalledOnce();
    expect(durable.handOver).toHaveBeenCalledOnce();
    expect(durable.runResearchLoop).toHaveBeenCalledOnce();
    expect(durable.order).toEqual(['handover', 'inline']);
    expect(response.headers.get('X-AGI-Tool-Loop')).not.toBe('durable');
  });

  it('does not run the research here when the mark cannot be written and the stream stays silent', async () => {
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });

    const response = await POST(approvedResearchRequest('research-still-owned'));

    expect(durable.claimLive).toHaveBeenCalledTimes(2);
    expect(durable.runResearchLoop).not.toHaveBeenCalled();
    expect(durable.order).toEqual(['handover', 'reopen:wrun_silent_1']);
    await expectDetachedFromRun(response);
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });

  it('follows the durable research run when the mark cannot be written but the stream then speaks', async () => {
    durable.handOver.mockImplementationOnce(async () => {
      durable.order.push('handover');
      return false;
    });
    durable.reopened.mockReturnValueOnce(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    );

    const response = await POST(approvedResearchRequest('research-late'));

    expect(durable.runResearchLoop).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Research-Loop')).toBe('active');
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    const body = await response.text();
    expect(body).toContain('data: [DONE]');
    expect(body).not.toContain('x_run_detached');
  });

  it('does not run the research here when a started durable run could not be stopped', async () => {
    workflowMocks.start.mockRejectedValueOnce(
      new CloudAgentWorkflowUncertainStartError('wrun_silent_1', new Error('attach failed')),
    );

    const response = await POST(approvedResearchRequest('research-uncertain-start'));

    expect(durable.runResearchLoop).not.toHaveBeenCalled();
    await expectDetachedFromRun(response);
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });
});

describe('a turn that replaces an earlier one', () => {
  const REPLACED = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2'];

  async function replacing(request: NextRequest, signal?: AbortSignal): Promise<Response> {
    const body = (await request.json()) as Record<string, unknown>;
    return POST(
      new NextRequest(request.url, {
        method: 'POST',
        headers: request.headers,
        ...(signal ? { signal } : {}),
        body: JSON.stringify({
          ...body,
          user_message: {
            id: '00000000-0000-4000-8000-0000000000b1',
            metadata: {},
            replaces_message_ids: REPLACED,
          },
        }),
      }),
    );
  }

  function holdEveryTurn(): void {
    const query = async (sql: string) =>
      /count\(\*\)::int as active/.test(sql)
        ? [{ active: 999 }]
        : /web_conversations/i.test(sql)
          ? [{ id: CONVERSATION_ID, user_id: USER_ID }]
          : [];
    const tx = { query, execute: async () => 0 };
    const db = {
      ...tx,
      transaction: async <T>(fn: (scoped: unknown) => Promise<T>) => fn(tx),
      withUser() {
        return this;
      },
      withOrg() {
        return this;
      },
      dispose: async () => undefined,
    };
    rlsMocks.getUserScopedDb.mockResolvedValue({ db, userId: USER_ID, organizationId: null });
  }

  beforeEach(() => {
    arrangeTurn();
    persistQuestion.mockReset();
    persistQuestion.mockImplementation(async () => {
      durable.order.push('replaced');
      return { id: 'saved', content: '' };
    });
  });

  const turns: Array<[string, (key: string) => NextRequest]> = [
    ['research', approvedResearchRequest],
    ['task', (key) => agiWorkRequest(key)],
  ];
  const refusals: Array<[string, number, () => void]> = [
    ['the plan already runs every response it allows', 429, holdEveryTurn],
    [
      'the chat already has a response running',
      409,
      () => runServiceMocks.findActive.mockResolvedValue({ id: 'other', state: 'running' }),
    ],
    [
      'the run cannot be recorded',
      503,
      () => runServiceMocks.createRun.mockRejectedValue(new Error('database unavailable')),
    ],
  ];
  it.each(
    turns.flatMap(([kind, request]) =>
      refusals.map(([why, status, arrange]) => [kind, why, status, arrange, request] as const),
    ),
  )('keeps the earlier turn of a %s when %s', async (kind, _why, status, arrange, request) => {
    arrange();

    const response = await replacing(request(`replace-${kind}-${status}`));

    expect(response.status).toBe(status);
    expect(persistQuestion).not.toHaveBeenCalled();
  });

  it('keeps the earlier turn when multi-step tasks are switched off', async () => {
    const refusal = Object.assign(new Error('Multi-step tasks are off.'), { statusCode: 503 });
    const refused = new CloudAgentCapabilityRefusedError(refusal as never);
    workflowMocks.start.mockRejectedValue(refused);

    await expect(replacing(agiWorkRequest('replace-switched-off'))).rejects.toBe(refusal);

    expect(persistQuestion).not.toHaveBeenCalled();
  });

  it('replaces the earlier turn before the research starts', async () => {
    const response = await replacing(approvedResearchRequest('replace-research-admitted'));

    expect(response.status).toBe(200);
    expect(durable.order).toEqual(['replaced', 'handover', 'inline']);
    expect(persistQuestion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: expect.objectContaining({ replacesMessageIds: REPLACED }),
      }),
    );
  });

  it.each(turns)(
    'keeps the earlier turn when the reader stops before the %s starts',
    async (kind, request) => {
      const reader = new AbortController();
      const created = await runServiceMocks.createRun();
      runServiceMocks.createRun.mockImplementation(async () => {
        reader.abort();
        return created;
      });

      const response = await replacing(request(`replace-${kind}-stopped`), reader.signal);

      expect(response.status).toBe(499);
      expect(persistQuestion).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
      expect(durable.order).toEqual([]);
      expect(transitionCloudAgentRun).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.objectContaining({ runId: 'run-durable-1', state: 'cancelled' }),
      );
      expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
      );
    },
  );

  /** A task whose answer is saved, so the page can come back to it. */
  async function savedTask(key: string): Promise<NextRequest> {
    const task = agiWorkRequest(key);
    const body = (await task.json()) as Record<string, unknown>;
    return new NextRequest(task.url, {
      method: 'POST',
      headers: task.headers,
      body: JSON.stringify({ ...body, assistant_message_id: ANSWER_ID }),
    });
  }

  /** The task as the loop writes it, with the model of this file. */
  function writeTheTask(thinks: () => Promise<void> | void = () => undefined): void {
    zhipu.thinks = async () => {
      durable.order.push('asked');
      await thinks();
    };
    durable.runToolLoop.mockImplementationOnce(((...args: Parameters<ToolLoopModule>) =>
      realLoop.run!(...args)) as never);
    conversationRow({});
  }

  afterEach(() => {
    zhipu.thinks = null;
    zhipu.refuses = false;
    vi.mocked(isCloudAgentRunCancellationRequested).mockReset().mockResolvedValue(false);
  });

  it('gives the earlier turn up once the new answer has begun, and answers then', async () => {
    writeTheTask();

    const response = await replacing(await savedTask('replace-task-answered'));

    expect(durable.order).toEqual(['handover', 'asked', 'replaced']);
    expect(persistQuestion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: expect.objectContaining({ role: 'user', replacesMessageIds: REPLACED }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('A new answer.');
  });

  it('goes on with the task when the page is left before the answer begins', async () => {
    const page = new AbortController();
    writeTheTask(() => page.abort());

    await replacing(await savedTask('replace-task-left'), page.signal);

    expect(durable.order).toEqual(['handover', 'asked', 'replaced']);
    // The response is given up with its reader, so only the run and its bill can tell.
    await vi.waitFor(() => expect(managedUsageMocks.finalize).toHaveBeenCalled());
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'completed' }),
    );
    await vi.waitFor(() =>
      expect(transitionCloudAgentRun).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.objectContaining({ runId: 'run-durable-1', state: 'ready_for_review' }),
      ),
    );
  });

  it.each([
    ['before it starts', false],
    ['while the model has not answered yet', true],
  ])('keeps the earlier turn when the person stops the task %s', async (_when, asked) => {
    const page = new AbortController();
    const stop = () => {
      page.abort();
      vi.mocked(isCloudAgentRunCancellationRequested).mockResolvedValue(true);
    };
    writeTheTask(asked ? stop : undefined);
    if (!asked) stop();

    const response = await replacing(await savedTask(`replace-stopped-${asked}`), page.signal);

    expect(response.status).toBe(499);
    expect(persistQuestion).not.toHaveBeenCalled();
    expect(durable.order).toEqual(asked ? ['handover', 'asked'] : []);
    expect(transitionCloudAgentRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ runId: 'run-durable-1', state: 'cancelled' }),
    );
    expect(managedUsageMocks.finalize).toHaveBeenCalledOnce();
  });

  it('keeps the earlier turn when the model refuses, and says why', async () => {
    zhipu.refuses = true;
    writeTheTask();

    const response = await replacing(await savedTask('replace-task-refused'));

    // The status a plain stream answers with when the provider turns our key away.
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: expect.any(String), message: expect.stringMatching(/\w/) },
    });
    expect(persistQuestion).not.toHaveBeenCalled();
  });

  it('gives the hold back when the new question cannot be saved', async () => {
    persistQuestion.mockRejectedValue(new Error('database unavailable'));
    writeTheTask();

    const response = await replacing(await savedTask('replace-task-unsaved'));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      error: { code: 'user_message_persistence_failed' },
    });
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
  });

  it('follows the durable run once that has given the earlier turn up', async () => {
    const encoder = new TextEncoder();
    const run = new TransformStream<Uint8Array, Uint8Array>();
    const writer = run.writable.getWriter();
    workflowMocks.start.mockResolvedValue({ workflowRunId: 'wrun_1', readable: run.readable });
    conversationRow({});
    let answered = false;
    const reply = replacing(await savedTask('replace-task-durable')).then((response) => {
      answered = true;
      return response;
    });

    await writer.write(encoder.encode('data: {"choices":[{"delta":{}}]}\n\n'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(answered).toBe(false);
    void writer.write(earlierTurnGivenUpFrame());
    void writer.write(encoder.encode('data: {"choices":[{"delta":{"content":"New."}}]}\n\n'));
    void writer.close();

    const response = await reply;
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('New.');
    expect(durable.runToolLoop).not.toHaveBeenCalled();
    expect(persistQuestion).not.toHaveBeenCalled();
  });

  it('gives the hold and the research run back when the question cannot be saved', async () => {
    const release = vi.fn(async () => undefined);
    vi.mocked(admitDeepResearchContinuation).mockResolvedValueOnce({
      runId: '00000000-0000-4000-8000-000000000001',
      release,
    });
    persistQuestion.mockRejectedValue(new Error('database unavailable'));

    const response = await replacing(approvedResearchRequest('replace-unsaved'));

    expect(response.status).toBe(503);
    expect(durable.order).toEqual([]);
    expect(release).toHaveBeenCalledOnce();
    expect(transitionCloudAgentRun).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ runId: 'run-durable-1', state: 'failed' }),
    );
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
    );
  });
});

describe('the request-scoped turn after a silent durable start', () => {
  beforeEach(arrangeTurn);

  async function settledTurn(declined: boolean) {
    autoMemory.mockClear();
    durable.runToolLoop.mockImplementationOnce(async function* (
      _processed: unknown,
      options: { onSafetyDeclined?: () => void },
    ) {
      if (declined) options.onSafetyDeclined?.();
      yield new TextEncoder().encode('data: [DONE]\n\n');
    } as never);
    const response = await POST(agiWorkRequest(declined ? 'durable-declined' : 'durable-answer'));
    await response.text();
  }

  it('starts no auto-memory call for a turn the provider blocked', async () => {
    await settledTurn(true);
    expect(durable.runToolLoop).toHaveBeenCalled();
    expect(autoMemory).not.toHaveBeenCalled();
  });

  it('still records auto-memory for an ordinary turn', async () => {
    await settledTurn(false);
    expect(autoMemory).toHaveBeenCalledOnce();
  });
});

type CompleteMockModule0 = typeof import('@/lib/api-auth');

type RetainedMockModule1 = typeof import('@/lib/error-handler');
type RetainedMockModule2 = typeof import('@/lib/logger');
type RetainedMockModule3 = typeof import('@/lib/cors');
type RetainedMockModule4 = typeof import('@shared/utils/env');
