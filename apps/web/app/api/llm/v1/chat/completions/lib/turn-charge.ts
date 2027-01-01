import 'server-only';

import { FREE_MODEL_PROMOTION_LIMIT_CODE } from '@/lib/server/free-model-promotion';
import { FREE_BUDGET_REACHED_ERROR_CLASS } from '@/lib/services/free-trial-service';
import type { ProcessedRequest } from './request-processor';
import { MAX_OUTPUT_REACHED_CODE, REASONING_BUDGET_EXHAUSTED_CODE } from './turn-completeness';

export const QUESTION_NOT_SAVED_CODE = 'user_message_persistence_failed';

const OWN_LIMIT_CODES: ReadonlySet<string> = new Set([
  FREE_BUDGET_REACHED_ERROR_CLASS,
  FREE_MODEL_PROMOTION_LIMIT_CODE,
]);

const OUT_OF_ROOM_CODES: ReadonlySet<string> = new Set([
  MAX_OUTPUT_REACHED_CODE,
  REASONING_BUDGET_EXHAUSTED_CODE,
]);

/** A block settles on what the provider reported, on every path. */
const SAFETY_BLOCK_CODE = 'content_blocked';

interface EmptyAnswerEnd {
  /** The output limit ended the turn. */
  readonly ranOutOfRoom: boolean;
  /** Reasoning went out to the caller. */
  readonly reasoningDelivered: boolean;
}

/**
 * A developer API caller writes the request itself, so an answer can be empty because it was asked
 * to be: no room, a stop sequence on the first word, or reasoning that was all the caller wanted.
 * Leaving those unpaid would hand out free work, so they are charged like any answer. An app sets
 * its own limits, and the person who uses it never chose them.
 */
export function callerAskedForEmptyAnswer(
  processed: Pick<ProcessedRequest, 'chatSurface' | 'chatRequest'>,
  end: EmptyAnswerEnd,
): boolean {
  if (processed.chatSurface !== 'api') return false;
  const { max_tokens, max_completion_tokens, stop } = processed.chatRequest;
  return (
    end.reasoningDelivered ||
    (end.ranOutOfRoom && (max_tokens ?? max_completion_tokens) !== undefined) ||
    (stop !== undefined && stop.length > 0)
  );
}

/**
 * What a failed turn had shown by its end. Absent when the caller cannot say, and then a turn with
 * tools is charged for what it used.
 */
export interface FailedTurnEnd {
  /** No text, no tool effect, no file, no source and no card. */
  readonly deliveredNothing: boolean;
  readonly reasoningDelivered: boolean;
}

/**
 * A turn without tools that failed is not charged, as on the direct stream, and neither is one with
 * tools that failed before it delivered anything. Our own limit is no such failure: it stops a turn
 * whose earlier steps were delivered, and those are charged. A turn that could not take the place
 * of an earlier one delivered nothing, tools or not.
 */
export function failureIsUncharged(
  processed: Pick<ProcessedRequest, 'answersWithoutTools' | 'chatSurface' | 'chatRequest'>,
  failureCode: string | undefined,
  end?: FailedTurnEnd,
): boolean {
  if (failureCode === QUESTION_NOT_SAVED_CODE) return true;
  if (failureCode !== undefined && OWN_LIMIT_CODES.has(failureCode)) return false;
  if (processed.answersWithoutTools === true) return true;
  return (
    end?.deliveredNothing === true &&
    failureCode !== SAFETY_BLOCK_CODE &&
    !callerAskedForEmptyAnswer(processed, {
      ranOutOfRoom: failureCode !== undefined && OUT_OF_ROOM_CODES.has(failureCode),
      reasoningDelivered: end.reasoningDelivered,
    })
  );
}
