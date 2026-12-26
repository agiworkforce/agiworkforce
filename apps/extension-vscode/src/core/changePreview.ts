import { diffLineBlocks, diffStat, type DiffBlock } from '@agiworkforce/utils';
import * as path from 'node:path';

export type ChangePreviewRow =
  | {
      kind: 'same' | 'added' | 'removed';
      text: string;
      line?: number;
      /** Where the characters that differ from the line this one replaces start and end. */
      mark?: [start: number, end: number];
    }
  | { kind: 'gap'; count?: number }
  /** Changed lines of one run that are left out here, always said and never silent. */
  | { kind: 'more'; what: 'added' | 'removed'; count: number };

/** One file's change as the panel draws it: plain rows, already bounded. */
export interface ChangePreview {
  path: string;
  name: string;
  folder: string;
  status: 'created' | 'edited' | 'deleted';
  added: number;
  removed: number;
  rows: ChangePreviewRow[];
  hiddenRows: number;
}

export interface FileTextChange {
  path: string;
  /** The whole file now, or null when there is none yet. */
  oldText: string | null;
  newText: string;
}

const CONTEXT_LINES = 2;
const MAX_FILES = 20;
const MAX_ROWS_PER_FILE = 400;
/** A longer run of changes shows this many of its removed and of its added lines. */
const MAX_LINES_PER_SIDE = 120;
const MAX_CONTEXT_CHARS = 400;
const MAX_CHANGED_CHARS = 4_000;
const NO_FILE = '/dev/null';

/** Characters that change the order or hide the presence of text would let a line read as another. */
const DECEPTIVE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Text whose hidden and order-changing characters are spelled out, safe to read as it stands. */
export function plainText(text: string): string {
  return text.replace(DECEPTIVE_CHARACTERS, (character) =>
    character === '\t'
      ? character
      : `\\u${character.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}

function shownText(line: string): string {
  return plainText(line.endsWith('\r') ? line.slice(0, -1) : line);
}

function contextRow(line: string, number: number): ChangePreviewRow {
  const text = shownText(line);
  return {
    kind: 'same',
    text: text.length > MAX_CONTEXT_CHARS ? `${text.slice(0, MAX_CONTEXT_CHARS)}…` : text,
    line: number,
  };
}

function changedRow(kind: 'added' | 'removed', line: string, number?: number): ChangePreviewRow {
  return { kind, text: shownText(line), ...(number === undefined ? {} : { line: number }) };
}

/** Whether a changed line is too long to show whole, in which case the change is not shown at all. */
function hasUnshowableLine(blocks: readonly DiffBlock[]): boolean {
  return blocks.some((block) =>
    [...block.oldLines, ...block.newLines].some((line) => line.length > MAX_CHANGED_CHARS),
  );
}

const MOSTLY_KEPT = 0.4;

/** The part of each of two lines that differs, or nothing when they share too little to compare. */
function changedParts(
  before: string,
  after: string,
): { before: [number, number]; after: [number, number] } | undefined {
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head += 1;
  let tail = 0;
  while (
    tail < shorter - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1;
  }
  const kept =
    before.slice(0, head).trim().length + before.slice(before.length - tail).trim().length;
  if (kept < Math.max(before.trim().length, after.trim().length) * MOSTLY_KEPT) return undefined;
  return { before: [head, before.length - tail], after: [head, after.length - tail] };
}

function withMark(shown: ChangePreviewRow, mark: [number, number] | undefined): ChangePreviewRow {
  return shown.kind === 'gap' || shown.kind === 'more' || mark === undefined || mark[0] === mark[1]
    ? shown
    : { ...shown, mark };
}

/** A run's removed lines, then the lines that take their place, each side bounded and counted. */
function runRows(block: DiffBlock, numbered: boolean): ChangePreviewRow[] {
  const removed = block.oldLines.slice(0, MAX_LINES_PER_SIDE);
  const added = block.newLines.slice(0, MAX_LINES_PER_SIDE);
  const pairs = removed.map((text, offset) => {
    const next = added[offset];
    return next === undefined ? undefined : changedParts(shownText(text), shownText(next));
  });
  const more = (what: 'added' | 'removed', count: number): ChangePreviewRow[] =>
    count > 0 ? [{ kind: 'more', what, count }] : [];
  return [
    ...removed.map((text, offset) =>
      withMark(
        changedRow('removed', text, numbered ? block.oldStart + offset + 1 : undefined),
        pairs[offset]?.before,
      ),
    ),
    ...more('removed', block.oldLines.length - removed.length),
    ...added.map((text, offset) =>
      withMark(
        changedRow('added', text, numbered ? block.newStart + offset + 1 : undefined),
        pairs[offset]?.after,
      ),
    ),
    ...more('added', block.newLines.length - added.length),
  ];
}

function located(filePath: string, cwd: string): Pick<ChangePreview, 'path' | 'name' | 'folder'> {
  const relative = path.isAbsolute(filePath) ? path.relative(cwd, filePath) : filePath;
  const inside = relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
  const shown = (inside ? relative : filePath).replace(/\\/gu, '/');
  const folder = path.posix.dirname(shown);
  return {
    path: plainText(shown),
    name: plainText(path.posix.basename(shown)),
    folder: folder === '.' ? '' : plainText(folder),
  };
}

function bounded(
  file: Pick<ChangePreview, 'path' | 'name' | 'folder' | 'status' | 'added' | 'removed'>,
  rows: ChangePreviewRow[],
): ChangePreview {
  return {
    ...file,
    rows: rows.slice(0, MAX_ROWS_PER_FILE),
    hiddenRows: Math.max(0, rows.length - MAX_ROWS_PER_FILE),
  };
}

function withoutFinalLineBreak(text: string): string {
  return text.endsWith('\n') ? text.slice(0, -1) : text;
}

/** Changed lines with two unchanged ones around them, and one row for each stretch left out. */
function rowsAround(
  before: string,
  blocks: readonly DiffBlock[],
  numbered = true,
): ChangePreviewRow[] {
  const oldLines = before === '' ? [] : before.split('\n');
  const rows: ChangePreviewRow[] = [];
  const keep = (line: number, shift: number): void => {
    const kept = contextRow(oldLines[line]!, line + shift + 1);
    rows.push(numbered || kept.kind !== 'same' ? kept : { kind: 'same', text: kept.text });
  };
  const skip = (count: number): void => {
    if (count > 0) rows.push(numbered ? { kind: 'gap', count } : { kind: 'gap' });
  };
  let oldAt = 0;
  let shift = 0;
  blocks.forEach((block, index) => {
    const from = Math.max(oldAt, block.oldStart - CONTEXT_LINES);
    skip(from - oldAt);
    for (let line = from; line < block.oldStart; line += 1) keep(line, shift);
    rows.push(...runRows(block, numbered));
    oldAt = block.oldStart + block.oldLines.length;
    shift = block.newStart + block.newLines.length - oldAt;
    const until = Math.min(oldAt + CONTEXT_LINES, blocks[index + 1]?.oldStart ?? oldLines.length);
    for (; oldAt < until; oldAt += 1) keep(oldAt, shift);
  });
  if (blocks.length > 0) skip(oldLines.length - oldAt);
  return rows;
}

function filePreview(change: FileTextChange, cwd: string): ChangePreview | undefined {
  const before = withoutFinalLineBreak(change.oldText ?? '');
  const after = withoutFinalLineBreak(change.newText);
  const blocks = diffLineBlocks(before, after);
  if (blocks.length === 0 && change.oldText !== null) return undefined;
  if (hasUnshowableLine(blocks)) return undefined;
  return bounded(
    {
      ...located(change.path, cwd),
      status: change.oldText === null ? 'created' : 'edited',
      ...diffStat(blocks),
    },
    rowsAround(before, blocks),
  );
}

/**
 * What an edit that waits for an answer would change. `undefined` when a file cannot be shown
 * faithfully, so the question falls back to the runtime's own description of the whole call
 * instead of showing part of it.
 */
export function changePreviews(
  changes: readonly FileTextChange[],
  cwd: string,
): ChangePreview[] | undefined {
  if (changes.length === 0 || changes.length > MAX_FILES) return undefined;
  const previews = changes.map((change) => filePreview(change, cwd));
  return previews.every((preview) => preview !== undefined) ? previews : undefined;
}

function textField(input: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = input[key];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

function replacementRows(edits: ReadonlyArray<{ from: string; to: string }>): {
  rows: ChangePreviewRow[];
  added: number;
  removed: number;
} {
  const rows: ChangePreviewRow[] = [];
  let added = 0;
  let removed = 0;
  for (const { from, to } of edits) {
    if (rows.length > 0) rows.push({ kind: 'gap' });
    const blocks = diffLineBlocks(from, to);
    const stat = diffStat(blocks);
    added += stat.added;
    removed += stat.removed;
    rows.push(...rowsAround(from, blocks, false));
  }
  return { rows, added, removed };
}

function patchPath(header: string): string {
  const named = header.slice(4).split('\t')[0]!.trim();
  const unquoted = /^"(.*)"$/u.exec(named)?.[1] ?? named;
  return unquoted === NO_FILE ? NO_FILE : unquoted.replace(/^[ab]\//u, '');
}

function patchPreviews(patch: string, cwd: string): ChangePreview[] {
  const files: ChangePreview[] = [];
  let rows: ChangePreviewRow[] = [];
  let from = '';
  let to = '';
  let added = 0;
  let removed = 0;
  let oldLeft = 0;
  let newLeft = 0;
  let oldLine = 0;
  let newLine = 0;
  const close = (): void => {
    if (to !== '' && rows.length > 0) {
      files.push(
        bounded(
          {
            ...located(to === NO_FILE ? from : to, cwd),
            status: from === NO_FILE ? 'created' : to === NO_FILE ? 'deleted' : 'edited',
            added,
            removed,
          },
          rows,
        ),
      );
    }
    rows = [];
    from = '';
    to = '';
    added = 0;
    removed = 0;
  };
  for (const text of patch.split('\n')) {
    // Inside a counted hunk a line that starts with "---" is a removed line, not a new file.
    if (oldLeft > 0 || newLeft > 0) {
      const mark = text.charAt(0);
      if (mark === '+') {
        rows.push(changedRow('added', text.slice(1), newLine));
        added += 1;
        newLine += 1;
        newLeft -= 1;
      } else if (mark === '-') {
        rows.push(changedRow('removed', text.slice(1), oldLine));
        removed += 1;
        oldLine += 1;
        oldLeft -= 1;
      } else if (mark !== '\\') {
        rows.push(contextRow(text.slice(1), newLine));
        oldLine += 1;
        newLine += 1;
        oldLeft -= 1;
        newLeft -= 1;
      }
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u.exec(text);
    if (hunk !== null) {
      if (rows.length > 0) rows.push({ kind: 'gap' });
      oldLine = Number(hunk[1]);
      oldLeft = Number(hunk[2] ?? 1);
      newLine = Number(hunk[3]);
      newLeft = Number(hunk[4] ?? 1);
    } else if (text.startsWith('--- ')) {
      close();
      from = patchPath(text);
    } else if (text.startsWith('+++ ')) {
      to = patchPath(text);
    }
  }
  close();
  return files.slice(0, MAX_FILES);
}

/**
 * What a call of an edit tool changes, read from the call alone. A tool that hands over a whole
 * file says nothing about the text it replaces, so its lines are not called added.
 */
export function toolChangePreviews(
  toolName: string,
  input: unknown,
  cwd: string,
): ChangePreview[] | undefined {
  if (input === null || typeof input !== 'object') return undefined;
  const fields = input as Record<string, unknown>;
  const tool = toolName.toLowerCase().replace(/[- ]/gu, '_');
  if (tool === 'apply_patch') {
    const files = patchPreviews(textField(fields, ['patch', 'diff', 'content']) ?? '', cwd);
    return files.length === 0 ? undefined : files;
  }
  const filePath = textField(fields, ['path', 'file_path', 'filename']);
  if (filePath === undefined || filePath === '') return undefined;
  const single = {
    from: textField(fields, ['old_string', 'old_text', 'old']),
    to: textField(fields, ['new_string', 'new_text', 'new']),
  };
  let edits: Array<{ from: string; to: string }>;
  if (single.from !== undefined || single.to !== undefined) {
    edits = [{ from: single.from ?? '', to: single.to ?? '' }];
  } else if (Array.isArray(fields['edits'])) {
    edits = (fields['edits'] as unknown[]).flatMap((edit) => {
      if (edit === null || typeof edit !== 'object') return [];
      const entry = edit as Record<string, unknown>;
      return [
        {
          from: textField(entry, ['old_string']) ?? '',
          to: textField(entry, ['new_string']) ?? '',
        },
      ];
    });
  } else {
    return undefined;
  }
  const { rows, added, removed } = replacementRows(edits);
  if (rows.length === 0) return undefined;
  return [bounded({ ...located(filePath, cwd), status: 'edited', added, removed }, rows)];
}
