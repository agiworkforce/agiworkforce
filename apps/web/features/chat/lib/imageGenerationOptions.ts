import {
  MANAGED_MEDIA_IMAGE_REF_MAX_BYTES,
  type ManagedMediaImageAspectRatio,
  type ManagedMediaImageOperation,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, getModels, isModelLive } from '@agiworkforce/types';
import {
  type MediaImageInput,
  MediaImageTooLargeError,
} from '@features/media/lib/media-image-refs';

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
  sourceImage?: MediaImageInput;
  maskImage?: MediaImageInput;
  referenceImages?: MediaImageInput[];
  transparentBackground?: boolean;
}

export interface ImageEditRequest {
  operation: ManagedMediaImageOperation;
  sourceImage: MediaImageInput;
  maskImage?: MediaImageInput;
  referenceImages?: MediaImageInput[];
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
          sourceImage: edit.sourceImage,
          ...(edit.maskImage ? { maskImage: edit.maskImage } : {}),
          ...(edit.referenceImages?.length ? { referenceImages: edit.referenceImages } : {}),
        }
      : {}),
    ...(transparentBackground || edit?.transparentBackground
      ? { transparentBackground: true }
      : {}),
  };
}

const REFERENCE_IMAGE_MAX_EDGE = 1024;
const REFERENCE_IMAGE_QUALITY = 0.9;

/** A guide image at the size a model reads it, so it costs the request no more than it needs. */
export async function downscaleReferenceImage(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, REFERENCE_IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    return file;
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', REFERENCE_IMAGE_QUALITY),
  );
  return blob ?? file;
}

const EDIT_SOURCE_MAX_EDGE = 2048;
const EDIT_SOURCE_JPEG_QUALITY = 0.85;
const ALPHA_IMAGE_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/webp', 'image/gif']);

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new MediaImageTooLargeError())),
      type,
      quality,
    ),
  );
}

async function redraw(image: Blob, width: number, height: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new MediaImageTooLargeError();
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas;
}

/**
 * The picture to edit, and its mask, within the size one media image may be.
 * A photo over it is redrawn smaller, as guide images and video frames already
 * are; a mask is redrawn to the same size, because the model reads the mask
 * pixel for pixel against the source.
 */
export async function fitEditImages(
  source: Blob,
  mask?: Blob,
): Promise<{ source: Blob; mask?: Blob }> {
  const fits = (image: Blob | undefined) =>
    image === undefined || image.size <= MANAGED_MEDIA_IMAGE_REF_MAX_BYTES;
  if (fits(source) && fits(mask)) return { source, ...(mask ? { mask } : {}) };
  if (typeof createImageBitmap !== 'function') throw new MediaImageTooLargeError();

  const measured = await createImageBitmap(source);
  const scale = Math.min(1, EDIT_SOURCE_MAX_EDGE / Math.max(measured.width, measured.height));
  const width = Math.max(1, Math.round(measured.width * scale));
  const height = Math.max(1, Math.round(measured.height * scale));
  measured.close();

  const sourceCanvas = await redraw(source, width, height);
  let fitted = ALPHA_IMAGE_TYPES.has(source.type)
    ? await canvasBlob(sourceCanvas, 'image/png')
    : await canvasBlob(sourceCanvas, 'image/jpeg', EDIT_SOURCE_JPEG_QUALITY);
  if (!fits(fitted) && !mask) {
    fitted = await canvasBlob(sourceCanvas, 'image/jpeg', EDIT_SOURCE_JPEG_QUALITY);
  }
  const fittedMask = mask
    ? await canvasBlob(await redraw(mask, width, height), 'image/png')
    : undefined;
  if (!fits(fitted) || !fits(fittedMask)) throw new MediaImageTooLargeError();
  return { source: fitted, ...(fittedMask ? { mask: fittedMask } : {}) };
}

const REFRAME_RATIO_TOLERANCE = 0.01;

function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The image could not be prepared for reframing.'));
        return;
      }
      resolve(blob);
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

  const [sourceImage, maskImage] = await Promise.all([canvasPng(source), canvasPng(mask)]);
  return { kind: 'edit', edit: { operation: 'outpaint', sourceImage, maskImage } };
}

export async function readImageUrl(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('The generated image could not be read for editing.');
  return response.blob();
}
