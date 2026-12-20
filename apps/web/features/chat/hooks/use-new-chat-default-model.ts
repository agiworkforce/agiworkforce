'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  getDefaultAutoRoutingProfile,
  isFreeBillingPlanTier,
  type RoutingProfileChoice,
} from '@agiworkforce/types';
import {
  isModelOnPlan,
  useDefaultModelPreference,
  useKnownPlanTier,
} from '@features/chat/lib/default-model-preference';
import { useFreeModelPromotion } from '@features/chat/hooks/use-free-model-promotion';
import {
  getLastPick,
  getLastPickAccount,
  selectWithoutPicking,
  subscribeToLastPickAccount,
} from '@features/chat/lib/last-picked-model';
import { findSelectableModel, useModelStore } from '@shared/stores/model-store';

export interface NewChatModelInputs {
  lastPickedModelId: string | null;
  promotionModelId: string | null;
  savedDefaultModelId: string | null;
  tier: string | null;
}

function admitted(
  modelId: string | null,
  tier: string | null,
  promotionModelId: string | null,
): string | null {
  if (!modelId) return null;
  const model = findSelectableModel(modelId);
  if (!model) return null;
  return tier === null || isModelOnPlan(model, tier, promotionModelId) ? model.id : null;
}

/**
 * The one answer to "what does a new chat open on", which is also what its
 * composer label shows and what its first send uses: the model the person last
 * chose, else a running promotion, else the default they saved in settings,
 * else Auto. A persisted selection that only reflects a chat they once opened
 * is not an input.
 */
export function resolveNewChatModelId(inputs: NewChatModelInputs): string {
  const { lastPickedModelId, promotionModelId, savedDefaultModelId, tier } = inputs;
  return (
    admitted(lastPickedModelId, tier, promotionModelId) ??
    admitted(promotionModelId, tier, promotionModelId) ??
    (tier === null ? null : admitted(savedDefaultModelId, tier, promotionModelId)) ??
    getDefaultAutoRoutingProfile().id
  );
}

interface NewChatDefaultModelOptions {
  /** A project that names its own default model decides the model of its new chats. */
  projectOwnsModel?: boolean;
}

export function useNewChatDefaultModel(
  conversationId: string | null,
  { projectOwnsModel = false }: NewChatDefaultModelOptions = {},
): void {
  const { modelId: savedDefaultModelId } = useDefaultModelPreference();
  const tier = useKnownPlanTier();
  const { promotion } = useFreeModelPromotion(tier !== null && isFreeBillingPlanTier(tier));
  const setSelectedModelId = useModelStore((state) => state.setSelectedModelId);
  const setRoutingProfile = useModelStore((state) => state.setRoutingProfile);
  // The account cleanup forgets the pick after its storage step; the model is applied again then.
  const pickAccount = useSyncExternalStore(
    subscribeToLastPickAccount,
    getLastPickAccount,
    getLastPickAccount,
  );
  const choiceWhenApplied = useRef<{ account: number; key: string } | undefined>(undefined);
  const promotionModelId = promotion?.modelId ?? null;

  useEffect(() => {
    if (conversationId !== null) {
      choiceWhenApplied.current = undefined;
      return;
    }
    if (projectOwnsModel) {
      // The project names the model; the routing choice is still the person's.
      choiceWhenApplied.current = undefined;
      const projectProfile: RoutingProfileChoice = getLastPick()?.routingProfile ?? 'auto';
      if (useModelStore.getState().routingProfile !== projectProfile) {
        selectWithoutPicking(() => setRoutingProfile(projectProfile));
      }
      return;
    }
    const lastPick = getLastPick();
    const choiceKey = lastPick ? `${lastPick.modelId}|${lastPick.routingProfile}` : '';
    // The person chose something in this chat since the model was set here, under this account.
    const applied = choiceWhenApplied.current;
    if (applied?.account === pickAccount && applied.key !== choiceKey) return;
    choiceWhenApplied.current = { account: pickAccount, key: choiceKey };
    const target = resolveNewChatModelId({
      lastPickedModelId: lastPick?.modelId ?? null,
      promotionModelId,
      savedDefaultModelId,
      tier,
    });
    const profile: RoutingProfileChoice = lastPick?.routingProfile ?? 'auto';
    const store = useModelStore.getState();
    if (store.selectedModelId !== target || store.routingProfile !== profile) {
      selectWithoutPicking(() => {
        setSelectedModelId(target);
        setRoutingProfile(profile);
      });
    }
  }, [
    conversationId,
    pickAccount,
    projectOwnsModel,
    promotionModelId,
    savedDefaultModelId,
    setRoutingProfile,
    setSelectedModelId,
    tier,
  ]);
}

/**
 * Surfaces that show the model picker but start a chat elsewhere (a project's
 * new-chat box, the Code page) show the routing choice a new chat would start
 * with, not the one the chat opened last left behind.
 */
export function useDefaultRoutingProfile(): void {
  const setRoutingProfile = useModelStore((state) => state.setRoutingProfile);
  useEffect(() => {
    const profile: RoutingProfileChoice = getLastPick()?.routingProfile ?? 'auto';
    if (useModelStore.getState().routingProfile !== profile) {
      selectWithoutPicking(() => setRoutingProfile(profile));
    }
  }, [setRoutingProfile]);
}
