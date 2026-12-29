import { toast } from 'sonner';
import type { SelfServePaidPlanTier } from '@agiworkforce/types';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import { getBillingPlanDisplay } from './plan-display';

export const PLAN_ACTIVATION_POLL_MS = 2_000;
export const PLAN_ACTIVATION_WINDOW_MS = 30_000;

export function accountHoldsPlan(
  subscription: Pick<SubscriptionPlan, 'tier' | 'status'> | null,
  plan: SelfServePaidPlanTier,
): boolean {
  return (
    subscription?.tier === plan &&
    (subscription.status === 'active' || subscription.status === 'trialing')
  );
}

/**
 * Stripe takes the payment before its webhook moves the account, so a paid plan
 * counts as held only once /api/me reports it. False when the wait ran out.
 */
export async function waitForPlan(
  plan: SelfServePaidPlanTier,
  signal?: AbortSignal,
): Promise<boolean> {
  const startedAt = Date.now();
  for (;;) {
    await useBillingStore.getState().refreshUser();
    if (signal?.aborted) return false;
    if (accountHoldsPlan(useBillingStore.getState().subscription, plan)) return true;
    if (Date.now() - startedAt >= PLAN_ACTIVATION_WINDOW_MS) return false;
    await new Promise((resolve) => setTimeout(resolve, PLAN_ACTIVATION_POLL_MS));
    if (signal?.aborted) return false;
  }
}

export async function announcePlanActivation(plan: SelfServePaidPlanTier): Promise<void> {
  const label = getBillingPlanDisplay(plan).pricing.label;
  const id = toast.loading(`Your upgrade went through. Adding ${label} to your account…`);
  if (await waitForPlan(plan)) {
    toast.success(`You’re on ${label}.`, { id });
    return;
  }
  toast.message(
    `Your upgrade went through, but ${label} is not on your account yet. Do not pay again. Reload this page in a few minutes, and contact support if it is still missing.`,
    { id, duration: Infinity },
  );
}
