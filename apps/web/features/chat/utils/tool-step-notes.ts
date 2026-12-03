/**
 * Text the model wrote before a tool step, such as "I'll check your calendar
 * and Gmail for November 23-29", is a status note about the work, not part of
 * the answer. ChatGPT and Claude show it above the steps and keep the answer
 * clean; this splits a reply at the text offsets recorded when each tool step
 * started.
 *
 * Every piece before the last cut was written before a step started, so it
 * belongs to the steps; one piece can hold several short paragraphs when a
 * step between them recorded no offset. Conservative by design: each
 * paragraph counts as a note only when it is a short plain sentence or two.
 * If any looks like answer content (a heading, list, table, code, or simply
 * long), nothing is moved.
 */

const NOTE_MAX_CHARS = 400;
const BLOCK_SYNTAX = /(^|\n)\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>|```)/u;
const PARAGRAPH_BREAK = /\n\s*\n/u;

export interface ToolStepSplit {
  readonly notes: readonly string[];
  readonly answer: string;
}

function isNote(paragraph: string): boolean {
  return (
    paragraph.length > 0 && paragraph.length <= NOTE_MAX_CHARS && !BLOCK_SYNTAX.test(paragraph)
  );
}

export function splitToolStepNotes(
  content: string,
  ...offsetLists: ReadonlyArray<readonly number[] | undefined>
): ToolStepSplit {
  const unchanged: ToolStepSplit = { notes: [], answer: content };
  const offsets = offsetLists.flatMap((list) => list ?? []);
  if (offsets.length === 0) return unchanged;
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
    const paragraphs = piece
      .split(PARAGRAPH_BREAK)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
    if (!paragraphs.every(isNote)) return unchanged;
    notes.push(...paragraphs);
  }
  if (notes.length === 0) return unchanged;
  return { notes, answer: content.slice(start).replace(/^\s+/u, '') };
}
