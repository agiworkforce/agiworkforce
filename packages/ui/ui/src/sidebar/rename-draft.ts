/**
 * The first press of a double-click already opens the chat, and a surface may answer that with a
 * page of its own, which builds this list anew while the person types. The name being written is
 * kept here for that moment, so the new row goes on with it.
 */
const CARRY_MS = 10_000;

let draft: { sessionId: string; value: string; heldBy: object | null; leftAt: number } | null =
  null;

export function keepRenameDraft(sessionId: string, value: string, row: object): void {
  draft = { sessionId, value, heldBy: row, leftAt: 0 };
}

export function carriedRenameDraft(sessionId: string): string | null {
  if (draft?.sessionId !== sessionId) return null;
  return draft.heldBy !== null || Date.now() - draft.leftAt < CARRY_MS ? draft.value : null;
}

/** The row is taken off the page with the name still being written. */
export function leaveRenameDraft(row: object): void {
  if (draft?.heldBy === row) draft = { ...draft, heldBy: null, leftAt: Date.now() };
}

export function dropRenameDraft(sessionId: string): void {
  if (draft?.sessionId === sessionId) draft = null;
}
