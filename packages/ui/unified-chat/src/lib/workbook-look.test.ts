import { describe, expect, it } from 'vitest';
import {
  cellEdges,
  cellPaint,
  frozenPanes,
  layoutMerges,
  mergeAnchorOf,
  readableInk,
  sheetFontFamily,
  spillWidths,
} from './workbook-look';
import { lookKey, type CellStyle, type SheetLook } from './workbook-styles';

const PLAIN: CellStyle = {
  fill: null,
  color: null,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  size: null,
  family: null,
  align: null,
  vertical: null,
  wrap: false,
  indent: 0,
  top: null,
  right: null,
  bottom: null,
  left: null,
};

const RULE = { width: 1, line: 'solid', color: '000000' } as const;

function look(overrides: Partial<SheetLook> & { styled?: [number, number, Partial<CellStyle>][] }) {
  const styles: CellStyle[] = [];
  const cells = new Map<number, number>();
  for (const [row, column, style] of overrides.styled ?? []) {
    styles.push({ ...PLAIN, ...style });
    cells.set(lookKey(row, column), styles.length - 1);
  }
  const { styled: _styled, ...rest } = overrides;
  return {
    rows: 4,
    columns: 4,
    font: { family: 'Arial', size: 11 },
    styles,
    cells,
    columnWidths: [100, 50, 50, 50],
    rowHeights: new Map<number, number>(),
    defaultRowHeight: 20,
    merges: [],
    frozenRows: 0,
    frozenColumns: 0,
    gridlines: true,
    lists: [],
    ...rest,
  } satisfies SheetLook;
}

describe('readableInk', () => {
  it('reads light on a dark fill and dark on a light one', () => {
    expect(readableInk('245A3C')).toBe('light');
    expect(readableInk('000000')).toBe('light');
    expect(readableInk('FFF8DC')).toBe('dark');
    expect(readableInk('FFFFFF')).toBe('dark');
  });
});

describe('sheetFontFamily', () => {
  it('maps common workbook fonts to stacks and quotes any other plain name', () => {
    expect(sheetFontFamily('Arial')).toContain('Liberation Sans');
    expect(sheetFontFamily('Calibri')).toContain('Carlito');
    expect(sheetFontFamily('Ink Free')).toBe('"Ink Free", ui-sans-serif, system-ui, sans-serif');
    expect(sheetFontFamily(null)).toBeUndefined();
  });
});

describe('layoutMerges', () => {
  it('anchors a range and covers the other cells', () => {
    const layout = layoutMerges([{ row: 0, column: 0, rows: 2, columns: 2 }], 5, 5);

    expect(layout.anchors.get(lookKey(0, 0))).toMatchObject({ rows: 2, columns: 2 });
    expect([...layout.covered.keys()].sort()).toEqual(
      [lookKey(0, 1), lookKey(1, 0), lookKey(1, 1)].sort(),
    );
    expect(mergeAnchorOf(layout, 1, 1)).toMatchObject({ row: 0, column: 0 });
    expect(mergeAnchorOf(layout, 3, 3)).toMatchObject({ row: 3, column: 3, rows: 1 });
  });

  it('clamps a range to the shown grid and drops one that starts outside it', () => {
    const layout = layoutMerges(
      [
        { row: 3, column: 3, rows: 10, columns: 10 },
        { row: 9, column: 0, rows: 2, columns: 2 },
      ],
      5,
      5,
    );

    expect(layout.anchors.get(lookKey(3, 3))).toMatchObject({ rows: 2, columns: 2 });
    expect(layout.anchors.size).toBe(1);
  });

  it('keeps the first of two ranges that overlap', () => {
    const layout = layoutMerges(
      [
        { row: 0, column: 0, rows: 1, columns: 3 },
        { row: 0, column: 2, rows: 2, columns: 2 },
      ],
      5,
      5,
    );

    expect([...layout.anchors.keys()]).toEqual([lookKey(0, 0)]);
  });

  it('stops after a bounded amount of work on many overlapping ranges', () => {
    const merges = Array.from({ length: 5_000 }, () => ({
      row: 0,
      column: 0,
      rows: 500,
      columns: 100,
    }));

    expect(layoutMerges(merges, 500, 100).anchors.size).toBe(1);
  });
});

describe('frozenPanes', () => {
  it('stacks frozen rows by their heights', () => {
    const panes = frozenPanes(look({ frozenRows: 3, rowHeights: new Map([[0, 40]]) }), 10, 4);

    expect(panes.rows).toBe(3);
    expect(panes.rowOffsets).toEqual([0, 40, 60]);
  });

  it('cuts a pane short that would leave no room to scroll', () => {
    const tall = new Map(Array.from({ length: 12 }, (_, row) => [row, 100] as const));
    const panes = frozenPanes(look({ frozenRows: 12, frozenColumns: 4, rowHeights: tall }), 20, 4);

    expect(panes.rows).toBe(2);
    expect(panes.columns).toBe(3);
  });
});

describe('cellEdges', () => {
  it('draws a border shared by two cells once, on the cell above', () => {
    const sheet = look({
      styled: [
        [0, 0, { bottom: RULE }],
        [1, 0, { top: RULE }],
      ],
    });
    const layout = layoutMerges([], 3, 3);

    expect(cellEdges(sheet, layout, 0, 0).bottom).toEqual(RULE);
    expect(cellEdges(sheet, layout, 1, 0).top).toBeNull();
  });

  it('draws a top border that the cell above does not draw', () => {
    const sheet = look({ styled: [[1, 0, { top: RULE }]] });

    expect(cellEdges(sheet, layoutMerges([], 3, 3), 1, 0).top).toEqual(RULE);
  });

  it('takes the right edge of a merged range from its last column', () => {
    const sheet = look({ styled: [[0, 2, { right: RULE }]] });
    const layout = layoutMerges([{ row: 0, column: 0, rows: 1, columns: 3 }], 3, 4);

    expect(cellEdges(sheet, layout, 0, 0).right).toEqual(RULE);
  });
});

describe('cellPaint', () => {
  it('turns a style into inline values only', () => {
    const sheet = look({});
    const paint = cellPaint(
      sheet,
      {
        ...PLAIN,
        fill: '245A3C',
        color: 'FFFFFF',
        bold: true,
        underline: true,
        strike: true,
        indent: 2,
      },
      { top: null, right: RULE, bottom: null, left: null },
      true,
    );

    expect(paint.style).toMatchObject({
      backgroundColor: '#245A3C',
      color: '#FFFFFF',
      fontWeight: 700,
      textDecoration: 'underline line-through',
      paddingLeft: 21,
      borderRight: '1px solid #000000',
      borderBottomColor: '#245A3C',
    });
    expect(paint.fill).toBe('245A3C');
  });
});

describe('spillWidths', () => {
  const rows = [
    ['A long note', '', '', 'Value'],
    ['12345', '', '', ''],
    ['Centered', '', '', ''],
  ];

  it('runs a text cell over the empty cells to its right up to the next value', () => {
    const sheet = look({ styled: [[2, 0, { align: 'center' }]] });
    const widths = spillWidths(
      rows,
      sheet,
      layoutMerges([], 3, 4),
      (value) => /^\d+$/.test(value),
      3,
      4,
    );

    expect(widths.get(lookKey(0, 0))).toBe(200);
    expect(widths.has(lookKey(1, 0))).toBe(false);
    expect(widths.has(lookKey(2, 0))).toBe(false);
    expect(widths.has(lookKey(0, 3))).toBe(false);
  });

  it('lets a run that reaches the last column go as far as its text goes', () => {
    const widths = spillWidths(
      [['Footnote', '', '']],
      look({}),
      layoutMerges([], 1, 3),
      () => false,
      1,
      3,
    );

    expect(widths.get(lookKey(0, 0))).toBe(Number.POSITIVE_INFINITY);
  });

  it('stops at the start of a merged range', () => {
    const sheet = look({});
    const layout = layoutMerges([{ row: 0, column: 2, rows: 1, columns: 2 }], 3, 4);
    const widths = spillWidths(rows, sheet, layout, () => false, 3, 4);

    expect(widths.get(lookKey(0, 0))).toBe(150);
  });
});
