import { describe, expect, it, vi, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { canAccessModelForSubscriptionTier, listCanonicalModels } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

/**
 * DEFECT A: routed-provider collapse in the PRIMARY policy gate.
 *
 * `resolveProviderFromModel` returns `"openrouter"` for every model belonging
 * to the aggregator-routed vendors (MiniMax, Qwen, Zhipu, see
 * lib/services/aggregator-routing.ts) whenever `OPENROUTER_API_KEY` is set.
 * The primary gate fed exactly that value to a policy written about VENDORS,
 * so with the key present the gate failed in both directions at once:
 *
 *   blockedProviders: ['zhipu'] was INERT, the ask arrived as "openrouter",
 *   matched nothing, and an administrator who blocked the vendor still ran it.
 *
 *   allowedProviders: ['zhipu'] OVER-BLOCKED, the ask arrived as "openrouter",
 *   was not on the approved list, and the administrator's own approval was
 *   refused.
 *
 * Both are exercised below against the real `processRequest`, with the key set.
 */

const ROUTED_MODEL = listCanonicalModels()
  .filter(
    (model) =>
      ['minimax', 'qwen', 'zhipu'].includes(model.provider) &&
      // A closed model goes to its creator first; OpenRouter alone carries an open-weight one.
      model.openWeight === true &&
      !!model.openRouterSlug &&
      canAccessModelForSubscriptionTier(model.id, 'premium'),
  )
  .sort((left, right) => left.id.localeCompare(right.id))[0];
if (!ROUTED_MODEL) {
  throw new Error('Canonical aggregator-routed model fixture is missing');
}
const ROUTED_VENDOR = ROUTED_MODEL.provider;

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
import { resolveProviderFromModel } from '@/lib/services/provider-adapter-service';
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

function run(key: string, model: string) {
  return processRequest(chatRequest(key, model), {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
  });
}

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  vi.restoreAllMocks();
  // The whole point: the collapse only happens when OpenRouter is configured.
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

describe('the primary gate asks about the vendor, not the aggregator carrying it', () => {
  it('no longer has the dispatch layer collapse this vendor to openrouter by itself', () => {
    // The collapse this file was written against is gone (W4): dispatch names the
    // vendor unless admission chose a gateway route. The gates below must still
    // ask about the vendor when the admitted route is the aggregator's.
    expect(resolveProviderFromModel(ROUTED_MODEL.id)).toBe(ROUTED_VENDOR);
    expect(ROUTED_VENDOR).not.toBe('openrouter');
  });

  it('refuses a model whose VENDOR the workspace blocked, though OpenRouter carries it', async () => {
    const ungoverned = await run('routed-block-baseline', ROUTED_MODEL.id);
    expect(ungoverned.ok, 'the fixture model must be runnable when ungoverned').toBe(true);

    serveModelPolicy({ blockedProviders: [ROUTED_VENDOR] });

    const result = await run('routed-block-vendor', ROUTED_MODEL.id);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'provider_blocked' },
    });
  });

  it('admits a model whose VENDOR the workspace allowed, though OpenRouter carries it', async () => {
    serveModelPolicy({ allowedProviders: [ROUTED_VENDOR] });

    const result = await run('routed-allow-vendor', ROUTED_MODEL.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.model).toBe(ROUTED_MODEL.id);
  });

  it('still refuses when the workspace blocked the aggregator transport itself', async () => {
    serveModelPolicy({ blockedProviders: ['open_router', 'vercel_gateway'] });

    const result = await run('routed-block-transport', ROUTED_MODEL.id);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'provider_blocked' },
    });
  });

  it('still refuses a vendor that is on no allowlist', async () => {
    serveModelPolicy({ allowedProviders: ['anthropic'] });

    const result = await run('routed-allow-other', ROUTED_MODEL.id);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'provider_not_allowed' },
    });
  });
});
