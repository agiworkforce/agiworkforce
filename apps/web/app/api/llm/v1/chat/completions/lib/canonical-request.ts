import 'server-only';

import {
  formatTurnContext,
  formatStandaloneTurnContext,
  openAIWireRequestToChatRequest,
  supportsOpenAIReasoningEffort,
  toProviderApiModelId,
  type OpenAIWireChatRequest,
  type OpenAIWireMessage,
  type OpenAIWireToolCall,
  type OpenAIWireToolChoice,
  type OpenAIWireToolDefinition,
} from '@agiworkforce/provider-protocol';
import {
  effortModelAccepts,
  getGatewayHarness,
  getHarnessResponseFormats,
  getModelMetadataById,
  getModelRegistryFacts,
  getRegistryRoute,
  isEffort,
  normalizeModelId,
} from '@agiworkforce/types';
import type { ChatRequest, Effort, ThinkingConfig } from '@agiworkforce/types';
import {
  UPSTREAM_ENDPOINT_PIN_FEATURE,
  UPSTREAM_REGION_PIN_FEATURE,
  getRoutePricing,
  getRouteUpstreamPin,
  harnessFeatureImplemented,
} from '@agiworkforce/model-registry';
import { normalizeProviderId } from '@/lib/services/llm-cost-calculator';
import { openRouterFailoverSlugFor, openRouterSlugFor } from '@/lib/services/aggregator-routing';
import type { ProcessedRequest } from './request-processor';
import { applyRequestParameters } from './request-parameters';
import { nativeDocumentAdmission, withNativeDocuments } from './media-input';
import {
  deferredToolDefinitions,
  isAccountTool,
  loadsDeferredTools,
  preloadedToolMessages,
} from './deferred-tools';

type InternalMessage = ProcessedRequest['llmRequest']['messages'][number];

function isFunctionToolDef(tool: unknown): tool is OpenAIWireToolDefinition {
  return (
    !!tool &&
    typeof tool === 'object' &&
    (tool as { type?: unknown }).type === 'function' &&
    typeof (tool as { function?: unknown }).function === 'object' &&
    (tool as { function: unknown }).function !== null
  );
}

function toWireMessage(
  msg: InternalMessage,
  admitDocument: ReturnType<typeof nativeDocumentAdmission>,
): OpenAIWireMessage {
  const wire: OpenAIWireMessage = {
    role: msg.role,
    content: msg.multimodal_content
      ? (withNativeDocuments(msg.multimodal_content, admitDocument) as OpenAIWireMessage['content'])
      : msg.content,
  };
  if (msg.tool_call_id !== undefined) wire.tool_call_id = msg.tool_call_id;
  if (msg.tool_calls !== undefined) wire.tool_calls = msg.tool_calls as OpenAIWireToolCall[];
  if (msg.__canonicalThinking !== undefined) wire.__canonicalThinking = msg.__canonicalThinking;
  if (msg.__canonicalBlockOrder !== undefined)
    wire.__canonicalBlockOrder = msg.__canonicalBlockOrder;
  if (msg.effort !== undefined) wire.__effort = msg.effort;
  return wire;
}

/**
 * Names the loaded connector tools where the history loads them. Only a tool
 * the request still declares is named: the API refuses a reference to another,
 * as after the person declined the tool.
 */
function withToolReferences(
  wire: OpenAIWireMessage,
  source: InternalMessage,
  declared: ReadonlySet<string>,
): OpenAIWireMessage {
  const references = (source.__toolReferences ?? []).filter((name) => declared.has(name));
  return references.length > 0 ? { ...wire, __toolReferences: references } : wire;
}

/** Call after the turn context is placed: that only ever joins or follows the question. */
function withPreloadedTools(
  messages: OpenAIWireMessage[],
  source: readonly InternalMessage[],
  declared: ReadonlySet<string>,
): OpenAIWireMessage[] {
  const at = source.findIndex((message) => message.__preloadedTools !== undefined);
  if (at === -1) return messages;
  const names = (source[at]!.__preloadedTools ?? []).filter((name) => declared.has(name));
  return [...messages.slice(0, at + 1), ...preloadedToolMessages(names), ...messages.slice(at + 1)];
}

/**
 * Places the turn context right after the messages the turn arrived with, on
 * the same message every step of a tool loop: moving it, or rebuilding the
 * turn it joined, would be a history edit that invalidates both the prompt
 * cache and any thinking block that follows.
 */
function withTurnContext(
  messages: OpenAIWireMessage[],
  turnContext: ProcessedRequest['llmRequest']['turnContext'],
): OpenAIWireMessage[] {
  if (!turnContext) return messages;
  const placed = [...messages];
  let start = Math.max(Math.min(turnContext.afterMessages, placed.length) - 1, 0);
  // System text a client adds last (a CLI hook's) is lifted out of the history
  // later, so the turn arrived with the message before it.
  while (start > 0 && placed[start]?.role === 'system') start -= 1;
  for (let index = start; index < placed.length; index += 1) {
    const message = placed[index]!;
    if (message.role === 'user') {
      placed[index] = { ...message, __turnContext: formatTurnContext(turnContext.text) };
      return placed;
    }
    if (message.role === 'tool') {
      let lastToolResult = index;
      while (placed[lastToolResult + 1]?.role === 'tool') lastToolResult += 1;
      placed.splice(lastToolResult + 1, 0, {
        role: 'user',
        content: '',
        __turnContext: formatStandaloneTurnContext(turnContext.text),
      });
      return placed;
    }
  }
  placed.push({
    role: 'user',
    content: '',
    __turnContext: formatStandaloneTurnContext(turnContext.text),
  });
  return placed;
}

function splitTools(tools: unknown[] | undefined): {
  functionTools: OpenAIWireToolDefinition[];
  rawVendorTools: unknown[];
} {
  const functionTools: OpenAIWireToolDefinition[] = [];
  const rawVendorTools: unknown[] = [];
  for (const tool of tools ?? []) {
    if (isFunctionToolDef(tool)) functionTools.push(tool);
    else rawVendorTools.push(tool);
  }
  return { functionTools, rawVendorTools };
}

function dispatchRouteId(modelId: string, provider: string | undefined): string | undefined {
  if (!provider) return undefined;
  const modelKey = normalizeModelId(modelId) ?? modelId;
  const direct = `${provider}/${modelKey}`;
  if (getRegistryRoute(direct)) return direct;
  const normalized = `${normalizeProviderId(provider) ?? provider}/${modelKey}`;
  return getRegistryRoute(normalized) ? normalized : undefined;
}

function dispatchRoute(modelId: string, provider: string | undefined) {
  const routeId = dispatchRouteId(modelId, provider);
  return routeId ? (getRegistryRoute(routeId) ?? undefined) : undefined;
}

function gatewayUpstreamModelId(modelId: string, provider: string | undefined): string | undefined {
  const route = dispatchRoute(modelId, provider);
  if (!route) return undefined;
  if (!getGatewayHarness(route.harnessId) && route.isDefault) return undefined;
  return route.providerModelId;
}

function wireModelId(modelId: string, provider: string | undefined): string {
  const gatewayUpstream = gatewayUpstreamModelId(modelId, provider);
  if (gatewayUpstream) return gatewayUpstream;
  const apiModelId = toProviderApiModelId(modelId);
  if (provider !== 'openrouter' && provider !== 'open_router') return apiModelId;
  return openRouterSlugFor(apiModelId) ?? openRouterFailoverSlugFor(apiModelId) ?? apiModelId;
}

const OPENROUTER_DISPATCH_PROVIDERS: ReadonlySet<string> = new Set(['openrouter', 'open_router']);
const OPENROUTER_ROUTE_PROVIDER = 'open_router';
const OPENROUTER_METADATA_ROUTING_KEY = 'openRouterProviderRouting';

/**
 * The registry prices the OpenRouter route of a model at the cheapest host
 * serving it. Sending that sheet as OpenRouter's max_price turns the price the
 * ledger will record into a ceiling the marketplace enforces: a dearer host is
 * refused rather than billed, and failover moves to the next route. A route
 * with no positive price (a free tier, an auto router) sends no ceiling.
 */
export function openRouterPriceCeiling(
  modelId: string,
  now: Date = new Date(),
): Record<string, unknown> | undefined {
  const modelKey = normalizeModelId(modelId) ?? modelId;
  const sheet = getRoutePricing(`${OPENROUTER_ROUTE_PROVIDER}/${modelKey}`);
  if (!sheet || sheet.unit !== 'per_million_tokens') return undefined;
  // The ceiling follows the rate in force: a sheet whose introductory price has
  // ended is capped at its post-promotion rate, or the gateway would refuse
  // every endpoint once the developer's price rises.
  const promoEnded =
    sheet.promoExpiresAt !== null &&
    sheet.postPromoPrices !== null &&
    Date.parse(sheet.promoExpiresAt) <= now.getTime();
  const prompt = promoEnded ? (sheet.postPromoPrices?.input ?? null) : sheet.inputPerMillion;
  const completion = promoEnded ? (sheet.postPromoPrices?.output ?? null) : sheet.outputPerMillion;
  if (!(prompt && prompt > 0)) return undefined;
  if (!(completion && completion > 0)) return undefined;
  return {
    [OPENROUTER_METADATA_ROUTING_KEY]: {
      maxPrice: { prompt, completion },
    },
  };
}

/**
 * A router dispatches to whichever upstream model it picks per request, so
 * the caller can never know or pin which one actually serves a given prompt.
 * Every OpenRouter router is therefore always dispatched under the
 * zero-retention requirement, whatever the workspace's own policy is: the
 * adapter already honours the requirement per request (harness
 * open-router/chat-completions-managed declares zeroDataRetentionOnRequest),
 * this only decides when that requirement is mandatory rather than optional.
 */
function requiresZeroDataRetention(processed: ProcessedRequest, modelId: string): boolean {
  if (processed.zeroDataRetentionOnly) return true;
  if (!processed.provider || !OPENROUTER_DISPATCH_PROVIDERS.has(processed.provider)) return false;
  return getModelRegistryFacts(modelId)?.isRouter === true;
}

const VERCEL_GATEWAY_METADATA_OPTIONS_KEY = 'vercelGatewayProviderOptions';
const VERCEL_GATEWAY_ROUTE_PROVIDER = 'vercel_gateway';

function metadataObject(metadata: ChatRequest['metadata'], key: string): Record<string, unknown> {
  const value = metadata?.[key];
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/**
 * A route pinned to a region is held there on the wire, with fallbacks off, so
 * a request the gateway cannot serve in that region fails instead of running
 * elsewhere. This is what makes the resolver's region admission true: it admits
 * a pinned gateway route as in-region only when the harness declares the pin
 * feature, and the pin is sent here for exactly that harness and feature.
 */
function applyUpstreamPin(chatRequest: ChatRequest, routeId: string, harnessId: string): void {
  const pin = getRouteUpstreamPin(routeId);
  if (!pin) return;
  const feature = pin.endpoints ? UPSTREAM_ENDPOINT_PIN_FEATURE : UPSTREAM_REGION_PIN_FEATURE;
  if (!harnessFeatureImplemented(harnessId, feature)) return;
  const provider = routeId.slice(0, routeId.indexOf('/'));
  if (provider === OPENROUTER_ROUTE_PROVIDER && pin.endpoints) {
    chatRequest.metadata = {
      ...chatRequest.metadata,
      [OPENROUTER_METADATA_ROUTING_KEY]: {
        ...metadataObject(chatRequest.metadata, OPENROUTER_METADATA_ROUTING_KEY),
        order: [...pin.endpoints],
        allowFallbacks: false,
      },
    };
    return;
  }
  if (provider === VERCEL_GATEWAY_ROUTE_PROVIDER) {
    chatRequest.metadata = {
      ...chatRequest.metadata,
      [VERCEL_GATEWAY_METADATA_OPTIONS_KEY]: {
        ...metadataObject(chatRequest.metadata, VERCEL_GATEWAY_METADATA_OPTIONS_KEY),
        ...(pin.region ? { inferenceRegion: { scope: 'zone', geoRegion: pin.region } } : {}),
        ...(pin.endpoints ? { only: [...pin.endpoints] } : {}),
      },
    };
  }
}

export function toCanonicalChatRequest(processed: ProcessedRequest): ChatRequest {
  const { llmRequest } = processed;
  const split = splitTools(llmRequest.tools);
  const { rawVendorTools } = split;
  const deferred = llmRequest.deferredTools ?? [];
  const defersTools =
    deferred.length > 0 && loadsDeferredTools(processed.provider, llmRequest.model);
  const deferredDefinitions = deferredToolDefinitions(deferred, defersTools);
  const functionTools = [...split.functionTools, ...deferredDefinitions].map((tool) =>
    isAccountTool(tool.function.name) ? { ...tool, __accountScoped: true } : tool,
  );
  const loadable = new Set(
    defersTools ? deferredDefinitions.map((tool) => tool.function.name) : [],
  );
  const route = dispatchRoute(llmRequest.model, processed.provider);
  const harnessId = route?.harnessId;
  const admitDocument = nativeDocumentAdmission(llmRequest.model, harnessId);

  const wireRequest: OpenAIWireChatRequest = {
    model: wireModelId(llmRequest.model, processed.provider),
    messages: withPreloadedTools(
      withTurnContext(
        llmRequest.messages.map((message) =>
          withToolReferences(toWireMessage(message, admitDocument), message, loadable),
        ),
        llmRequest.turnContext,
      ),
      llmRequest.messages,
      loadable,
    ),
    ...(llmRequest.stream !== undefined ? { stream: llmRequest.stream } : {}),
    ...(llmRequest.temperature !== undefined ? { temperature: llmRequest.temperature } : {}),
    ...(llmRequest.max_tokens !== undefined ? { max_tokens: llmRequest.max_tokens } : {}),
    ...(functionTools.length > 0 ? { tools: functionTools } : {}),
    ...(llmRequest.tool_choice !== undefined
      ? { tool_choice: llmRequest.tool_choice as OpenAIWireToolChoice }
      : {}),
  };

  const chatRequest = openAIWireRequestToChatRequest(wireRequest);
  if (rawVendorTools.length > 0) chatRequest.rawVendorTools = rawVendorTools;
  applyRequestParameters(chatRequest, llmRequest.requestParameters, llmRequest.model, harnessId);
  if (
    llmRequest.responseFormat &&
    route &&
    getModelMetadataById(llmRequest.model)?.capabilities.json === true &&
    (route.responseFormats ?? getHarnessResponseFormats(route.harnessId)).includes(
      llmRequest.responseFormat.type,
    )
  ) {
    chatRequest.responseFormat = llmRequest.responseFormat;
  }
  if (llmRequest.promptCacheScope) chatRequest.promptCache = llmRequest.promptCacheScope;
  if (requiresZeroDataRetention(processed, llmRequest.model))
    chatRequest.zeroDataRetentionOnly = true;
  if (processed.provider && OPENROUTER_DISPATCH_PROVIDERS.has(processed.provider)) {
    const ceiling = openRouterPriceCeiling(llmRequest.model);
    if (ceiling) chatRequest.metadata = { ...chatRequest.metadata, ...ceiling };
  }
  const routeId = dispatchRouteId(llmRequest.model, processed.provider);
  if (routeId && harnessId) applyUpstreamPin(chatRequest, routeId, harnessId);
  return chatRequest;
}

export function toCanonicalThinking(
  provider: string,
  thinking: ProcessedRequest['llmRequest']['thinking'],
): ThinkingConfig | undefined {
  if (provider !== 'anthropic') return undefined;
  if (!thinking) return undefined;
  if (thinking.type === 'adaptive') {
    return { type: 'adaptive' };
  }
  if (thinking.type === 'enabled') {
    return { type: 'enabled', budgetTokens: thinking.budget_tokens };
  }
  return { type: 'disabled' };
}

export function toCanonicalEffort(
  provider: string,
  effort: ProcessedRequest['llmRequest']['effort'],
): Effort | undefined {
  if (provider !== 'anthropic') return undefined;
  return effort as Effort | undefined;
}

export function toCanonicalGoogleThinking(
  provider: string,
  effort: ProcessedRequest['llmRequest']['effort'],
  model?: string,
): ThinkingConfig | undefined {
  if (provider !== 'google') return undefined;
  if (usesGoogleThinkingLevel(model)) {
    const thinkingLevel = GOOGLE_THINKING_LEVEL[effort as GoogleThinkingLevel];
    if (thinkingLevel === undefined) return undefined;
    return { type: 'enabled', thinkingLevel, includeThoughts: false };
  }
  const budgetTokens = GOOGLE_THINKING_BUDGET[effort as 'low' | 'medium' | 'high'];
  if (budgetTokens === undefined) return undefined;
  return { type: 'enabled', budgetTokens, includeThoughts: false };
}

function usesGoogleThinkingLevel(model: string | undefined): boolean {
  if (!model) return false;
  return (
    getModelMetadataById(model)?.reasoning?.request?.effortPath === 'thinkingConfig.thinkingLevel'
  );
}

const GOOGLE_THINKING_BUDGET: Readonly<Record<'low' | 'medium' | 'high', number>> = {
  low: 1024,
  medium: 8192,
  high: 24576,
};

type GoogleThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

const GOOGLE_THINKING_LEVEL: Readonly<Record<GoogleThinkingLevel, GoogleThinkingLevel>> = {
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
};

export function buildAnthropicChatRequest(processed: ProcessedRequest): ChatRequest {
  const chatRequest = toCanonicalChatRequest(processed);
  const thinking = toCanonicalThinking(processed.provider, processed.llmRequest.thinking);
  if (thinking !== undefined) chatRequest.thinking = thinking;
  const effort = toCanonicalEffort(processed.provider, processed.llmRequest.effort);
  if (effort !== undefined) chatRequest.effort = effort;
  if (processed.llmRequest.speed === 'fast') chatRequest.speed = 'fast';
  return chatRequest;
}

export function buildGoogleChatRequest(processed: ProcessedRequest): ChatRequest {
  const chatRequest = toCanonicalChatRequest(processed);
  const thinking = toCanonicalGoogleThinking(
    processed.provider,
    processed.llmRequest.effort,
    processed.llmRequest.model,
  );
  if (thinking !== undefined) chatRequest.thinking = thinking;
  return chatRequest;
}

export function resolveWebOpenAIReasoningEffort(
  provider: string,
  effort: ProcessedRequest['llmRequest']['effort'],
  model: string,
): Effort | undefined {
  if (provider !== 'openai') return undefined;
  const normalized = typeof effort === 'string' ? effort.toLowerCase() : undefined;
  if (!normalized) return undefined;
  const supported = supportsOpenAIReasoningEffort(
    { provider: 'openai', id: normalizeModelId(model) ?? model },
    normalized,
  );
  return supported ? (normalized as Effort) : undefined;
}

export function buildOpenAIChatRequest(processed: ProcessedRequest): ChatRequest {
  const chatRequest = toCanonicalChatRequest(processed);
  const effort = resolveWebOpenAIReasoningEffort(
    processed.provider,
    processed.llmRequest.effort,
    processed.llmRequest.model,
  );
  if (effort !== undefined) chatRequest.effort = effort;
  return chatRequest;
}

/** The level for a provider that speaks Chat Completions; the native ones have their own fields. */
export function toCanonicalChatCompletionsEffort(
  provider: string,
  effort: ProcessedRequest['llmRequest']['effort'],
  model: string,
): Effort | undefined {
  if (NATIVE_EFFORT_PROVIDERS.has(provider) || !isEffort(effort)) return undefined;
  return effortModelAccepts(model, effort);
}

const NATIVE_EFFORT_PROVIDERS: ReadonlySet<string> = new Set(['anthropic', 'google', 'openai']);

export function buildChatCompletionsRequest(processed: ProcessedRequest): ChatRequest {
  const chatRequest = toCanonicalChatRequest(processed);
  if (
    !NATIVE_EFFORT_PROVIDERS.has(processed.provider) &&
    processed.llmRequest.thinking?.type === 'disabled'
  ) {
    chatRequest.thinking = { type: 'disabled' };
    return chatRequest;
  }
  const effort = toCanonicalChatCompletionsEffort(
    processed.provider,
    processed.llmRequest.effort,
    processed.llmRequest.model,
  );
  if (effort !== undefined) chatRequest.effort = effort;
  return chatRequest;
}

export type AnthropicCacheConfig = {
  enableCacheControl: boolean;
  cacheRetention: 'short' | 'long' | 'none';
};

export function computeAnthropicCacheConfig(processed: ProcessedRequest): AnthropicCacheConfig {
  const { llmRequest } = processed;
  if (!llmRequest.usePromptCache) {
    return { enableCacheControl: false, cacheRetention: 'none' };
  }
  const hasTools = llmRequest.tools !== undefined;
  return { enableCacheControl: true, cacheRetention: hasTools ? 'long' : 'short' };
}
