import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/server/usage-credits-notice');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  finalizeManagedUsage: vi.fn(),
  usageCreditsNotice: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
    organizationId: null,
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
    finalizeManagedUsageRequest: mocks.finalizeManagedUsage,
  };
});

vi.mock('@/lib/server/usage-credits-notice', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return { ...actual, resolveUsageCreditsNotice: mocks.usageCreditsNotice };
});

import { CreditService } from '@/lib/services/credit-service';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { processRequest } from './request-processor';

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

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.enforceSafety.mockReset();
  mocks.hydrate.mockReset();
  mocks.loadPolicy.mockReset();
  mocks.customInstructions.mockReset();
  mocks.scopedQuery.mockReset();
  mocks.reserveManagedUsage.mockReset();
  mocks.finalizeManagedUsage.mockReset();
  mocks.finalizeManagedUsage.mockResolvedValue({ requestStatus: 'failed' });
  mocks.usageCreditsNotice.mockReset();
  mocks.usageCreditsNotice.mockResolvedValue(null);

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

describe('budget admission control runs before any provider work', () => {
  it('refuses the request when nothing in the account can fund it', async () => {
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await processRequest(chatRequest('admission-no-funds'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('names a billing period that ended without renewal instead of calling the budget spent', async () => {
    vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
      account_id: '',
      credits_allocated_microusd: 0,
      credits_used_microusd: 0,
      credits_remaining_microusd: 0,
      credits_allocated_cents: 0,
      credits_used_cents: 0,
      credits_remaining_cents: 0,
      period_start: '',
      period_end: '',
    });
    vi.spyOn(SubscriptionService, 'allocateCreditsForPeriod').mockResolvedValue('acct-expired');
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await processRequest(chatRequest('admission-lapsed-period'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: {
        ...proSubscription,
        current_period_start: new Date(Date.now() - 31 * 86_400_000),
        current_period_end: new Date(Date.now() - 86_400_000),
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    const body = (await result.response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('billing_period_not_renewed');
    expect(body.error.message).not.toMatch(/exhausted/i);
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('does not call a period ended when the plan stores no period end', async () => {
    vi.spyOn(CreditService, 'getBalance').mockResolvedValue(null);
    vi.spyOn(SubscriptionService, 'allocateCreditsForPeriod').mockResolvedValue('');
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await processRequest(chatRequest('admission-no-period-end'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: {
        ...proSubscription,
        current_period_end: null as unknown as Date,
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const body = (await result.response.json()) as { error: { code: string } };
    expect(body.error.code).not.toBe('billing_period_not_renewed');
  });

  it('keeps the spent-budget refusal while the stored period is still running', async () => {
    vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
      account_id: '',
      credits_allocated_microusd: 0,
      credits_used_microusd: 0,
      credits_remaining_microusd: 0,
      credits_allocated_cents: 0,
      credits_used_cents: 0,
      credits_remaining_cents: 0,
      period_start: '',
      period_end: '',
    });
    vi.spyOn(SubscriptionService, 'allocateCreditsForPeriod').mockResolvedValue('');
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(false);

    const result = await processRequest(chatRequest('admission-running-period'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: {
        ...proSubscription,
        current_period_start: new Date(Date.now() - 86_400_000),
        current_period_end: new Date(Date.now() + 29 * 86_400_000),
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const body = (await result.response.json()) as { error: { code: string } };
    expect(body.error.code).not.toBe('billing_period_not_renewed');
  });

  it('denies deterministically when the reservation declines the spend', async () => {
    const { ManagedUsageRequestError } =
      await import('@/lib/services/managed-usage-request-service');
    mocks.reserveManagedUsage.mockRejectedValue(
      new ManagedUsageRequestError(
        'Usage budget exhausted for this billing period.',
        402,
        'insufficient_credits',
      ),
    );

    const result = await processRequest(chatRequest('admission-declined'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(402);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'insufficient_credits' },
    });
  });

  it('denies deterministically when a rolling window is exhausted', async () => {
    const { ManagedUsageRequestError } =
      await import('@/lib/services/managed-usage-request-service');
    mocks.reserveManagedUsage.mockRejectedValue(
      new ManagedUsageRequestError(
        'Your rolling weekly usage limit is reached.',
        429,
        'rolling_weekly_limit_reached',
      ),
    );

    const result = await processRequest(chatRequest('admission-weekly'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(429);
    await expect(result.response.json()).resolves.toMatchObject({
      error: { code: 'rolling_weekly_limit_reached' },
    });
  });

  it('holds a reservation covering the estimate before the request is allowed through', async () => {
    const result = await processRequest(chatRequest('admission-reserved'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(mocks.reserveManagedUsage).toHaveBeenCalledOnce();
    const reservation = mocks.reserveManagedUsage.mock.calls[0]?.[0] as {
      estimatedCostMicrousd: number;
      planTier: string;
    };
    expect(reservation.estimatedCostMicrousd).toBeGreaterThan(0);
    expect(reservation.planTier).toBe('premium');
    expect(result.managedUsage?.leaseToken).toBe('lease');
  });

  it('releases the hold when the turn fails after reserving, instead of leaving it to the lease', async () => {
    mocks.usageCreditsNotice.mockRejectedValue(new Error('notice read failed'));

    await expect(
      processRequest(chatRequest('admission-thrown'), {
        ok: true,
        userId: 'user-pro',
        token: 'session-token',
        subscription: proSubscription,
      }),
    ).rejects.toThrow('notice read failed');

    expect(mocks.reserveManagedUsage).toHaveBeenCalledOnce();
    expect(mocks.finalizeManagedUsage).toHaveBeenCalledOnce();
    expect(mocks.finalizeManagedUsage).toHaveBeenCalledWith(
      expect.objectContaining({ leaseToken: 'lease', outcome: 'failed', actualCostCents: 0 }),
    );
  });
});
