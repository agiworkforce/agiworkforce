import { fireEvent, render, screen } from '@testing-library/react';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from '../../../lib/tabular';
import type { Artifact } from '../../../lib/types';
import { SpreadsheetArtifact } from '../SpreadsheetArtifact';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TWO_DECIMALS = 2;

function budgetWorkbook(): Uint8Array {
  const members: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="Budget" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${MAIN_NS}"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="${TWO_DECIMALS}" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN_NS}"><sheetData>
<row r="1"><c r="A1" t="inlineStr"><is><t>Category</t></is></c><c r="B1" t="inlineStr"><is><t>Amount</t></is></c></row>
<row r="2"><c r="A2" t="inlineStr"><is><t>Rent</t></is></c><c r="B2" s="1"><v>1200</v></c></row>
<row r="3"><c r="A3" t="inlineStr"><is><t>Food</t></is></c><c r="B3" s="1"><v>400.5</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>Total</t></is></c><c r="B4" s="1"><f>SUM(B2:B3)</f><v>1600.5</v></c></row>
</sheetData></worksheet>`,
  };
  const files: Zippable = {};
  for (const [path, xml] of Object.entries(members)) files[path] = strToU8(xml);
  return zipSync(files);
}

const artifact = {
  id: 'budget',
  type: 'spreadsheet',
  title: 'monthly_budget.xlsx',
  content: '',
} as unknown as Artifact;

function renderBudget() {
  const sheets = readWorkbookSheets(budgetWorkbook()).map((sheet) => ({
    name: sheet.name,
    content: sheet.csv,
    firstRow: sheet.firstRow,
    formulas: sheet.formulas,
  }));
  render(<SpreadsheetArtifact artifact={artifact} sheets={sheets} />);
}

describe('SpreadsheetArtifact with a workbook', () => {
  it('shows numbers in the format the file stores', () => {
    renderBudget();

    expect(screen.getByRole('gridcell', { name: '400.50' })).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: '1600.50' })).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: '1200.00' })).toBeTruthy();
  });

  it('puts the selected cell address and its value in the formula bar', () => {
    renderBudget();

    fireEvent.click(screen.getByRole('gridcell', { name: '400.50' }));

    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('B3');
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('400.50');
  });

  it('shows the formula of a total cell rather than its result', () => {
    renderBudget();

    fireEvent.click(screen.getByRole('gridcell', { name: '1600.50' }));

    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('B4');
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('=SUM(B2:B3)');
  });

  it('shows the one worksheet tab of a one-sheet workbook by its name', () => {
    renderBudget();

    expect(screen.getByRole('tab', { name: 'Budget' }).getAttribute('aria-selected')).toBe('true');
  });
});
