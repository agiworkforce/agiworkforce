import { REGISTRY_ENDPOINT_HOST_RULES, type EndpointHostRule } from '@agiworkforce/types';

import { resolveProviderRequestCapabilities } from './provider-attribution';
import {
  SYSTEM_PROMPT_CACHE_BOUNDARY,
  splitSystemPromptCacheLayers,
  stripSystemPromptCacheBoundary,
} from './system-prompt-cache-boundary';
import { isTurnContextText } from './turn-context';

export type AnthropicServiceTier = 'auto' | 'standard_only';

export interface AnthropicEphemeralCacheControl {
  type: 'ephemeral';
  ttl?: '1h';
}

export interface AnthropicPayloadPolicyInput {
  api?: string;
  baseUrl?: string;
  cacheRetention?: 'short' | 'long' | 'none';
  enableCacheControl?: boolean;
  provider?: string;
  serviceTier?: AnthropicServiceTier;
}

export interface AnthropicPayloadPolicy {
  allowsServiceTier: boolean;
  cacheControl: AnthropicEphemeralCacheControl | undefined;
  serviceTier: AnthropicServiceTier | undefined;
  /** The host documents the hour-long TTL: Anthropic's own API or a registry-listed host. */
  longTtlEligible?: boolean;
}

/**
 * The lifetime chosen per stable layer from how often each was needed afresh
 * lately (`chooseCacheLifetime`). Absent, the policy's own TTL applies.
 */
export interface AnthropicCacheLifetimes {
  shared: 'short' | 'long';
  personal: 'short' | 'long';
}

export interface AnthropicCacheBreakpointPlan {
  tools: AnthropicEphemeralCacheControl | undefined;
  system: AnthropicEphemeralCacheControl | undefined;
  conversation: AnthropicEphemeralCacheControl | undefined;
}

const CONVERSATION_CACHE_CONTROL: AnthropicEphemeralCacheControl = { type: 'ephemeral' };

/**
 * The stable system prefix is the one entry every later turn reads, so it
 * takes the policy's TTL, an hour when the turn carries tools. The toolset
 * renders ahead of it and is the same bytes for every conversation that
 * declares the same tools, while the system prefix carries one user's own
 * instructions; a marker on the last tool lets any conversation of the
 * workspace read the toolset, and costs nothing, since a write bills the tokens
 * written, not the markers. The conversation entry is read by the next request
 * of a live exchange, seconds or minutes later, so a five-minute write (1.25x
 * input) beats an hour-long one (2x); the ordering rule that an hour-long entry
 * precede every five-minute one holds because tools and system render first.
 * A first turn without tools still writes it: a reply within five minutes reads
 * it. A request nothing repeats (a title, a summary) is marked single-use and
 * the adapter sends it no breakpoint at all.
 */
export function planAnthropicCacheBreakpoints(
  policy: Pick<AnthropicPayloadPolicy, 'cacheControl'>,
  request: { hasTools: boolean },
): AnthropicCacheBreakpointPlan {
  if (!policy.cacheControl) return { tools: undefined, system: undefined, conversation: undefined };
  return {
    tools: request.hasTools ? policy.cacheControl : undefined,
    system: policy.cacheControl,
    conversation: CONVERSATION_CACHE_CONTROL,
  };
}

function payloadHasTools(payloadObj: Record<string, unknown>): boolean {
  const tools = payloadObj['tools'];
  return Array.isArray(tools) && tools.length > 0;
}

function resolveBaseUrlHostname(baseUrl: string): string | undefined {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return undefined;
  }
}

function longTtlRuleMatches(rule: EndpointHostRule, hostname: string): boolean {
  if (rule.match === 'host') {
    return hostname === rule.pattern;
  }
  if (rule.match === 'hostSuffix') {
    return (
      hostname.endsWith(rule.pattern) &&
      (rule.hostPattern === undefined || new RegExp(rule.hostPattern, 'u').test(hostname))
    );
  }
  return false;
}

function isLongTtlEligibleEndpoint(baseUrl: string | undefined): boolean {
  if (typeof baseUrl !== 'string') {
    return false;
  }
  const hostname = resolveBaseUrlHostname(baseUrl)?.toLowerCase();
  if (!hostname) {
    return false;
  }
  return REGISTRY_ENDPOINT_HOST_RULES.some(
    (rule) => rule.longTtlPromptCache && longTtlRuleMatches(rule, hostname),
  );
}

function resolveAnthropicEphemeralCacheControl(
  baseUrl: string | undefined,
  cacheRetention: AnthropicPayloadPolicyInput['cacheRetention'],
): AnthropicEphemeralCacheControl | undefined {
  const envRetention =
    typeof process !== 'undefined' && process.env?.['AGIWORKFORCE_CACHE_RETENTION'] === 'long'
      ? 'long'
      : 'short';
  const retention = cacheRetention ?? envRetention;
  if (retention === 'none') {
    return undefined;
  }
  // The hour-long TTL is Anthropic's; a host that speaks its Messages dialect
  // documents its own lifetimes, and the registry says which accept `ttl`. No
  // base URL is the SDK's default, Anthropic's own API.
  const ttl =
    retention === 'long' && (baseUrl === undefined || isLongTtlEligibleEndpoint(baseUrl))
      ? '1h'
      : undefined;
  return { type: 'ephemeral', ...(ttl ? { ttl } : {}) };
}

/**
 * The system prompt takes one breakpoint on the last block of its stable part,
 * which covers everything before it. Text after the cache boundary holds for
 * this turn only and is split into a block of its own after the marker. Where
 * the stable part marks the end of the text every user is sent, that part
 * becomes a block of its own and takes `sharedControl`: Anthropic's cache is
 * shared across the workspace, so every user's first turn reads the toolset
 * and the shared system text, and only the user's own instructions are
 * written for them. A block the caller already marked keeps its marker and
 * the policy adds none. Returns whether the shared marker was placed.
 */
function applyAnthropicCacheControlToSystem(
  system: unknown,
  cacheControl: AnthropicEphemeralCacheControl,
  sharedControl: AnthropicEphemeralCacheControl | undefined,
): boolean {
  if (!Array.isArray(system)) {
    return false;
  }

  const normalizedBlocks: Array<unknown> = [];
  let stableEnd = -1;
  let sharedEnd = -1;
  let callerMarked = false;
  let boundaryReached = false;
  for (const block of system) {
    if (!block || typeof block !== 'object') {
      normalizedBlocks.push(block);
      continue;
    }
    const record = block as Record<string, unknown>;
    if (record['cache_control'] !== undefined) callerMarked = true;
    if (boundaryReached || record['type'] !== 'text' || typeof record['text'] !== 'string') {
      normalizedBlocks.push(block);
      continue;
    }
    const text = record['text'];
    const layers = splitSystemPromptCacheLayers(text);
    const hasBoundary = text.includes(SYSTEM_PROMPT_CACHE_BOUNDARY);
    if (!hasBoundary && layers.shared === undefined) {
      normalizedBlocks.push(record);
      stableEnd = normalizedBlocks.length - 1;
      continue;
    }

    boundaryReached = hasBoundary;
    const { cache_control: existingCacheControl, ...rest } = record as Record<string, unknown> & {
      cache_control?: unknown;
    };
    if (layers.shared) {
      normalizedBlocks.push({ ...rest, text: layers.shared });
      sharedEnd = normalizedBlocks.length - 1;
      stableEnd = sharedEnd;
    }
    if (layers.personal) {
      normalizedBlocks.push({
        ...rest,
        text: layers.personal,
        ...(existingCacheControl !== undefined ? { cache_control: existingCacheControl } : {}),
      });
      stableEnd = normalizedBlocks.length - 1;
    }
    if (layers.dynamicSuffix) {
      normalizedBlocks.push({ ...rest, text: layers.dynamicSuffix });
    }
  }

  system.splice(0, system.length, ...normalizedBlocks);
  if (callerMarked) return false;
  const mark = (index: number, control: AnthropicEphemeralCacheControl) => {
    const target = index >= 0 ? normalizedBlocks[index] : undefined;
    if (target && typeof target === 'object') {
      (target as Record<string, unknown>)['cache_control'] = control;
    }
  };
  mark(stableEnd, cacheControl);
  if (sharedControl && sharedEnd >= 0 && sharedEnd !== stableEnd) {
    mark(sharedEnd, sharedControl);
    return true;
  }
  return false;
}

function stripAnthropicSystemPromptBoundary(system: unknown): void {
  if (!Array.isArray(system)) {
    return;
  }

  for (const block of system) {
    if (!block || typeof block !== 'object') {
      continue;
    }
    const record = block as Record<string, unknown>;
    if (record['type'] === 'text' && typeof record['text'] === 'string') {
      record['text'] = stripSystemPromptCacheBoundary(record['text']);
    }
  }
}

function acceptsMessageBreakpoint(type: unknown): boolean {
  return type === 'text' || type === 'image' || type === 'tool_result';
}

function looksLikeTurnContextBlock(block: unknown): boolean {
  if (!block || typeof block !== 'object') return false;
  const record = block as Record<string, unknown>;
  return record['type'] === 'text' && isTurnContextText(record['text']);
}

function isPersonTurnBlock(block: unknown): boolean {
  if (typeof block === 'string') return !isTurnContextText(block);
  if (!block || typeof block !== 'object') return false;
  const type = (block as Record<string, unknown>)['type'];
  return (type === 'text' || type === 'image') && !looksLikeTurnContextBlock(block);
}

/**
 * The anchor: the last block a person wrote before the conversation
 * breakpoint, in an earlier message. Later requests repeat it byte for byte,
 * but not what follows it: the turn context that joins a turn is gone from the
 * history the next turn sends, so every entry a tool loop wrote after it is
 * unreadable then, and a breakpoint walks back only twenty positions, which a
 * loop of a few steps outgrows. A marker kept on the person's message is read
 * on every step of the loop, which keeps it alive, and is the entry the next
 * turn reads when its own breakpoint cannot reach that far.
 */
function anchorPersonTurn(
  messages: unknown[],
  before: number,
  cacheControl: AnthropicEphemeralCacheControl,
): void {
  for (let index = before - 1; index >= 0; index -= 1) {
    const record = messages[index] as Record<string, unknown> | null;
    if (record?.['role'] !== 'user') continue;
    const content = record['content'];
    if (typeof content === 'string') {
      if (!isPersonTurnBlock(content)) continue;
      record['content'] = [{ type: 'text', text: content, cache_control: cacheControl }];
      return;
    }
    if (!Array.isArray(content)) continue;
    for (let blockIndex = content.length - 1; blockIndex >= 0; blockIndex -= 1) {
      const block: unknown = content[blockIndex];
      if (!isPersonTurnBlock(block)) continue;
      const blockRecord = block as Record<string, unknown>;
      if (blockRecord['cache_control'] === undefined) blockRecord['cache_control'] = cacheControl;
      return;
    }
  }
}

/**
 * The breakpoint goes on the last block of the conversation itself, ahead of
 * any turn context: the next request carries the same history without this
 * turn's context, so only a breakpoint before it can be read back.
 */
function applyAnthropicCacheControlToMessages(
  messages: unknown,
  cacheControl: AnthropicEphemeralCacheControl,
): void {
  if (!Array.isArray(messages)) return;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message: unknown = messages[index];
    if (!message || typeof message !== 'object') return;
    const record = message as Record<string, unknown>;
    // A system message in the history sets effort or carries turn context; neither is cached.
    if (record['role'] === 'system') continue;
    if (record['role'] !== 'user') return;

    const content = record['content'];
    if (typeof content === 'string') {
      if (isTurnContextText(content)) continue;
      record['content'] = [{ type: 'text', text: content, cache_control: cacheControl }];
      anchorPersonTurn(messages, index, cacheControl);
      return;
    }
    if (!Array.isArray(content)) return;

    for (let blockIndex = content.length - 1; blockIndex >= 0; blockIndex -= 1) {
      const block: unknown = content[blockIndex];
      if (looksLikeTurnContextBlock(block)) continue;
      if (!block || typeof block !== 'object') return;
      const blockRecord = block as Record<string, unknown>;
      if (acceptsMessageBreakpoint(blockRecord['type'])) {
        blockRecord['cache_control'] = cacheControl;
        anchorPersonTurn(messages, index, cacheControl);
      }
      return;
    }
  }
}

function applyAnthropicCacheControlToTools(
  tools: unknown,
  cacheControl: AnthropicEphemeralCacheControl,
  sharedToolCount: number | undefined,
): void {
  if (!Array.isArray(tools) || tools.length === 0) return;
  if (tools.some((tool) => (tool as Record<string, unknown> | null)?.['cache_control'])) return;
  const last: unknown = tools[(sharedToolCount ?? tools.length) - 1];
  if (!last || typeof last !== 'object') return;
  (last as Record<string, unknown>)['cache_control'] = cacheControl;
}

export function resolveAnthropicPayloadPolicy(
  input: AnthropicPayloadPolicyInput,
): AnthropicPayloadPolicy {
  const capabilities = resolveProviderRequestCapabilities({
    provider: input.provider,
    api: input.api,
    baseUrl: input.baseUrl,
  });

  return {
    allowsServiceTier: capabilities.allowsAnthropicServiceTier,
    cacheControl:
      input.enableCacheControl === true
        ? resolveAnthropicEphemeralCacheControl(input.baseUrl, input.cacheRetention)
        : undefined,
    serviceTier: input.serviceTier,
    longTtlEligible: input.baseUrl === undefined || isLongTtlEligibleEndpoint(input.baseUrl),
  };
}

function lifetimeControl(
  lifetime: 'short' | 'long',
  policy: AnthropicPayloadPolicy,
): AnthropicEphemeralCacheControl {
  return lifetime === 'long' && policy.longTtlEligible === true
    ? { type: 'ephemeral', ttl: '1h' }
    : { type: 'ephemeral' };
}

export function applyAnthropicPayloadPolicyToParams(
  payloadObj: Record<string, unknown>,
  policy: AnthropicPayloadPolicy,
  lifetimes?: AnthropicCacheLifetimes,
  /** How many leading tools every account is sent, when one account's own follow them. */
  sharedToolCount?: number,
): void {
  if (
    policy.allowsServiceTier &&
    policy.serviceTier !== undefined &&
    payloadObj['service_tier'] === undefined
  ) {
    payloadObj['service_tier'] = policy.serviceTier;
  }

  if (!policy.cacheControl) {
    stripAnthropicSystemPromptBoundary(payloadObj['system']);
    return;
  }

  const planned = planAnthropicCacheBreakpoints(policy, {
    hasTools: payloadHasTools(payloadObj),
  });
  const plan = lifetimes
    ? {
        ...planned,
        system: lifetimeControl(lifetimes.personal, policy),
        tools: lifetimeControl(lifetimes.shared, policy),
      }
    : planned;
  // The shared marker sits at the end of the system text every user is sent,
  // which covers the toolset too; without that point the toolset is the
  // widest prefix every user shares. An account's own tools render ahead of the
  // system text, so with them on the turn no other account reads past the
  // tools everyone is sent, and the marker goes on the last of those.
  const sharedPlaced = plan.system
    ? applyAnthropicCacheControlToSystem(
        payloadObj['system'],
        plan.system,
        sharedToolCount === undefined ? (plan.tools ?? plan.system) : undefined,
      )
    : false;
  if (plan.tools && !sharedPlaced && payloadHasTools(payloadObj)) {
    applyAnthropicCacheControlToTools(payloadObj['tools'], plan.tools, sharedToolCount);
  }
  if (plan.conversation) {
    applyAnthropicCacheControlToMessages(payloadObj['messages'], plan.conversation);
  }
}
