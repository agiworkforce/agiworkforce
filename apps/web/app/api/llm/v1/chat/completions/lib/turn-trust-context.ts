// What the conversation already holds, read off its messages, for the two
// legs of the injection check that do not depend on the pending call. Pure,
// so request processing can ask it before the tool loop exists.

import type { ProcessedRequest } from './request-processor';
import { messageCarriesSummarizedUntrustedHistory } from './summarized-history';
import { untrustedToolContentInContext } from './tool-call-gate';

/**
 * The fields read here, which the processed message and the request's own wire
 * message both carry, so request processing can ask before it builds the turn.
 */
interface TurnMessage {
  content?: unknown;
  multimodal_content?: unknown[] | undefined;
  tool_calls?: unknown;
}

/** Names of the calls already in the transcript; a call without an id or name never ran. */
export function priorToolCallNames(messages: readonly TurnMessage[]): string[] {
  const names: string[] = [];
  for (const message of messages) {
    if (!Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls as unknown[]) {
      if (!call || typeof call !== 'object') continue;
      const { id, function: fn } = call as { id?: unknown; function?: unknown };
      if (typeof id !== 'string' || id === '' || !fn || typeof fn !== 'object') continue;
      const name = (fn as { name?: unknown }).name;
      if (typeof name === 'string' && name !== '') names.push(name);
    }
  }
  return names;
}

/**
 * An attachment reaches the loop in `multimodal_content`, never in `content`.
 *
 * The original check looked only at `content`, which `buildLlmRequest` has
 * already normalised: array content is MOVED into `multimodal_content` and
 * `content` is left a string. So the leg that was supposed to notice
 * attachments could not fire, and an uploaded document, image or file did not
 * count as private context for the trifecta gate. Both shapes are read here,
 * because the wire type still permits either.
 */
export function hasNonTextPart(message: TurnMessage): boolean {
  const parts: unknown[] = Array.isArray(message.content)
    ? (message.content as unknown[])
    : (message.multimodal_content ?? []);
  return parts.some((part) => (part as { type?: string })?.type !== 'text');
}

export function hasUntrustedContext(
  processed: Pick<ProcessedRequest, 'untrustedContextPresent'>,
  messages: readonly TurnMessage[],
): boolean {
  return (
    processed.untrustedContextPresent === true ||
    messages.some(
      (message) =>
        hasNonTextPart(message) || messageCarriesSummarizedUntrustedHistory(message.content),
    ) ||
    untrustedToolContentInContext(priorToolCallNames(messages))
  );
}
