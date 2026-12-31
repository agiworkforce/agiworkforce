import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toastMocks = vi.hoisted(() => ({
  loading: vi.fn(() => 'toast'),
  success: vi.fn(),
  message: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: toastMocks }));

import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import { getBillingPlanDisplay } from './plan-display';
import { announcePlanActivation, PLAN_ACTIVATION_WINDOW_MS } from './plan-activation';

const PREMIUM: SubscriptionPlan = {
  tier: 'premium',
  display_name: 'Premium',
  status: 'active',
  current_period_end: null,
  plan_name: 'Premium',
  subscription_source: 'stripe',
};
const label = getBillingPlanDisplay('max').pricing.label;

describe('announcePlanActivation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useBillingStore.setState({ subscription: PREMIUM });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('names the new plan only after the account reports it', async () => {
    let reads = 0;
    vi.spyOn(useBillingStore.getState(), 'refreshUser').mockImplementation(async () => {
      reads += 1;
      if (reads === 3) useBillingStore.setState({ subscription: { ...PREMIUM, tier: 'max' } });
    });

    const announced = announcePlanActivation('max');
    await vi.advanceTimersByTimeAsync(0);
    expect(toastMocks.success).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    await announced;

    expect(toastMocks.success).toHaveBeenCalledWith(`You’re on ${label}.`, { id: 'toast' });
    expect(toastMocks.message).not.toHaveBeenCalled();
  });

  it('says the plan is not there yet when the wait runs out', async () => {
    vi.spyOn(useBillingStore.getState(), 'refreshUser').mockResolvedValue(undefined);

    const announced = announcePlanActivation('max');
    await vi.advanceTimersByTimeAsync(PLAN_ACTIVATION_WINDOW_MS * 2);
    await announced;

    expect(toastMocks.success).not.toHaveBeenCalled();
    expect(toastMocks.message).toHaveBeenCalledWith(
      expect.stringContaining(
        "isn't on your account yet. Don't pay again. Reload in a few minutes, or contact support.",
      ),
      { id: 'toast', duration: Infinity },
    );
  });
});
