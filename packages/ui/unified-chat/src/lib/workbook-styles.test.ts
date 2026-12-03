import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from './tabular';
import {
  STYLED_FIXTURE_NOTE,
  STYLED_FIXTURE_TITLE,
  styledWorkbook,
  TEMPLATE_FIXTURE_TITLE,
  templateWorkbook,
} from './workbook-styled-fixture';
import { lookKey, type CellStyle, type SheetLook } from './workbook-styles';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function sheetLook(name: string): SheetLook {
  const sheet = readWorkbookSheets(styledWorkbook()).find((candidate) => candidate.name === name);
  if (!sheet?.look) throw new Error(`${name} has no look`);
  return sheet.look;
}

function styleAt(look: SheetLook, row: number, column: number): CellStyle {
  const index = look.cells.get(lookKey(row, column));
  if (index === undefined) throw new Error(`no style at ${row},${column}`);
  return look.styles[index]!;
}

function singleSheet(styles: string, sheet: string): Uint8Array {
  const members: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': sheet,
  };
  const files: Zippable = {};
  for (const [path, xml] of Object.entries(members)) files[path] = strToU8(xml);
  return zipSync(files);
}

describe('readWorkbookSheets sheet look', () => {
  it('reads fill, font, alignment and size of a title band, ignoring the alpha byte', () => {
    const look = sheetLook('Budget');

    expect(styleAt(look, 0, 0)).toMatchObject({
      fill: '245A3C',
      color: 'FFFFFF',
      bold: true,
      size: 16,
      vertical: 'middle',
      indent: 1,
    });
  });

  it('keeps the fill of blank cells inside the grid without changing the CSV', () => {
    const sheet = readWorkbookSheets(styledWorkbook())[0]!;

    expect(sheet.csv.split('\n')[0]).toBe(STYLED_FIXTURE_TITLE + ',');
    expect(sheet.look?.cells.has(lookKey(0, 1))).toBe(true);
    expect(styleAt(sheet.look!, 0, 1).fill).toBe('245A3C');
  });

  it('reads bold, italic and a coloured font on body cells', () => {
    const look = sheetLook('Budget');

    expect(styleAt(look, 1, 0)).toMatchObject({ italic: true, color: '5B6573' });
    expect(styleAt(look, 3, 1)).toMatchObject({ color: '0000FF', align: 'right' });
    expect(styleAt(look, 5, 0)).toMatchObject({ bold: true, fill: '245A3C', color: 'FFFFFF' });
  });

  it('reads the horizontal alignment of header cells', () => {
    const look = sheetLook('Budget');

    expect(styleAt(look, 2, 0).align).toBe('left');
    expect(styleAt(look, 2, 1).align).toBe('right');
  });

  it('reads a medium rule under the header and a thin rule above the total', () => {
    const look = sheetLook('Budget');

    expect(styleAt(look, 2, 0).bottom).toEqual({ width: 2, line: 'solid', color: '245A3C' });
    expect(styleAt(look, 5, 0).top).toEqual({ width: 1, line: 'solid', color: '000000' });
  });

  it('reads thick, double and dashed edges and ignores the diagonal', () => {
    const style = styleAt(sheetLook('Notes'), 0, 0);

    expect(style.top).toEqual({ width: 3, line: 'solid', color: '112233' });
    expect(style.left).toEqual({ width: 3, line: 'double', color: '000000' });
    expect(style.right).toEqual({ width: 1, line: 'dashed', color: 'FF0000' });
    expect(style.bottom).toBeNull();
  });

  it('sizes columns from their widths and the default font digit width', () => {
    const look = sheetLook('Budget');

    expect(look.columnWidths).toEqual([240, 112, 69, 69]);
  });

  it('reads custom row heights in pixels and the default row height', () => {
    const look = sheetLook('Budget');

    expect(look.rowHeights.get(0)).toBe(43);
    expect(look.rowHeights.get(2)).toBe(29);
    expect(look.rowHeights.has(1)).toBe(false);
    expect(look.defaultRowHeight).toBe(20);
  });

  it('spans a merged title band across the formatted empty cells it covers', () => {
    const look = sheetLook('Budget');

    expect(look.merges).toEqual([{ row: 0, column: 0, rows: 1, columns: 4 }]);
  });

  it('clamps a merged range to the cells the grid holds', () => {
    const styles = `<styleSheet xmlns="${MAIN_NS}"><cellXfs count="1"><xf fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>`;
    const [sheet] = readWorkbookSheets(
      singleSheet(
        styles,
        `<worksheet xmlns="${MAIN_NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Title</t></is></c><c r="B1" t="inlineStr"><is><t>x</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>y</t></is></c></row></sheetData><mergeCells count="1"><mergeCell ref="A1:Z9"/></mergeCells></worksheet>`,
      ),
    );

    expect(sheet!.look!.merges).toEqual([{ row: 0, column: 0, rows: 2, columns: 2 }]);
  });

  it('reads frozen header rows and hidden gridlines', () => {
    const look = sheetLook('Budget');

    expect(look.frozenRows).toBe(3);
    expect(look.frozenColumns).toBe(0);
    expect(look.gridlines).toBe(false);
  });

  it('resolves a theme colour with its tint and an indexed colour', () => {
    const look = sheetLook('Notes');

    expect(styleAt(look, 0, 0).fill).toBe('7094D3');
    expect(styleAt(look, 0, 1).fill).toBe('FF0000');
  });

  it('reads wrapped, top-aligned text', () => {
    expect(styleAt(sheetLook('Notes'), 0, 0)).toMatchObject({ wrap: true, vertical: 'top' });
  });

  it('drops a font name and a colour that are not plain values', () => {
    const style = styleAt(sheetLook('Notes'), 0, 1);

    expect(style.family).toBeNull();
    expect(style.color).toBeNull();
  });

  it('gives a sheet with no styling no look at all', () => {
    const plain = readWorkbookSheets(styledWorkbook()).find((sheet) => sheet.name === 'Plain')!;

    expect(plain.look).toBeUndefined();
    expect('look' in plain).toBe(false);
    expect(plain.csv).toBe('Plain,Sheet');
  });

  it('gives a sheet whose styles only set a number format and the default font no look', () => {
    const styles = `<styleSheet xmlns="${MAIN_NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.00"/></numFmts><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color theme="1"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/><xf numFmtId="2" fontId="1" fillId="0" borderId="0" applyFont="1"/></cellXfs></styleSheet>`;
    const rows =
      '<row r="1"><c r="A1" s="1"><v>1.5</v></c><c r="B1" s="2"><v>2.5</v></c></row><row r="2"><c r="A2" t="inlineStr" s="2"><is><t>x</t></is></c></row>';
    const sheet = readWorkbookSheets(
      singleSheet(
        styles,
        `<worksheet xmlns="${MAIN_NS}"><sheetData>${rows}</sheetData></worksheet>`,
      ),
    )[0]!;

    expect(sheet.csv).toBe('1.50,2.50\nx,');
    expect(sheet.look).toBeUndefined();
  });

  it('keeps the values and formulas of a styled sheet', () => {
    const sheet = readWorkbookSheets(styledWorkbook())[0]!;

    expect(sheet.csv.split('\n')).toEqual([
      `${STYLED_FIXTURE_TITLE},`,
      `${STYLED_FIXTURE_NOTE},`,
      'Item,Amount',
      'Rent,"1,200.00"',
      'Food,400.50',
      'Total,"1,600.50"',
    ]);
    expect(sheet.formulas.get('B6')).toBe('=SUM(B4:B5)');
  });

  it('bounds the styled cells it keeps from a sheet of blank styled cells', () => {
    const rows: string[] = ['<row r="1"><c r="A1" t="inlineStr"><is><t>start</t></is></c></row>'];
    for (let row = 2; row <= 700; row += 1) {
      const cells: string[] = [];
      for (let column = 0; column < 100; column += 1) {
        cells.push(`<c r="${columnName(column)}${row}" s="1"/>`);
      }
      rows.push(`<row r="${row}">${cells.join('')}</row>`);
    }
    rows.push('<row r="701"><c r="CV701" t="inlineStr"><is><t>end</t></is></c></row>');
    const styles = `<styleSheet xmlns="${MAIN_NS}"><fills count="3"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/></patternFill></fill></fills><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0"/><xf fontId="0" fillId="2" borderId="0"/></cellXfs></styleSheet>`;
    const sheet = readWorkbookSheets(
      singleSheet(
        styles,
        `<worksheet xmlns="${MAIN_NS}"><sheetData>${rows.join('')}</sheetData></worksheet>`,
      ),
    )[0]!;

    expect(sheet.look?.cells.size).toBe(60_000);
  });
});

describe('readWorkbookSheets formatted empty rows and list choices', () => {
  it('draws the empty task rows of a template down to its declared dimension and keeps the CSV to the rows with text', () => {
    const [sheet] = readWorkbookSheets(templateWorkbook(6));

    expect(sheet!.csv).toBe(
      [`${TEMPLATE_FIXTURE_TITLE},,,,`, 'Owner,Task,Due date,Status,Open'].join('\n'),
    );
    expect(sheet!.look).toMatchObject({ rows: 8, columns: 5, frozenRows: 2 });
    expect(styleAt(sheet!.look!, 2, 0).fill).toBe('F2F6F5');
    expect(styleAt(sheet!.look!, 3, 3).fill).toBe('FFFFFF');
    expect(styleAt(sheet!.look!, 7, 4).fill).toBe('FFFFFF');
    expect(sheet!.look!.cells.has(lookKey(9, 0))).toBe(false);
    expect(sheet!.look!.cells.has(lookKey(17, 0))).toBe(false);
  });

  it('reaches past the last value only through cells whose format shows, without a dimension', () => {
    const styles = `<styleSheet xmlns="${MAIN_NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts><fills count="3"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEEFF"/></patternFill></fill></fills><cellXfs count="3"><xf fontId="0" fillId="0" borderId="0"/><xf fontId="0" fillId="2" borderId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>`;
    const [sheet] = readWorkbookSheets(
      singleSheet(
        styles,
        `<worksheet xmlns="${MAIN_NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c></row><row r="4"><c r="C4" s="1"/></row><row r="9"><c r="F9" s="2"/></row></sheetData></worksheet>`,
      ),
    );

    expect(sheet!.csv).toBe('Name');
    expect(sheet!.look).toMatchObject({ rows: 4, columns: 3 });
  });

  it('marks the cells of a shown list validation and skips hidden, non-list and rangeless ones', () => {
    const [sheet] = readWorkbookSheets(templateWorkbook(6));

    expect(sheet!.look!.lists).toEqual([{ row: 2, column: 3, rows: 6, columns: 1 }]);
  });

  it('clips a whole-column list to the drawn rows and keeps at most the bounded number of ranges', () => {
    const styles = `<styleSheet xmlns="${MAIN_NS}"><cellXfs count="1"><xf fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>`;
    const many = Array.from({ length: 1_200 }, (_, index) => `B${index + 1}`).join(' ');
    const [sheet] = readWorkbookSheets(
      singleSheet(
        styles,
        `<worksheet xmlns="${MAIN_NS}"><sheetData><row r="2"><c r="A2" t="inlineStr"><is><t>Status</t></is></c><c r="B2" t="inlineStr"><is><t>Open</t></is></c></row><row r="3"><c r="B3" t="inlineStr"><is><t>Done</t></is></c></row></sheetData><dataValidations count="2"><dataValidation type="list" sqref="B1:B1048576"><formula1>"Open,Done"</formula1></dataValidation><dataValidation type="list" sqref="${many}"><formula1>"Open,Done"</formula1></dataValidation></dataValidations></worksheet>`,
      ),
    );

    expect(sheet!.look!.lists[0]).toEqual({ row: 0, column: 1, rows: 2, columns: 1 });
    expect(sheet!.look!.lists).toHaveLength(3);
    expect(sheet!.look!.rows).toBe(2);
  });
});

function columnName(index: number): string {
  const first = Math.floor(index / 26);
  const second = index % 26;
  return (first > 0 ? String.fromCharCode(64 + first) : '') + String.fromCharCode(65 + second);
}
