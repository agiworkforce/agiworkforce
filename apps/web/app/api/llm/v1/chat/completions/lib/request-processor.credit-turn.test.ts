import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { listCanonicalModels } from '@agiworkforce/types';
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
  access: vi.fn(),
  openPeriod: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getNeonDb: () => ({ query: mocks.flagQuery }),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getUserScopedDb: async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'credit-turn-user',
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

type PrepaidCreditServiceModule = typeof import('@/lib/services/prepaid-credit-service');
vi.mock('@/lib/services/prepaid-credit-service', async (importOriginal) => ({
  ...(await importOriginal<PrepaidCreditServiceModule>()),
  readCreditAccess: mocks.access,
  openPrepaidCreditPeriod: mocks.openPeriod,
}));

import { resetFlagDefinitionCache } from '@/lib/feature-flags/flag-store';
import { canAccessModel } from '@/lib/model-tiers';
import { CreditService } from '@/lib/services/credit-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { CREDIT_TURN_PLAN } from '@/lib/services/prepaid-credit-service';
import { processRequest } from './request-processor';

const PAID_MODEL = listCanonicalModels().find(
  (model) =>
    model.provider === 'anthropic' &&
    canAccessModel(model.id, 'max') &&
    !canAccessModel(model.id, 'free'),
);
if (!PAID_MODEL) throw new Error('The catalogue must hold a model Free does not include');

function run(ask: Record<string, unknown> = {}, boundSurface: 'web' | 'mobile' = 'web') {
  return processRequest(
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'credit-turn-request' },
      body: JSON.stringify({
        model: PAID_MODEL!.id,
        messages: [{ role: 'user', content: 'Summarize the agenda.' }],
        stream: false,
        ...ask,
      }),
    }),
    {
      ok: true,
      userId: 'credit-turn-user',
      token: 'session-token',
      boundSurface,
      subscription: {
        id: 'credit-turn-subscription',
        user_id: 'credit-turn-user',
        plan_tier: 'free',
        status: 'active',
        current_period_start: new Date('2026-09-01T00:00:00.000Z'),
        current_period_end: new Date('2026-10-01T00:00:00.000Z'),
        stripe_subscription_id: 'fixture-subscription',
        stripe_price_id: 'fixture-price',
      },
    },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  resetFlagDefinitionCache();
  vi.stubEnv('PAY_PER_USE_ENABLED', '1');
  vi.stubEnv('ANTHROPIC_API_KEY', 'fixture-provider-configured');
  mocks.flagQuery.mockResolvedValue([]);
  mocks.scopedQuery.mockImplementation(async (sql: string) =>
    sql.includes('usage_credits_enabled as overage_enabled')
      ? [{ overage_enabled: true, available_microusd: 1_000_000_000 }]
      : [],
  );
  mocks.access.mockResolvedValue({ open: true, availableMicrousd: 4_000_000 });
  mocks.openPeriod.mockResolvedValue('fixture-account');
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
    fundedByUsageCredits: input.funding === 'extra_usage',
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

async function refusalOf(result: Awaited<ReturnType<typeof run>>) {
  if (result.ok) throw new Error('the turn was admitted');
  return { status: result.response.status, body: await result.response.json() };
}

describe('a turn that bought credits pay for on Free', () => {
  it('runs a model Free lacks on the credits alone, and tells the client so', async () => {
    const result = await run();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.creditFunded).toBe(true);
    // Premium's tools, but the context room of the plan the person is on.
    expect(result.subscriptionTier).toBe(CREDIT_TURN_PLAN);
    expect(result.contextPlanTier).toBe('free');
    expect(result.quotaWarningHeader).toContain('scope=usage_credits');
    expect(mocks.openPeriod).toHaveBeenCalledOnce();
    expect(mocks.reserveManagedUsage).toHaveBeenCalledOnce();
    expect(mocks.reserveManagedUsage.mock.calls[0]?.[0]).toMatchObject({
      userId: 'credit-turn-user',
      planTier: CREDIT_TURN_PLAN,
      funding: 'extra_usage',
      countsAsCreditTurn: true,
    });
  });

  it('refuses the same turn when credits may not pay, and offers them', async () => {
    mocks.access.mockResolvedValue({ open: false, availableMicrousd: 0 });

    const { status, body } = await refusalOf(await run());

    expect(status).toBe(403);
    expect(body.error.message).toContain('buy credits in Settings > Billing');
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('never lets credits pay on the phone, where nothing may offer them', async () => {
    const { status, body } = await refusalOf(await run({}, 'mobile'));

    expect(status).toBe(403);
    expect(body.error.message).not.toMatch(/buy credits/i);
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('stops before the turn when the balance is too small, and says how to go on', async () => {
    vi.mocked(CreditService.checkAvailableMicrousd).mockResolvedValue(false);

    const { status, body } = await refusalOf(await run());

    expect(status).toBe(402);
    expect(body.error).toMatchObject({
      code: 'usage_credits_spent',
      message: expect.stringContaining('nothing was sent or charged'),
      recovery: { action: 'top_up', href: '/settings/billing' },
    });
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('gives the same answer when another turn took the balance first', async () => {
    mocks.reserveManagedUsage.mockRejectedValue(
      new ManagedUsageRequestError('ledger wording', 402, 'extra_usage_required'),
    );

    const { status, body } = await refusalOf(await run());

    expect(status).toBe(402);
    expect(body.error.code).toBe('usage_credits_spent');
    expect(body.error.message).not.toContain('ledger wording');
  });
});
