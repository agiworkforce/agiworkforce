import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/organization-policy-gate');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const REASONING_QUESTION =
  'Prove step by step that the square root of two is irrational, and explain the reasoning behind each step.';

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  shareSpent: vi.fn(),
  shareResetAt: vi.fn(),
  zeroRetention: vi.fn(),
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
  return {
    ...actual,
    reserveManagedUsageRequest: mocks.reserveManagedUsage,
    isProprietaryShareSpent: mocks.shareSpent,
    readProprietaryShareResetAt: mocks.shareResetAt,
  };
});

vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  resolveZeroDataRetentionPolicy: mocks.zeroRetention,
}));

import { CreditService } from '@/lib/services/credit-service';
import type { AutoRoutingRequest } from '@agiworkforce/routing';
import type { ModelAccessPolicy } from '@/lib/services/model-policy-evaluator';
import { buildWebCloudAutoRoutingRequest } from '@/lib/server/managed-cloud-routing/routing-request';
import { describeAutoRefusal } from './auto-refusal';
import { processRequest, withProprietaryShareSpent } from './request-processor';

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

function chatRequest(key: string, model: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: REASONING_QUESTION }],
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
  mocks.shareSpent.mockReset().mockResolvedValue(false);
  mocks.shareResetAt.mockReset().mockResolvedValue(null);
  mocks.zeroRetention.mockReset().mockResolvedValue({ required: false });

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
});

const proAuth = {
  ok: true as const,
  userId: 'user-pro',
  token: 'session-token',
  subscription: proSubscription,
};

async function refusalOfAuto(): Promise<{ status: number; message: string }> {
  const result = await processRequest(chatRequest('auto-refusal', 'auto'), proAuth);
  if (result.ok) throw new Error('Auto answered');
  const body = (await result.response.json()) as { error: { message: string } };
  return { status: result.response.status, message: body.error.message };
}

describe('Auto with no model left', () => {
  it('names the spent share and the zero-retention rule, and what helps', async () => {
    mocks.shareSpent.mockResolvedValue(true);
    mocks.shareResetAt.mockResolvedValue(new Date(Date.now() + 3 * 86_400_000).toISOString());
    mocks.zeroRetention.mockResolvedValue({ required: true });

    const { status, message } = await refusalOfAuto();
    expect(status).toBe(422);
    expect(message).toBe(
      "You've used this week's share for proprietary models. It resets in 3 days. Your workspace requires models that keep no data, and none of the others does. You can pick a proprietary model yourself if usage credits are turned on.",
    );
    expect(message).not.toMatch(/on your plan|Paid plans/);
  });

  it('answers a zero-retention workspace while the share is open', async () => {
    mocks.zeroRetention.mockResolvedValue({ required: true });
    const result = await processRequest(chatRequest('auto-zero-retention', 'auto'), proAuth);
    expect(result.ok).toBe(true);
    expect(mocks.shareResetAt).not.toHaveBeenCalled();
  });
});

const spent = (request: AutoRoutingRequest) => withProprietaryShareSpent(true, request);
const auto = buildWebCloudAutoRoutingRequest('auto', 'premium', 'general');
const NOTHING_ALLOWED: ModelAccessPolicy = {
  allowedProviders: [],
  blockedProviders: [],
  allowedModels: ['a-model-nobody-serves'],
  blockedModels: [],
};

describe('describeAutoRefusal', () => {
  it('blames the workspace alone when the share is not what is missing', () => {
    expect(describeAutoRefusal({ ...auto, organizationPolicy: NOTHING_ALLOWED }, null)).toMatch(
      /^Your workspace does not allow any model/,
    );
    const free = buildWebCloudAutoRoutingRequest('auto', 'free', 'general');
    expect(describeAutoRefusal({ ...free, zeroDataRetentionOnly: true }, null)).toMatch(
      /^Your workspace requires models that keep no data/,
    );
  });

  it('leaves out a reset time that could not be read', () => {
    expect(describeAutoRefusal(spent({ ...auto, zeroDataRetentionOnly: true }), null)).toMatch(
      /proprietary models\. Your workspace requires/,
    );
  });

  it('says nothing when no single rule is the reason', () => {
    expect(describeAutoRefusal({ ...auto, availableProviderIds: new Set() }, null)).toBeNull();
  });
});
