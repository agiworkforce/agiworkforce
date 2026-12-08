import 'server-only';

import {
  getModelMetadataById,
  normalizeModelId,
  resolveMaxOutputTokens,
} from '@agiworkforce/types';
import type { ProviderProxyMeteredEndpoint } from '@/lib/e2b/provider-proxy';

const CHARS_PER_TOKEN = 4;
const PER_REQUEST_OVERHEAD_TOKENS = 8;
const MAX_ESTIMATED_PROMPT_TOKENS = 1_000_000;
// A search tool the request does not cap still runs at least once when used;
// settlement bills the count the provider reports.
const WEB_SEARCHES_RESERVED_WHEN_UNCAPPED = 1;

const PROMPT_FIELDS: Readonly<Record<ProviderProxyMeteredEndpoint, readonly string[]>> = {
  anthropic_messages: ['system', 'messages', 'tools', 'tool_choice'],
  openai_responses: ['instructions', 'input', 'tools', 'tool_choice'],
  openai_chat_completions: ['messages', 'tools', 'tool_choice'],
  openai_embeddings: ['input'],
};

const MAX_OUTPUT_FIELDS: Readonly<Record<ProviderProxyMeteredEndpoint, readonly string[]>> = {
  anthropic_messages: ['max_tokens'],
  openai_responses: ['max_output_tokens'],
  openai_chat_completions: ['max_completion_tokens', 'max_tokens'],
  openai_embeddings: [],
};

export class ProviderProxyRequestShapeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderProxyRequestShapeError';
  }
}

export interface ProviderProxyMeteredRequest {
  model: string;
  requestedModel: string;
  estimatedPromptTokens: number;
  estimatedCompletionTokens: number;
  /** Provider-hosted searches the reservation holds funds for. */
  reservedWebSearches: number;
  body: Record<string, unknown>;
  forwardBody: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function toolsOf(body: Record<string, unknown>): Record<string, unknown>[] {
  const tools = body['tools'];
  if (!Array.isArray(tools)) return [];
  return tools.map((tool) => record(tool) ?? {});
}

function toolType(tool: Record<string, unknown>): string | undefined {
  return typeof tool['type'] === 'string' ? tool['type'] : undefined;
}

function refuse(code: string, message: string): never {
  throw new ProviderProxyRequestShapeError(code, message);
}

const ANTHROPIC_WEB_SEARCH_TOOL_PREFIX = 'web_search_';
// Anthropic-schema tools the client runs itself: only their tokens are billed.
const ANTHROPIC_CLIENT_TOOL_PREFIXES: readonly string[] = [
  'bash_',
  'text_editor_',
  'computer_',
  'memory_',
];

function isAnthropicWebSearchTool(tool: Record<string, unknown>): boolean {
  return toolType(tool)?.startsWith(ANTHROPIC_WEB_SEARCH_TOOL_PREFIX) === true;
}

function isAnthropicAdmittedTool(tool: Record<string, unknown>): boolean {
  const type = toolType(tool);
  if (type === undefined || type === 'custom') return true;
  if (isAnthropicWebSearchTool(tool)) return true;
  return ANTHROPIC_CLIENT_TOOL_PREFIXES.some((prefix) => type.startsWith(prefix));
}

function isOpenAIWebSearchTool(tool: Record<string, unknown>): boolean {
  return toolType(tool)?.startsWith('web_search') === true;
}

// Hosted tools the provider bills per call, per container or per image on top
// of tokens, none of which this proxy prices. A `shell` tool is admitted only
// when it names a local environment, which the client runs itself.
const OPENAI_UNPRICED_HOSTED_TOOL_TYPES: ReadonlySet<string> = new Set([
  'file_search',
  'code_interpreter',
  'image_generation',
  'mcp',
]);

function isOpenAIUnpricedHostedTool(tool: Record<string, unknown>): boolean {
  const type = toolType(tool);
  if (type === undefined) return false;
  if (OPENAI_UNPRICED_HOSTED_TOOL_TYPES.has(type)) return true;
  if (type !== 'shell') return false;
  return record(tool['environment'])?.['type'] !== 'local';
}

const UNMETERED_TOOL_MESSAGE =
  'This request asks for a provider-hosted tool whose cost cannot be metered, so it was not forwarded.';

function positiveInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.ceil(value)
    : undefined;
}

function reservedAnthropicWebSearches(body: Record<string, unknown>): number {
  return toolsOf(body)
    .filter(isAnthropicWebSearchTool)
    .reduce(
      (total, tool) =>
        total + (positiveInteger(tool['max_uses']) ?? WEB_SEARCHES_RESERVED_WHEN_UNCAPPED),
      0,
    );
}

function reservedOpenAIWebSearches(body: Record<string, unknown>): number {
  if (!toolsOf(body).some(isOpenAIWebSearchTool)) return 0;
  return positiveInteger(body['max_tool_calls']) ?? WEB_SEARCHES_RESERVED_WHEN_UNCAPPED;
}

function admitAnthropicMessages(body: Record<string, unknown>): Record<string, unknown> {
  if (body['speed'] === 'fast') {
    refuse(
      'fast_mode_unavailable',
      'Fast mode is not available through the Code session proxy. Send the request without "speed": "fast".',
    );
  }
  const mcpServers = body['mcp_servers'];
  if (
    Array.isArray(mcpServers)
      ? mcpServers.length > 0
      : mcpServers !== undefined && mcpServers !== null
  ) {
    refuse('provider_proxy_mcp_servers_unsupported', UNMETERED_TOOL_MESSAGE);
  }
  if (!toolsOf(body).every(isAnthropicAdmittedTool)) {
    refuse('provider_proxy_tool_unmetered', UNMETERED_TOOL_MESSAGE);
  }
  return body;
}

// The tiers OpenAI serves at the standard rate this proxy bills.
const OPENAI_STANDARD_SERVICE_TIERS: ReadonlySet<string> = new Set(['auto', 'default']);
const OPENAI_STANDARD_SERVICE_TIER = 'default';

/**
 * A priority, flex or scale tier is billed at a rate the catalog does not
 * price. Refusing the field would break a harness that sends its model's
 * default tier unasked, so the call is served on the standard tier instead.
 */
function withStandardServiceTier(body: Record<string, unknown>): Record<string, unknown> {
  const tier = body['service_tier'];
  if (tier === undefined || tier === null) return body;
  if (typeof tier === 'string' && OPENAI_STANDARD_SERVICE_TIERS.has(tier)) return body;
  return { ...body, service_tier: OPENAI_STANDARD_SERVICE_TIER };
}

function admitOpenAIResponses(body: Record<string, unknown>): Record<string, unknown> {
  if (body['background'] === true) {
    refuse(
      'provider_proxy_background_unsupported',
      'Background responses run after this call returns, so their cost cannot be metered here. Send the request without "background": true.',
    );
  }
  if (toolsOf(body).some(isOpenAIUnpricedHostedTool)) {
    refuse('provider_proxy_tool_unmetered', UNMETERED_TOOL_MESSAGE);
  }
  return withStandardServiceTier(body);
}

function admitOpenAIChatCompletions(body: Record<string, unknown>): Record<string, unknown> {
  const choices = body['n'];
  if (choices !== undefined && choices !== null && choices !== 1) {
    refuse(
      'provider_proxy_multiple_choices_unsupported',
      'Only one completion per call is served through the Code session proxy. Send the request without "n", or with "n": 1.',
    );
  }
  if (body['web_search_options'] !== undefined && body['web_search_options'] !== null) {
    refuse('provider_proxy_tool_unmetered', UNMETERED_TOOL_MESSAGE);
  }
  return withStandardServiceTier(body);
}

/**
 * The one place a metered call's shape is admitted: every field that makes the
 * provider charge more than the tokens this proxy can see is either refused,
 * held for, or rewritten to a rate the ledger prices.
 */
function admitMeteredRequestShape(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
): Record<string, unknown> {
  switch (endpoint) {
    case 'anthropic_messages':
      return admitAnthropicMessages(body);
    case 'openai_responses':
      return admitOpenAIResponses(body);
    case 'openai_chat_completions':
      return admitOpenAIChatCompletions(body);
    case 'openai_embeddings':
      return body;
  }
}

function isRemoteUrl(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('data:');
}

/** An image the provider fetches by URL or file id, rather than one sent inline. */
function isImageByReference(node: Record<string, unknown>): boolean {
  if (node['type'] === 'input_image') {
    return isRemoteUrl(node['image_url']) || node['file_id'] !== undefined;
  }
  if (node['type'] === 'image_url') {
    const imageUrl = node['image_url'];
    return isRemoteUrl(imageUrl) || isRemoteUrl(record(imageUrl)?.['url']);
  }
  return false;
}

function hasRemoteContentSource(value: unknown): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const next = pending.pop();
    if (Array.isArray(next)) {
      pending.push(...next);
      continue;
    }
    const node = record(next);
    if (!node) continue;
    const sourceType = record(node['source'])?.['type'];
    if (sourceType === 'url' || sourceType === 'file') return true;
    if (isImageByReference(node)) return true;
    if (
      (node['type'] === 'input_file' || node['type'] === 'file') &&
      (node['file_id'] !== undefined ||
        node['file_url'] !== undefined ||
        record(node['file'])?.['file_id'] !== undefined)
    ) {
      return true;
    }
    pending.push(...Object.values(node));
  }
  return false;
}

/**
 * Context the provider loads by reference (a stored response or conversation,
 * a saved prompt, a document fetched from a URL or the Files API) is billed as
 * input but costs only a few characters in the body. Such a call is held for
 * the model's whole context window.
 */
function loadsContextByReference(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
): boolean {
  switch (endpoint) {
    case 'openai_responses':
      return (
        (body['previous_response_id'] !== undefined && body['previous_response_id'] !== null) ||
        (body['conversation'] !== undefined && body['conversation'] !== null) ||
        (body['prompt'] !== undefined && body['prompt'] !== null) ||
        hasRemoteContentSource(body['input'])
      );
    case 'anthropic_messages':
      return hasRemoteContentSource(body['messages']) || hasRemoteContentSource(body['system']);
    case 'openai_chat_completions':
      return hasRemoteContentSource(body['messages']);
    case 'openai_embeddings':
      return false;
  }
}

function contextWindowTokens(model: string): number {
  const window = getModelMetadataById(model)?.contextWindow;
  return typeof window === 'number' && Number.isFinite(window) && window > 0
    ? window
    : MAX_ESTIMATED_PROMPT_TOKENS;
}

function estimatePromptTokens(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
  model: string,
): number {
  const serialized = PROMPT_FIELDS[endpoint]
    .map((field) => (body[field] === undefined ? '' : JSON.stringify(body[field])))
    .join('');
  const tokens = Math.min(
    Math.ceil(serialized.length / CHARS_PER_TOKEN) + PER_REQUEST_OVERHEAD_TOKENS,
    MAX_ESTIMATED_PROMPT_TOKENS,
  );
  return loadsContextByReference(endpoint, body)
    ? Math.max(tokens, contextWindowTokens(model))
    : tokens;
}

function estimateCompletionTokens(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
  model: string,
): number {
  const fields = MAX_OUTPUT_FIELDS[endpoint];
  if (fields.length === 0) return 0;
  for (const field of fields) {
    const declared = body[field];
    if (typeof declared === 'number' && Number.isFinite(declared) && declared > 0) {
      return Math.ceil(declared);
    }
  }
  return resolveMaxOutputTokens(model);
}

function reservedWebSearches(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
): number {
  if (endpoint === 'anthropic_messages') return reservedAnthropicWebSearches(body);
  if (endpoint === 'openai_responses') return reservedOpenAIWebSearches(body);
  return 0;
}

/**
 * Chat Completions omits usage from a stream unless the caller opts in, and a
 * harness that never asks would be served for free. The opt-in is added to the
 * body the proxy forwards, not to the one the sandbox sent, and the extra
 * final chunk it produces is inert to any client that ignores it.
 */
function applyStreamUsageOptIn(
  endpoint: ProviderProxyMeteredEndpoint,
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (endpoint !== 'openai_chat_completions' || body['stream'] !== true) return body;
  const existing =
    body['stream_options'] && typeof body['stream_options'] === 'object'
      ? (body['stream_options'] as Record<string, unknown>)
      : {};
  return { ...body, stream_options: { ...existing, include_usage: true } };
}

export function parseProviderProxyMeteredRequest(
  endpoint: ProviderProxyMeteredEndpoint,
  rawBody: string,
): ProviderProxyMeteredRequest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ProviderProxyRequestShapeError(
      'provider_proxy_body_invalid',
      'This request body is not valid JSON, so its cost cannot be reserved.',
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ProviderProxyRequestShapeError(
      'provider_proxy_body_invalid',
      'This request body is not a JSON object, so its cost cannot be reserved.',
    );
  }

  const body = parsed as Record<string, unknown>;
  const requestedModel = typeof body['model'] === 'string' ? body['model'].trim() : '';
  if (!requestedModel) {
    throw new ProviderProxyRequestShapeError(
      'provider_proxy_model_required',
      'This request names no model, so its cost cannot be reserved.',
    );
  }

  const model = normalizeModelId(requestedModel) ?? requestedModel;
  const forwarded = applyStreamUsageOptIn(endpoint, admitMeteredRequestShape(endpoint, body));
  return {
    model,
    requestedModel,
    estimatedPromptTokens: estimatePromptTokens(endpoint, body, model),
    estimatedCompletionTokens: estimateCompletionTokens(endpoint, body, model),
    reservedWebSearches: reservedWebSearches(endpoint, body),
    body: forwarded,
    // Re-serialized even when unchanged: the raw body could repeat a key, and a
    // provider that kept a different copy than JSON.parse would bypass admission.
    forwardBody: JSON.stringify(forwarded),
  };
}
