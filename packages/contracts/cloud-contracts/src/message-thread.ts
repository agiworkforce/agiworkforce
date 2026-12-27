/**
 * Mirrors MAX_THREAD_WALK_DEPTH in the messages route's message-thread lib. A
 * parent pointer only ever names a row that already existed, so no cycle should
 * exist to find; the bound is here so a row corrupted by something outside these
 * paths costs one wrong transcript rather than a hung tab.
 */
const MAX_THREAD_WALK_DEPTH = 10_000;

/**
 * The least a surface's message shape has to say for these functions to resolve
 * a thread from it. Web, Desktop, Mobile and unified-chat each carry their own
 * richer message type; every one of them satisfies this, and every function
 * below is generic over it so a caller gets its own type back.
 *
 * `createdAt` is optional because unified-chat's shape leaves it so. A row
 * without one sorts ahead of every row that has one, and ties break by id, so
 * the order stays total either way. `role` and `metadata` are only read by
 * {@link readsInLine}.
 */
export interface ThreadedMessage {
  id: string;
  parentId?: string | null;
  createdAt?: string;
  role?: string;
  metadata?: unknown;
}

export interface SiblingGroup {
  ids: string[];
  index: number;
  total: number;
}

export interface VariantInfo {
  index: number;
  total: number;
  previousId: string | null;
  nextId: string | null;
}

export type VariantInfoByMessageId = Readonly<Record<string, VariantInfo>>;

export const EMPTY_VARIANT_INFO: VariantInfoByMessageId = Object.freeze({});

const UNDATED_ORDER_KEY = '';

function parentOf(message: ThreadedMessage): string | null {
  return message.parentId ?? null;
}

function orderKeyOf(message: ThreadedMessage): string {
  return message.createdAt ?? UNDATED_ORDER_KEY;
}

/**
 * The server orders a sibling group by `(created_at, id)`, see the pager order
 * in the messages route's message-thread lib. The client has to sort by the same
 * key or a variant would sit at a different position on either side of a reload.
 */
export function compareThreadOrder(left: ThreadedMessage, right: ThreadedMessage): number {
  const leftKey = orderKeyOf(left);
  const rightKey = orderKeyOf(right);
  if (leftKey !== rightKey) return leftKey < rightKey ? -1 : 1;
  if (left.id === right.id) return 0;
  return left.id < right.id ? -1 : 1;
}

function indexById<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
): Map<string, TMessage> {
  const byId = new Map<string, TMessage>();
  for (const row of rows) byId.set(row.id, row);
  return byId;
}

function newestChildByParent<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
): Map<string | null, TMessage> {
  const newest = new Map<string | null, TMessage>();
  for (const row of rows) {
    const key = parentOf(row);
    const current = newest.get(key);
    if (!current || compareThreadOrder(current, row) < 0) newest.set(key, row);
  }
  return newest;
}

/**
 * Walks from `id` to the end of its newest-child chain, which is the leaf the
 * pager's default selection implies at every step: the reader lands where they
 * would have got to by paging to this variant by hand.
 */
export function deepestDescendant(rows: readonly ThreadedMessage[], id: string): string {
  return lineEnd(newestChildByParent(rows), id);
}

function lineEnd(newest: ReadonlyMap<string | null, ThreadedMessage>, id: string): string {
  const seen = new Set<string>([id]);
  let current = id;
  for (let depth = 0; depth < MAX_THREAD_WALK_DEPTH; depth += 1) {
    const child = newest.get(current);
    if (!child || seen.has(child.id)) return current;
    seen.add(child.id);
    current = child.id;
  }
  return current;
}

/**
 * `id` and everything descended from it, which is what a subtree delete takes:
 * the variant plus the exchange that continued from it.
 *
 * The client mirror of `collectSubtree` in the messages route's thread lib, and
 * the same shape of answer, a set, so a row that somehow points back into its
 * own ancestry terminates the walk instead of growing it. A caller holding one
 * page of a long conversation gets the part of the subtree it can see, which is
 * exactly the part it renders.
 */
export function subtreeIds(rows: readonly ThreadedMessage[], id: string): string[] {
  if (!rows.some((row) => row.id === id)) return [];
  const childrenByParent = new Map<string | null, ThreadedMessage[]>();
  for (const row of rows) {
    const key = parentOf(row);
    const bucket = childrenByParent.get(key);
    if (bucket) bucket.push(row);
    else childrenByParent.set(key, [row]);
  }
  const doomed = new Set<string>([id]);
  const pending = [id];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) break;
    for (const child of childrenByParent.get(current) ?? []) {
      if (doomed.has(child.id)) continue;
      doomed.add(child.id);
      pending.push(child.id);
    }
  }
  return [...doomed];
}

/**
 * The leaf to activate when the reader pages onto `siblingId`: the end of that
 * variant's own tail, so switching a user message shows the whole exchange it
 * produced rather than the message alone.
 */
export function resolveLeafForSibling(rows: readonly ThreadedMessage[], siblingId: string): string {
  return deepestDescendant(rows, siblingId);
}

/**
 * Where the reader lands once `messageId` and everything under it is gone: the
 * end of the newest surviving sibling's own tail, or the branch point itself
 * when the deleted variant was the last one.
 *
 * The client mirror of `resolveSurvivingLeaf` in the messages route's thread
 * lib, for a surface deleting a variant with no server rows to ask, a temporary
 * conversation, or a local-only transcript. A caller that did make the request
 * applies the route's answer instead: it can see rows this one has not loaded.
 */
export function resolveSurvivingLeaf(
  rows: readonly ThreadedMessage[],
  messageId: string,
): string | null {
  const message = rows.find((row) => row.id === messageId);
  if (!message) return null;
  const parentId = parentOf(message);
  const siblings = rows
    .filter((row) => parentOf(row) === parentId && row.id !== messageId)
    .sort(compareThreadOrder);
  const newest = siblings[siblings.length - 1];
  return newest ? deepestDescendant(rows, newest.id) : parentId;
}

/**
 * The path a conversation with no recorded leaf still has: the newest root, then
 * the newest child at each step. Used when the recorded leaf names a row this
 * client cannot see, so a stale pointer costs the reader the selection they made
 * rather than the whole transcript.
 */
function deepestLatestChain<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
): TMessage[] {
  if (rows.length === 0) return [];
  const newest = newestChildByParent(rows);
  const root = newest.get(null);
  // Every row claiming a parent leaves no root to descend from, which is not a
  // shape these paths can produce. Showing the bucket in order is still a
  // transcript; showing nothing is the outcome this fallback exists to prevent.
  if (!root) return [...rows].sort(compareThreadOrder);
  const chain: TMessage[] = [root];
  const seen = new Set<string>([root.id]);
  for (let depth = 0; depth < MAX_THREAD_WALK_DEPTH; depth += 1) {
    const tail = chain[chain.length - 1];
    const next = tail ? newest.get(tail.id) : undefined;
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    chain.push(next);
  }
  return chain;
}

/**
 * The transcript the reader is looking at: the ancestors of the active leaf,
 * root first.
 *
 * A null leaf means the conversation has never branched, and the answer is the
 * whole bucket **by identity**, every legacy conversation keeps the array it
 * already had, so no memo downstream sees a change that did not happen.
 *
 * Every other exit is defensive. An unknown parent ends the walk (the row is
 * read as a root), a cycle ends it at the repeat, and a leaf this client cannot
 * resolve falls back to the newest chain: a pointer written by another device,
 * or left behind by a delete, must never blank a transcript.
 */
export function resolveVisibleThread<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
  activeLeafId: string | null | undefined,
): TMessage[] {
  if (!activeLeafId) return rows as TMessage[];
  const byId = indexById(rows);
  const leaf = byId.get(activeLeafId);
  if (!leaf) return deepestLatestChain(rows);

  const path: TMessage[] = [];
  const seen = new Set<string>();
  let current: TMessage | undefined = leaf;
  while (current && !seen.has(current.id) && path.length < MAX_THREAD_WALK_DEPTH) {
    seen.add(current.id);
    path.push(current);
    const parentId = parentOf(current);
    current = parentId === null ? undefined : byId.get(parentId);
  }
  path.reverse();
  return path;
}

/**
 * The variants `message` sits among: every row sharing its parent, in pager
 * order. A conversation that has never branched puts every row in the same
 * null-parent group, so callers gate this on a conversation that has a leaf.
 */
export function siblingGroup(
  rows: readonly ThreadedMessage[],
  message: ThreadedMessage,
): SiblingGroup {
  const parentId = parentOf(message);
  const siblings = rows.filter((row) => parentOf(row) === parentId).sort(compareThreadOrder);
  const ids = siblings.map((row) => row.id);
  return { ids, index: ids.indexOf(message.id), total: ids.length };
}

/**
 * Pager state for each message on the visible path. Off-path rows are excluded
 * because nothing renders them, and a conversation with no branch anywhere gets
 * the shared empty map, that stable identity is what keeps every row's memo
 * comparator passing while a response streams.
 */
export function variantInfoByMessage(
  rows: readonly ThreadedMessage[],
  activeLeafId: string | null | undefined,
): VariantInfoByMessageId {
  if (!activeLeafId || rows.length === 0) return EMPTY_VARIANT_INFO;
  const visible = resolveVisibleThread(rows, activeLeafId);
  let info: Record<string, VariantInfo> | null = null;
  for (const message of visible) {
    const group = siblingGroup(rows, message);
    if (group.total <= 1 || group.index < 0) continue;
    info ??= {};
    info[message.id] = {
      index: group.index,
      total: group.total,
      previousId: group.index > 0 ? (group.ids[group.index - 1] ?? null) : null,
      nextId: group.index < group.total - 1 ? (group.ids[group.index + 1] ?? null) : null,
    };
  }
  return info ? Object.freeze(info) : EMPTY_VARIANT_INFO;
}

/**
 * Whether two pager maps say the same thing. A streamed token rewrites the row
 * array every frame without touching the tree, so the recomputed map is almost
 * always value-equal to the last one; holding the old identity when it is keeps
 * a transcript's row memos from re-rendering per frame.
 */
export function sameVariantInfoMap(
  left: VariantInfoByMessageId,
  right: VariantInfoByMessageId,
): boolean {
  if (left === right) return true;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => {
    const a = left[key];
    const b = right[key];
    if (!a || !b) return false;
    return (
      a.index === b.index &&
      a.total === b.total &&
      a.previousId === b.previousId &&
      a.nextId === b.nextId
    );
  });
}

/**
 * Whether a conversation has never been given a tree: no leaf is recorded and no
 * row names a parent. The first version of an edited opening message and its
 * replacement are both parentless on purpose, so neither half answers alone.
 */
export function isUnbranchedThread(
  rows: readonly ThreadedMessage[],
  activeLeafId: string | null | undefined,
): boolean {
  return !activeLeafId && rows.every((row) => parentOf(row) === null);
}

/** Written on the question and the answer of a chat that was started through Siri. */
export const SIRI_MESSAGE_SOURCE = 'siri';

function startedThroughSiri(row: ThreadedMessage): boolean {
  const { metadata } = row;
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    (metadata as Record<string, unknown>)['source'] === SIRI_MESSAGE_SOURCE
  );
}

/**
 * Whether the rows are turns one after another even though some of them may name
 * a parent. A chat started through Siri, or one whose tree lost its end, was
 * continued by clients that named no parent, so its later turns are parentless
 * rows and not versions of the first message. An answer is never a version of a
 * question, and that is what tells them apart; a Siri follow-up still waiting for
 * its answer is told by where the chat came from.
 *
 * The client mirror of the server's `conversationReadsInLine`.
 */
export function readsInLine(
  rows: readonly ThreadedMessage[],
  activeLeafId: string | null | undefined,
): boolean {
  if (activeLeafId) return false;
  const parents = new Set(rows.map(parentOf).filter((id) => id !== null));
  if (parents.size === 0) return true;
  const roots = rows.filter((row) => parentOf(row) === null);
  if (roots.length < 2) return false;
  if (roots.some((row) => row.role === 'assistant')) return true;
  return (
    roots.some(startedThroughSiri) &&
    roots.every((row) => startedThroughSiri(row) || !parents.has(row.id))
  );
}

/**
 * Gives a conversation whose turns stand one after another the parent pointers its
 * history implies, so the row about to be added has something to branch from.
 *
 * The client mirror of the server's `stampLinearParents`, down to the ordering key
 * and the precondition: every row without a parent here is hung from the end of the
 * line the one before it begins, and only while {@link readsInLine}. On a tree
 * the rows come back by identity, because chaining a parentless version onto
 * whichever row precedes it would put the version it replaced back into the
 * transcript and the prompt.
 */
export function stampLinearParents<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
  activeLeafId: string | null | undefined,
): TMessage[] {
  if (rows.length < 2 || !readsInLine(rows, activeLeafId)) return rows as TMessage[];
  return chainRoots(rows);
}

/** Hangs every row without a parent here from the end of the line the one before it begins. */
function chainRoots<TMessage extends ThreadedMessage>(rows: readonly TMessage[]): TMessage[] {
  const byId = indexById(rows);
  const roots = rows.filter((row) => !byId.has(parentOf(row) ?? '')).sort(compareThreadOrder);
  const newest = newestChildByParent(rows);
  const previousOf = new Map(
    roots.slice(1).map((row, index) => [row.id, lineEnd(newest, roots[index]!.id)]),
  );
  return rows.map((row) => {
    const parentId = previousOf.get(row.id);
    return parentId ? { ...row, parentId } : row;
  });
}

/**
 * The row a write that names no parent continues from: the reader's leaf, the last
 * turn of a chat whose turns stand in a line, or the end of a tree's newest
 * version. The client mirror of the server's `resolveThreadEnd`.
 */
export function threadEnd(
  rows: readonly ThreadedMessage[],
  activeLeafId: string | null | undefined,
): string | null {
  if (activeLeafId) return activeLeafId;
  const chain = deepestLatestChain(stampLinearParents(rows, null));
  return chain[chain.length - 1]?.id ?? null;
}

/**
 * What is `left` of a chat that read in a line although some rows of it name a parent,
 * with the parents and the end that keep it one. Null for any other chat, which a
 * removal leaves as it is.
 *
 * A parentless answer can be the only sign that the turns stand in a line. Once it is
 * gone they would read as versions of the first message, all but the last behind its
 * arrows. The client mirror of the server's `lineNeedsRecording` and `recordLine`.
 */
export function lineAfterRemoval<TMessage extends ThreadedMessage>(
  before: readonly TMessage[],
  activeLeafId: string | null | undefined,
  left: readonly TMessage[],
): { rows: TMessage[]; activeLeafId: string | null } | null {
  if (isUnbranchedThread(before, activeLeafId) || !readsInLine(before, activeLeafId)) return null;
  const rows = chainRoots(left);
  const chain = deepestLatestChain(rows);
  return { rows, activeLeafId: chain[chain.length - 1]?.id ?? null };
}

/**
 * Adds rows written after what the reader sees, a question and the answer it
 * asked for, and says where the reader ends up.
 *
 * The client mirror of the server's `resolveParentId` for a write that names no
 * parent: a chat with versions continues from {@link threadEnd}, and the last added
 * row becomes the end of the path. Left out of the tree they would be saved and yet
 * shown to nobody. A chat that has never branched keeps naming no parents.
 */
export function appendToThread<TMessage extends ThreadedMessage>(
  rows: readonly TMessage[],
  activeLeafId: string | null | undefined,
  added: readonly TMessage[],
): { rows: TMessage[]; activeLeafId: string | null } {
  const leafId = activeLeafId ?? null;
  if (added.length === 0 || isUnbranchedThread(rows, leafId)) {
    return { rows: [...rows, ...added], activeLeafId: leafId };
  }
  let end = threadEnd(rows, leafId);
  const placed = added.map((row) => {
    const parentId = end;
    end = row.id;
    return { ...row, parentId };
  });
  return { rows: [...stampLinearParents(rows, leafId), ...placed], activeLeafId: end };
}

/**
 * Set on a question whose last answer a person deleted, so every reader can tell
 * it from a question nobody ever answered. Asking the question again takes it back.
 */
export const ANSWER_DELETED_METADATA_KEY = 'answerDeleted';

export function isAnswerDeleted(message: { metadata?: unknown } | null | undefined): boolean {
  const metadata = message?.metadata;
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    (metadata as Record<string, unknown>)[ANSWER_DELETED_METADATA_KEY] === true
  );
}

/**
 * On a question, the run that was started to answer it. The server alone writes it, in the
 * transaction that admits the run, so any page can tell which question a running answer is for.
 */
export const ANSWERING_RUN_METADATA_KEY = 'answeringRunId';

export function answeringRunOf(message: { metadata?: unknown }): string | null {
  const { metadata } = message;
  if (typeof metadata !== 'object' || metadata === null) return null;
  const runId = (metadata as Record<string, unknown>)[ANSWERING_RUN_METADATA_KEY];
  return typeof runId === 'string' && runId ? runId : null;
}

/**
 * The question that has no answer left once `messageId` goes, or null when the
 * row is no answer, its question still has another one, or there is no question.
 *
 * The client mirror of `markAnswerDeleted` in the messages route's thread lib. In
 * a chat that has never branched a question is the row right before its answer.
 */
export function questionLeftUnanswered(
  rows: readonly (ThreadedMessage & { role: string })[],
  messageId: string,
  activeLeafId: string | null | undefined,
): string | null {
  const thread = stampLinearParents(rows, activeLeafId);
  const removed = thread.find((row) => row.id === messageId);
  const parentId = removed ? parentOf(removed) : null;
  if (removed?.role !== 'assistant' || parentId === null) return null;
  if (thread.find((row) => row.id === parentId)?.role !== 'user') return null;
  const stillAnswered = thread.some((row) => {
    const heldBy = parentOf(row);
    return (
      row.role === 'assistant' &&
      row.id !== messageId &&
      (heldBy === parentId || heldBy === messageId)
    );
  });
  return stillAnswered ? null : parentId;
}
