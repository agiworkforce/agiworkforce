import 'server-only';

import {
  getModelFamilyFallbackChain,
  getModelFamilySlot,
  MICROUSD_PER_USD,
  WEB_IMAGES_MAX_IMAGES,
  WEB_IMAGE_MAX_DIMENSION_PX,
  WEB_IMAGE_TITLE_MAX_LENGTH,
  type ModelFamilySlot,
  type WebImage,
} from '@agiworkforce/types';

import { EgressPolicyError, validateEgressUrl } from '@/lib/egress-policy';
import { webSearchProviderDescriptor } from '@/lib/web-search/search-provider';

/**
 * Perplexity's Search API returns text results only. Its Agent API runs the
 * same account's `image_search` tool, which needs a model to drive it, so the
 * run is forced to that one tool and capped to the tokens the call itself
 * needs. Verified against docs.perplexity.ai on 2026-11-27.
 */
export const IMAGE_SEARCH_PROVIDER_DESCRIPTOR_ID = 'perplexity-search';
export const IMAGE_SEARCH_PROVIDER_ID = 'perplexity';
export const IMAGE_SEARCH_MODEL_FAMILY: ModelFamilySlot = 'openai/gpt-fast';
const AGENT_API_PATH = '/v1/agent';
const AGENT_API_MAX_MODELS = 5;
/**
 * The model writes the tool call's queries out of this budget, reasoning
 * included. A 16-token run ended before the call formed and the tool reported
 * `image_search_failed`; 200 completed one with room to spare.
 */
const IMAGE_SEARCH_OUTPUT_TOKENS = 320;
const MAX_URL_LENGTH = 2048;
export const IMAGE_SEARCH_TIMEOUT_MS = 20_000;
/**
 * The Agent API admits a fixed number of request starts per second for the
 * whole account (one on the entry tier), so the rows of one answer, asked for
 * together, are refused all but one at a time. Each refusal names when to come
 * back; waiting that long lets the per-answer cap start one after another.
 */
export const IMAGE_SEARCH_RATE_LIMIT_RETRIES = 3;
const RATE_LIMITED_STATUS = 429;
const DEFAULT_RETRY_AFTER_MS = 1_000;
const MAX_RETRY_AFTER_MS = 3_000;

export function retryDelayMs(response: Response): number {
  const header = response.headers.get('retry-after')?.trim();
  const seconds = header ? Number(header) : Number.NaN;
  const ms = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1_000 : DEFAULT_RETRY_AFTER_MS;
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, ms));
}

function waitUnlessAborted(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export type ImageSearchErrorCode =
  'not_configured' | 'rate_limited' | 'upstream_error' | 'timeout' | 'cancelled' | 'no_results';

export type ImageSearchOutcome =
  | { ok: true; images: WebImage[]; providerCostMicrousd: number | null }
  | {
      ok: false;
      errorCode: ImageSearchErrorCode;
      error: string;
      providerCostMicrousd: number | null;
    };

export interface ImageSearchRequest {
  query: string;
  maxResults: number;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function descriptor() {
  return webSearchProviderDescriptor(IMAGE_SEARCH_PROVIDER_DESCRIPTOR_ID);
}

function configuredApiKey(): string | undefined {
  const env = descriptor()?.apiKeyEnv;
  const raw = env ? process.env[env] : undefined;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : undefined;
}

export function imageSearchBackendConfigured(): boolean {
  return Boolean(descriptor() && configuredApiKey());
}

export function imageSearchEndpoint(): string | null {
  const host = descriptor()?.host;
  return host ? `https://${host}${AGENT_API_PATH}` : null;
}

/** The family slot's live model first, then its fallbacks, in the provider/model form the Agent API takes. */
export function imageSearchModels(): string[] {
  const provider = getModelFamilySlot(IMAGE_SEARCH_MODEL_FAMILY).provider;
  return getModelFamilyFallbackChain(IMAGE_SEARCH_MODEL_FAMILY)
    .slice(0, AGENT_API_MAX_MODELS)
    .map((model) => `${provider}/${model}`);
}

export function imageSearchRequestBody(query: string, maxResults: number): Record<string, unknown> {
  return {
    models: imageSearchModels(),
    input: query,
    tools: [
      {
        type: 'image_search',
        max_results: Math.max(1, Math.min(WEB_IMAGES_MAX_IMAGES, Math.floor(maxResults))),
        filters: { safe_search: true },
      },
    ],
    tool_choice: { type: 'image_search' },
    max_steps: 1,
    max_output_tokens: IMAGE_SEARCH_OUTPUT_TOKENS,
    store: false,
  };
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname.length === 0) return null;
    return url.toString().replaceAll('(', '%28').replaceAll(')', '%29');
  } catch {
    return null;
  }
}

function dimension(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= WEB_IMAGE_MAX_DIMENSION_PX
    ? value
    : undefined;
}

function imageTitle(value: unknown, sourceUrl: string): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  const title = text || new URL(sourceUrl).hostname.replace(/^www\./, '');
  return title.length > WEB_IMAGE_TITLE_MAX_LENGTH
    ? `${title.slice(0, WEB_IMAGE_TITLE_MAX_LENGTH - 1)}…`
    : title;
}

function reportedCostMicrousd(body: unknown): number | null {
  const cost = (body as { usage?: { cost?: { total_cost?: unknown } } } | null)?.usage?.cost
    ?.total_cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0
    ? Math.ceil(cost * MICROUSD_PER_USD)
    : null;
}

export interface ParsedImageSearch {
  images: WebImage[];
  toolFailed: boolean;
  providerCostMicrousd: number | null;
}

/**
 * Reads every `image_search_results` item of a run. Only https images on an
 * https page survive, each image once, so nothing the card shows can load
 * over plain http or point the reader at a page the search did not name.
 */
export function parseImageSearchResponse(body: unknown, limit: number): ParsedImageSearch {
  const output = (body as { output?: unknown } | null)?.output;
  const items = Array.isArray(output) ? output : [];
  const images: WebImage[] = [];
  const seen = new Set<string>();
  let toolFailed = false;
  let sawResults = false;
  for (const item of items) {
    if ((item as { type?: unknown } | null)?.type !== 'image_search_results') continue;
    sawResults = true;
    if (typeof (item as { error?: unknown }).error === 'string') toolFailed = true;
    const results = (item as { results?: unknown }).results;
    if (!Array.isArray(results)) continue;
    for (const result of results) {
      if (images.length >= limit) break;
      const record = (result ?? {}) as Record<string, unknown>;
      const imageUrl = httpsUrl(record['image_url']);
      const sourceUrl = httpsUrl(record['origin_url']);
      if (!imageUrl || !sourceUrl || seen.has(imageUrl)) continue;
      seen.add(imageUrl);
      const width = dimension(record['width']);
      const height = dimension(record['height']);
      images.push({
        imageUrl,
        sourceUrl,
        title: imageTitle(record['title'], sourceUrl),
        ...(width && height ? { width, height } : {}),
      });
    }
  }
  return {
    images,
    toolFailed: toolFailed || !sawResults,
    providerCostMicrousd: reportedCostMicrousd(body),
  };
}

function failure(
  errorCode: ImageSearchErrorCode,
  error: string,
  providerCostMicrousd: number | null = null,
): Extract<ImageSearchOutcome, { ok: false }> {
  return { ok: false, errorCode, error, providerCostMicrousd };
}

export async function searchWebImages(request: ImageSearchRequest): Promise<ImageSearchOutcome> {
  const endpoint = imageSearchEndpoint();
  const apiKey = request.apiKey ?? configuredApiKey();
  if (!endpoint || !apiKey) return failure('not_configured', 'Image search is not configured.');
  try {
    validateEgressUrl(endpoint);
  } catch (guardErr) {
    if (guardErr instanceof EgressPolicyError) {
      return failure(
        'upstream_error',
        'The image search host is not allowed by the egress policy.',
      );
    }
    throw guardErr;
  }
  if (request.signal?.aborted) return failure('cancelled', 'The request was cancelled.');

  const timeoutMs = request.timeoutMs ?? IMAGE_SEARCH_TIMEOUT_MS;
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), timeoutMs);
  const cancel = () => controller.abort();
  request.signal?.addEventListener('abort', cancel, { once: true });
  const stopped = (): Extract<ImageSearchOutcome, { ok: false }> | null => {
    if (request.signal?.aborted) return failure('cancelled', 'The request was cancelled.');
    if (controller.signal.aborted) {
      return failure('timeout', `Image search timed out after ${timeoutMs}ms.`);
    }
    return null;
  };
  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt <= IMAGE_SEARCH_RATE_LIMIT_RETRIES; attempt += 1) {
      if (attempt > 0 && response) {
        await waitUnlessAborted(retryDelayMs(response), controller.signal);
        const halted = stopped();
        if (halted) return halted;
      }
      try {
        response = await (request.fetchImpl ?? fetch)(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(imageSearchRequestBody(request.query, request.maxResults)),
        });
      } catch (fetchErr) {
        const halted = stopped();
        if (halted) return halted;
        const message = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
        return failure('upstream_error', `Image search request failed: ${message}`);
      }
      if (response.status !== RATE_LIMITED_STATUS) break;
    }
    if (!response) return failure('upstream_error', 'The image search produced no response.');
    if (!response.ok) {
      return failure(
        response.status === RATE_LIMITED_STATUS ? 'rate_limited' : 'upstream_error',
        `The image search backend answered HTTP ${response.status}.`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return failure('upstream_error', 'The image search response was not JSON.');
    }
    const parsed = parseImageSearchResponse(body, request.maxResults);
    if (parsed.images.length === 0) {
      return failure(
        parsed.toolFailed ? 'upstream_error' : 'no_results',
        parsed.toolFailed ? 'The image search did not run.' : 'The image search found no images.',
        parsed.providerCostMicrousd,
      );
    }
    return { ok: true, images: parsed.images, providerCostMicrousd: parsed.providerCostMicrousd };
  } finally {
    clearTimeout(deadline);
    request.signal?.removeEventListener('abort', cancel);
  }
}
