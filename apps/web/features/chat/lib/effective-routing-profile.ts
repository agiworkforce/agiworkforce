import {
  isFreeBillingPlanTier,
  normalizeBillingPlanTier,
  type RoutingProfileChoice,
} from '@agiworkforce/types';
import {
  isBillingPolicyReady,
  type BillingPolicyHydrationState,
} from '@shared/stores/billing-policy';

export interface RoutingPlan {
  /** The plan has been read; before that nothing is claimed about it. */
  known: boolean;
  free: boolean;
}

/**
 * The one routing choice a turn honours. Fast, Best and Economy are paid-plan
 * choices that Free has no row for, so the label shows and the request carries
 * Auto until a paid plan is known.
 */
export function effectiveRoutingProfile(
  profile: RoutingProfileChoice,
  plan: RoutingPlan,
): RoutingProfileChoice {
  return plan.known && !plan.free ? profile : 'auto';
}

export function routingPlanOf(
  billing: BillingPolicyHydrationState & {
    subscription: { tier?: string | null } | null;
    unauthenticated?: boolean;
  },
): RoutingPlan {
  const known = isBillingPolicyReady(billing) || billing.unauthenticated === true;
  return {
    known,
    free: isFreeBillingPlanTier(normalizeBillingPlanTier(billing.subscription?.tier)),
  };
}
