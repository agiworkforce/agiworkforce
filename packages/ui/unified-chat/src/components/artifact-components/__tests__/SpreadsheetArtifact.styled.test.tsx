import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from '../../../lib/tabular';
import type { Artifact } from '../../../lib/types';
import {
  STYLED_FIXTURE_NOTE,
  STYLED_FIXTURE_TITLE,
  styledWorkbook,
  TEMPLATE_FIXTURE_TITLE,
  templateWorkbook,
} from '../../../lib/workbook-styled-fixture';
import { SPREADSHEET_ROW_CAP } from '../../../lib/tabular';
import { lookKey } from '../../../lib/workbook-styles';
import { listCells, SpreadsheetArtifact, type SpreadsheetSheet } from '../SpreadsheetArtifact';

const artifact = {
  id: 'budget',
  type: 'spreadsheet',
  title: 'family_budget.xlsx',
  content: '',
} as unknown as Artifact;

const TITLE_ROW_PX = 43;
const DEFAULT_ROW_PX = 20;
const COLUMN_HEADER_PX = 24;
const ROW_HEADER_PX = 40;

function workbookSheets(): SpreadsheetSheet[] {
  return readWorkbookSheets(styledWorkbook()).map((sheet) => ({
    name: sheet.name,
    content: sheet.csv,
    firstRow: sheet.firstRow,
    formulas: sheet.formulas,
    ...(sheet.look ? { look: sheet.look } : {}),
  }));
}

function renderWorkbook(sheets = workbookSheets()) {
  render(<SpreadsheetArtifact artifact={artifact} sheets={sheets} />);
}

function cell(name: string): HTMLElement {
  return screen.getByRole('gridcell', { name });
}

describe('SpreadsheetArtifact with a styled workbook', () => {
  it('draws the fill, bold and colour of the title band', () => {
    renderWorkbook();

    const title = cell(STYLED_FIXTURE_TITLE);
    expect(title.style.backgroundColor).toBe('rgb(36, 90, 60)');
    expect(title.style.color).toBe('rgb(255, 255, 255)');
    expect(title.style.fontWeight).toBe('700');
    expect(title.style.fontSize).toBe('21.33px');
  });

  it('merges the title band into one cell that spans the columns', () => {
    renderWorkbook();

    const title = cell(STYLED_FIXTURE_TITLE);
    expect(title.getAttribute('colspan')).toBe('4');
    const row = title.closest('tr')!;
    expect(within(row).getAllByRole('gridcell')).toHaveLength(1);
  });

  it('draws blue input cells right-aligned and italic notes in the file colours', () => {
    renderWorkbook();

    const rent = cell('1,200.00');
    expect(rent.style.color).toBe('rgb(0, 0, 255)');
    expect(rent.style.textAlign).toBe('right');
    expect(cell(STYLED_FIXTURE_NOTE).style.fontStyle).toBe('italic');
  });

  it('shades the header row and rules it off with a medium line', () => {
    renderWorkbook();

    const item = cell('Item');
    expect(item.style.backgroundColor).toBe('rgb(233, 238, 236)');
    expect(item.style.borderBottom).toContain('2px solid');
    expect(item.style.fontWeight).toBe('700');
    expect(item.style.textAlign).toBe('left');
  });

  it('draws a total row in the accent colour with white bold text', () => {
    renderWorkbook();

    const total = cell('Total');
    expect(total.style.backgroundColor).toBe('rgb(36, 90, 60)');
    expect(total.style.color).toBe('rgb(255, 255, 255)');
    expect(total.style.borderTop).toContain('1px solid');
  });

  it('sets column widths and row heights from the file', () => {
    renderWorkbook();

    const columns = screen.getByTestId('spreadsheet-table').querySelectorAll('col');
    expect(Array.from(columns, (column) => column.style.width)).toEqual([
      '40px',
      '240px',
      '112px',
      '69px',
      '69px',
    ]);
    expect(cell(STYLED_FIXTURE_TITLE).style.height).toBe(`${TITLE_ROW_PX}px`);
    expect(cell('Rent').style.height).toBe(`${DEFAULT_ROW_PX}px`);
    expect(screen.getByTestId('spreadsheet-table').style.tableLayout).toBe('');
    expect(screen.getByTestId('spreadsheet-table').className).toContain('table-fixed');
  });

  it('keeps the frozen header rows in place under the column letters', () => {
    renderWorkbook();

    const item = cell('Item');
    expect(item.style.position).toBe('sticky');
    expect(item.style.top).toBe(`${COLUMN_HEADER_PX + TITLE_ROW_PX + DEFAULT_ROW_PX}px`);
    expect(cell(STYLED_FIXTURE_TITLE).style.top).toBe(`${COLUMN_HEADER_PX}px`);
    expect(cell('Rent').style.position).toBe('');
  });

  it('pins the row numbers of the frozen rows beside their cells', () => {
    renderWorkbook();

    const headers = screen.getAllByRole('rowheader');
    expect(headers[0]!.style.top).toBe(`${COLUMN_HEADER_PX}px`);
    expect(headers[2]!.style.top).toBe(`${COLUMN_HEADER_PX + TITLE_ROW_PX + DEFAULT_ROW_PX}px`);
    expect(headers[0]!.style.zIndex).toBe('calc(var(--z-content) + 8)');
    expect(headers[3]!.style.top).toBe('');
    expect(headers[3]!.style.zIndex).toBe('calc(var(--z-content) + 7)');
  });

  it('keeps the letter of a frozen column above its cells', () => {
    const sheets = workbookSheets();
    const [first] = sheets;
    renderWorkbook([
      { ...first!, look: { ...first!.look!, frozenColumns: 1 } },
      ...sheets.slice(1),
    ]);

    const [letterA, letterB] = screen.getAllByRole('columnheader');
    expect(letterA!.textContent).toBe('A');
    expect(letterA!.style.position).toBe('sticky');
    expect(letterA!.style.left).toBe(`${ROW_HEADER_PX}px`);
    expect(cell('Rent').style.left).toBe(`${ROW_HEADER_PX}px`);
    expect(letterB!.style.position).toBe('');
  });

  it('lets a note run on across the empty cells beside it', () => {
    renderWorkbook();

    const note = cell(STYLED_FIXTURE_NOTE);
    expect(note.className).toContain('overflow-visible');
    const runner = note.firstElementChild as HTMLElement;
    expect(runner.style.width).toBe('max-content');
    expect(runner.className).toContain('whitespace-nowrap');
  });

  it('draws the sheet on a light surface only when the file sets a look', () => {
    renderWorkbook();
    expect(screen.getByTestId('spreadsheet-styled-sheet')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Plain' }));

    expect(screen.queryByTestId('spreadsheet-styled-sheet')).toBeNull();
    expect(cell('Plain').className).toContain('truncate');
  });

  it('moves the selection onto the merged cell and off it again', () => {
    renderWorkbook();
    const table = screen.getByTestId('spreadsheet-table');

    fireEvent.click(cell(STYLED_FIXTURE_NOTE));
    fireEvent.keyDown(table, { key: 'ArrowUp' });

    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('A1');
    expect(table.getAttribute('aria-activedescendant')).toBe(cell(STYLED_FIXTURE_TITLE).id);

    fireEvent.keyDown(table, { key: 'ArrowRight' });
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('A1');

    fireEvent.keyDown(table, { key: 'ArrowDown' });
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('A2');
  });

  it('shows the fill and wrapping of the next sheet after its tab is chosen', () => {
    renderWorkbook();

    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));

    const tinted = cell('Tinted theme fill with a double left edge and a wrapped note');
    expect(tinted.style.backgroundColor).toBe('rgb(112, 148, 211)');
    expect(tinted.className).toContain('whitespace-pre-wrap');
    expect(tinted.style.verticalAlign).toBe('top');
    expect(tinted.style.borderLeft).toContain('3px double');
  });

  it('picks a readable ink for a fill whose text has no colour of its own', () => {
    renderWorkbook();

    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));

    expect(
      cell('Tinted theme fill with a double left edge and a wrapped note').className,
    ).not.toContain('text-[color:var(--plate-on-fill-inverse)]');
  });

  it('shows cell text as text, never as markup', () => {
    const sheets = workbookSheets();
    const first = sheets[0]!;
    renderWorkbook([
      { ...first, content: `${first.content}\n<img src=x onerror=alert(1)>,<b>bold</b>` },
    ]);

    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('td b')).toBeNull();
    expect(cell('<img src=x onerror=alert(1)>')).toBeTruthy();
  });

  it('never writes a workbook value into a style', () => {
    renderWorkbook();

    const styles = Array.from(document.querySelectorAll('[style]'), (node) =>
      node.getAttribute('style'),
    ).join(';');
    expect(styles).not.toContain('url(');
    expect(styles).not.toContain('example.test');
  });
});

function templateSheets(taskRows: number): SpreadsheetSheet[] {
  return readWorkbookSheets(templateWorkbook(taskRows)).map((sheet) => ({
    name: sheet.name,
    content: sheet.csv,
    firstRow: sheet.firstRow,
    formulas: sheet.formulas,
    ...(sheet.look ? { look: sheet.look } : {}),
  }));
}

function gridCellAt(row: number, column: number): HTMLElement {
  const rowElement = screen
    .getAllByRole('rowheader')
    .find((header) => header.textContent === String(row))!
    .closest('tr')!;
  return within(rowElement).getAllByRole('gridcell')[column]!;
}

describe('SpreadsheetArtifact with a formatted template', () => {
  it('draws the empty task rows with their banded fills down to the sheet dimension', () => {
    renderWorkbook(templateSheets(6));

    const rowNumbers = screen.getAllByRole('rowheader').map((header) => header.textContent);
    expect(rowNumbers).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(gridCellAt(3, 0).style.backgroundColor).toBe('rgb(242, 246, 245)');
    expect(gridCellAt(4, 1).style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(gridCellAt(8, 4).textContent).toBe('');
    expect(cell(TEMPLATE_FIXTURE_TITLE)).toBeTruthy();
    expect(screen.queryByTestId('spreadsheet-truncation-note')).toBeNull();
  });

  it('stops at the row cap and says how many formatted rows the sheet has', () => {
    renderWorkbook(templateSheets(SPREADSHEET_ROW_CAP + 100));

    expect(screen.getAllByRole('rowheader')).toHaveLength(SPREADSHEET_ROW_CAP);
    expect(screen.getByTestId('spreadsheet-truncation-note').textContent).toContain(
      `Showing first ${SPREADSHEET_ROW_CAP} of ${SPREADSHEET_ROW_CAP + 102} rows.`,
    );
  });

  it('marks each status cell of the list with a hidden arrow and a described list of choices', () => {
    renderWorkbook(templateSheets(6));

    const markers = screen.getAllByTestId('spreadsheet-list-marker');
    expect(markers).toHaveLength(6);
    for (const marker of markers) expect(marker.getAttribute('aria-hidden')).toBe('true');
    const status = gridCellAt(3, 3);
    expect(within(status).getByTestId('spreadsheet-list-marker').textContent).toBe('▾');
    const hint = document.getElementById(status.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toBe('Has a list of choices');
    expect(gridCellAt(3, 0).hasAttribute('aria-describedby')).toBe(false);
    expect(within(gridCellAt(3, 0)).queryByTestId('spreadsheet-list-marker')).toBeNull();
    expect(within(gridCellAt(3, 2)).queryByTestId('spreadsheet-list-marker')).toBeNull();
    expect(gridCellAt(2, 3).textContent).toBe('Status');
    expect(within(gridCellAt(2, 3)).queryByTestId('spreadsheet-list-marker')).toBeNull();
  });

  it('shows the tab of the single worksheet with its name', () => {
    renderWorkbook(templateSheets(6));

    expect(screen.getByRole('tab', { name: 'Tasks' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('listCells', () => {
  it('stops marking once many small lists have spent the scan budget of the shown grid', () => {
    const [sheet] = readWorkbookSheets(templateWorkbook(6));
    const corner = { row: 0, column: 0, rows: 1, columns: 1 };
    const late = { row: 7, column: 4, rows: 1, columns: 1 };
    const look = sheet!.look!;

    expect(listCells({ ...look, lists: [corner, late] }, 8, 5).has(lookKey(7, 4))).toBe(true);
    const spent = listCells(
      { ...look, lists: [...Array.from({ length: 1_000 }, () => corner), late] },
      8,
      5,
    );
    expect(spent.has(lookKey(0, 0))).toBe(true);
    expect(spent.has(lookKey(7, 4))).toBe(false);
  });
});
