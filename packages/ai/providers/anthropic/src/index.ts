/**
 * @agiworkforce/providers-anthropic
 *
 * Anthropic Claude provider adapter implementing `ProviderAdapter` from
 * `@agiworkforce/types`. Wraps the official `@anthropic-ai/sdk` for the wire
 * (streaming SSE, retries, error handling), and uses
 * `@agiworkforce/provider-protocol` for cross-vendor payload policy.
 *
 * Design choices:
 *   - Vendor SDK handles HTTP/SSE so we don't reinvent transport.
 *   - We translate `ChatRequest` → SDK params, then mutate the SDK params via
 *     `applyAnthropicPayloadPolicyToParams` for cache_control + service_tier.
 *   - Stream events from the SDK are translated to AGI Workforce's canonical
 *     `StreamChunk` discriminated union.
 *
 * @packageDocumentation
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  chooseCacheLifetime,
  getModelMetadataById,
  type PromptCacheLifetimePrices,
} from '@agiworkforce/types';
import type {
  AuthMethod,
  ChatRequest,
  ModelInfo,
  ProviderAdapter,
  ProviderAdapterConfig,
  ProviderCatalogContext,
  ReplayPolicyContext,
  StreamChunk,
} from '@agiworkforce/types';
import {
  applyAnthropicPayloadPolicyToParams,
  resolveAnthropicPayloadPolicy,
} from '@agiworkforce/provider-protocol';

import {
  classifyError,
  toStreamErrorClassification,
  endableRequest,
  type EndableRequest,
  withStreamIdleWatchdog,
  parseRetryAfterFromError,
  PROVIDER_SDK_MAX_RETRIES,
  withReconnect,
} from '@agiworkforce/provider-runtime';

import { ANTHROPIC_MODEL_CATALOG } from './catalog';
import {
  finalizeAnthropicCacheBreakpoints,
  payloadHasCacheBreakpoints,
  stripAnthropicCacheBreakpoints,
} from './cache-breakpoints';
import {
  anthropicPromptCachePlan,
  anthropicSharedToolCount,
  translateChatRequest,
} from './translate';
import { translateAnthropicStream } from './stream';
import { buildAnthropicReplayPolicy } from './replay-policy';
import {
  ANTHROPIC_THINKING_BINDING_BETA,
  refusedReplayedThinking,
  refusedThinkingBinding,
  removeThinkingBinding,
  sendsThinkingBinding,
  stripReplayedThinking,
} from './thinking-binding';

const ANTHROPIC_AUTH_METHODS: readonly AuthMethod[] = [
  {
    kind: 'api-key',
    envVar: 'ANTHROPIC_API_KEY',
    required: true,
    label: 'Anthropic API Key',
  },
];

export interface AnthropicAdapterConfig extends ProviderAdapterConfig {
  enableCacheControl?: boolean;
  cacheRetention?: 'short' | 'long' | 'none';
  serviceTier?: 'auto' | 'standard_only';
  betaFeatures?: string[];
  extraHeaders?: Record<string, string>;
}

export const ANTHROPIC_FAST_MODE_BETA = 'fast-mode-2026-02-01';
export const ANTHROPIC_PER_MESSAGE_EFFORT_BETA = 'mid-conversation-output-config-2026-07-01';

const ANTHROPIC_FIRST_PARTY_HOST = 'api.anthropic.com';

function isFirstPartyHost(baseUrl: string | undefined): boolean {
  if (baseUrl === undefined) return true;
  try {
    return new URL(baseUrl).hostname.toLowerCase() === ANTHROPIC_FIRST_PARTY_HOST;
  } catch {
    return false;
  }
}

/**
 * Anthropic documents prompt caching on its own API as eligible under zero
 * data retention except for its Covered Models, which the catalog marks per
 * row. Any other host follows its own terms, and a row without the flag is not
 * eligible.
 */
function cachesUnderZeroRetention(model: string, baseUrl: string | undefined): boolean {
  if (!isFirstPartyHost(baseUrl)) return false;
  const metadata: object | null = getModelMetadataById(model);
  return (
    metadata !== null &&
    'zeroRetentionPromptCache' in metadata &&
    metadata.zeroRetentionPromptCache === true
  );
}

/**
 * A 400 that names the cache markers: an hour-long entry after a five-minute
 * one, a fifth breakpoint, or a host that does not take `cache_control` or its
 * `ttl`. Caching is a price, never a precondition, so such a request is sent
 * again without markers rather than failed.
 */
function anthropicCachePrices(model: string): PromptCacheLifetimePrices | undefined {
  const metadata = getModelMetadataById(model);
  const read = metadata?.cached_input;
  const shortWrite = metadata?.cached_write;
  const longWrite = metadata?.cached_write_1h;
  return read !== undefined && shortWrite !== undefined && longWrite !== undefined
    ? { read, shortWrite, longWrite }
    : undefined;
}

/**
 * The lifetime of each stable layer, from how often the surface saw it needed
 * afresh lately; without that signal the policy's own TTL stands.
 */
function cacheLifetimes(
  req: ChatRequest,
): { shared: 'short' | 'long'; personal: 'short' | 'long' } | undefined {
  if (!req.promptCache?.recentSessions) return undefined;
  const prices = anthropicCachePrices(req.model);
  const personal = chooseCacheLifetime(req, 'personal', prices);
  // An hour-long entry must come before every five-minute one, and the shared
  // prefix renders first, so a returning user's hour-long write takes the
  // shared prefix with it. Under steady traffic that prefix is read, never
  // written, so the label costs nothing there.
  const shared = personal === 'long' ? 'long' : chooseCacheLifetime(req, 'shared', prices);
  return { shared, personal };
}

function refusedCacheMarkers(err: unknown): boolean {
  const classified = classifyError(err);
  return classified.status === 400 && /cache_control|\bttl\b/iu.test(classified.message);
}

export function createAnthropicAdapter(config: AnthropicAdapterConfig = {}): ProviderAdapter {
  const defaultHeaders = {
    ...(config.betaFeatures && config.betaFeatures.length > 0
      ? { 'anthropic-beta': config.betaFeatures.join(',') }
      : {}),
    ...config.extraHeaders,
  };
  const sdk = new Anthropic({
    maxRetries: PROVIDER_SDK_MAX_RETRIES,
    openTelemetry: false,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
    fetch: withReconnect(config.fetch),
    ...(Object.keys(defaultHeaders).length > 0
      ? {
          defaultHeaders,
        }
      : {}),
  });

  return {
    id: 'anthropic',
    label: 'Anthropic',
    auth: ANTHROPIC_AUTH_METHODS,
    config,

    async catalog(_ctx?: ProviderCatalogContext): Promise<ModelInfo[]> {
      return [...ANTHROPIC_MODEL_CATALOG];
    },

    buildReplayPolicy(_ctx: ReplayPolicyContext) {
      return buildAnthropicReplayPolicy();
    },

    async *stream(req: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
      const cacheOptions = {
        zeroRetentionCaching: cachesUnderZeroRetention(req.model, config.baseUrl),
        firstPartyHost: isFirstPartyHost(config.baseUrl),
      };
      const translated = translateChatRequest(req, cacheOptions);

      const policy = resolveAnthropicPayloadPolicy({
        api: 'anthropic-messages',
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
        ...(config.cacheRetention ? { cacheRetention: config.cacheRetention } : {}),
        ...(config.enableCacheControl !== undefined
          ? { enableCacheControl: config.enableCacheControl }
          : {}),
        provider: 'anthropic',
        ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}),
      });

      const payload = translated as unknown as Record<string, unknown>;
      applyAnthropicPayloadPolicyToParams(
        payload,
        policy,
        cacheLifetimes(req),
        anthropicSharedToolCount(req),
      );
      finalizeAnthropicCacheBreakpoints(
        payload,
        anthropicPromptCachePlan(req, cacheOptions),
        req.promptCache?.reuse,
        req.promptCache?.recentSessions !== undefined,
      );

      // Read per attempt: a retry may have taken the binding control off the payload.
      const requestOptions = (request: EndableRequest) => {
        const requestBetas = [
          ...(translated.speed === 'fast' ? [ANTHROPIC_FAST_MODE_BETA] : []),
          ...(translated.messages.some((message) => 'output_config' in message)
            ? [ANTHROPIC_PER_MESSAGE_EFFORT_BETA]
            : []),
          ...(sendsThinkingBinding(payload) ? [ANTHROPIC_THINKING_BINDING_BETA] : []),
        ];
        return requestBetas.length > 0
          ? {
              signal: request.signal,
              headers: {
                'anthropic-beta': [...(config.betaFeatures ?? []), ...requestBetas].join(','),
              },
            }
          : { signal: request.signal };
      };

      let mayRetryWithoutCache = payloadHasCacheBreakpoints(payload);
      for (;;) {
        let yielded = false;
        try {
          const request = endableRequest(signal);
          const sdkStream = sdk.messages.stream(
            translated as unknown as Anthropic.MessageStreamParams,
            requestOptions(request),
          );
          const watched = withStreamIdleWatchdog(translateAnthropicStream(sdkStream), { request });
          for await (const chunk of watched) {
            yielded = true;
            yield chunk;
          }
          return;
        } catch (err) {
          if (!yielded && mayRetryWithoutCache && refusedCacheMarkers(err)) {
            mayRetryWithoutCache = false;
            stripAnthropicCacheBreakpoints(payload);
            continue;
          }
          if (!yielded && sendsThinkingBinding(payload) && refusedThinkingBinding(err)) {
            removeThinkingBinding(payload);
            continue;
          }
          if (!yielded && refusedReplayedThinking(err) && stripReplayedThinking(payload)) {
            continue;
          }
          const classified = classifyError(err);
          const retryAfterSeconds = classified.retryAfterSeconds ?? parseRetryAfterFromError(err);
          yield {
            type: 'error',
            message: classified.message,
            ...(classified.status !== undefined ? { code: String(classified.status) } : {}),
            retryable: classified.retryable,
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            classification: toStreamErrorClassification(classified),
          };
          yield { type: 'stop', reason: 'error' };
          return;
        }
      }
    },
  };
}

export { ANTHROPIC_MODEL_CATALOG } from './catalog';
export { translateChatRequest } from './translate';
export { translateAnthropicStream } from './stream';
export { buildAnthropicReplayPolicy } from './replay-policy';
export { ANTHROPIC_THINKING_BINDING_BETA } from './thinking-binding';
