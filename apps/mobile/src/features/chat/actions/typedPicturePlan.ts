import { ensureCloudEntitlementsReadyForRequest, useTierStore } from '@/src/features/billing/store';
import { isPlanKnown } from '@/src/features/model-picker/planLoad';

export interface LoadedPlan {
  subscriptionTier: string;
  grantedCapabilities: readonly string[];
}

/**
 * Null when the plan could not be loaded: the caller must not guess a tier, so it
 * sends with `planNotLoaded` and the send store refuses as it does for Auto.
 */
export async function planForTypedPictureRequest(): Promise<LoadedPlan | null> {
  try {
    await ensureCloudEntitlementsReadyForRequest();
  } catch {
    return null;
  }
  const state = useTierStore.getState();
  if (!isPlanKnown(state)) return null;
  return { subscriptionTier: state.tier, grantedCapabilities: state.grantedCapabilities };
}
