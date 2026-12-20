import { describe, expect, it, vi } from 'vitest';
import { getBillingPlanPricing } from '@agiworkforce/types';
import { isBillingPolicyReady } from '../billing-policy';

const session = vi.hoisted(() => ({
  signedIn: true,
  tokenUsable: false,
  onChange: null as null | (() => void),
  requestMe: vi.fn(),
}));

type ClerkSessionModule = typeof import('@/lib/clerk-session');

vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  hasClerkSessionCookie: () => session.signedIn,
  hasUsableClerkSessionToken: () => session.tokenUsable,
  subscribeToClerkSessionChange: (callback: () => void) => {
    session.onChange = callback;
    return () => undefined;
  },
}));
vi.mock('@shared/services/me-request', () => ({
  requestMe: (...args: unknown[]) => session.requestMe(...args),
}));

const PAID_TIER = 'ultra';

function meResponse(): Response {
  return new Response(
    JSON.stringify({
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      avatar_url: null,
      created_at: null,
      updated_at: 0,
      plan: {
        tier: PAID_TIER,
        effective_tier: PAID_TIER,
        display_name: getBillingPlanPricing(PAID_TIER).label,
        status: 'active',
        current_period_end: null,
      },
      feature_flags: { advanced_model_access: true },
      routing_preferences: {},
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('the plan a signed-in browser reports on a cold load before its session token is usable', () => {
  it('is unknown until the account answers, never Free by default, then the account plan', async () => {
    let answer: (response: Response) => void = () => undefined;
    session.requestMe.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    const { useBillingStore } = await import('../web-auth-store');

    expect(session.requestMe).toHaveBeenCalledTimes(1);
    expect(isBillingPolicyReady(useBillingStore.getState())).toBe(false);
    expect(useBillingStore.getState().subscription).toBeNull();

    session.tokenUsable = true;
    session.onChange?.();
    expect(session.requestMe).toHaveBeenCalledTimes(1);

    answer(meResponse());

    await vi.waitFor(() => expect(isBillingPolicyReady(useBillingStore.getState())).toBe(true));
    expect(useBillingStore.getState().subscription?.tier).toBe(PAID_TIER);
  });
});
