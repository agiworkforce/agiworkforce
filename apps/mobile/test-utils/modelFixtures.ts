import {
  findRoutingSlotModel,
  getModelsForTierAndSurface,
  getAutoRoutingProfiles,
  getVideoAspectOptionsForModel,
  isModelLive,
  modelsCatalog,
  type ModelMetadata,
  type OnDeviceModel,
  type PickerModelView,
} from '@agiworkforce/types';
import { getShippableModels } from '@agiworkforce/local-llm';

export const SYNTHETIC_CLOUD_MODEL_ID = 'fixture-cloud-model';
export const SYNTHETIC_IMAGE_MODEL_ID = 'fixture-image-output-model';
export const SYNTHETIC_LOCAL_MODEL_ID = 'fixture-local-model';
export const SYNTHETIC_RETIRED_VIDEO_MODEL_ID = 'fixture-retired-video-model';

export function requireAutoMode() {
  const mode = getAutoRoutingProfiles()[0];
  if (!mode) throw new Error('Canonical catalog has no selectable Auto routing profile');
  return mode;
}

export function requireCatalogModel(
  predicate: (model: ModelMetadata) => boolean,
  description: string,
): ModelMetadata {
  const model = Object.values(modelsCatalog.models).find(predicate);
  if (!model) throw new Error(`Canonical catalog has no ${description}`);
  return model;
}

export function requireLiveVideoModelId(): string {
  const ids = Object.values(modelsCatalog.models)
    .filter(
      (model) =>
        model.modelType === 'video' &&
        model.capabilities.videoGen === true &&
        model.deprecated !== true &&
        model.status !== 'deprecated' &&
        isModelLive(model) &&
        getVideoAspectOptionsForModel(model.id).length > 0,
    )
    .map((model) => model.id)
    .sort();
  const id = ids[0];
  if (!id)
    throw new Error(
      'Canonical catalog has no live video generation model with a published output catalog',
    );
  return id;
}

export function requireMobileCloudModel(
  predicate: (model: PickerModelView) => boolean = () => true,
  description = 'Mobile Cloud model matching the test predicate',
): PickerModelView {
  const model = getModelsForTierAndSurface('max', 'mobile/cloud-chat', {
    modelTypes: ['chat', 'reasoning', 'multimodal', 'search', 'code'],
  }).find(predicate);
  if (!model) throw new Error(`Canonical catalog has no ${description}`);
  return model;
}

export function requireFreeMobileCloudModel(): PickerModelView {
  const model = getModelsForTierAndSurface('free', 'mobile/cloud-chat', {
    modelTypes: ['chat', 'reasoning', 'multimodal', 'search', 'code'],
  })[0];
  if (!model) throw new Error('Canonical catalog has no Free Mobile Cloud model');
  return model;
}

export function requireLocalModel(
  predicate: (model: OnDeviceModel) => boolean = () => true,
  description = 'shippable local model matching the test predicate',
): OnDeviceModel {
  const model = getShippableModels().find(predicate);
  if (!model) throw new Error(`Local catalog has no ${description}`);
  return model;
}

export function requireMediaSlotModel(kind: 'image' | 'video'): ModelMetadata {
  const modelId =
    findRoutingSlotModel(`${kind}_generation`) ??
    Object.values(modelsCatalog.models).find(
      (candidate) => candidate.modelType === kind && isModelLive(candidate),
    )?.id;
  if (!modelId) throw new Error(`The catalog has no ${kind} generation model`);
  const model = modelsCatalog.models[modelId];
  if (!model || model.modelType !== kind) {
    throw new Error(`Canonical ${kind} routing slot does not resolve to a ${kind} model`);
  }
  return model;
}
