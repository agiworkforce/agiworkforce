import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { requireProviderDefaultModel } from '@agiworkforce/types';
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
  connectorReleased: () => true,
  hasReleasedConnectors: () => true,
}));

type ScanModule0 = typeof import('@/lib/server/terms');
type StartCloudAgentWorkflowModule = typeof import('@/lib/workflows/start-cloud-agent-workflow');
type ScanModule1 = typeof import('@/lib/github-app');
type ScanModule2 = typeof import('@/lib/connectors/oauth-store');
type ScanModule3 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule4 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ScanModule5 = typeof import('@/lib/user-connector-tools');
type ScanModule6 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');
type ScanModule7 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing');
type ScanModule8 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule9 = typeof import('@/lib/services/provider-adapter-service');
type ScanModule10 = typeof import('@/lib/server/adult-eligibility');

const ZHIPU_MODEL_ID = requireProviderDefaultModel('zhipu');
const USER_ID = 'user-1';
const GITHUB_SERVER_ID = 'github';

const admitManagedTurnSlot = () => ({
  admitted: true,
  limit: null,
  active: 0,
  slot: { release: async () => {} },
});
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
  const actual = await importOriginal<ScanModule10>();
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
  acquireManagedTurnSlot: vi.fn(async () => admitManagedTurnSlot()),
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

/**
 * The connector data the account owns. Everything above this line is the
 * ordinary route harness. The catalog module is wrapped only to count calls;
 * the real implementation still builds the tool definitions, because the join
 * between a connected connector and the turn's tool catalog is exactly what
 * this file exists to prove. Every other route test stubs that module wholesale,
 * so severing the wiring would fail nothing.
 */
const connectorData = vi.hoisted(() => ({
  githubInstallations: [] as { installation_id: number; account_login: string }[],
}));

vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  isGitHubAppConfigured: () => true,
  isGitHubInstallationLinkingAvailable: () => true,
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: vi.fn(async (sql: string) =>
      /github_installations/i.test(sql) ? connectorData.githubInstallations : [],
    ),
  }),
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: () => ({ query: vi.fn(async () => []) }),
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  getUserConnectorOAuthGrantSummaries: vi.fn(async () => []),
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
const workflowMocks = vi.hoisted(() => ({ start: vi.fn(), loadMcpTools: vi.fn() }));
const toolLoopMocks = vi.hoisted(() => ({ classify: vi.fn() }));
const connectorCatalogMocks = vi.hoisted(() => ({ load: vi.fn() }));
const toolPolicyMocks = vi.hoisted(() => ({ loadTurn: vi.fn(), loadPolicy: vi.fn() }));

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
  ...(await importOriginal<ScanModule3>()),
  createCloudAgentRun: runServiceMocks.createRun,
  findActiveCloudAgentRunForConversation: runServiceMocks.findActive,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadMcpToolDefs: workflowMocks.loadMcpTools,
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    loadUserConnectorToolCatalog: (
      ...args: Parameters<typeof actual.loadUserConnectorToolCatalog>
    ) => {
      connectorCatalogMocks.load(...args);
      return actual.loadUserConnectorToolCatalog(...args);
    },
  };
});
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return {
    ...actual,
    loadTurnToolPermissions: (...args: Parameters<typeof actual.loadTurnToolPermissions>) => {
      toolPolicyMocks.loadTurn(...args);
      return actual.loadTurnToolPermissions(...args);
    },
    loadToolApprovalPolicy: (...args: Parameters<typeof actual.loadToolApprovalPolicy>) => {
      toolPolicyMocks.loadPolicy(...args);
      return actual.loadToolApprovalPolicy(...args);
    },
  };
});

/**
 * The seam the turn's tool catalog passes through. Capturing it here is what
 * makes "reached the turn" observable without asserting on provider bytes.
 */
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing', async (importOriginal) => {
  const actual = await importOriginal<ScanModule7>();
  return {
    ...actual,
    classifyToolLoopInputs: (...args: Parameters<typeof actual.classifyToolLoopInputs>) => {
      toolLoopMocks.classify(...args);
      return actual.classifyToolLoopInputs(...args);
    },
  };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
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
  const actual = await importOriginal<ScanModule9>();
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
type ModelTiersModule = typeof import('@/lib/model-tiers');

type TypesModule = typeof import('@agiworkforce/types');

interface ToolDef {
  serverId: string;
  toolName: string;
}

function offeredConnectorTools(): ToolDef[] {
  const call = toolLoopMocks.classify.mock.calls.at(-1);
  const mcpTools = (call?.[0] ?? []) as ToolDef[];
  return mcpTools.filter((tool) => tool.serverId === GITHUB_SERVER_ID);
}

function makeRequest(
  disabledConnectorIds?: string[],
  connectorToolsEnabled?: boolean,
  content = 'open the pull request diff',
  webSearch = false,
): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': `connector-reach-${Date.now()}-${Math.random()}`,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: ZHIPU_MODEL_ID,
      messages: [{ role: 'user', content }],
      stream: true,
      ...(webSearch ? { web_search: true } : {}),
      ...(disabledConnectorIds ? { disabled_connector_ids: disabledConnectorIds } : {}),
      ...(connectorToolsEnabled === undefined
        ? {}
        : { connector_tools_enabled: connectorToolsEnabled }),
    }),
  });
}

function makeApiKeyRequest(connectorToolsEnabled?: boolean): NextRequest {
  const request = makeRequest(undefined, connectorToolsEnabled);
  request.headers.set('Authorization', 'Bearer sk_live_connector_reach');
  request.headers.delete('x-agi-surface');
  return request;
}

function arrangePaidTurn(): void {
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
    db: { query: vi.fn(async () => []) },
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
  workflowMocks.start.mockResolvedValue({
    workflowRunId: 'wrun_connector_1',
    readable: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
      },
    }),
  });
  runServiceMocks.findActive.mockResolvedValue(null);
  runServiceMocks.createRun.mockResolvedValue({
    id: 'run-connector-1',
    userId: USER_ID,
    requestId: 'request-connector-1',
    state: 'running',
    originSurface: 'web',
    workMode: 'chat',
    provider: 'zhipu',
    model: ZHIPU_MODEL_ID,
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  });
}

describe('WEB-CONNECTORS-NO-RUNTIME-EFFECT-01 · connectors reach the turn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connectorData.githubInstallations = [];
    arrangePaidTurn();
  });

  it('offers a connected connector its tools on the turn', async () => {
    connectorData.githubInstallations = [{ installation_id: 42, account_login: 'acme' }];

    await POST(makeRequest());

    const tools = offeredConnectorTools();
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.map((tool) => tool.toolName)).toContain('get_pull_request_diff');
  });

  it('offers nothing for a connector the account has not connected', async () => {
    connectorData.githubInstallations = [];

    await POST(makeRequest());

    expect(offeredConnectorTools()).toEqual([]);
  });

  it('offers nothing for a connected connector the turn switched off', async () => {
    connectorData.githubInstallations = [{ installation_id: 42, account_login: 'acme' }];

    await POST(makeRequest([GITHUB_SERVER_ID]));

    expect(offeredConnectorTools()).toEqual([]);
  });

  it('skips connector discovery and connector permission reads after the client confirms none are enabled', async () => {
    await POST(makeRequest(undefined, false, 'Hello'));

    expect(connectorCatalogMocks.load).not.toHaveBeenCalled();
    for (const call of toolPolicyMocks.loadTurn.mock.calls) {
      expect(call[2]).toMatchObject({ connectorPermissionsRequired: false });
    }
    expect(offeredConnectorTools()).toEqual([]);
  });

  it('offers an API key no connector tools unless its request turns them on', async () => {
    connectorData.githubInstallations = [{ installation_id: 42, account_login: 'acme' }];

    await POST(makeApiKeyRequest());

    expect(toolLoopMocks.classify).toHaveBeenCalled();
    expect(connectorCatalogMocks.load).not.toHaveBeenCalled();
    expect(offeredConnectorTools()).toEqual([]);
  });

  it('offers an API key the connected apps when its request turns them on', async () => {
    connectorData.githubInstallations = [{ installation_id: 42, account_login: 'acme' }];

    await POST(makeApiKeyRequest(true));

    expect(offeredConnectorTools().map((tool) => tool.toolName)).toContain('get_pull_request_diff');
  });

  it('still loads approval policy when a no-connector turn offers a platform tool', async () => {
    await POST(makeRequest(undefined, false, 'Search the web for today’s weather', true));

    expect(connectorCatalogMocks.load).not.toHaveBeenCalled();
    expect(toolPolicyMocks.loadPolicy).toHaveBeenCalledTimes(1);
    // A plain chat turn carries no agent, so no agent approval level applies.
    expect(toolPolicyMocks.loadPolicy).toHaveBeenCalledWith(expect.anything(), USER_ID, null);
    expect(toolPolicyMocks.loadTurn).not.toHaveBeenCalled();
  });
});

type CompleteMockModule0 = typeof import('@/lib/api-auth');

type RetainedMockModule1 = typeof import('@/lib/error-handler');
type RetainedMockModule2 = typeof import('@/lib/logger');
type RetainedMockModule3 = typeof import('@/lib/cors');
type RetainedMockModule4 = typeof import('@shared/utils/env');
