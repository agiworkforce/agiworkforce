import type { ContentBlock, TextBlock } from '@agiworkforce/types';

const TURN_CONTEXT_OPEN = '<turn_context>';
const TURN_CONTEXT_CLOSE = '</turn_context>';
/**
 * The block rides on the person's own message, and a model once answered it as
 * if they had written it ("Noted, the current UTC time is …"). This line says
 * who set it.
 */
const TURN_CONTEXT_PROVENANCE =
  'Set by AGI for this turn, not written by the user. Use it only where it matters; do not reply to it or mention it.';

/**
 * After tool results or a reply the block has no message of the person's to ride on, and a
 * model told only that they did not write it may take it for an empty one from them
 * ("Your message came through empty"). This line says what the step is.
 */
const STANDALONE_TURN_CONTEXT_PROVENANCE =
  'Set by AGI while you work, not a message from the user. Their last request still stands: continue it from the tool results or the reply above. Use the facts below only where they matter; do not reply to them or mention them.';

function turnContextText(provenance: string, text: string): string {
  // The leading blank line keeps the tag off the person's last word: a model
  // reading "ls ../" right before "<turn_context>" once ran `ls ../<turn_context>`.
  return `\n\n${TURN_CONTEXT_OPEN}\n${provenance}\n${text.trim()}\n${TURN_CONTEXT_CLOSE}`;
}

/**
 * Facts true only for this turn, such as the current time, travel after the
 * conversation instead of in the system prompt: a value that changes every
 * minute ahead of the history would make every provider re-read the whole
 * conversation uncached.
 */
export function formatTurnContext(text: string): string {
  return turnContextText(TURN_CONTEXT_PROVENANCE, text);
}

/** The same facts for a request that ends in tool results or a reply, with no message of the person's. */
export function formatStandaloneTurnContext(text: string): string {
  return turnContextText(STANDALONE_TURN_CONTEXT_PROVENANCE, text);
}

/** Whether the server wrote this block. Its text cannot say: a person can type the same words. */
export function isTurnContextBlock(block: ContentBlock): block is TextBlock {
  return block.type === 'text' && block.turnContext === true;
}

/** Looks like turn context: enough to place a cache marker, never to grant a role. */
export function isTurnContextText(text: unknown): boolean {
  return typeof text === 'string' && text.trimStart().startsWith(TURN_CONTEXT_OPEN);
}

/**
 * A chat-completions translator joins a message's text parts into one string,
 * so turn context can arrive glued to the person's own words. Splits it back
 * off: the text before it, and the turn context itself.
 */
export function splitTrailingTurnContext(
  text: string,
): { before: string; context: string } | undefined {
  const index = text.lastIndexOf(TURN_CONTEXT_OPEN);
  if (index <= 0) return undefined;
  const before = text.slice(0, index).trimEnd();
  if (before === '') return undefined;
  // Back to the block formatTurnContext made, blank line included, since a
  // provider may still read the two blocks as one run of text.
  return { before, context: `\n\n${text.slice(index)}` };
}
