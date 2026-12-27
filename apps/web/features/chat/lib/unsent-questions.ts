import {
  readPersistedUnsent,
  writePersistedUnsent,
} from '../components/Composer/composer-draft-storage';

/**
 * A question from the moment it leaves the message box until the server holds it. The box is
 * emptied at once, so without this a page that is reloaded before Retry has lost the words.
 */

/** The questions this page sent, with the chat whose draft record keeps their words. */
const keptHere = new Map<string, string | null>();

/** `conversationId` is null for a chat the server has not saved yet. */
export function keepUnsentQuestion(
  conversationId: string | null,
  question: { id: string; text: string },
): void {
  forgetUnsentQuestion(question.id);
  if (!question.text.trim()) return;
  keptHere.set(question.id, conversationId);
  writePersistedUnsent(conversationId, [
    ...readPersistedUnsent(conversationId),
    { id: question.id, text: question.text },
  ]);
}

/** The server holds it, its words are back in the box, or the person deleted it. */
export function forgetUnsentQuestion(questionId: string): void {
  const conversationId = keptHere.get(questionId);
  if (conversationId === undefined) return;
  keptHere.delete(questionId);
  writePersistedUnsent(
    conversationId,
    readPersistedUnsent(conversationId).filter((question) => question.id !== questionId),
  );
}

/**
 * Hands over the words of the questions an earlier page sent in this chat, once, leaving out
 * those the server holds after all.
 */
export function takeUnsentQuestions(
  conversationId: string | null,
  isHeldByServer: (questionId: string) => boolean,
): string[] {
  const kept = readPersistedUnsent(conversationId);
  const earlier = kept.filter((question) => !keptHere.has(question.id));
  if (earlier.length === 0) return [];
  writePersistedUnsent(
    conversationId,
    kept.filter((question) => keptHere.has(question.id)),
  );
  return earlier.filter((question) => !isHeldByServer(question.id)).map(({ text }) => text);
}

export function __resetUnsentQuestionsForTests(): void {
  keptHere.clear();
}
