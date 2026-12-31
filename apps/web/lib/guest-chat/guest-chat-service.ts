import 'server-only';

import { randomUUID } from 'node:crypto';

import type { KeyValueStore } from '@agiworkforce/key-value';
import {
  OpenAIWireAssembler,
  openAIWireRequestToChatRequest,
  stripSystemPromptCacheBoundary,
  toProviderApiModelId,
} from '@agiworkforce/provider-protocol';
import {
  getDefaultModelFor,
  getGatewayHarness,
  getModelRegistryFacts,
  getRegistryRoute,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';

import { estimateTokens } from '@agiworkforce/routing';

import { resolveWireMode } from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import {
  classifyStreamErrorChunk,
  mapClassifiedUpstreamError,
} from '@/app/api/llm/v1/chat/completions/lib/upstream-error-copy';
import {
  buildTextOnlyPreamble,
  servingModelFor,
} from '@/app/api/llm/v1/chat/completions/lib/capability-preamble';
import { logger } from '@/lib/logger';
import type { ResolvePromptOptions } from '@/lib/prompts/prompt-registry';
import { openRouterFailoverSlugFor, openRouterSlugFor } from '@/lib/services/aggregator-routing';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import {
  LLMCostCalculator,
  normalizeProviderId,
  type TokenUsage,
} from '@/lib/services/llm-cost-calculator';
import {
  buildServerProviderAdapter,
  resolveProviderFromModel,
} from '@/lib/services/provider-adapter-service';
import { withShortCallRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';

import type { GuestChatConfig } from './config';
import { GUEST_CHAT_ERROR_CODES, type GuestChatRequest } from './contract';

const GUEST_PLAN_TIER = 'free';
const OPENROUTER_PROVIDERS: ReadonlySet<string> = new Set(['openrouter', 'open_router']);
const SPEND_KEY_PREFIX = 'guest-chat:spend:';
const SPEND_KEY_TTL_SECONDS = 2 * 24 * 60 * 60;
const GLOBAL_SPEND_SCOPE = 'global';
/** The owner other platform-paid calls settle under: a cost row must not say which visitor it was. */
const PLATFORM_COST_OWNER = 'anonymous';
const COST_OPERATION = 'guest_chat';
const UPSTREAM_FAILURE_MESSAGE = "Couldn't answer just now. Try again, or sign in for more models.";
const TIMEOUT_FAILURE_MESSAGE =
  'This model took too long to answer. Try again, or sign in for more models.';

export interface GuestChatModel {
  modelKey: string;
  provider: string;
  wireModel: string;
  routeId: string | null;
  zeroDataRetention: boolean;
}

export interface GuestChatUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  cacheWrite1hTokens?: number;
  cacheWrite12hTokens?: number;
  reasoningTokens?: number;
}

function registeredRoute(provider: string, modelKey: string) {
  const candidates = [
    `${provider}/${modelKey}`,
    `${normalizeProviderId(provider) ?? provider}/${modelKey}`,
  ];
  for (const routeId of candidates) {
    const route = getRegistryRoute(routeId);
    if (route) return { routeId, route };
  }
  return null;
}

export function guestChatModel(): GuestChatModel {
  const modelKey = getDefaultModelFor(GUEST_PLAN_TIER, 'chat');
  const provider = resolveProviderFromModel(modelKey);
  const registered = registeredRoute(provider, modelKey);
  const apiModelId = toProviderApiModelId(modelKey);
  const gatewayUpstream =
    registered && (getGatewayHarness(registered.route.harnessId) || !registered.route.isDefault)
      ? registered.route.providerModelId
      : undefined;
  const wireModel =
    gatewayUpstream ??
    (OPENROUTER_PROVIDERS.has(provider)
      ? (openRouterSlugFor(apiModelId) ?? openRouterFailoverSlugFor(apiModelId) ?? apiModelId)
      : apiModelId);
  return {
    modelKey,
    provider,
    wireModel,
    routeId: registered?.routeId ?? null,
    zeroDataRetention: getModelRegistryFacts(modelKey)?.isRouter === true,
  };
}

export function guestChatSystemPrompt(
  model: GuestChatModel,
  options: { promptSelection?: ResolvePromptOptions; now?: Date } = {},
): string {
  return stripSystemPromptCacheBoundary(
    buildTextOnlyPreamble({
      servingModel: servingModelFor(model.modelKey, { kind: 'assigned' }),
      ...options,
    }),
  );
}

export function buildGuestChatRequest(
  model: GuestChatModel,
  messages: GuestChatRequest['messages'],
  config: GuestChatConfig,
): ChatRequest {
  const request = openAIWireRequestToChatRequest({
    model: model.wireModel,
    messages: messages.map((message) => ({ role: message.role, content: message.content })),
    max_tokens: config.maxOutputTokens,
    stream: true,
  });
  return {
    ...request,
    system: guestChatSystemPrompt(model),
    ...(model.zeroDataRetention ? { zeroDataRetentionOnly: true } : {}),
  };
}

function withUsage(current: GuestChatUsage | null, chunk: StreamChunk): GuestChatUsage | null {
  if (chunk.type !== 'usage') return current;
  const { cacheReadTokens, cacheWriteTokens, cacheWrite1hTokens, cacheWrite12hTokens } = chunk;
  return {
    ...current,
    ...(cacheReadTokens === undefined ? {} : { cacheReadTokens }),
    ...(cacheWriteTokens === undefined ? {} : { cacheWriteTokens }),
    ...(cacheWrite1hTokens === undefined ? {} : { cacheWrite1hTokens }),
    ...(cacheWrite12hTokens === undefined ? {} : { cacheWrite12hTokens }),
    ...(chunk.reasoningTokens === undefined ? {} : { reasoningTokens: chunk.reasoningTokens }),
    inputTokens: chunk.inputTokens ?? current?.inputTokens ?? 0,
    outputTokens: chunk.outputTokens ?? current?.outputTokens ?? 0,
  };
}

export function streamGuestChat(input: {
  model: GuestChatModel;
  chatRequest: ChatRequest;
  signal: AbortSignal;
  onSettled: (usage: GuestChatUsage | null) => Promise<void>;
}): ReadableStream<Uint8Array> {
  const adapter = withShortCallRetry(buildServerProviderAdapter(input.model.provider));
  const assembler = new OpenAIWireAssembler({
    model: input.model.modelKey,
    wireMode: resolveWireMode(input.model.provider),
  });
  const encoder = new TextEncoder();
  const frame = (event: unknown) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
  const consumerGone = new AbortController();
  const providerSignal = AbortSignal.any([input.signal, consumerGone.signal]);

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (bytes: Uint8Array) => {
        if (!consumerGone.signal.aborted) controller.enqueue(bytes);
      };
      const fail = (message: string) => {
        const failure = {
          type: 'error',
          code: GUEST_CHAT_ERROR_CODES.upstream,
          message,
          retryable: true,
        } as StreamChunk;
        for (const event of assembler.sseChunks(failure)) send(frame(event));
      };
      let usage: GuestChatUsage | null = null;
      let reportedError = false;
      let answerStarted = false;
      try {
        for await (const chunk of adapter.stream(input.chatRequest, providerSignal)) {
          usage = withUsage(usage, chunk);
          if (chunk.type === 'error') {
            reportedError = true;
            logger.warn(
              { provider: input.model.provider, model: input.model.modelKey },
              '[guest-chat] the provider reported an error',
            );
            fail(
              input.signal.aborted
                ? TIMEOUT_FAILURE_MESSAGE
                : mapClassifiedUpstreamError(
                    classifyStreamErrorChunk(chunk),
                    input.model.provider,
                    { requestedModel: input.model.modelKey, answerStarted },
                  ).message,
            );
            continue;
          }
          if (chunk.type === 'text-delta') answerStarted = true;
          for (const event of assembler.sseChunks(chunk)) send(frame(event));
        }
        if (input.signal.aborted && !reportedError) fail(TIMEOUT_FAILURE_MESSAGE);
      } catch (error) {
        if (input.signal.aborted) {
          fail(TIMEOUT_FAILURE_MESSAGE);
        } else if (!consumerGone.signal.aborted) {
          logger.warn(
            { error, provider: input.model.provider, model: input.model.modelKey },
            '[guest-chat] the provider stream failed',
          );
          fail(UPSTREAM_FAILURE_MESSAGE);
        }
      }
      send(encoder.encode('data: [DONE]\n\n'));
      try {
        await input.onSettled(usage).catch((error: unknown) => {
          logger.warn({ error }, '[guest-chat] settling the turn failed');
        });
      } finally {
        if (!consumerGone.signal.aborted) controller.close();
      }
    },
    cancel() {
      consumerGone.abort();
    },
  });
}

export function guestSpendKey(now: Date, scope: string = GLOBAL_SPEND_SCOPE): string {
  const day = now.toISOString().slice(0, 10);
  return scope === GLOBAL_SPEND_SCOPE
    ? `${SPEND_KEY_PREFIX}${day}`
    : `${SPEND_KEY_PREFIX}${scope}:${day}`;
}

export type GuestSpendLimit = 'device' | 'ip' | 'global';

export interface GuestSpendHold {
  keys: readonly string[];
  reservedMicrousd: number;
}

export type GuestSpendAdmission =
  { ok: true; hold: GuestSpendHold } | { ok: false; limit: GuestSpendLimit };

function guestTokenUsage(usage: GuestChatUsage): TokenUsage {
  return {
    promptTokens: usage.inputTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    reasoningTokens: usage.reasoningTokens ?? 0,
    cacheReadInputTokens: usage.cacheReadTokens ?? 0,
    cacheCreationInputTokens: usage.cacheWriteTokens ?? 0,
    cacheCreation1hInputTokens: usage.cacheWrite1hTokens ?? 0,
    cacheCreation12hInputTokens: usage.cacheWrite12hTokens ?? 0,
  };
}

function guestTurnCostMicrousd(model: GuestChatModel, usage: GuestChatUsage, now: Date): number {
  return LLMCostCalculator.calculateCostMicrousd(
    model.provider,
    model.modelKey,
    guestTokenUsage(usage),
    now,
    model.routeId,
  );
}

/** Writes what a guest's turn cost AGI. The spend caps stand whether or not the row is written. */
async function recordGuestTurnCost(
  model: GuestChatModel,
  usage: GuestChatUsage,
  costMicrousd: number,
  now: Date,
): Promise<void> {
  const tokens = guestTokenUsage(usage);
  if (tokens.totalTokens === 0) return;
  try {
    await recordSettledProviderCost({
      userId: PLATFORM_COST_OWNER,
      organizationId: null,
      provider: model.provider,
      model: model.modelKey,
      routeId: model.routeId,
      actualCostCents: LLMCostCalculator.calculateCost(
        model.provider,
        model.modelKey,
        tokens,
        now,
        model.routeId,
      ),
      providerEstimatedCostMicrousd: costMicrousd,
      sourceRef: `guest-chat:${randomUUID()}`,
      taskOutcome: usage.outputTokens > 0 ? 'delivered' : 'undelivered',
      surface: 'web',
      workload: 'chat',
      billedCents: 0,
      customerCanonicalMicrousd: 0,
      usage: { ...tokens, operation: COST_OPERATION, funding: 'agi_absorbed' },
    });
  } catch (error) {
    logger.error(
      { error, provider: model.provider, model: model.modelKey },
      '[guest-chat] the turn’s cost row could not be written',
    );
  }
}

/**
 * The most a turn can cost: every message it carries as input and the whole
 * output ceiling. Throws when the model cannot be priced, so an unpriced turn
 * is never admitted.
 */
export function estimateGuestTurnMicrousd(
  model: GuestChatModel,
  chatRequest: ChatRequest,
  now: Date,
): number {
  const text = [
    typeof chatRequest.system === 'string'
      ? chatRequest.system
      : JSON.stringify(chatRequest.system),
    ...chatRequest.messages.map((message) =>
      typeof message.content === 'string' ? message.content : JSON.stringify(message.content),
    ),
  ].join('\n');
  return guestTurnCostMicrousd(
    model,
    {
      inputTokens: estimateTokens(text, model.modelKey),
      outputTokens: chatRequest.maxOutputTokens ?? 0,
    },
    now,
  );
}

/**
 * Holds a turn's most expensive outcome against the visitor's device, its
 * network and every guest together, before the provider is called. A turn
 * that would take any of the three past its daily cap is refused and nothing
 * is held.
 */
export async function reserveGuestSpend(input: {
  store: KeyValueStore;
  now: Date;
  visitorId: string;
  networkId: string;
  amountMicrousd: number;
  config: Pick<
    GuestChatConfig,
    'deviceSpendMicrousdPerDay' | 'ipSpendMicrousdPerDay' | 'globalSpendMicrousdPerDay'
  >;
}): Promise<GuestSpendAdmission> {
  const amount = Math.max(0, Math.ceil(input.amountMicrousd));
  const scopes: ReadonlyArray<{ limit: GuestSpendLimit; key: string; cap: number }> = [
    {
      limit: 'global',
      key: guestSpendKey(input.now),
      cap: input.config.globalSpendMicrousdPerDay,
    },
    {
      limit: 'ip',
      key: guestSpendKey(input.now, `ip:${input.networkId}`),
      cap: input.config.ipSpendMicrousdPerDay,
    },
    {
      limit: 'device',
      key: guestSpendKey(input.now, `device:${input.visitorId}`),
      cap: input.config.deviceSpendMicrousdPerDay,
    },
  ];
  const held: string[] = [];
  try {
    for (const scope of scopes) {
      const total = await input.store.increment(scope.key, amount);
      held.push(scope.key);
      await input.store.expire(scope.key, SPEND_KEY_TTL_SECONDS);
      if (total > scope.cap) {
        await releaseGuestSpend(input.store, held, amount);
        return { ok: false, limit: scope.limit };
      }
    }
  } catch (error) {
    await releaseGuestSpend(input.store, held, amount);
    throw error;
  }
  return { ok: true, hold: { keys: held, reservedMicrousd: amount } };
}

function spendScopeOf(key: string): string {
  const segments = key.slice(SPEND_KEY_PREFIX.length).split(':');
  return segments.length > 1 ? (segments[0] ?? GLOBAL_SPEND_SCOPE) : GLOBAL_SPEND_SCOPE;
}

async function releaseGuestSpend(
  store: KeyValueStore,
  keys: readonly string[],
  amount: number,
): Promise<void> {
  for (const key of keys) {
    try {
      await store.increment(key, -amount);
    } catch (error) {
      logger.error(
        { error, spendScope: spendScopeOf(key), amountMicrousd: amount },
        '[guest-chat] a refused turn’s spend hold could not be released',
      );
    }
  }
}

/**
 * Replaces the held estimate with what the turn cost. A turn whose usage never
 * arrived, or whose cost cannot be computed, keeps its whole hold: the
 * provider may have billed it. What a counted turn cost also becomes a cost
 * row, which names no visitor.
 */
export async function settleGuestSpend(input: {
  store: KeyValueStore;
  hold: GuestSpendHold;
  model: GuestChatModel;
  usage: GuestChatUsage | null;
  now: Date;
}): Promise<number> {
  if (!input.usage) return input.hold.reservedMicrousd;
  let cost: number;
  try {
    cost = guestTurnCostMicrousd(input.model, input.usage, input.now);
  } catch (error) {
    logger.error(
      { error, provider: input.model.provider, model: input.model.modelKey },
      '[guest-chat] the turn could not be priced; its whole hold stays spent',
    );
    return input.hold.reservedMicrousd;
  }
  const delta = Math.max(0, Math.ceil(cost)) - input.hold.reservedMicrousd;
  if (delta !== 0) {
    for (const key of input.hold.keys) await input.store.increment(key, delta);
  }
  await recordGuestTurnCost(input.model, input.usage, cost, input.now);
  return input.hold.reservedMicrousd + delta;
}
