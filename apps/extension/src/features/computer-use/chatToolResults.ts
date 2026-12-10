import {
  parseFormObservationReference,
  type FormObservationReference,
} from '../browser-tools/documentBridge';
import {
  CallerToolResumeRequestSchema,
  type CallerToolResumeRequest,
} from '@agiworkforce/cloud-contracts';
import {
  parseCallerBrowserContext,
  type CallerBrowserContext,
} from '../cloud-bridge/callerBrowserContext';
import { MAX_CHAT_TOOL_RESULT_CHARS } from './chatBrowserTools';

export type ChatToolCursor = Omit<CallerToolResumeRequest, 'tool_results' | 'observations'>;
export interface ChatToolResult {
  toolCallId: string;
  content: string;
  observation?: FormObservationReference | null;
  /**
   * Set by a page read that found the tab on a new document: where the task now stands, so the
   * actions that follow are held to this page and not to the one the task began on.
   */
  pageRebase?: CallerBrowserContext;
}

export function validChatToolResults(
  results: readonly ChatToolResult[],
  cursor?: ChatToolCursor,
): boolean {
  if (
    results.some(
      (result) =>
        result.observation !== undefined &&
        (!cursor ||
          (result.observation !== null && !parseFormObservationReference(result.observation))),
    )
  )
    return false;
  if (
    results.some((result) => {
      if (result.pageRebase === undefined) return false;
      if (!cursor) return true;
      try {
        parseCallerBrowserContext(result.pageRebase);
        return !result.pageRebase.documentId;
      } catch {
        return true;
      }
    })
  )
    return false;
  if (!cursor)
    return results.every((result) => result.content.length <= MAX_CHAT_TOOL_RESULT_CHARS);
  return CallerToolResumeRequestSchema.safeParse({
    ...cursor,
    tool_results: results.map((result) => ({
      tool_call_id: result.toolCallId,
      content: result.content,
    })),
  }).success;
}

export function prepareChatToolResults(
  results: readonly ChatToolResult[],
  cursor?: ChatToolCursor,
): ChatToolResult[] {
  if (
    !cursor &&
    results.some((result) => result.observation !== undefined || result.pageRebase !== undefined)
  )
    throw new Error('Form observations require an owned caller checkpoint.');
  const prepared = results.map((result) => ({
    toolCallId: result.toolCallId,
    content: cursor ? result.content : result.content.slice(0, MAX_CHAT_TOOL_RESULT_CHARS),
    ...(cursor && result.observation !== undefined
      ? {
          observation:
            result.observation === null
              ? null
              : (parseFormObservationReference(result.observation) ?? result.observation),
        }
      : {}),
    ...(cursor && result.pageRebase !== undefined
      ? { pageRebase: parseCallerBrowserContext(result.pageRebase) }
      : {}),
  }));
  if (!validChatToolResults(prepared, cursor))
    throw new Error(
      'The complete browser results could not fit the continuation contract. Check the page before retrying.',
    );
  return prepared;
}
