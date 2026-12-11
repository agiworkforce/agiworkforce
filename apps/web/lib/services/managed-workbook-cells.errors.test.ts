import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { DIVISION_BY_ZERO, formulaErrorCells, writtenCells } from './managed-workbook-cells';

function formula(rows: (string | number)[][], row: number, column: number) {
  const cell = writtenCells(rows)[row]?.[column];
  if (cell?.kind !== 'formula') throw new Error('not a formula cell');
  return cell;
}

describe('a formula that calculates to an error, told apart from one beyond the evaluator', () => {
  it('marks a division by zero as an error, not as a value calculated on open', () => {
    const cell = formula(
      [
        ['Old', 'New', 'Growth'],
        [0, 5, '=(B2-A2)/A2'],
      ],
      1,
      2,
    );
    expect(cell).toMatchObject({ value: null, error: DIVISION_BY_ZERO });
  });

  it('carries the error through a formula that reads it, and through SUM', () => {
    const rows = [
      ['A', 'B'],
      [1, '=A2/0'],
      [2, '=B2+1'],
      ['', '=SUM(B2:B3)'],
    ];
    expect(formula(rows, 2, 1).error).toBe(DIVISION_BY_ZERO);
    expect(formula(rows, 3, 1).error).toBe(DIVISION_BY_ZERO);
  });

  it('gives an average of no numbers the same error a spreadsheet shows', () => {
    expect(formula([['A'], ['=AVERAGE(B2:B9)']], 1, 0).error).toBe(DIVISION_BY_ZERO);
  });

  it('leaves a formula it cannot compute without an error', () => {
    const cell = formula(
      [
        ['A', 'B'],
        [0, '=IF(A2=0,"",1/A2)'],
      ],
      1,
      1,
    );
    expect(cell).toMatchObject({ value: null });
    expect(cell.error).toBeUndefined();
  });

  it('names the cells, with the sheet once there is more than one', () => {
    const growth = {
      name: 'Growth sheet',
      rows: [
        ['A', 'B'],
        [0, '=1/A2'],
      ],
    };
    const notes = { name: 'Notes', rows: [['Plain']] };
    expect(formulaErrorCells([growth])).toEqual(['B2']);
    expect(formulaErrorCells([growth, notes])).toEqual(["'Growth sheet'!B2"]);
  });
});
