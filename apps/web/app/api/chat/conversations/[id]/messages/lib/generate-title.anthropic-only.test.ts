import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { getModelMetadataById } from '@agiworkforce/types';

type ProviderAdapterModule = typeof import('@/lib/services/provider-adapter-service');
type PolicySourceModule = typeof import('@/lib/server/managed-cloud-routing/policy-source');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type LedgerModule = typeof import('@/lib/services/cogs-ledger-service');
type LoggerModule = typeof import('@/lib/logger');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// The account rules are answered in memory; which providers can serve is the
// real deployment read of the provider keys in the environment.
vi.mock('@/lib/server/managed-cloud-routing/policy-source', async (importOriginal) => {
  const actual = await importOriginal<PolicySourceModule>();
  const adapters = await import('@/lib/services/provider-adapter-service');
  return {
    ...actual,
    productionPolicySource: {
      trainingOptOut: async () => false,
      conversationKeepsOutOfTraining: async () => false,
      conversationModel: async () => null,
      zeroDataRetentionRequired: async () => false,
      workspaceModelPolicy: async () => null,
      workspaceRegion: async () => null,
      usOnly: async () => false,
      killSwitches: async () => ({
        status: 'read' as const,
        switchedOff: { modelKeys: [], providers: [], routeIds: [] },
      }),
      deploymentRegion: () => 'us',
      availableProviderIds: () => adapters.listAvailableManagedProviderIds(),
      unfundedProviderIds: async () => new Set<string>(),
      zeroDataRetentionProviders: () => new Set<string>(),
      chosenSlotsForAuto: async () => undefined,
    },
  };
});

const dispatched: { provider: string; model: string }[] = [];
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterModule>()),
  buildServerProviderAdapter: (provider: string) => ({
    stream: (request: { model: string }) => {
      dispatched.push({ provider, model: request.model });
      return (async function* () {})();
    },
  }),
  toGenericUpstreamError: (provider: string) => new Error(`upstream ${provider}`),
}));

const drainToLlmResponseMock = vi.fn();
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  partialCallOf: () => undefined,
  drainToLlmResponse: (...args: unknown[]) => drainToLlmResponseMock(...args),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  reserveManagedUsageRequest: vi.fn(async () => ({
    db: {},
    userId: 'user_1',
    idempotencyKey: 'title:conv_1',
    requestHash: 'hash',
    leaseToken: 'lease',
    estimatedCostMicrousd: 200,
    estimatedCostCents: 1,
    quotaFeature: 'conversation_title',
  })),
  finalizeManagedUsageRequest: vi.fn(async () => ({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostCents: 1,
  })),
  markManagedUsageProviderStarted: vi.fn(async () => {}),
  fingerprintManagedUsageRequest: () => 'hash',
}));

vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitledPlanTier: vi.fn(async () => 'premium'),
}));

vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<LedgerModule>()),
  recordSettledProviderCost: vi.fn(async () => {}),
  getOrganizationMonthToDateSpendCents: vi.fn(async () => 0),
}));

vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: () => null }));

import { generateTitle, type TitleGenerationInput } from './generate-title';

const ECONOMY_MODELS = new Set(
  (modelRegistry.policies.auto.tierAllowedSlots['free'] ?? []).map((slotId) => {
    const slots: Readonly<Record<string, { modelKey: string }>> = modelRegistry.policies.auto.slots;
    return slots[slotId]!.modelKey;
  }),
);

function input(): TitleGenerationInput {
  return {
    db: {
      query: vi.fn(async () => [{ is_temporary: false }]),
      execute: vi.fn(async () => 1),
    } as unknown as TitleGenerationInput['db'],
    conversationId: 'conv_1',
    userId: 'user_1',
    organizationId: null,
    content: 'help me refactor the authentication module please',
  };
}

beforeEach(() => {
  dispatched.length = 0;
  for (const key of Object.keys(process.env)) {
    if (key.endsWith('_API_KEY')) vi.stubEnv(key, '');
  }
  vi.stubEnv('AGI_ROUTING_GATEWAY_ROUTES', '');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-anthropic-key');
  drainToLlmResponseMock.mockResolvedValue({
    model: 'any',
    content: 'Refactor auth module',
    promptTokens: 12,
    completionTokens: 4,
    totalTokens: 16,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('a title with only an Anthropic key configured', () => {
  it('is made by an Anthropic economy model, not a pinned OpenAI one', async () => {
    const title = await generateTitle(input());

    expect(title).toBe('Refactor auth module');
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]!.provider).toBe('anthropic');
    const modelKey = drainToLlmResponseMock.mock.calls[0]![1] as string;
    expect(getModelMetadataById(modelKey)?.provider).toBe('anthropic');
    expect(ECONOMY_MODELS).toContain(modelKey);
  });

  it('is skipped, not dispatched to an unconfigured provider, when no economy provider has a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');

    expect(await generateTitle(input())).toBeNull();
    expect(dispatched).toHaveLength(0);
  });
});
