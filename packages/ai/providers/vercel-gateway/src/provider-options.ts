import {
  buildPromptCachePlan,
  routeCachesOnlyWhenMarked,
  type ChatRequest,
} from '@agiworkforce/types';
import type { OpenAIChatCompletionCreateParams } from '@agiworkforce/providers-openai';

export type VercelGatewaySortMetric = 'cost' | 'ttft' | 'tps';
export type VercelGatewayCachingMode = 'auto';

/**
 * Where the gateway must run inference
 * (https://vercel.com/docs/ai-gateway/security-and-compliance/regional-inference,
 * read 2026-11-29). A zone the gateway cannot honour fails the request with
 * HTTP 400 instead of running elsewhere, and per-request pinning costs nothing
 * beyond the provider's regional rate.
 */
export interface VercelGatewayInferenceRegion {
  scope: 'zone';
  geoRegion: string;
}

export interface VercelGatewayProviderOptions {
  order?: readonly string[];
  only?: readonly string[];
  sort?: VercelGatewaySortMetric;
  caching?: VercelGatewayCachingMode;
  zeroDataRetention?: boolean;
  inferenceRegion?: VercelGatewayInferenceRegion;
}

interface VercelGatewayGatewayField {
  order?: string[];
  only?: string[];
  sort?: VercelGatewaySortMetric;
  caching?: VercelGatewayCachingMode;
  zeroDataRetention?: boolean;
  inferenceRegion?: VercelGatewayInferenceRegion;
}

const VERCEL_GATEWAY_REQUEST_METADATA_KEY = 'vercelGatewayProviderOptions';
const VERCEL_GATEWAY_ROUTE_PROVIDER = 'vercel_gateway';

/**
 * The gateway passes a request unmarked, so an upstream whose cache is written
 * only behind markers (Claude, and others the registry classes that way) caches
 * nothing unless the request asks for `caching: 'auto'`. Its markers go on the
 * last message and on the one before the last user message: the first is this
 * turn's message with its turn context and is never read back, the second is
 * the history every later turn reads. A turn the cache plan refuses, or a
 * request nothing repeats, asks for none.
 */
export function vercelGatewayCachingFor(req: ChatRequest): VercelGatewayCachingMode | undefined {
  if (!routeCachesOnlyWhenMarked(VERCEL_GATEWAY_ROUTE_PROVIDER, req.model)) return undefined;
  if (req.promptCache?.reuse === 'single_use') return undefined;
  return buildPromptCachePlan(req).cacheable ? 'auto' : undefined;
}

function isSortMetric(value: unknown): value is VercelGatewaySortMetric {
  return value === 'cost' || value === 'ttft' || value === 'tps';
}

function isCachingMode(value: unknown): value is VercelGatewayCachingMode {
  return value === 'auto';
}

function readInferenceRegion(value: unknown): VercelGatewayInferenceRegion | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { scope, geoRegion } = value as Record<string, unknown>;
  return scope === 'zone' && typeof geoRegion === 'string' && geoRegion.length > 0
    ? { scope, geoRegion }
    : undefined;
}

function readStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : undefined;
}

function readMetadataProviderOptions(
  metadata: ChatRequest['metadata'],
): VercelGatewayProviderOptions | undefined {
  const raw = metadata?.[VERCEL_GATEWAY_REQUEST_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return undefined;
  const { order, only, sort, caching, zeroDataRetention, inferenceRegion } = raw as Record<
    string,
    unknown
  >;
  const orderList = readStringArray(order);
  const onlyList = readStringArray(only);
  const region = readInferenceRegion(inferenceRegion);
  return {
    ...(region !== undefined ? { inferenceRegion: region } : {}),
    ...(orderList !== undefined ? { order: orderList } : {}),
    ...(onlyList !== undefined ? { only: onlyList } : {}),
    ...(isSortMetric(sort) ? { sort } : {}),
    ...(isCachingMode(caching) ? { caching } : {}),
    ...(zeroDataRetention === true ? { zeroDataRetention } : {}),
  };
}

export function applyVercelGatewayProviderOptions(
  params: OpenAIChatCompletionCreateParams,
  configDefault: VercelGatewayProviderOptions | undefined,
  requestMetadata: ChatRequest['metadata'],
  zeroDataRetentionOnly?: boolean,
): void {
  const requestOverride = readMetadataProviderOptions(requestMetadata);
  const merged: VercelGatewayProviderOptions = {
    ...configDefault,
    ...requestOverride,
    ...(zeroDataRetentionOnly ? { zeroDataRetention: true } : {}),
  };
  if (
    merged.order === undefined &&
    merged.only === undefined &&
    merged.sort === undefined &&
    merged.caching === undefined &&
    merged.zeroDataRetention === undefined &&
    merged.inferenceRegion === undefined
  ) {
    return;
  }
  const gateway: VercelGatewayGatewayField = {
    ...(merged.order !== undefined ? { order: [...merged.order] } : {}),
    ...(merged.only !== undefined ? { only: [...merged.only] } : {}),
    ...(merged.sort !== undefined ? { sort: merged.sort } : {}),
    ...(merged.caching !== undefined ? { caching: merged.caching } : {}),
    ...(merged.zeroDataRetention !== undefined
      ? { zeroDataRetention: merged.zeroDataRetention }
      : {}),
    ...(merged.inferenceRegion !== undefined
      ? { inferenceRegion: { ...merged.inferenceRegion } }
      : {}),
  };
  (
    params as unknown as { providerOptions?: { gateway: VercelGatewayGatewayField } }
  ).providerOptions = { gateway };
}
