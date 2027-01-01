import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { buildServingRouteId } from './tool-loop-anthropic';
import { getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { toOtelAttributes } from '@/lib/cost-tracker';
import { buildCpstUsageFields } from '@/lib/cpst-telemetry';
import { addFallbackReasonHeader, addModelEscalationHeaders } from '@/lib/chat-fallback-reason';
import { addAppliedEffortHeaders } from '@agiworkforce/types';
import { addSecretRedactionNoticeHeader } from '@agiworkforce/cloud-contracts';
import { addContextWindowNoticeHeader } from '@agiworkforce/cloud-contracts';
import { addAttachmentTruncationHeader } from '@agiworkforce/cloud-contracts';
import { addProjectSourcesHeader } from '@/lib/chat-project-sources';
import { addRouteLaneHeader } from '@/lib/services/free-lane/plan';
import { addConnectorOfferHeader } from '@/lib/connectors/connector-offer-header';
import { addResearchOfferHeader } from '@/lib/research-offer';
import { addWorkModeHeaders } from './turn-work-mode';
import {
  observeFreeLaneSettlement,
  recordRouteOutcome,
  recordServedRouteAffinity,
  routeAffinityTtlMs,
} from '@/lib/services/free-lane/runtime-state-service';
import { getRoutePricing } from '@agiworkforce/model-registry';
import {
  INTERACTIVE_CARD_DELTA_KEY,
  MICROUSD_PER_USD,
  SAFETY_DECLINED_ANSWER,
  type InteractiveCard,
  type OpeningPromptUsage,
  type StreamChunk,
} from '@agiworkforce/types';
import { OpenAIWireAssembler } from '@agiworkforce/provider-protocol';
import { classifyError, type ClassifiedError } from '@agiworkforce/provider-runtime';
import {
  mapClassifiedUpstreamError,
  classifyStreamErrorChunk,
  streamErrorFrame,
  type StreamErrorFrame,
} from './upstream-error-copy';
import {
  classifyEmptyTurn,
  isBlockedFinishReason,
  isCancelledFinishReason,
  isEmptyTurnOutput,
  isCleanFinishReason,
  isTurnTruncated,
} from './turn-completeness';
import { callerOwnsEmptyAnswer } from './turn-charge';
import type { ProcessedRequest } from './request-processor';
import { createAgentEventStreamEmitter } from './agent-event-stream';

/** The class a provider block was always settled under (`classifyEmptyTurn`). */
const SAFETY_DECLINED_ERROR_CLASS = 'content_blocked';
import {
  canPersistAssistantTurn,
  continuesSavedAnswer,
  FAILED_ASSISTANT_TURN_REASON,
  patchAssistantTurnSourceUrls,
  persistAssistantTurn,
  TRUNCATED_ASSISTANT_TURN_REASON,
  wireFinishReason,
  type PersistedTurnStreamError,
  type StreamAdTurnFacts,
} from './assistant-turn-persistence';
import { AssistantTurnSourceCollector } from './assistant-turn-sources';
import {
  ManagedUsageRequestError,
  finalizeManagedUsageRequest,
  recordManagedUsageSpend,
  markManagedUsageClientDelivered,
  estimateMicrousdOf,
} from '@/lib/services/managed-usage-request-service';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import { errorIsProviderFailure, providerFailedByItself } from '@/lib/services/uncharged-day';
import type { GenerationAttempt } from '@/lib/services/generation-attempt';
import {
  hostedCodeExecutionEvidence,
  priceServerToolUsage,
  providerAttemptWasAbandoned,
} from '@/lib/services/managed-usage-accounting-service';
import { offersDynamicFilteringWebTool } from '@/lib/web-search/native-search-pricing';
import { estimateTokens } from '@agiworkforce/routing';
import { executeClarifyTool, isClarifyTool } from '@/lib/services/clarify-tool-service';
import { createUsageAccumulator, ingestUsageChunk, type UsageAccumulator } from './adapter-usage';
import { compactionUsageFields } from './context-window';
import { SSE_RESPONSE_HEADERS, withSseHeartbeat } from './sse-heartbeat';
import { servedOnIsolatedPromotionCredential } from '@/lib/server/free-model-promotion';
import { reportProviderAccountWorks } from '@/lib/server/incident/provider-account';
import { sseDataFrames } from './sse-frames';
import { persistRoutingDecisionOutcome } from '@/lib/services/model-rollout/routing-decision-trace-service';
import {
  collectGeneratedFileRefs,
  persistGeneratedFiles,
  type GeneratedFileRef,
} from '@/lib/server/container-files';

const NORMAL_STREAM_STOPS: ReadonlySet<string> = new Set([
  'end_turn',
  'stop_sequence',
  'max_tokens',
]);

/**
 * What the provider stream showed about tools, for the ads facts. It reads
 * every chunk as received, before the inline clarify card is taken out of the
 * stream and before the assembler drops a provider-run fetch it has no wire
 * shape for. A `tool_use` or `pause_turn` stop is a tool at work; a block the
 * adapter passed through unread could be one.
 */
class StreamToolActivity {
  private ran = false;
  private unreadBlock = false;
  private normalStop = false;
  private failed = false;
  private cutShort = false;

  observe(chunk: StreamChunk): void {
    switch (chunk.type) {
      case 'tool-use-start':
      case 'server-tool-use':
      case 'server-tool-result':
        this.ran = true;
        return;
      case 'usage':
        if (
          (chunk.webSearchRequests ?? 0) > 0 ||
          (chunk.webFetchRequests ?? 0) > 0 ||
          (chunk.codeExecutionRequests ?? 0) > 0
        ) {
          this.ran = true;
        }
        return;
      case 'vendor-raw':
        if (!chunk.replay) this.unreadBlock = true;
        return;
      case 'error':
        this.failed = true;
        return;
      case 'stop':
        if (chunk.reason === 'tool_use' || chunk.reason === 'pause_turn') this.ran = true;
        this.normalStop = NORMAL_STREAM_STOPS.has(chunk.reason);
        return;
      default:
        return;
    }
  }

  /** The provider stream threw, so whatever it had left to send was never read. */
  markCutShort(): void {
    this.cutShort = true;
  }

  facts(stoppedByReader: boolean): StreamAdTurnFacts {
    return {
      path: 'stream',
      toolActivity: this.ran ? true : this.unreadBlock ? undefined : false,
      closedNormally: this.normalStop && !this.failed && !this.cutShort && !stoppedByReader,
    };
  }
}

export const TTFT_SLO_TARGET_MS = Number(process.env['LLM_TTFT_SLO_TARGET_MS'] ?? 2500);
export const TTFT_SLO_BREACH_MS = Number(process.env['LLM_TTFT_SLO_BREACH_MS'] ?? 5000);

interface StreamBillingUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningOutputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  cacheCreation1hInputTokens?: number;
  cacheCreation12hInputTokens?: number;
  providerReportedCostUsd?: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  codeExecutionRequests?: number;
  codeExecutionContainerIds?: string[];
  providerElapsedMs?: number;
  speed?: 'standard' | 'fast';
}

export function streamBillingUsage(
  usage: UsageAccumulator,
  streamStartedAt: number,
): StreamBillingUsage {
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningOutputTokens: usage.reasoningOutputTokens,
    cacheReadInputTokens: usage.cacheReadInputTokens,
    cacheCreationInputTokens: usage.cacheCreationInputTokens,
    cacheCreation1hInputTokens: usage.cacheCreation1hInputTokens,
    cacheCreation12hInputTokens: usage.cacheCreation12hInputTokens,
    providerReportedCostUsd: usage.providerReportedCostUsd,
    webSearchRequests: usage.webSearchRequests,
    webFetchRequests: usage.webFetchRequests,
    codeExecutionRequests: usage.codeExecutionRequests,
    codeExecutionContainerIds: usage.codeExecutionContainerIds,
    providerElapsedMs: Date.now() - streamStartedAt,
    speed: usage.speed,
  };
}

/**
 * Which outcome the managed ledger is settled under.
 *
 * A client abort is not a provider failure, and must not be billed like one.
 * The tokens were generated, the provider has already charged us for them, and
 * the cancel path deliberately keeps the partial answer
 * (`persistAssistantTurnSnapshot(true)`), so the user keeps what they received.
 *
 * Settling that as `failed` would zero the charge, because
 * `finalizeManagedUsageRequest` forces `actualCostCents` to 0 on failure
 * regardless of what is passed, and turn "ask for something long, press Stop at
 * 95%" into unlimited free inference: a zero settle records no cost, so neither
 * the monthly allowance nor the rolling 5h/weekly caps could observe it.
 *
 * Only an attempt that produced NO tokens is still refunded in full, the
 * genuine-failure case the zeroing rule exists for. A provider error before any
 * output, or an unsupported provider, refunds via `refundFailedReservation` in
 * route.ts and never reaches here carrying tokens.
 *
 * Exported for direct testing: the abort path runs inside a ReadableStream
 * `cancel()` behind an SSE heartbeat wrapper and a Response body, which a unit
 * test cannot reliably drive, so the decision itself is guarded here instead.
 */
export function resolveBilledOutcome(input: {
  outcome?: 'completed' | 'failed';
  cancelled?: boolean;
  totalTokens: number;
}): 'completed' | 'failed' {
  if (input.cancelled === true && input.totalTokens > 0) return 'completed';
  return input.outcome ?? 'completed';
}

/**
 * The usage a stopped turn is settled on.
 *
 * Providers report token counts only as their stream ends, so a reader who stops
 * mid-answer leaves the observed counts at zero after the provider has billed the
 * prompt and the output so far, and `resolveBilledOutcome` would refund the turn
 * the reader kept. The prompt counts the provider opened the answer with, or else
 * the estimate the reservation was sized on, and what it had thought and written
 * stand in for counts the provider had not reported yet.
 * A turn that delivered nothing keeps its observed counts, so a stop before any
 * output still refunds in full.
 */
export function stoppedTurnUsage(input: {
  usage: UsageAccumulator;
  openingUsage?: OpeningPromptUsage | undefined;
  deliveredNothing: boolean;
  deliveredText: string;
  deliveredThinking?: string;
  estimatedPromptTokens: number;
  /** The most the call was allowed to write, which an estimate never exceeds. */
  maxOutputTokens?: number | undefined;
  model: string;
}): UsageAccumulator {
  if (input.deliveredNothing) return input.usage;
  const { usage, openingUsage } = input;
  const reportedOutput = usage.outputTokens > 0;
  const written = reportedOutput
    ? input.deliveredText
    : (input.deliveredThinking ?? '') + input.deliveredText;
  const stopped = {
    ...usage,
    outputTokens: Math.max(
      usage.outputTokens,
      Math.min(
        estimateTokens(written, input.model),
        input.maxOutputTokens ?? Number.POSITIVE_INFINITY,
      ),
    ),
  };
  if (usage.inputTokens > 0 || reportedOutput) {
    return { ...stopped, inputTokens: usage.inputTokens || input.estimatedPromptTokens };
  }
  if (!openingUsage) return { ...stopped, inputTokens: input.estimatedPromptTokens };
  ingestUsageChunk(stopped, { type: 'usage', ...openingUsage });
  return stopped;
}

/**
 * A provider-reported figure enters the ledger in its own unit, so a reported
 * $0.0009 is not rounded up to a cent and a hundred such turns cost what one
 * call of the same total would.
 */
function reportedCostMicrousdFromUsd(reportedCostUsd: number): number {
  const costMicrousd = reportedCostUsd * MICROUSD_PER_USD;
  return costMicrousd > 0 ? Math.max(1, Math.ceil(costMicrousd)) : 0;
}

const REPORTED_COST_SANITY_BAND_MIN_MULTIPLE = 0.1;
const REPORTED_COST_SANITY_BAND_MAX_MULTIPLE = 10;

function isReportedCostWithinSanityBand(reportedCostUsd: number, estimateUsd: number): boolean {
  if (estimateUsd <= 0) return true;
  return (
    reportedCostUsd >= estimateUsd * REPORTED_COST_SANITY_BAND_MIN_MULTIPLE &&
    reportedCostUsd <= estimateUsd * REPORTED_COST_SANITY_BAND_MAX_MULTIPLE
  );
}

export async function settleStreamBilling(input: {
  processed: ProcessedRequest;
  userId: string;
  provider: string;
  model: string;
  usage: StreamBillingUsage;
  /**
   * What a failed turn's provider produced, when it differs from the reported
   * counts. It prices the cost that is booked as absorbed, or that the turn is
   * charged once the account's day for uncharged turns is spent.
   */
  absorbedUsage?: StreamBillingUsage;
  /** The provider failed by itself (`providerFailedByItself`), so a failed turn is never charged. */
  providerFault?: boolean;
  outcome?: 'completed' | 'failed';
  cancelled?: boolean;
  errorClass?: string | undefined;
  /**
   * The provider's safety layer blocked the turn before any content, whether a
   * chat surface was shown the declined sentence or a developer API caller the
   * contentless finish. It settles as a block always has: reported usage is
   * billed, none releases the whole hold, and it is never marked delivered.
   */
  safetyBlocked?: boolean;
  latencyMs?: number;
}): Promise<void> {
  const { processed, userId, provider, model, usage } = input;
  const totalTokens = usage.inputTokens + usage.outputTokens;
  // Ahead of the free-trial early return below: a free-lane turn is normally
  // also a trial turn, and its pool allowance is spent either way.
  if (processed.freeLane) {
    observeFreeLaneSettlement({
      routeId: processed.freeLane.dispatchedRouteId,
      usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      // A block records the pool's usage but is no route success.
      succeeded: !input.safetyBlocked && (input.outcome ?? 'completed') === 'completed',
      ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    });
  }
  const billedOutcome = input.safetyBlocked
    ? totalTokens > 0
      ? 'completed'
      : 'failed'
    : resolveBilledOutcome({
        ...(input.outcome === undefined ? {} : { outcome: input.outcome }),
        ...(input.cancelled === undefined ? {} : { cancelled: input.cancelled }),
        totalTokens,
      });
  const attempt: GenerationAttempt = input.safetyBlocked
    ? { outcome: 'failed', errorClass: SAFETY_DECLINED_ERROR_CLASS }
    : input.cancelled === true
      ? { outcome: 'cancelled' }
      : { outcome: input.outcome ?? 'completed', errorClass: input.errorClass };
  const hostedCodeExecution = hostedCodeExecutionEvidence(provider, {
    codeExecutionRequests: usage.codeExecutionRequests,
    codeExecutionContainerIds: usage.codeExecutionContainerIds,
    elapsedMs: usage.providerElapsedMs,
  });
  const serverTools = priceServerToolUsage({
    provider,
    webSearchRequests: usage.webSearchRequests,
    webFetchRequests: usage.webFetchRequests,
    hostedCodeExecution,
    dynamicFilteringWebTool: offersDynamicFilteringWebTool(processed.llmRequest.tools),
  });

  const produced = billedOutcome === 'failed' ? (input.absorbedUsage ?? usage) : usage;
  const producedTokens = produced.inputTokens + produced.outputTokens;

  if (processed.freeTrial) {
    const freeTokenUsage = {
      promptTokens: produced.inputTokens,
      completionTokens: produced.outputTokens,
      totalTokens: producedTokens,
      reasoningTokens: produced.reasoningOutputTokens,
      cacheReadInputTokens: produced.cacheReadInputTokens,
      cacheCreationInputTokens: produced.cacheCreationInputTokens,
      cacheCreation1hInputTokens: produced.cacheCreation1hInputTokens,
      cacheCreation12hInputTokens: produced.cacheCreation12hInputTokens,
      speed: produced.speed,
    };
    await settleFreeTrialRequest({
      reservation: processed.freeTrial,
      outcome: attempt.outcome,
      attempt,
      provider,
      model,
      usage: freeTokenUsage,
      ...(input.providerFault ? { neverCharged: true } : {}),
      cost:
        billedOutcome === 'failed'
          ? {
              tokenMicrousd: 0,
              toolMicrousd: 0,
              ...(serverTools.providerMicrousd > 0
                ? { serverToolMicrousd: serverTools.providerMicrousd }
                : {}),
              // The account is not charged for a failed turn, but the provider
              // billed the tokens it produced: AGI absorbs them, and the Free
              // budget lines count them.
              ...(producedTokens > 0
                ? {
                    absorbedMicrousd:
                      LLMCostCalculator.calculateCostMicrousd(
                        provider,
                        model,
                        freeTokenUsage,
                        undefined,
                        buildServingRouteId(provider, model),
                      ) + serverTools.providerMicrousd,
                  }
                : {}),
            }
          : {
              tokenMicrousd: LLMCostCalculator.calculateCostMicrousd(
                provider,
                model,
                freeTokenUsage,
                undefined,
                buildServingRouteId(provider, model),
              ),
              toolMicrousd: serverTools.providerMicrousd,
              ...(serverTools.providerMicrousd > 0
                ? { serverToolMicrousd: serverTools.providerMicrousd }
                : {}),
            },
    });
    return;
  }

  const reportedCostUsd = usage.providerReportedCostUsd;
  const hasReportedCost =
    Number.isFinite(reportedCostUsd) && reportedCostUsd !== undefined && reportedCostUsd > 0;

  let providerCostMicrousd: number;
  let billedCostMicrousd: number;
  let costSource: 'provider_reported' | 'estimated';
  // A turn that failed after the provider produced tokens is not charged, but
  // the provider billed them: that spend is recorded as absorbed cost of goods.
  let absorbedProviderCostMicrousd = 0;

  if (billedOutcome === 'failed') {
    providerCostMicrousd = 0;
    billedCostMicrousd = 0;
    costSource = 'estimated';
    if (producedTokens > 0) {
      absorbedProviderCostMicrousd =
        LLMCostCalculator.calculateCostMicrousd(
          provider,
          model,
          {
            promptTokens: produced.inputTokens,
            completionTokens: produced.outputTokens,
            totalTokens: producedTokens,
            reasoningTokens: produced.reasoningOutputTokens || undefined,
            cacheReadInputTokens: produced.cacheReadInputTokens || undefined,
            cacheCreationInputTokens: produced.cacheCreationInputTokens || undefined,
            cacheCreation1hInputTokens: produced.cacheCreation1hInputTokens || undefined,
            cacheCreation12hInputTokens: produced.cacheCreation12hInputTokens || undefined,
            speed: produced.speed,
          },
          undefined,
          buildServingRouteId(provider, model),
        ) + serverTools.providerMicrousd;
    }
  } else if (totalTokens > 0) {
    const tokenUsage = {
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      totalTokens,
      reasoningTokens: usage.reasoningOutputTokens || undefined,
      cacheReadInputTokens: usage.cacheReadInputTokens || undefined,
      cacheCreationInputTokens: usage.cacheCreationInputTokens || undefined,
      cacheCreation1hInputTokens: usage.cacheCreation1hInputTokens || undefined,
      cacheCreation12hInputTokens: usage.cacheCreation12hInputTokens || undefined,
      speed: usage.speed,
    };
    const estimateCostMicrousd = LLMCostCalculator.calculateCostMicrousd(
      provider,
      model,
      tokenUsage,
      undefined,
      buildServingRouteId(provider, model),
    );
    const estimateUsd = estimateCostMicrousd / MICROUSD_PER_USD;
    const reportedAdmitted =
      hasReportedCost && isReportedCostWithinSanityBand(reportedCostUsd as number, estimateUsd);
    if (hasReportedCost && !reportedAdmitted) {
      logger.warn(
        { provider, model, reportedCostUsd, estimateUsd },
        'Ignored provider-reported cost outside the catalog sanity band',
      );
    }
    const tokenProviderCostMicrousd = reportedAdmitted
      ? reportedCostMicrousdFromUsd(reportedCostUsd as number)
      : estimateCostMicrousd;
    providerCostMicrousd = tokenProviderCostMicrousd + serverTools.providerMicrousd;
    billedCostMicrousd =
      (LLMCostCalculator.calculateListCostMicrousd(provider, model, tokenUsage) ??
        tokenProviderCostMicrousd) + serverTools.chargeMicrousd;
    costSource = reportedAdmitted ? 'provider_reported' : 'estimated';
  } else {
    providerCostMicrousd = estimateMicrousdOf(processed);
    billedCostMicrousd = providerCostMicrousd;
    costSource = 'estimated';
  }

  if (processed.managedUsage) {
    if (billedOutcome === 'completed' && totalTokens > 0 && billedCostMicrousd > 0) {
      await recordManagedUsageSpend(processed.managedUsage, billedCostMicrousd).catch(
        (error: unknown) => {
          logger.warn(
            { error, userId, requestId: processed.requestId },
            'Managed usage spend could not be recorded before finalization',
          );
        },
      );
    }
    await finalizeManagedUsageRequest({
      ...processed.managedUsage,
      outcome: billedOutcome,
      attempt,
      ...(input.cancelled === true ? { stopped: true } : {}),
      actualCostMicrousd: billedCostMicrousd,
      providerCostMicrousd,
      ...(absorbedProviderCostMicrousd > 0
        ? {
            absorbedProviderCostMicrousd,
            ...(input.providerFault ? { neverCharged: true } : {}),
            absorbedReason:
              input.cancelled === true ? 'attempt_abandoned' : 'provider_failed_after_output',
          }
        : {}),
      usage: {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        reasoningTokens: usage.reasoningOutputTokens,
        cacheReadTokens: usage.cacheReadInputTokens,
        cacheWriteTokens: usage.cacheCreationInputTokens,
        cacheWrite1hTokens: usage.cacheCreation1hInputTokens,
        cacheWrite12hTokens: usage.cacheCreation12hInputTokens,
        ...(usage.speed === 'fast' ? { speed: 'fast' as const } : {}),
        ...(usage.webSearchRequests ? { webSearchRequests: usage.webSearchRequests } : {}),
        ...(usage.webFetchRequests ? { webFetchRequests: usage.webFetchRequests } : {}),
        ...(hostedCodeExecution ? { hostedCodeExecution } : {}),
        ...(totalTokens > 0 && billedOutcome !== 'failed' ? { costSource } : {}),
        ...compactionUsageFields(processed.contextTrim),
        ...buildCpstUsageFields(processed, {
          billingOutcome: billedOutcome,
          ...(input.cancelled === true ? { cancelled: true } : {}),
        }),
      },
    });
    if (billedOutcome !== 'failed' && !input.safetyBlocked) {
      await markManagedUsageClientDelivered(processed.managedUsage).catch((error) => {
        logger.warn(
          { error, userId, requestId: processed.requestId },
          'Managed usage delivery marker failed',
        );
      });
    }
    return;
  }

  throw new ManagedUsageRequestError(
    'Managed usage reservation is missing.',
    503,
    'billing_protocol_error',
  );
}

function recordDirectRouteSuccess(input: {
  processed: ProcessedRequest;
  provider: string;
  model: string;
  ttftMs: number | null;
  durationMs: number;
  outputTokens: number;
  upstreamProvider: string | undefined;
}): void {
  try {
    const routeId = buildServingRouteId(input.provider, input.model);
    void recordRouteOutcome(
      routeId,
      {
        class: 'success',
        ...(input.ttftMs !== null ? { ttftMs: input.ttftMs } : {}),
        durationMs: input.durationMs,
        outputTokens: input.outputTokens,
      },
      Date.now(),
    );
    if (!servedOnIsolatedPromotionCredential(input.processed)) {
      reportProviderAccountWorks(input.provider);
    }
    persistRoutingDecisionOutcome({
      requestId: input.processed.requestId,
      kind: 'served',
      outcome: 'succeeded',
      ttftMs: input.ttftMs,
      durationMs: input.durationMs,
    });
    if (!input.processed.conversationId) return;
    const routePricing = getRoutePricing(routeId);
    void recordServedRouteAffinity({
      conversationId: input.processed.conversationId,
      routeId,
      ttlMs: routeAffinityTtlMs(routePricing?.cacheClass),
      ...(input.upstreamProvider ? { upstreamProvider: input.upstreamProvider } : {}),
      ...(routePricing?.modelKey ? { modelKey: routePricing.modelKey } : {}),
      taskType: input.processed.resolvedTaskType,
    });
  } catch (error) {
    logger.warn({ error }, '[stream-transform] route outcome / affinity was not recorded');
  }
}

type StreamErrorChunk = Extract<StreamChunk, { type: 'error' }>;

function clientRendersClarifyCards(processed: ProcessedRequest): boolean {
  return (
    processed.chatRequest.x_interactive_cards?.supported.includes('clarify.v1') === true &&
    (processed.chatRequest.tools ?? []).some((tool) => isClarifyTool(tool.function.name))
  );
}

function latestUserText(processed: ProcessedRequest): string {
  const latest = processed.chatRequest.messages?.findLast((message) => message.role === 'user');
  if (!latest) return '';
  if (typeof latest.content === 'string') return latest.content;
  return latest.content
    .flatMap((part) => (part.type === 'text' && part.text ? [part.text] : []))
    .join('\n');
}

function parsedToolArgs(argsJson: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(argsJson);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function presentStreamError(
  chunk: StreamErrorChunk,
  processed: ProcessedRequest,
  answerStarted: boolean,
): StreamErrorChunk {
  const classified = classifyStreamErrorChunk(chunk);
  const mapped = mapClassifiedUpstreamError(classified, processed.provider, {
    requestedModel: processed.requestedModel,
    answerStarted,
    isolatedCredential: servedOnIsolatedPromotionCredential(processed),
  });
  logger.warn(
    {
      event: 'llm_stream_error_presented',
      requestId: processed.requestId,
      provider: processed.provider,
      model: processed.chatRequest.model,
      category: classified.category,
      code: mapped.code,
      upstreamMessage: chunk.message.slice(0, 2000),
    },
    'Provider stream error presented as gateway copy',
  );
  return { ...chunk, ...streamErrorFrame(mapped, classified.retryable) };
}

function presentedStreamError(chunk: StreamErrorChunk): PersistedTurnStreamError | null {
  if (!chunk.message) return null;
  return {
    message: chunk.message,
    ...(chunk.code ? { code: chunk.code } : {}),
    ...(typeof chunk.retryable === 'boolean' ? { retryable: chunk.retryable } : {}),
    ...(typeof chunk.retryAfterSeconds === 'number'
      ? { retryAfterSeconds: chunk.retryAfterSeconds }
      : {}),
    ...(chunk.requestId ? { requestId: chunk.requestId } : {}),
  };
}

export async function buildAdapterStreamResponse(
  request: NextRequest,
  chunks: AsyncIterable<StreamChunk>,
  processed: ProcessedRequest,
  userId: string,
  streamStartedAt: number,
  wireMode: 'legacy-web' | 'openai-passthrough' = 'legacy-web',
  onSuccessfulTurn?: () => Promise<void>,
): Promise<NextResponse> {
  const { requestId, chatRequest, requestedModel, provider, quotaWarningHeader, usedFallback } =
    processed;

  const modelUsed = chatRequest.model;
  const providerUsed = provider;
  const responseModelName = usedFallback ? chatRequest.model : requestedModel;

  const assembler = new OpenAIWireAssembler({ model: responseModelName, wireMode });
  const usage = createUsageAccumulator();
  const encoder = new TextEncoder();
  let firstTokenTimestampMs: number | null = null;
  let upstreamProvider: string | undefined;
  let openingUsage: OpeningPromptUsage | undefined;

  const generatedFileRefs = new Map<string, GeneratedFileRef>();
  const sourceCollector = new AssistantTurnSourceCollector();
  let toolCallsSeen = 0;
  let reasoningDelivered = false;
  let providerFault = false;
  // The tool loop is the only place a clarify call is executed. A turn answered
  // inline still offers the tool, so its call is turned into the card here; a
  // raw call reaches no client that runs it, and the turn would end empty.
  const clarifyCardsRendered = clientRendersClarifyCards(processed);
  const pendingClarifyArgs = new Map<string, string>();
  const interactiveCards: InteractiveCard[] = [];
  let lastStopReason: string | null = null;
  let lastWireFinishReason: string | null = null;
  let lastErrorCode: string | undefined;
  // The failure as the reader was shown it, already in gateway copy, so a
  // resumed or reloaded partial answer says the same thing the live one did.
  let presentedFailure: PersistedTurnStreamError | null = null;
  const adToolActivity = new StreamToolActivity();

  /**
   * A turn the reader can keep. Tool calls, artifacts and grounded sources all
   * count: the answer text is not the only thing a turn can deliver.
   */
  const turnDeliveredNothing = (): boolean =>
    isEmptyTurnOutput({
      text: assembler.canonicalText(),
      toolCalls: toolCallsSeen,
      generatedFiles: generatedFileRefs.size,
      interactiveCards: interactiveCards.length,
      otherVisibleOutput: Boolean(
        sourceCollector.snapshot() ||
        sourceCollector.citationSnapshot() ||
        sourceCollector.codeExecutionSnapshot() ||
        sourceCollector.generatedFilesSnapshot(),
      ),
    });

  /**
   * Why a turn with nothing to show ended, in the copy every other path uses:
   * a refusal says the model declined, an output-limit stop says so, and only
   * a truly silent stream is an empty response.
   */
  const emptyTurnClass = (): ClassifiedError =>
    classifyEmptyTurn({
      finishReason: lastStopReason,
      ...(assembler.lastError !== null
        ? {
            providerError: {
              message: assembler.lastError,
              ...(lastErrorCode ? { code: lastErrorCode } : {}),
            },
          }
        : {}),
    });
  const emptyTurnFailure = (): StreamErrorFrame => {
    const classified = emptyTurnClass();
    return streamErrorFrame(
      mapClassifiedUpstreamError(classified, providerUsed, {
        requestedModel: processed.requestedModel,
      }),
      classified.retryable,
    );
  };

  // Set where a block is seen, below, and read where the turn settles. A
  // contentless block settles as a block on every surface (reported usage
  // billed, none released, never marked delivered); only a chat surface is also
  // shown the declined sentence.
  let safetyBlocked = false;
  let safetyDeclined = false;
  const declinedEvents = createAgentEventStreamEmitter({
    sessionId: processed.conversationId ?? requestId,
    turnId: requestId,
    responseModel: responseModelName,
  });

  const blockedBeforeAnyContent = (stopReason: string): boolean =>
    isBlockedFinishReason(stopReason) && assembler.lastError === null && turnDeliveredNothing();

  const stoppedUsage = (deliveredNothing = turnDeliveredNothing()): UsageAccumulator =>
    stoppedTurnUsage({
      usage,
      openingUsage,
      deliveredNothing,
      deliveredText: assembler.canonicalText(),
      deliveredThinking: assembler
        .canonicalThinkingBlocks()
        .map((block) => (block.type === 'thinking' ? block.thinking : ''))
        .join(''),
      estimatedPromptTokens: processed.estimatedPromptTokens,
      maxOutputTokens: processed.llmRequest.max_tokens,
      model: modelUsed,
    });

  // What a turn that is refunded had cost by then. A provider that opened its answer, thought aloud
  // or was left while it worked has billed the prompt, whether or not the reader got a word; one
  // that refused the call has billed nothing.
  const absorbedUsage = (abandoned: boolean): UsageAccumulator =>
    stoppedUsage(
      !abandoned && !reasoningDelivered && openingUsage === undefined && turnDeliveredNothing(),
    );

  /**
   * The class a turn that reported no error failed under, when it ended with nothing to show: it is
   * settled like a failed one. A block and a stop by the reader settle as they always have.
   */
  const answerlessTurnClass = (): string | undefined => {
    if (
      assembler.lastError !== null ||
      safetyBlocked ||
      isCancelledFinishReason(lastStopReason) ||
      !turnDeliveredNothing() ||
      callerOwnsEmptyAnswer(processed, {
        endedCleanly: isCleanFinishReason(lastStopReason),
        reasoningDelivered,
      })
    ) {
      return undefined;
    }
    const { category, code } = emptyTurnClass();
    return code ?? category;
  };

  const turnTruncated = (): boolean =>
    isTurnTruncated({
      reportedFailure: assembler.lastError !== null,
      finishReason: lastStopReason,
      emptyOutput: turnDeliveredNothing(),
    });

  /** A provider stream that threw, in the copy a reported failure is shown in. */
  const thrownFailure = (error: unknown): StreamErrorFrame => {
    const classified = classifyError(error);
    return streamErrorFrame(
      mapClassifiedUpstreamError(classified, providerUsed, {
        requestedModel: processed.requestedModel,
        answerStarted: assembler.canonicalText().trim().length > 0,
        isolatedCredential: servedOnIsolatedPromotionCredential(processed),
      }),
      classified.retryable,
    );
  };

  /**
   * Why a turn that did not finish failed. A reader that went away (a Stop or a
   * dropped connection) is no failure of the turn; a partial answer keeps the
   * provider's reason as much as an empty one does.
   */
  const truncatedTurnFailure = (
    stoppedByReader: boolean,
    thrown: StreamErrorFrame | undefined,
  ): PersistedTurnStreamError | undefined => {
    if (stoppedByReader) return undefined;
    if (thrown) return thrown;
    if (presentedFailure) return presentedFailure;
    return turnDeliveredNothing() ? emptyTurnFailure() : undefined;
  };

  const assistantTurnPersistable = canPersistAssistantTurn(processed);
  let assistantTurnPersisted = false;
  const persistAssistantTurnSnapshot = async (
    truncated: boolean,
    stoppedByReader = false,
    thrown?: StreamErrorFrame,
  ): Promise<void> => {
    if (!assistantTurnPersistable || assistantTurnPersisted) return;
    assistantTurnPersisted = true;
    // A provider stop that reports cancellation is the reader's abort reaching
    // the adapter, not a failure of the turn.
    const readerWentAway =
      stoppedByReader || request.signal.aborted || isCancelledFinishReason(lastStopReason);
    const failure = truncated ? truncatedTurnFailure(readerWentAway, thrown) : undefined;
    const citationOffsets = sourceCollector.citationOffsetSnapshot(assembler.canonicalText());
    await persistAssistantTurn({
      processed,
      userId,
      // The declined sentence is ours, not an answer an ad may sit under. A
      // continuation still saves facts, so the merge moves the earlier leg's
      // row towards ineligible instead of leaving it clean.
      ...(safetyBlocked && !continuesSavedAnswer(processed)
        ? {}
        : { recordAdTurnFacts: adToolActivity.facts(stoppedByReader) }),
      snapshot: {
        content: assembler.canonicalText(),
        model: modelUsed,
        provider: providerUsed,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        truncated,
        ...(truncated
          ? {
              truncationReason: readerWentAway
                ? TRUNCATED_ASSISTANT_TURN_REASON
                : FAILED_ASSISTANT_TURN_REASON,
            }
          : {}),
        // A turn that failed is stored as the failure it was, with the reason
        // the reader was shown, whether or not it delivered text first.
        ...(failure ? { streamError: failure } : {}),
        ...(lastWireFinishReason !== null || !stoppedByReader
          ? { finishReason: lastWireFinishReason }
          : {}),
        ...(sourceCollector.snapshot()
          ? { sources: sourceCollector.snapshot(assembler.canonicalText()) }
          : {}),
        ...(sourceCollector.citationSnapshot()
          ? { citations: sourceCollector.citationSnapshot() }
          : {}),
        ...(citationOffsets ? { citationOffsets } : {}),
        ...(sourceCollector.codeExecutionSnapshot()
          ? { codeExecutionResult: sourceCollector.codeExecutionSnapshot() }
          : {}),
        ...(sourceCollector.generatedFilesSnapshot()
          ? { generatedFiles: sourceCollector.generatedFilesSnapshot() }
          : {}),
        ...(interactiveCards.length > 0 ? { interactiveCards } : {}),
      },
    });
  };

  const settleClarifyCall = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    toolUseId: string,
  ): void => {
    const argsJson = pendingClarifyArgs.get(toolUseId);
    if (argsJson === undefined) return;
    pendingClarifyArgs.delete(toolUseId);
    const outcome = executeClarifyTool(parsedToolArgs(argsJson), {
      toolCallId: toolUseId,
      userMessage: latestUserText(processed),
    });
    if (!outcome.ok) {
      logger.warn(
        { requestId, toolUseId, reason: outcome.content },
        'Inline clarify call was rejected and shows no card',
      );
      return;
    }
    interactiveCards.push(outcome.card);
    controller.enqueue(
      encoder.encode(
        sseDataFrames([
          {
            choices: [
              { delta: { [INTERACTIVE_CARD_DELTA_KEY]: { card: outcome.card } }, index: 0 },
            ],
            model: responseModelName,
          },
        ]),
      ),
    );
  };

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const received of chunks) {
          adToolActivity.observe(received);
          if (
            received.type === 'error' &&
            providerFailedByItself(classifyStreamErrorChunk(received))
          ) {
            providerFault = true;
          }
          let chunk =
            received.type === 'error'
              ? presentStreamError(received, processed, assembler.canonicalText().trim().length > 0)
              : received;
          if (
            clarifyCardsRendered &&
            chunk.type === 'tool-use-start' &&
            isClarifyTool(chunk.name)
          ) {
            pendingClarifyArgs.set(chunk.toolUseId, '');
            continue;
          }
          if (chunk.type === 'tool-use-delta' && pendingClarifyArgs.has(chunk.toolUseId)) {
            pendingClarifyArgs.set(
              chunk.toolUseId,
              (pendingClarifyArgs.get(chunk.toolUseId) ?? '') + chunk.deltaJson,
            );
            continue;
          }
          if (chunk.type === 'tool-use-end' && pendingClarifyArgs.has(chunk.toolUseId)) {
            settleClarifyCall(controller, chunk.toolUseId);
            continue;
          }
          if (chunk.type === 'stop') {
            for (const toolUseId of [...pendingClarifyArgs.keys()]) {
              settleClarifyCall(controller, toolUseId);
            }
            if (chunk.reason === 'tool_use' && interactiveCards.length > 0 && toolCallsSeen === 0) {
              chunk = { ...chunk, reason: 'end_turn' };
            }
            if (blockedBeforeAnyContent(chunk.reason)) safetyBlocked = true;
            // A Continue leg follows text the person already saw, so a block
            // there ends as a stop, never as the declined sentence.
            if (
              safetyBlocked &&
              processed.chatSurface !== 'api' &&
              !continuesSavedAnswer(processed)
            ) {
              safetyDeclined = true;
              // The provider's safety layer stopped the turn before anything
              // was written. A chat surface gets the declined sentence as the
              // answer, ended as an answer ends, so it reads like a model's own
              // refusal and is stored and replayed as text, never as a failure
              // with Retry. A developer API caller keeps the contentless
              // provider finish it asked the wire for.
              const declined = assembler.sseChunks({
                type: 'text-delta',
                delta: SAFETY_DECLINED_ANSWER,
              });
              for (const event of declined) sourceCollector.ingestWireEvent(event);
              if (declined.length > 0) controller.enqueue(encoder.encode(sseDataFrames(declined)));
              chunk = { ...chunk, reason: 'end_turn' };
            }
          }
          ingestUsageChunk(usage, chunk);
          if (chunk.type === 'response-meta' && typeof chunk.provider === 'string') {
            upstreamProvider = chunk.provider;
          }
          if (chunk.type === 'response-meta' && chunk.openingUsage) {
            openingUsage = chunk.openingUsage;
          }
          if (chunk.type === 'tool-use-start') toolCallsSeen += 1;
          if (chunk.type === 'thinking-delta' && chunk.delta) reasoningDelivered = true;
          if (chunk.type === 'stop') lastStopReason = chunk.reason;
          if (chunk.type === 'error') {
            lastErrorCode = chunk.code;
            presentedFailure ??= presentedStreamError(chunk);
          }
          try {
            collectGeneratedFileRefs(chunk, generatedFileRefs);
          } catch {
            /* scanning is best-effort; never break the stream */
          }
          const wireEvents = assembler.sseChunks(chunk);
          if (chunk.type === 'stop') lastWireFinishReason = wireFinishReason(wireEvents);
          for (const event of wireEvents) sourceCollector.ingestWireEvent(event);
          if (wireEvents.length === 0) continue;

          controller.enqueue(encoder.encode(sseDataFrames(wireEvents)));
          if (chunk.type === 'stop' && safetyDeclined) {
            // The same canonical stop the tool loop sends, so a client that
            // reads agent events (the CLI, VS Code) can tell the declined
            // sentence from an answer. The web keeps it a finished answer.
            controller.enqueue(
              encoder.encode(declinedEvents.emit({ type: 'stop', reason: 'refusal' })),
            );
          }

          if (firstTokenTimestampMs === null) {
            for (const event of wireEvents) {
              const deltaContent = (event as { choices?: Array<{ delta?: { content?: unknown } }> })
                .choices?.[0]?.delta?.content;
              if (typeof deltaContent === 'string' && deltaContent.length > 0) {
                firstTokenTimestampMs = Date.now() - streamStartedAt;
                logger.info(
                  {
                    event: 'llm_ttft_observed',
                    requestId,
                    userId,
                    provider: providerUsed,
                    model: modelUsed,
                    ttftMs: firstTokenTimestampMs,
                    sloTargetMs: TTFT_SLO_TARGET_MS,
                    sloBreachMs: TTFT_SLO_BREACH_MS,
                  },
                  'First token observed',
                );
                if (firstTokenTimestampMs > TTFT_SLO_BREACH_MS) {
                  logger.warn(
                    {
                      event: 'llm_ttft_slo_breach',
                      requestId,
                      userId,
                      provider: providerUsed,
                      model: modelUsed,
                      ttftMs: firstTokenTimestampMs,
                      sloTargetMs: TTFT_SLO_TARGET_MS,
                      sloBreachMs: TTFT_SLO_BREACH_MS,
                    },
                    'TTFT exceeded breach threshold',
                  );
                }
                break;
              }
            }
          }
        }
      } catch (streamError) {
        adToolActivity.markCutShort();
        logger.error(
          {
            event: 'llm_stream_threw_mid_stream',
            error: streamError,
            requestId,
            userId,
            provider: providerUsed,
            model: modelUsed,
          },
          'Provider stream threw before completion; settling as failed and persisting a marker',
        );
        try {
          // A client that stops generation can surface here as a thrown abort
          // instead of cancel(); the partial answer is still persisted below, so
          // settling it as 'failed' would refund tokens the user keeps.
          await settleStreamBilling({
            processed,
            userId,
            provider: providerUsed,
            model: modelUsed,
            usage: streamBillingUsage(
              request.signal.aborted ? stoppedUsage() : usage,
              streamStartedAt,
            ),
            // The provider reports counts only as its stream ends, so what a
            // failed stream cost is priced on the prompt estimate and the text
            // that arrived. It is recorded as absorbed spend, never charged.
            absorbedUsage: streamBillingUsage(
              absorbedUsage(providerAttemptWasAbandoned(streamError, request.signal)),
              streamStartedAt,
            ),
            providerFault: !request.signal.aborted && errorIsProviderFailure(streamError),
            outcome: 'failed',
            errorClass: classifyError(streamError).category,
            ...(request.signal.aborted ? { cancelled: true } : {}),
          });
        } catch (reconciliationError) {
          logger.error(
            { error: reconciliationError, userId, requestId, providerUsed, modelUsed },
            'CRITICAL: Credit reconciliation failed after stream threw - may require manual adjustment',
          );
        }
        const thrown = request.signal.aborted ? undefined : thrownFailure(streamError);
        await persistAssistantTurnSnapshot(true, request.signal.aborted, thrown);
        controller.error(streamError);
        return;
      }

      if (generatedFileRefs.size > 0) {
        try {
          const { files, failedCount } = await persistGeneratedFiles({
            userId,
            organizationId: processed.organizationId ?? null,
            refs: [...generatedFileRefs.values()],
            model: modelUsed,
            conversationId: processed.conversationId,
          });
          if (files.length > 0) {
            // This frame is built here rather than by the assembler, so it is
            // the one wire event the ingest loop above never sees. The snapshot
            // is taken after this block, so collecting it here is what puts the
            // attachments on the row.
            const generatedFilesEvent = {
              choices: [
                {
                  delta: { x_generated_files: { files: files.map((f) => f.wire) } },
                  index: 0,
                },
              ],
              model: responseModelName,
            };
            sourceCollector.ingestWireEvent(generatedFilesEvent);
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(generatedFilesEvent)}\n\n`));
          }
          if (failedCount > 0) {
            const plural = failedCount === 1 ? 'file' : 'files';
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [
                    {
                      delta: {
                        content: `\n\n*Note: ${failedCount} generated ${plural} could not be retrieved from the code-execution sandbox and ${failedCount === 1 ? 'is' : 'are'} not attached.*`,
                      },
                      index: 0,
                    },
                  ],
                  model: responseModelName,
                })}\n\n`,
              ),
            );
          }
        } catch (err) {
          logger.warn(
            { err, requestId, userId, provider: providerUsed },
            'Generated-file persistence failed at end of stream',
          );
        }
      }

      if (assembler.lastError !== null) {
        logger.warn(
          {
            event: 'llm_stream_error_mid_stream',
            requestId,
            userId,
            provider: providerUsed,
            model: modelUsed,
            error: assembler.lastError,
          },
          'Provider stream ended with a mid-stream error after the response had already committed',
        );
      }

      if (firstTokenTimestampMs === null) {
        logger.warn(
          {
            event: 'llm_ttft_missing',
            requestId,
            userId,
            provider: providerUsed,
            model: modelUsed,
          },
          'Stream completed without observable first token',
        );
      }

      const answerlessClass = answerlessTurnClass();
      const billingOutcome =
        assembler.lastError === null && answerlessClass === undefined ? 'completed' : 'failed';
      try {
        await settleStreamBilling({
          processed,
          userId,
          provider: providerUsed,
          model: modelUsed,
          usage: streamBillingUsage(usage, streamStartedAt),
          ...(billingOutcome === 'completed'
            ? {}
            : {
                // A provider that closed an answerless stream without counts still
                // billed the prompt, so the estimate stands in for it.
                absorbedUsage: streamBillingUsage(
                  answerlessClass === undefined ? absorbedUsage(false) : stoppedUsage(false),
                  streamStartedAt,
                ),
                providerFault,
              }),
          outcome: billingOutcome,
          errorClass: lastErrorCode ?? answerlessClass,
          ...(safetyBlocked ? { safetyBlocked: true } : {}),
          ...(firstTokenTimestampMs !== null ? { latencyMs: firstTokenTimestampMs } : {}),
        });
      } catch (reconciliationError) {
        logger.error(
          {
            error: reconciliationError,
            userId,
            requestId,
            providerUsed,
            modelUsed,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            estimatedCostMicrousd: estimateMicrousdOf(processed),
          },
          'CRITICAL: Credit reconciliation failed after streaming completed - may require manual adjustment',
        );
        // The reader has the whole answer. The open reservation is settled by
        // lease recovery, so the turn is still saved and ended as delivered.
      }

      const truncated = turnTruncated();
      if (!truncated) {
        // A block is neither a route success nor a failure, and a prompt the
        // safety layer refused starts no follow-on model call (auto-memory).
        if (!safetyBlocked) {
          recordDirectRouteSuccess({
            processed,
            provider: providerUsed,
            model: modelUsed,
            ttftMs: firstTokenTimestampMs,
            durationMs: Date.now() - streamStartedAt,
            outputTokens: usage.outputTokens,
            upstreamProvider,
          });
        }
        await persistAssistantTurnSnapshot(false);
        if (!safetyBlocked) await onSuccessfulTurn?.();
      } else {
        if (assembler.lastError === null) {
          logger.warn(
            {
              event: 'llm_stream_ended_incomplete',
              requestId,
              userId,
              provider: providerUsed,
              model: modelUsed,
              stopReason: lastStopReason,
              emptyOutput: turnDeliveredNothing(),
            },
            'Provider stream ended without an answer the reader could keep',
          );
          if (turnDeliveredNothing()) {
            // The provider ended cleanly and sent nothing, a refusal among
            // them: say why on the wire, rather than ending a 200 with an
            // empty answer. A stream that reported its own error already did.
            controller.enqueue(
              encoder.encode(
                sseDataFrames([
                  {
                    choices: [{ index: 0, delta: { x_stream_error: emptyTurnFailure() } }],
                    model: responseModelName,
                  },
                ]),
              ),
            );
          }
        }
        await persistAssistantTurnSnapshot(true);
      }

      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();

      try {
        const usageForTracking = {
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          reasoningOutputTokens: usage.reasoningOutputTokens,
          cacheReadInputTokens: usage.cacheReadInputTokens,
          cacheCreationInputTokens: usage.cacheCreationInputTokens,
          cacheCreation1hInputTokens: usage.cacheCreation1hInputTokens,
          cacheCreation12hInputTokens: usage.cacheCreation12hInputTokens,
        };
        logger.info(
          {
            event: 'gen_ai_usage_recorded',
            userId,
            requestId,
            ...toOtelAttributes(
              providerUsed,
              modelUsed,
              usageForTracking,
              buildCpstUsageFields(processed, { billingOutcome }),
            ),
          },
          'GenAI usage attributes recorded (streaming)',
        );
      } catch (trackingError) {
        logger.warn({ error: trackingError, userId, requestId }, 'Stream cost tracking failed');
      }

      // Deliberately after close(): a grounded turn's hrefs are the routing
      // provider's redirects, and turning them into publisher URLs is a network
      // call. The reader already holds the whole answer, and the row already
      // carries the redirects, so this can only upgrade what was stored and can
      // never delay what was sent.
      if (assistantTurnPersisted) {
        await patchAssistantTurnSourceUrls({
          processed,
          userId,
          sources: sourceCollector.snapshot(),
          citations: sourceCollector.citationSnapshot(),
        });
      }
    },
    async cancel() {
      if (processed.managedUsage || processed.freeTrial) {
        try {
          await settleStreamBilling({
            processed,
            userId,
            provider: providerUsed,
            model: modelUsed,
            usage: streamBillingUsage(stoppedUsage(), streamStartedAt),
            absorbedUsage: streamBillingUsage(absorbedUsage(true), streamStartedAt),
            outcome: 'failed',
            cancelled: true,
          });
        } catch (reconciliationError) {
          logger.error(
            { error: reconciliationError, userId, requestId, providerUsed, modelUsed },
            'CRITICAL: Credit reconciliation failed after the reader stopped the stream - may require manual adjustment',
          );
        }
      }
      await persistAssistantTurnSnapshot(true, true);
    },
  });

  const streamHeaders: Record<string, string> = {
    ...SSE_RESPONSE_HEADERS,
    ...getCorsHeaders(request),
    ...getSecurityHeaders(),
  };
  if (modelUsed) {
    streamHeaders['X-AGI-Resolved-Model'] = modelUsed;
  }
  if (quotaWarningHeader) {
    streamHeaders['X-Quota-Warning'] = quotaWarningHeader;
  }
  addFallbackReasonHeader(streamHeaders, processed);
  addModelEscalationHeaders(streamHeaders, processed);
  addAppliedEffortHeaders(streamHeaders, {
    appliedEffort: processed.llmRequest.effort ?? null,
    requestedEffort: processed.chatRequest?.effort ?? processed.requestedEffort ?? null,
  });
  addSecretRedactionNoticeHeader(streamHeaders, processed);
  addContextWindowNoticeHeader(streamHeaders, processed);
  addAttachmentTruncationHeader(streamHeaders, processed);
  addProjectSourcesHeader(streamHeaders, processed);
  addRouteLaneHeader(streamHeaders, processed);
  addWorkModeHeaders(streamHeaders, processed);
  addResearchOfferHeader(streamHeaders, processed);
  addConnectorOfferHeader(streamHeaders, processed);
  return new NextResponse(withSseHeartbeat(body), { headers: streamHeaders });
}
