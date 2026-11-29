/**
 * What an image model declares per execution path, and the two things built from it: the request
 * body for the OpenAI Image API, and the provider cost of one request.
 *
 * A model's `imageGeneration` block in the catalog states, for each path (`imageApiGenerations`,
 * `imageApiEdits`, `responsesImageGenerationTool`), what the provider documents and, separately,
 * what AGI offers (`agiOffers`). A path never inherits from another: the Responses tool is
 * `supported: null` for a model whose tool documentation names no such model. Nothing here reads
 * a model id, so a new generation needs a catalog row and no code.
 */

const MICROUSD_PER_USD = 1_000_000;
const TOKENS_PER_MILLION = 1_000_000;

export type OpenAIImagePath = 'imageApiGenerations' | 'imageApiEdits';

interface SizeLimits {
  presets: readonly string[];
  custom?: {
    widthHeightMultipleOf: number;
    aspectRatioMin: string;
    aspectRatioMax: string;
    maxEdgePixels: number;
    minTotalPixels: number;
    maxTotalPixels: number;
  };
}

interface GifLimits {
  frameCount: { min: number; max: number; default: number };
  frameDurationMs: { min: number; max: number; step: number; default: number };
}

export interface ImageApiPathDeclaration {
  supported: boolean;
  endpoint: string;
  sizes: SizeLimits;
  quality: readonly string[];
  background: readonly string[];
  transparentFormats: readonly string[];
  outputFormats: readonly string[];
  outputCompressionFormats: readonly string[];
  complexity?: { levels: readonly string[]; default: string; extraFee: boolean };
  svg?: false | { nMustBe: number };
  gif?: false | GifLimits;
  markup?: false | { notWithMask: boolean };
  mask?: false | { alphaChannelRequired: boolean };
  partialImages?: { min: number; max: number } | null;
}

export interface ImageGenerationPricing {
  textInputPerMillion: number;
  textCachedInputPerMillion: number;
  imageInputPerMillion: number;
  imageCachedInputPerMillion: number;
  imageOutputPerMillion: number;
  outputTokensByQualityAndSize: Readonly<Record<string, Readonly<Record<string, number>>>>;
  inputAllowance: { textTokens: number; tokensPerInputImage: number };
}

export interface ImageGenerationMetadata {
  retrievedOn: string;
  sources: readonly string[];
  pricing: ImageGenerationPricing;
  paths: {
    imageApiGenerations: ImageApiPathDeclaration;
    imageApiEdits: ImageApiPathDeclaration;
    responsesImageGenerationTool: { supported: boolean | null; note?: string };
  };
  agiOffers: {
    sizes: readonly string[];
    quality: readonly string[];
    qualityByRequest: Readonly<Record<string, string>>;
    complexity: readonly string[];
    background: readonly string[];
    outputFormats: readonly string[];
    maxN: number;
  };
}

export interface OpenAIImageRequestOptions {
  prompt: string;
  size?: string;
  quality?: string;
  n?: number;
  background?: string;
  outputFormat?: string;
  outputCompression?: number;
  complexity?: string;
  frameCount?: number;
  frameDurationMs?: number;
  partialImages?: number;
  /** Edits only. */
  mask?: boolean;
  /** Edits only. */
  markup?: boolean;
}

export class ImageRequestRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageRequestRefusal';
  }
}

type ImageModelLike = {
  apiModelId?: string;
  id: string;
  imageGeneration?: ImageGenerationMetadata;
};

function declaration(model: ImageModelLike): ImageGenerationMetadata {
  if (!model.imageGeneration) {
    throw new ImageRequestRefusal(`${model.id} declares no image generation capabilities`);
  }
  return model.imageGeneration;
}

function refuse(model: ImageModelLike, path: OpenAIImagePath, message: string): never {
  throw new ImageRequestRefusal(`${model.id} ${path}: ${message}`);
}

function parseSize(size: string): { width: number; height: number } | null {
  const match = /^(\d+)x(\d+)$/u.exec(size);
  if (!match) return null;
  return { width: Number(match[1]), height: Number(match[2]) };
}

function ratio(text: string): number {
  const [left = 1, right = 1] = text.split(':').map(Number);
  return left / right;
}

function checkSize(
  model: ImageModelLike,
  path: OpenAIImagePath,
  size: string,
  limits: SizeLimits,
): void {
  if (limits.presets.includes(size)) return;
  const custom = limits.custom;
  const parsed = parseSize(size);
  if (!custom || !parsed) refuse(model, path, `size ${size} is not supported`);
  const { width, height } = parsed;
  const pixels = width * height;
  const aspect = width / height;
  if (
    width % custom.widthHeightMultipleOf !== 0 ||
    height % custom.widthHeightMultipleOf !== 0 ||
    Math.max(width, height) > custom.maxEdgePixels ||
    pixels < custom.minTotalPixels ||
    pixels > custom.maxTotalPixels ||
    aspect < ratio(custom.aspectRatioMin) ||
    aspect > ratio(custom.aspectRatioMax)
  ) {
    refuse(model, path, `size ${size} is outside the documented limits`);
  }
}

function within(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/**
 * The request fields for one Image API call (a JSON body for generations, form fields for
 * edits). Every field is checked against the path's own declaration, so a parameter the path does
 * not document is refused here rather than sent and billed. Files (the image, a mask, the markup
 * layer) are the caller's.
 */
export function buildOpenAIImageRequestFields(
  model: ImageModelLike,
  path: OpenAIImagePath,
  options: OpenAIImageRequestOptions,
): Record<string, string | number> {
  const pathDeclaration = declaration(model).paths[path];
  if (!pathDeclaration.supported) refuse(model, path, 'the path is not supported');
  const fields: Record<string, string | number> = {
    model: model.apiModelId ?? model.id,
    prompt: options.prompt,
  };
  const format = options.outputFormat;
  if (options.size !== undefined) {
    if (options.size !== 'auto') checkSize(model, path, options.size, pathDeclaration.sizes);
    fields['size'] = options.size;
  }
  if (options.quality !== undefined) {
    if (!pathDeclaration.quality.includes(options.quality)) {
      refuse(model, path, `quality ${options.quality} is not supported`);
    }
    fields['quality'] = options.quality;
  }
  const n = options.n ?? 1;
  if (!Number.isInteger(n) || n < 1) refuse(model, path, 'n must be a positive integer');
  if (options.n !== undefined) fields['n'] = n;
  if (options.background !== undefined) {
    if (!pathDeclaration.background.includes(options.background)) {
      refuse(model, path, `background ${options.background} is not supported`);
    }
    if (
      options.background === 'transparent' &&
      !pathDeclaration.transparentFormats.includes(format ?? 'png')
    ) {
      refuse(model, path, 'a transparent background needs png or webp output');
    }
    fields['background'] = options.background;
  }
  if (format !== undefined) {
    if (!pathDeclaration.outputFormats.includes(format)) {
      refuse(model, path, `output format ${format} is not supported`);
    }
    fields['output_format'] = format;
  }
  if (options.outputCompression !== undefined) {
    if (
      !format ||
      !pathDeclaration.outputCompressionFormats.includes(format) ||
      !within(options.outputCompression, 0, 100)
    ) {
      refuse(model, path, 'output_compression is 0 to 100 and only for jpeg or webp');
    }
    fields['output_compression'] = options.outputCompression;
  }
  if (options.complexity !== undefined) {
    if (!pathDeclaration.complexity?.levels.includes(options.complexity)) {
      refuse(model, path, `complexity ${options.complexity} is not supported`);
    }
    fields['complexity'] = options.complexity;
  }
  if (format === 'svg') {
    const svg = pathDeclaration.svg;
    if (!svg) refuse(model, path, 'SVG output is not supported on this path');
    if (n !== svg.nMustBe) refuse(model, path, `SVG output needs n ${svg.nMustBe}`);
    if (options.partialImages !== undefined || options.outputCompression !== undefined) {
      refuse(model, path, 'SVG output takes no partial images or compression');
    }
  }
  const gif = format === 'gif' ? pathDeclaration.gif : undefined;
  if (format === 'gif') {
    if (!gif) refuse(model, path, 'GIF output is not supported on this path');
    if (options.partialImages !== undefined || options.outputCompression !== undefined) {
      refuse(model, path, 'GIF output takes no partial images or compression');
    }
  }
  if (options.frameCount !== undefined || options.frameDurationMs !== undefined) {
    if (!gif) refuse(model, path, 'frame_count and frame_duration_ms are for GIF output only');
    if (
      options.frameCount !== undefined &&
      !within(options.frameCount, gif.frameCount.min, gif.frameCount.max)
    ) {
      refuse(model, path, 'frame_count is outside the documented range');
    }
    if (
      options.frameDurationMs !== undefined &&
      !(
        within(options.frameDurationMs, gif.frameDurationMs.min, gif.frameDurationMs.max) &&
        options.frameDurationMs % gif.frameDurationMs.step === 0
      )
    ) {
      refuse(model, path, 'frame_duration_ms is outside the documented range');
    }
    if (options.frameCount !== undefined) fields['frame_count'] = options.frameCount;
    if (options.frameDurationMs !== undefined)
      fields['frame_duration_ms'] = options.frameDurationMs;
  }
  if (options.partialImages !== undefined) {
    const partial = pathDeclaration.partialImages;
    if (!partial || !within(options.partialImages, partial.min, partial.max)) {
      refuse(model, path, 'partial_images is not supported or is out of range');
    }
    fields['partial_images'] = options.partialImages;
  }
  if (options.mask === true && !pathDeclaration.mask) {
    refuse(model, path, 'a mask applies to edits only');
  }
  if (options.markup === true) {
    const markup = pathDeclaration.markup;
    if (!markup) refuse(model, path, 'markup-guided edits are for the edits endpoint only');
    if (options.mask === true && markup.notWithMask)
      refuse(model, path, 'markup and mask conflict');
  }
  return fields;
}

/** Whether AGI offers the combination, which is narrower than what the provider documents. */
export function isImageRequestOffered(
  model: ImageModelLike,
  options: {
    size?: string;
    quality?: string;
    background?: string;
    outputFormat?: string;
    n?: number;
    complexity?: string;
  },
): boolean {
  const offers = declaration(model).agiOffers;
  return (
    (options.size === undefined || offers.sizes.includes(options.size)) &&
    (options.quality === undefined || offers.quality.includes(options.quality)) &&
    (options.background === undefined || offers.background.includes(options.background)) &&
    (options.outputFormat === undefined || offers.outputFormats.includes(options.outputFormat)) &&
    (options.n === undefined || options.n <= offers.maxN) &&
    (options.complexity === undefined || offers.complexity.includes(options.complexity))
  );
}

/** Maps a request's quality (`standard`, `hd`, `xhigh` or `max`) to the provider's quality value. */
export function imageQualityForRequest(
  model: ImageModelLike,
  requested: string | undefined,
): string {
  const offers = declaration(model).agiOffers;
  return (
    offers.qualityByRequest[requested ?? 'standard'] ??
    offers.qualityByRequest['standard'] ??
    'medium'
  );
}

/**
 * Provider cost, in micro-dollars, of one request: the published output-token count for the
 * quality and size at the image output rate, plus an allowance for the input side (text, and each
 * input image) at the published input rates. A size or quality with no published count returns
 * null, and the caller must not send the request. `auto` or an omitted size is priced at the
 * dearest published size for that quality.
 */
/** Token counts an Image API response reports in `usage`. */
export interface OpenAIImageUsage {
  inputTextTokens: number;
  inputImageTokens: number;
  outputTokens: number;
}

/**
 * What one Image API call cost, from the token counts its response reported
 * and the model's published per-token prices. Output is priced at the image
 * output rate, the dearer of the two the declaration publishes.
 */
export function openAIImageUsageCostMicrousd(
  model: ImageModelLike,
  usage: OpenAIImageUsage,
): number {
  const { pricing } = declaration(model);
  const usd =
    (usage.outputTokens * pricing.imageOutputPerMillion +
      usage.inputTextTokens * pricing.textInputPerMillion +
      usage.inputImageTokens * pricing.imageInputPerMillion) /
    TOKENS_PER_MILLION;
  return usd > 0 ? Math.ceil(usd * MICROUSD_PER_USD) : 0;
}

export function openAIImageProviderCostMicrousd(
  model: ImageModelLike,
  request: { quality: string; size?: string; n?: number; inputImages?: number },
): number | null {
  const { pricing } = declaration(model);
  const table = pricing.outputTokensByQualityAndSize[request.quality];
  if (!table) return null;
  const sizes = request.size && request.size !== 'auto' ? [request.size] : Object.keys(table);
  const counts = sizes.map((size) => table[size]);
  if (counts.some((count) => count === undefined)) return null;
  const outputTokens = Math.max(...(counts as number[]));
  const usd =
    (outputTokens * pricing.imageOutputPerMillion +
      pricing.inputAllowance.textTokens * pricing.textInputPerMillion +
      (request.inputImages ?? 0) *
        pricing.inputAllowance.tokensPerInputImage *
        pricing.imageInputPerMillion) /
    TOKENS_PER_MILLION;
  return Math.ceil(usd * MICROUSD_PER_USD) * Math.max(1, request.n ?? 1);
}
