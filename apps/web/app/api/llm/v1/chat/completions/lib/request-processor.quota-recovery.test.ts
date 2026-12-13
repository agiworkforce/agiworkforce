import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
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
  upgradesOpen: vi.fn(),
}));

vi.mock('@/lib/feature-flags/billing-upgrade-gate', () => ({
  readBillingUpgradesOpen: mocks.upgradesOpen,
}));

vi.mock('@/lib/server/rls-db', () => ({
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
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import {
  handleBillingPeriodLapsed,
  managedUsageErrorResponse,
  processRequest,
} from './request-processor';
import type { AuthGateSuccess } from './auth-gate';

const stripeProSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

const appleProSubscription = {
  ...stripeProSubscription,
  stripe_subscription_id: null,
  stripe_price_id: null,
  apple_original_transaction_id: 'apple-txn-1',
};

const seatMember = {
  ...stripeProSubscription,
  plan_tier: 'team',
  stripe_subscription_id: 'owner-stripe-sub',
  seat_source: { organizationId: 'org-1', ownerUserId: 'owner-1' },
} as unknown as AuthGateSuccess['subscription'];

const gate = () => ({ db: { query: mocks.scopedQuery } as never, userId: 'user-pro' });

/** A redeemed upgrade access code, the grant checkout reads. */
function redeemedAccessCode() {
  mocks.scopedQuery.mockImplementation(async (sql: string) =>
    sql.includes('beta_redemptions') ? [{ granted: true }] : [],
  );
}

const freeSubscription = {
  ...stripeProSubscription,
  plan_tier: 'free',
  stripe_subscription_id: null,
  stripe_price_id: null,
};

function auth(subscription: AuthGateSuccess['subscription']): AuthGateSuccess {
  return { ok: true, userId: 'user-pro', token: 'session-token', subscription };
}

function chatRequest(key: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user', content: 'Hello there' }],
      stream: false,
    }),
  });
}

async function refusalBody(
  key: string,
  subscription: AuthGateSuccess['subscription'],
): Promise<{ status: number; error: Record<string, unknown> }> {
  const result = await processRequest(chatRequest(key), auth(subscription));
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('expected a refusal');
  const response = result.response as Response;
  const body = (await response.json()) as { error: Record<string, unknown> };
  return { status: response.status, error: body.error };
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.upgradesOpen.mockResolvedValue(false);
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

describe('quota refusals carry a recovery destination', () => {
  it('points a Stripe-billed paid plan at the top-up purchase surface on a 402', async () => {
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const { status, error } = await refusalBody('quota-recovery-1', stripeProSubscription);

    expect(status).toBe(402);
    expect(error['recovery']).toEqual({ action: 'top_up', href: '/settings/billing' });
  });

  it('offers an upgrade instead of a top-up when the account cannot buy credits and upgrades are open', async () => {
    mocks.upgradesOpen.mockResolvedValue(true);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const { status, error } = await refusalBody('quota-recovery-2', appleProSubscription);

    expect(status).toBe(402);
    expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
  });

  it('points at usage, not an upgrade nobody can buy, while upgrades are closed', async () => {
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const { status, error } = await refusalBody('quota-recovery-2b', appleProSubscription);

    expect(status).toBe(402);
    expect(error['recovery']).toMatchObject({ action: 'view_usage' });
  });

  it('points a free plan blocked by the model gate at an upgrade', async () => {
    const { status, error } = await refusalBody('quota-recovery-3', freeSubscription);

    expect(status).toBe(403);
    expect(error['code']).toBe('free_trial_model_only');
    expect(error['message']).toMatch(
      /^The Free plan includes the everyday models\. Select one in the model picker/u,
    );
    expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
  });

  it('offers a top-up on a rolling-window 429 that purchased credits can clear', async () => {
    mocks.reserveManagedUsage.mockRejectedValue(
      new ManagedUsageRequestError(
        'Your rolling 5-hour usage limit is reached.',
        429,
        'rolling_five_hour_limit_reached',
      ),
    );

    const { status, error } = await refusalBody('quota-recovery-4', stripeProSubscription);

    expect(status).toBe(429);
    expect(error['recovery']).toEqual({ action: 'top_up', href: '/settings/billing' });
  });

  it('offers a seat member on a rolling-window 429 no purchase, in its words or its recovery', async () => {
    const ledgerRefusal = new ManagedUsageRequestError(
      '5-hour limit reached. Wait for the reset.',
      429,
      'rolling_five_hour_limit_reached',
    );
    ledgerRefusal.limitContext = { resetsAt: '2026-07-20T12:00:00.000Z', alternativeModel: null };

    const web = await managedUsageErrorResponse(ledgerRefusal, seatMember, gate(), 'web');
    const { error } = (await web.json()) as { error: Record<string, unknown> };

    expect(web.status).toBe(429);
    // The web composer shows the reset time beside it, so the line leaves the wait out.
    expect(error['message']).toBe('5-hour limit reached. Ask whoever manages your plan.');
    expect(error['recovery']).toEqual({ action: 'view_usage', href: '/settings/usage' });

    const mobile = await managedUsageErrorResponse(ledgerRefusal, seatMember, gate(), 'mobile');
    const mobileBody = (await mobile.json()) as { error: Record<string, unknown> };
    expect(mobileBody.error['message']).toBe(
      '5-hour limit reached. Wait for the reset or ask whoever manages your plan.',
    );
  });

  it('keeps a reservation refusal about usage credits to one short line on web', async () => {
    const ledgerRefusal = new ManagedUsageRequestError(
      'Plan usage is used up. Turn on credits or wait for the reset.',
      402,
      'insufficient_credits',
    );
    ledgerRefusal.limitContext = { resetsAt: '2026-07-20T12:00:00.000Z', alternativeModel: null };
    ledgerRefusal.usageCredits = { state: 'switched_off', selfServe: true };

    const web = await managedUsageErrorResponse(
      ledgerRefusal,
      stripeProSubscription,
      gate(),
      'web',
    );
    const { error } = (await web.json()) as { error: Record<string, unknown> };

    expect(web.status).toBe(402);
    expect(error['message']).toBe('Plan usage is used up. Turn on credits to keep going.');
    expect(error['recovery']).toEqual({ action: 'top_up', href: '/settings/billing' });

    const seat = await managedUsageErrorResponse(ledgerRefusal, seatMember, gate(), 'web');
    const seatBody = (await seat.json()) as { error: Record<string, unknown> };
    expect(seatBody.error['message']).toBe('Plan usage is used up. Ask whoever manages your plan.');
    expect(seatBody.error['recovery']).toEqual({ action: 'view_usage', href: '/settings/usage' });

    // The phone is offered nothing to buy or switch, whatever the account could do.
    const mobile = await managedUsageErrorResponse(
      ledgerRefusal,
      stripeProSubscription,
      gate(),
      'mobile',
    );
    const mobileBody = (await mobile.json()) as { error: Record<string, unknown> };
    expect(mobileBody.error['message']).toBe('Plan usage is used up. Wait for the reset.');
  });

  it('points a seat member whose organization period lapsed at whoever manages the plan', async () => {
    const response = handleBillingPeriodLapsed(seatMember);
    const { error } = (await response.json()) as { error: Record<string, unknown> };

    expect(String(error['message'])).toMatch(/Ask whoever manages your plan\.$/u);
    // Billing names whoever manages the plan, and a recovery outside the chat
    // keeps the composer open for the resend once the organization renews.
    expect(error['recovery']).toEqual({ action: 'manage_billing', href: '/settings/billing' });
  });

  it('omits recovery on refusals that are not quota blocks', async () => {
    mocks.reserveManagedUsage.mockRejectedValue(
      new ManagedUsageRequestError(
        'This idempotency key was already used for a different request body.',
        409,
        'idempotency_conflict',
      ),
    );

    const { status, error } = await refusalBody('quota-recovery-5', stripeProSubscription);

    expect(status).toBe(409);
    expect(error['recovery']).toBeUndefined();
  });

  describe('a spent billing period refused at the reservation step', () => {
    // The ledger's own sentence for a declined reservation.
    const declined = () =>
      new ManagedUsageRequestError(
        'Plan usage is used up. Wait for the reset.',
        402,
        'insufficient_credits',
      );

    it('says what the per-turn check says, and offers a seat member no purchase', async () => {
      const response = await managedUsageErrorResponse(declined(), seatMember, gate());
      const { error } = (await response.json()) as { error: Record<string, unknown> };

      expect(response.status).toBe(402);
      expect(error['type']).toBe('insufficient_quota');
      expect(error['code']).toBe('insufficient_credits');
      expect(error['message']).toBe(
        'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
      );
      expect(error['recovery']).toEqual({ action: 'view_usage', href: '/settings/usage' });
    });

    it('offers the upgrade checkout would accept to an account holding a redeemed access code', async () => {
      redeemedAccessCode();
      mocks.reserveManagedUsage.mockRejectedValue(declined());

      const { error } = await refusalBody('quota-recovery-8', appleProSubscription);

      expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
      expect(error['message']).toBe('Plan usage is used up. Upgrade or wait for the reset.');
    });

    it('rewrites the same refusal on the full request path', async () => {
      mocks.reserveManagedUsage.mockRejectedValue(declined());

      const { status, error } = await refusalBody('quota-recovery-6', stripeProSubscription);

      expect(status).toBe(402);
      expect(error['message']).toBe(
        'Plan usage is used up. Add usage credits or wait for the reset.',
      );
    });

    it('reads the upgrade gate through its owner, so the operator override opens it', async () => {
      vi.stubEnv('AGI_BILLING_WAITLIST_OPEN', '1');
      mocks.reserveManagedUsage.mockRejectedValue(declined());
      try {
        const { error } = await refusalBody('quota-recovery-7', appleProSubscription);
        expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe('the per-turn period check reads the upgrade gate checkout applies', () => {
    it('opens the offer under the operator override', async () => {
      vi.stubEnv('AGI_BILLING_WAITLIST_OPEN', '1');
      vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);
      try {
        const { error } = await refusalBody('quota-recovery-9', appleProSubscription);
        expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('opens the offer for a redeemed access code', async () => {
      redeemedAccessCode();
      vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

      const { error } = await refusalBody('quota-recovery-10', appleProSubscription);

      expect(error['recovery']).toEqual({ action: 'upgrade', href: '/pricing' });
    });
  });
});
