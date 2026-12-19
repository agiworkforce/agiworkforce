import { beforeEach, describe, expect, it } from 'vitest';
import { isPaidCloudPlan, useAuthStore } from '../auth';

describe('desktop cloud plan entitlements', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  it.each(['local-only', 'byok', 'free'] as const)(
    'keeps the non-paid %s plan outside paid cloud entitlements',
    (plan) => {
      expect(isPaidCloudPlan(plan)).toBe(false);

      useAuthStore.getState().setPlan(plan);

      expect(useAuthStore.getState().isPaid).toBe(false);
    },
  );

  it.each(['basic', 'premium', 'max', 'ultra', 'team', 'enterprise'] as const)(
    'recognizes the shared paid %s plan',
    (plan) => {
      expect(isPaidCloudPlan(plan)).toBe(true);

      useAuthStore.getState().setPlan(plan);

      expect(useAuthStore.getState().isPaid).toBe(true);
    },
  );

  it('derives Ultra and Team account updates from the same shared rule', () => {
    useAuthStore.getState().setAccount({ plan: 'ultra' });
    expect(useAuthStore.getState().isPaid).toBe(true);

    useAuthStore.getState().setAccount({ plan: 'team' });
    expect(useAuthStore.getState().isPaid).toBe(true);
  });
});
