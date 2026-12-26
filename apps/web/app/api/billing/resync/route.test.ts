import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type ResyncModule = typeof import('@/lib/support/actions/resync-subscription');
type FaultModule = typeof import('@/lib/services/billing-fault-alert');

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  resync: vi.fn(),
  raiseBillingFault: vi.fn(),
  serviceDb: { name: 'service' },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getStripeWebhookDb: () => mocks.serviceDb,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/support/actions/resync-subscription', async (importOriginal) => ({
  ...(await importOriginal<ResyncModule>()),
  resyncSubscriptionFromStripe: mocks.resync,
}));
vi.mock('@/lib/services/billing-fault-alert', async (importOriginal) => ({
  ...(await importOriginal<FaultModule>()),
  raiseBillingFault: mocks.raiseBillingFault,
}));

import { POST } from './route';
import { createError } from '@/lib/errors';

const USER_ID = 'user_buyer';

function post(body: unknown = {}) {
  return new NextRequest('https://agiworkforce.com/api/billing/resync', {
    method: 'POST',
    headers: { 'Idempotency-Key': crypto.randomUUID(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserScopedDb.mockResolvedValue({ db: {}, userId: USER_ID, organizationId: null });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.raiseBillingFault.mockResolvedValue(undefined);
  mocks.resync.mockResolvedValue({
    kind: 'applied',
    planBefore: 'free',
    planAfter: 'premium',
    facts: [],
    message: 'Your plan is active.',
  });
});

describe('POST /api/billing/resync', () => {
  it('applies the paid plan of the signed-in account', async () => {
    const response = await POST(post());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      kind: 'applied',
      code: null,
      message: 'Your plan is active.',
    });
    expect(mocks.resync).toHaveBeenCalledWith(mocks.serviceDb, {
      userId: USER_ID,
      source: 'billing_page',
    });
    expect(mocks.raiseBillingFault).not.toHaveBeenCalled();
  });

  it('acts on the session’s account whatever the request names', async () => {
    await POST(post({ userId: 'user_victim', subscriptionId: 'sub_victim' }));
    expect(mocks.resync).toHaveBeenCalledOnce();
    expect(mocks.resync.mock.calls[0]?.[1]).toEqual({ userId: USER_ID, source: 'billing_page' });
  });

  it('refuses a caller with no session, a bad CSRF token or too many tries', async () => {
    mocks.getUserScopedDb.mockRejectedValueOnce(createError.unauthorized());
    expect((await POST(post())).status).toBe(401);

    mocks.requireCsrfToken.mockResolvedValueOnce(NextResponse.json({}, { status: 403 }));
    expect((await POST(post())).status).toBe(403);

    mocks.withRateLimit.mockResolvedValueOnce(NextResponse.json({}, { status: 429 }));
    expect((await POST(post())).status).toBe(429);

    expect(mocks.resync).not.toHaveBeenCalled();
  });

  it('answers why nothing was applied, without alerting when nothing was paid', async () => {
    mocks.resync.mockResolvedValue({
      kind: 'refused',
      code: 'nothing_paid',
      message: 'Stripe shows no completed payment.',
      detail: { plan_now: 'Free' },
    });
    const response = await POST(post());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      kind: 'refused',
      code: 'nothing_paid',
      message: 'Stripe shows no completed payment.',
    });
    expect(mocks.raiseBillingFault).not.toHaveBeenCalled();
  });

  it('tells a person when a paid subscription was found and not applied', async () => {
    mocks.resync.mockResolvedValue({
      kind: 'refused',
      code: 'apply_failed',
      message: 'A person will finish it.',
      detail: {},
      subscriptionId: 'sub_stuck',
    });
    const response = await POST(post());
    await expect(response.json()).resolves.not.toHaveProperty('subscriptionId');
    expect(mocks.raiseBillingFault).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'paid-plan-not-applied:sub_stuck' }),
    );
  });

  it('does not alert while the bank is still processing the payment', async () => {
    mocks.resync.mockResolvedValue({
      kind: 'refused',
      code: 'payment_processing',
      message: 'Still processing.',
      detail: {},
      subscriptionId: 'sub_pending',
    });
    await POST(post());
    expect(mocks.raiseBillingFault).not.toHaveBeenCalled();
  });

  it('says billing is unavailable rather than that nothing was paid', async () => {
    mocks.resync.mockResolvedValueOnce({
      kind: 'refused',
      code: 'billing_unavailable',
      message: 'Billing is unavailable right now.',
      detail: {},
    });
    expect((await POST(post())).status).toBe(503);

    mocks.resync.mockRejectedValueOnce(new Error('stripe unreachable: sk_secret'));
    const response = await POST(post());
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain('sk_secret');
  });
});
