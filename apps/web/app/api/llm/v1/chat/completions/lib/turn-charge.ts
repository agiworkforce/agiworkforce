import 'server-only';

import { FREE_MODEL_PROMOTION_LIMIT_CODE } from '@/lib/server/free-model-promotion';
import { FREE_BUDGET_REACHED_ERROR_CLASS } from '@/lib/services/free-trial-service';
import type { ProcessedRequest } from './request-processor';
import {
  EMPTY_RESPONSE_CODE,
  MAX_OUTPUT_REACHED_CODE,
  REASONING_BUDGET_EXHAUSTED_CODE,
} from './turn-completeness';

export const QUESTION_NOT_SAVED_CODE = 'user_message_persistence_failed';

const OWN_LIMIT_CODES: ReadonlySet<string> = new Set([
  FREE_BUDGET_REACHED_ERROR_CLASS,
  FREE_MODEL_PROMOTION_LIMIT_CODE,
]);

/** The provider finished the call, and its answer was empty. */
const ENDED_CLEANLY_CODES: ReadonlySet<string> = new Set([
  EMPTY_RESPONSE_CODE,
  MAX_OUTPUT_REACHED_CODE,
  REASONING_BUDGET_EXHAUSTED_CODE,
]);

/** A block settles on what the provider reported, on every path. */
const SAFETY_BLOCK_CODE = 'content_blocked';

interface EmptyAnswerEnd {
  /** The provider finished the call by itself, whatever it had to say. */
  readonly endedCleanly: boolean;
  /** Reasoning went out to the caller. */
  readonly reasoningDelivered: boolean;
}

/**
 * A developer API caller writes the whole request, so the answer to a call that ended cleanly is
 * the one it asked for, an empty one included, and so is reasoning that reached it. Those are
 * charged like any answer. An app sets its own limits, and the person who uses it never chose them.
 */
export function callerOwnsEmptyAnswer(
  processed: Pick<ProcessedRequest, 'chatSurface'>,
  end: EmptyAnswerEnd,
): boolean {
  return processed.chatSurface === 'api' && (end.endedCleanly || end.reasoningDelivered);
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
 * Whether the rule leaves a failed turn uncharged. It then stays so only while the account's day
 * for such turns has room (`lib/services/uncharged-day.ts`), which the settlement itself asks.
 *
 * A turn without tools that failed is not charged, as on the direct stream, and neither is one with
 * tools that failed before it delivered anything. Our own limit is no such failure: it stops a turn
 * whose earlier steps were delivered, and those are charged. A turn that could not take the place
 * of an earlier one delivered nothing, tools or not.
 */
export function failureIsUncharged(
  processed: Pick<ProcessedRequest, 'answersWithoutTools' | 'chatSurface'>,
  failureCode: string | undefined,
  end?: FailedTurnEnd,
): boolean {
  if (failureCode === QUESTION_NOT_SAVED_CODE) return true;
  if (failureCode !== undefined && OWN_LIMIT_CODES.has(failureCode)) return false;
  if (processed.answersWithoutTools === true) return true;
  return (
    end?.deliveredNothing === true &&
    failureCode !== SAFETY_BLOCK_CODE &&
    !callerOwnsEmptyAnswer(processed, {
      endedCleanly: failureCode !== undefined && ENDED_CLEANLY_CODES.has(failureCode),
      reasoningDelivered: end.reasoningDelivered,
    })
  );
}
