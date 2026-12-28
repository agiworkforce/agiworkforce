import {
  ANSWER_DELETED_METADATA_KEY,
  ANSWERING_RUN_METADATA_KEY,
} from '@agiworkforce/cloud-contracts';
import { EMPTY_KEPT_ASSISTANT_CONTENT } from '@/lib/chat-kept-messages';
import type { Message } from '@shared/stores/web-chat-store';
import { readsInLine, stampLinearParents } from './messageThread';
import { textFingerprint } from './text-fingerprint';
import { settleUnsentQuestion } from './unsent-questions';

/**
 * What this tab knows the server holds: the ids it saved or read, each with a
 * fingerprint of the copy last read, or null for a copy saved but not yet read
 * back. A row that is not here may exist in this tab alone.
 */
const savedCopies = new Map<string, string | null>();

function copyOf(row: Message): string {
  return textFingerprint(JSON.stringify([row.content, row.metadata ?? null]));
}

/** Rows the server holds, whether or not this tab knows what its copy says. */
const heldByServer = new Set<string>();

/** Rows this tab wrote that the server has not been seen to hold. */
const unsentRows = new Set<string>();

export function noteMessageUnsent(messageId: string): void {
  if (!heldByServer.has(messageId)) unsentRows.add(messageId);
}

export function isMessageUnsent(messageId: string): boolean {
  return unsentRows.has(messageId);
}

export function noteMessageHeld(messageId: string): void {
  heldByServer.add(messageId);
  unsentRows.delete(messageId);
  settleUnsentQuestion(messageId);
}

export function isMessageHeld(messageId: string): boolean {
  return heldByServer.has(messageId);
}

/** A save of this row is on its way, so what the server has is behind this tab. */
export function noteMessageSaving(messageId: string): void {
  savedCopies.delete(messageId);
}

export function noteMessageSaved(messageId: string): void {
  savedCopies.set(messageId, null);
  noteMessageHeld(messageId);
}

export function noteServerRows(rows: readonly Message[]): void {
  for (const row of rows) {
    savedCopies.set(row.id, copyOf(row));
    noteMessageHeld(row.id);
  }
}

export function __resetSavedCopiesForTests(): void {
  savedCopies.clear();
  heldByServer.clear();
  unsentRows.clear();
}

/** What was on screen and known to be saved when a read of the chat was sent. */
export interface TranscriptBeforeRead {
  ids: ReadonlySet<string>;
  saved: ReadonlyMap<string, string | null>;
}

export function transcriptBeforeRead(rows: readonly Message[]): TranscriptBeforeRead {
  return {
    ids: new Set(rows.map((row) => row.id)),
    saved: new Map(
      rows.flatMap((row) => {
        const copy = savedCopies.get(row.id);
        return copy === undefined ? [] : [[row.id, copy] as const];
      }),
    ),
  };
}

function answerText(row: Message): string {
  return row.content.replaceAll(EMPTY_KEPT_ASSISTANT_CONTENT, '').trim();
}

function showsSameAnswer(left: Message, right: Message): boolean {
  return (
    answerText(left) === answerText(right) &&
    left.metadata?.imageUrl === right.metadata?.imageUrl &&
    left.metadata?.videoUrl === right.metadata?.videoUrl
  );
}

/** The nearest row the server holds, from this one up. A row that is only on this page is passed over. */
export function nearestHeldRow(rows: readonly Message[], id: string | null): string | null {
  const parents = new Map(rows.map((row) => [row.id, row.parentId ?? null]));
  const seen = new Set<string>();
  let held = id;
  while (held !== null && isMessageUnsent(held) && !seen.has(held)) {
    seen.add(held);
    held = parents.get(held) ?? null;
  }
  return held;
}

/**
 * A council writes its answer on the server, into a row this tab already holds, so
 * the server's copy is the newer one once that council has ended.
 */
function councilAnswerLanded(kept: Message, loaded: Message): boolean {
  const council = loaded.metadata?.council;
  if (!council || council.status === 'running' || council.status === 'paused') return false;
  return kept.metadata?.council?.endedAt !== council.endedAt || kept.content !== loaded.content;
}

function withParent(row: Message, parentId: string | null): Message {
  return (row.parentId ?? null) === parentId ? row : { ...row, parentId };
}

/** What the server writes on a question by itself, whoever asked it. */
const SERVER_MARKS_ON_QUESTION = [ANSWERING_RUN_METADATA_KEY, ANSWER_DELETED_METADATA_KEY] as const;

/**
 * This tab's copy of a question with what the server has noted on it since: the run another tab
 * started to answer it again, or that its answer was deleted there.
 */
function withServerMarks(kept: Message, loaded: Message): Message {
  if (kept.role !== 'user') return kept;
  const news = SERVER_MARKS_ON_QUESTION.filter(
    (key) => loaded.metadata?.[key] && loaded.metadata[key] !== kept.metadata?.[key],
  );
  if (news.length === 0) return kept;
  const marks = Object.fromEntries(news.map((key) => [key, loaded.metadata?.[key]]));
  return { ...kept, metadata: { ...kept.metadata, ...marks } };
}

/**
 * A reply this page only followed after a reload has no research, sources or plan of its own, so
 * the server's finished copy takes its place. The page's own save can land before the server's and
 * says nothing of the research; until the server has it, the followed reply stays.
 */
function withSavedReply(followed: Message, saved: Message): Message {
  if (followed.metadata?.research && !saved.metadata?.research) {
    return withParent(followed, saved.parentId ?? null);
  }
  const { error: _failedHere, followedAfterReload: _followed, ...rest } = followed;
  return {
    ...rest,
    ...saved,
    content: saved.content.length >= followed.content.length ? saved.content : followed.content,
    metadata: { ...followed.metadata, ...saved.metadata },
  };
}

/**
 * The row to show where this tab and the server both have one. This tab's copy
 * holds what a read cannot return, so it stays until the server's copy is seen to
 * have changed somewhere else, and always while it is being written here.
 */
function currentRow(kept: Message, loaded: Message, before: TranscriptBeforeRead): Message {
  if (councilAnswerLanded(kept, loaded)) return loaded;
  if (kept.followedAfterReload && !kept.isStreaming) return withSavedReply(kept, loaded);
  const copy = before.saved.get(kept.id);
  const planCancelledElsewhere =
    loaded.metadata?.researchPlanCancelled === true &&
    kept.metadata?.research?.phase === 'awaiting_approval';
  const changedElsewhere =
    !kept.isStreaming &&
    (planCancelledElsewhere ||
      (typeof copy === 'string'
        ? copy !== copyOf(loaded)
        : copy === null && !showsSameAnswer(kept, loaded)));
  if (!changedElsewhere) return withParent(withServerMarks(kept, loaded), loaded.parentId ?? null);
  const { error: _failedHere, ...rest } = kept;
  return { ...rest, ...loaded };
}

/** Puts the rows only this tab has back where they stood among the ones the server returned. */
function withUnsentRows(
  current: readonly Message[],
  cached: readonly Message[],
  unsent: readonly Message[],
): Message[] {
  const unsentIds = new Set(unsent.map((row) => row.id));
  const currentIds = new Set(current.map((row) => row.id));
  const lastSaved = cached.findLastIndex((row) => currentIds.has(row.id));
  const followers = new Map<string | null, Message[]>();
  let anchor: string | null = null;
  for (const row of cached.slice(0, lastSaved + 1)) {
    if (currentIds.has(row.id)) anchor = row.id;
    else if (unsentIds.has(row.id)) {
      followers.set(anchor, [...(followers.get(anchor) ?? []), row]);
    }
  }
  return [
    ...(followers.get(null) ?? []),
    ...current.flatMap((row) => [row, ...(followers.get(row.id) ?? [])]),
    ...cached.slice(lastSaved + 1).filter((row) => unsentIds.has(row.id)),
  ];
}

/**
 * A cached chat after the server was read again: rows added, edited or deleted in
 * another tab or on another device are taken, and rows that exist only here, not
 * sent, not saved or still being written, stay. Null when nothing changed.
 *
 * The reader keeps the version they are on while it exists. New rows bring the
 * server's leaf, which is the one that points at them, unless this tab still has
 * a turn of its own to finish.
 */
export function reconcileCachedTranscript(input: {
  before: TranscriptBeforeRead;
  cached: readonly Message[];
  cachedLeafId: string | null;
  loaded: readonly Message[];
  serverLeafId: string | null;
  /** Rows a send without an answer was to replace; they go when the server did replace them. */
  replacedIds?: readonly string[];
}): { rows: Message[]; leafId: string | null } | null {
  const { before, cached, cachedLeafId, serverLeafId, replacedIds = [] } = input;
  // This tab can stand on a turn of a chat the server still reads in a line, and
  // its path back needs the parents that reading implies.
  const loaded =
    cachedLeafId === null ? input.loaded : stampLinearParents(input.loaded, serverLeafId);
  const cachedById = new Map(cached.map((row) => [row.id, row]));
  const loadedIds = new Set(loaded.map((row) => row.id));
  const current = loaded.flatMap((row) => {
    const kept = cachedById.get(row.id);
    if (kept) return [currentRow(kept, row, before)];
    // Deleted here while the read was under way.
    return before.ids.has(row.id) ? [] : [row];
  });
  const addedElsewhere = current.some((row) => !cachedById.has(row.id));
  const unsent = cached.filter(
    (row) =>
      !loadedIds.has(row.id) &&
      (row.isStreaming || !before.saved.has(row.id)) &&
      !(addedElsewhere && replacedIds.includes(row.id)),
  );

  const threaded = cachedLeafId !== null || !readsInLine(current, serverLeafId);
  let rows = withUnsentRows(current, cached, unsent);
  if (threaded && unsent.length > 0) {
    const place = new Map(
      stampLinearParents(cached, cachedLeafId).map((row) => [row.id, row.parentId ?? null]),
    );
    const present = new Set(rows.map((row) => row.id));
    const unsentIds = new Set(unsent.map((row) => row.id));
    rows = rows.map((row) => {
      if (!unsentIds.has(row.id)) return row;
      let parentId = place.get(row.id) ?? null;
      while (parentId !== null && !present.has(parentId)) parentId = place.get(parentId) ?? null;
      return withParent(row, parentId);
    });
  }

  const keepsReader = cachedLeafId !== null && rows.some((row) => row.id === cachedLeafId);
  const lastUnsent = unsent.at(-1);
  let leafId = serverLeafId;
  if (!threaded) leafId = null;
  else if (keepsReader && (lastUnsent || !addedElsewhere)) leafId = cachedLeafId;
  else if (lastUnsent) leafId = lastUnsent.id;

  const unchanged =
    leafId === cachedLeafId &&
    rows.length === cached.length &&
    rows.every((row, index) => row === cached[index]);
  return unchanged ? null : { rows, leafId };
}
