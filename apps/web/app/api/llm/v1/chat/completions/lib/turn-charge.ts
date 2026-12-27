import 'server-only';

import { FREE_MODEL_PROMOTION_LIMIT_CODE } from '@/lib/server/free-model-promotion';
import { FREE_BUDGET_REACHED_ERROR_CLASS } from '@/lib/services/free-trial-service';
import type { ProcessedRequest } from './request-processor';

export const QUESTION_NOT_SAVED_CODE = 'user_message_persistence_failed';

const OWN_LIMIT_CODES: ReadonlySet<string> = new Set([
  FREE_BUDGET_REACHED_ERROR_CLASS,
  FREE_MODEL_PROMOTION_LIMIT_CODE,
]);

/**
 * A turn without tools that failed is not charged, as on the direct stream. Our own limit is no
 * such failure: it stops a turn whose earlier steps were delivered, and those are charged. A turn
 * that could not take the place of an earlier one delivered nothing, tools or not.
 */
export function failureIsUncharged(
  processed: Pick<ProcessedRequest, 'answersWithoutTools'>,
  failureCode: string | undefined,
): boolean {
  if (failureCode === QUESTION_NOT_SAVED_CODE) return true;
  return (
    processed.answersWithoutTools === true &&
    !(failureCode !== undefined && OWN_LIMIT_CODES.has(failureCode))
  );
}
