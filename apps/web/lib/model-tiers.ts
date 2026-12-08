import 'server-only';

import {
  canAccessModelForSubscriptionTier,
  isAutoModeModelId,
  normalizeSubscriptionAccessTier,
} from '@agiworkforce/types';

export function canAccessModel(model: string, subscriptionTier: string): boolean {
  if (isAutoModeModelId(model)) {
    return normalizeSubscriptionAccessTier(subscriptionTier) !== 'free';
  }

  return canAccessModelForSubscriptionTier(model, subscriptionTier);
}

/**
 * A selection the plan includes, or Auto in its place. Aliases pass through:
 * Auto is not a model the plan has to include, and each plan's Auto resolves
 * within that plan.
 */
export function modelSelectionOnPlan(selection: string, subscriptionTier: string): string {
  if (isAutoModeModelId(selection) || canAccessModel(selection, subscriptionTier)) {
    return selection;
  }
  return 'auto';
}
