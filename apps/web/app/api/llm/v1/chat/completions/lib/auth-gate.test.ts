import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  getClerkAuthUser: vi.fn(),
  getSubscription: vi.fn(),
  dbQuery: vi.fn(),
  readOrganizationCollectionState: vi.fn(),
  getOrCreateAccount: vi.fn(async () => 'account-1'),
  adultEligibility: vi.fn(),
  projectSpendRefusal: vi.fn(),
  assertAccountActive: vi.fn(),
}));

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: (...args: unknown[]) => mocks.adultEligibility(...args),
}));

vi.mock('@/lib/developer-api/project-spend', async (importOriginal) => ({
  ...(await importOriginal()),
  developerProjectSpendRefusal: (...args: unknown[]) => mocks.projectSpendRefusal(...args),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: mocks.withRateLimit,
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: mocks.getClerkAuthUser,
  assertAccountActive: mocks.assertAccountActive,
}));

type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');
vi.mock('@/lib/services/subscription-service', async (importOriginal) => {
  const actual = await importOriginal<SubscriptionServiceModule>();
  return {
    ...actual,
    SubscriptionService: {
      getSubscription: mocks.getSubscription,
      resolvePeriod: actual.SubscriptionService.resolvePeriod,
    },
  };
});

vi.mock('@/lib/cors', () => ({
  handleCorsPreflightRequest: vi.fn(() => null),
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn(() => null),
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({ query: mocks.dbQuery })),
}));

vi.mock('@/lib/services/enterprise-collection-state', () => ({
  readOrganizationCollectionState: mocks.readOrganizationCollectionState,
}));

vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: { getOrCreateAccount: mocks.getOrCreateAccount },
}));

import { requireCsrfToken } from '@/lib/csrf';
import { BILLING_NOTICE_HEADER, authorizeServerStartedTurn, runAuthGate } from './auth-gate';

type ApiAuthModule = typeof import('@/lib/api-auth');

function makeRequest() {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: 'Bearer verified-token',
      'x-agi-surface': 'web',
      'x-real-ip': '203.0.113.10',
    },
  });
}

describe('runAuthGate rate limiting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.projectSpendRefusal.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-123', boundSurface: 'web' });
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'premium',
    });
  });

  it('uses a broad IP abuse bucket and a separate verified-user chat bucket scaled to the plan', async () => {
    const request = makeRequest();

    const result = await runAuthGate(request);

    expect(result.ok).toBe(true);
    expect(mocks.withRateLimit).toHaveBeenNthCalledWith(1, request, 'llm-completion-ip');
    expect(mocks.withRateLimit).toHaveBeenNthCalledWith(
      2,
      request,
      'llm-completion',
      'user:user-123',
      'premium',
    );
  });

  it('limits a caller whose plan cannot be read at the base ceiling', async () => {
    mocks.getSubscription.mockRejectedValue(new Error('subscription read failed'));
    const request = makeRequest();

    await runAuthGate(request).catch(() => undefined);

    expect(mocks.withRateLimit).toHaveBeenNthCalledWith(
      2,
      request,
      'llm-completion',
      'user:user-123',
      null,
    );
  });
});

function makeRequestWithPersonalHeader() {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: 'Bearer verified-token',
      'x-agi-surface': 'web',
      'x-real-ip': '203.0.113.10',
      'x-agi-organization-id': 'personal',
    },
  });
}

describe('runAuthGate enterprise collection grace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.projectSpendRefusal.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-123', boundSurface: 'web' });
    mocks.dbQuery.mockResolvedValue([{ organization_id: 'org-123' }]);
  });

  it('keeps an enterprise account entitled while past_due and not read-only', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'past_due',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(mocks.readOrganizationCollectionState).toHaveBeenCalledWith(
      expect.anything(),
      'org-123',
    );
  });

  it('keeps an enterprise account entitled while unpaid and not read-only', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'unpaid',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
  });

  it('blocks an enterprise account once the collection stage reaches read_only', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'past_due',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('billing_read_only');
    }
  });

  it('blocks a read_only enterprise account with Stripe status still active, the send_invoice case', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('billing_read_only');
    }
  });

  it('blocks a read_only enterprise owner even when the request carries the personal workspace header', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    const result = await runAuthGate(makeRequestWithPersonalHeader());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('billing_read_only');
    }
    expect(String(mocks.dbQuery.mock.calls[0]?.[0])).toContain('owner_user_id');
  });

  it('blocks a read_only enterprise seat member even when the request carries the personal workspace header', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    // No organization the caller owns; resolved instead through their seat membership.
    mocks.dbQuery.mockResolvedValue([{ organization_id: 'org-member-456' }]);
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    const result = await runAuthGate(makeRequestWithPersonalHeader());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('billing_read_only');
    }
    expect(mocks.readOrganizationCollectionState).toHaveBeenCalledWith(
      expect.anything(),
      'org-member-456',
    );
  });

  it('does not read collection state for a non-enterprise plan tier', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'premium',
    });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(mocks.readOrganizationCollectionState).not.toHaveBeenCalled();
    expect(mocks.dbQuery).not.toHaveBeenCalled();
  });

  it('fails closed when the collection state cannot be verified', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'past_due',
      plan_tier: 'enterprise',
    });
    const failure = new Error('db unavailable');
    mocks.readOrganizationCollectionState.mockRejectedValue(failure);

    await expect(runAuthGate(makeRequest())).rejects.toThrow('db unavailable');
  });

  it('fails closed when the funding organization cannot be verified', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'past_due',
      plan_tier: 'enterprise',
    });
    const failure = new Error('db unavailable');
    mocks.dbQuery.mockRejectedValue(failure);

    await expect(runAuthGate(makeRequest())).rejects.toThrow('db unavailable');
  });

  it('reads the collection state once, inside the entitlement bundle', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(mocks.readOrganizationCollectionState).toHaveBeenCalledTimes(1);
  });

  it('keeps refusing a read-only enterprise owner when a later collection read would fail', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState
      .mockResolvedValueOnce({ readOnly: true })
      .mockRejectedValue(new Error('db unavailable'));

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('billing_read_only');
    }
  });

  it('starts no server turn for a read-only enterprise owner when a later collection read would fail', async () => {
    mocks.assertAccountActive.mockResolvedValue(undefined);
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState
      .mockResolvedValueOnce({ readOnly: true })
      .mockRejectedValue(new Error('db unavailable'));

    await expect(authorizeServerStartedTurn('user-123')).resolves.toBeNull();
  });

  it('refuses a canceled enterprise account as subscription_inactive, not billing_read_only', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'canceled',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: false });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe('subscription_inactive');
    }
  });
});

describe('runAuthGate lapsed paid plans', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.projectSpendRefusal.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-123', boundSurface: 'web' });
    mocks.dbQuery.mockResolvedValue([]);
  });

  it.each(['past_due', 'unpaid'])(
    'serves a %s paid plan as Free with a billing notice instead of refusing',
    async (status) => {
      mocks.getSubscription.mockResolvedValue({
        id: 'subscription-123',
        status,
        plan_tier: 'premium',
      });

      const result = await runAuthGate(makeRequest());

      expect(result.ok).toBe(true);
      expect(result.ok && result.subscription.plan_tier).toBe('free');
      expect(result.ok && result.billingNotice).toEqual({ [BILLING_NOTICE_HEADER]: status });
    },
  );

  it('carries no billing notice for a Free account', async () => {
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'canceled',
      plan_tier: 'free',
    });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(result.ok && result.billingNotice).toBeUndefined();
  });
});

const NO_DELAY_MS = 0;

function flushPendingWork(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, NO_DELAY_MS);
  });
}

describe('runAuthGate first-token cost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.projectSpendRefusal.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-123', boundSurface: 'web' });
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'premium',
    });
  });

  it('reads the subscription alongside the csrf and rate-limit gates', async () => {
    let releaseCsrf: (() => void) | undefined;
    vi.mocked(requireCsrfToken).mockReturnValue(
      new Promise<null>((resolve) => {
        releaseCsrf = () => resolve(null);
      }) as unknown as ReturnType<typeof requireCsrfToken>,
    );

    const pending = runAuthGate(makeRequest());
    await flushPendingWork();

    expect(mocks.getSubscription).toHaveBeenCalledTimes(1);

    releaseCsrf?.();
    await expect(pending).resolves.toMatchObject({ ok: true });
  });

  it('rejects an invalid csrf token even though the subscription read already started', async () => {
    vi.mocked(requireCsrfToken).mockResolvedValue(
      NextResponse.json({ error: 'csrf' }, { status: 403 }),
    );

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    expect(mocks.withRateLimit).toHaveBeenCalledTimes(1);
  });
});

describe('runAuthGate organization seats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.projectSpendRefusal.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'member-1', boundSurface: 'web' });
    mocks.getSubscription.mockResolvedValue(null);
    mocks.getOrCreateAccount.mockResolvedValue('account-1');
  });

  it('meters a seated team member on the organization plan, not as free', async () => {
    mocks.dbQuery.mockResolvedValue([
      {
        organization_id: 'org-1',
        owner_user_id: 'owner-1',
        billing_plan_tier: 'team',
        licensed_seats: 5,
        seat_rank: 2,
        subscription_id: 'sub-owner-1',
        funding_plan_tier: 'team',
        status: 'active',
        current_period_start: '2026-09-01T00:00:00.000Z',
        current_period_end: '2026-10-01T00:00:00.000Z',
        cancel_at_period_end: false,
        stripe_subscription_id: 'sub_stripe_owner',
        stripe_price_id: 'price_team',
        apple_original_transaction_id: null,
        google_purchase_token: null,
      },
    ]);

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(result.ok && result.subscription.plan_tier).toBe('team');
    expect(result.ok && result.subscription.seat_source).toEqual({
      organizationId: 'org-1',
      ownerUserId: 'owner-1',
    });
  });

  it('still falls back to the free website plan when no seat is held', async () => {
    mocks.dbQuery.mockResolvedValue([]);

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(result.ok && result.subscription.seat_source).toBeUndefined();
  });
});

describe('runAuthGate adult eligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user-123', boundSurface: 'web' });
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'active',
      plan_tier: 'premium',
    });
    mocks.dbQuery.mockResolvedValue([]);
    mocks.projectSpendRefusal.mockResolvedValue(null);
  });

  it('admits an account with a current 18 and over decision on record', async () => {
    mocks.adultEligibility.mockResolvedValue('confirmed');

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(mocks.adultEligibility).toHaveBeenCalledWith('user-123');
  });

  it('refuses an account nobody has asked, with the review link and the minimum age', async () => {
    mocks.adultEligibility.mockResolvedValue('unconfirmed');

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    const body = await (result.response as Response).clone().json();
    expect(body.error.code).toBe('age_confirmation_required');
    expect(body.error.type).toBe('invalid_request_error');
    expect(body.minimum_age).toBe(18);
    expect(body.review_url).toBe('http://localhost/login/complete?redirectTo=%2Fchat');
    expect(body.error.review_url).toBe(body.review_url);
    expect(body.error.message).toContain(body.review_url);
  });

  it('refuses an account that declared an age under the minimum', async () => {
    mocks.adultEligibility.mockResolvedValue('ineligible');

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(403);
    const body = await (result.response as Response).clone().json();
    expect(body.error.code).toBe('age_ineligible');
    expect(body.minimum_age).toBe(18);
  });

  it('refuses with 503 when the decision cannot be read, never admitting an account nobody asked', async () => {
    mocks.adultEligibility.mockRejectedValue(new Error('database unavailable'));

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
    const body = await (result.response as Response).clone().json();
    expect(body.error.code).toBe('age_eligibility_unavailable');
    expect(body.error.type).toBe('server_error');
    expect(body.review_url).toBeUndefined();
  });

  it.each([
    ['unconfirmed', 403, 'age_confirmation_required'],
    ['ineligible', 403, 'age_ineligible'],
  ])(
    'refuses an API-key caller whose account is %s, before any project spend is read',
    async (state, status, code) => {
      mocks.adultEligibility.mockResolvedValue(state);
      mocks.getClerkAuthUser.mockResolvedValue({
        userId: 'user-123',
        boundSurface: 'web',
        apiKeyId: 'key-1',
      });

      const result = await runAuthGate(makeRequest());

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.response.status).toBe(status);
      const body = await (result.response as Response).clone().json();
      expect(body.error.code).toBe(code);
      expect(mocks.adultEligibility).toHaveBeenCalledWith('user-123');
      expect(mocks.projectSpendRefusal).not.toHaveBeenCalled();
    },
  );

  it('refuses an API-key caller with 503 when the decision cannot be read', async () => {
    mocks.adultEligibility.mockRejectedValue(new Error('database unavailable'));
    mocks.getClerkAuthUser.mockResolvedValue({
      userId: 'user-123',
      boundSurface: 'web',
      apiKeyId: 'key-1',
    });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
  });

  it('admits an API-key caller whose account has a current 18 and over decision', async () => {
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.getClerkAuthUser.mockResolvedValue({
      userId: 'user-123',
      boundSurface: 'web',
      apiKeyId: 'key-1',
    });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(true);
    expect(mocks.adultEligibility).toHaveBeenCalledWith('user-123');
  });

  it('asks the age question before any billing refusal can answer for the account', async () => {
    mocks.adultEligibility.mockResolvedValue('unconfirmed');
    mocks.getSubscription.mockResolvedValue({
      id: 'subscription-123',
      status: 'past_due',
      plan_tier: 'enterprise',
    });
    mocks.readOrganizationCollectionState.mockResolvedValue({ readOnly: true });

    const result = await runAuthGate(makeRequest());

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const body = await (result.response as Response).clone().json();
    expect(body.error.code).toBe('age_confirmation_required');
  });
});
