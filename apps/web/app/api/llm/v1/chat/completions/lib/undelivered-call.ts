import 'server-only';

import { logger } from '@/lib/logger';
import type { TokenUsage } from '@/lib/services/llm-cost-calculator';
import { providerAttemptWasAbandoned } from '@/lib/services/managed-usage-accounting-service';
import { errorIsProviderFailure } from '@/lib/services/uncharged-day';
import { partialCallOf, type AdapterLlmResponse } from './adapter-response';
import { createUsageAccumulator, type UsageAccumulator } from './adapter-usage';
import type { ProcessedRequest } from './request-processor';
import { settleStreamBilling, stoppedTurnUsage, streamBillingUsage } from './stream-transform';

/**
 * What a call that failed before anything went out had used. Null when the
 * provider refused it, which bills nothing. Where no counts came, the prompt
 * and what had arrived are estimated.
 */
export function usageOfFailedCall(
  error: unknown,
  call: { estimatedPromptTokens: number; maxOutputTokens?: number | undefined; model: string },
  signal: AbortSignal,
): UsageAccumulator | null {
  const partial = partialCallOf(error);
  const answered =
    partial !== undefined &&
    (partial.openingUsage !== undefined ||
      partial.text.length > 0 ||
      partial.thinking.length > 0 ||
      partial.usage.inputTokens + partial.usage.outputTokens > 0);
  if (!answered && !providerAttemptWasAbandoned(error, signal)) return null;
  return stoppedTurnUsage({
    usage: partial?.usage ?? createUsageAccumulator(),
    openingUsage: partial?.openingUsage,
    deliveredNothing: false,
    deliveredText: partial?.text ?? '',
    deliveredThinking: partial?.thinking ?? '',
    ...call,
  });
}

/** Adds what a failed call had used to the counts of the calls before it. */
export function addUsageOfFailedCall(
  total: Required<
    Pick<
      TokenUsage,
      | 'promptTokens'
      | 'completionTokens'
      | 'totalTokens'
      | 'cacheReadInputTokens'
      | 'cacheCreationInputTokens'
      | 'cacheCreation1hInputTokens'
    >
  >,
  ...failed: Parameters<typeof usageOfFailedCall>
): void {
  const used = usageOfFailedCall(...failed);
  if (!used) return;
  total.promptTokens += used.inputTokens;
  total.completionTokens += used.outputTokens;
  total.totalTokens += used.inputTokens + used.outputTokens;
  total.cacheReadInputTokens += used.cacheReadInputTokens ?? 0;
  total.cacheCreationInputTokens += used.cacheCreationInputTokens ?? 0;
  total.cacheCreation1hInputTokens += used.cacheCreation1hInputTokens ?? 0;
}

/** The counts of an answer that arrived whole and could not be given to the person. */
export function usageOfUngivenAnswer(answer: AdapterLlmResponse): UsageAccumulator {
  return {
    ...createUsageAccumulator(),
    inputTokens: answer.promptTokens,
    outputTokens: answer.completionTokens,
    reasoningOutputTokens: answer.reasoningOutputTokens ?? 0,
    cacheReadInputTokens: answer.cachedInputTokens ?? 0,
    cacheCreationInputTokens: answer.cacheCreationInputTokens ?? 0,
    cacheCreation1hInputTokens: answer.cacheCreation1hInputTokens ?? 0,
    cacheCreation12hInputTokens: answer.cacheCreation12hInputTokens ?? 0,
    ...(answer.speed ? { speed: answer.speed } : {}),
  };
}

/**
 * Settles a call of which nothing reached the person with what it had used.
 * False when there is nothing to settle it with, and the hold is then released.
 */
export async function settleUndeliveredCall(input: {
  processed: ProcessedRequest;
  userId: string;
  startedAt: number;
  signal: AbortSignal;
  errorClass: string;
  failure: { error: unknown } | { used: UsageAccumulator };
}): Promise<boolean> {
  const { processed, userId, failure } = input;
  const used =
    'used' in failure
      ? failure.used
      : usageOfFailedCall(
          failure.error,
          {
            estimatedPromptTokens: processed.estimatedPromptTokens,
            maxOutputTokens: processed.llmRequest.max_tokens,
            model: processed.chatRequest.model,
          },
          input.signal,
        );
  if (processed.freeLane || !used || used.inputTokens + used.outputTokens === 0) return false;
  try {
    await settleStreamBilling({
      processed,
      userId,
      provider: processed.provider,
      model: processed.chatRequest.model,
      usage: streamBillingUsage(used, input.startedAt),
      outcome: 'failed',
      errorClass: input.errorClass,
      providerFault:
        'error' in failure && !input.signal.aborted && errorIsProviderFailure(failure.error),
    });
  } catch (error) {
    logger.error(
      { error, userId, requestId: processed.requestId },
      'A call that gave nothing could not be settled; lease recovery closes its hold',
    );
  }
  return true;
}
