import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { isModelLive, listCanonicalModels } from '@agiworkforce/types';
import { resolveAutoRoute } from '@agiworkforce/routing';
type ScanModule0 = typeof import('@/lib/server/neon-db');
type ScanModule1 = typeof import('@/lib/server/rls-db');
type ScanModule2 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule3 = typeof import('./chat-attachment-hydration');
type ScanModule4 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule5 = typeof import('@/lib/server/user-identity');
type ScanModule6 = typeof import('@/lib/services/managed-usage-request-service');

const mocks = vi.hoisted(() => ({
  flagQuery: vi.fn(),
  scopedQuery: vi.fn(),
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  reserveManagedUsage: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getNeonDb: () => ({ query: mocks.flagQuery }),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getUserScopedDb: async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'kill-switch-user',
    organizationId: null,
  }),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  enforceManagedContentSafetyPreference: mocks.enforceSafety,
}));
vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  hydrateChatAttachments: mocks.hydrate,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadManagedMemoryPolicy: mocks.loadPolicy,
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  buildCustomInstructionsPreamble: mocks.customInstructions,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  reserveManagedUsageRequest: mocks.reserveManagedUsage,
}));

import { resetFlagDefinitionCache } from '@/lib/feature-flags/flag-store';
import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';

/**
 * W4: dispatch is the route admission chose. With the model's own provider
 * keyless and OpenRouter keyed, the turn still names the admitted provider:
 * the missing key surfaces at dispatch as `provider_not_configured`, and the
 * turn is never moved onto a gateway nobody admitted.
 */

const NON_CHAT = new Set(['image', 'video', 'audio', 'embedding', 'tts', 'stt']);
/** The providers of every route managed admission admits for the model, primary and fallbacks. */
const managedProvidersOf = (modelKey: string) => {
  const decision = resolveAutoRoute({
    selection: modelKey,
    taskType: 'general',
    subscriptionTier: 'max',
    trustMode: 'managed_cloud',
    region: 'us',
  });
  if (decision.status !== 'selected' || decision.modelKey !== modelKey) return [];
  return [
    ...new Set(
      [decision, ...decision.fallbacks]
        .filter((route) => route.modelKey === modelKey)
        .map((route) => route.provider),
    ),
  ];
};
const SINGLE_PROVIDER_MODEL = listCanonicalModels().find(
  (model) =>
    !NON_CHAT.has(model.modelType) &&
    isModelLive(model) &&
    model.provider === 'anthropic' &&
    managedProvidersOf(model.id)[0] === 'anthropic' &&
    !managedProvidersOf(model.id).includes('open_router'),
);
if (!SINGLE_PROVIDER_MODEL) {
  throw new Error(
    'The catalogue must hold a model served directly and never admitted on OpenRouter',
  );
}
const MODEL_ID = SINGLE_PROVIDER_MODEL.id;

function run() {
  return processRequest(
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'dispatch-route-request' },
      body: JSON.stringify({
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Summarize the agenda.' }],
        stream: false,
      }),
    }),
    {
      ok: true,
      userId: 'kill-switch-user',
      token: 'session-token',
      subscription: {
        id: 'dispatch-subscription',
        user_id: 'kill-switch-user',
        plan_tier: 'max',
        status: 'active',
        current_period_start: new Date('2026-11-01T00:00:00.000Z'),
        current_period_end: new Date('2026-12-01T00:00:00.000Z'),
        stripe_subscription_id: 'fixture-subscription',
        stripe_price_id: 'fixture-price',
      },
    },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  resetFlagDefinitionCache();
  mocks.flagQuery.mockResolvedValue([]);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.reserveManagedUsage.mockImplementation(async (input) => ({
    ...input,
    db: { query: mocks.scopedQuery },
    leaseToken: 'fixture-lease',
  }));
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'fixture-account',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe('chat dispatches the route admission chose', () => {
  it('serves the model on its own provider when that provider holds a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-provider-configured');
    vi.stubEnv('OPENROUTER_API_KEY', 'fixture-gateway-configured');

    const result = await run();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provider).toBe('anthropic');
  });

  it('keeps the admitted provider when that provider has no key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('OPENROUTER_API_KEY', 'fixture-gateway-configured');
    // The model's other admitted route is a pinned Vercel route; with no
    // Vercel key either, no admitted route holds a credential.
    for (const key of [
      'VERCEL_GATEWAY_API_KEY',
      'VERCEL_AI_GATEWAY_API_KEY',
      'AI_GATEWAY_API_KEY',
    ]) {
      vi.stubEnv(key, '');
    }

    const result = await run();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provider).toBe('anthropic');
    expect(result.admittedRouteId?.startsWith('anthropic/')).toBe(true);
  });
});
