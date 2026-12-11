import { describe, expect, it } from 'vitest';

import { MAX_WORKBOOK_CELL_VISITS, writtenCells, type WrittenCell } from './managed-workbook-cells';

function formulaValue(cell: WrittenCell | undefined): number | null | undefined {
  return cell?.kind === 'formula' ? cell.value : undefined;
}

describe('the workbook formula evaluator is bounded', () => {
  it('sums a whole-grid range over the written cells only', () => {
    const started = performance.now();
    const cells = writtenCells([
      [1, 2],
      [3, '=SUM(A1:XFD1048576)'],
    ]);
    expect(formulaValue(cells[1]![1])).toBeNull(); // reads itself: a cycle, calculated on open
    const sum = writtenCells([[1, 2], [3], ['=SUM(A1:XFD2)', '=SUM(A1:A1048576)']]);
    expect(formulaValue(sum[2]![0])).toBe(6);
    expect(formulaValue(sum[2]![1])).toBe(10);

    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('stops 20,000 formulas each reading A1:CV10000 within the budget', () => {
    const rows: (string | number)[][] = [];
    for (let row = 0; row < 20_000; row += 1) {
      const cells: (string | number)[] = row < 10_000 ? Array.from({ length: 100 }, () => 1) : [];
      while (cells.length < 100) cells.push('');
      cells.push('=SUM(A1:CV10000)');
      rows.push(cells);
    }
    const started = performance.now();
    const cells = writtenCells(rows);
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(formulaValue(cells[0]![100])).toBeNull();
    expect(formulaValue(cells[19_999]![100])).toBeNull();
  });

  it('follows a 20,000-deep formula chain without overflowing the stack', () => {
    const rows: (string | number)[][] = Array.from({ length: 20_000 }, (_, row) =>
      row === 19_999 ? [1] : [`=A${row + 2}+1`],
    );
    const cells = writtenCells(rows);
    expect(formulaValue(cells[19_998]![0])).toBe(2);
    expect(formulaValue(cells[19_990]![0])).toBe(10);
  });

  it('takes the MAX of 200,000 cells without spreading them into arguments', () => {
    const rows: (string | number)[][] = Array.from({ length: 1_000 }, (_, row) =>
      Array.from({ length: 200 }, (_, column) => row * 200 + column),
    );
    rows.push(['=MAX(A1:GR1000)', '=MIN(A1:GR1000)']);
    const cells = writtenCells(rows);
    expect(formulaValue(cells[1_000]![0])).toBe(199_999);
    expect(formulaValue(cells[1_000]![1])).toBe(0);
  });

  it('leaves a formula over the workbook budget for the spreadsheet program', () => {
    const width = 200;
    const height = Math.ceil(MAX_WORKBOOK_CELL_VISITS / width) + 10;
    const rows: (string | number)[][] = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => 1),
    );
    rows.push(['=SUM(A1:GR' + height + ')', '=1+1']);
    const cells = writtenCells(rows);
    expect(formulaValue(cells[height]![0])).toBeNull();
  });

  it.each(['=ZZZ1+5', '=XFE1+5', '=A0+5', '=SUM(A1:XFE2)'])(
    'leaves %s, which names a cell outside the grid, uncalculated',
    (formula) => {
      expect(formulaValue(writtenCells([[1, formula]])[0]![1])).toBeNull();
    },
  );

  it('still calculates a reference at the edge of the grid', () => {
    expect(formulaValue(writtenCells([[1, '=XFD1048576+5']])[0]![1])).toBe(5);
  });
});
