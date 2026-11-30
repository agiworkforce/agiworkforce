import 'server-only';

import { randomUUID } from 'node:crypto';
import { openAIWireRequestToChatRequest } from '@agiworkforce/provider-protocol';
import {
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

const MAX_OUTPUT_TOKENS = 400;

/**
 * Support is a company function, not a plan entitlement: every asker is routed
 * on the lowest paid tier, whatever plan they hold and whether or not they are
 * signed in.
 */
const SUPPORT_ROUTING_TIER = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

export const SUPPORT_SYSTEM_PROMPT_ID = 'support.system';

export const SUPPORT_MODEL_FAMILY: ModelFamilySlot = 'openai/gpt-fast';

/**
 * The support answer is drawn only from excerpts already inside the prompt, it
 * offers the model no tool, carries no attachment and samples at zero, so an
 * identical question over identical excerpts has one correct answer and a
 * repeat may be served from cache.
 */
const SUPPORT_CACHE_SAFETY: SemanticCacheSafety = {
  toolsOffered: false,
  attachmentsPresent: false,
  freshDataRequired: false,
  temperature: 0,
};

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

  const modelKey = resolveModelFamilySlot(SUPPORT_MODEL_FAMILY);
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
    return { status: 'unavailable', reason: 'no_route', route: null };
  }
  const { route, dispatchProvider } = admission;
  if (route.modelKey !== modelKey) {
    logger.error('[support-agent] selected model does not match the support family');
    return { status: 'unavailable', reason: 'no_route', route: null };
  }

  const routeInfo = { provider: route.provider, modelKey: route.modelKey };
  const prompt = resolvePrompt(SUPPORT_SYSTEM_PROMPT_ID);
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
    max_tokens: MAX_OUTPUT_TOKENS,
    temperature: 0,
    stream: false,
  });
  chatRequest.effort = 'none';
  chatRequest.responseFormat = { type: 'json_object' };

  const wireMode = resolveWireMode(dispatchProvider);

  const cached = await lookupSemanticResponseCache(cacheFields, SUPPORT_CACHE_SAFETY);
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
      SUPPORT_CACHE_SAFETY,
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
  const adapter = buildServerProviderAdapter(provider);
  return adapter.stream(chatRequest, signal ?? new AbortController().signal);
}
