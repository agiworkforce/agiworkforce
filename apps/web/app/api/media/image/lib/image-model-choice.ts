import 'server-only';

import {
  supportsManagedMediaImageEdit,
  type ImageModelPreferenceOption,
} from '@agiworkforce/cloud-contracts';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import {
  billingPlanCapabilityUpgradeMessage,
  canUseBillingPlanCapability,
  getModelMetadataById,
  type ExecutableImageModel,
} from '@agiworkforce/types';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  modelKeepsInputsOutOfTraining,
} from '@/lib/server/provider-training-opt-out';
import { resolveMediaModelAvailability } from '@/lib/services/media-model-availability-service';
import {
  automaticImageModel,
  isProviderAvailable,
  resolveImageCatalogModel,
  resolveImageProviderFromCatalogModel,
  type ImageProvider,
} from './image-generation-provider';

/**
 * Which image model a request runs on when the request itself names none.
 * Order, as the owner set it on 2026-11-29: an explicit pick in the request,
 * then the account's saved image model, then Automatic (the registry slot).
 * A saved model that can no longer run falls back to Automatic and says so in
 * one line; it never fails silently and never runs a model it cannot.
 */
export type ImageModelChoiceSource = 'setting' | 'automatic';

export type ImageModelChoice =
  | {
      ok: true;
      provider: ImageProvider;
      model: ExecutableImageModel;
      source: ImageModelChoiceSource;
      notice?: string;
    }
  | { ok: false };

function runnableSetting(
  modelId: string,
  needsEdit: boolean,
  trainingOptOut: boolean,
): { provider: ImageProvider; model: ExecutableImageModel } | null {
  const provider = resolveImageProviderFromCatalogModel(modelId);
  if (!provider || !isProviderAvailable(provider)) return null;
  const model = resolveImageCatalogModel(provider, modelId);
  if (!model) return null;
  if (needsEdit && !supportsManagedMediaImageEdit(model.imageApi)) return null;
  if (
    trainingOptOut &&
    !(modelKeepsInputsOutOfTraining(model.id) && providerKeepsInputsOutOfTraining(provider))
  ) {
    return null;
  }
  return { provider, model };
}

export function staleImageModelNotice(modelId: string): string {
  const name = getModelMetadataById(modelId)?.name ?? 'Your saved image model';
  return `${name} isn't available for this image, so Automatic was used.`;
}

export function resolveImageModelChoice(input: {
  /** `routing_preferences.image_model`, already read from the account. */
  savedModelId: string | null;
  needsEdit: boolean;
  /** The account's no-training choice; a saved model that may train is skipped. */
  trainingOptOut?: boolean;
}): ImageModelChoice {
  let notice: string | undefined;
  if (input.savedModelId) {
    const saved = runnableSetting(
      input.savedModelId,
      input.needsEdit,
      input.trainingOptOut === true,
    );
    if (saved) return { ok: true, ...saved, source: 'setting' };
    notice = staleImageModelNotice(input.savedModelId);
  }

  const automatic = automaticImageModel({ needsEdit: input.needsEdit });
  const automaticProvider = automatic ? resolveImageProviderFromCatalogModel(automatic.id) : null;
  if (!automatic || !automaticProvider) return { ok: false };
  return {
    ok: true,
    provider: automaticProvider,
    model: automatic,
    source: 'automatic',
    ...(notice ? { notice } : {}),
  };
}

const UNAVAILABLE_REASON = "This model isn't available right now.";

/**
 * The image models Settings offers, by the same rules a generation applies:
 * the plan's image capability, this deployment's admission of the model
 * (keys, storage, adapter), and the account's no-training choice. The
 * workspace model policy is checked when an image is made, against the model
 * it would run on.
 */
export function imageModelPreferenceOptions(input: {
  planTier: string | null | undefined;
  trainingOptOut: boolean;
}): ImageModelPreferenceOption[] {
  const planAllows = canUseBillingPlanCapability(input.planTier, 'image_generation');
  return resolveMediaModelAvailability()
    .models.filter((model) => model.kind === 'image')
    .map((model) => {
      const reason = !planAllows
        ? billingPlanCapabilityUpgradeMessage('image_generation')
        : model.state !== 'enabled'
          ? UNAVAILABLE_REASON
          : input.trainingOptOut &&
              !(
                modelKeepsInputsOutOfTraining(model.model_id) &&
                providerKeepsInputsOutOfTraining(model.provider)
              )
            ? MODEL_MAY_TRAIN_MESSAGE
            : undefined;
      return {
        model_id: model.model_id,
        name: model.name,
        runnable: reason === undefined,
        ...(reason ? { reason } : {}),
      };
    });
}
