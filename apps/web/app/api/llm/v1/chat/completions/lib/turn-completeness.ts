import 'server-only';

import {
  classifyError,
  SAFETY_POLICY_REJECTION_CODE,
  type ClassifiedError,
} from '@agiworkforce/provider-runtime';

/**
 * One definition of "the model produced nothing" and one of "the turn did not
 * finish", for every server path that persists a turn: the tool loop, the
 * managed-agent stream and the plain chat path.
 */

const BLOCKED_FINISH_REASONS: ReadonlySet<string> = new Set(['refusal', 'content_filter']);
const CANCELLED_FINISH_REASONS: ReadonlySet<string> = new Set(['cancelled', 'cancel']);
const MAX_OUTPUT_FINISH_REASONS: ReadonlySet<string> = new Set(['length', 'max_tokens']);

export const REASONING_BUDGET_EXHAUSTED_CODE = 'reasoning_budget_exhausted';
export const MAX_OUTPUT_REACHED_CODE = 'max_output_tokens_exceeded';
export const EMPTY_RESPONSE_CODE = 'empty_response';

export function isBlockedFinishReason(finishReason: string | null): boolean {
  return finishReason !== null && BLOCKED_FINISH_REASONS.has(finishReason);
}

/**
 * The provider's safety layer stopped the turn, read from a structured signal
 * only: a blocked finish (`content_blocked`, from the finish or stop reason) or
 * the provider's typed policy error code. A `safety` classification inferred
 * from the words of a message is not one, because a server error that mentions
 * a safety check would then read as a refusal and lose its Retry.
 */
export function isStructuredSafetyStop(
  classified: Pick<ClassifiedError, 'category' | 'code'>,
): boolean {
  return (
    classified.category === 'content_blocked' ||
    (classified.category === 'safety' && classified.code === SAFETY_POLICY_REJECTION_CODE)
  );
}

export function isCancelledFinishReason(finishReason: string | null): boolean {
  return finishReason !== null && CANCELLED_FINISH_REASONS.has(finishReason);
}

/** The provider closed the call by itself: it was not cut off, stopped or broken. */
export function isCleanFinishReason(finishReason: string | null): boolean {
  return (
    finishReason !== null && finishReason !== 'error' && !isCancelledFinishReason(finishReason)
  );
}

export function isMaxOutputFinishReason(finishReason: string | null): boolean {
  return finishReason !== null && MAX_OUTPUT_FINISH_REASONS.has(finishReason);
}

/**
 * What the reader would have seen. Reasoning is deliberately not counted: a
 * model that spent its whole budget thinking showed the reader nothing to keep,
 * and a turn whose only content is a thinking block is as empty as one with no
 * content at all.
 */
export interface TurnVisibleOutput {
  text: string;
  toolCalls?: number;
  generatedFiles?: number;
  interactiveCards?: number;
  otherVisibleOutput?: boolean;
}

export function isEmptyTurnOutput(output: TurnVisibleOutput): boolean {
  return (
    output.text.trim().length === 0 &&
    (output.toolCalls ?? 0) === 0 &&
    (output.generatedFiles ?? 0) === 0 &&
    (output.interactiveCards ?? 0) === 0 &&
    output.otherVisibleOutput !== true
  );
}

export interface TurnTruncationInput {
  /** The stream carried a failure of its own, however it was reported. */
  reportedFailure: boolean;
  finishReason: string | null;
  emptyOutput: boolean;
  cancelled?: boolean;
}

/**
 * A turn is truncated unless it ran to a terminal signal with something to
 * show, so an empty turn never reloads as a blank assistant bubble with nothing
 * to say why.
 */
export function isTurnTruncated(input: TurnTruncationInput): boolean {
  if (input.reportedFailure) return true;
  if (input.cancelled === true) return true;
  if (isCancelledFinishReason(input.finishReason)) return true;
  if (input.finishReason === null) return true;
  if (input.finishReason === 'error') return true;
  return input.emptyOutput;
}

export interface ProviderStreamFailure {
  message: string;
  code?: string;
  retryable?: boolean;
}

const HTTP_STATUS_CODE = /^\d{3}$/;

function classifyReportedFailure(failure: ProviderStreamFailure): ClassifiedError {
  return classifyError(
    Object.assign(
      new Error(failure.message),
      HTTP_STATUS_CODE.test(failure.code ?? '') ? { status: Number(failure.code) } : {},
    ),
  );
}

export interface EmptyTurnClassificationInput {
  finishReason: string | null;
  providerError?: ProviderStreamFailure | undefined;
  reasoningReceived?: boolean;
}

/**
 * Why the turn came back with nothing, in the taxonomy the copy layer already
 * speaks, so a reader whose answer hit the output cap, whose connection dropped
 * or whose request was refused is not told the same uninformative
 * `empty_response`.
 */
export function classifyEmptyTurn(input: EmptyTurnClassificationInput): ClassifiedError {
  if (isBlockedFinishReason(input.finishReason)) {
    return {
      category: 'content_blocked',
      code: 'content_blocked',
      retryable: false,
      fallbackable: false,
      message: 'The model blocked this response before returning any content.',
    };
  }
  if (input.providerError?.message) {
    return classifyReportedFailure(input.providerError);
  }
  if (isMaxOutputFinishReason(input.finishReason)) {
    if (input.reasoningReceived) {
      return {
        category: 'max_output',
        code: REASONING_BUDGET_EXHAUSTED_CODE,
        retryable: true,
        fallbackable: true,
        message: 'The model used its whole limit on thinking and wrote no answer.',
      };
    }
    return {
      category: 'max_output',
      code: MAX_OUTPUT_REACHED_CODE,
      retryable: false,
      fallbackable: true,
      message: 'The model reached its output limit before writing an answer.',
    };
  }
  if (input.finishReason === null || input.finishReason === 'error') {
    return {
      category: 'connection',
      code: 'stream_interrupted',
      retryable: true,
      fallbackable: true,
      message: 'The response stream ended before the model finished.',
    };
  }
  return {
    category: 'empty_response',
    code: EMPTY_RESPONSE_CODE,
    retryable: false,
    fallbackable: true,
    message: 'The model finished without returning a response.',
  };
}
