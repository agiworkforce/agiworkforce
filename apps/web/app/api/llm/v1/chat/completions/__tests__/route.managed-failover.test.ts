import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { listCanonicalModels, SAFETY_DECLINED_ANSWER } from '@agiworkforce/types';
import { MAX_OVERLOAD_RETRIES, SAFETY_POLICY_REJECTION_CODE } from '@agiworkforce/provider-runtime';
import { STABLE_TURN_TOOLS_ENV } from '../lib/stable-turn-tools';
type ScanModule0 = typeof import('@/lib/server/terms');
type ScanModule1 = typeof import('@/lib/server/neon-db');
type ScanModule2 = typeof import('@agiworkforce/routing');
type ScanModule3 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule4 = typeof import('@/lib/services/provider-adapter-service');

const TRANSIENT_RETRY_MODEL = listCanonicalModels().find(
  (model) => model.transientSameRouteRetries === 1,
)?.id;
if (!TRANSIENT_RETRY_MODEL) {
  throw new Error('Canonical transient same-route retry fixture is missing');
}

const admitManagedTurnSlot = () => ({
  admitted: true,
  limit: null,
  active: 0,
  slot: { release: async () => {} },
});
// These fixtures rotate synthetic candidates the registry cannot name. The hop
// admission rules are covered on registry routes by
// managed-failover.readmission.test.ts and on a real turn by
// failover-policy-plumbing.test.ts.
type RoutingRequestModule = typeof import('@/lib/server/managed-cloud-routing/routing-request');

vi.mock('@/lib/server/managed-cloud-routing/routing-request', async (importOriginal) => ({
  ...(await importOriginal<RoutingRequestModule>()),
  explainManagedHopAdmission: () => [],
}));

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('@/lib/rate-limit', () => ({
  clientIpRateLimitIdentifier: vi.fn(() => 'client-ip'),
  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: vi.fn(async () => admitManagedTurnSlot()),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
type SkillCatalogModule = typeof import('@/lib/services/skill-catalog-service');
vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => ({
  ...(await importOriginal<SkillCatalogModule>()),
  loadSelectableSkillCatalog: async () => [],
}));

const tierMocks = vi.hoisted(() => ({
  canAccessModel: vi.fn((_model: string, _tier: string) => true),
}));
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: (model: string, tier: string) => tierMocks.canAccessModel(model, tier),
}));
// Terms standing is the auth gate's own concern (auth-gate-terms.test.ts); these
// turns run for an account that accepted the current version.
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  readTermsStanding: async () => ({ kind: 'current' }),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<ScanModule1>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule1>()),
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
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal()),
  validateEgressUrl: vi.fn(),
  validateUserImageUrl: vi.fn(),
  EgressPolicyError: class EgressPolicyError extends Error {},
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule2>()),
  handleCorsPreflightRequest: vi.fn().mockReturnValue(null),
  getCorsHeaders: vi.fn().mockReturnValue({}),
  getSecurityHeaders: vi.fn().mockReturnValue({}),
  withCorsRoute: (handler: (...args: unknown[]) => unknown) => handler,
}));
vi.mock('@shared/utils/env', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule3>()),
  requireEnv: vi.fn((key: string) => `mock-${key}`),
  getOptionalEnv: vi.fn((key: string) => `mock-${key}`),
}));

const routingMocks = vi.hoisted(() => ({
  resolveAutoRoute: vi.fn(),
}));
vi.mock('@agiworkforce/routing', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  resolveAutoRoute: (...args: unknown[]) => routingMocks.resolveAutoRoute(...args),
}));

const providerControl = vi.hoisted(() => ({
  anthropicChunks: [] as Array<Record<string, unknown>>,
  anthropicCalls: 0,
  /** How many calls get the failing chunks before one answers; null for every call. */
  anthropicFailures: null as number | null,
  openaiCalls: 0,
  openrouterRuns: [] as Array<Array<Record<string, unknown>>>,
  openrouterCalls: 0,
}));

vi.mock('@agiworkforce/providers-anthropic', () => ({
  createAnthropicAdapter: vi.fn(() => ({
    id: 'anthropic',
    label: 'Anthropic',
    auth: [],
    config: {},
    async catalog() {
      return [];
    },
    async *stream() {
      providerControl.anthropicCalls += 1;
      const { anthropicCalls, anthropicFailures } = providerControl;
      if (anthropicFailures !== null && anthropicCalls > anthropicFailures) {
        yield { type: 'text-delta', delta: 'Answered on the same route.' };
        yield { type: 'usage', inputTokens: 10, outputTokens: 6 };
        yield { type: 'stop', reason: 'end_turn' };
        return;
      }
      for (const chunk of providerControl.anthropicChunks) yield chunk;
    },
  })),
}));
vi.mock('@agiworkforce/providers-openai', () => ({
  createOpenAIAdapter: vi.fn(() => ({
    id: 'openai',
    label: 'OpenAI',
    auth: [],
    config: {},
    async catalog() {
      return [];
    },
    async *stream() {
      providerControl.openaiCalls += 1;
      yield { type: 'text-delta', delta: 'Fallback served this.' };
      yield { type: 'usage', inputTokens: 10, outputTokens: 5 };
      yield { type: 'stop', reason: 'end_turn' };
    },
  })),
}));
vi.mock('@agiworkforce/providers-google', () => ({
  createGoogleAdapter: vi.fn(() => ({
    id: 'google',
    label: 'Google',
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

function inertCompatAdapter(providerId: string) {
  return {
    [`create${providerId}Adapter`]: vi.fn(() => ({
      id: providerId.toLowerCase(),
      label: providerId,
      auth: [],
      config: {},
      async catalog() {
        return [];
      },
      async *stream() {
        yield { type: 'stop', reason: 'end_turn' };
      },
    })),
  };
}
vi.mock('@agiworkforce/providers-minimax', () => inertCompatAdapter('Minimax'));
vi.mock('@agiworkforce/providers-moonshot', () => inertCompatAdapter('Moonshot'));
vi.mock('@agiworkforce/providers-zhipu', () => inertCompatAdapter('Zhipu'));
vi.mock('@agiworkforce/providers-qwen', () => inertCompatAdapter('Qwen'));
vi.mock('@agiworkforce/providers-openrouter', () => ({
  createOpenRouterAdapter: vi.fn(() => ({
    id: 'openrouter',
    label: 'OpenRouter',
    auth: [],
    config: {},
    async catalog() {
      return [];
    },
    async *stream() {
      providerControl.openrouterCalls += 1;
      for (const chunk of providerControl.openrouterRuns.shift() ?? []) yield chunk;
    },
  })),
}));
vi.mock('@agiworkforce/providers-deepseek', () => inertCompatAdapter('DeepSeek'));
vi.mock('@agiworkforce/providers-xai', () => inertCompatAdapter('XAI'));
vi.mock('@agiworkforce/providers-perplexity', () => inertCompatAdapter('Perplexity'));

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
  finalize: vi.fn((_input: Record<string, unknown>) =>
    Promise.resolve({
      requestStatus: 'completed',
      operationResult: 'finalized',
      settlementStatus: 'succeeded',
      actualCostMicrousd: 40000,
    }),
  ),
  delivered: vi.fn(() => Promise.resolve()),
}));
const rlsMocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: rlsMocks.getUserScopedDb,
  getVerifiedBearerUserScopedDb: rlsMocks.getUserScopedDb,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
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
    settleCreditsDurably: vi.fn().mockResolvedValue(undefined),
    generateIdempotencyKey: (userId: string, operationType: string, requestId: string) =>
      `${userId}:${operationType}:${requestId}`,
  },
}));

const mockGetProviderFromModel = vi.fn();
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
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
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  CACHE_WRITE_FALLBACK_MULTIPLIERS: { write5m: 1.25, write1h: 2 },
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
}));

type ResponseBuilderModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/response-builder');
type RequestProcessorModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/request-processor');
const servedPolicy = vi.hoisted(() => ({
  zeroDataRetentionOnly: false,
  buildUpstreamErrorResponse: vi.fn(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/response-builder', async (importOriginal) => {
  const actual = await importOriginal<ResponseBuilderModule>();
  servedPolicy.buildUpstreamErrorResponse.mockImplementation(actual.buildUpstreamErrorResponse);
  return { ...actual, buildUpstreamErrorResponse: servedPolicy.buildUpstreamErrorResponse };
});
// The workspace's zero-retention policy, as processing would have read it for this turn.
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-processor', async (importOriginal) => {
  const actual = await importOriginal<RequestProcessorModule>();
  return {
    ...actual,
    processRequest: async (...args: Parameters<RequestProcessorModule['processRequest']>) => {
      const result = await actual.processRequest(...args);
      if (result.ok && servedPolicy.zeroDataRetentionOnly) result.zeroDataRetentionOnly = true;
      return result;
    },
  };
});

const savedTurns = vi.hoisted(() => ({ question: vi.fn(), failure: vi.fn() }));
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/persist-message', () => ({
  persistConversationMessage: savedTurns.question,
  withdrawConversationQuestion: vi.fn(async () => true),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/failed-turn-record', () => ({
  recordFailedTurn: savedTurns.failure,
}));

import { POST } from '@/app/api/llm/v1/chat/completions/route';
type ModelTiersModule = typeof import('@/lib/model-tiers');

const PRIMARY = 'fo-primary-model';
const FALLBACK = 'fo-fallback-model';
const SECOND_ANTHROPIC = 'fo-primary-sibling-model';

function makeRequest(model: string, stream: boolean): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'test-managed-failover',
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], stream }),
  });
}

/**
 * One rule for which provider serves a test model, so the plan the resolver
 * hands back and the dispatch layer's answer cannot disagree: the plan said
 * every fallback was on openai while `resolveProviderFromModel` put the
 * sibling route on anthropic, and only the second was ever read.
 */
function providerOfTestModel(modelKey: string): string {
  return modelKey === FALLBACK ? 'openai' : 'anthropic';
}

function selectedRoute(modelKey: string, fallbacks: string[]) {
  return {
    status: 'selected' as const,
    modelKey,
    provider: 'anthropic',
    providerModelId: modelKey,
    routeId: `route-${modelKey}`,
    harnessId: 'web/chat',
    taskType: 'simple_chat',
    reason: 'test',
    fallbacks: fallbacks.map((fallbackKey) => ({
      modelKey: fallbackKey,
      provider: providerOfTestModel(fallbackKey),
      providerModelId: fallbackKey,
      routeId: `route-${fallbackKey}`,
      harnessId: 'web/chat',
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  providerControl.anthropicChunks = [];
  providerControl.anthropicCalls = 0;
  providerControl.anthropicFailures = null;
  providerControl.openaiCalls = 0;
  providerControl.openrouterRuns = [];
  providerControl.openrouterCalls = 0;

  tierMocks.canAccessModel.mockReturnValue(true);
  mockGetClerkAuthUser.mockResolvedValue({
    userId: 'user-1',
    email: 'u@example.com',
    boundSurface: 'web',
  });
  mockGetSubscription.mockResolvedValue({
    id: 'sub_1',
    status: 'active',
    plan_tier: 'premium',
    stripe_price_id: 'price_pro',
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  });
  rlsMocks.getUserScopedDb.mockResolvedValue({
    organizationId: null,
    db: { query: vi.fn(async () => []) },
    userId: 'user-1',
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
  servedPolicy.zeroDataRetentionOnly = false;
  mockGetProviderFromModel.mockImplementation(providerOfTestModel);
  routingMocks.resolveAutoRoute.mockImplementation((input: { selection: string }) =>
    input.selection === 'auto'
      ? selectedRoute(PRIMARY, [FALLBACK])
      : selectedRoute(input.selection, []),
  );
});

function anthropicFailsWith(code: string, message: string): void {
  providerControl.anthropicChunks = [
    { type: 'error', code, message, retryable: true },
    { type: 'stop', reason: 'error' },
  ];
}

describe('managed failover, non-streaming', () => {
  it('success-after-fallback: a 503 primary rotates to the fallback, which serves; attribution and settlement follow the ACTUAL server; one reservation, one settlement', async () => {
    anthropicFailsWith('503', 'upstream unavailable');

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBe(200);

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      x_agi_workforce?: { provider?: string };
    };
    expect(providerControl.anthropicCalls).toBe(MAX_OVERLOAD_RETRIES);
    expect(providerControl.openaiCalls).toBe(1);
    expect(data.choices?.[0]?.message?.content).toBe('Fallback served this.');
    expect(data.model).toBe(FALLBACK);
    expect(data.x_agi_workforce?.provider).toBe('openai');

    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({ outcome: 'completed' });
  });

  it('rotates after a credential rejection: a 401 condemns the anthropic account, not the turn; one reservation, one completed settlement', async () => {
    anthropicFailsWith('401', 'authentication error');

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBe(200);
    expect(providerControl.anthropicCalls).toBe(1);
    expect(providerControl.openaiCalls).toBe(1);
    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({ outcome: 'completed' });
  });

  it('skips the remaining plan routes on the provider whose credential was rejected', async () => {
    anthropicFailsWith('401', 'authentication error');
    routingMocks.resolveAutoRoute.mockImplementation((input: { selection: string }) =>
      input.selection === 'auto'
        ? selectedRoute(PRIMARY, [SECOND_ANTHROPIC, FALLBACK])
        : selectedRoute(input.selection, []),
    );

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBe(200);
    expect(providerControl.anthropicCalls).toBe(1);
    expect(providerControl.openaiCalls).toBe(1);
  });

  it('surfaces the credential failure when every remaining route is on the rejected provider', async () => {
    anthropicFailsWith('401', 'authentication error');
    routingMocks.resolveAutoRoute.mockImplementation((input: { selection: string }) =>
      input.selection === 'auto'
        ? selectedRoute(PRIMARY, [SECOND_ANTHROPIC])
        : selectedRoute(input.selection, []),
    );

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(providerControl.anthropicCalls).toBe(1);
    expect(providerControl.openaiCalls).toBe(0);
    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({ outcome: 'failed' });
  });

  it('rotates Auto on a direct-provider 429 before any response bytes are sent', async () => {
    anthropicFailsWith('429', 'rate limit exceeded');

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBe(200);
    expect(providerControl.openaiCalls).toBe(1);
  });

  it('asks the one route of a named model again when it is overloaded, as streaming does', async () => {
    anthropicFailsWith('529', 'overloaded_error');
    providerControl.anthropicFailures = 1;

    const response = await POST(makeRequest(PRIMARY, false));

    expect(response.status).toBe(200);
    expect(providerControl.anthropicCalls).toBe(2);
    expect(providerControl.openaiCalls).toBe(0);
    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
  });

  it('explicit-never-rotates: an explicit selection with a 503 fails without rotation (the plan is structurally empty)', async () => {
    anthropicFailsWith('503', 'upstream unavailable');

    const response = await POST(makeRequest(PRIMARY, false));
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(providerControl.openaiCalls).toBe(0);
  });

  it.each([true, false])(
    'builds the error response with the workspace zero-retention policy the turn was served under (S-F78, zero retention: %s)',
    async (zeroDataRetentionOnly) => {
      servedPolicy.zeroDataRetentionOnly = zeroDataRetentionOnly;
      anthropicFailsWith('404', 'No endpoints found matching your data policy');

      const response = await POST(makeRequest(PRIMARY, false));

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(servedPolicy.buildUpstreamErrorResponse).toHaveBeenCalledTimes(1);
      expect(servedPolicy.buildUpstreamErrorResponse.mock.calls[0]?.[7]).toMatchObject({
        zeroDataRetentionOnly,
      });
    },
  );

  it('tier-recheck-per-attempt: a candidate the ladder no longer admits is skipped, and with no admissible candidate the original failure surfaces', async () => {
    anthropicFailsWith('503', 'upstream unavailable');
    tierMocks.canAccessModel.mockImplementation((model: string) => model !== FALLBACK);

    const response = await POST(makeRequest('auto', false));
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(providerControl.openaiCalls).toBe(0);
    expect(tierMocks.canAccessModel).toHaveBeenCalledWith(FALLBACK, 'premium');
  });
});

describe('managed failover, streaming, on the inline path a turn without loop tools takes', () => {
  beforeEach(() => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('retries an overloaded configured exact route once before any response bytes', async () => {
    providerControl.openrouterRuns = [
      [
        { type: 'error', code: '529', message: 'overloaded_error', retryable: true },
        { type: 'stop', reason: 'error' },
      ],
      [
        { type: 'text-delta', delta: 'Answered on the same route.' },
        { type: 'usage', inputTokens: 10, outputTokens: 6 },
        { type: 'stop', reason: 'end_turn' },
      ],
    ];
    mockGetProviderFromModel.mockImplementation((model: string) =>
      model === TRANSIENT_RETRY_MODEL ? 'openrouter' : providerOfTestModel(model),
    );
    routingMocks.resolveAutoRoute.mockImplementation((input: { selection: string }) =>
      input.selection === TRANSIENT_RETRY_MODEL
        ? { ...selectedRoute(TRANSIENT_RETRY_MODEL, []), provider: 'openrouter' }
        : selectedRoute(PRIMARY, [FALLBACK]),
    );

    const response = await POST(makeRequest(TRANSIENT_RETRY_MODEL, true));
    expect(response.status).toBe(200);
    const body = await response.text();

    expect(providerControl.openrouterCalls).toBe(2);
    expect(providerControl.openaiCalls).toBe(0);
    expect(body).toContain('Answered on the same route.');
    expect(body).not.toContain('overloaded_error');
    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
  });

  it('success-after-fallback: the fallback serves the SSE stream, stamped with the actual serving model; no failed-attempt text leaks', async () => {
    anthropicFailsWith('503', 'upstream unavailable');

    const response = await POST(makeRequest('auto', true));
    expect(response.status).toBe(200);
    const body = await response.text();

    expect(providerControl.openaiCalls).toBe(1);
    expect(body).toContain('Fallback served this.');
    expect(body).toContain(FALLBACK);
    expect(body).not.toContain('upstream unavailable');
    expect(body).not.toContain(PRIMARY);

    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({ outcome: 'completed' });
  });

  it('builds the error response with the workspace zero-retention policy the turn was served under (S-F78)', async () => {
    servedPolicy.zeroDataRetentionOnly = true;
    anthropicFailsWith('404', 'No endpoints found matching your data policy');

    const response = await POST(makeRequest(PRIMARY, true));

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(servedPolicy.buildUpstreamErrorResponse).toHaveBeenCalledTimes(1);
    expect(servedPolicy.buildUpstreamErrorResponse.mock.calls[0]?.[7]).toMatchObject({
      zeroDataRetentionOnly: true,
    });
  });

  // A typed policy refusal on the first chunk is the provider's block, not a
  // failed route: the chat surface gets the declined sentence like every other
  // hosted path, and the turn settles as a block with the hold released.
  it('ends a typed policy block on the first chunk as the declined sentence, never an HTTP failure', async () => {
    providerControl.anthropicChunks = [
      {
        type: 'error',
        message: 'Input data may contain inappropriate content.',
        retryable: false,
        classification: {
          category: 'safety',
          code: SAFETY_POLICY_REJECTION_CODE,
          retryable: false,
          fallbackable: false,
        },
      },
      { type: 'stop', reason: 'error' },
    ];

    const response = await POST(makeRequest('auto', true));
    expect(response.status).toBe(200);
    const body = await response.text();

    expect(body).toContain(SAFETY_DECLINED_ANSWER);
    expect(body).not.toContain('x_stream_error');
    expect(body).not.toContain('inappropriate content');
    expect(providerControl.openaiCalls).toBe(0);
    expect(servedPolicy.buildUpstreamErrorResponse).not.toHaveBeenCalled();
    expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
    });
    expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
  });

  it("ends the same block on the person's Continue on the refusal finish, with the hold released", async () => {
    providerControl.anthropicChunks = [
      {
        type: 'error',
        message: 'Input data may contain inappropriate content.',
        retryable: false,
        classification: {
          category: 'safety',
          code: SAFETY_POLICY_REJECTION_CODE,
          retryable: false,
          fallbackable: false,
        },
      },
      { type: 'stop', reason: 'error' },
    ];
    const continued = new NextRequest('http://localhost/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'test-managed-failover-continue',
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model: 'auto',
        stream: true,
        messages: [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: 'Hello, here is' },
        ],
      }),
    });

    const response = await POST(continued);
    expect(response.status).toBe(200);
    const body = await response.text();

    expect(body).not.toContain(SAFETY_DECLINED_ANSWER);
    expect(body).toContain('"finish_reason":"refusal"');
    expect(servedPolicy.buildUpstreamErrorResponse).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
    expect(managedUsageMocks.finalize.mock.calls[0]![0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
    });
    expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
  });

  it('never-mid-stream: once the primary delivered its first byte, a later failure keeps current behavior, no rotation, no second provider call', async () => {
    providerControl.anthropicChunks = [
      { type: 'text-delta', delta: 'primary partial text' },
      { type: 'error', code: '503', message: 'upstream died mid-stream', retryable: true },
      { type: 'stop', reason: 'error' },
    ];

    const response = await POST(makeRequest('auto', true));
    expect(response.status).toBe(200);
    const body = await response.text();

    expect(body).toContain('primary partial text');
    expect(providerControl.openaiCalls).toBe(0);
  });
});

type CompleteMockModule0 = typeof import('@/lib/api-auth');

type RetainedMockModule1 = typeof import('@/lib/logger');
type RetainedMockModule2 = typeof import('@/lib/cors');
type RetainedMockModule3 = typeof import('@shared/utils/env');

describe.each([true, false])('a turn that replaces an earlier one (streaming: %s)', (stream) => {
  const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000ac';
  const REPLACED = ['00000000-0000-4000-8000-0000000000a1'];
  const replacing = (signal?: AbortSignal) =>
    POST(
      new NextRequest('http://localhost/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
          'Idempotency-Key': `test-replacing-${stream}`,
          'x-agi-surface': 'web',
        },
        ...(signal ? { signal } : {}),
        body: JSON.stringify({
          model: PRIMARY,
          messages: [{ role: 'user', content: 'hi' }],
          stream,
          conversation_id: CONVERSATION_ID,
          assistant_message_id: '00000000-0000-4000-8000-0000000000c1',
          user_message: {
            id: '00000000-0000-4000-8000-0000000000b1',
            metadata: {},
            replaces_message_ids: REPLACED,
          },
        }),
      }),
    );

  beforeEach(() => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
    savedTurns.question.mockReset();
    savedTurns.question.mockResolvedValue({ id: 'saved', content: '' });
    savedTurns.failure.mockReset();
    const query = async (sql: string) =>
      /web_conversations/i.test(sql) && !/web_messages/i.test(sql)
        ? [{ id: CONVERSATION_ID, user_id: 'user-1' }]
        : [];
    const tx = { query, execute: async () => 0 };
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      userId: 'user-1',
      db: { ...tx, transaction: async (fn: (scoped: unknown) => unknown) => fn(tx) },
    });
    providerControl.anthropicChunks = [
      { type: 'text-delta', delta: 'A new answer.' },
      { type: 'usage', inputTokens: 10, outputTokens: 6 },
      { type: 'stop', reason: 'end_turn' },
    ];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps the earlier turn when no route answers', async () => {
    anthropicFailsWith('503', 'upstream unavailable');

    const response = await replacing();

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(savedTurns.question).not.toHaveBeenCalled();
    expect(savedTurns.failure).not.toHaveBeenCalled();
  });

  it('replaces it once a route answers', async () => {
    const response = await replacing();

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('A new answer.');
    expect(savedTurns.question).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: expect.objectContaining({ replacesMessageIds: REPLACED }),
      }),
    );
  });

  it('gives the hold back when the question cannot be saved', async () => {
    savedTurns.question.mockRejectedValue(new Error('database unavailable'));

    const response = await replacing();

    expect(response.status).toBe(503);
    // The answer was already made, so what it cost is booked with the release.
    expect(managedUsageMocks.finalize).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: expect.any(Number),
      }),
    );
    const [[settled]] = managedUsageMocks.finalize.mock.calls as [
      [{ absorbedProviderCostMicrousd: number }],
    ];
    expect(settled.absorbedProviderCostMicrousd).toBeGreaterThan(0);
  });
});
