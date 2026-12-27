import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestMe = vi.hoisted(() => vi.fn());
vi.mock('@shared/services/me-request', () => ({ requestMe }));

import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useAccountReadRetry } from './use-account-read-retry';

const unavailable = () => new Response('{}', { status: 503 });
const account = () =>
  new Response(
    JSON.stringify({
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      avatar_url: null,
      created_at: null,
      updated_at: 0,
      plan: {
        tier: 'premium',
        display_name: 'Premium',
        status: 'active',
        current_period_end: null,
      },
      feature_flags: { advanced_model_access: true },
      routing_preferences: {},
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

describe('useAccountReadRetry', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    useAuthStore.getState().reset();
    useBillingStore.getState()._reset();
    requestMe.mockReset().mockImplementation(async () => unavailable());
    await useBillingStore.getState().refreshUser();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the account again by itself, so the plan and the person come back', async () => {
    renderHook(() => useAccountReadRetry());
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(useBillingStore.getState().user).toBeNull();

    requestMe.mockImplementation(async () => account());
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(useBillingStore.getState().subscription?.tier).toBe('premium');
    expect(useAuthStore.getState().user?.id).toBe('user-1');

    const answered = requestMe.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(requestMe.mock.calls.length).toBe(answered);
  });

  it('keeps the page still while it repeats a session check that failed', async () => {
    document.cookie = '__client_uat=9999999999';
    try {
      await useAuthStore.getState().fetchUser();
      expect(useAuthStore.getState().unconfirmedSession).not.toBeNull();
      const loading: boolean[] = [];
      const unsubscribe = useAuthStore.subscribe((state) => loading.push(state.isLoading));
      const asked = requestMe.mock.calls.length;
      renderHook(() => useAccountReadRetry());
      await act(() => vi.advanceTimersByTimeAsync(40_000));
      unsubscribe();
      expect(requestMe.mock.calls.length).toBeGreaterThan(asked);
      expect(loading).not.toContain(true);
    } finally {
      document.cookie = '__client_uat=; Max-Age=0';
    }
  });

  it('asks at once when the connection comes back', async () => {
    renderHook(() => useAccountReadRetry());
    requestMe.mockImplementation(async () => account());
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(useBillingStore.getState().user?.id).toBe('user-1');
  });

  it('stops asking a server that stays down', async () => {
    const refreshUser = vi.spyOn(useBillingStore.getState(), 'refreshUser');
    renderHook(() => useAccountReadRetry());
    await act(() => vi.advanceTimersByTimeAsync(3_600_000));
    expect(refreshUser).toHaveBeenCalledTimes(10);
  });
});
