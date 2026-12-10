import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  canAccessModelForSubscriptionTier,
  getModelMetadataById,
  listCanonicalModels,
  resolveModelFamilySlot,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type RlsDbModule = typeof import('@/lib/server/rls-db');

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
    userId: 'user-ent',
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

import { CreditService, type CreditBalance } from '@/lib/services/credit-service';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';
import { processRequest } from './request-processor';

/**
 * The two models the production account picked: the flagship through its family
 * slot, and the next model down from the same developer on the same plan gate.
 */
const FLAGSHIP = resolveModelFamilySlot('anthropic/claude-fable');
const MID = (() => {
  const flagship = getModelMetadataById(FLAGSHIP)!;
  const below = listCanonicalModels()
    .filter(
      (model) =>
        model.developer === flagship.developer &&
        model.tierPolicy?.minTier === flagship.tierPolicy?.minTier &&
        model.outputCost < flagship.outputCost &&
        model.deprecated !== true &&
        canAccessModelForSubscriptionTier(model.id, 'enterprise'),
    )
    .sort((a, b) => b.outputCost - a.outputCost);
  if (!below[0]) throw new Error('the catalogue carries no model below the flagship');
  return below[0].id;
})();

const PERIOD_START = '2026-11-21T00:00:00.000Z';
const PERIOD_END = '2026-12-21T00:00:00.000Z';
const MICROUSD_PER_USD = 1_000_000;

const enterpriseSubscription: SubscriptionInfo = {
  id: 'sub-ent',
  user_id: 'user-ent',
  plan_tier: 'enterprise',
  status: 'active' as const,
  current_period_start: new Date(PERIOD_START),
  current_period_end: new Date(PERIOD_END),
  stripe_subscription_id: null,
  stripe_price_id: null,
};

const maxSubscription: SubscriptionInfo = {
  ...enterpriseSubscription,
  id: 'sub-max',
  plan_tier: 'max',
  stripe_subscription_id: 'stripe-sub-max',
  stripe_price_id: 'stripe-price-max',
};

const PUZZLE =
  'A bat and a ball cost $1.10 in total. The bat costs $1.00 more than the ball.\nHow much does the ball cost?';

/**
 * A period row as get_credit_balance_microusd returns it, daily columns
 * included: their limit is 30% of the allocation and nothing counts into them.
 */
function periodRow(allocatedUsd: number, usedUsd: number): CreditBalance {
  const allocated = Math.round(allocatedUsd * MICROUSD_PER_USD);
  const used = Math.round(usedUsd * MICROUSD_PER_USD);
  const daily = Math.floor(allocated * 0.3);
  return {
    account_id: 'acct-1',
    period_start: PERIOD_START,
    period_end: PERIOD_END,
    credits_allocated_microusd: allocated,
    credits_used_microusd: used,
    credits_remaining_microusd: allocated - used,
    daily_limit_microusd: daily,
    daily_used_microusd: 0,
    daily_remaining_microusd: daily,
    credits_allocated_cents: Math.round(allocated / 10_000),
    credits_used_cents: Math.round(used / 10_000),
    credits_remaining_cents: Math.round((allocated - used) / 10_000),
  };
}

function chatRequest(key: string, model: string, effort: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      effort,
      messages: [{ role: 'user', content: PUZZLE }],
      stream: true,
    }),
  });
}

function authFor(subscription: SubscriptionInfo) {
  return {
    ok: true as const,
    userId: 'user-ent',
    token: 'session-token',
    subscription,
  };
}

/** Every amount the real availability check was asked to hold, in order. */
let heldMicrousd: number[] = [];

function useBalance(balance: CreditBalance): void {
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue(balance);
  const real = CreditService.checkAvailableMicrousd.bind(CreditService);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockImplementation(
    async (db, userId, amount, snapshot) => {
      heldMicrousd.push(amount);
      return real(db, userId, amount, snapshot);
    },
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  heldMicrousd = [];
  for (const mock of Object.values(mocks)) mock.mockReset();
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
    async ({ estimatedCostMicrousd }: { estimatedCostMicrousd: number }) => ({
      db: { query: mocks.scopedQuery },
      userId: 'user-ent',
      idempotencyKey: 'lease-key',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostMicrousd,
      estimatedCostCents: Math.round(estimatedCostMicrousd / 10_000),
    }),
  );
});

describe('the catalogue still carries the models this account picked', () => {
  it('offers both to Enterprise', () => {
    expect(getModelMetadataById(FLAGSHIP)).toBeDefined();
    expect(getModelMetadataById(MID)).toBeDefined();
    expect(canAccessModelForSubscriptionTier(FLAGSHIP, 'enterprise')).toBe(true);
    expect(canAccessModelForSubscriptionTier(MID, 'enterprise')).toBe(true);
  });
});

describe('an Enterprise pick of the strongest model on a short prompt', () => {
  it('is admitted with 97% of a plan-sized period row left', async () => {
    // /api/usage read usage_percentage 2.58 of the plan's period allowance.
    useBalance(periodRow(50, 1.29));

    const result = await processRequest(
      chatRequest('ent-fable-plan-row', FLAGSHIP, 'high'),
      authFor(enterpriseSubscription),
    );

    expect(result.ok).toBe(true);
    expect(mocks.reserveManagedUsage).toHaveBeenCalledTimes(1);
  });

  it('is admitted when the period row can hold it, whatever 30% of the row is', async () => {
    // The production signature: the mid model at medium was admitted and the
    // flagship at high refused, which a plan-sized row cannot produce. A row
    // sized at $4 has $2.71 left, enough for the flagship's worst case, but its
    // retired daily column (30% of $4) is $1.20, below it.
    useBalance(periodRow(4, 1.29));

    const mid = await processRequest(
      chatRequest('ent-mid-small-row', MID, 'medium'),
      authFor(enterpriseSubscription),
    );
    expect(mid.ok).toBe(true);
    const midHold = heldMicrousd.at(-1)!;

    const flagship = await processRequest(
      chatRequest('ent-fable-small-row', FLAGSHIP, 'high'),
      authFor(enterpriseSubscription),
    );
    const flagshipHold = heldMicrousd.at(-1)!;

    expect(midHold).toBeLessThan(1_200_000);
    expect(flagshipHold).toBeGreaterThan(1_200_000);
    expect(flagshipHold).toBeLessThan(2_710_000);
    expect(flagship.ok).toBe(true);
  });
});

describe('an Enterprise pick the period balance truly cannot hold', () => {
  it('is refused with wording true for an organization-managed plan', async () => {
    useBalance(periodRow(50, 49));

    const result = await processRequest(
      chatRequest('ent-fable-exhausted', FLAGSHIP, 'high'),
      authFor(enterpriseSubscription),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    const body = (await result.response.json()) as {
      error: {
        code: string;
        message: string;
        resets_at?: string;
        alternative_model?: string;
        recovery?: { action: string };
      };
    };
    expect(body.error.code).toBe('model_exceeds_remaining_usage');
    expect(body.error.message).toContain('ask whoever manages your plan');
    expect(body.error.message).not.toMatch(/upgrade/i);
    expect(body.error.message).not.toMatch(/add usage credits/i);
    expect(body.error.recovery?.action).toBe('contact_support');
    expect(body.error.resets_at).toBe(PERIOD_END);
    expect(body.error.alternative_model).toBeDefined();
    expect(body.error.alternative_model).not.toBe(FLAGSHIP);
    expect(canAccessModelForSubscriptionTier(body.error.alternative_model!, 'enterprise')).toBe(
      true,
    );
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });
});

describe('an Enterprise period balance with nothing left', () => {
  it('is refused without offering a purchase the organization controls', async () => {
    useBalance(periodRow(50, 50));

    // A token the web app minted, as the web composer sends it.
    const result = await processRequest(chatRequest('ent-fable-empty', FLAGSHIP, 'high'), {
      ...authFor(enterpriseSubscription),
      boundSurface: 'web',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    const body = (await result.response.json()) as {
      error: { code: string; message: string; resets_at?: string; recovery?: { action: string } };
    };
    expect(body.error.code).toBe('monthly_limit_exceeded');
    // The web composer shows this beside its reset time, on one line.
    expect(body.error.message).toBe('Plan usage is used up. Ask whoever manages your plan.');
    expect(`${body.error.message} Resets in 23 hr 59 min.`.length).toBeLessThanOrEqual(80);
    expect(body.error.recovery?.action).toBe('contact_support');
    expect(body.error.resets_at).toBe(PERIOD_END);
  });
});

describe('an individual paid plan keeps its refusal', () => {
  it('offers usage credits to a Stripe-billed Max account', async () => {
    useBalance(periodRow(50, 49));

    const result = await processRequest(
      chatRequest('max-fable-exhausted', FLAGSHIP, 'high'),
      authFor(maxSubscription),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const body = (await result.response.json()) as {
      error: { code: string; message: string; recovery?: { action: string } };
    };
    expect(body.error.code).toBe('model_exceeds_remaining_usage');
    expect(body.error.message).toContain('add usage credits');
    expect(body.error.message).not.toContain('whoever manages your plan');
    expect(body.error.recovery?.action).toBe('top_up');
  });
});

describe('a store-billed plan whose pick the period cannot hold', () => {
  const storeMax: SubscriptionInfo = {
    ...maxSubscription,
    id: 'sub-store-max',
    stripe_subscription_id: null,
    stripe_price_id: null,
  };

  async function pickRefusal(key: string) {
    const result = await processRequest(chatRequest(key, FLAGSHIP, 'high'), authFor(storeMax));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected a refusal');
    return (
      (await result.response.json()) as {
        error: { code: string; message: string; recovery?: { action: string } };
      }
    ).error;
  }

  it('offers the upgrade checkout would accept to an account holding a redeemed access code', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('beta_redemptions') ? [{ granted: true }] : [],
    );

    useBalance(periodRow(50, 49));
    const error = await pickRefusal('store-max-access-code');

    expect(error.code).toBe('model_exceeds_remaining_usage');
    expect(error.recovery?.action).toBe('upgrade');
    expect(error.message).toMatch(/or upgrade\.$/u);
  });

  it('offers the upgrade under the operator override', async () => {
    vi.stubEnv('AGI_BILLING_WAITLIST_OPEN', '1');
    try {
      useBalance(periodRow(50, 49));
      const error = await pickRefusal('store-max-override');
      expect(error.recovery?.action).toBe('upgrade');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('offers no upgrade while upgrades are closed to the account', async () => {
    useBalance(periodRow(50, 49));
    const error = await pickRefusal('store-max-closed');

    expect(error.recovery?.action).toBe('view_usage');
    expect(error.message).not.toMatch(/upgrade/i);
  });
});
