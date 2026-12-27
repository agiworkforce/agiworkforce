import 'server-only';

import { ProviderConfigurationError } from './provider-configuration-error';

import { getOptionalEnv } from '@shared/utils/env';
import { logger } from '@/lib/logger';
import { validateBaseUrl, ALLOWED_MANAGED_PROVIDER_HOSTS } from '@agiworkforce/provider-runtime';
import {
  buildGatewayRouteAdapter,
  gatewayRoutesEnabled,
  hasGatewayRouteCredentials,
  listCredentialedGatewayProviderIds,
} from './gateway-routing';
import {
  createProviderAdapter,
  QWEN_US_BASE_URL,
  ZHIPU_INTERNATIONAL_BASE_URL,
  type ProviderAdapterConfigMap,
  type ProviderAdapterId,
} from '@agiworkforce/providers-factory';
import { getModelMetadataById, listProtocolRoutes } from '@agiworkforce/types';
import { dispatchProviderForRoute, validateRouteSelection } from './aggregator-routing';
import type {
  HarnessProtocol,
  ProtocolHarness,
  ProviderAdapter,
  StreamChunk,
  StreamChunkErrorClassification,
} from '@agiworkforce/types';

const SERVER_PROVIDER_CONFIG: Readonly<
  Record<string, { envPrefix: string; adapterId: ProviderAdapterId }>
> = {
  anthropic: { envPrefix: 'ANTHROPIC', adapterId: 'anthropic' },
  google: { envPrefix: 'GOOGLE', adapterId: 'google' },
  openai: { envPrefix: 'OPENAI', adapterId: 'openai' },
  minimax: { envPrefix: 'MINIMAX', adapterId: 'minimax' },
  moonshot: { envPrefix: 'MOONSHOT', adapterId: 'moonshot' },
  zhipu: { envPrefix: 'ZHIPU', adapterId: 'zhipu' },
  // Its own key and address, never QWEN_API_KEY: that one belongs to the Singapore region the free
  // quota lane uses, and managed Qwen chat runs in the United States only.
  qwen: { envPrefix: 'QWEN_US', adapterId: 'qwen' },
  openrouter: { envPrefix: 'OPENROUTER', adapterId: 'open_router' },
  deepseek: { envPrefix: 'DEEPSEEK', adapterId: 'deepseek' },
  xai: { envPrefix: 'XAI', adapterId: 'xai' },
  perplexity: { envPrefix: 'PERPLEXITY', adapterId: 'perplexity' },
  groq: { envPrefix: 'GROQ', adapterId: 'groq' },
  nvidia_nim: { envPrefix: 'NVIDIA_NIM', adapterId: 'nvidia_nim' },
  workers_ai: { envPrefix: 'WORKERS_AI', adapterId: 'workers_ai' },
  vercel_gateway: { envPrefix: 'VERCEL_GATEWAY', adapterId: 'vercel_gateway' },
};

const PROVIDER_API_KEY_ENV_KEYS: Readonly<Record<string, readonly string[]>> = {
  google: ['GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY', 'GEMINI_API_KEY'],
  nvidia_nim: ['NVIDIA_NIM_API_KEY', 'NVIDIA_API_KEY'],
  workers_ai: ['WORKERS_AI_API_KEY', 'CLOUDFLARE_API_TOKEN'],
  // A static key wins over the OIDC token, matching @ai-sdk/gateway's own
  // precedence: VERCEL_OIDC_TOKEN is provisioned by `vercel link` and rotates,
  // so it is the development fallback, not the server default.
  vercel_gateway: [
    'VERCEL_GATEWAY_API_KEY',
    'VERCEL_AI_GATEWAY_API_KEY',
    'AI_GATEWAY_API_KEY',
    'VERCEL_OIDC_TOKEN',
  ],
};

const PROTOCOL_ROUTE_HARNESSES: ReadonlyMap<string, ProtocolHarness> = (() => {
  const byProvider = new Map<string, ProtocolHarness>();
  for (const route of listProtocolRoutes()) {
    const existing = byProvider.get(route.provider);
    if (existing && existing.harnessId !== route.harnessId) {
      throw new Error(
        `Provider "${route.provider}" declares two protocol harnesses (${existing.harnessId}, ${route.harnessId})`,
      );
    }
    byProvider.set(route.provider, route);
  }
  return byProvider;
})();

/**
 * Managed OpenRouter traffic asks OpenRouter to try the cheapest host serving
 * the model first. The registry prices the OpenRouter route at that host, and
 * the request builder pairs this with a max_price ceiling from the same sheet.
 *
 * Every managed chat request this adapter sends to OpenRouter denies data
 * collection (D-2026-09-15-06). OpenRouter allows it unless the request says
 * otherwise, so the denial is a required preference that request metadata
 * cannot relax, not a default. Media routes that post to OpenRouter by direct
 * fetch do not pass through here.
 */
type OpenRouterProviderRoutingPreferences = NonNullable<
  ProviderAdapterConfigMap['open_router']['providerRouting']
>;
type VercelGatewayProviderOptions = NonNullable<
  ProviderAdapterConfigMap['vercel_gateway']['providerOptions']
>;
const OPENROUTER_MANAGED_PROVIDER_ROUTING: OpenRouterProviderRoutingPreferences = { sort: 'price' };
const OPENROUTER_MANAGED_REQUIRED_PROVIDER_ROUTING: OpenRouterProviderRoutingPreferences = {
  dataCollection: 'deny',
};
const VERCEL_GATEWAY_MANAGED_PROVIDER_OPTIONS: VercelGatewayProviderOptions = { sort: 'cost' };

export interface ServerProviderAdapterOptions {
  anthropicCache?: Readonly<
    Pick<ProviderAdapterConfigMap['anthropic'], 'enableCacheControl' | 'cacheRetention'>
  >;
  openRouterCacheRetention?: 'none' | 'short' | 'long';
  /** A credential this turn already resolved, used in place of the deployment's own key. */
  apiKey?: string;
}

function resolveServerProviderApiKey(providerId: string): string | undefined {
  const envPrefix = SERVER_PROVIDER_CONFIG[providerId]?.envPrefix;
  if (!envPrefix) return undefined;
  const apiKeyEnvKeys = PROVIDER_API_KEY_ENV_KEYS[providerId] ?? [`${envPrefix}_API_KEY`];
  for (const envKey of apiKeyEnvKeys) {
    const apiKey = getOptionalEnv(envKey);
    if (apiKey) return apiKey;
  }
  return undefined;
}

/** Providers whose adapter defaults to a region managed traffic must not use. */
function managedProviderBaseUrl(providerId: string): string | undefined {
  if (providerId === 'qwen') return QWEN_US_BASE_URL;
  if (providerId === 'zhipu') return ZHIPU_INTERNATIONAL_BASE_URL;
  return undefined;
}

const THIS_MACHINE = ['localhost', '127.0.0.1'] as const;

/**
 * Where a provider's configured address may point. A provider pinned to a region may only stay on
 * that region's host, or on this machine, where a stand-in for it runs: the shared list also holds
 * its mainland China and Singapore addresses, which are for a person's own key.
 */
function allowedManagedHosts(providerId: string): ReadonlySet<string> {
  const pinned = managedProviderBaseUrl(providerId);
  return pinned
    ? new Set([new URL(pinned).hostname, ...THIS_MACHINE])
    : ALLOWED_MANAGED_PROVIDER_HOSTS;
}

function configuredProviderUrl(providerId: string, envKey: string): string | undefined {
  const candidate = getOptionalEnv(envKey);
  if (!candidate) return undefined;
  const validated = validateBaseUrl(candidate, { allowedHosts: allowedManagedHosts(providerId) });
  if (validated.ok) return validated.url;
  logger.warn(
    { providerId, envKey, reason: validated.reason, host: validated.hostname },
    'Ignoring a provider address that managed traffic may not use',
  );
  return undefined;
}

function resolveServerProviderBaseUrl(providerId: string, envPrefix: string): string | undefined {
  return (
    configuredProviderUrl(providerId, `${envPrefix}_BASE_URL`) ?? managedProviderBaseUrl(providerId)
  );
}

export interface ServerProviderCredentials {
  apiKey: string;
  baseUrl?: string;
}

export function resolveServerProviderCredentials(
  providerId: string,
): ServerProviderCredentials | null {
  const providerConfig = SERVER_PROVIDER_CONFIG[providerId];
  const apiKey = resolveServerProviderApiKey(providerId);
  if (!providerConfig || !apiKey) return null;
  const baseUrl = resolveServerProviderBaseUrl(providerId, providerConfig.envPrefix);
  return { apiKey, ...(baseUrl ? { baseUrl } : {}) };
}

export function hasServerProviderKey(providerId: string): boolean {
  return resolveServerProviderApiKey(providerId) !== undefined;
}

export function listAvailableManagedProviderIds(): ReadonlySet<string> {
  const available = new Set<string>();
  for (const [providerId, config] of Object.entries(SERVER_PROVIDER_CONFIG)) {
    if (hasServerProviderKey(providerId)) available.add(config.adapterId);
  }
  if (gatewayRoutesEnabled()) {
    for (const providerId of listCredentialedGatewayProviderIds()) available.add(providerId);
  }
  return available;
}

const DEFAULT_ROUTE_SELECTION_TRUST_MODE = 'managed_cloud';

export interface RouteSelectionContext {
  trustMode?: string;
  hasUserProviderKey?: boolean;
}

/**
 * The provider a model dispatches through: the selected route's dispatch
 * provider, or the catalog provider's own. Never a silent substitute: a route
 * that cannot be dispatched (a rejected selection, a vendor with no key) is the
 * caller's clear error to return, not a reason to send the request through a
 * gateway nobody admitted. Managed callers dispatch the route admission chose
 * (`dispatchProviderForSelectedRoute`) and do not need this at all.
 */
export function resolveProviderFromModel(
  model: string,
  selectedRouteId?: string,
  routeContext: RouteSelectionContext = {},
): string {
  const metadata = getModelMetadataById(model);
  if (!metadata) {
    throw new Error('Model is not registered in the canonical model catalog');
  }

  if (selectedRouteId) {
    const validation = validateRouteSelection(selectedRouteId, {
      modelId: metadata.id,
      trustMode: routeContext.trustMode ?? DEFAULT_ROUTE_SELECTION_TRUST_MODE,
      hasUserProviderKey: routeContext.hasUserProviderKey ?? false,
    });
    const selectedProvider = validation.ok ? dispatchProviderForRoute(selectedRouteId) : undefined;
    if (!selectedProvider) {
      throw new Error(
        `The selected route ${selectedRouteId} cannot serve ${metadata.id} (${validation.reason ?? 'no dispatch provider'})`,
      );
    }
    return selectedProvider;
  }

  return metadata.provider === 'open_router' ? 'openrouter' : metadata.provider;
}

export function toGenericUpstreamError(
  providerId: string,
  chunk: Extract<StreamChunk, { type: 'error' }>,
): Error {
  const status = chunk.code ? Number(chunk.code) : undefined;
  const label = status !== undefined && Number.isFinite(status) ? `(${status})` : '(unknown)';
  const error = new Error(`${providerId} API error ${label}: ${chunk.message}`) as Error & {
    classification?: StreamChunkErrorClassification;
  };
  // The message above is free text and an attachment filename can reach it, so
  // the classifier must not have to re-derive the taxonomy from it. See the
  // field's contract on `StreamChunkErrorClassification`.
  if (chunk.classification) error.classification = chunk.classification;
  return error;
}

function resolveProtocolRouteBaseUrl(harness: ProtocolHarness): string {
  const validated = validateBaseUrl(harness.baseUrl, {
    allowedHosts: ALLOWED_MANAGED_PROVIDER_HOSTS,
  });
  if (!validated.ok) {
    throw new Error(
      `Harness "${harness.harnessId}" declares base URL host ${validated.hostname ?? harness.baseUrl}, which the managed egress allowlist refuses (${validated.reason}).`,
    );
  }
  return validated.url;
}

const PROTOCOL_ROUTE_BUILDERS: Readonly<
  Record<
    Exclude<HarnessProtocol, 'provider_native'>,
    (
      harness: ProtocolHarness,
      apiKey: string,
      baseUrl: string,
      options: ServerProviderAdapterOptions,
    ) => ProviderAdapter
  >
> = {
  openai_chat: (harness, apiKey, baseUrl) =>
    createProviderAdapter('openai_compat', {
      apiKey,
      baseUrl,
      providerId: harness.provider,
      label: harness.provider,
      apiKeyEnvVar: harness.apiKeyEnv,
      skipDiscovery: true,
    }),
  openai_responses: (_harness, apiKey, baseUrl) =>
    createProviderAdapter('openai', { apiKey, baseUrl }),
  anthropic_messages: (_harness, apiKey, baseUrl, options) =>
    createProviderAdapter('anthropic', { apiKey, baseUrl, ...options.anthropicCache }),
  gemini_native: (_harness, apiKey, baseUrl) =>
    createProviderAdapter('google', { apiKey, baseUrl }),
};

export function getProtocolRouteHarness(providerId: string): ProtocolHarness | null {
  return PROTOCOL_ROUTE_HARNESSES.get(providerId) ?? null;
}

export function buildProtocolRouteAdapter(
  providerId: string,
  options: ServerProviderAdapterOptions = {},
): ProviderAdapter {
  const harness = PROTOCOL_ROUTE_HARNESSES.get(providerId);
  if (!harness) {
    throw new Error(`Provider "${providerId}" declares no protocol route.`);
  }
  const apiKey = getOptionalEnv(harness.apiKeyEnv);
  if (!apiKey) {
    throw new ProviderConfigurationError(
      `Provider "${providerId}" is not configured. ` +
        `Please ensure the ${harness.apiKeyEnv} environment variable is set. ` +
        'Check your .env.local file or deployment environment variables.',
    );
  }
  return PROTOCOL_ROUTE_BUILDERS[harness.protocol](
    harness,
    apiKey,
    resolveProtocolRouteBaseUrl(harness),
    options,
  );
}

export function buildServerProviderAdapter(
  providerId: string,
  options: ServerProviderAdapterOptions = {},
): ProviderAdapter {
  const providerConfig = SERVER_PROVIDER_CONFIG[providerId];
  if (!providerConfig) {
    if (gatewayRoutesEnabled() && hasGatewayRouteCredentials(providerId)) {
      return buildGatewayRouteAdapter(providerId);
    }
    throw new Error(`Provider "${providerId}" is not supported.`);
  }
  const { adapterId, envPrefix } = providerConfig;

  const apiKey = options.apiKey ?? resolveServerProviderApiKey(providerId);
  if (!apiKey) {
    if (providerId === 'google') {
      throw new ProviderConfigurationError(
        'Provider "google" is not configured. ' +
          'Please set GOOGLE_API_KEY (or GEMINI_API_KEY). ' +
          'Check your .env.local file or deployment environment variables.',
      );
    }
    throw new ProviderConfigurationError(
      `Provider "${providerId}" is not configured. ` +
        `Please ensure the ${envPrefix}_API_KEY environment variable is set. ` +
        'Check your .env.local file or deployment environment variables.',
    );
  }

  const baseUrl = resolveServerProviderBaseUrl(providerId, envPrefix);

  const baseConfig = { apiKey, ...(baseUrl ? { baseUrl } : {}) };
  if (providerId === 'anthropic' && options.anthropicCache) {
    return createProviderAdapter('anthropic', { ...baseConfig, ...options.anthropicCache });
  }
  if (adapterId === 'open_router') {
    return createProviderAdapter('open_router', {
      ...baseConfig,
      providerRouting: OPENROUTER_MANAGED_PROVIDER_ROUTING,
      requiredProviderRouting: OPENROUTER_MANAGED_REQUIRED_PROVIDER_ROUTING,
      ...(options.openRouterCacheRetention !== undefined
        ? { anthropicCacheRetention: options.openRouterCacheRetention }
        : {}),
    });
  }
  if (adapterId === 'vercel_gateway') {
    return createProviderAdapter('vercel_gateway', {
      ...baseConfig,
      providerOptions: VERCEL_GATEWAY_MANAGED_PROVIDER_OPTIONS,
    });
  }
  if (providerId === 'openai') {
    return createProviderAdapter('openai', {
      ...baseConfig,
      onResponsesDiagnostics(responses) {
        logger.info({ providerId: 'openai', responses }, 'OpenAI Responses request completed');
      },
    });
  }
  if (providerId === 'qwen') {
    const fallbackUrl = configuredProviderUrl(providerId, 'QWEN_FALLBACK_BASE_URL');
    if (fallbackUrl) {
      const fallbackKey = getOptionalEnv('QWEN_FALLBACK_API_KEY');
      return createProviderAdapter('qwen', {
        ...baseConfig,
        fallbackEndpoints: [
          { baseUrl: fallbackUrl, ...(fallbackKey ? { apiKey: fallbackKey } : {}) },
        ],
      });
    }
  }
  return createProviderAdapter(adapterId, baseConfig);
}
