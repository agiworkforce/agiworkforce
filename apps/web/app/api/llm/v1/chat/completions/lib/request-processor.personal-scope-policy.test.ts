import { describe, expect, it, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type RlsDbModule = typeof import('@/lib/server/rls-db');
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

/**
 * W5: in personal scope (`x-agi-organization-id: personal`) a member whose usage
 * an organization's seat funds still answers to that organization's model and
 * provider policy. A member on their own paid plan does not.
 */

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

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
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
      messages: [{ role: 'user', content: 'Summarise the agenda in two sentences.' }],
      stream: false,
    }),
  });
}

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  vi.restoreAllMocks();
  process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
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

afterAll(() => {
  if (savedOpenRouterKey === undefined) delete process.env['OPENROUTER_API_KEY'];
  else process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
});

const MODEL = getDefaultModelFor('premium', 'chat');
const FUNDING_ORG = '22222222-2222-4222-8222-222222222222';

function runAs(key: string, subscription: typeof proSubscription & { seat_source?: unknown }) {
  return processRequest(chatRequest(key, MODEL), {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription,
  } as Parameters<typeof processRequest>[1]);
}

describe('personal scope answers to the organization that funds the seat', () => {
  beforeEach(() => {
    mocks.organizationId.value = null;
    serveModelPolicy({ blockedModels: [MODEL] });
  });

  it('refuses a model the funding organization blocked', async () => {
    const result = await runAs('personal-seat', {
      ...proSubscription,
      seat_source: { organizationId: FUNDING_ORG, ownerUserId: 'owner-1' },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'model_blocked' },
    });
    expect(
      mocks.scopedQuery.mock.calls.some(
        ([sql, params]) =>
          String(sql).includes('organization_model_policies') &&
          (params as unknown[] | undefined)?.[0] === FUNDING_ORG,
      ),
    ).toBe(true);
  });

  it('leaves a member on their own paid plan ungoverned in personal scope', async () => {
    const result = await runAs('personal-own-plan', proSubscription);

    expect(result.ok).toBe(true);
  });
});
