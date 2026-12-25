import { afterEach, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ANSWER_UI_TOOL_NAME,
  INTERACTIVE_CARD_REQUEST_KEY,
  KNOWN_INTERACTIVE_CARD_KINDS,
  getModelMetadataById,
  listCanonicalModels,
  requireProviderDefaultModel,
} from '@agiworkforce/types';
import { SYNTHETIC_MODELS } from '@agiworkforce/types/synthetic-catalog';
import { SKILL_TOOL_NAME } from '@agiworkforce/skills';
import { isMemoryTool, memoryToolDefinitions } from '@/lib/server/tools/memory-tools';
import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';
import { dispatchProviderForSelectedRoute } from '@/lib/services/aggregator-routing';
import { createError } from '@/lib/errors';
import { CloudAgentCapabilityRefusedError } from '@/lib/workflows/cloud-agent-capability-refusal';
import { STABLE_TURN_TOOLS_ENV } from '../lib/stable-turn-tools';
type ScanModule0 = typeof import('@/lib/server/terms');
type ScanModule1 = typeof import('@/lib/server/neon-db');
type ScanModule2 = typeof import('@/lib/services/free-trial-service');
type ScanModule3 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule4 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule6 = typeof import('@/lib/services/provider-adapter-service');
type NextServerModule = typeof import('next/server');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

const COMPAT_PROVIDER_CASES = [
  { provider: 'zhipu', content: 'Zhipu says hi.' },
  { provider: 'qwen', content: 'Qwen says hi.' },
  { provider: 'deepseek', content: 'DeepSeek says hi.' },
  { provider: 'xai', content: 'XAI says hi.' },
  // Perplexity is absent: its chat models are unavailable until the harness moves
  // to the Agent API, and the provider has no default chat model to dispatch.
] as const;

const COMPAT_CASES = COMPAT_PROVIDER_CASES.map(({ provider, content }) => ({
  provider,
  model: requireProviderDefaultModel(provider),
  content,
}));

// What each mocked adapter answers, keyed by the dispatch provider id. A developer whose own
// API is legally excluded is served by the gateway route admission chose, so the turn must
// reach that gateway's adapter, never the developer's.
const ADAPTER_REPLY_BY_DISPATCH_PROVIDER: Readonly<Record<string, string>> = {
  ...Object.fromEntries(COMPAT_PROVIDER_CASES.map(({ provider, content }) => [provider, content])),
  openrouter: 'OpenRouter says hi.',
  vercel_gateway: 'Vercel Gateway says hi.',
  moonshot: 'Moonshot says hi.',
};

/** The dispatch providers of every route admission admits for the model, primary and fallbacks. */
function admittedDispatchProviders(model: string): string[] {
  const decision = resolveWebCloudModelRoute(model, 'premium', 'general', ZERO_COST_USAGE);
  if (decision.status !== 'selected') throw new Error(`no admitted route for ${model}`);
  return [decision, ...decision.fallbacks]
    .filter((route) => route.modelKey === decision.modelKey)
    .map((route) => dispatchProviderForSelectedRoute(route));
}

const ZERO_COST_USAGE = { estimatedInputTokens: 0, estimatedOutputTokens: 0 };

function hasManagedRoute(model: string): boolean {
  return (
    resolveWebCloudModelRoute(model, 'premium', 'general', ZERO_COST_USAGE).status === 'selected'
  );
}

// Managed cloud admits a model no plan table names only for the plans the
// catalog grants it (S-F53), so the Zhipu model is taken on the paid plan these
// turns run on, and a free-trial turn takes an OpenAI-compatible model Free has.
const ZHIPU_MODEL_ID = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      candidate.provider === 'zhipu' &&
      ['premium', 'max'].every(
        (tier) =>
          resolveWebCloudModelRoute(candidate.id, tier, 'general', ZERO_COST_USAGE).status ===
          'selected',
      ),
  );
  if (!model) throw new Error('no Zhipu model is admitted on the paid plans');
  return model.id;
})();

const FREE_COMPAT_MODEL = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      ['zhipu', 'qwen', 'moonshot', 'deepseek'].includes(candidate.provider) &&
      resolveWebCloudModelRoute(candidate.id, 'free', 'general', ZERO_COST_USAGE).status ===
        'selected',
  );
  if (!model) throw new Error('no OpenAI-compatible model is admitted on the free plan');
  return { id: model.id, provider: model.provider };
})();
// No served catalog model is tool-less, so the gate below runs on a synthetic one added to a copy of
// the catalog (see the `vi.mock` calls and `@agiworkforce/types/synthetic-catalog`).
const TOOLLESS_MODEL_ID = SYNTHETIC_MODELS.toollessSearch.id;

const admitManagedTurnSlot = () => ({
  admitted: true,
  limit: null,
  active: 0,
  slot: { release: async () => {} },
});
const agentTurnMocks = vi.hoisted(() => ({ loadAgentTurnConfig: vi.fn() }));
const nextServerMocks = vi.hoisted(() => ({ after: vi.fn() }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: nextServerMocks.after,
}));

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
// Counting a Deep Research run needs the key-value store; this file tests the
// dispatch, and deep-research-count.test.ts tests the count.
vi.mock('@/lib/server/deep-research-count', async (importOriginal) => {
  const admitted = async () => ({
    runId: '00000000-0000-4000-8000-000000000001',
    release: async () => undefined,
  });
  return {
    ...(await importOriginal()),
    admitDeepResearchRun: vi.fn(admitted),
    admitDeepResearchContinuation: vi.fn(admitted),
  };
});
vi.mock('@/lib/agents/agent-turn-config', async (importOriginal) => ({
  ...(await importOriginal<AgentTurnConfigModule>()),
  loadAgentTurnConfig: agentTurnMocks.loadAgentTurnConfig,
}));

vi.mock('@agiworkforce/types/models.json', async () => {
  const actual = await vi.importActual<{ default: Record<string, unknown> }>(
    '@agiworkforce/types/models.json',
  );
  const registry = await vi.importActual<{ modelRegistry: Record<string, unknown> }>(
    '@agiworkforce/model-registry',
  );
  const { catalogWithSyntheticModels } = await import('@agiworkforce/types/synthetic-catalog');
  return { default: catalogWithSyntheticModels(actual.default, registry.modelRegistry) };
});
vi.mock('@agiworkforce/model-registry', async () => {
  const actual = await vi.importActual<{ modelRegistry: Record<string, unknown> }>(
    '@agiworkforce/model-registry',
  );
  const catalog = await vi.importActual<{ default: Record<string, unknown> }>(
    '@agiworkforce/types/models.json',
  );
  const { registryWithSyntheticModels } = await import('@agiworkforce/types/synthetic-catalog');
  return {
    ...actual,
    modelRegistry: registryWithSyntheticModels(actual.modelRegistry, catalog.default),
  };
});
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
  connectorReleased: () => true,
  hasReleasedConnectors: () => true,
}));
vi.mock('@/lib/rate-limit', () => ({
  clientIpRateLimitIdentifier: vi.fn(() => 'client-ip'),
  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: vi.fn(async () => admitManagedTurnSlot()),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
type SkillCatalogModule = typeof import('@/lib/services/skill-catalog-service');
const skillCatalogMocks = vi.hoisted(() => ({ bundled: false, loaded: [] as number[] }));
vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => {
  const actual = await importOriginal<SkillCatalogModule>();
  return {
    ...actual,
    loadSelectableSkillCatalog: async (
      ...args: Parameters<typeof actual.loadSelectableSkillCatalog>
    ) => {
      const skills = skillCatalogMocks.bundled
        ? await actual.loadSelectableSkillCatalog(...args)
        : [];
      skillCatalogMocks.loaded.push(skills.length);
      return skills;
    },
  };
});
vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<RetainedMockModule1>()),
  withErrorHandler: <T extends (...args: never[]) => unknown>(handler: T) => handler,
}));
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: () => true,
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
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal()),
  validateEgressUrl: vi.fn(),
  validateUserImageUrl: vi.fn(),
  EgressPolicyError: class EgressPolicyError extends Error {},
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

const providerRequests = vi.hoisted(() => [] as unknown[]);

function offeredToolNames(providerRequest: unknown): string[] {
  const tools = (providerRequest as { tools?: unknown[] } | undefined)?.tools ?? [];
  return tools.map((tool) => {
    const candidate = tool as { name?: string; function?: { name?: string } };
    return candidate.function?.name ?? candidate.name ?? '';
  });
}

function compatAdapterMock(providerId: string, content: string) {
  return {
    [`create${providerId}Adapter`]: vi.fn(() => ({
      id: providerId.toLowerCase(),
      label: providerId,
      auth: [],
      config: {},
      async catalog() {
        return [];
      },
      async *stream(providerRequest: unknown) {
        providerRequests.push(providerRequest);
        yield { type: 'text-delta', delta: content };
        yield { type: 'usage', inputTokens: 10, outputTokens: 5 };
        yield { type: 'stop', reason: 'end_turn' };
      },
    })),
  };
}

vi.mock('@agiworkforce/providers-zhipu', () => compatAdapterMock('Zhipu', 'Zhipu says hi.'));
vi.mock('@agiworkforce/providers-moonshot', () =>
  compatAdapterMock('Moonshot', 'Moonshot says hi.'),
);
vi.mock('@agiworkforce/providers-qwen', () => compatAdapterMock('Qwen', 'Qwen says hi.'));
vi.mock('@agiworkforce/providers-openrouter', () =>
  compatAdapterMock('OpenRouter', 'OpenRouter says hi.'),
);
vi.mock('@agiworkforce/providers-deepseek', () =>
  compatAdapterMock('DeepSeek', 'DeepSeek says hi.'),
);
vi.mock('@agiworkforce/providers-xai', () => compatAdapterMock('XAI', 'XAI says hi.'));
vi.mock('@agiworkforce/providers-vercel-gateway', () =>
  compatAdapterMock('VercelGateway', 'Vercel Gateway says hi.'),
);
vi.mock('@agiworkforce/providers-perplexity', () =>
  compatAdapterMock('Perplexity', 'Perplexity says hi.'),
);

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
      actualCostMicrousd: 40000,
    }),
  ),
  delivered: vi.fn(() => Promise.resolve()),
}));

const rlsMocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
}));

const workflowRouteMocks = vi.hoisted(() => ({
  start: vi.fn(),
  supersede: vi.fn(async () => undefined),
  transition: vi.fn(async () => undefined),
  createRun: vi.fn(),
  findActive: vi.fn(),
  loadMcpTools: vi.fn(),
  loadConnectorTools: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: rlsMocks.getUserScopedDb,
  getVerifiedBearerUserScopedDb: rlsMocks.getUserScopedDb,
}));

// Only the reservation entry points are stubbed; `isFreePlanTier` and the policy
// constants stay real. `isFreeTrialRequest` answers false by default so every
// existing paid case below is unaffected.
const freeTrialMocks = vi.hoisted(() => ({
  isFreeTrial: vi.fn(() => false),
  begin: vi.fn(),
  applyBudget: vi.fn(() => ({ ok: true, maxOutputTokens: 4096 })),
  settle: vi.fn(async () => undefined),
}));

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  isFreeTrialRequest: freeTrialMocks.isFreeTrial,
  beginFreeTrialRequest: freeTrialMocks.begin,
  applyFreeTrialProviderBudget: freeTrialMocks.applyBudget,
  settleFreeTrialRequest: freeTrialMocks.settle,
}));

vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  startCloudAgentWorkflowExecution: workflowRouteMocks.start,
}));

// The handover writes the supersede mark to the run ledger, which the fake database cannot answer.
vi.mock('@/lib/services/cloud-agent-execution-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  supersedeCloudAgentWorkflow: workflowRouteMocks.supersede,
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  createCloudAgentRun: workflowRouteMocks.createRun,
  findActiveCloudAgentRunForConversation: workflowRouteMocks.findActive,
  transitionCloudAgentRun: workflowRouteMocks.transition,
}));

vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  MAX_CONNECTOR_TOOLS_PER_USER: 32,
  loadUserConnectorToolCatalog: workflowRouteMocks.loadConnectorTools,
  makeUserConnectorExecutor: vi.fn(),
  withUserConnectorMcpHandle: vi.fn(async () => null),
}));

vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadMcpToolDefs: workflowRouteMocks.loadMcpTools,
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
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    estimateCost: vi.fn(() => 5),
    estimateCostMicrousd: vi.fn(() => 50000),
    calculateCost: vi.fn(() => 4),
    calculateCostMicrousd: vi.fn(() => 40000),
    calculateCacheWriteCeilingMicrousd: vi.fn(() => 50000),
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
import {
  recordDurableTransportClaim,
  DURABLE_FIRST_EVENT_BUDGET_ENV,
  DURABLE_FIRST_EVENT_BUDGET_EVENT,
} from '@/lib/workflows/durable-stream-liveness';
import { logger } from '@/lib/logger';
import { CHAT_TURN_PHASE, CHAT_TURN_SPAN } from '@/app/api/llm/v1/chat/completions/lib/turn-phases';
type ModelTiersModule = typeof import('@/lib/model-tiers');

type AgentTurnConfigModule = typeof import('@/lib/agents/agent-turn-config');

type TypesModule = typeof import('@agiworkforce/types');

function makeRequest(
  model: string,
  conversationId?: string,
  stream = false,
  extra: Record<string, unknown> = {},
): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'test-managed-chat-request',
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'hi' }],
      stream,
      ...(conversationId ? { conversation_id: conversationId } : {}),
      ...extra,
    }),
  });
}

function makeAgiWorkRequest(model: string, conversationId?: string): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-token',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'test-durable-agi-work-request',
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'complete this durable task' }],
      stream: true,
      work_mode: 'agiwork',
      ...(conversationId ? { conversation_id: conversationId } : {}),
    }),
  });
}

function makeSubscription() {
  return {
    id: 'sub_1',
    status: 'active',
    plan_tier: 'premium',
    stripe_price_id: 'price_pro',
    current_period_start: new Date().toISOString(),
    current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  };
}

describe.each(COMPAT_CASES)(
  'POST /api/llm/v1/chat/completions, $provider adapter dispatch (task #34)',
  ({ provider, model }) => {
    // llm-guardrail-allow: registry-derived fixture, needs a managed route for the model, D-2026-09-10-01
    it.skipIf(!hasManagedRoute(model))(
      `routes an explicit ${provider} model through the adapter of its admitted route (needs a managed route in the registry)`,
      async () => {
        vi.clearAllMocks();
        mockGetClerkAuthUser.mockResolvedValue({
          userId: 'user-1',
          email: 'u@example.com',
          boundSurface: 'web',
        });
        mockGetSubscription.mockResolvedValue(makeSubscription());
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
        mockGetProviderFromModel.mockReturnValue(provider);

        const response = await POST(makeRequest(model));
        expect(response.status).toBe(200);

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          x_agi_workforce?: { provider?: string };
        };

        const dispatched = data.x_agi_workforce?.provider ?? '';
        expect(admittedDispatchProviders(model)).toContain(dispatched);
        expect(data.choices?.[0]?.message?.content).toBe(
          ADAPTER_REPLY_BY_DISPATCH_PROVIDER[dispatched],
        );
      },
    );
  },
);

describe('Managed Web provider admission', () => {
  it.each([
    ['groq', 'fixture-unroutable-groq-model'],
    ['openrouter', 'fixture-unroutable-openrouter-model'],
  ])('rejects %s when it has no selectable Managed Web route', async (provider, model) => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      db: { query: vi.fn(async () => []) },
      userId: 'user-1',
    });
    mockGetProviderFromModel.mockReturnValue(provider);

    const response = await POST(makeRequest(model));

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'model_route_unavailable' },
    });
    expect(mockCheckAvailable).not.toHaveBeenCalled();
  });
});

describe('Managed Web conversation ownership', () => {
  it('rejects a foreign conversation before reserving credits or starting a provider', async () => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'attacker-user',
      email: 'a@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    const query = vi.fn().mockResolvedValue([]);
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      db: { query },
      userId: 'attacker-user',
    });
    mockGetProviderFromModel.mockReturnValue('zhipu');

    const response = await POST(
      makeRequest(ZHIPU_MODEL_ID, '0190a000-0000-7000-8000-0000000000cc'),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'conversation_not_found' },
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/web_conversations[\s\S]*user_id\s*=\s*\$2/i),
      ['0190a000-0000-7000-8000-0000000000cc', 'attacker-user'],
    );
    expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
  });
});

describe('Managed Web conversation run as a custom agent', () => {
  it("refuses a paused agent's chat with 409 before reserving credits", async () => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue(makeSubscription());
    const conversationId = '0190a000-0000-7000-8000-0000000000dd';
    const query = vi.fn(async (sql: string) =>
      /from web_conversations c/.test(sql)
        ? [
            {
              id: conversationId,
              project_id: null,
              is_temporary: false,
              selected_route_id: null,
              instructions: null,
              agent_id: 'agent-1',
            },
          ]
        : [],
    );
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      db: { query },
      userId: 'user-1',
    });
    mockGetProviderFromModel.mockReturnValue('zhipu');
    agentTurnMocks.loadAgentTurnConfig.mockResolvedValue({
      ok: false,
      code: 'agent_paused',
      message: 'Support bot is paused. Its owner can resume it from Agents.',
    });

    const response = await POST(makeRequest(ZHIPU_MODEL_ID, conversationId));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'agent_paused' },
    });
    expect(agentTurnMocks.loadAgentTurnConfig).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'agent-1',
    );
    expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
  });
});

describe('Managed Web AGI Work dispatch', () => {
  function arrangePaidAgenticTurn(): void {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue({ ...makeSubscription(), plan_tier: 'max' });
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      // Run admission counts live runs under a per-account lock in one transaction.
      db: {
        query: vi.fn(async () => []),
        transaction: async (fn: (tx: unknown) => unknown) => fn({ query: async () => [] }),
      },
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
    mockGetProviderFromModel.mockReturnValue('zhipu');
    workflowRouteMocks.loadMcpTools.mockResolvedValue([]);
    workflowRouteMocks.loadConnectorTools.mockResolvedValue({
      tools: [],
      dropped: [],
      limit: 32,
    });
    workflowRouteMocks.createRun.mockResolvedValue({
      id: 'run-durable-1',
      userId: 'user-1',
      requestId: 'request-durable-1',
      state: 'queued',
      originSurface: 'web',
      workMode: 'agiwork',
      provider: 'zhipu',
      model: ZHIPU_MODEL_ID,
      createdAt: '2026-07-18T00:00:00.000Z',
      updatedAt: '2026-07-18T00:00:00.000Z',
    });
  }

  function durableWorkflowStream() {
    return {
      workflowRunId: 'wrun_durable_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    };
  }

  const DURABLE_BUDGET_MS = 20;
  const OUTLIVES_DURABLE_BUDGET_MS = 250;

  function slowDurableWorkflowStream() {
    const cancel = vi.fn(async () => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      cancel,
      workflow: {
        workflowRunId: 'wrun_durable_slow',
        cancel,
        readable: new ReadableStream<Uint8Array>({
          start(controller) {
            timer = setTimeout(() => {
              controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
              controller.close();
            }, OUTLIVES_DURABLE_BUDGET_MS);
          },
          cancel() {
            if (timer) clearTimeout(timer);
          },
        }),
      },
    };
  }

  function chatTurnSpanAttributes(): Record<string, unknown> {
    const emitted = vi
      .mocked(logger.info)
      .mock.calls.map(([record]) => record as Record<string, unknown>)
      .find((record) => record['span_name'] === CHAT_TURN_SPAN);
    if (!emitted) throw new Error(`no ${CHAT_TURN_SPAN} span was emitted`);
    return emitted;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    recordDurableTransportClaim();
  });

  it('runs a paid agentic turn on the durable transport so it survives the client', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_durable_1');
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    expect(workflowRouteMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'run-durable-1', userId: 'user-1' }),
    );
    expect(workflowRouteMocks.loadConnectorTools).toHaveBeenCalledWith('user-1', {
      customConnectorLimit: undefined,
      planTier: 'max',
      allowSelective: true,
      organizationId: null,
      isConnectorDenied: expect.any(Function),
      isToolDenied: expect.any(Function),
      googleUserDataRouted: false,
    });
  });

  it('takes the durable transport by default, with no environment override set', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', undefined);
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_durable_1');
    expect(workflowRouteMocks.start).toHaveBeenCalledTimes(1);
  });

  it('reverts to the request-scoped stream when the kill-switch is off', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '0');
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('active');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBeNull();
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-durable-1');
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
  });

  it('degrades to the request-scoped stream instead of failing the turn when the workflow will not start', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    workflowRouteMocks.start.mockRejectedValue(new Error('workflow storage unavailable'));

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('active');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBeNull();
  });

  it('refuses a Work turn the switch closed after admission instead of serving it request-scoped', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    workflowRouteMocks.start.mockRejectedValue(
      new CloudAgentCapabilityRefusedError(
        createError
          .serviceUnavailable('Work is temporarily switched off while we investigate a problem.')
          .asUserSafe(),
      ),
    );

    await expect(POST(makeAgiWorkRequest(ZHIPU_MODEL_ID))).rejects.toMatchObject({
      statusCode: 503,
      userSafe: true,
      message: expect.stringContaining('temporarily switched off'),
    });

    expect(workflowRouteMocks.transition).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-1',
      runId: 'run-durable-1',
      state: 'failed',
    });
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
  });

  /**
   * AGI-126. The durable branch used to read `processed.managedUsage && ...`, so
   * the DEFAULT tier was the one tier that never got durability. A free-trial
   * turn still created a `cloud_agent_runs` row, so it LOOKED durable to the runs
   * list and the approval APIs, then died with the client connection, and a
   * pause it recorded could never be resumed, because the resume routes could not
   * build a workflow input without a managed reservation.
   */
  // AGI Work itself is Premium-gated, so the free tier's agentic turn is an ordinary
  // streaming chat turn that happens to have MCP tools in its catalog, which is
  // exactly the shape that opens a `cloud_agent_runs` row and can pause on an
  // approval.
  function arrangeFreeTrialToolTurn(): void {
    arrangePaidAgenticTurn();
    mockGetSubscription.mockResolvedValue({ ...makeSubscription(), plan_tier: 'free' });
    freeTrialMocks.isFreeTrial.mockReturnValue(true);
    freeTrialMocks.begin.mockImplementation(
      async ({ userId, requestId }: { userId: string; requestId: string }) => ({
        ok: true,
        reservation: { kind: 'free_trial', userId, requestId, reservedMicrousd: 5_000 },
      }),
    );
    freeTrialMocks.applyBudget.mockReturnValue({ ok: true, maxOutputTokens: 4096 });
    mockGetProviderFromModel.mockReturnValue(FREE_COMPAT_MODEL.provider);
    workflowRouteMocks.loadMcpTools.mockResolvedValue([
      {
        qualifiedName: 'mcp__github__get_pull_request',
        serverId: 'github',
        toolName: 'get_pull_request',
        description: 'Read a pull request',
        inputSchema: { type: 'object', properties: {} },
      },
    ]);
  }

  it('runs a free-trial tool-using turn on the durable transport, like every other tier', async () => {
    arrangeFreeTrialToolTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));

    if (response.status !== 200) {
      throw new Error(`free-trial turn refused: ${await response.text()}`);
    }
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_durable_1');
    expect(workflowRouteMocks.start).toHaveBeenCalledTimes(1);
  });

  it('hands the durable start a free-trial reservation and no managed one', async () => {
    arrangeFreeTrialToolTurn();
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));

    const started = workflowRouteMocks.start.mock.calls[0]![0] as {
      processed: { freeTrial?: unknown; managedUsage?: unknown };
    };
    expect(started.processed.freeTrial).toMatchObject({
      kind: 'free_trial',
      userId: 'user-1',
      reservedMicrousd: 5_000,
    });
    expect(started.processed.managedUsage).toBeUndefined();
    // A free turn must never reserve managed credit on its way to durability.
    expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
  });

  it('still reverts a free-trial turn to the request-scoped stream when the kill-switch is off', async () => {
    arrangeFreeTrialToolTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '0');
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('active');
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
  });

  it('serves a plain chat turn inline once the durable first byte misses its budget', async () => {
    nextServerMocks.after.mockClear();
    arrangeFreeTrialToolTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    vi.stubEnv(DURABLE_FIRST_EVENT_BUDGET_ENV, String(DURABLE_BUDGET_MS));
    const slow = slowDurableWorkflowStream();
    workflowRouteMocks.start.mockResolvedValue(slow.workflow);

    const response = await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('active');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBeNull();
    // Exactly one durable attempt, exactly one cancel: the turn is served once.
    expect(workflowRouteMocks.start).toHaveBeenCalledTimes(1);
    expect(slow.cancel).toHaveBeenCalledTimes(1);
    // The durable run is told the turn is no longer its own before the inline turn starts.
    expect(workflowRouteMocks.supersede).toHaveBeenCalledTimes(1);
    // A page that reloads must not end a turn that lost the durable transport,
    // so the request is held open until the turn settles.
    expect(nextServerMocks.after).toHaveBeenCalledWith(expect.any(Promise));
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: DURABLE_FIRST_EVENT_BUDGET_EVENT }),
      expect.any(String),
    );
    expect(chatTurnSpanAttributes()).toMatchObject({
      [`phase.${CHAT_TURN_PHASE.durableBudgetFallback}_ms`]: expect.any(Number),
    });
  });

  it('keeps an agi work run on the durable transport past the plain chat budget', async () => {
    arrangePaidAgenticTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    vi.stubEnv(DURABLE_FIRST_EVENT_BUDGET_ENV, String(DURABLE_BUDGET_MS));
    const slow = slowDurableWorkflowStream();
    workflowRouteMocks.start.mockResolvedValue(slow.workflow);

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID));

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_durable_slow');
    expect(slow.cancel).not.toHaveBeenCalled();
  });

  it('skips the durable attempt for the next plain chat turn while the budget breaker is open', async () => {
    arrangeFreeTrialToolTurn();
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    vi.stubEnv(DURABLE_FIRST_EVENT_BUDGET_ENV, String(DURABLE_BUDGET_MS));
    workflowRouteMocks.start.mockResolvedValue(slowDurableWorkflowStream().workflow);

    await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));
    workflowRouteMocks.start.mockClear();
    const second = await POST(makeRequest(FREE_COMPAT_MODEL.id, undefined, true));

    expect(second.status).toBe(200);
    expect(second.headers.get('X-AGI-Tool-Loop')).toBe('active');
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
  });

  it('leaves an ordinary chat turn with no tools off the durable transport entirely', async () => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
    arrangePaidAgenticTurn();
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(makeRequest(ZHIPU_MODEL_ID, undefined, true));

    expect(response.status).toBe(200);
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
    expect(workflowRouteMocks.createRun).not.toHaveBeenCalled();
  });

  it('keeps an ordinary turn inline with a non-empty skill catalog and every card kind the client knows, with stable turn tools off', async () => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
    arrangePaidAgenticTurn();
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());
    skillCatalogMocks.bundled = true;
    skillCatalogMocks.loaded.length = 0;
    providerRequests.length = 0;
    try {
      const response = await POST(
        makeRequest(ZHIPU_MODEL_ID, undefined, true, {
          [INTERACTIVE_CARD_REQUEST_KEY]: {
            supported: [...KNOWN_INTERACTIVE_CARD_KINDS],
            canRespond: true,
          },
        }),
      );
      await response.text();

      expect(skillCatalogMocks.loaded.length).toBeGreaterThan(0);
      expect(Math.min(...skillCatalogMocks.loaded)).toBeGreaterThan(0);
      expect(response.status).toBe(200);
      expect(response.headers.get('X-AGI-Tool-Loop')).toBeNull();
      expect(workflowRouteMocks.start).not.toHaveBeenCalled();
      expect(workflowRouteMocks.createRun).not.toHaveBeenCalled();
      expect(providerRequests).toHaveLength(1);
      const offered = offeredToolNames(providerRequests[0]);
      expect(offered).not.toContain(SKILL_TOOL_NAME);
      expect(offered).not.toContain(ANSWER_UI_TOOL_NAME);
    } finally {
      skillCatalogMocks.bundled = false;
    }
  });

  function arrangeMemoryOnTurn(): void {
    arrangePaidAgenticTurn();
    const query = vi.fn(async (sql: string) =>
      sql.includes("settings -> 'capabilities'") ? [{ capabilities: { memory: true } }] : [],
    );
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      db: { query, transaction: async (fn: (tx: unknown) => unknown) => fn({ query }) },
      userId: 'user-1',
    });
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());
    providerRequests.length = 0;
  }

  function memoryTurnRequest(content: string): NextRequest {
    return makeRequest(ZHIPU_MODEL_ID, undefined, true, {
      messages: [{ role: 'user', content }],
    });
  }

  it('keeps a plain message inline with Memory on and sends it without the memory tools, with stable turn tools off', async () => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
    arrangeMemoryOnTurn();

    const response = await POST(memoryTurnRequest('hi'));
    await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).toBeNull();
    expect(workflowRouteMocks.createRun).not.toHaveBeenCalled();
    expect(providerRequests).toHaveLength(1);
    expect(offeredToolNames(providerRequests[0]).filter(isMemoryTool)).toEqual([]);
  });

  function startedToolNames(): string[] {
    const started = workflowRouteMocks.start.mock.calls.at(-1)![0] as {
      processed: { llmRequest: unknown };
    };
    return offeredToolNames(started.processed.llmRequest);
  }

  it('runs an ordinary turn in the tool loop with the whole conversation tool set when stable turn tools are on', async () => {
    arrangeMemoryOnTurn();
    workflowRouteMocks.start.mockImplementation(async () => durableWorkflowStream());
    skillCatalogMocks.bundled = true;
    skillCatalogMocks.loaded.length = 0;
    const cards = {
      [INTERACTIVE_CARD_REQUEST_KEY]: {
        supported: [...KNOWN_INTERACTIVE_CARD_KINDS],
        canRespond: true,
      },
    };
    try {
      const plain = await POST(
        makeRequest(ZHIPU_MODEL_ID, undefined, true, {
          ...cards,
          messages: [{ role: 'user', content: 'hi' }],
        }),
      );
      expect(plain.status).toBe(200);
      expect(plain.headers.get('X-AGI-Tool-Loop')).toBe('durable');
      expect(workflowRouteMocks.start).toHaveBeenCalledTimes(1);
      const plainTools = startedToolNames();

      const remember = await POST(
        makeRequest(ZHIPU_MODEL_ID, undefined, true, {
          ...cards,
          messages: [{ role: 'user', content: 'Remember that I prefer metric units.' }],
        }),
      );
      expect(remember.headers.get('X-AGI-Tool-Loop')).toBe('durable');
      expect(workflowRouteMocks.start).toHaveBeenCalledTimes(2);
      expect(startedToolNames()).toEqual(plainTools);

      expect(plainTools).toContain(SKILL_TOOL_NAME);
      expect(plainTools).toContain(ANSWER_UI_TOOL_NAME);
      expect(plainTools.filter(isMemoryTool)).toEqual(
        memoryToolDefinitions().map((tool) => tool.function.name),
      );
    } finally {
      skillCatalogMocks.bundled = false;
    }
  });

  it('starts the tool loop with the memory tools for a message that asks to remember something', async () => {
    arrangeMemoryOnTurn();

    const response = await POST(memoryTurnRequest('Remember that I prefer metric units.'));
    await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Tool-Loop')).not.toBeNull();
    expect(workflowRouteMocks.createRun).toHaveBeenCalledTimes(1);
    const started = workflowRouteMocks.start.mock.calls[0]![0] as {
      processed: { llmRequest: unknown };
    };
    expect(offeredToolNames(started.processed.llmRequest).filter(isMemoryTool)).toEqual(
      memoryToolDefinitions().map((tool) => tool.function.name),
    );
  });

  // WEB-DURABLE-RESEARCH-AUTO-APPROVAL-01: the durable research run carries the
  // approval mode the account's policy decided at admission, never a pinned 'auto'.
  it('starts an approved durable research run with the approval mode the policy decided', async () => {
    arrangePaidAgenticTurn();
    // The account's Tool Approvals setting: ask before every action.
    const query = vi.fn(async (sql: string) =>
      sql.includes('from public.user_settings')
        ? [{ settings: { 'tool-approvals': { defaultPolicy: 'ask_every_time' } } }]
        : [],
    );
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      // Run admission counts live runs under a per-account lock in one transaction.
      db: { query, transaction: async (fn: (tx: unknown) => unknown) => fn({ query }) },
      userId: 'user-1',
    });
    vi.stubEnv('AGI_DURABLE_INITIAL_TURNS', '1');
    workflowRouteMocks.start.mockResolvedValue(durableWorkflowStream());

    const response = await POST(
      new NextRequest('http://localhost/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
          'Idempotency-Key': 'test-durable-research-request',
          'x-agi-surface': 'web',
        },
        body: JSON.stringify({
          model: ZHIPU_MODEL_ID,
          messages: [{ role: 'user', content: 'research the topic' }],
          stream: true,
          research: true,
          research_resume: {
            sources: [],
            steps: [],
            approved_steps: [
              { id: 'plan-1', type: 'search', description: 'alpha query', status: 'pending' },
            ],
          },
        }),
      }),
    );
    await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Research-Loop')).toBe('active');
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('durable');
    expect(workflowRouteMocks.start).toHaveBeenCalledTimes(1);
    const started = workflowRouteMocks.start.mock.calls[0]![0] as {
      approvalMode: string;
      toolApprovalPolicy: string;
      processed: { llmRequest: unknown };
      research?: unknown;
    };
    expect(started.research).toBeDefined();
    // Under that policy the page fetch the research loop runs needs approval,
    // so the run must carry 'manual'.
    expect(started.toolApprovalPolicy).toBe('ask_every_time');
    expect(offeredToolNames(started.processed.llmRequest)).toContain('url_fetch');
    expect(started.approvalMode).toBe('manual');
  });
});

describe('Managed Web conversation run concurrency guard', () => {
  it('rejects a new turn with 409 while a prior run for the conversation is still active', async () => {
    vi.clearAllMocks();
    const conversationId = '0190a000-0000-7000-8000-0000000000aa';
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue({ ...makeSubscription(), plan_tier: 'max' });
    const query = vi.fn(async (sql: string) =>
      /web_conversations/i.test(sql) ? [{ id: conversationId, user_id: 'user-1' }] : [],
    );
    rlsMocks.getUserScopedDb.mockResolvedValue({
      organizationId: null,
      db: { query },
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
    mockGetProviderFromModel.mockReturnValue('zhipu');
    workflowRouteMocks.loadMcpTools.mockResolvedValue([]);
    workflowRouteMocks.loadConnectorTools.mockResolvedValue({
      tools: [],
      dropped: [],
      limit: 32,
    });
    workflowRouteMocks.findActive.mockResolvedValue({
      id: 'run-active-1',
      userId: 'user-1',
      requestId: 'request-active-1',
      state: 'running',
      originSurface: 'web',
      workMode: 'agiwork',
      provider: 'zhipu',
      model: ZHIPU_MODEL_ID,
      createdAt: '2026-07-18T00:00:00.000Z',
      updatedAt: '2026-07-18T00:00:00.000Z',
    });

    const response = await POST(makeAgiWorkRequest(ZHIPU_MODEL_ID, conversationId));

    expect(response.status, await response.clone().text()).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'conversation_run_in_progress', run_id: 'run-active-1' },
    });
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe('run-active-1');

    expect(workflowRouteMocks.findActive).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'user-1', conversationId }),
    );
    expect(workflowRouteMocks.createRun).not.toHaveBeenCalled();
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
  });
});

describe('Per-model tools capability gate', () => {
  it('does not load MCP/connector tools for a catalog tools:false search model', async () => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({
      userId: 'user-1',
      email: 'u@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValue({ ...makeSubscription(), plan_tier: 'max' });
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
    mockGetProviderFromModel.mockReturnValue(
      getModelMetadataById(TOOLLESS_MODEL_ID)?.provider ?? 'perplexity',
    );
    workflowRouteMocks.loadMcpTools.mockResolvedValue([{ name: 'op_tool' }]);
    workflowRouteMocks.loadConnectorTools.mockResolvedValue({
      tools: [{ name: 'gh_tool' }],
      dropped: [],
      limit: 32,
    });

    const response = await POST(makeRequest(TOOLLESS_MODEL_ID, undefined, true));

    expect(workflowRouteMocks.loadMcpTools).not.toHaveBeenCalled();
    expect(workflowRouteMocks.loadConnectorTools).not.toHaveBeenCalled();
    expect(workflowRouteMocks.start).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
  });
});

type CompleteMockModule0 = typeof import('@/lib/api-auth');

type RetainedMockModule1 = typeof import('@/lib/error-handler');
type RetainedMockModule2 = typeof import('@/lib/logger');
type RetainedMockModule3 = typeof import('@/lib/cors');
type RetainedMockModule4 = typeof import('@shared/utils/env');

type ImportedModule1 = typeof import('@/lib/workflows/start-cloud-agent-workflow');
type ImportedModule2 = typeof import('@/lib/services/cloud-agent-execution-service');
type ImportedModule0 = typeof import('@/lib/services/llm-cost-calculator');
