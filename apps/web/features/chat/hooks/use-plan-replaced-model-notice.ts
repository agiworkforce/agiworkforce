'use client';

import { useCallback, useState } from 'react';
import { isAutoModeModelId, isFreeBillingPlanTier } from '@agiworkforce/types';
import { isModelOnPlan, useKnownPlanTier } from '@features/chat/lib/default-model-preference';
import { freeQuotaSelection } from '@features/chat/lib/free-quota-selection';
import { getLastPickedModelId } from '@features/chat/lib/last-picked-model';
import { useFreeModelPromotion } from '@features/chat/hooks/use-free-model-promotion';
import {
  findSelectableModel,
  useModelStore,
  type ModelSubstitution,
} from '@shared/stores/model-store';

export interface PlanReplacedModelNotice {
  notice: ModelSubstitution | null;
  dismiss: () => void;
}

/**
 * Says so when the plan check put another model in place of the one this chat
 * would use: an open chat's own model, or the person's last pick in a new chat.
 * Silent while the plan is unknown, so a guess about the plan never reads as a fact.
 */
export function usePlanReplacedModelNotice(
  conversationId: string | null,
  conversationModelId: string | null | undefined,
  suppressed: boolean,
): PlanReplacedModelNotice {
  const tier = useKnownPlanTier();
  const { promotion } = useFreeModelPromotion(tier !== null && isFreeBillingPlanTier(tier));
  const selectedModelId = useModelStore((state) => state.selectedModelId);
  // Read on each render: a pick changes the selected model, which re-renders this hook.
  const pickedModelId = conversationId === null ? getLastPickedModelId() : null;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  const intended = findSelectableModel(
    conversationId !== null ? conversationModelId : pickedModelId,
  );
  const key = intended ? `${intended.id}>${selectedModelId}` : null;
  const dismiss = useCallback(() => setDismissedKey(key), [key]);

  if (suppressed || tier === null || !intended || intended.id === selectedModelId) {
    return { notice: null, dismiss };
  }
  const onPlan =
    isAutoModeModelId(intended.id) ||
    freeQuotaSelection(intended.id) !== null ||
    intended.id === promotion?.modelId ||
    isModelOnPlan(intended, tier);
  if (onPlan || dismissedKey === key) return { notice: null, dismiss };

  const resolvedName = findSelectableModel(selectedModelId)?.name ?? selectedModelId;
  return {
    notice: {
      requestedId: intended.id,
      resolvedId: selectedModelId,
      text: `${intended.name} is not available on your plan, so this chat uses ${resolvedName}.`,
      successorId: null,
      successorName: null,
    },
    dismiss,
  };
}
