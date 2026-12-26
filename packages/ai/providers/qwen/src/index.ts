/**
 * @agiworkforce/providers-qwen
 *
 * Qwen (Alibaba) provider adapter implementing `ProviderAdapter` from
 * `@agiworkforce/types`. Defaults to Alibaba Model Studio's international
 * OpenAI-compatible mode rather than the DashScope native generation API; see
 * `./base-url.ts` for why. The registry's provider-hosts.json classifies both
 * compatible-mode URLs as `endpointClass: 'modelstudio-native'`, which enables
 * native streaming-usage compat.
 *
 * MuleRouter was removed as a gateway on 2026-07-27; Qwen now reaches us
 * either direct via DashScope or through OpenRouter. `baseUrl` overrides
 * stay allowlisted to DashScope hosts and loopback only.
 *
 * @packageDocumentation
 */

import OpenAI from 'openai';
import type {
  AuthMethod,
  ChatRequest,
  ModelInfo,
  ProviderAdapter,
  ProviderAdapterConfig,
  ProviderCatalogContext,
  StreamChunk,
} from '@agiworkforce/types';
import { detectOpenAICompletionsCompat } from '@agiworkforce/provider-protocol';
import {
  classifyModelStudioError,
  toStreamErrorClassification,
  resolveValidatedBaseUrl,
  endableRequest,
  withStreamIdleWatchdog,
  PROVIDER_SDK_MAX_RETRIES,
  withReconnect,
} from '@agiworkforce/provider-runtime';
import {
  translateChatRequest,
  translateOpenAIStream,
  type OpenAIChatCompletionChunk,
} from '@agiworkforce/providers-openai';

import { QWEN_MODEL_CATALOG } from './catalog';
import { QWEN_DEFAULT_BASE_URL } from './base-url';

export {
  runQwenQuotaProbe,
  streamQwenQuotaChat,
  type QwenQuotaInput,
  type QwenQuotaProbePolicy,
  type QwenQuotaProbeResult,
} from './quota-probe';

const QWEN_ALLOWED_BASE_HOSTS: readonly string[] = [
  'dashscope.aliyuncs.com',
  'dashscope-intl.aliyuncs.com',
  'us-east-1.maas.qwencloudapi.com',
  'localhost',
  '127.0.0.1',
];

const QWEN_AUTH_METHODS: readonly AuthMethod[] = [
  {
    kind: 'api-key',
    envVar: 'QWEN_API_KEY',
    required: true,
    label: 'Qwen API Key',
  },
];

export interface QwenFallbackEndpoint {
  baseUrl: string;
  apiKey?: string;
}

export interface QwenAdapterConfig extends ProviderAdapterConfig {
  skipDiscovery?: boolean;
  fallbackEndpoints?: readonly QwenFallbackEndpoint[];
  additionalAllowedBaseUrlHosts?: readonly string[];
}

export function createQwenAdapter(config: QwenAdapterConfig = {}): ProviderAdapter {
  const { url: validatedBaseUrl } = resolveValidatedBaseUrl(config.baseUrl, QWEN_DEFAULT_BASE_URL, {
    allowedHosts: [...QWEN_ALLOWED_BASE_HOSTS, ...(config.additionalAllowedBaseUrlHosts ?? [])],
  });
  const baseUrl = validatedBaseUrl;

  const sdk = new OpenAI({
    maxRetries: PROVIDER_SDK_MAX_RETRIES,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    baseURL: baseUrl,
    fetch: withReconnect(config.fetch),
  });

  const fallbackSdks = (config.fallbackEndpoints ?? [])
    .map((endpoint) => {
      const { url } = resolveValidatedBaseUrl(endpoint.baseUrl, QWEN_DEFAULT_BASE_URL, {
        allowedHosts: [...QWEN_ALLOWED_BASE_HOSTS, ...(config.additionalAllowedBaseUrlHosts ?? [])],
      });
      return { url, apiKey: endpoint.apiKey ?? config.apiKey };
    })
    .filter((endpoint) => endpoint.url !== baseUrl)
    .map(
      (endpoint) =>
        new OpenAI({
          maxRetries: PROVIDER_SDK_MAX_RETRIES,
          ...(endpoint.apiKey ? { apiKey: endpoint.apiKey } : {}),
          baseURL: endpoint.url,
          fetch: withReconnect(config.fetch),
        }),
    );

  return {
    id: 'qwen',
    label: 'Qwen',
    auth: QWEN_AUTH_METHODS,
    config,

    async catalog(ctx?: ProviderCatalogContext): Promise<ModelInfo[]> {
      if (config.skipDiscovery) {
        return [...QWEN_MODEL_CATALOG];
      }
      try {
        const list = await sdk.models.list({ ...(ctx?.signal ? { signal: ctx.signal } : {}) });
        const ids = new Set<string>();
        for (const entry of list.data ?? []) {
          if (typeof entry.id === 'string') ids.add(entry.id);
        }
        const out: ModelInfo[] = QWEN_MODEL_CATALOG.filter(
          (m) => ids.size === 0 || ids.has(m.id),
        ).map((m) => ({ ...m }));
        for (const id of ids) {
          if (!out.some((m) => m.id === id)) {
            out.push({ id, provider: 'qwen' });
          }
        }
        return out;
      } catch {
        return [...QWEN_MODEL_CATALOG];
      }
    },

    async *stream(req: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
      const detected = detectOpenAICompletionsCompat({
        provider: 'qwen',
        baseUrl,
        id: req.model,
      });

      const endpoints = [sdk, ...fallbackSdks];
      let yielded = false;

      for (let attempt = 0; attempt < endpoints.length; attempt++) {
        const client = endpoints[attempt]!;
        try {
          const params = translateChatRequest(req, {
            compat: detected.defaults,
            provider: 'qwen',
          });
          if (req.thinking?.type === 'disabled') {
            (params as unknown as Record<string, unknown>)['enable_thinking'] = false;
          }
          const request = endableRequest(signal);
          const sdkStream = await client.chat.completions.create(
            params as unknown as Parameters<typeof client.chat.completions.create>[0],
            { signal: request.signal },
          );
          const watched = withStreamIdleWatchdog(
            translateOpenAIStream(sdkStream as unknown as AsyncIterable<OpenAIChatCompletionChunk>),
            { request },
          );
          for await (const chunk of watched) {
            yielded = true;
            yield chunk;
          }
          return;
        } catch (err) {
          const classified = classifyModelStudioError(err);
          // A region that took the request and went quiet may still bill it, so no other one gets it.
          const tookTheRequest =
            classified.category === 'api_timeout' && classified.sameRouteSpent === true;
          if (
            !yielded &&
            classified.retryable &&
            !tookTheRequest &&
            attempt < endpoints.length - 1
          ) {
            continue;
          }
          yield {
            type: 'error',
            message: classified.message,
            ...(classified.status !== undefined ? { code: String(classified.status) } : {}),
            retryable: classified.retryable,
            ...(classified.retryAfterSeconds !== undefined
              ? { retryAfterSeconds: classified.retryAfterSeconds }
              : {}),
            classification: toStreamErrorClassification(classified),
          };
          yield { type: 'stop', reason: 'error' };
          return;
        }
      }
    },
  };
}

export { QWEN_MODEL_CATALOG } from './catalog';
export { QWEN_DEFAULT_BASE_URL, QWEN_US_BASE_URL } from './base-url';
