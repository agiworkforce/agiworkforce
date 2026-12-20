import 'server-only';

/**
 * The document content the file tool takes (markdown-like: headings, bullets,
 * numbered lists, pipe tables, bold and italic, rules) read into blocks that the
 * Word and PDF writers lay out the same way.
 */

export interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

export type DocumentBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; runs: InlineRun[] }
  | { kind: 'bullet'; runs: InlineRun[] }
  | { kind: 'numbered'; number: number; runs: InlineRun[] }
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'rule' }
  | { kind: 'space' };

const HEADING = /^(#{1,3})\s+(.+)$/;
const BULLET = /^[-*+]\s+(.+)$/;
const NUMBERED = /^(\d{1,4})[.)]\s+(.+)$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
// Bounded like the emphasis spans, so a long run of "[" is read in linear time.
const LINK = /\[([^\]]{1,300})]\([^\s)]{1,2048}\)/g;

function isTableRow(line: string): boolean {
  return line.startsWith('|') && line.endsWith('|') && line.length > 2;
}

function isTableDivider(line: string): boolean {
  return isTableRow(line) && /^\|[\s:|-]+\|$/.test(line);
}

/** Bold (`**`, `__`), italic (`*`, `_`) and code spans as runs; links keep their text. */
export function inlineRuns(source: string): InlineRun[] {
  const text = source.replace(LINK, '$1');
  const runs: InlineRun[] = [];
  // Spans are bounded so a long line of unmatched markers is read in linear time.
  const pattern =
    /(\*\*|__)(.{1,300}?)\1|(?<![\w*])([*_])(?!\s)(.{1,300}?)(?<!\s)\3(?![\w*])|`([^`]{1,300})`/g;
  let cursor = 0;
  const push = (value: string, bold: boolean, italic: boolean) => {
    if (!value) return;
    const last = runs[runs.length - 1];
    if (last && last.bold === bold && last.italic === italic) last.text += value;
    else runs.push({ text: value, bold, italic });
  };
  for (const match of text.matchAll(pattern)) {
    push(text.slice(cursor, match.index), false, false);
    if (match[2] !== undefined) push(match[2].replace(/[*_]/g, ''), true, false);
    else if (match[4] !== undefined) push(match[4], false, true);
    else push(match[5] ?? '', false, false);
    cursor = (match.index ?? 0) + match[0].length;
  }
  push(text.slice(cursor), false, false);
  return runs.length > 0 ? runs : [{ text: '', bold: false, italic: false }];
}

export function plainText(source: string): string {
  return inlineRuns(source)
    .map((run) => run.text)
    .join('')
    .trim();
}

function tableCells(line: string): string[] {
  return line
    .slice(1, -1)
    .split('|')
    .map((cell) => plainText(cell));
}

/**
 * Reads the content into blocks. A first heading that repeats the document
 * title is dropped, since the title is already written above the content.
 */
export function documentBlocks(title: string, content: string): DocumentBlock[] {
  const lines = content.split(/\r?\n/).map((line) => line.trim());
  const first = lines.findIndex((line) => line !== '');
  const leading = HEADING.exec(lines[first] ?? '');
  if (leading && plainText(leading[2] ?? '').toLowerCase() === title.trim().toLowerCase()) {
    lines.splice(0, first + 1);
  }
  const blocks: DocumentBlock[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (!line) {
      if (blocks.length > 0 && blocks[blocks.length - 1]?.kind !== 'space') {
        blocks.push({ kind: 'space' });
      }
      continue;
    }
    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (index < lines.length && isTableRow(lines[index] ?? '')) {
        const row = lines[index] ?? '';
        if (!isTableDivider(row)) rows.push(tableCells(row));
        index += 1;
      }
      index -= 1;
      if (rows.length > 0) blocks.push({ kind: 'table', header: rows[0]!, rows: rows.slice(1) });
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: 'rule' });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        kind: 'heading',
        level: (heading[1]?.length ?? 1) as 1 | 2 | 3,
        text: plainText(heading[2] ?? ''),
      });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      blocks.push({ kind: 'bullet', runs: inlineRuns(bullet[1] ?? '') });
      continue;
    }
    const numbered = NUMBERED.exec(line);
    if (numbered) {
      blocks.push({
        kind: 'numbered',
        number: Number(numbered[1]),
        runs: inlineRuns(numbered[2] ?? ''),
      });
      continue;
    }
    blocks.push({ kind: 'paragraph', runs: inlineRuns(line) });
  }
  while (blocks[blocks.length - 1]?.kind === 'space') blocks.pop();
  return blocks;
}

const NUMERIC_CELL = /^[-+(]?\s*[$€£₹¥]?\s*[-+]?\d[\d,]*(?:\.\d+)?\s*%?\)?$/;

/** A cell that reads as an amount, count or percentage, which tables align right. */
export function isNumericCell(text: string): boolean {
  return NUMERIC_CELL.test(text.trim());
}

/** Columns whose body cells are all numbers (empty cells aside), at least one present. */
export function numericColumns(header: string[], rows: string[][]): boolean[] {
  return header.map((_, column) => {
    const cells = rows.map((row) => (row[column] ?? '').trim()).filter(Boolean);
    return cells.length > 0 && cells.every(isNumericCell);
  });
}

const TOTAL_ROW =
  /^(?:sub-?total|total|grand total|total due|amount due|balance(?: due)?|net(?: total)?|sum)\b/i;

/** A summary row such as Subtotal or Total due, set apart from the rows above it. */
export function isTotalRow(row: string[]): boolean {
  const label = row.find((cell) => cell.trim() !== '') ?? '';
  return TOTAL_ROW.test(label.trim());
}
