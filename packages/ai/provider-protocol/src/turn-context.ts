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
 * Facts true only for this turn, such as the current time, travel after the
 * conversation instead of in the system prompt: a value that changes every
 * minute ahead of the history would make every provider re-read the whole
 * conversation uncached.
 */
export function formatTurnContext(text: string): string {
  // The leading blank line keeps the tag off the person's last word: a model
  // reading "ls ../" right before "<turn_context>" once ran `ls ../<turn_context>`.
  return `\n\n${TURN_CONTEXT_OPEN}\n${TURN_CONTEXT_PROVENANCE}\n${text.trim()}\n${TURN_CONTEXT_CLOSE}`;
}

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
