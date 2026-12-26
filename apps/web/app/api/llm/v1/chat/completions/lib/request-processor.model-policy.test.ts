import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getRoutePricingForModel, listRetiredModels } from '@agiworkforce/model-registry';
import {
  CHAT_MODEL_TYPES,
  DEFAULT_WORKSPACE_CONTROLS,
  GATEWAY_BACKED_HARNESS_IDS,
  canAccessModelForSubscriptionTier,
  getDefaultModelFor,
  getEconomyFallbackModels,
  getModelMetadataById,
  getModelsForTierAndSurface,
  isModelLive,
  listChatModels,
  resolveRetiredModelSuccessor,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  organizationId: { value: null as string | null },
}));

// The member layers of the route policy are read on the service connection
// (readRouteAccessPolicy); this workspace sets none of them.
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: async () => [], execute: async () => 0 }),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
    organizationId: mocks.organizationId.value,
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';

const POLICY_TABLE = 'organization_model_policies';

const proSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

interface PolicyLists {
  allowedProviders?: string[];
  blockedProviders?: string[];
  allowedModels?: string[];
  blockedModels?: string[];
}

/** Answers the policy select and nothing else, so unrelated reads stay empty. */
function serveModelPolicy(policy: PolicyLists | null): void {
  mocks.scopedQuery.mockImplementation(async (sql: string) => {
    if (!sql.includes(POLICY_TABLE)) return [];
    if (!policy) return [];
    return [
      {
        organization_id: 'org-1',
        allowed_providers: policy.allowedProviders ?? [],
        blocked_providers: policy.blockedProviders ?? [],
        allowed_models: policy.allowedModels ?? [],
        blocked_models: policy.blockedModels ?? [],
        updated_by_user_id: 'admin-1',
        updated_at: '2026-08-01T00:00:00Z',
      },
    ];
  });
}

function policyReadCount(): number {
  return mocks.scopedQuery.mock.calls.filter(([sql]) => String(sql).includes(POLICY_TABLE)).length;
}

/** A coding ask, because that is the task the router publishes fallbacks for. */
const ROTATABLE_PROMPT = 'Write a Python function that reverses a linked list in place.';

function chatRequest(key: string, model: string, message: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: message }],
      stream: false,
    }),
  });
}

function run(
  key: string,
  model: string,
  message = ROTATABLE_PROMPT,
  options: Parameters<typeof processRequest>[2] = {},
) {
  return processRequest(
    chatRequest(key, model, message),
    {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    },
    options,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.enforceSafety.mockReset();
  mocks.hydrate.mockReset();
  mocks.loadPolicy.mockReset();
  mocks.customInstructions.mockReset();
  mocks.scopedQuery.mockReset();
  mocks.reserveManagedUsage.mockReset();
  mocks.organizationId.value = 'org-1';

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  serveModelPolicy(null);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: { query: mocks.scopedQuery },
      userId: 'user-pro',
      idempotencyKey: 'lease-key',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-pro',
    credits_allocated_cents: 1_000_000,
    credits_remaining_cents: 990_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('workspace model policy is re-checked on every model this request can rotate onto', () => {
  it('keeps refusing the resolved model the workspace blocked', async () => {
    const baseline = await run('policy-baseline-primary', PREMIUM_CHAT_MODEL);
    expect(baseline.ok).toBe(true);
    if (!baseline.ok) return;

    serveModelPolicy({ blockedModels: [baseline.chatRequest.model] });

    const result = await run('policy-primary-blocked', PREMIUM_CHAT_MODEL);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'model_blocked' },
    });
  });

  it('drops a blocked model from the managed-failover plan instead of rotating onto it', async () => {
    const baseline = await run('policy-baseline-plan', 'auto');
    expect(baseline.ok).toBe(true);
    if (!baseline.ok) return;

    const plan = baseline.fallbackModels ?? [];
    expect(plan.length, 'auto routing must publish fallback candidates to test').toBeGreaterThan(0);

    const blocked = plan.find((model) => model !== baseline.chatRequest.model) as string;
    serveModelPolicy({ blockedModels: [blocked] });

    const governed = await run('policy-plan-filtered', 'auto');
    expect(governed.ok).toBe(true);
    if (!governed.ok) return;
    expect(governed.fallbackModels).not.toContain(blocked);
    const survivors = plan.filter((model) => model !== blocked);
    const governedPlan = governed.fallbackModels ?? [];
    expect(governedPlan[0]).toBe(survivors[0]);
    expect(governedPlan.filter((model) => survivors.includes(model))).toEqual(
      survivors.filter((model) => governedPlan.includes(model)),
    );
  });

  it('strips every substitute model from the failover plan when the workspace allows only the primary', async () => {
    const baseline = await run('policy-baseline-only', 'auto');
    expect(baseline.ok).toBe(true);
    if (!baseline.ok) return;
    const substitutes = (baseline.fallbackModels ?? []).filter(
      (model) => model !== baseline.chatRequest.model,
    );
    expect(
      substitutes.length,
      'auto routing must offer a substitute model for the allowlist to strip',
    ).toBeGreaterThan(0);

    serveModelPolicy({ allowedModels: [baseline.chatRequest.model] });

    const governed = await run('policy-plan-allowlisted', 'auto');
    expect(governed.ok).toBe(true);
    if (!governed.ok) return;
    // The plan is a ROUTE list, not a model list: the resolver leads with the
    // primary model's other transports, and reaching the same model through a
    // second host is not a model substitution. An allowlist of one model
    // therefore leaves those entries standing and every substitute gone, so
    // nothing the plan can rotate onto is outside what the workspace allows.
    for (const model of governed.fallbackModels ?? []) {
      expect(model).toBe(baseline.chatRequest.model);
    }
    for (const substitute of substitutes) {
      expect(governed.fallbackModels ?? []).not.toContain(substitute);
    }
  });

  it('offers the economy route, never swapping the pick, and names the policy that blocks it', async () => {
    const offered = async (key: string) => {
      const result = await run(key, PREMIUM_CHAT_MODEL);
      expect(result.ok).toBe(false);
      if (result.ok) return null;
      return {
        status: result.response.status,
        body: (await result.response.json()) as {
          error: { code: string; alternative_model?: string };
        },
      };
    };

    const spend = vi.spyOn(CreditService, 'checkAvailableMicrousd');
    spend.mockResolvedValueOnce(false).mockResolvedValue(true);
    const baseline = await offered('policy-downgrade-baseline');
    expect(baseline?.status).toBe(402);
    expect(baseline?.body.error.code).toBe('model_exceeds_remaining_usage');
    const cheapest = baseline?.body.error.alternative_model;
    expect(cheapest).toBeDefined();

    // The alternative is the economy profile's admitted route. With the
    // workspace blocking it, nothing outside that profile is offered instead:
    // the member is told which rule closed the door (W3).
    serveModelPolicy({ blockedModels: [cheapest!] });
    spend.mockReset();
    spend.mockResolvedValueOnce(false).mockResolvedValue(true);

    const governed = await offered('policy-downgrade-skips');
    expect(governed?.body.error.alternative_model).not.toBe(cheapest);
    if (governed?.status === 402) return;
    expect(governed?.status).toBe(403);
    expect(governed?.body.error.code).toBe('model_blocked');
  });

  it('refuses with the policy error when every cheaper model is blocked', async () => {
    // When the economy profile's own models are unusable, Auto walks on to the
    // plan's other models, so the credit downgrade can land on any of them.
    // Blocking every model but the requested one leaves no cheaper model the
    // workspace allows, whatever their prices.
    const blocked = [
      ...new Set([
        ...getEconomyFallbackModels().map((model) => model.model),
        ...getModelsForTierAndSurface('premium', 'web/cloud-chat', {
          modelTypes: [...CHAT_MODEL_TYPES],
        }).map((model) => model.id),
      ]),
    ].filter((model) => model.toLowerCase() !== PREMIUM_CHAT_MODEL.toLowerCase());
    serveModelPolicy({ blockedModels: blocked });

    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await run('policy-downgrade-none', PREMIUM_CHAT_MODEL);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'model_blocked' },
    });
  });

  it('answers with the credit limit when only the economy models are blocked and a cheaper plan model is allowed', async () => {
    const blocked = getEconomyFallbackModels()
      .map((model) => model.model)
      .filter((model) => model.toLowerCase() !== PREMIUM_CHAT_MODEL.toLowerCase());
    serveModelPolicy({ blockedModels: blocked });
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await run('policy-downgrade-plan-model', PREMIUM_CHAT_MODEL);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // A cheaper model the workspace allows exists, so the policy is not what
    // stops this turn: the person is out of credits for it too.
    expect(result.response.status).toBe(402);
  });

  it('answers with the policy refusal, not route ineligibility, when the model also carries a route the runtime does not admit', async () => {
    const gatewayBacked = new Set(GATEWAY_BACKED_HARNESS_IDS);
    const gatewayBackedModel = getModelsForTierAndSurface('premium', 'web/cloud-chat', {
      modelTypes: [...CHAT_MODEL_TYPES],
    }).find((model) =>
      getRoutePricingForModel(model.id).some((route) => gatewayBacked.has(route.harnessId)),
    );
    if (!gatewayBackedModel) {
      throw new Error('a Premium chat model must carry a gateway-backed route for this precedence');
    }

    const baseline = await run('policy-precedence-baseline', gatewayBackedModel.id);
    expect(baseline.ok).toBe(true);
    if (!baseline.ok) return;
    expect(baseline.chatRequest.model).toBe(gatewayBackedModel.id);

    serveModelPolicy({ blockedModels: [baseline.chatRequest.model] });

    const result = await run('policy-precedence-blocked', gatewayBackedModel.id);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'model_blocked' },
    });
  });

  it('refuses the turn, retryably, when the workspace policy cannot be read', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (String(sql).includes(POLICY_TABLE)) throw new Error('policy table unreachable');
      return [];
    });

    const result = await run('policy-unreadable', PREMIUM_CHAT_MODEL);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
    expect(result.response.headers.get('Retry-After')).toBe('30');
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'policy_unavailable' },
    });
    // Refused before any usage lease, so no provider request can follow.
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('reads the policy once per request, and not at all for a personal-scope caller', async () => {
    serveModelPolicy({ blockedModels: ['some-other-model'] });
    const governed = await run('policy-read-once', 'auto');
    expect(governed.ok).toBe(true);
    // One read, taken before routing so the resolver can refuse a governed
    // candidate, and reused by the primary gate and every downgrade after it.
    expect(policyReadCount()).toBe(1);

    mocks.scopedQuery.mockClear();
    mocks.organizationId.value = null;
    const personal = await run('policy-read-none', 'auto');
    expect(personal.ok).toBe(true);
    expect(policyReadCount()).toBe(0);
  });
});

describe('an Auto turn in a workspace with a default model', () => {
  const OTHER_CHAT_MODEL = listChatModels().find(
    (model) =>
      isModelLive(model) &&
      model.modelType === 'chat' &&
      model.provider !== getModelMetadataById(PREMIUM_CHAT_MODEL)!.provider &&
      canAccessModelForSubscriptionTier(model.id, 'premium'),
  )!.id;
  const RETIRED_DEFAULT = listRetiredModels().find(({ id }) => {
    const successor = resolveRetiredModelSuccessor(id);
    return successor !== null && isModelLive(getModelMetadataById(successor)!);
  })!.id;
  const UNAVAILABLE_DEFAULT = listChatModels().find((model) => !isModelLive(model))!.id;

  const runAuto = (key: string, defaultModelId: string) =>
    run(key, 'auto', ROTATABLE_PROMPT, {
      workspaceControls: {
        ...DEFAULT_WORKSPACE_CONTROLS,
        appliedOverrideIds: [],
        defaultModelId,
      },
    });

  it('answers on the default the policy allows, with one policy read', async () => {
    serveModelPolicy({ allowedModels: [OTHER_CHAT_MODEL] });
    const result = await runAuto('default-allowed', OTHER_CHAT_MODEL);
    expect(result.ok && result.chatRequest.model).toBe(OTHER_CHAT_MODEL);
    expect(policyReadCount()).toBe(1);
  });

  it('answers on another approved model when the successor of a retired default is not approved', async () => {
    serveModelPolicy({ allowedModels: [RETIRED_DEFAULT, PREMIUM_CHAT_MODEL] });
    const result = await runAuto('default-successor-unapproved', RETIRED_DEFAULT);
    expect(result.ok && result.chatRequest.model).toBe(PREMIUM_CHAT_MODEL);
  });

  it('answers on an approved model when the default is one the policy blocks', async () => {
    serveModelPolicy({ blockedModels: [OTHER_CHAT_MODEL] });
    const result = await runAuto('default-blocked', OTHER_CHAT_MODEL);
    expect(result.ok).toBe(true);
    expect(result.ok && result.chatRequest.model).not.toBe(OTHER_CHAT_MODEL);
  });

  it('answers on Auto when the default is listed but not available', async () => {
    const result = await runAuto('default-unavailable', UNAVAILABLE_DEFAULT);
    expect(result.ok).toBe(true);
    expect(result.ok && result.chatRequest.model).not.toBe(UNAVAILABLE_DEFAULT);
  });

  it('refuses the turn when the policy cannot be read, default or not', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes(POLICY_TABLE)) throw new Error('unreadable');
      return [];
    });
    const result = await runAuto('default-policy-unreadable', OTHER_CHAT_MODEL);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'policy_unavailable' },
    });
  });
});
