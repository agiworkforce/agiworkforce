import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { listRetiredModels } from '@agiworkforce/model-registry';
import {
  CHAT_MODEL_TYPES,
  canAccessModelForSubscriptionTier,
  getDefaultModelFor,
  getMinimumRequiredTier,
  getModelMetadataById,
  listCanonicalModels,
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
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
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
type RlsDbModule = typeof import('@/lib/server/rls-db');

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

function chatRequest(key: string, model: string = PREMIUM_CHAT_MODEL): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'Hello there' }],
      stream: false,
    }),
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.enforceSafety.mockReset();
  mocks.hydrate.mockReset();
  mocks.loadPolicy.mockReset();
  mocks.customInstructions.mockReset();
  mocks.scopedQuery.mockReset();
  mocks.reserveManagedUsage.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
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

const chatTypes = new Set<string>(CHAT_MODEL_TYPES);
// A chat model AGI Cloud has no route to serve, whatever the plan.
const UNSERVABLE_MODEL = listCanonicalModels().find(
  (model) => chatTypes.has(model.modelType) && getMinimumRequiredTier(model.id) === null,
)?.id;

describe('a model AGI Cloud cannot serve is not called a higher plan', () => {
  it.each(['ultra', 'max', 'team_premium', 'team'])(
    'tells a %s account the model is not on AGI Cloud, not that it needs Premium',
    async (planTier) => {
      expect(UNSERVABLE_MODEL).toBeDefined();
      const result = await processRequest(
        chatRequest(`unservable-${planTier}-1`, UNSERVABLE_MODEL!),
        {
          ok: true,
          userId: 'user-pro',
          token: 'session-token',
          subscription: { ...proSubscription, plan_tier: planTier },
        },
      );

      expect(result.ok).toBe(false);
      if (result.ok) return;
      const body = (await result.response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('model_route_unavailable');
      expect(body.error.message).not.toContain('plan, not yours');
    },
  );
});

describe('a model that was retired since the client was built', () => {
  const retired = listRetiredModels().find((record) => {
    const successor = resolveRetiredModelSuccessor(record.id);
    return (
      record.displayName !== undefined &&
      successor !== null &&
      chatTypes.has(getModelMetadataById(successor)!.modelType) &&
      canAccessModelForSubscriptionTier(successor, 'max') &&
      !canAccessModelForSubscriptionTier(successor, 'free')
    );
  })!;
  const successorName = getModelMetadataById(resolveRetiredModelSuccessor(retired.id)!)!.name;

  async function refusalFor(planTier: string) {
    const result = await processRequest(chatRequest(`retired-${planTier}-1`, retired.id), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: { ...proSubscription, plan_tier: planTier },
    });
    if (result.ok) throw new Error('a retired model was served');
    expect(result.response.status).toBe(422);
    return ((await result.response.json()) as { error: { code: string; message: string } }).error;
  }

  it('says so and names the model that took its place', async () => {
    const error = await refusalFor('max');

    expect(error.code).toBe('model_route_unavailable');
    expect(error.message).toContain(
      `${retired.displayName}, which this chat used, has been retired`,
    );
    expect(error.message).toContain(`Its successor is ${successorName}`);
  });

  it('does not offer a successor the plan leaves out', async () => {
    const error = await refusalFor('free');

    expect(error.message).toContain('has been retired');
    expect(error.message).not.toContain(successorName);
  });
});
