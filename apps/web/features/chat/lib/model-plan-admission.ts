import {
  CREDIT_MODEL_TIER,
  evaluateModelEnvironment,
  isFreeBillingPlanTier,
  type EnvironmentAvailability,
  type ModelEnvironment,
} from '@agiworkforce/types';
import { translateUi } from '@agiworkforce/ui/translate';
import { getAllowedAutoModesForTier, isModelAllowedForTier } from '@shared/config/llm';
import { freeQuotaSelection } from '@features/chat/lib/free-quota-selection';
import type { AIModel } from '@shared/stores/model-store';

export type ModelLockKind = 'tier' | 'env' | 'coming_soon';

export interface ModelLock {
  locked: boolean;
  kind: ModelLockKind;
  reason?: string;
  /** Not on the plan, and open because bought credits pay for it. */
  usesCredits?: true;
}

const COMING_SOON_REASON = 'Coming soon, not yet available';

/** The label a plan-locked model row carries in every model chooser. */
export const planLockRowLabel = (planLabel: string): string =>
  translateUi('chat', 'composer.box.planAndAbove', '{{plan}} and above', { plan: planLabel });

export function environmentAvailability(_environment: ModelEnvironment): EnvironmentAvailability {
  return { configured: false };
}

function isModelSelectableForTier(model: AIModel, tier: string | null): boolean {
  if (tier === null) return true;
  if (model.providerKey === 'managed_cloud') {
    return getAllowedAutoModesForTier(tier).includes(model.id);
  }
  return isModelAllowedForTier(model.id, tier);
}

export function modelLock(
  model: AIModel,
  tier: string | null,
  promotedModelId: string | null = null,
  creditsPay = false,
): ModelLock {
  if (freeQuotaSelection(model.id)) return { locked: false, kind: 'tier' };
  if (promotedModelId !== null && model.id === promotedModelId) {
    return { locked: false, kind: 'tier' };
  }
  if (model.availability && model.availability !== 'live') {
    return { locked: true, kind: 'coming_soon', reason: COMING_SOON_REASON };
  }
  // Credits open a model a person picks. Auto on Free stays on Free's models.
  const usesCredits =
    creditsPay &&
    isFreeBillingPlanTier(tier) &&
    model.providerKey !== 'managed_cloud' &&
    !isModelSelectableForTier(model, tier) &&
    isModelSelectableForTier(model, CREDIT_MODEL_TIER);
  if (!usesCredits && !isModelSelectableForTier(model, tier)) return { locked: true, kind: 'tier' };
  const environment = evaluateModelEnvironment(
    model.requiresEnvironment,
    model.requiresEnvironment ? environmentAvailability(model.requiresEnvironment) : undefined,
  );
  if (!environment.selectable) return { locked: true, kind: 'env', reason: environment.reason };
  return { locked: false, kind: 'tier', ...(usesCredits ? { usesCredits: true as const } : {}) };
}
