import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { listCanonicalModels } from '@agiworkforce/types';
import { modelWithFastTier } from '@agiworkforce/types/synthetic-traits';
type ScanModule0 = typeof import('@/lib/server/neon-db');
type ScanModule1 = typeof import('@/lib/server/rls-db');
type ScanModule2 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule3 = typeof import('./chat-attachment-hydration');
type ScanModule4 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule5 = typeof import('@/lib/server/user-identity');
type ScanModule6 = typeof import('@/lib/services/managed-usage-request-service');

vi.unmock('@/lib/feature-flags/inference-kill-switches');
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
    userId: 'gpc-user',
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
import { continuesSavedAnswer } from './assistant-turn-persistence';
import { processRequest } from './request-processor';

/**
 * The ads turn facts read the opt-out signal from the processed request, so the
 * processor states it for every turn it builds, from the turn's own request.
 */

const servedModel = modelWithFastTier();
if (!servedModel) throw new Error('The catalogue must declare a fast model');
const MODEL_ID = servedModel.id;

function run(headers: Record<string, string> = {}) {
  return processRequest(
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'global-privacy-control-request',
        ...headers,
      },
      body: JSON.stringify({
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Summarize the agenda.' }],
        stream: false,
      }),
    }),
    {
      ok: true,
      userId: 'gpc-user',
      token: 'session-token',
      subscription: {
        id: 'gpc-subscription',
        user_id: 'gpc-user',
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
  vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-provider-configured');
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

describe('the opt-out signal on the processed request', () => {
  it.each([
    ['carries Sec-GPC: 1', { 'sec-gpc': '1' }, true],
    ['carries another Sec-GPC value', { 'sec-gpc': '0' }, false],
    ['carries no Sec-GPC header', {}, false],
  ] as const)('reads it from a request that %s', async (_label, headers, expected) => {
    const result = await run(headers);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.globalPrivacyControl).toBe(expected);
    // The same real request is a plain send, which the Continue detector must not flag.
    expect(continuesSavedAnswer(result)).toBe(false);
  });
});
