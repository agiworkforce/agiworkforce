import type { BillingPlanTier } from '@agiworkforce/types';
import {
  normalizePlan,
  normalizeStatus,
  type BillingStatus,
  type PlanTier,
} from '../components/Billing/types';

export interface HeldPlan {
  plan: PlanTier;
  status: BillingStatus;
}

interface AccountPlan {
  tier: BillingPlanTier | string;
  billing_tier?: BillingPlanTier | string;
  status: string;
}

/**
 * The plan the account holds, from the usage summary or, when that could not be
 * read, from the account itself. Null means unknown, which is never Free.
 */
export function heldPlanOf(
  billing: HeldPlan | null | undefined,
  account: AccountPlan | null,
): HeldPlan | null {
  if (billing) return { plan: billing.plan, status: billing.status };
  if (!account) return null;
  return {
    plan: normalizePlan(account.billing_tier ?? account.tier),
    status: normalizeStatus(account.status),
  };
}
