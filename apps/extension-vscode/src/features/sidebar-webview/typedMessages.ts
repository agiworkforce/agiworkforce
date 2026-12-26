import { createHash } from 'node:crypto';
import type * as vscode from 'vscode';
import { messageTextInputs } from '@agiworkforce/local-runtime-contract';

const TYPED_MESSAGES_KEY = 'agiWorkforce.typedMessages';
const MAX_THREADS = 50;
const MAX_MESSAGES_PER_THREAD = 300;
const MAX_TYPED_TEXT_LENGTH = 20_000;
const MAX_CONTEXT_ENTRIES = 64;
const MAX_CONTEXT_PREVIEW_LENGTH = 4_000;
const MAX_UNMATCHED_MESSAGES = 32;

export interface SentContext {
  label: string;
  kind: 'active-file' | 'selection' | 'problems' | 'reference' | 'attachment' | 'image' | 'web';
  text?: string;
  truncated?: boolean;
}

interface StoredContext extends Omit<SentContext, 'text'> {
  range?: { start: number; end: number };
}

interface TypedMessage {
  /** What the person sent, left out when it is all of the stored text. */
  typed?: string;
  /** The parts of it they did not write. An entry that has none does not know. */
  added?: string[];
  sent: string;
  context?: StoredContext[];
}

/** A message as the person sent it, kept from the moment its turn starts. */
export interface SentMessage {
  typed: string;
  /** The parts of `typed` the person did not write. */
  added: readonly string[];
  turnId: string;
  context: readonly SentContext[];
}

/** Holds no text of a file: where an excerpt stands is found again by its length and digest. */
interface UnmatchedMessage {
  typed: string;
  added?: readonly string[];
  turnId: string;
  context: Array<Omit<SentContext, 'text'> & { excerpt?: { length: number; digest: string } }>;
}

interface StoredUserMessage {
  role: string;
  text: string;
  turnId?: string | undefined;
}

interface ThreadTypedMessages {
  touchedAt: number;
  /**
   * By the fingerprint of the stored text, because a summary gives the messages other numbers.
   * Entries written before that are under their number.
   */
  messages: Record<string, TypedMessage>;
  /** Sent, but not yet matched with a stored message, which has no number until then. */
  unmatched?: UnmatchedMessage[];
}

type TypedMessageStore = Record<string, ThreadTypedMessages>;
const inProgress = new WeakMap<vscode.Memento, Promise<void>>();

function fingerprint(text: string): string {
  return createHash('sha256').update(text).digest('base64url');
}

function readStore(memento: vscode.Memento): TypedMessageStore {
  const stored = memento.get<unknown>(TYPED_MESSAGES_KEY);
  return typeof stored === 'object' && stored !== null ? (stored as TypedMessageStore) : {};
}

function entryFor(
  memento: vscode.Memento,
  threadId: string,
  storedText: string,
): TypedMessage | undefined {
  const messages = readStore(memento)[threadId]?.messages ?? {};
  const sent = fingerprint(storedText);
  return messages[sent] ?? Object.values(messages).find((entry) => entry.sent === sent);
}

/**
 * What was sent as the message stored as `storedText`, and which parts of it the person did not
 * write, or nothing when this window has no record.
 */
export function typedMessageFor(
  memento: vscode.Memento,
  threadId: string,
  storedText: string,
): { text: string; added: string[] } | undefined {
  const entry = entryFor(memento, threadId, storedText);
  if (entry === undefined) return undefined;
  const text = entry.typed ?? storedText;
  return { text, added: entry.added ?? [text] };
}

export function sentContextFor(
  memento: vscode.Memento,
  threadId: string,
  storedText: string,
): SentContext[] | undefined {
  const entry = entryFor(memento, threadId, storedText);
  if (!Array.isArray(entry?.context)) return undefined;
  return entry.context.map(({ range, ...context }) => ({
    ...context,
    ...(range === undefined ? {} : { text: storedText.slice(range.start, range.end) }),
  }));
}

export function previewSentContext(context: readonly SentContext[]): SentContext[] {
  return context.slice(0, MAX_CONTEXT_ENTRIES).map((entry) => ({
    ...entry,
    ...(entry.text !== undefined && entry.text.length > MAX_CONTEXT_PREVIEW_LENGTH
      ? { text: entry.text.slice(0, MAX_CONTEXT_PREVIEW_LENGTH), truncated: true }
      : {}),
  }));
}

function storeContext(context: readonly SentContext[], storedText: string): StoredContext[] {
  return context.slice(0, MAX_CONTEXT_ENTRIES).map(({ text, ...entry }) => {
    const start = text === undefined || text === '' ? -1 : storedText.lastIndexOf(text);
    if (start === -1 || text === undefined) return entry;
    return {
      ...entry,
      range: { start, end: start + Math.min(text.length, MAX_CONTEXT_PREVIEW_LENGTH) },
      ...(text.length > MAX_CONTEXT_PREVIEW_LENGTH ? { truncated: true } : {}),
    };
  });
}

async function updateStore(
  memento: vscode.Memento,
  change: (store: TypedMessageStore) => boolean,
): Promise<void> {
  const previous = inProgress.get(memento);
  const write = (previous ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      const store = readStore(memento);
      if (!change(store)) return;
      const threads = Object.entries(store).sort(([, a], [, b]) => b.touchedAt - a.touchedAt);
      await memento.update(TYPED_MESSAGES_KEY, Object.fromEntries(threads.slice(0, MAX_THREADS)));
    });
  inProgress.set(memento, write);
  try {
    await write;
  } finally {
    if (inProgress.get(memento) === write) inProgress.delete(memento);
  }
}

export async function rememberTypedText(
  memento: vscode.Memento,
  threadId: string,
  storedText: string,
  typed: string,
  context: readonly SentContext[] = [],
  added: readonly string[] = [],
): Promise<void> {
  if (typed.length > MAX_TYPED_TEXT_LENGTH) return;
  await updateStore(memento, (store) => {
    const thread = store[threadId] ?? { touchedAt: 0, messages: {} };
    const sent = fingerprint(storedText);
    // Two messages can be stored as the same text. When they differ in who wrote it, the entry
    // cannot say which one it is read for, so it says that the person wrote none of it.
    const same = thread.messages[sent];
    const agrees = same === undefined || JSON.stringify(same.added) === JSON.stringify(added);
    delete thread.messages[sent];
    thread.messages[sent] = {
      ...(typed === storedText ? {} : { typed }),
      added: agrees ? [...added] : [typed],
      sent,
      ...(context.length === 0 ? {} : { context: storeContext(context, storedText) }),
    };
    const kept = Object.keys(thread.messages);
    for (const oldest of kept.slice(0, Math.max(0, kept.length - MAX_MESSAGES_PER_THREAD))) {
      delete thread.messages[oldest];
    }
    thread.touchedAt = Date.now();
    store[threadId] = thread;
    return true;
  });
}

/**
 * Keeps what was sent while its turn still runs. A window that reloads before the turn ends would
 * otherwise know only the stored message, which joins the typed text with the editor's context.
 */
export async function rememberSentMessage(
  memento: vscode.Memento,
  threadId: string,
  { typed, added, turnId, context }: SentMessage,
): Promise<void> {
  if (typed.length > MAX_TYPED_TEXT_LENGTH) return;
  const unmatched: UnmatchedMessage = {
    typed,
    added,
    turnId,
    context: previewSentContext(context).map(({ text, ...entry }) => ({
      ...entry,
      ...(text === undefined || text === ''
        ? {}
        : { excerpt: { length: text.length, digest: fingerprint(text) } }),
    })),
  };
  await updateStore(memento, (store) => {
    const thread = store[threadId] ?? { touchedAt: 0, messages: {} };
    thread.unmatched = [...(thread.unmatched ?? []), unmatched].slice(-MAX_UNMATCHED_MESSAGES);
    thread.touchedAt = Date.now();
    store[threadId] = thread;
    return true;
  });
}

function excerptIn(
  storedText: string,
  { length, digest }: { length: number; digest: string },
): string | undefined {
  // Every excerpt is put on a line of its own, and the context follows what was typed.
  for (let start = storedText.length - length; start >= 0;) {
    const lineStart = start === 0 ? 0 : storedText.lastIndexOf('\n', start - 1) + 1;
    const candidate = storedText.slice(lineStart, lineStart + length);
    if (candidate.length === length && fingerprint(candidate) === digest) return candidate;
    if (lineStart === 0) return undefined;
    start = lineStart - 1;
  }
  return undefined;
}

/** Finds the stored message of each one sent from here, so the chat shows it as it was typed. */
export async function matchSentMessages(
  memento: vscode.Memento,
  threadId: string,
  stored: readonly StoredUserMessage[],
): Promise<void> {
  await inProgress.get(memento)?.catch(() => undefined);
  const unmatched = readStore(memento)[threadId]?.unmatched ?? [];
  if (unmatched.length === 0) return;
  const userMessages = [...stored]
    .reverse()
    .filter((message) => message.role.toLowerCase() === 'user' && message.text.trim() !== '');
  const claimed = new Set<StoredUserMessage>();
  const matched = new Set<string>();
  for (const sent of [...unmatched].reverse()) {
    const candidates = userMessages.filter(
      (message) =>
        !claimed.has(message) && (message.turnId === undefined || message.turnId === sent.turnId),
    );
    const message =
      candidates.find(({ text }) =>
        messageTextInputs(sent.typed, sent.added).every((piece) => text.includes(piece.text)),
      ) ?? (sent.typed.trimStart().startsWith('/') ? candidates[0] : undefined);
    if (message === undefined) continue;
    claimed.add(message);
    matched.add(JSON.stringify(sent));
    const context = sent.context.map(({ excerpt, ...entry }) => {
      const text = excerpt === undefined ? undefined : excerptIn(message.text, excerpt);
      return { ...entry, ...(text === undefined ? {} : { text }) };
    });
    await rememberTypedText(
      memento,
      threadId,
      message.text,
      sent.typed,
      context,
      sent.added ?? [sent.typed],
    );
  }
  if (matched.size === 0) return;
  await updateStore(memento, (store) => {
    const thread = store[threadId];
    if (thread === undefined) return false;
    const left = (thread.unmatched ?? []).filter((sent) => !matched.has(JSON.stringify(sent)));
    if (left.length > 0) thread.unmatched = left;
    else delete thread.unmatched;
    return true;
  });
}

/**
 * A copy of a chat holds the same messages. What it does not hold is never shown: an entry is read
 * only beside the stored text it was made for.
 */
export async function copyTypedMessages(
  memento: vscode.Memento,
  fromThreadId: string,
  toThreadId: string,
): Promise<void> {
  await updateStore(memento, (store) => {
    const from = store[fromThreadId];
    if (from === undefined || fromThreadId === toThreadId) return false;
    store[toThreadId] = { ...structuredClone(from), touchedAt: Date.now() };
    return true;
  });
}
