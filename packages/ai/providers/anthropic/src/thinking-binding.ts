import { classifyError } from '@agiworkforce/provider-runtime';

/**
 * A thinking block is valid only while the system prompt, the tools and every
 * message before it are what they were when it was written. The harness
 * changes that prefix on purpose mid-turn (a page fetch the provider runs gives
 * way to a gated one once untrusted content arrives), and without this setting
 * the API answers the next step with a 400. Dropping the stale block costs that
 * step's reasoning and keeps the turn.
 */
export const ANTHROPIC_THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01';

export const DROP_MISMATCHED_THINKING = {
  prefix_mismatch_behavior: 'drop_block',
} as const;

type Payload = Record<string, unknown>;

interface WireMessage {
  role: string;
  content: unknown;
}

export function sendsThinkingBinding(payload: Payload): boolean {
  const thinking = payload['thinking'];
  return typeof thinking === 'object' && thinking !== null && 'block_binding' in thinking;
}

export function removeThinkingBinding(payload: Payload): void {
  const { block_binding: _removed, ...rest } = payload['thinking'] as Record<string, unknown>;
  payload['thinking'] = rest;
}

/**
 * Removes every replayed thinking block, and a reply left with nothing else.
 * Returns whether there was one to remove, so a second refusal is reported
 * instead of retried.
 */
export function stripReplayedThinking(payload: Payload): boolean {
  const messages = payload['messages'];
  if (!Array.isArray(messages)) return false;
  let removed = false;
  const kept: WireMessage[] = [];
  for (const message of messages as WireMessage[]) {
    if (message.role !== 'assistant' || !Array.isArray(message.content)) {
      kept.push(message);
      continue;
    }
    const content = (message.content as Array<{ type?: string }>).filter(
      (block) => block.type !== 'thinking' && block.type !== 'redacted_thinking',
    );
    if (content.length === message.content.length) {
      kept.push(message);
      continue;
    }
    removed = true;
    if (content.length > 0) kept.push({ ...message, content });
  }
  if (removed) payload['messages'] = kept;
  return removed;
}

const REFUSED_SIGNATURE = /invalid\s+`?signature`?\s+in\s+`?thinking`?\s+block/iu;
const NAMES_BINDING_CONTROL = /block_binding|thinking-binding-controls/iu;

/** The API will not read a thinking block this request replays. */
export function refusedReplayedThinking(err: unknown): boolean {
  const classified = classifyError(err);
  return classified.status === 400 && REFUSED_SIGNATURE.test(classified.message);
}

/**
 * The host does not take the control itself. The refusal of a stale block also
 * names the control, as its remedy, so that one is told apart first.
 */
export function refusedThinkingBinding(err: unknown): boolean {
  const classified = classifyError(err);
  return (
    classified.status === 400 &&
    NAMES_BINDING_CONTROL.test(classified.message) &&
    !REFUSED_SIGNATURE.test(classified.message)
  );
}
