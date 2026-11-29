import type {
  ManagedMediaImageAspectRatio,
  ManagedMediaImageOperation,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, getModels, isModelLive } from '@agiworkforce/types';

export type ImageAspectRatio = 'auto' | ManagedMediaImageAspectRatio;

export interface ImageAspectOption {
  id: ImageAspectRatio;
  label: string;
}

export interface ImageModelOption {
  id: string;
  label: string;
  provider: 'google' | 'openai';
  imageApi: 'gemini' | 'imagen' | 'openai';
}

const IMAGE_API_TO_PROVIDER: Record<string, ImageModelOption['provider']> = {
  gemini: 'google',
  imagen: 'google',
  openai: 'openai',
};

export const IMAGE_MODELS: ImageModelOption[] = getModels({
  modelTypes: ['image'],
  requireCapabilities: { imageGen: true },
})
  .filter(
    (model) =>
      model.capabilities.imageGen === true &&
      model.deprecated !== true &&
      model.status !== 'deprecated' &&
      isModelLive(model),
  )
  .map((model) => {
    const provider = model.imageApi ? IMAGE_API_TO_PROVIDER[model.imageApi] : undefined;
    return model.imageApi && provider
      ? { id: model.id, label: model.name, provider, imageApi: model.imageApi }
      : null;
  })
  .filter((model): model is ImageModelOption => model !== null);

/**
 * No explicit pick: the server chooses, from the account's saved image model
 * in Settings and otherwise Automatic, the registry's image slot.
 */
export const IMAGE_MODEL_AUTOMATIC = '';
export const IMAGE_MODEL_AUTOMATIC_LABEL = 'Automatic';
export const IMAGE_MODEL_DEFAULT = IMAGE_MODEL_AUTOMATIC;

export function selectEditCapableImageModel<T extends { id: string; source?: string }>(
  models: readonly T[],
  admissionFor: (modelId: string) => { supports_edit?: boolean } | undefined,
): T | undefined {
  return models.find(
    (model) => model.source !== 'promotional' && admissionFor(model.id)?.supports_edit === true,
  );
}

const IMAGE_ASPECT_OPTIONS: ReadonlyArray<ImageAspectOption> = [
  { id: 'auto', label: 'Auto' },
  { id: '1:1', label: 'Square 1:1' },
  { id: '2:3', label: 'Portrait 2:3' },
  { id: '3:4', label: 'Portrait 3:4' },
  { id: '4:5', label: 'Portrait 4:5' },
  { id: '9:16', label: 'Story 9:16' },
  { id: '9:21', label: 'Tall 9:21' },
  { id: '3:2', label: 'Landscape 3:2' },
  { id: '4:3', label: 'Landscape 4:3' },
  { id: '5:4', label: 'Landscape 5:4' },
  { id: '16:9', label: 'Widescreen 16:9' },
  { id: '21:9', label: 'Ultrawide 21:9' },
];

const IMAGE_PICKER_RATIOS_BY_API: Record<
  ImageModelOption['imageApi'],
  ReadonlySet<ImageAspectRatio>
> = {
  gemini: new Set([
    'auto',
    '1:1',
    '2:3',
    '3:2',
    '3:4',
    '4:3',
    '4:5',
    '5:4',
    '9:16',
    '16:9',
    '21:9',
  ]),
  imagen: new Set(['auto', '1:1', '3:4', '4:3', '9:16', '16:9']),
  openai: new Set(['auto', '1:1', '2:3', '3:2']),
};

function resolveImageModel(modelId?: string): ImageModelOption | undefined {
  if (!modelId) return undefined;
  return IMAGE_MODELS.find((model) => model.id === modelId);
}

export interface ImageStylePreset {
  id: string;
  label: string;
  phrase: string;
}

export const IMAGE_STYLE_PRESETS: readonly ImageStylePreset[] = [
  { id: 'photo', label: 'Photorealistic', phrase: 'photorealistic, natural light, sharp detail' },
  { id: 'illustration', label: 'Illustration', phrase: 'flat digital illustration, clean shapes' },
  { id: 'watercolor', label: 'Watercolor', phrase: 'soft watercolor painting on textured paper' },
  { id: 'oil', label: 'Oil painting', phrase: 'oil painting with visible brushstrokes' },
  { id: '3d', label: '3D render', phrase: 'polished 3D render, studio lighting' },
  { id: 'anime', label: 'Anime', phrase: 'anime style, cel shading' },
  { id: 'line-art', label: 'Line art', phrase: 'black ink line art on a white background' },
  { id: 'pixel', label: 'Pixel art', phrase: '16-bit pixel art' },
];

export function getImageModelLabel(modelId?: string | null): string | null {
  const id = modelId?.trim();
  if (!id) return null;
  return resolveImageModel(id)?.label ?? getModelMetadataById(id)?.name ?? null;
}

export function getImageAspectOptionsForModel(modelId?: string): ImageAspectOption[] {
  if (!modelId) {
    // Automatic may land on any image model, so it offers the shapes they all take.
    const apis = [...new Set(IMAGE_MODELS.map((model) => model.imageApi))];
    return IMAGE_ASPECT_OPTIONS.filter((option) =>
      apis.every((api) => IMAGE_PICKER_RATIOS_BY_API[api].has(option.id)),
    );
  }
  const imageApi = resolveImageModel(modelId)?.imageApi;
  if (!imageApi) return IMAGE_ASPECT_OPTIONS.filter((option) => option.id === 'auto');
  const supported = IMAGE_PICKER_RATIOS_BY_API[imageApi];
  return IMAGE_ASPECT_OPTIONS.filter((option) => supported.has(option.id));
}

export function isImageAspectRatioSupported(
  modelId: string | undefined,
  aspectRatio: ImageAspectRatio,
): boolean {
  return getImageAspectOptionsForModel(modelId).some((option) => option.id === aspectRatio);
}

export function normalizeImageAspectRatioForModel(
  modelId: string | undefined,
  aspectRatio: ImageAspectRatio,
): ImageAspectRatio {
  return isImageAspectRatioSupported(modelId, aspectRatio) ? aspectRatio : 'auto';
}

export interface ResolvedImageGenerationRequestOptions {
  aspectRatio?: ManagedMediaImageAspectRatio;
  provider?: ImageModelOption['provider'];
  model?: string;
  /**
   * Set when the turn edits an image the composer already holds. Carried with
   * the rest of the request so a recovery replay reproduces the same edit and
   * not a fresh generation from the same prompt.
   */
  operation?: ManagedMediaImageOperation;
  sourceImageBase64?: string;
  maskImageBase64?: string;
  referenceImagesBase64?: string[];
  transparentBackground?: boolean;
}

export interface ImageEditRequest {
  operation: ManagedMediaImageOperation;
  sourceImageBase64: string;
  maskImageBase64?: string;
  referenceImagesBase64?: string[];
  transparentBackground?: boolean;
}

export interface ImageRevisionRequest {
  prompt: string;
  aspectRatio: ImageAspectRatio;
  modelId?: string;
  edit?: ImageEditRequest;
}

export function resolveImageGenerationRequestOptions(
  aspectRatio: ImageAspectRatio,
  modelId?: string,
  edit?: ImageEditRequest,
  transparentBackground?: boolean,
): ResolvedImageGenerationRequestOptions {
  const model = resolveImageModel(modelId);
  // Without an explicit pick the server chooses the model, but the shape, the
  // edit and its source image still travel: dropping them turned an edit into
  // a new text-to-image generation.
  const normalizedAspect = normalizeImageAspectRatioForModel(model?.id ?? '', aspectRatio);
  return {
    ...(normalizedAspect === 'auto' ? {} : { aspectRatio: normalizedAspect }),
    ...(model ? { provider: model.provider, model: model.id } : {}),
    ...(edit
      ? {
          operation: edit.operation,
          sourceImageBase64: edit.sourceImageBase64,
          ...(edit.maskImageBase64 ? { maskImageBase64: edit.maskImageBase64 } : {}),
          ...(edit.referenceImagesBase64?.length
            ? { referenceImagesBase64: edit.referenceImagesBase64 }
            : {}),
        }
      : {}),
    ...(transparentBackground || edit?.transparentBackground
      ? { transparentBackground: true }
      : {}),
  };
}

/**
 * An attached image as the inline bytes the managed media route takes.
 *
 * `FileReader` rather than `File.arrayBuffer()` plus `btoa`: the reader is the
 * one path every browser and jsdom implement, and it hands back base64 already
 * encoded, so a multi-megapixel PNG never becomes a megabyte-long argument list.
 */
export function readImageFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The image could not be read.'));
    reader.onload = () => {
      const result = reader.result;
      const base64 = typeof result === 'string' ? result.slice(result.indexOf(',') + 1) : '';
      if (!base64) {
        reject(new Error('The image could not be read.'));
        return;
      }
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
}

const REFERENCE_IMAGE_MAX_EDGE = 1024;
const REFERENCE_IMAGE_QUALITY = 0.9;

export async function readReferenceImageAsBase64(file: Blob): Promise<string> {
  if (typeof createImageBitmap !== 'function') return readImageFileAsBase64(file);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, REFERENCE_IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    return readImageFileAsBase64(file);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', REFERENCE_IMAGE_QUALITY),
  );
  return readImageFileAsBase64(blob ?? file);
}

const REFRAME_RATIO_TOLERANCE = 0.01;

function canvasPngBase64(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The image could not be prepared for reframing.'));
        return;
      }
      readImageFileAsBase64(blob).then(resolve, reject);
    }, 'image/png'),
  );
}

export type ReframeEditResult =
  { kind: 'edit'; edit: ImageEditRequest } | { kind: 'same-ratio' } | { kind: 'unsupported' };

export async function buildReframeEdit(
  imageUrl: string,
  aspectRatio: ManagedMediaImageAspectRatio,
): Promise<ReframeEditResult> {
  if (typeof createImageBitmap !== 'function') return { kind: 'unsupported' };
  const response = await fetch(imageUrl, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('The generated image could not be read for reframing.');
  const bitmap = await createImageBitmap(await response.blob());
  const [ratioWidth, ratioHeight] = aspectRatio.split(':').map(Number);
  const target = ratioWidth! / ratioHeight!;
  const current = bitmap.width / bitmap.height;
  if (Math.abs(target - current) <= REFRAME_RATIO_TOLERANCE) {
    bitmap.close();
    return { kind: 'same-ratio' };
  }
  const width = target > current ? Math.round(bitmap.height * target) : bitmap.width;
  const height = target > current ? bitmap.height : Math.round(bitmap.width / target);
  const left = Math.round((width - bitmap.width) / 2);
  const top = Math.round((height - bitmap.height) / 2);

  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const sourceContext = source.getContext('2d');
  const maskContext = mask.getContext('2d');
  if (!sourceContext || !maskContext) {
    bitmap.close();
    return { kind: 'unsupported' };
  }
  sourceContext.drawImage(bitmap, left, top);
  maskContext.fillStyle = 'black';
  maskContext.fillRect(left, top, bitmap.width, bitmap.height);
  bitmap.close();

  const [sourceImageBase64, maskImageBase64] = await Promise.all([
    canvasPngBase64(source),
    canvasPngBase64(mask),
  ]);
  return { kind: 'edit', edit: { operation: 'outpaint', sourceImageBase64, maskImageBase64 } };
}

export async function readImageUrlAsBase64(url: string): Promise<string> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('The generated image could not be read for editing.');
  return readImageFileAsBase64(await response.blob());
}
