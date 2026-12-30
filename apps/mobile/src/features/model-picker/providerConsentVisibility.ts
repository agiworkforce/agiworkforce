import { isProviderRoutingAllowed } from '@agiworkforce/compliance';
import { getModelMetadataById } from '@agiworkforce/types';
import { mmkvRoutingConsentLedger } from '@/services/complianceLedger';
import { showToast } from '@/src/shared/components/Toast';
import { useTierStore } from '@/src/features/billing/store';
import { getDefaultCloudModelIdForTier } from './service';
import { useModelStore } from './store';

export const TURNED_OFF_MODEL_FALLBACK_NOTICE =
  'That model’s provider is turned off, so chats now use the default model.';

/** A cloud model whose provider the person has turned off in Privacy. */
export function isModelProviderTurnedOff(modelId: string): boolean {
  const metadata = getModelMetadataById(modelId);
  return Boolean(
    metadata && !isProviderRoutingAllowed(metadata.provider, mmkvRoutingConsentLedger),
  );
}

/** The picker never lists a model whose provider is turned off; Privacy turns it back on. */
export function withoutTurnedOffProviders<T extends { id: string; surface: string }>(
  models: readonly T[],
): T[] {
  return models.filter((model) => model.surface === 'local' || !isModelProviderTurnedOff(model.id));
}

/**
 * Moves the selection to the plan's default when its provider was just turned
 * off, and says so. Returns whether it moved.
 */
export function fallBackFromTurnedOffProvider(): boolean {
  const { selectedModel, setModel } = useModelStore.getState();
  const planDefault = getDefaultCloudModelIdForTier(useTierStore.getState().tier);
  if (!planDefault || !isModelProviderTurnedOff(selectedModel)) return false;
  setModel(planDefault);
  showToast(TURNED_OFF_MODEL_FALLBACK_NOTICE);
  return true;
}
