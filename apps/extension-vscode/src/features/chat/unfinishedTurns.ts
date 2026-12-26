import { createHash } from 'node:crypto';
import type * as vscode from 'vscode';

const UNFINISHED_TURNS_KEY = 'agiWorkforce.unfinishedTurns';
const MAX_THREADS = 50;

export interface UnfinishedTurn {
  message: string;
  code?: string | undefined;
}

interface StoredUnfinishedTurn extends UnfinishedTurn {
  prompts: string;
  at: number;
}

type StoredMessages = ReadonlyArray<{ role: string; text: string }>;

/**
 * What the person has sent so far. Another client can go on in the same chat, so
 * a record holds only while the chat still has exactly these messages.
 */
function promptsFingerprint(messages: StoredMessages): string {
  const prompts = messages
    .filter((message) => message.role.toLowerCase() === 'user' && message.text.trim() !== '')
    .map((message) => message.text);
  return createHash('sha256').update(JSON.stringify(prompts)).digest('base64url');
}

function readStore(memento: vscode.Memento): Record<string, StoredUnfinishedTurn> {
  return memento.get<Record<string, StoredUnfinishedTurn>>(UNFINISHED_TURNS_KEY) ?? {};
}

/** The runtime does not store why a turn ended early, so the editor keeps it with the workspace. */
export async function rememberUnfinishedTurn(
  memento: vscode.Memento,
  threadId: string,
  turn: UnfinishedTurn,
  messages: StoredMessages,
): Promise<void> {
  const record: StoredUnfinishedTurn = {
    message: turn.message,
    ...(turn.code === undefined ? {} : { code: turn.code }),
    prompts: promptsFingerprint(messages),
    at: Date.now(),
  };
  const newestFirst = Object.entries({ ...readStore(memento), [threadId]: record }).sort(
    ([, a], [, b]) => b.at - a.at,
  );
  await memento.update(UNFINISHED_TURNS_KEY, Object.fromEntries(newestFirst.slice(0, MAX_THREADS)));
}

export function unfinishedTurnFor(
  memento: vscode.Memento,
  threadId: string,
  messages: StoredMessages,
): UnfinishedTurn | undefined {
  const record = readStore(memento)[threadId];
  return record?.prompts === promptsFingerprint(messages)
    ? { message: record.message, code: record.code }
    : undefined;
}
