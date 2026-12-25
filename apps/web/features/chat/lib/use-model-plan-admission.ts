'use client';

import {
  isFreeBillingPlanTier,
  normalizeBillingPlanTier,
  type BillingPlanTier,
} from '@agiworkforce/types';
import type { FreeModelPromotionOffer } from '@agiworkforce/cloud-contracts';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { useFreeModelPromotion } from '@features/chat/hooks/use-free-model-promotion';
import type { AIModel } from '@shared/stores/model-store';
import { modelLock, type ModelLock } from './model-plan-admission';

export interface ModelPlanAdmission {
  tier: BillingPlanTier;
  /** Null until the plan is known, so a guess is never shown as a plan lock. */
  knownTier: BillingPlanTier | null;
  billingPolicyReady: boolean;
  freePlan: boolean;
  promotionReady: boolean;
  promotion: FreeModelPromotionOffer | null;
  promotedModelId: string | null;
  /** Bought credits pay in chat for models Free does not include. AGI Code never reads this. */
  creditsPay: boolean;
  lockFor: (model: AIModel) => ModelLock;
}

/**
 * The plan locks every model chooser applies: the composer picker and the
 * command palette read this one hook, so a model locked in one is locked in
 * the other.
 */
export function useModelPlanAdmission(): ModelPlanAdmission {
  const subscription = useBillingStore((s) => s.subscription);
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const billingUnauthenticated = useBillingStore((s) => s.unauthenticated === true);
  const creditsPay = useBillingStore((s) => s.creditsPay);
  const tier = normalizeBillingPlanTier(subscription?.tier);
  // Free is the right answer for a signed-out visitor and for a resolved Free
  // subscription; it is a guess in every other state, and a chooser would turn
  // a guess into a "requires upgrade" claim against paying subscribers.
  const knownTier = billingPolicyReady || billingUnauthenticated ? tier : null;
  const freePlan = isFreeBillingPlanTier(knownTier);
  const { ready: promotionReady, promotion } = useFreeModelPromotion(freePlan);
  const promotedModelId = promotion?.modelId ?? null;
  return {
    tier,
    knownTier,
    billingPolicyReady,
    freePlan,
    promotionReady,
    promotion,
    promotedModelId,
    creditsPay,
    lockFor: (model) => modelLock(model, knownTier, promotedModelId, creditsPay),
  };
}
