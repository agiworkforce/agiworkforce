import 'server-only';

import { supportsManagedMediaImageEdit } from '@agiworkforce/cloud-contracts';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import { getModelMetadataById, type ExecutableImageModel } from '@agiworkforce/types';
import { modelKeepsInputsOutOfTraining } from '@/lib/server/provider-training-opt-out';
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
 * then the account's saved image model, then Automatic (the founder's console choice,
 * else the registry slot).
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

function imageModelName(modelId: string): string {
  return getModelMetadataById(modelId)?.name ?? modelId;
}

/** Automatic named one model and the edit ran on another that can take the image: say so. */
export function automaticEditNotice(preferredId: string, usedId: string): string {
  return `${imageModelName(preferredId)} can't edit images, so Automatic used ${imageModelName(usedId)}.`;
}

export function resolveImageModelChoice(input: {
  /** `routing_preferences.image_model`, already read from the account. */
  savedModelId: string | null;
  needsEdit: boolean;
  /** The account's no-training choice; a saved model that may train is skipped. */
  trainingOptOut?: boolean;
  /** The model the founder's console put behind Automatic, if any. */
  chosenModelId?: string | null;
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

  const { chosenModelId = null } = input;
  const automatic = automaticImageModel({ needsEdit: input.needsEdit, chosenModelId });
  const automaticProvider = automatic ? resolveImageProviderFromCatalogModel(automatic.id) : null;
  if (!automatic || !automaticProvider) return { ok: false };
  if (!notice && input.needsEdit) {
    const preferred = automaticImageModel({ chosenModelId });
    if (preferred && preferred.id !== automatic.id) {
      notice = automaticEditNotice(preferred.id, automatic.id);
    }
  }
  return {
    ok: true,
    provider: automaticProvider,
    model: automatic,
    source: 'automatic',
    ...(notice ? { notice } : {}),
  };
}
