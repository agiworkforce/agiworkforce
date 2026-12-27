/**
 * The last time a chat went on under another id: a new chat shown before the server saved it, or
 * the saved id taking that one's place. The message box reads it to tell this from a person opening
 * another chat, where the words in the box must stay behind.
 */
let last: { from: string | null; to: string | null } | null = null;

export function noteConversationContinues(from: string | null, to: string | null): void {
  last = { from, to };
}

export function conversationContinues(from: string | null, to: string | null): boolean {
  return last !== null && last.from === from && last.to === to;
}
