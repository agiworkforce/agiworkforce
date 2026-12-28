import type { Message } from '@shared/stores/web-chat-store';
import {
  readPersistedUnsent,
  writePersistedUnsent,
  type StoredUnsentQuestion,
} from '../components/Composer/composer-draft-storage';

/**
 * A question from the moment it leaves the message box until the server holds it. The box is
 * emptied at once, so without this a page that is reloaded before Retry has lost the words.
 */

/** Words to give back: a message keeps its id, a draft the time since when it waits. */
export type WordsGoingBack = Partial<StoredUnsentQuestion> & Pick<StoredUnsentQuestion, 'text'>;

type ReadMessage = Pick<Message, 'id' | 'role' | 'content' | 'createdAt'>;

/** The questions this page sent, with the chat whose draft record keeps their words. */
const keptHere = new Map<string, string | null>();

/** Each corrected version of an unsent question, with the version it corrects. */
const corrections = new Map<string, string>();

/** `conversationId` is null for a chat the server has not saved yet. */
export function keepUnsentQuestion(
  conversationId: string | null,
  question: StoredUnsentQuestion,
): void {
  forgetUnsentQuestion(question.id);
  if (!question.text.trim()) return;
  keptHere.set(question.id, conversationId);
  writePersistedUnsent(conversationId, [...readPersistedUnsent(conversationId), question]);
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

/** The questions of this page whose words are back in the box, by the chat of that box. */
const backInBox = new Map<string, { conversationId: string | null; text: string }>();

const paragraphs = (text: string): string => `\n\n${text.trim()}\n\n`;

/** Whether `text` has these words as paragraphs of their own, as the box has them once they are back. */
export function holdsWords(text: string, words: string): boolean {
  return paragraphs(text).includes(paragraphs(words));
}

/** `text` without the paragraphs that are these words. */
export function withoutWords(text: string, words: string): string {
  return paragraphs(text)
    .replace(paragraphs(words), () => '\n\n')
    .trim();
}

/**
 * The chat no longer shows these words, and the box does not have them yet. The words of a message
 * keep its id, so that they are done with once the server turns out to hold it.
 */
export function keepWordsGoingBack(
  conversationId: string | null,
  { id = crypto.randomUUID(), text, since }: WordsGoingBack,
): void {
  const kept = readPersistedUnsent(conversationId);
  if (kept.some((other) => goingBack.has(other.id) && holdsWords(other.text, text))) return;
  goingBack.add(id);
  keepUnsentQuestion(conversationId, { id, text, ...(since === undefined ? {} : { since }) });
}

/** Lets go of the words on their way back that `text` has, and says which they were. */
function releaseWords(conversationId: string | null, text: string): StoredUnsentQuestion[] {
  if (goingBack.size === 0 || !text.trim()) return [];
  const released = readPersistedUnsent(conversationId).filter(
    (question) => goingBack.has(question.id) && holdsWords(text, question.text),
  );
  for (const { id } of released) {
    goingBack.delete(id);
    forgetUnsentQuestion(id);
  }
  return released;
}

/**
 * The box of this chat reads `text` now: the words it has are its draft and wait no longer, and
 * those that left it are forgotten, since the same words written later are new ones.
 */
export function settleWordsGoingBack(conversationId: string | null, text: string): void {
  for (const [id, box] of backInBox) {
    if (box.conversationId === conversationId && !holdsWords(text, box.text)) backInBox.delete(id);
  }
  for (const question of releaseWords(conversationId, text)) {
    backInBox.set(question.id, { conversationId, text: question.text });
  }
}

/** The person does not want these words any more. */
export function dropWordsGoingBack(conversationId: string | null, text: string): void {
  releaseWords(conversationId, text);
}

/**
 * Whether the chat has these words after all: as the message they were, or, for a draft, as a
 * later message of the person that says the same.
 */
export function isQuestionSent(
  { id, text, since }: StoredUnsentQuestion,
  messages: readonly ReadMessage[],
): boolean {
  return messages.some(
    (message) =>
      message.id === id ||
      (since !== undefined &&
        message.role === 'user' &&
        Date.parse(message.createdAt) > since &&
        message.content.trim() === text.trim()),
  );
}

/** What the server holds was read: hands over the words this page gave back that are in it. */
export function takeSentQuestions(
  conversationId: string,
  messages: readonly ReadMessage[],
): { waiting: string[]; inBox: string[] } {
  const kept = readPersistedUnsent(conversationId);
  const sent = kept.filter((question) => isQuestionSent(question, messages));
  if (sent.length > 0) {
    writePersistedUnsent(
      conversationId,
      kept.filter((question) => !sent.includes(question)),
    );
  }
  const waiting = sent.filter(({ id }) => goingBack.has(id)).map(({ text }) => text);
  for (const { id } of sent) {
    goingBack.delete(id);
    settleUnsentQuestion(id);
  }
  const held = new Set(messages.map(({ id }) => id));
  const inBox = [...backInBox].filter(
    ([id, box]) => box.conversationId === conversationId && held.has(id),
  );
  for (const [id] of inBox) backInBox.delete(id);
  return { waiting, inBox: inBox.map(([, { text }]) => text) };
}

/** Whether an earlier page sent a question in this chat that nobody says has arrived. */
export function hasUnsentQuestions(
  conversationId: string | null,
  isSent: (question: StoredUnsentQuestion) => boolean,
): boolean {
  return readPersistedUnsent(conversationId).some(
    (question) => !keptHere.has(question.id) && !isSent(question),
  );
}

/** Hands over the questions an earlier page sent in this chat, once, leaving out those sent after all. */
export function takeUnsentQuestions(
  conversationId: string | null,
  isSent: (question: StoredUnsentQuestion) => boolean,
): StoredUnsentQuestion[] {
  const kept = readPersistedUnsent(conversationId);
  const earlier = kept.filter((question) => !keptHere.has(question.id));
  if (earlier.length === 0) return [];
  writePersistedUnsent(
    conversationId,
    kept.filter((question) => keptHere.has(question.id)),
  );
  return earlier.filter((question) => !isSent(question));
}

export function __resetUnsentQuestionsForTests(): void {
  keptHere.clear();
  corrections.clear();
  goingBack.clear();
  backInBox.clear();
}
