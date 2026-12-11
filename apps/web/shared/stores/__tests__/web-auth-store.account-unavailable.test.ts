import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRequestMe } = vi.hoisted(() => ({ mockRequestMe: vi.fn() }));

vi.mock('@shared/services/me-request', () => ({
  requestMe: (...args: unknown[]) => mockRequestMe(...args),
}));

import { useBillingStore } from '../web-auth-store';

const APPEAL = 'Your account has been suspended. You can appeal.';

const ME = {
  id: 'user_1',
  email: null,
  name: 'Person',
  avatar_url: null,
  created_at: null,
  updated_at: 0,
  plan: { tier: 'free', display_name: 'Free', status: 'active', current_period_end: null },
  feature_flags: { advanced_model_access: false },
  routing_preferences: {},
};

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('web auth store account standing', () => {
  beforeEach(() => {
    mockRequestMe.mockReset();
    useBillingStore.getState()._reset();
  });

  it('holds the refusal /api/me answers for a suspended account', async () => {
    mockRequestMe.mockResolvedValue(
      answer(
        {
          error: {
            code: 'ACCOUNT_UNAVAILABLE',
            message: APPEAL,
            details: { reason: 'suspended', recoveryPath: '/appeal' },
          },
        },
        403,
      ),
    );

    await useBillingStore.getState().refreshUser();

    const state = useBillingStore.getState();
    expect(state.accountUnavailable).toEqual({
      reason: 'suspended',
      message: APPEAL,
      recoveryPath: '/appeal',
    });
    expect(state.initialized).toBe(true);
    expect(state.isLoading).toBe(false);
  });

  it('clears the refusal once /api/me answers again after a restore', async () => {
    useBillingStore
      .getState()
      .reportAccountUnavailable({ reason: 'suspended', message: APPEAL, recoveryPath: '/appeal' });
    mockRequestMe.mockResolvedValue(answer(ME));

    await useBillingStore.getState().refreshUser();

    expect(useBillingStore.getState().accountUnavailable).toBeNull();
    expect(useBillingStore.getState().user?.id).toBe('user_1');
  });

  it('treats any other 403 as an error, not a refused account', async () => {
    mockRequestMe.mockResolvedValue(
      answer({ error: { code: 'FORBIDDEN', message: 'Forbidden' } }, 403),
    );

    await useBillingStore.getState().refreshUser();

    expect(useBillingStore.getState().accountUnavailable).toBeNull();
    expect(useBillingStore.getState().error).toBe('/api/me returned 403');
  });

  it('forgets the refusal when the session ends', () => {
    useBillingStore
      .getState()
      .reportAccountUnavailable({ reason: 'suspended', message: APPEAL, recoveryPath: '/appeal' });

    useBillingStore.getState()._reset();

    expect(useBillingStore.getState().accountUnavailable).toBeNull();
  });
});
