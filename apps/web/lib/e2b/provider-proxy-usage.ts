import 'server-only';

import { estimateTokens } from '@agiworkforce/routing';

export interface ProviderProxyUsage {
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheWrite1hTokens: number;
  /** The part of `cacheWriteTokens` written with a 12-hour lifetime (OpenAI). */
  cacheWrite12hTokens?: number;
  /** The output tier that served the call, as the provider reported it. */
  speed?: 'standard' | 'fast';
  /** Provider-hosted searches the call ran, billed per request on top of tokens. */
  webSearchRequests?: number;
  /** Provider-hosted page reads the call ran. */
  webFetchRequests?: number;
}

export interface ProviderProxyStreamUsageAccumulator {
  push(chunkText: string): void;
  finish(): ProviderProxyUsage | null;
  /** The generated text, reasoning and tool arguments the stream carried to the caller. */
  deliveredText(): string;
  /**
   * Whether the frame that closes the response arrived. Counts read before it
   * are interim: Anthropic's `message_start` carries a placeholder output
   * count, and OpenAI reports no count at all until the response ends.
   */
  terminalUsageSeen(): boolean;
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export interface ProviderProxyUsageParser {
  parseJsonBody(body: unknown): ProviderProxyUsage | null;
  createStreamAccumulator(): ProviderProxyStreamUsageAccumulator;
}

function numericField(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function presentCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function speedField(value: unknown): ProviderProxyUsage['speed'] | undefined {
  return value === 'fast' || value === 'standard' ? value : undefined;
}

type UsageCounts = Omit<ProviderProxyUsage, 'model'>;

const ZERO_USAGE_COUNTS: UsageCounts = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  cacheWrite1hTokens: 0,
};

/**
 * Anthropic sends usage more than once per stream and every later report is
 * cumulative, but a report carries only the fields it knows (the basic
 * `message_delta` carries output alone; a search turn's also carries input),
 * and a field may be `null`. Each field present overwrites the earlier one.
 */
function mergeAnthropicUsage(current: UsageCounts | null, usage: unknown): UsageCounts | null {
  const usageRecord = record(usage);
  if (!usageRecord) return current;
  const next: UsageCounts = { ...(current ?? ZERO_USAGE_COUNTS) };
  const input = presentCount(usageRecord['input_tokens']);
  if (input !== undefined) next.inputTokens = input;
  const output = presentCount(usageRecord['output_tokens']);
  if (output !== undefined) next.outputTokens = output;
  const cacheRead = presentCount(usageRecord['cache_read_input_tokens']);
  if (cacheRead !== undefined) next.cacheReadTokens = cacheRead;
  const cacheWrite = presentCount(usageRecord['cache_creation_input_tokens']);
  if (cacheWrite !== undefined) next.cacheWriteTokens = cacheWrite;
  const cacheWrite1h = presentCount(
    record(usageRecord['cache_creation'])?.['ephemeral_1h_input_tokens'],
  );
  if (cacheWrite1h !== undefined) next.cacheWrite1hTokens = cacheWrite1h;
  const speed = speedField(usageRecord['speed']);
  if (speed) next.speed = speed;
  const serverToolUse = record(usageRecord['server_tool_use']);
  const webSearches = presentCount(serverToolUse?.['web_search_requests']);
  if (webSearches !== undefined) next.webSearchRequests = webSearches;
  const webFetches = presentCount(serverToolUse?.['web_fetch_requests']);
  if (webFetches !== undefined) next.webFetchRequests = webFetches;
  return next;
}

const SSE_EVENT_SEPARATOR = '\n\n';

function createSseFramer(onEvent: (payload: string) => void): {
  push(chunkText: string): void;
  flush(): void;
} {
  let buffer = '';
  function consumeFrame(frame: string): void {
    const dataLines = frame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trim())
      .filter((line) => line.length > 0);
    if (dataLines.length > 0) onEvent(dataLines.join(''));
  }
  return {
    push(chunkText: string): void {
      buffer += chunkText.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf(SSE_EVENT_SEPARATOR);
      while (boundary !== -1) {
        consumeFrame(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + SSE_EVENT_SEPARATOR.length);
        boundary = buffer.indexOf(SSE_EVENT_SEPARATOR);
      }
    },
    flush(): void {
      if (buffer.trim().length > 0) consumeFrame(buffer);
      buffer = '';
    },
  };
}

function parseEvent(payload: string): Record<string, unknown> | undefined {
  try {
    return record(JSON.parse(payload));
  } catch {
    return undefined;
  }
}

function createAnthropicStreamAccumulator(): ProviderProxyStreamUsageAccumulator {
  let model: string | null = null;
  let counts: UsageCounts | null = null;
  let delivered = '';
  let terminal = false;

  function applyEvent(event: Record<string, unknown>): void {
    switch (event['type']) {
      case 'content_block_delta': {
        const delta = record(event['delta']);
        delivered +=
          stringField(delta?.['text']) +
          stringField(delta?.['thinking']) +
          stringField(delta?.['partial_json']);
        return;
      }
      case 'message_start': {
        const message = record(event['message']);
        if (!message) return;
        if (typeof message['model'] === 'string') model = message['model'];
        counts = mergeAnthropicUsage(counts, message['usage']);
        return;
      }
      case 'message_delta': {
        counts = mergeAnthropicUsage(counts, event['usage']);
        const stopReason = record(event['delta'])?.['stop_reason'];
        if (typeof stopReason === 'string' && stopReason.length > 0) terminal = true;
        return;
      }
      case 'message_stop':
        terminal = true;
        return;
      default:
        return;
    }
  }

  const framer = createSseFramer((payload) => {
    const event = parseEvent(payload);
    if (event) applyEvent(event);
  });

  return {
    push: framer.push,
    finish(): ProviderProxyUsage | null {
      framer.flush();
      if (!counts) return null;
      return { model, ...counts };
    },
    deliveredText(): string {
      return delivered;
    },
    terminalUsageSeen(): boolean {
      return terminal && counts !== null;
    },
  };
}

const anthropicProviderProxyUsageParser: ProviderProxyUsageParser = {
  parseJsonBody(body: unknown): ProviderProxyUsage | null {
    const bodyRecord = record(body);
    if (!bodyRecord) return null;
    const counts = mergeAnthropicUsage(null, bodyRecord['usage']);
    if (!counts) return null;
    const model = typeof bodyRecord['model'] === 'string' ? bodyRecord['model'] : null;
    return { model, ...counts };
  },
  createStreamAccumulator: createAnthropicStreamAccumulator,
};

function cacheWrite12hCounts(details: Record<string, unknown> | undefined): {
  cacheWrite12hTokens?: number;
} {
  const ttl12h = presentCount(record(details?.['cache_write_tokens_details'])?.['ttl_12h_tokens']);
  return ttl12h ? { cacheWrite12hTokens: ttl12h } : {};
}

/**
 * OpenAI's Responses API (`input_tokens`/`output_tokens`, verified against
 * this repo's own `packages/ai/providers/openai/src/responses-types.ts` and
 * `stream-responses.ts`) and its Chat Completions API
 * (`prompt_tokens`/`completion_tokens`, `packages/ai/providers/openai/src/types.ts`
 * and `stream.ts`) are distinguished by which token-count keys their `usage`
 * object carries; codex only ever sends Responses-API traffic through this
 * proxy, but the parser accepts both since nothing else about this route is
 * Responses-specific.
 */
function extractOpenAIResponsesUsage(usage: unknown): UsageCounts | null {
  const usageRecord = record(usage);
  if (!usageRecord) return null;
  const details = record(usageRecord['input_tokens_details']);
  return {
    inputTokens: numericField(usageRecord['input_tokens']),
    outputTokens: numericField(usageRecord['output_tokens']),
    cacheReadTokens: numericField(details?.['cached_tokens']),
    cacheWriteTokens: numericField(details?.['cache_write_tokens']),
    cacheWrite1hTokens: 0,
    ...cacheWrite12hCounts(details),
  };
}

function extractOpenAIChatCompletionsUsage(usage: unknown): UsageCounts | null {
  const usageRecord = record(usage);
  if (!usageRecord) return null;
  const details = record(usageRecord['prompt_tokens_details']);
  return {
    inputTokens: numericField(usageRecord['prompt_tokens']),
    outputTokens: numericField(usageRecord['completion_tokens']),
    cacheReadTokens: numericField(details?.['cached_tokens']),
    cacheWriteTokens: numericField(details?.['cache_write_tokens']),
    cacheWrite1hTokens: 0,
    ...cacheWrite12hCounts(details),
  };
}

function extractOpenAIUsage(usage: unknown): UsageCounts | null {
  const usageRecord = record(usage);
  if (!usageRecord) return null;
  if ('input_tokens' in usageRecord || 'output_tokens' in usageRecord) {
    return extractOpenAIResponsesUsage(usageRecord);
  }
  if ('prompt_tokens' in usageRecord || 'completion_tokens' in usageRecord) {
    return extractOpenAIChatCompletionsUsage(usageRecord);
  }
  return null;
}

type WebSearchAction = 'search' | 'page';

/**
 * Responses usage carries no search count, so the hosted searches are read
 * from the `web_search_call` items, the way chat's own OpenAI adapter counts
 * them (`stream-responses.ts`): a failed call is not billed, a `search`
 * action is a search and any other action a page read. Where the response
 * also carries the provider's own `tool_usage` count, the larger figure is
 * billed.
 */
function webSearchActionOf(item: Record<string, unknown>): WebSearchAction | null {
  if (item['type'] !== 'web_search_call' || item['status'] === 'failed') return null;
  const action = record(item['action']);
  if (!action) return null;
  return action['type'] === 'search' ? 'search' : 'page';
}

function createWebSearchTally(): {
  observe(item: unknown): void;
  observeAll(output: unknown): void;
  reportedSearches(response: Record<string, unknown> | undefined): void;
  counts(): Pick<ProviderProxyUsage, 'webSearchRequests' | 'webFetchRequests'>;
} {
  const actions = new Map<string, WebSearchAction>();
  let anonymous = 0;
  let anonymousPages = 0;
  let reported: number | undefined;
  function observe(item: unknown): void {
    const itemRecord = record(item);
    if (!itemRecord) return;
    const action = webSearchActionOf(itemRecord);
    if (!action) return;
    const id = itemRecord['id'];
    if (typeof id === 'string' && id.length > 0) actions.set(id, action);
    else if (action === 'search') anonymous += 1;
    else anonymousPages += 1;
  }
  return {
    observe,
    observeAll(output: unknown): void {
      if (Array.isArray(output)) for (const item of output) observe(item);
    },
    reportedSearches(response: Record<string, unknown> | undefined): void {
      const count = presentCount(
        record(record(response?.['tool_usage'])?.['web_search'])?.['num_requests'],
      );
      if (count !== undefined) reported = count;
    },
    counts() {
      let searches = anonymous;
      let pages = anonymousPages;
      for (const action of actions.values()) {
        if (action === 'search') searches += 1;
        else pages += 1;
      }
      const webSearchRequests = Math.max(reported ?? 0, searches);
      return {
        ...(webSearchRequests > 0 ? { webSearchRequests } : {}),
        ...(pages > 0 ? { webFetchRequests: pages } : {}),
      };
    },
  };
}

const OPENAI_RESPONSES_TEXT_DELTA_EVENTS: ReadonlySet<string> = new Set([
  'response.output_text.delta',
  'response.refusal.delta',
  'response.function_call_arguments.delta',
  'response.custom_tool_call_input.delta',
  'response.reasoning_text.delta',
  'response.reasoning_summary_text.delta',
]);

// A response cut short by its own output limit, or one that failed after it
// started, has still been generated and charged by the provider, so its usage
// settles like a completed one.
const OPENAI_RESPONSES_TERMINAL_EVENTS: ReadonlySet<string> = new Set([
  'response.completed',
  'response.incomplete',
  'response.failed',
]);

function createOpenAIStreamAccumulator(): ProviderProxyStreamUsageAccumulator {
  let model: string | null = null;
  let counts: UsageCounts | null = null;
  let delivered = '';
  let terminal = false;
  const searches = createWebSearchTally();

  function applyResponsesEvent(event: Record<string, unknown>): void {
    const eventType = event['type'];
    if (eventType === 'response.created' || eventType === 'response.in_progress') {
      const response = record(event['response']);
      if (typeof response?.['model'] === 'string') model = response['model'];
      return;
    }
    if (typeof eventType === 'string' && OPENAI_RESPONSES_TERMINAL_EVENTS.has(eventType)) {
      const response = record(event['response']);
      if (typeof response?.['model'] === 'string') model = response['model'];
      searches.observeAll(response?.['output']);
      searches.reportedSearches(response);
      const parsed = extractOpenAIResponsesUsage(response?.['usage']);
      if (parsed) counts = parsed;
      terminal = true;
      return;
    }
    if (eventType === 'response.output_item.done') {
      searches.observe(event['item']);
      return;
    }
    if (typeof eventType === 'string' && OPENAI_RESPONSES_TEXT_DELTA_EVENTS.has(eventType)) {
      delivered += stringField(event['delta']);
    }
  }

  function applyChatCompletionChunk(chunk: Record<string, unknown>): void {
    if (typeof chunk['model'] === 'string') model = chunk['model'];
    const parsed = extractOpenAIChatCompletionsUsage(chunk['usage']);
    if (parsed) {
      counts = parsed;
      terminal = true;
    }
    const choices = Array.isArray(chunk['choices']) ? chunk['choices'] : [];
    for (const choice of choices) {
      const delta = record(record(choice)?.['delta']);
      delivered += stringField(delta?.['content']);
      const toolCalls = Array.isArray(delta?.['tool_calls']) ? delta['tool_calls'] : [];
      for (const call of toolCalls) {
        delivered += stringField(record(record(call)?.['function'])?.['arguments']);
      }
    }
  }

  const framer = createSseFramer((payload) => {
    if (payload === '[DONE]') return;
    const event = parseEvent(payload);
    if (!event) return;
    if (typeof event['type'] === 'string') applyResponsesEvent(event);
    else applyChatCompletionChunk(event);
  });

  return {
    push: framer.push,
    finish(): ProviderProxyUsage | null {
      framer.flush();
      if (!counts) return null;
      return { model, ...counts, ...searches.counts() };
    },
    deliveredText(): string {
      return delivered;
    },
    terminalUsageSeen(): boolean {
      return terminal && counts !== null;
    },
  };
}

const openaiProviderProxyUsageParser: ProviderProxyUsageParser = {
  parseJsonBody(body: unknown): ProviderProxyUsage | null {
    const bodyRecord = record(body);
    if (!bodyRecord) return null;
    const counts = extractOpenAIUsage(bodyRecord['usage']);
    if (!counts) return null;
    const model = typeof bodyRecord['model'] === 'string' ? bodyRecord['model'] : null;
    const searches = createWebSearchTally();
    searches.observeAll(bodyRecord['output']);
    searches.reportedSearches(bodyRecord);
    return { model, ...counts, ...searches.counts() };
  },
  createStreamAccumulator: createOpenAIStreamAccumulator,
};

const PROVIDER_PROXY_USAGE_PARSERS: Readonly<Record<string, ProviderProxyUsageParser>> =
  Object.freeze({
    anthropic: anthropicProviderProxyUsageParser,
    openai: openaiProviderProxyUsageParser,
  });

export function getProviderProxyUsageParser(providerId: string): ProviderProxyUsageParser | null {
  return PROVIDER_PROXY_USAGE_PARSERS[providerId] ?? null;
}

/** Whether a reported usage counts anything at all. */
export function providerProxyUsageIsEmpty(usage: ProviderProxyUsage): boolean {
  return (
    usage.inputTokens <= 0 &&
    usage.outputTokens <= 0 &&
    usage.cacheReadTokens <= 0 &&
    usage.cacheWriteTokens <= 0 &&
    (usage.webSearchRequests ?? 0) <= 0
  );
}

/**
 * The usage a stream that ended without its closing frame is billed on. The
 * counts read so far are interim, so each stands only as a floor: the prompt
 * the provider reported (or, if it reported none, the estimate the
 * reservation was sized on) and the larger of the reported output and the
 * output that reached the caller.
 */
export function stoppedProviderProxyUsage(
  metering: { estimatedPromptTokens: number; reservedModel: string },
  usage: ProviderProxyUsage | null,
  deliveredText: string,
): ProviderProxyUsage {
  const observed: ProviderProxyUsage = usage ?? { model: null, ...ZERO_USAGE_COUNTS };
  const promptReported =
    observed.inputTokens > 0 || observed.cacheReadTokens > 0 || observed.cacheWriteTokens > 0;
  const deliveredTokens = deliveredText.trim()
    ? estimateTokens(deliveredText, observed.model ?? metering.reservedModel)
    : 0;
  return {
    ...observed,
    inputTokens: promptReported ? observed.inputTokens : metering.estimatedPromptTokens,
    outputTokens: Math.max(observed.outputTokens, deliveredTokens),
  };
}
