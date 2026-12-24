import 'server-only';

import {
  buildAnthropicAdapter,
  buildGoogleAdapter,
  buildOpenAIAdapter,
  buildMinimaxAdapter,
  buildMoonshotAdapter,
  buildZhipuAdapter,
  buildQwenAdapter,
  buildOpenRouterAdapter,
  buildDeepSeekAdapter,
  buildXAIAdapter,
  buildPerplexityAdapter,
  buildGroqAdapter,
  buildNvidiaNimAdapter,
  buildVercelGatewayAdapter,
} from './adapter-factory';
import {
  buildAnthropicChatRequest,
  buildGoogleChatRequest,
  buildOpenAIChatRequest,
  computeAnthropicCacheConfig,
  buildChatCompletionsRequest,
} from './canonical-request';
import {
  toUpstreamError,
  toGoogleUpstreamError,
  toOpenAIUpstreamError,
  toMinimaxUpstreamError,
  toMoonshotUpstreamError,
  toZhipuUpstreamError,
  toQwenUpstreamError,
  toOpenRouterUpstreamError,
  toDeepSeekUpstreamError,
  toXAIUpstreamError,
  toPerplexityUpstreamError,
  toGroqUpstreamError,
  toNvidiaNimUpstreamError,
  toVercelGatewayUpstreamError,
  makeUpstreamErrorMapper,
} from './adapter-errors';
import { buildProtocolRouteAdapter } from '@/lib/services/provider-adapter-service';
import { buildGatewayRouteAdapter, gatewayRoutesEnabled } from '@/lib/services/gateway-routing';
import { listGatewayRoutes, listProtocolRoutes } from '@agiworkforce/types';
import type {
  ChatRequest,
  HarnessProtocol,
  ProviderAdapter,
  StreamChunk,
} from '@agiworkforce/types';
import type { ProcessedRequest } from './request-processor';

interface AdapterProviderEntry {
  buildAdapter: (processed: ProcessedRequest) => ProviderAdapter;
  buildChatRequest: (processed: ProcessedRequest) => ChatRequest;
  mapError: (chunk: Extract<StreamChunk, { type: 'error' }>) => Error;
  wireMode: 'legacy-web' | 'openai-passthrough';
}

const PROTOCOL_WIRE: Readonly<
  Record<
    Exclude<HarnessProtocol, 'provider_native'>,
    Pick<AdapterProviderEntry, 'buildChatRequest' | 'wireMode'> & { anthropicCache: boolean }
  >
> = {
  openai_chat: {
    buildChatRequest: buildChatCompletionsRequest,
    wireMode: 'openai-passthrough',
    anthropicCache: false,
  },
  openai_responses: {
    buildChatRequest: buildOpenAIChatRequest,
    wireMode: 'openai-passthrough',
    anthropicCache: false,
  },
  anthropic_messages: {
    buildChatRequest: buildAnthropicChatRequest,
    wireMode: 'legacy-web',
    anthropicCache: true,
  },
  gemini_native: {
    buildChatRequest: buildGoogleChatRequest,
    wireMode: 'legacy-web',
    anthropicCache: false,
  },
};

function protocolRouteProviders(): Record<string, AdapterProviderEntry> {
  const entries: Record<string, AdapterProviderEntry> = {};
  for (const route of listProtocolRoutes()) {
    if (entries[route.provider]) continue;
    const wire = PROTOCOL_WIRE[route.protocol];
    const { provider } = route;
    entries[provider] = {
      buildAdapter: (processed) =>
        buildProtocolRouteAdapter(
          provider,
          wire.anthropicCache ? { anthropicCache: computeAnthropicCacheConfig(processed) } : {},
        ),
      buildChatRequest: wire.buildChatRequest,
      mapError: makeUpstreamErrorMapper(provider),
      wireMode: wire.wireMode,
    };
  }
  return entries;
}

function gatewayRouteProviders(): Record<string, AdapterProviderEntry> {
  if (!gatewayRoutesEnabled()) return {};
  const entries: Record<string, AdapterProviderEntry> = {};
  for (const route of listGatewayRoutes()) {
    if (entries[route.provider]) continue;
    const wire = PROTOCOL_WIRE[route.protocol];
    const { provider } = route;
    entries[provider] = {
      buildAdapter: (processed) =>
        buildGatewayRouteAdapter(
          provider,
          wire.anthropicCache ? { anthropicCache: computeAnthropicCacheConfig(processed) } : {},
        ),
      buildChatRequest: wire.buildChatRequest,
      mapError: makeUpstreamErrorMapper(provider),
      wireMode: wire.wireMode,
    };
  }
  return entries;
}

const BESPOKE_ADAPTER_PROVIDERS: Record<string, AdapterProviderEntry> = {
  anthropic: {
    buildAdapter: buildAnthropicAdapter,
    buildChatRequest: buildAnthropicChatRequest,
    mapError: toUpstreamError,
    wireMode: 'legacy-web',
  },
  google: {
    buildAdapter: buildGoogleAdapter,
    buildChatRequest: buildGoogleChatRequest,
    mapError: toGoogleUpstreamError,
    wireMode: 'legacy-web',
  },
  openai: {
    buildAdapter: buildOpenAIAdapter,
    buildChatRequest: buildOpenAIChatRequest,
    mapError: toOpenAIUpstreamError,
    wireMode: 'openai-passthrough',
  },
  minimax: {
    buildAdapter: buildMinimaxAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toMinimaxUpstreamError,
    wireMode: 'openai-passthrough',
  },
  moonshot: {
    buildAdapter: buildMoonshotAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toMoonshotUpstreamError,
    wireMode: 'openai-passthrough',
  },
  zhipu: {
    buildAdapter: buildZhipuAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toZhipuUpstreamError,
    wireMode: 'openai-passthrough',
  },
  qwen: {
    buildAdapter: buildQwenAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toQwenUpstreamError,
    wireMode: 'openai-passthrough',
  },
  openrouter: {
    buildAdapter: buildOpenRouterAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toOpenRouterUpstreamError,
    wireMode: 'openai-passthrough',
  },
  deepseek: {
    buildAdapter: buildDeepSeekAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toDeepSeekUpstreamError,
    wireMode: 'openai-passthrough',
  },
  xai: {
    buildAdapter: buildXAIAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toXAIUpstreamError,
    wireMode: 'openai-passthrough',
  },
  perplexity: {
    buildAdapter: buildPerplexityAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toPerplexityUpstreamError,
    wireMode: 'openai-passthrough',
  },
  groq: {
    buildAdapter: buildGroqAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toGroqUpstreamError,
    wireMode: 'openai-passthrough',
  },
  nvidia_nim: {
    buildAdapter: buildNvidiaNimAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toNvidiaNimUpstreamError,
    wireMode: 'openai-passthrough',
  },
  vercel_gateway: {
    buildAdapter: buildVercelGatewayAdapter,
    buildChatRequest: buildChatCompletionsRequest,
    mapError: toVercelGatewayUpstreamError,
    wireMode: 'openai-passthrough',
  },
};

let adapterProvidersTable: Record<string, AdapterProviderEntry> | null = null;

const PROMOTION_CREDENTIAL_PROVIDERS: ReadonlySet<string> = new Set(['anthropic']);

function refusingForeignPromotionCredential(
  provider: string,
  entry: AdapterProviderEntry,
): AdapterProviderEntry {
  if (PROMOTION_CREDENTIAL_PROVIDERS.has(provider)) return entry;
  return {
    ...entry,
    buildAdapter: (processed) => {
      if (processed.freeTrial?.promotion?.isolated) {
        throw new Error(
          `Provider "${provider}" cannot carry the promotion credential this turn reserved on.`,
        );
      }
      return entry.buildAdapter(processed);
    },
  };
}

function adapterProvidersOnce(): Record<string, AdapterProviderEntry> {
  adapterProvidersTable ??= Object.fromEntries(
    Object.entries({
      ...protocolRouteProviders(),
      ...gatewayRouteProviders(),
      ...BESPOKE_ADAPTER_PROVIDERS,
    }).map(([provider, entry]) => [provider, refusingForeignPromotionCredential(provider, entry)]),
  );
  return adapterProvidersTable;
}

export const ADAPTER_PROVIDERS: Record<string, AdapterProviderEntry> = new Proxy(
  {} as Record<string, AdapterProviderEntry>,
  {
    get: (_target, key) => (typeof key === 'string' ? adapterProvidersOnce()[key] : undefined),
    has: (_target, key) => typeof key === 'string' && key in adapterProvidersOnce(),
    ownKeys: () => Reflect.ownKeys(adapterProvidersOnce()),
    getOwnPropertyDescriptor: (_target, key) => {
      const descriptor = Object.getOwnPropertyDescriptor(adapterProvidersOnce(), key);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
  },
);

export function resolveWireMode(provider: string): AdapterProviderEntry['wireMode'] {
  const entry = ADAPTER_PROVIDERS[provider];
  if (!entry) {
    throw new Error(`Provider "${provider}" is not registered in ADAPTER_PROVIDERS.`);
  }
  return entry.wireMode;
}
