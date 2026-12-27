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

/** Each corrected version of an unsent question, with the version it corrects. */
const corrections = new Map<string, string>();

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

/** Its words are back in the box, or the person deleted it. */
export function forgetUnsentQuestion(questionId: string): void {
  const conversationId = keptHere.get(questionId);
  if (conversationId === undefined) return;
  keptHere.delete(questionId);
  writePersistedUnsent(
    conversationId,
    readPersistedUnsent(conversationId).filter((question) => question.id !== questionId),
  );
}

/** `questionId` is `correctedId` written anew, so once the server holds it the old words are done. */
export function noteCorrectedQuestion(questionId: string, correctedId: string): void {
  if (keptHere.has(correctedId) || corrections.has(correctedId)) {
    corrections.set(questionId, correctedId);
  }
}

/** The server holds this question, and with it what it corrects. */
export function settleUnsentQuestion(questionId: string): void {
  let settled: string | undefined = questionId;
  while (settled !== undefined) {
    const corrected: string | undefined = corrections.get(settled);
    corrections.delete(settled);
    forgetUnsentQuestion(settled);
    settled = corrected;
  }
}

/** The questions of this page whose words left the chat and are on their way back to the box. */
const goingBack = new Set<string>();

const paragraphs = (text: string): string => `\n\n${text.trim()}\n\n`;

/** Whether `text` has these words as paragraphs of their own, as the box has them once they are back. */
export function holdsWords(text: string, words: string): boolean {
  return paragraphs(text).includes(paragraphs(words));
}

/** The chat no longer shows these words, and the box does not have them yet. */
export function keepWordsGoingBack(conversationId: string | null, words: string): void {
  const kept = readPersistedUnsent(conversationId);
  if (kept.some(({ id, text }) => goingBack.has(id) && holdsWords(text, words))) return;
  const id = crypto.randomUUID();
  goingBack.add(id);
  keepUnsentQuestion(conversationId, { id, text: words });
}

/** The box of this chat reads `text` now, so the words it has are its draft and wait no longer. */
export function settleWordsGoingBack(conversationId: string | null, text: string): void {
  if (goingBack.size === 0 || !text.trim()) return;
  for (const question of readPersistedUnsent(conversationId)) {
    if (!goingBack.has(question.id) || !holdsWords(text, question.text)) continue;
    goingBack.delete(question.id);
    forgetUnsentQuestion(question.id);
  }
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
  corrections.clear();
  goingBack.clear();
}
