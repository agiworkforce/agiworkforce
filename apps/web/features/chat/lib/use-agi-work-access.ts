'use client';

import { canUseBillingPlanCapability, normalizeBillingPlanTier } from '@agiworkforce/types';
import { useCapability, useCapabilityDecision } from '@agiworkforce/unified-chat';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { agiWorkNeedsPlan } from './agiwork-access';

export interface AgiWorkAccess {
  /** The account may run a turn as Work now. */
  canUse: boolean;
  /** Work is shown locked, and choosing it asks for the lowest plan that has it. */
  needsUpgrade: boolean;
}

/**
 * Whether this account may start Work: the composer's Work row and the command
 * palette's New Work action read this one hook, so neither offers what the
 * other locks.
 */
export function useAgiWorkAccess(isFreeTrial = false): AgiWorkAccess {
  const subscriptionTier = useBillingStore((s) => normalizeBillingPlanTier(s.subscription?.tier));
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const capability = useCapability('canUseAgiWork');
  const decision = useCapabilityDecision('canUseAgiWork');
  const canUse =
    billingPolicyReady &&
    !isFreeTrial &&
    capability &&
    (decision !== null || canUseBillingPlanCapability(subscriptionTier, 'agi_work'));
  const needsUpgrade = agiWorkNeedsPlan({
    policyReady: billingPolicyReady,
    granted: canUse,
    tier: isFreeTrial ? normalizeBillingPlanTier(null) : subscriptionTier,
  });
  return { canUse, needsUpgrade };
}
