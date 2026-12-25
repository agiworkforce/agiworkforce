'use client';

import { canUseBillingPlanCapability, normalizeBillingPlanTier } from '@agiworkforce/types';
import { useCapability, useCapabilityDecision } from '@agiworkforce/unified-chat';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';

/** Whether this account's turns may run as a task now. */
export function useAgiWorkAccess(isFreeTrial = false): boolean {
  const subscriptionTier = useBillingStore((s) => normalizeBillingPlanTier(s.subscription?.tier));
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const capability = useCapability('canUseAgiWork');
  const decision = useCapabilityDecision('canUseAgiWork');
  return (
    billingPolicyReady &&
    !isFreeTrial &&
    capability &&
    (decision !== null || canUseBillingPlanCapability(subscriptionTier, 'agi_work'))
  );
}
