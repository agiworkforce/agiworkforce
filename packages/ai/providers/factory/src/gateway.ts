import { createAnthropicAdapter } from '@agiworkforce/providers-anthropic';
import { createOpenAICompatAdapter } from '@agiworkforce/providers-openai';
import type { ModelInfo, Provider, ProviderAdapter } from '@agiworkforce/types';
import { withNormalizedConversation } from './conversation-sequence';

export type GatewayProtocol = 'openai_chat_completions' | 'anthropic_messages';

export interface GatewayModelsSource {
  kind: 'static' | 'remote';
  path?: string;
  requiresKey?: boolean;
}

export interface GatewayPricingSource {
  kind: 'static' | 'remote';
  path?: string;
}

export interface GatewayGovernanceStub {
  dataRetentionClass: string;
  trainsOnInputs: string;
  source?: string;
  verifiedOn?: string;
  note?: string;
}

export interface GatewayDiscountControl {
  requestField: string;
  minPercent: number;
}

export interface GatewayEndpointDefinition {
  id: string;
  displayName: string;
  protocol: GatewayProtocol;
  baseUrlEnv: string;
  apiKeyEnv: string;
  extraHeaderEnvs?: Readonly<Record<string, string>>;
  discount?: GatewayDiscountControl;
}

export function gatewayDiscountBody(
  discount: GatewayDiscountControl | undefined,
): Readonly<Record<string, number>> | undefined {
  return discount ? { [discount.requestField]: discount.minPercent } : undefined;
}

export interface GatewayDefinition extends GatewayEndpointDefinition {
  modelsSource: GatewayModelsSource;
  pricingSource: GatewayPricingSource;
  host: string;
  governance: GatewayGovernanceStub;
}

export type GatewayEnvSource = Readonly<Record<string, string | undefined>>;

const EMPTY_GATEWAY_CATALOG: readonly ModelInfo[] = [];

function requireEnv(
  env: GatewayEnvSource,
  name: string,
  gatewayId: string,
  purpose: string,
): string {
  const value = env[name];
  if (!value) {
    throw new Error(
      `Gateway "${gatewayId}" requires ${purpose}: set the ${name} environment variable.`,
    );
  }
  return value;
}

function resolveExtraHeaders(
  gateway: GatewayEndpointDefinition,
  env: GatewayEnvSource,
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [headerName, envName] of Object.entries(gateway.extraHeaderEnvs ?? {})) {
    const value = env[envName];
    if (value) headers[headerName] = value;
  }
  return headers;
}

export interface GatewayAdapterOptions {
  /**
   * Prompt caching for a gateway that speaks Anthropic's Messages dialect: its
   * upstream caches only behind `cache_control` markers, which the Anthropic
   * adapter places when this turns them on.
   */
  anthropicCache?: { enableCacheControl: boolean; cacheRetention: 'short' | 'long' | 'none' };
}

function createGatewayLeafAdapter(
  gateway: GatewayEndpointDefinition,
  env: GatewayEnvSource,
  options: GatewayAdapterOptions = {},
): ProviderAdapter {
  const baseUrl = requireEnv(env, gateway.baseUrlEnv, gateway.id, 'a base URL');
  const apiKey = requireEnv(env, gateway.apiKeyEnv, gateway.id, 'an API key');
  const extraHeaders = resolveExtraHeaders(gateway, env);
  const hasExtraHeaders = Object.keys(extraHeaders).length > 0;
  const extraBody = gatewayDiscountBody(gateway.discount);

  switch (gateway.protocol) {
    case 'openai_chat_completions':
      return createOpenAICompatAdapter(
        {
          id: gateway.id as Provider,
          label: gateway.displayName,
          apiKeyEnvVar: gateway.apiKeyEnv,
          apiKeyLabel: gateway.displayName,
          catalog: EMPTY_GATEWAY_CATALOG,
        },
        {
          apiKey,
          baseUrl,
          skipDiscovery: true,
          ...(hasExtraHeaders ? { extraHeaders } : {}),
          ...(extraBody ? { extraBody } : {}),
        },
      );
    case 'anthropic_messages':
      return createAnthropicAdapter({
        apiKey,
        baseUrl,
        ...(hasExtraHeaders ? { extraHeaders } : {}),
        ...options.anthropicCache,
      });
    default: {
      const exhaustive: never = gateway.protocol;
      throw new Error(`Gateway "${gateway.id}" declares unknown protocol "${String(exhaustive)}"`);
    }
  }
}

export function createGatewayAdapter(
  gateway: GatewayEndpointDefinition,
  env: GatewayEnvSource,
  options: GatewayAdapterOptions = {},
): ProviderAdapter {
  return withNormalizedConversation(createGatewayLeafAdapter(gateway, env, options));
}
