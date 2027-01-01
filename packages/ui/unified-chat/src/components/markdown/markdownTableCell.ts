import type React from 'react';
import { cn } from '../../lib/utils';
import { reactNodeText } from './reactNodeText';

export type MarkdownTableAlignment = React.ComponentPropsWithoutRef<'td'>['align'];
type MarkdownTableTextAlign = React.CSSProperties['textAlign'];

const TABLE_LONG_TOKEN_LENGTH = 24;
const TABLE_WORD_CELL_CLASS = 'min-w-18 break-words';
const TABLE_LONG_TOKEN_CELL_CLASS = 'min-w-36 wrap-anywhere';
const TABLE_INLINE_WRAP_CLASS = '[&_a]:[overflow-wrap:inherit] [&_code]:[overflow-wrap:inherit]';

/**
 * A column is never narrower than its longest word: `wrap-anywhere` counts
 * every letter as a place to break when the browser sizes a column, so a
 * narrow screen squeezed short columns until words split mid-word. Whole words
 * make a table that cannot fit scroll inside its own region instead. Only a
 * token too long to keep whole (a link, a path, a hash) may break anywhere,
 * above a floor wide enough to read.
 */
function markdownTableWrapClass(children: React.ReactNode): string {
  const longestToken = reactNodeText(children)
    .split(/\s+/)
    .reduce((longest, token) => Math.max(longest, token.length), 0);
  return longestToken > TABLE_LONG_TOKEN_LENGTH
    ? TABLE_LONG_TOKEN_CELL_CLASS
    : TABLE_WORD_CELL_CLASS;
}

const TABLE_NUMBER_PATTERN =
  /^[(+\-\u2212\u2013]?\p{Sc}?[+\-\u2212\u2013]?\d[\d,.\u00a0\u202f]*(?:\s?[%A-Za-z]{1,3})?\)?$/u;
const TABLE_NUMBER_CELL_CLASS = 'whitespace-nowrap';

/**
 * A figure is one unit: a sign, a currency symbol or a percent sign that
 * wrapped away from its digits (a minus alone at the end of a line) would
 * read as a different number. The column keeps the figure whole, and a table
 * too wide for the pane scrolls inside its region instead.
 */
function markdownTableNumberClass(children: React.ReactNode): string | undefined {
  return TABLE_NUMBER_PATTERN.test(reactNodeText(children).trim())
    ? TABLE_NUMBER_CELL_CLASS
    : undefined;
}

function markdownTableAlignmentClass(
  value: MarkdownTableAlignment | MarkdownTableTextAlign,
): string {
  if (value === 'center') return 'text-center';
  if (value === 'right') return 'text-end tabular-nums';
  return 'text-start';
}

const TABLE_CELL_FRAME_CLASS =
  'border-b border-[var(--chat-border)] px-3 py-2 align-top first:ps-0 last:pe-0';

export function markdownTableCellClass(
  children: React.ReactNode,
  align?: MarkdownTableAlignment | MarkdownTableTextAlign,
): string {
  return cn(
    TABLE_CELL_FRAME_CLASS,
    markdownTableWrapClass(children),
    markdownTableNumberClass(children),
    TABLE_INLINE_WRAP_CLASS,
    markdownTableAlignmentClass(align),
  );
}
