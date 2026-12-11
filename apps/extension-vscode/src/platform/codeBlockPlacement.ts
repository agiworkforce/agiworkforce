/**
 * Where a code block from the chat belongs when the person applies it with a
 * selection in the editor. A suggestion is often one method or one block of a
 * larger selection; replacing the selection with it would delete the rest.
 */
export type CodeBlockPlacement =
  | { kind: 'replace-selection' }
  | {
      kind: 'replace-lines';
      /** First and last selected line (inclusive, relative to the first selected line). */
      startLine: number;
      endLine: number;
      newText: string;
    }
  | { kind: 'insert' };

const COMMENT_LINE = /^\s*(?:\/\/|#|\/\*|\*|--)/u;
const STRING_LITERAL = /(["'`])(?:\\.|(?!\1).)*\1/gu;

function indentOf(line: string): string {
  return /^[ \t]*/u.exec(line)?.[0] ?? '';
}

function signatureOf(line: string): string {
  const trimmed = line.trim().replace(/\s+/gu, ' ');
  const beforeBrace = trimmed.split('{')[0]?.trim() ?? '';
  return beforeBrace === '' ? trimmed : beforeBrace;
}

function braceDelta(line: string): { opens: number; closes: number } {
  const code = line.replace(STRING_LITERAL, '""').replace(/\/\/.*$/u, '');
  return {
    opens: (code.match(/\{/gu) ?? []).length,
    closes: (code.match(/\}/gu) ?? []).length,
  };
}

/** The last line of the block that starts on `start`, by braces or, for `:` headers, indentation. */
function blockEnd(lines: readonly string[], start: number): number {
  let depth = 0;
  let opened = false;
  for (let index = start; index < lines.length; index++) {
    const { opens, closes } = braceDelta(lines[index] ?? '');
    depth += opens - closes;
    opened = opened || opens > 0;
    if (opened && depth <= 0) return index;
    // A block that has not opened within a few lines is not a braced block.
    if (!opened && index - start >= 3) break;
  }
  if (!opened && (lines[start] ?? '').trimEnd().endsWith(':')) {
    const base = indentOf(lines[start] ?? '').length;
    let end = start;
    for (let index = start + 1; index < lines.length; index++) {
      const line = lines[index] ?? '';
      if (line.trim() === '') continue;
      if (indentOf(line).length <= base) break;
      end = index;
    }
    return end;
  }
  return start;
}

function reindent(snippetLines: readonly string[], indent: string): string {
  const filled = snippetLines.filter((line) => line.trim() !== '');
  const common = filled.reduce<number>(
    (least, line) => Math.min(least, indentOf(line).length),
    Number.POSITIVE_INFINITY,
  );
  const strip = Number.isFinite(common) ? common : 0;
  return snippetLines
    .map((line) => (line.trim() === '' ? '' : `${indent}${line.slice(strip)}`))
    .join('\n');
}

/**
 * `selectedLines` are the whole lines the selection touches. A block that
 * names a declaration already in the selection replaces just that declaration;
 * a block under a third of a whole-file selection that names nothing in it is
 * an insertion; anything else is the select-then-replace the person asked for.
 */
export function placeCodeBlock(
  selectedLines: readonly string[],
  snippet: string,
  /** The selection is the whole file, so a block that fits nowhere is not a rewrite of it. */
  wholeDocument = false,
): CodeBlockPlacement {
  const snippetLines = snippet.replace(/\s+$/u, '').split('\n');
  if (selectedLines.length < 2) return { kind: 'replace-selection' };

  const header = snippetLines.find((line) => line.trim() !== '' && !COMMENT_LINE.test(line));
  const signature = header === undefined ? '' : signatureOf(header);
  if (signature.length >= 4) {
    const matches = selectedLines.flatMap((line, index) =>
      signatureOf(line) === signature && !COMMENT_LINE.test(line) ? [index] : [],
    );
    const start = matches.length === 1 ? (matches[0] ?? 0) : -1;
    if (start >= 0) {
      const end = blockEnd(selectedLines, start);
      const wholeSelection =
        selectedLines.slice(0, start).every((line) => line.trim() === '') &&
        selectedLines.slice(end + 1).every((line) => line.trim() === '');
      if (wholeSelection) return { kind: 'replace-selection' };
      return {
        kind: 'replace-lines',
        startLine: start,
        endLine: end,
        newText: reindent(snippetLines, indentOf(selectedLines[start] ?? '')),
      };
    }
  }
  return wholeDocument && snippetLines.length * 3 <= selectedLines.length
    ? { kind: 'insert' }
    : { kind: 'replace-selection' };
}
