import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  inMemoryPolicySource,
  type InMemoryPolicy,
} from '@/lib/server/managed-cloud-routing/__tests__/in-memory-policy-source';
import {
  canAccessModelForSubscriptionTier,
  getAllowedModelsForTier,
  getModelMetadataById,
} from '@agiworkforce/types';

const policy = vi.hoisted(() => ({
  evaluate: vi.fn(async (): Promise<{ allowed: boolean; code: string; reason: string }> => ({
    allowed: true,
    code: 'ungoverned',
    reason: 'No workspace model policy applies to this request.',
  })),
}));
vi.mock('@/lib/services/model-policy-gate', () => ({
  evaluateModelAccessForOrganization: policy.evaluate,
}));

const { evaluateProviderProxyModelAccess, PROVIDER_PROXY_MODEL_NOT_IN_PLAN_CODE } =
  await import('../provider-proxy-model-access');

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);

/** The account rules the proxy's admission reads, held in memory. */
function rules(policy: Partial<InMemoryPolicy> = {}) {
  return inMemoryPolicySource({
    availableProviderIds: ROUTE_PROVIDERS,
    deploymentRegion: 'us',
    ...policy,
  });
}

const maxOnlyModel = getAllowedModelsForTier('flagship_additions').find(
  (model) => !canAccessModelForSubscriptionTier(model, 'premium'),
);
const premiumModel = getAllowedModelsForTier('premium_additions').find((model) =>
  canAccessModelForSubscriptionTier(model, 'premium'),
);

const db = { query: vi.fn() } as unknown as DatabaseAdapter;

function ask(
  model: string,
  overrides: Partial<{ planTier: string; providerId: string; organizationId: string | null }> = {},
) {
  return {
    db,
    userId: 'user-1',
    organizationId: overrides.organizationId === undefined ? 'org-1' : overrides.organizationId,
    planTier: overrides.planTier ?? 'premium',
    providerId: overrides.providerId ?? getModelMetadataById(model)?.provider ?? 'anthropic',
    model,
    requestedModel: model,
  };
}

describe('a coding agent asking the proxy for a model', () => {
  beforeEach(() => {
    policy.evaluate.mockClear();
  });

  it('has models on both sides of the Premium line to test with', () => {
    expect(maxOnlyModel).toBeDefined();
    expect(premiumModel).toBeDefined();
  });

  it('refuses a model the plan does not include, before asking the workspace', async () => {
    const decision = await evaluateProviderProxyModelAccess(ask(maxOnlyModel!), rules());

    expect(decision).toEqual({
      allowed: false,
      code: PROVIDER_PROXY_MODEL_NOT_IN_PLAN_CODE,
      message: expect.stringContaining("isn't in your plan. Choose another model for this agent."),
    });
    expect(policy.evaluate).not.toHaveBeenCalled();
  });

  it('admits the same model on a plan that includes it', async () => {
    expect(
      await evaluateProviderProxyModelAccess(ask(maxOnlyModel!, { planTier: 'max' }), rules()),
    ).toEqual({ allowed: true });
  });

  it('asks the workspace policy about the model and its vendor, and follows a refusal', async () => {
    policy.evaluate.mockResolvedValueOnce({
      allowed: false,
      code: 'model_not_allowed',
      reason: 'Your workspace does not allow this model.',
    });

    const decision = await evaluateProviderProxyModelAccess(ask(premiumModel!), rules());

    expect(decision).toEqual({
      allowed: false,
      code: 'model_not_allowed',
      message: 'Your workspace does not allow this model.',
    });
    expect(policy.evaluate).toHaveBeenCalledWith(db, 'org-1', {
      provider: getModelMetadataById(premiumModel!)?.provider,
      modelId: premiumModel,
    });
  });

  it('asks the policy of the organization that owns the session, not a selected workspace', async () => {
    await evaluateProviderProxyModelAccess(
      ask(premiumModel!, { organizationId: 'org-owner' }),
      rules(),
    );

    expect(policy.evaluate).toHaveBeenCalledWith(db, 'org-owner', expect.any(Object));
  });

  it('asks as personal scope for a session no organization owns', async () => {
    await evaluateProviderProxyModelAccess(ask(premiumModel!, { organizationId: null }), rules());

    expect(policy.evaluate).toHaveBeenCalledWith(db, null, expect.any(Object));
  });

  it('names the transport when the call travels through another provider', async () => {
    await evaluateProviderProxyModelAccess(
      ask(premiumModel!, { providerId: 'openrouter' }),
      rules(),
    );

    expect(policy.evaluate).toHaveBeenCalledWith(
      db,
      'org-1',
      expect.objectContaining({ transportProvider: 'openrouter' }),
    );
  });

  it.each([
    ['the model is switched off', { switchedOff: { modelKeys: [premiumModel!] } }],
    [
      'the provider it travels through is switched off',
      { switchedOff: { providers: [getModelMetadataById(premiumModel!)!.provider] } },
    ],
    ['the workspace requires zero data retention', { zeroDataRetentionRequired: true }],
  ])('refuses the model when %s (W7)', async (_, policy) => {
    const decision = await evaluateProviderProxyModelAccess(ask(premiumModel!), rules(policy));

    expect(decision).toMatchObject({ allowed: false });
  });

  it('refuses when the account rules cannot be read', async () => {
    const decision = await evaluateProviderProxyModelAccess(
      ask(premiumModel!),
      rules({ switchedOff: 'unverifiable' }),
    );

    expect(decision).toMatchObject({ allowed: false, code: 'policy_unavailable' });
  });
});
