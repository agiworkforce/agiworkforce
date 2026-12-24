'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  getModelMetadataById,
  isFlagshipPickerModel,
  isModelNew,
  resolveCloudCodeAgentModel,
} from '@agiworkforce/types';
import { useChatModelStore } from '@agiworkforce/unified-chat';
import {
  buildModelPickerShortList,
  resolvePlanLockLabel,
} from '@agiworkforce/unified-chat/model-picker';
import {
  AVAILABLE_MODELS,
  findSelectableModel,
  useModelStore,
  type AIModel,
} from '@shared/stores/model-store';
import { getBestAutoModeForTier, isAutoModeModelId } from '@shared/config/llm';
import { selectWithoutPicking } from '@features/chat/lib/last-picked-model';
import {
  modelLock,
  planLockRowLabel,
  type ModelLock,
} from '@features/chat/lib/model-plan-admission';
import { applyRoutingChoice } from '@features/chat/lib/routing-choice';
import { useModelFavourites } from '@features/chat/lib/use-model-favourites';
import { useModelPlanAdmission } from '@features/chat/lib/use-model-plan-admission';
import { ACCOUNT_MAKER, CODE_MODELS_COPY, type CodeModelRow } from '../code-models';
import { LOCAL_MODEL_NOT_OFFERED_HEADING, LOCAL_MODEL_UPGRADE_HEADING } from '../local-code';
import { CodeModelPanel } from './CodeModelPanel';

const NEW_BADGE = 'New';
const HIGHER_USAGE_BADGE = 'Higher usage';
const LEAVING_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
const NO_REASONING_CONTROL = { note: CODE_MODELS_COPY.cloudReasoning };

const subscribeToHydration = () => () => undefined;

function leavingBadge(model: AIModel): string | null {
  const retiresAt = model.deprecationDate ? Date.parse(model.deprecationDate) : Number.NaN;
  const days = (retiresAt - Date.now()) / DAY_MS;
  if (Number.isNaN(days) || days <= 0 || days > LEAVING_WINDOW_DAYS) return null;
  return `Leaving ${new Date(retiresAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function blockedBy(model: AIModel, lock: ModelLock): CodeModelRow['blocked'] {
  if (lock.locked && lock.kind === 'tier') {
    const plan = resolvePlanLockLabel(model.id);
    return {
      reason: plan ? planLockRowLabel(plan) : LOCAL_MODEL_UPGRADE_HEADING,
      offer: { kind: 'upgrade' },
    };
  }
  if (lock.locked) return { reason: lock.reason ?? LOCAL_MODEL_NOT_OFFERED_HEADING, offer: null };
  if (getModelMetadataById(model.id)?.capabilities.tools !== true) {
    return { reason: LOCAL_MODEL_NOT_OFFERED_HEADING, offer: null };
  }
  return undefined;
}

export interface CloudModelChipProps {
  disabled?: boolean;
}

/** The model a cloud session's next turn runs on. */
export function CloudModelChip({ disabled = false }: CloudModelChipProps) {
  const storedModelId = useModelStore((state) => state.selectedModelId);
  const setSelectedModelId = useModelStore((state) => state.setSelectedModelId);
  const recordRecentModel = useChatModelStore((state) => state.recordRecentModel);
  const { tier, knownTier, billingPolicyReady, promotionReady, promotedModelId } =
    useModelPlanAdmission();
  const { favouriteModelIds, toggleFavourite } = useModelFavourites();
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const selectedId = hydrated ? storedModelId : useModelStore.getInitialState().selectedModelId;
  const selected = findSelectableModel(selectedId);

  useEffect(() => {
    if (!billingPolicyReady || !promotionReady || !selected) return;
    if (modelLock(selected, tier, promotedModelId).locked) {
      selectWithoutPicking(() => setSelectedModelId(getBestAutoModeForTier(tier)));
    }
  }, [billingPolicyReady, promotedModelId, promotionReady, selected, setSelectedModelId, tier]);

  const rows = useMemo(
    () =>
      AVAILABLE_MODELS.map((model): CodeModelRow => {
        const auto = isAutoModeModelId(model.id);
        const codingModel = auto
          ? getModelMetadataById(resolveCloudCodeAgentModel(model.id, tier))?.name
          : undefined;
        const blocked = auto
          ? undefined
          : blockedBy(model, modelLock(model, knownTier, promotedModelId));
        const badges = [
          leavingBadge(model),
          isModelNew(model.id, new Date()) ? NEW_BADGE : null,
          !auto && !blocked && isFlagshipPickerModel(model.id) ? HIGHER_USAGE_BADGE : null,
        ].filter((badge): badge is string => badge !== null);
        return {
          key: model.id,
          modelId: model.id,
          label: model.name,
          maker: model.providerKey,
          makerLabel: model.provider,
          route: 'managed',
          ...(codingModel ? { hint: CODE_MODELS_COPY.autoCodingModel(codingModel) } : {}),
          ...(badges.length > 0 ? { badge: badges.join(' · ') } : {}),
          ...(blocked ? { blocked } : {}),
        };
      }),
    [knownTier, promotedModelId, tier],
  );

  const suggested = useMemo(
    () =>
      new Set(
        buildModelPickerShortList({
          models: AVAILABLE_MODELS.map((model) => ({
            id: model.id,
            displayName: model.name,
            providerKey: model.providerKey,
            guidance: model.description,
          })),
          planTier: knownTier,
          favouriteModelIds: [],
          conversationModelId: null,
          selectedModelId: selectedId,
          admitsModel: (modelId) => {
            const model = findSelectableModel(modelId);
            return model ? !modelLock(model, knownTier, promotedModelId).locked : false;
          },
          autoGuidance: '',
          autoContinuityGuidance: () => '',
        }).recommended.map((row) => row.id),
      ),
    [knownTier, promotedModelId, selectedId],
  );

  return (
    <CodeModelPanel
      rows={rows}
      selectedId={selectedId}
      current={{
        label: selected?.name ?? selectedId,
        maker: selected?.providerKey ?? ACCOUNT_MAKER,
      }}
      suggested={suggested}
      favourites={favouriteModelIds}
      onToggleFavourite={toggleFavourite}
      onSelect={(modelId) => {
        recordRecentModel(modelId);
        setSelectedModelId(modelId);
        if (isAutoModeModelId(modelId)) applyRoutingChoice('auto');
      }}
      reasoning={NO_REASONING_CONTROL}
      disabled={disabled}
    />
  );
}
