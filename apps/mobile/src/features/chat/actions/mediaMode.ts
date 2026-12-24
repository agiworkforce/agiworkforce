import {
  findRoutingSlotModel,
  getModelMetadataById,
  getVideoAspectOptionsForModel,
  getVideoDurationOptionsForModel,
  getVideoQualityOptionsForModel,
  isModelLive,
  modelsCatalog,
} from '@agiworkforce/types';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { useChatViewStore, type MediaMode } from '@/stores/chat/chatViewStore';

const SLOT_FOR_MODE = {
  image: 'image_generation',
  video: 'video_generation',
} as const;

export type MediaKind = keyof typeof SLOT_FOR_MODE;

function isExecutableMediaModel(kind: MediaKind, modelId: string): boolean {
  const model = getModelMetadataById(modelId);
  if (
    !model ||
    model.deprecated === true ||
    model.status === 'deprecated' ||
    model.modelType !== kind ||
    !isModelLive(model)
  ) {
    return false;
  }
  return kind === 'image'
    ? model.capabilities.imageGen === true
    : model.capabilities.videoGen === true;
}

type MediaModelSelections = Readonly<{ image?: string; video?: string }>;

export function listMediaModels(kind: MediaKind): string[] {
  const ids = Object.values(modelsCatalog.models)
    .filter((model) => isExecutableMediaModel(kind, model.id))
    .map((model) => model.id);
  const slot = findRoutingSlotModel(SLOT_FOR_MODE[kind]);
  return ids.sort((a, b) => (a === slot ? -1 : b === slot ? 1 : a.localeCompare(b)));
}

export function resolveMediaModelId(
  kind: MediaKind,
  selections: MediaModelSelections = useChatViewStore.getState().selectedMediaModel,
): string | null {
  const chosen = selections[kind];
  if (chosen && isExecutableMediaModel(kind, chosen)) return chosen;
  return resolveSlotMediaModelId(kind);
}

export function clearInvalidMediaModelSelections(): boolean {
  const selected = useChatViewStore.getState().selectedMediaModel;
  let next: { image?: string; video?: string } | null = null;

  for (const kind of Object.keys(SLOT_FOR_MODE) as MediaKind[]) {
    const modelId = selected[kind];
    if (!modelId || isExecutableMediaModel(kind, modelId)) continue;
    next ??= { ...selected };
    delete next[kind];
  }

  if (!next) return false;
  useChatViewStore.setState({ selectedMediaModel: next });
  return true;
}

function resolveSlotMediaModelId(kind: MediaKind): string | null {
  const modelId = findRoutingSlotModel(SLOT_FOR_MODE[kind]);
  return modelId && isExecutableMediaModel(kind, modelId) ? modelId : null;
}

export interface VideoOutputSelection {
  aspectRatio: string;
  resolution: string;
  durationOptions: number[];
  durationSecs: number | undefined;
}

export function resolveVideoOutputSelection(
  modelId: string | null | undefined,
  aspectRatio: string,
  resolution: string,
  durationSecs?: number | null,
): VideoOutputSelection {
  const aspects = getVideoAspectOptionsForModel(modelId ?? undefined).map((option) => option.id);
  const effectiveAspect = aspects.includes(aspectRatio) ? aspectRatio : (aspects[0] ?? aspectRatio);
  const qualityOptions = getVideoQualityOptionsForModel(modelId ?? undefined, effectiveAspect);
  const quality =
    qualityOptions.find((option) => option.id === resolution) ?? qualityOptions[0] ?? undefined;
  const durationOptions = getVideoDurationOptionsForModel(modelId ?? undefined, quality);
  return {
    aspectRatio: effectiveAspect,
    resolution: quality?.id ?? resolution,
    durationOptions,
    durationSecs:
      durationSecs != null && durationOptions.includes(durationSecs)
        ? durationSecs
        : durationOptions[0],
  };
}

export function mediaModelIdForMode(mode: MediaMode): string | null {
  return mode === 'text' ? null : resolveMediaModelId(mode);
}

export function canEnterMediaMode(kind: MediaKind): boolean {
  if (kind === 'video' && !FEATURES.videoGen) return false;
  return resolveMediaModelId(kind) !== null;
}

export function canCreateImages(): boolean {
  return FEATURES.imageGen && canEnterMediaMode('image');
}

export function enterMediaMode(kind: MediaKind): boolean {
  if (!canEnterMediaMode(kind)) return false;
  useChatViewStore.getState().setMediaMode(kind);
  return true;
}

export function exitMediaMode(): void {
  if (useChatViewStore.getState().mediaMode === 'text') return;
  useChatViewStore.getState().setMediaMode('text');
}
