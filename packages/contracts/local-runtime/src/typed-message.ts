/** A piece of a message as the coding agent's `UserInput` text. */
export interface MessageTextInput {
  type: 'text';
  text: string;
  text_elements: [];
  /** Words the person wrote themselves. */
  typed?: true;
}

/**
 * A message as the pieces the coding agent reads. The automatic check in Edit and run takes a
 * permission only from text marked `typed`, so this is the one place that marks any.
 *
 * `added` is what an app put into the message for the person, such as a selection, a page or a
 * suggestion, in the order it stands there. When one of them is no longer in the message as it
 * was put there, nobody can say which words are the person's, and none of it is marked.
 */
export function messageTextInputs(
  message: string,
  added: readonly string[] = [],
): MessageTextInput[] {
  const pieces: MessageTextInput[] = [];
  const add = (text: string, typed: boolean): void => {
    const trimmed = text.trim();
    if (trimmed === '') return;
    pieces.push({ type: 'text', text: trimmed, text_elements: [], ...(typed ? { typed } : {}) });
  };
  let rest = message;
  for (const text of added.map((piece) => piece.trim()).filter((piece) => piece !== '')) {
    const at = rest.indexOf(text);
    if (at === -1) return [{ type: 'text', text: message, text_elements: [] }];
    add(rest.slice(0, at), true);
    add(text, false);
    rest = rest.slice(at + text.length);
  }
  if (pieces.length === 0) {
    return message.trim() === ''
      ? []
      : [{ type: 'text', text: message, text_elements: [], typed: true }];
  }
  add(rest, true);
  return pieces;
}
