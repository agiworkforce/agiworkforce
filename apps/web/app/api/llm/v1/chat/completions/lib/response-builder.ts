import { ProviderConfigurationError } from '@/lib/services/provider-configuration-error';
import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { classifyError } from '@agiworkforce/provider-runtime';
import { secureToken } from '@/lib/secure-random';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { calculateCacheSavings, logCacheAnalytics } from '@/lib/prompt-cache-helper';
import { toOtelAttributes } from '@/lib/cost-tracker';
import { buildCpstUsageFields } from '@/lib/cpst-telemetry';
import { getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { settleJsonObjectCompletion, wantsJsonObject } from './json-object-mode';
import { settleJsonSchemaCompletion, wantsJsonSchema } from './json-schema-mode';
import { mapClassifiedUpstreamError, type UpstreamErrorShape } from './upstream-error-copy';
import { turnRefusalResponse, upstreamErrorReply } from './turn-refusal-reply';
import { compactionUsageFields } from './context-window';
import { addRouteLaneHeader } from '@/lib/services/free-lane/plan';
import { addConnectorOfferHeader } from '@/lib/connectors/connector-offer-header';
import { addResearchOfferHeader } from '@/lib/research-offer';
import { addWorkModeHeaders } from './turn-work-mode';
import { describeSecretRedactionNotice } from '@agiworkforce/cloud-contracts';
import { addContextWindowNoticeHeader } from '@agiworkforce/cloud-contracts';
import {
  observeFreeLaneSettlement,
  recordRouteOutcome,
  recordServedRouteAffinity,
  routeAffinityTtlMs,
} from '@/lib/services/free-lane/runtime-state-service';
import { getRoutePricing } from '@agiworkforce/model-registry';
import { servedOnIsolatedPromotionCredential } from '@/lib/server/free-model-promotion';
import { reportProviderAccountWorks } from '@/lib/server/incident/provider-account';
import { buildServingRouteId } from './tool-loop-anthropic';
import { routeOutcomeClassForError } from './tool-loop';
import { canPersistAssistantTurn, persistAssistantTurn } from './assistant-turn-persistence';
import {
  classifyEmptyTurn,
  isBlockedFinishReason,
  isCleanFinishReason,
  isEmptyTurnOutput,
  isTurnTruncated,
} from './turn-completeness';
import { callerOwnsEmptyAnswer } from './turn-charge';
import type { ProcessedRequest } from './request-processor';
import {
  ManagedUsageRequestError,
  finalizeManagedUsageRequest,
  markManagedUsageClientDelivered,
} from '@/lib/services/managed-usage-request-service';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import type { GenerationAttempt } from '@/lib/services/generation-attempt';
import {
  hostedCodeExecutionEvidence,
  priceServerToolUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { offersDynamicFilteringWebTool } from '@/lib/web-search/native-search-pricing';
import { persistRoutingDecisionOutcome } from '@/lib/services/model-rollout/routing-decision-trace-service';

export async function buildNonStreamResponse(
  request: NextRequest,
  llmResponse: {
    model: string;
    content: string;
    tool_calls?: unknown;
    finishReason?: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    reasoningOutputTokens?: number;
    cacheCreationInputTokens?: number;
    cacheCreation1hInputTokens?: number;
    cacheCreation12hInputTokens?: number;
    cachedInputTokens?: number;
    webSearchRequests?: number;
    webFetchRequests?: number;
    codeExecutionRequests?: number;
    codeExecutionContainerIds?: string[];
    providerElapsedMs?: number;
    speed?: 'standard' | 'fast';
    citations?: unknown[];
    search_results?: unknown[];
  },
  processed: ProcessedRequest,
  userId: string,
  onSuccessfulTurn?: () => Promise<void>,
): Promise<NextResponse> {
  const {
    requestId,
    chatRequest,
    requestedModel,
    provider,
    quotaWarningHeader,
    usedFallback,
    resolvedTaskType,
    classifierConfidence,
    resolvedSlot,
    indicResult,
    freeTrial,
    secretRedactionCount,
  } = processed;

  const tokenUsage = {
    promptTokens: llmResponse.promptTokens,
    completionTokens: llmResponse.completionTokens,
    totalTokens: llmResponse.totalTokens,
    reasoningTokens: llmResponse.reasoningOutputTokens,
    cacheReadInputTokens: llmResponse.cachedInputTokens,
    cacheCreationInputTokens: llmResponse.cacheCreationInputTokens,
    cacheCreation1hInputTokens: llmResponse.cacheCreation1hInputTokens,
    cacheCreation12hInputTokens: llmResponse.cacheCreation12hInputTokens,
    speed: llmResponse.speed,
  };
  const hostedCodeExecution = hostedCodeExecutionEvidence(provider, {
    codeExecutionRequests: llmResponse.codeExecutionRequests,
    codeExecutionContainerIds: llmResponse.codeExecutionContainerIds,
    elapsedMs: llmResponse.providerElapsedMs,
  });
  const serverTools = priceServerToolUsage({
    provider,
    webSearchRequests: llmResponse.webSearchRequests,
    webFetchRequests: llmResponse.webFetchRequests,
    hostedCodeExecution,
    dynamicFilteringWebTool: offersDynamicFilteringWebTool(processed.llmRequest.tools),
  });
  const tokenProviderCostMicrousd = LLMCostCalculator.calculateCostMicrousd(
    provider,
    llmResponse.model,
    tokenUsage,
    undefined,
    buildServingRouteId(provider, llmResponse.model),
  );
  const providerCostMicrousd = freeTrial
    ? 0
    : tokenProviderCostMicrousd + serverTools.providerMicrousd;
  const billedCostMicrousd = freeTrial
    ? 0
    : (LLMCostCalculator.calculateListCostMicrousd(provider, llmResponse.model, tokenUsage) ??
        tokenProviderCostMicrousd) + serverTools.chargeMicrousd;

  // An answer with nothing in it is settled like a failed one: what it cost is booked as absorbed
  // while the account's day for such turns has room. A block, and the empty answer a developer API
  // call ended with, settle like any other.
  const finishReason = llmResponse.finishReason ?? null;
  const deliveredNothing = isEmptyTurnOutput({
    text: llmResponse.content ?? '',
    toolCalls: Array.isArray(llmResponse.tool_calls) ? llmResponse.tool_calls.length : 0,
    otherVisibleOutput: Boolean(
      llmResponse.citations?.length || llmResponse.search_results?.length,
    ),
  });
  const uncharged =
    deliveredNothing &&
    !isBlockedFinishReason(finishReason) &&
    !callerOwnsEmptyAnswer(processed, {
      endedCleanly: isCleanFinishReason(finishReason),
      // This response carries no reasoning.
      reasoningDelivered: false,
    });
  const billingOutcome = uncharged ? 'failed' : 'completed';
  const emptyAnswer = classifyEmptyTurn({ finishReason });
  const failedAttempt: { attempt?: GenerationAttempt } = uncharged
    ? { attempt: { outcome: 'failed', errorClass: emptyAnswer.code ?? emptyAnswer.category } }
    : {};
  // A provider that closed an empty answer without counts still billed the prompt.
  const absorbedMicrousd =
    (llmResponse.totalTokens > 0
      ? tokenProviderCostMicrousd
      : LLMCostCalculator.calculateCostMicrousd(
          provider,
          llmResponse.model,
          {
            promptTokens: processed.estimatedPromptTokens,
            completionTokens: 0,
            totalTokens: processed.estimatedPromptTokens,
          },
          undefined,
          buildServingRouteId(provider, llmResponse.model),
        )) + serverTools.providerMicrousd;

  const cpstUsage = buildCpstUsageFields(processed, { billingOutcome });

  if (processed.freeLane) {
    observeFreeLaneSettlement({
      routeId: processed.freeLane.dispatchedRouteId,
      usage: {
        inputTokens: llmResponse.promptTokens,
        outputTokens: llmResponse.completionTokens,
      },
      succeeded: !uncharged,
    });
  }

  if (processed.managedUsage) {
    await finalizeManagedUsageRequest({
      ...processed.managedUsage,
      outcome: billingOutcome,
      ...failedAttempt,
      actualCostMicrousd: uncharged ? 0 : billedCostMicrousd,
      providerCostMicrousd: uncharged ? 0 : providerCostMicrousd,
      ...(uncharged && absorbedMicrousd > 0
        ? {
            absorbedProviderCostMicrousd: absorbedMicrousd,
            absorbedReason: 'provider_failed_after_output' as const,
          }
        : {}),
      usage: {
        inputTokens: llmResponse.promptTokens,
        outputTokens: llmResponse.completionTokens,
        reasoningTokens: llmResponse.reasoningOutputTokens,
        cacheReadTokens: llmResponse.cachedInputTokens,
        cacheWriteTokens: llmResponse.cacheCreationInputTokens,
        cacheWrite1hTokens: llmResponse.cacheCreation1hInputTokens,
        cacheWrite12hTokens: llmResponse.cacheCreation12hInputTokens,
        ...(llmResponse.speed === 'fast' ? { speed: 'fast' as const } : {}),
        ...(llmResponse.webSearchRequests
          ? { webSearchRequests: llmResponse.webSearchRequests }
          : {}),
        ...(llmResponse.webFetchRequests ? { webFetchRequests: llmResponse.webFetchRequests } : {}),
        ...(hostedCodeExecution ? { hostedCodeExecution } : {}),
        ...compactionUsageFields(processed.contextTrim),
        ...cpstUsage,
      },
    });
  } else if (!freeTrial) {
    throw new ManagedUsageRequestError(
      'Managed usage reservation is missing.',
      503,
      'billing_protocol_error',
    );
  }

  const pricedAt = new Date();
  let cacheMetrics = { tokensSavedByCache: 0, savedCostCents: 0, cacheWriteCostCents: 0 };
  try {
    cacheMetrics = calculateCacheSavings(
      llmResponse,
      LLMCostCalculator.getInputCostPerMtok(
        provider,
        llmResponse.model,
        pricedAt,
        llmResponse.promptTokens,
        llmResponse.cachedInputTokens,
        llmResponse.cacheCreationInputTokens,
      ),
      LLMCostCalculator.getCacheWriteCostPerMtok(
        provider,
        llmResponse.model,
        pricedAt,
        llmResponse.promptTokens,
        llmResponse.cachedInputTokens,
        llmResponse.cacheCreationInputTokens,
      ),
      pricedAt,
      LLMCostCalculator.getCacheReadCostPerMtok(
        provider,
        llmResponse.model,
        pricedAt,
        llmResponse.promptTokens,
        llmResponse.cachedInputTokens,
        llmResponse.cacheCreationInputTokens,
      ),
    );

    if (llmResponse.cacheCreationInputTokens || llmResponse.cachedInputTokens) {
      logCacheAnalytics(userId, llmResponse.model, provider, llmResponse, cacheMetrics);
    }
  } catch (analyticsError) {
    logger.warn({ error: analyticsError, userId, requestId }, 'Cache analytics logging failed');
  }

  try {
    const usage = {
      inputTokens: llmResponse.promptTokens,
      outputTokens: llmResponse.completionTokens,
      reasoningOutputTokens: llmResponse.reasoningOutputTokens,
      cacheReadInputTokens: llmResponse.cachedInputTokens,
      cacheCreationInputTokens: llmResponse.cacheCreationInputTokens,
      cacheCreation1hInputTokens: llmResponse.cacheCreation1hInputTokens,
      cacheCreation12hInputTokens: llmResponse.cacheCreation12hInputTokens,
    };
    logger.info(
      {
        event: 'gen_ai_usage_recorded',
        userId,
        requestId,
        ...toOtelAttributes(provider, llmResponse.model, usage, cpstUsage),
      },
      'GenAI usage attributes recorded',
    );
  } catch (trackingError) {
    logger.warn({ error: trackingError, userId, requestId }, 'Cost tracking failed');
  }

  if (freeTrial) {
    await settleFreeTrialRequest({
      reservation: freeTrial,
      outcome: billingOutcome,
      ...failedAttempt,
      provider,
      model: llmResponse.model,
      cost: {
        tokenMicrousd: uncharged ? 0 : tokenProviderCostMicrousd,
        toolMicrousd: uncharged ? 0 : serverTools.providerMicrousd,
        ...(uncharged && absorbedMicrousd > 0 ? { absorbedMicrousd } : {}),
        ...(serverTools.providerMicrousd > 0
          ? { serverToolMicrousd: serverTools.providerMicrousd }
          : {}),
      },
      usage: {
        promptTokens: llmResponse.promptTokens,
        completionTokens: llmResponse.completionTokens,
        totalTokens: llmResponse.totalTokens,
        reasoningTokens: llmResponse.reasoningOutputTokens,
        cacheReadInputTokens: llmResponse.cachedInputTokens,
        cacheCreationInputTokens: llmResponse.cacheCreationInputTokens,
        cacheCreation1hInputTokens: llmResponse.cacheCreation1hInputTokens,
        cacheCreation12hInputTokens: llmResponse.cacheCreation12hInputTokens,
      },
    });
  }

  // An answer with nothing in it is no success of its route, and starts no follow-on model call.
  if (!deliveredNothing) {
    try {
      const routeId = buildServingRouteId(provider, llmResponse.model);
      void recordRouteOutcome(
        routeId,
        { class: 'success', outputTokens: llmResponse.completionTokens },
        Date.now(),
      );
      if (!servedOnIsolatedPromotionCredential(processed)) reportProviderAccountWorks(provider);
      persistRoutingDecisionOutcome({ requestId, kind: 'served', outcome: 'succeeded' });
      if (processed.conversationId) {
        const routePricing = getRoutePricing(routeId);
        void recordServedRouteAffinity({
          conversationId: processed.conversationId,
          routeId,
          ttlMs: routeAffinityTtlMs(routePricing?.cacheClass),
          ...(routePricing?.modelKey ? { modelKey: routePricing.modelKey } : {}),
          taskType: processed.resolvedTaskType,
        });
      }
    } catch (error) {
      logger.warn(
        { error, userId, requestId },
        '[response-builder] route outcome / affinity was not recorded',
      );
    }

    await onSuccessfulTurn?.();
  }

  const responseId = `chatcmpl-${Date.now()}-${secureToken(7)}`;
  const responseModel = usedFallback ? chatRequest.model : requestedModel;

  if (wantsJsonObject(chatRequest.response_format)) {
    const settlement = settleJsonObjectCompletion(
      llmResponse.content ?? '',
      llmResponse.finishReason ?? null,
    );
    if (!settlement.ok) {
      logger.warn(
        {
          requestId,
          model: responseModel,
          state: settlement.state,
          finishReason: llmResponse.finishReason ?? null,
        },
        'json_object mode: model output was not a JSON object',
      );
      return NextResponse.json(
        {
          error: {
            message: settlement.message,
            type: settlement.type,
            code: settlement.code,
          },
        },
        {
          status: settlement.status,
          headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
        },
      );
    }
    llmResponse.content = settlement.content;
  }

  const jsonSchemaFormat = wantsJsonSchema(chatRequest.response_format)
    ? chatRequest.response_format?.json_schema
    : undefined;
  if (jsonSchemaFormat) {
    const settlement = settleJsonSchemaCompletion(
      llmResponse.content ?? '',
      llmResponse.finishReason ?? null,
      jsonSchemaFormat,
    );
    if (!settlement.ok) {
      logger.warn(
        { requestId, model: responseModel, code: settlement.code },
        'json_schema mode: model output did not satisfy the schema',
      );
      return NextResponse.json(
        { error: { message: settlement.message, type: settlement.type, code: settlement.code } },
        {
          status: settlement.status,
          headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
        },
      );
    }
    llmResponse.content = settlement.content;
  }

  if (canPersistAssistantTurn(processed)) {
    await persistAssistantTurn({
      processed,
      userId,
      recordAdTurnFacts: 'json',
      snapshot: {
        content: llmResponse.content ?? '',
        model: llmResponse.model,
        provider,
        inputTokens: llmResponse.promptTokens,
        outputTokens: llmResponse.completionTokens,
        finishReason: llmResponse.finishReason || 'stop',
        truncated: isTurnTruncated({
          reportedFailure: false,
          finishReason,
          emptyOutput: deliveredNothing,
        }),
      },
    });
  }

  const responseHeaders: Record<string, string> = {
    ...getCorsHeaders(request),
    ...getSecurityHeaders(),
  };
  addRouteLaneHeader(responseHeaders, processed);
  addWorkModeHeaders(responseHeaders, processed);
  addContextWindowNoticeHeader(responseHeaders, processed);
  addResearchOfferHeader(responseHeaders, processed);
  addConnectorOfferHeader(responseHeaders, processed);
  if (quotaWarningHeader) {
    responseHeaders['X-Quota-Warning'] = quotaWarningHeader;
  }
  const response = NextResponse.json(
    {
      id: responseId,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: responseModel,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: llmResponse.content,
            tool_calls: llmResponse.tool_calls,
          },
          finish_reason: llmResponse.finishReason || 'stop',
        },
      ],
      usage: {
        prompt_tokens: llmResponse.promptTokens,
        completion_tokens: llmResponse.completionTokens,
        total_tokens: llmResponse.totalTokens,
        cache_creation_input_tokens: llmResponse.cacheCreationInputTokens,
        cache_read_input_tokens: llmResponse.cachedInputTokens,
      },
      ...(llmResponse.citations &&
        llmResponse.citations.length > 0 && { citations: llmResponse.citations }),
      ...(llmResponse.search_results &&
        llmResponse.search_results.length > 0 && { search_results: llmResponse.search_results }),
      x_agi_workforce: {
        provider,
        routing: {
          task_type: resolvedTaskType,
          task_confidence: classifierConfidence,
          resolved_model: chatRequest.model,
          slot: resolvedSlot,
          quota_warning: quotaWarningHeader,
          ...(indicResult.isIndic && indicResult.dominantScript
            ? {
                indic_dominant_script: indicResult.dominantScript,
                indic_ratio: indicResult.indicRatio,
              }
            : {}),
        },
        ...(usedFallback && {
          fallback: {
            original_model: processed.originalModel,
            reason: processed.fallbackReason,
          },
        }),
        ...(freeTrial && {
          trial: {
            type: freeTrial.kind,
          },
        }),
        ...(secretRedactionCount && {
          secret_redaction: {
            count: secretRedactionCount,
            message: describeSecretRedactionNotice(secretRedactionCount),
          },
        }),
        cache: {
          tokens_saved: cacheMetrics.tokensSavedByCache,
        },
      },
    },
    { headers: responseHeaders },
  );

  if (processed.managedUsage && !uncharged) {
    await markManagedUsageClientDelivered(processed.managedUsage).catch((error) => {
      logger.warn({ error, userId, requestId }, 'Managed usage delivery marker failed');
    });
  }

  return response;
}

export function buildUpstreamErrorResponse(
  error: unknown,
  provider: string,
  model: string,
  requestedModel: string,
  userId: string,
  requestId: string,
  context: 'streaming' | 'non-streaming',
  served: { isolatedCredential?: boolean; zeroDataRetentionOnly?: boolean } = {},
): NextResponse {
  const errorMessage = error instanceof Error ? error.message : `${context} request failed`;
  const classified = classifyError(error);

  logger.error(
    {
      error,
      errorMessage,
      errorStack: error instanceof Error ? error.stack : undefined,
      errorCategory: classified.category,
      errorCode: classified.code,
      upstreamStatus: classified.status,
      provider,
      model,
      originalModel: requestedModel,
      userId,
      requestId,
    },
    context === 'streaming' ? 'Streaming request failed' : 'LLM request failed',
  );

  persistRoutingDecisionOutcome({
    requestId,
    kind: 'served',
    outcome: 'failed',
    errorCode: classified.code,
  });

  try {
    const outcomeClass = routeOutcomeClassForError(error, classified, {
      zeroDataRetentionOnly: served.zeroDataRetentionOnly,
    });
    if (outcomeClass && served.isolatedCredential !== true) {
      void recordRouteOutcome(
        buildServingRouteId(provider, model),
        { class: outcomeClass },
        Date.now(),
      );
    }
  } catch (recordError) {
    logger.warn(
      { error: recordError, userId, requestId },
      '[response-builder] route outcome was not recorded',
    );
  }

  const missingProvider = error instanceof ProviderConfigurationError;
  const shape: UpstreamErrorShape = missingProvider
    ? {
        status: 503,
        type: 'upstream_error',
        code: 'provider_not_configured',
        message:
          'This model is unavailable because the service is missing its provider configuration.',
      }
    : classified.status === 402
      ? {
          status: 402,
          type: 'insufficient_credits',
          code: 'insufficient_credits',
          message: "You don't have enough credits. Top up and try again.",
        }
      : mapClassifiedUpstreamError(classified, provider, {
          requestedModel,
          isolatedCredential: served.isolatedCredential,
        });

  return turnRefusalResponse(
    upstreamErrorReply(shape, {
      retryable: !missingProvider && classified.retryable,
      requestedModel,
    }),
    { 'X-AGI-Resolved-Model': model },
  );
}
