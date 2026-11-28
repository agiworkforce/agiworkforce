/**
 * Text the model wrote before a tool step, such as "I'll check your calendar
 * and Gmail for November 23-29", is a status note about the work, not part of
 * the answer. ChatGPT and Claude show it above the steps and keep the answer
 * clean; this splits a reply at the text offsets recorded when each tool step
 * started.
 *
 * Conservative by design: a piece counts as a note only when it is a short
 * plain sentence or two. If any piece looks like answer content (a heading,
 * list, table, code, a paragraph break, or simply long), nothing is moved.
 */

const NOTE_MAX_CHARS = 400;
const BLOCK_SYNTAX = /(^|\n)\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>|```)/u;

export interface ToolStepSplit {
  readonly notes: readonly string[];
  readonly answer: string;
}

function isNote(piece: string): boolean {
  return (
    piece.length > 0 &&
    piece.length <= NOTE_MAX_CHARS &&
    !piece.includes('\n\n') &&
    !BLOCK_SYNTAX.test(piece)
  );
}

export function splitToolStepNotes(
  content: string,
  offsets: readonly number[] | undefined,
): ToolStepSplit {
  const unchanged: ToolStepSplit = { notes: [], answer: content };
  if (!offsets || offsets.length === 0) return unchanged;
  const cuts = [...new Set(offsets)]
    .filter((offset) => Number.isInteger(offset) && offset > 0 && offset <= content.length)
    .sort((a, b) => a - b);
  if (cuts.length === 0) return unchanged;

  const notes: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    const piece = content.slice(start, cut).trim();
    start = cut;
    if (piece.length === 0) continue;
    if (!isNote(piece)) return unchanged;
    notes.push(piece);
  }
  if (notes.length === 0) return unchanged;
  return { notes, answer: content.slice(start).replace(/^\s+/u, '') };
}
