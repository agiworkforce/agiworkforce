import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from '../../../lib/tabular';
import type { Artifact } from '../../../lib/types';
import {
  STYLED_FIXTURE_NOTE,
  STYLED_FIXTURE_TITLE,
  styledWorkbook,
} from '../../../lib/workbook-styled-fixture';
import { SpreadsheetArtifact, type SpreadsheetSheet } from '../SpreadsheetArtifact';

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
    expect(title.getAttribute('colspan')).toBe('2');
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
    expect(Array.from(columns, (column) => column.style.width)).toEqual(['40px', '240px', '112px']);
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
    ).not.toContain('text-white');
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
