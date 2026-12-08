import 'server-only';

import { jsPDF } from 'jspdf';

import {
  documentBlocks,
  isTotalRow,
  numericColumns,
  type DocumentBlock,
  type InlineRun,
} from './managed-document-layout';

/**
 * A designed PDF page from the file tool's document content, laid out on the
 * server with no sandbox: a title with an accent rule, headings that stay with
 * what follows, wrapped paragraphs with bold and italic, lists, real tables
 * (shaded header repeated on each page, numbers aligned right, totals set
 * apart) and page numbers.
 */

type Rgb = readonly [number, number, number];

const PAGE = { width: 210, height: 297, top: 22, bottom: 22, side: 20 } as const;
const CONTENT_WIDTH = PAGE.width - PAGE.side * 2;
const PT_TO_MM = 25.4 / 72;
const LINE_FACTOR = 1.38;

const INK: Rgb = [22, 24, 29];
const BODY: Rgb = [52, 56, 66];
const MUTED: Rgb = [112, 117, 128];
const ACCENT: Rgb = [91, 91, 214];
const RULE: Rgb = [218, 221, 229];
const HEADER_FILL: Rgb = [237, 242, 249];
const TOTAL_FILL: Rgb = [247, 248, 252];

const SIZE = { title: 22, h1: 15, h2: 12.5, h3: 11, body: 10.5, table: 9.5, footer: 8 } as const;
const TABLE_PAD_X = 2.6;
const TABLE_PAD_Y = 1.9;
const MIN_COLUMN_MM = 16;
const LIST_INDENT = 6;

interface Segment {
  text: string;
  bold: boolean;
  italic: boolean;
}

function fontStyle(bold: boolean, italic: boolean): string {
  if (bold && italic) return 'bolditalic';
  if (bold) return 'bold';
  if (italic) return 'italic';
  return 'normal';
}

function lineHeight(size: number): number {
  return size * PT_TO_MM * LINE_FACTOR;
}

class PdfPage {
  readonly doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  y: number = PAGE.top;

  setText(size: number, color: Rgb, bold = false, italic = false): void {
    this.doc.setFont('helvetica', fontStyle(bold, italic));
    this.doc.setFontSize(size);
    this.doc.setTextColor(...color);
  }

  width(text: string, size: number, bold: boolean, italic: boolean): number {
    this.doc.setFont('helvetica', fontStyle(bold, italic));
    this.doc.setFontSize(size);
    return this.doc.getTextWidth(text);
  }

  /** Starts a new page when `height` would run past the bottom margin. */
  ensure(height: number): boolean {
    if (this.y + height <= PAGE.height - PAGE.bottom) return false;
    this.doc.addPage();
    this.y = PAGE.top;
    return true;
  }

  /** Greedy line breaking over styled runs, splitting a word only when it is wider than a line. */
  wrap(runs: InlineRun[], size: number, maxWidth: number, bold = false): Segment[][] {
    const lines: Segment[][] = [];
    let line: Segment[] = [];
    let used = 0;
    const flush = () => {
      while (line.length > 0 && /^\s+$/.test(line[line.length - 1]!.text)) line.pop();
      lines.push(line);
      line = [];
      used = 0;
    };
    for (const run of runs) {
      const style = { bold: run.bold || bold, italic: run.italic };
      for (const token of run.text.split(/(\s+)/)) {
        if (!token) continue;
        const space = /^\s+$/.test(token);
        if (space && line.length === 0) continue;
        const text = space ? ' ' : token;
        const width = this.width(text, size, style.bold, style.italic);
        if (!space && used + width > maxWidth && line.length > 0) flush();
        if (!space && width > maxWidth) {
          // A word wider than a line breaks where jsPDF's own measuring breaks it, in one pass.
          this.width(text, size, style.bold, style.italic);
          const pieces = this.doc.splitTextToSize(text, maxWidth) as string[];
          pieces.forEach((piece, index) => {
            line.push({ text: piece, ...style });
            if (index < pieces.length - 1) flush();
          });
          used = this.width(pieces[pieces.length - 1] ?? '', size, style.bold, style.italic);
          continue;
        }
        if (space && used + width > maxWidth) continue;
        const last = line[line.length - 1];
        if (last && last.bold === style.bold && last.italic === style.italic) last.text += text;
        else line.push({ text, ...style });
        used += width;
      }
    }
    if (line.length > 0 || lines.length === 0) flush();
    return lines;
  }

  drawLine(segments: Segment[], x: number, size: number, color: Rgb): void {
    let cursor = x;
    for (const segment of segments) {
      this.setText(size, color, segment.bold, segment.italic);
      this.doc.text(segment.text, cursor, this.y);
      cursor += this.doc.getTextWidth(segment.text);
    }
  }

  /** Wrapped runs from the current line; the first line sits one ascent below `y`. */
  paragraph(
    runs: InlineRun[],
    options: { x?: number; width?: number; size?: number; color?: Rgb; bold?: boolean } = {},
  ): void {
    const size = options.size ?? SIZE.body;
    const x = options.x ?? PAGE.side;
    const height = lineHeight(size);
    for (const line of this.wrap(runs, size, options.width ?? CONTENT_WIDTH, options.bold)) {
      this.ensure(height);
      this.y += height * 0.78;
      this.drawLine(line, x, size, options.color ?? BODY);
      this.y += height * 0.22;
    }
  }
}

function writeTitle(page: PdfPage, title: string): void {
  page.paragraph([{ text: title, bold: true, italic: false }], { size: SIZE.title, color: INK });
  page.y += 2.5;
  page.doc.setFillColor(...ACCENT);
  page.doc.rect(PAGE.side, page.y, 22, 1.1, 'F');
  page.y += 8;
}

function writeHeading(page: PdfPage, level: 1 | 2 | 3, text: string): void {
  const size = level === 1 ? SIZE.h1 : level === 2 ? SIZE.h2 : SIZE.h3;
  const before = level === 1 ? 6 : level === 2 ? 4.5 : 3.5;
  // A heading never ends a page: it moves with at least two lines of what follows.
  page.ensure(before + lineHeight(size) + lineHeight(SIZE.body) * 2);
  page.y += before;
  page.paragraph([{ text, bold: true, italic: false }], {
    size,
    color: level === 3 ? BODY : INK,
  });
  page.y += level === 1 ? 2 : 1.2;
}

function writeListItem(page: PdfPage, marker: string, runs: InlineRun[], numbered: boolean): void {
  const height = lineHeight(SIZE.body);
  page.ensure(height);
  const markerY = page.y + height * 0.78;
  page.setText(SIZE.body, numbered ? BODY : ACCENT, numbered);
  if (numbered) {
    page.doc.text(marker, PAGE.side + LIST_INDENT - 1.5, markerY, { align: 'right' });
  } else {
    page.doc.text(marker, PAGE.side + 1.2, markerY);
  }
  page.paragraph(runs, { x: PAGE.side + LIST_INDENT, width: CONTENT_WIDTH - LIST_INDENT });
  page.y += 1.2;
}

function columnWidths(page: PdfPage, header: string[], rows: string[][]): number[] {
  const natural = header.map((label, column) => {
    const widths = [
      page.width(label, SIZE.table, true, false),
      ...rows.map((row) => page.width(row[column] ?? '', SIZE.table, isTotalRow(row), false)),
    ];
    return Math.max(MIN_COLUMN_MM, Math.max(...widths) + TABLE_PAD_X * 2);
  });
  const total = natural.reduce((sum, width) => sum + width, 0);
  if (total <= CONTENT_WIDTH) {
    // Spare width goes to the first (label) column, so amounts sit at the right edge.
    return natural.map((width, index) => (index === 0 ? width + CONTENT_WIDTH - total : width));
  }
  const scale = CONTENT_WIDTH / total;
  return natural.map((width) => width * scale);
}

function writeTable(page: PdfPage, header: string[], rows: string[][]): void {
  const columns = Math.max(header.length, ...rows.map((row) => row.length));
  const head = Array.from({ length: columns }, (_, index) => header[index] ?? '');
  const body = rows.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? ''));
  const widths = columnWidths(page, head, body);
  const numeric = numericColumns(head, body);
  const line = lineHeight(SIZE.table);

  const cellLines = (row: string[], bold: boolean) =>
    row.map((cell, index) =>
      page.wrap(
        [{ text: cell, bold, italic: false }],
        SIZE.table,
        widths[index]! - TABLE_PAD_X * 2,
      ),
    );
  const rowHeight = (lines: Segment[][][]) =>
    Math.max(...lines.map((cell) => cell.length)) * line + TABLE_PAD_Y * 2;

  const drawRow = (
    lines: Segment[][][],
    kind: 'header' | 'body' | 'total',
    firstTotal: boolean,
  ) => {
    const height = rowHeight(lines);
    const top = page.y;
    if (kind !== 'body') {
      page.doc.setFillColor(...(kind === 'header' ? HEADER_FILL : TOTAL_FILL));
      page.doc.rect(PAGE.side, top, CONTENT_WIDTH, height, 'F');
    }
    let x = PAGE.side;
    lines.forEach((cell, column) => {
      const width = widths[column]!;
      cell.forEach((segments, index) => {
        const baseline = top + TABLE_PAD_Y + line * index + line * 0.78;
        const text = segments.map((segment) => segment.text).join('');
        page.setText(SIZE.table, kind === 'body' ? BODY : INK, kind !== 'body');
        if (numeric[column]) {
          page.doc.text(text, x + width - TABLE_PAD_X, baseline, { align: 'right' });
        } else {
          page.doc.text(text, x + TABLE_PAD_X, baseline);
        }
      });
      x += width;
    });
    page.doc.setDrawColor(...(firstTotal ? INK : RULE));
    page.doc.setLineWidth(firstTotal ? 0.35 : 0.2);
    if (firstTotal) page.doc.line(PAGE.side, top, PAGE.side + CONTENT_WIDTH, top);
    page.doc.setDrawColor(...RULE);
    page.doc.setLineWidth(0.2);
    page.doc.line(PAGE.side, top + height, PAGE.side + CONTENT_WIDTH, top + height);
    page.y = top + height;
  };

  const headLines = cellLines(head, true);
  const headHeight = rowHeight(headLines);
  page.y += 1.5;
  page.ensure(headHeight + line + TABLE_PAD_Y * 2);
  drawRow(headLines, 'header', false);
  let totalsStarted = false;
  for (const row of body) {
    const total = isTotalRow(row);
    const lines = cellLines(row, total);
    if (page.ensure(rowHeight(lines))) drawRow(headLines, 'header', false);
    drawRow(lines, total ? 'total' : 'body', total && !totalsStarted);
    if (total) totalsStarted = true;
  }
  page.y += 4;
}

function writeBlock(
  page: PdfPage,
  block: DocumentBlock,
  previous: DocumentBlock | undefined,
): void {
  switch (block.kind) {
    case 'heading':
      writeHeading(page, block.level, block.text);
      return;
    case 'paragraph':
      page.paragraph(block.runs);
      page.y += 2;
      return;
    case 'bullet':
      writeListItem(page, '•', block.runs, false);
      return;
    case 'numbered':
      writeListItem(page, `${block.number}.`, block.runs, true);
      return;
    case 'table':
      writeTable(page, block.header, block.rows);
      return;
    case 'rule':
      page.ensure(6);
      page.y += 2.5;
      page.doc.setDrawColor(...RULE);
      page.doc.setLineWidth(0.3);
      page.doc.line(PAGE.side, page.y, PAGE.side + CONTENT_WIDTH, page.y);
      page.y += 3.5;
      return;
    case 'space':
      if (previous?.kind !== 'table') page.y += 2;
      return;
  }
}

function writeFooters(page: PdfPage, title: string): void {
  const pages = page.doc.getNumberOfPages();
  for (let number = 1; number <= pages; number += 1) {
    page.doc.setPage(number);
    page.setText(SIZE.footer, MUTED);
    const baseline = PAGE.height - 10;
    if (pages > 1) {
      page.doc.text(`Page ${number} of ${pages}`, PAGE.width - PAGE.side, baseline, {
        align: 'right',
      });
    }
    if (number > 1) {
      const shown = page.doc.splitTextToSize(title, CONTENT_WIDTH * 0.6) as string[];
      page.doc.text(shown[0] ?? '', PAGE.side, baseline);
    }
  }
}

export function writePdf(title: string, content: string): Buffer {
  const page = new PdfPage();
  page.doc.setProperties({ title });
  writeTitle(page, title);
  const blocks = documentBlocks(title, content);
  blocks.forEach((block, index) => writeBlock(page, block, blocks[index - 1]));
  writeFooters(page, title);
  return Buffer.from(page.doc.output('arraybuffer'));
}
