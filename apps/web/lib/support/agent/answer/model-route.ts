import 'server-only';

import { randomUUID } from 'node:crypto';
import { openAIWireRequestToChatRequest } from '@agiworkforce/provider-protocol';
import {
  getModelEffortOptions,
  getModelReasoning,
  MODEL_FAMILY_REGISTRY,
  resolveModelFamilySlot,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  type ModelFamilySlot,
} from '@agiworkforce/types';
import { resolveWireMode } from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import {
  buildServerProviderAdapter,
  toGenericUpstreamError,
} from '@/lib/services/provider-adapter-service';
import { withShortCallRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import {
  lookupSemanticResponseCache,
  recordSemanticCacheHit,
  storeSemanticResponseCache,
  type SemanticCacheKeyFields,
  type SemanticCacheSafety,
} from '@/lib/services/semantic-response-cache-service';
import { resolvePrompt } from '@/lib/prompts/prompt-registry';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { assertNoLeaks } from '@/lib/leak-detector';
import { platformLeverOn, SUPPORT_AGENT_LEVER } from '@/lib/feature-flags/platform-levers';
import { logger } from '@/lib/logger';
import { admitManagedCloudRoute } from '@/lib/server/managed-cloud-routing/admission';
import type { SupportModelCallGate } from '../types';

/**
 * Support is a company function, not a plan entitlement: every asker is routed
 * on the lowest paid tier, whatever plan they hold and whether or not they are
 * signed in.
 */
const SUPPORT_ROUTING_TIER = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

export const SUPPORT_MODEL_FAMILY: ModelFamilySlot = 'openai/gpt-fast';

/**
 * The stable family slot a provider serves at a tier, read from the family
 * registry, so the choice names a provider and a tier and never a model family.
 */
function stableFamilySlot(provider: string, tier: string): ModelFamilySlot | null {
  const slots = Object.entries(MODEL_FAMILY_REGISTRY) as [
    ModelFamilySlot,
    (typeof MODEL_FAMILY_REGISTRY)[ModelFamilySlot],
  ][];
  const matches = slots.filter(
    ([, family]) =>
      family.provider === provider && family.tier === tier && family.lifecyclePolicy === 'stable',
  );
  // None or several is a catalog change this choice has not been reviewed
  // against: the turn answers "no route" rather than guess, and the support
  // answer route, which shares this module, keeps working.
  return matches.length === 1 ? matches[0]![0] : null;
}

/**
 * The family slot a support conversation turn runs on. A turn reads account
 * checks and a stored thread and must keep to a strict JSON reply, so it is
 * chosen by the support turn eval, not assumed to match the
 * single-shot answer's slot.
 */
export const SUPPORT_TURN_MODEL_FAMILY: ModelFamilySlot | null = stableFamilySlot(
  'anthropic',
  'fast',
);

export const SUPPORT_TURN_PROMPT_ID = 'support.turn';

/**
 * A support answer drawn only from help excerpts already inside the prompt
 * offers the model no tool, carries no attachment and samples at zero, so an
 * identical question over identical excerpts has one correct answer and a
 * repeat may be served from cache. An answer that also read the asker's
 * account (account facts, a tool's findings, a stored conversation) is about
 * one person at one moment: it is never stored, so it can never be served to
 * anyone else or to the same person after the account changed.
 */
export function supportCacheSafety(personal: boolean): SemanticCacheSafety {
  return {
    toolsOffered: false,
    attachmentsPresent: false,
    freshDataRequired: personal,
    temperature: 0,
  };
}

/**
 * A support answer needs no extended reasoning: thinking tokens are spent from
 * the same small output budget and a reply cut short is not valid JSON. So the
 * call asks for the least the catalog says the routed model offers: effort
 * 'none' where it is listed; otherwise thinking switched off where the model
 * allows it, at its lowest effort. A model with neither control is sent none.
 */
const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

type SupportEffort = (typeof EFFORT_ORDER)[number];

export function lowestSupportedEffort(modelKey: string): SupportEffort | undefined {
  const options = getModelEffortOptions(modelKey);
  return EFFORT_ORDER.find((effort) => options.includes(effort));
}

export function supportReasoningControls(modelKey: string): {
  effort?: SupportEffort;
  thinkingDisabled: boolean;
} {
  const effort = lowestSupportedEffort(modelKey);
  if (effort === 'none') return { effort, thinkingDisabled: false };
  const reasoning = getModelReasoning(modelKey);
  const thinkingDisabled =
    reasoning.capable === true &&
    reasoning.canDisableThinking !== false &&
    Boolean(reasoning.request?.togglePath);
  return { ...(effort ? { effort } : {}), thinkingDisabled };
}

export type SupportModelResult =
  | { status: 'ok'; text: string; route: { provider: string; modelKey: string } }
  | {
      status: 'unavailable';
      reason:
        | 'disabled'
        | 'no_route'
        | 'limit_reached'
        | 'provider_error'
        | 'empty_response'
        | 'prompt_rejected';
      route: { provider: string; modelKey: string } | null;
    };

/**
 * The founder console's support agent lever, under SUPPORT_AGENT_ENABLED as its
 * break-glass: on unless one of them says off.
 */
export function isSupportAgentEnabled(): Promise<boolean> {
  return platformLeverOn(SUPPORT_AGENT_LEVER);
}

export interface SupportModelCallInput {
  userMessage: string;
  promptId: typeof SUPPORT_TURN_PROMPT_ID;
  maxOutputTokens: number;
  /** Defaults to SUPPORT_MODEL_FAMILY; null means no slot was resolved, so there is no route. */
  family?: ModelFamilySlot | null;
  /**
   * True when the user message carries anything about the asker: account
   * facts, tool findings or their stored conversation. A personal call is
   * never read from or written to the response cache.
   */
  personal: boolean;
  userId: string | null;
  organizationId?: string | null;
  surface: 'app' | 'marketing';
  admitModelCall: SupportModelCallGate;
  signal?: AbortSignal;
}

async function modelCallAdmitted(gate: SupportModelCallGate): Promise<boolean> {
  try {
    return await gate();
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      '[support-agent] model call gate failed; refusing the call',
    );
    return false;
  }
}

export async function callSupportModel(input: SupportModelCallInput): Promise<SupportModelResult> {
  if (!(await isSupportAgentEnabled())) {
    return { status: 'unavailable', reason: 'disabled', route: null };
  }

  if (input.family === null) {
    logger.error('[support-agent] no family slot resolved for the support turn');
    return { status: 'unavailable', reason: 'no_route', route: null };
  }
  const modelKey = resolveModelFamilySlot(input.family ?? SUPPORT_MODEL_FAMILY);
  const admission = await admitManagedCloudRoute({
    kind: 'platform',
    account: input.userId
      ? { db: null, userId: input.userId, organizationId: input.organizationId ?? null }
      : null,
    planTier: SUPPORT_ROUTING_TIER,
    need: {
      selection: modelKey,
      exactSelection: true,
      requiredCapabilities: ['structuredOutput'],
      taskType: 'simple_chat',
    },
  });
  if (admission.status === 'refused') {
    logger.warn(
      {
        family: input.family ?? SUPPORT_MODEL_FAMILY,
        reason: admission.reason,
        code: admission.code,
      },
      '[support-agent] no admissible route for the support family',
    );
    return { status: 'unavailable', reason: 'no_route', route: null };
  }
  const { route, dispatchProvider } = admission;
  if (route.modelKey !== modelKey) {
    logger.error('[support-agent] selected model does not match the support family');
    return { status: 'unavailable', reason: 'no_route', route: null };
  }

  const routeInfo = { provider: route.provider, modelKey: route.modelKey };
  const prompt = resolvePrompt(input.promptId);
  const cacheSafety = supportCacheSafety(input.personal);
  const system = prompt.text;
  const cacheFields: SemanticCacheKeyFields = {
    callType: 'support-answer',
    tenantId: input.userId ?? 'anonymous',
    provider: route.provider,
    modelId: route.modelKey,
    routeId: route.routeId,
    promptStamps: [prompt.stamp],
    systemPrompt: system,
    input: input.userMessage,
  };

  try {
    assertNoLeaks('support-agent-prompt', { system, user: input.userMessage });
  } catch {
    logger.error('[support-agent] prompt rejected by leak detector');
    return { status: 'unavailable', reason: 'prompt_rejected', route: routeInfo };
  }

  const chatRequest = openAIWireRequestToChatRequest({
    model: route.providerModelId,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: input.userMessage },
    ],
    max_tokens: input.maxOutputTokens,
    temperature: 0,
    stream: false,
  });
  const reasoningControls = supportReasoningControls(route.modelKey);
  if (reasoningControls.effort) chatRequest.effort = reasoningControls.effort;
  if (reasoningControls.thinkingDisabled) chatRequest.thinking = { type: 'disabled' };
  chatRequest.responseFormat = { type: 'json_object' };

  const wireMode = resolveWireMode(dispatchProvider);

  const cached = await lookupSemanticResponseCache(cacheFields, cacheSafety);
  if (cached.outcome === 'hit' && cached.entry) {
    await recordSemanticCacheHit({
      userId: input.userId ?? 'anonymous',
      provider: route.provider,
      modelId: route.modelKey,
      routeId: route.routeId,
      surface: input.surface,
      sourceRef: `support-cache:${randomUUID()}`,
      promptStamps: [prompt.stamp],
      usage: cached.entry.usage,
    });
    return { status: 'ok', text: cached.entry.content, route: routeInfo };
  }

  if (!(await modelCallAdmitted(input.admitModelCall))) {
    return { status: 'unavailable', reason: 'limit_reached', route: routeInfo };
  }

  try {
    const response = await drainToLlmResponse(
      adapterStream(dispatchProvider, chatRequest, input.signal),
      route.modelKey,
      (chunk) => toGenericUpstreamError(dispatchProvider, chunk),
      wireMode,
    );
    const usage = {
      promptTokens: response.promptTokens,
      completionTokens: response.completionTokens,
      totalTokens: response.totalTokens,
      cacheReadInputTokens: response.cachedInputTokens,
      cacheCreationInputTokens: response.cacheCreationInputTokens,
      cacheCreation1hInputTokens: response.cacheCreation1hInputTokens,
    };
    await recordSettledProviderCost({
      userId: input.userId ?? 'anonymous',
      provider: route.provider,
      model: route.modelKey,
      routeId: route.routeId,
      actualCostCents: LLMCostCalculator.calculateCost(
        route.provider,
        route.modelKey,
        usage,
        undefined,
        route.routeId,
      ),
      providerEstimatedCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
        route.provider,
        route.modelKey,
        usage,
        undefined,
        route.routeId,
      ),
      sourceRef: `support:${randomUUID()}`,
      taskOutcome: 'delivered',
      surface: input.surface,
      customerCanonicalMicrousd: 0,
      usage,
      promptIds: [prompt.stamp],
    });

    const text = response.content.trim();
    if (!text) return { status: 'unavailable', reason: 'empty_response', route: routeInfo };
    await storeSemanticResponseCache(
      cacheFields,
      {
        content: text,
        usage: {
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens,
          cachedInputTokens: usage.cacheReadInputTokens,
        },
      },
      cacheSafety,
    );
    return { status: 'ok', text, route: routeInfo };
  } catch (error) {
    logger.error(
      {
        provider: route.provider,
        error: error instanceof Error ? error.message : String(error),
      },
      '[support-agent] provider call failed',
    );
    return { status: 'unavailable', reason: 'provider_error', route: routeInfo };
  }
}

function adapterStream(
  provider: string,
  chatRequest: ReturnType<typeof openAIWireRequestToChatRequest>,
  signal: AbortSignal | undefined,
): ReturnType<ReturnType<typeof buildServerProviderAdapter>['stream']> {
  const adapter = withShortCallRetry(buildServerProviderAdapter(provider));
  return adapter.stream(chatRequest, signal ?? new AbortController().signal);
}
