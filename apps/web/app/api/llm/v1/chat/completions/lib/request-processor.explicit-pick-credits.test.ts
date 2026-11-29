import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  canAccessModelForSubscriptionTier,
  getAllowedModelsForTier,
  getDefaultModelFor,
  getManualOverrideModelIds,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const PRO_CHAT_MODEL = getDefaultModelFor('pro', 'chat');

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
  plan_tier: 'pro',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

function chatRequest(key: string, model: string = PRO_CHAT_MODEL): NextRequest {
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

const economy = new Set(getAllowedModelsForTier('economy'));
const EXPENSIVE_PICK = getManualOverrideModelIds().find(
  (modelId) => canAccessModelForSubscriptionTier(modelId, 'pro') && !economy.has(modelId),
)!;

const proAuth = {
  ok: true as const,
  userId: 'user-pro',
  token: 'session-token',
  subscription: proSubscription,
};

function shortOnCreditForTheFirstEstimate(): void {
  vi.spyOn(CreditService, 'checkAvailableMicrousd')
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
}

describe('a model the person picked is never swapped when usage runs short', () => {
  it('refuses the pick, names an affordable model and offers credits or an upgrade', async () => {
    expect(EXPENSIVE_PICK).toBeDefined();
    shortOnCreditForTheFirstEstimate();

    const result = await processRequest(
      chatRequest('explicit-pick-short-1', EXPENSIVE_PICK),
      proAuth,
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    const body = (await result.response.json()) as {
      error: {
        code: string;
        message: string;
        alternative_model?: string;
        recovery?: { action: string };
      };
    };
    expect(body.error.code).toBe('model_exceeds_remaining_usage');
    expect(body.error.alternative_model).toBeDefined();
    expect(body.error.alternative_model).not.toBe(EXPENSIVE_PICK);
    expect(body.error.message).toContain('Nothing was sent');
    expect(['top_up', 'upgrade', 'view_usage']).toContain(body.error.recovery?.action);
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('leaves Auto free to choose: it is never refused as an unaffordable pick', async () => {
    shortOnCreditForTheFirstEstimate();

    const result = await processRequest(chatRequest('explicit-pick-short-2', 'auto'), proAuth);

    if (result.ok) {
      if (result.usedFallback) expect(result.fallbackReason).toBe('insufficient_credits');
      return;
    }
    const body = (await result.response.json()) as { error: { code: string } };
    expect(body.error.code).not.toBe('model_exceeds_remaining_usage');
  });
});
