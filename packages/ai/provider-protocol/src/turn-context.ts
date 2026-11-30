const TURN_CONTEXT_OPEN = '<turn_context>';
const TURN_CONTEXT_CLOSE = '</turn_context>';

/**
 * Facts true only for this turn, such as the current time, travel after the
 * conversation instead of in the system prompt: a value that changes every
 * minute ahead of the history would make every provider re-read the whole
 * conversation uncached.
 */
export function formatTurnContext(text: string): string {
  return `${TURN_CONTEXT_OPEN}\n${text.trim()}\n${TURN_CONTEXT_CLOSE}`;
}

export function isTurnContextText(text: unknown): boolean {
  return typeof text === 'string' && text.startsWith(TURN_CONTEXT_OPEN);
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
  return { before: text.slice(0, index).trimEnd(), context: text.slice(index) };
}
