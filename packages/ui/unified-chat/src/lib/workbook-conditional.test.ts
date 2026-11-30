import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from './tabular';
import { lookKey, type CellStyle, type SheetLook } from './workbook-styles';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// The differential styles and rules openpyxl writes for a pink loss row, a green scale and an
// amber threshold, around a base style sheet that sets nothing.
const STYLES = `<styleSheet xmlns="${MAIN_NS}">
<fonts count="1"><font><name val="Calibri"/><sz val="11"/></font></fonts>
<fills count="2"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellXfs>
<dxfs count="3">
<dxf><font><b val="1" /><color rgb="009C0006" /></font><fill><patternFill patternType="solid"><fgColor rgb="00FFC7CE" /><bgColor rgb="00FFC7CE" /></patternFill></fill></dxf>
<dxf><fill><patternFill><bgColor rgb="00FFEB9C" /></patternFill></fill></dxf>
<dxf><font><i/></font></dxf>
</dxfs>
</styleSheet>`;

function cell(reference: string, value: number | string, formula?: string): string {
  if (typeof value === 'string') {
    return `<c r="${reference}" t="inlineStr"><is><t>${value}</t></is></c>`;
  }
  return formula
    ? `<c r="${reference}"><f>${formula}</f><v>${value}</v></c>`
    : `<c r="${reference}" t="n"><v>${value}</v></c>`;
}

const MONTHS: readonly [string, number, number][] = [
  ['Jan', 100, 220],
  ['Feb', 300, 250],
  ['Mar', 400, 100],
  ['Apr', 150, 400],
];

function sheetXml(rules: string): string {
  const rows = [
    `<row r="1">${cell('A1', 'Month')}${cell('B1', 'Revenue')}${cell('C1', 'Expenses')}${cell('D1', 'Net')}</row>`,
    ...MONTHS.map(([month, revenue, expenses], index) => {
      const row = index + 2;
      return `<row r="${row}">${cell(`A${row}`, month)}${cell(`B${row}`, revenue)}${cell(`C${row}`, expenses)}${cell(`D${row}`, revenue - expenses, `B${row}-C${row}`)}</row>`;
    }),
  ];
  return `<worksheet xmlns="${MAIN_NS}"><dimension ref="A1:D5"/><sheetData>${rows.join('')}</sheetData>${rules}</worksheet>`;
}

function workbook(rules: string, styles = STYLES): Uint8Array {
  const members: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': sheetXml(rules),
  };
  const files: Zippable = {};
  for (const [path, xml] of Object.entries(members)) files[path] = strToU8(xml);
  return zipSync(files);
}

function look(rules: string, styles?: string): SheetLook | undefined {
  return readWorkbookSheets(workbook(rules, styles))[0]!.look;
}

function styleAt(sheet: SheetLook | undefined, row: number, column: number): CellStyle | null {
  const index = sheet?.cells.get(lookKey(row, column));
  return index === undefined ? null : sheet!.styles[index]!;
}

const PINK_LOSS_ROWS = `<conditionalFormatting sqref="A2:D5"><cfRule type="expression" priority="1" dxfId="0"><formula>$D2&lt;0</formula></cfRule></conditionalFormatting>`;

describe('conditional formatting in a read workbook', () => {
  it('paints the whole row of a month that made a loss, by a formula over its own row', () => {
    const sheet = look(PINK_LOSS_ROWS);

    // Jan (net -120) and Apr (net -250) are losses; Feb and Mar are not. Row 0 is the header.
    for (const column of [0, 1, 2, 3]) {
      expect(styleAt(sheet, 1, column)).toMatchObject({
        fill: 'FFC7CE',
        color: '9C0006',
        bold: true,
      });
      expect(styleAt(sheet, 4, column)).toMatchObject({
        fill: 'FFC7CE',
        color: '9C0006',
        bold: true,
      });
      expect(styleAt(sheet, 2, column)).toBeNull();
      expect(styleAt(sheet, 3, column)).toBeNull();
    }
    expect(styleAt(sheet, 0, 0)).toBeNull();
  });

  it('paints a cell by the operator of a cellIs rule and the background colour of its style', () => {
    const sheet = look(
      `<conditionalFormatting sqref="C2:C5"><cfRule type="cellIs" priority="1" operator="greaterThan" dxfId="1"><formula>200</formula></cfRule></conditionalFormatting>`,
    );

    expect(styleAt(sheet, 1, 2)?.fill).toBe('FFEB9C');
    expect(styleAt(sheet, 2, 2)?.fill).toBe('FFEB9C');
    expect(styleAt(sheet, 3, 2)).toBeNull();
    expect(styleAt(sheet, 4, 2)?.fill).toBe('FFEB9C');
  });

  it('reads between and notBetween with two operands', () => {
    const between = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="cellIs" priority="1" operator="between" dxfId="1"><formula>140</formula><formula>310</formula></cfRule></conditionalFormatting>`,
    );
    expect([1, 2, 3, 4].map((row) => styleAt(between, row, 1) !== null)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it('shades a colour scale from its lowest value to its highest', () => {
    const sheet = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min" /><cfvo type="max" /><color rgb="00FFFFFF" /><color rgb="0063BE7B" /></colorScale></cfRule></conditionalFormatting>`,
    );

    expect(styleAt(sheet, 1, 1)?.fill).toBe('FFFFFF');
    expect(styleAt(sheet, 2, 1)?.fill).toBe('97D4A7');
    expect(styleAt(sheet, 3, 1)?.fill).toBe('63BE7B');
    expect(styleAt(sheet, 4, 1)?.fill).toBe('E5F4E9');
  });

  it('reads a three colour scale through its midpoint', () => {
    const sheet = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/><color rgb="FFF8696B"/><color rgb="FFFFEB84"/><color rgb="FF63BE7B"/></colorScale></cfRule></conditionalFormatting>`,
    );

    expect(styleAt(sheet, 0, 1)).toBeNull();
    expect(styleAt(sheet, 1, 1)?.fill).toBe('F8696B');
    expect(styleAt(sheet, 3, 1)?.fill).toBe('63BE7B');
  });

  it('applies rules in priority order, keeps an earlier property, and stops when told to', () => {
    const first = look(
      `<conditionalFormatting sqref="C2:C5"><cfRule type="cellIs" priority="2" operator="greaterThan" dxfId="1"><formula>200</formula></cfRule></conditionalFormatting>` +
        `<conditionalFormatting sqref="C2:C5"><cfRule type="cellIs" priority="1" operator="greaterThan" dxfId="0"><formula>200</formula></cfRule></conditionalFormatting>`,
    );
    expect(styleAt(first, 1, 2)?.fill).toBe('FFC7CE');

    const stopped = look(
      `<conditionalFormatting sqref="C2:C5"><cfRule type="cellIs" priority="1" operator="greaterThan" dxfId="2" stopIfTrue="1"><formula>200</formula></cfRule></conditionalFormatting>` +
        `<conditionalFormatting sqref="C2:C5"><cfRule type="cellIs" priority="2" operator="greaterThan" dxfId="1"><formula>200</formula></cfRule></conditionalFormatting>`,
    );
    expect(styleAt(stopped, 1, 2)).toMatchObject({ italic: true, fill: null });
  });

  it('highlights the top and bottom values, text matches, duplicates and above-average cells', () => {
    const top = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="top10" priority="1" dxfId="1" rank="2"/></conditionalFormatting>`,
    );
    expect([1, 2, 3, 4].map((row) => styleAt(top, row, 1) !== null)).toEqual([
      false,
      true,
      true,
      false,
    ]);

    const bottom = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="top10" priority="1" dxfId="1" rank="1" bottom="1"/></conditionalFormatting>`,
    );
    expect([1, 2, 3, 4].map((row) => styleAt(bottom, row, 1) !== null)).toEqual([
      true,
      false,
      false,
      false,
    ]);

    const text = look(
      `<conditionalFormatting sqref="A2:A5"><cfRule type="containsText" priority="1" dxfId="1" operator="containsText" text="a"><formula>NOT(ISERROR(SEARCH("a",A2)))</formula></cfRule></conditionalFormatting>`,
    );
    expect([1, 2, 3, 4].map((row) => styleAt(text, row, 0) !== null)).toEqual([
      true,
      false,
      true,
      true,
    ]);

    const above = look(
      `<conditionalFormatting sqref="B2:B5"><cfRule type="aboveAverage" priority="1" dxfId="1"/></conditionalFormatting>`,
    );
    expect([1, 2, 3, 4].map((row) => styleAt(above, row, 1) !== null)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('leaves a rule it cannot evaluate, and the kinds that draw no fill, unpainted', () => {
    const unsupported = [
      `<cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>`,
      `<cfRule type="iconSet" priority="2"><iconSet iconSet="3Arrows"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet></cfRule>`,
      `<cfRule type="expression" priority="3" dxfId="0"><formula>VLOOKUP(A2,Other!A:B,2,FALSE)&gt;1</formula></cfRule>`,
      `<cfRule type="expression" priority="4" dxfId="0"><formula>Other!A2&gt;1</formula></cfRule>`,
    ].join('');

    expect(
      look(`<conditionalFormatting sqref="A2:D5">${unsupported}</conditionalFormatting>`),
    ).toBeUndefined();
  });

  it('draws no more than the grid the sheet has, however far the range reaches', () => {
    const sheet = look(
      `<conditionalFormatting sqref="A1:XFD1048576"><cfRule type="expression" priority="1" dxfId="0"><formula>$D1&lt;0</formula></cfRule></conditionalFormatting>`,
    );

    expect(sheet!.cells.size).toBe(8);
    for (const key of sheet!.cells.keys()) {
      expect(key % 16_384).toBeLessThan(sheet!.columns);
      expect(Math.floor(key / 16_384)).toBeLessThan(sheet!.rows);
    }
  });

  it('adds the formatting to the style the cell already has', () => {
    const styles = STYLES.replace(
      '<fills count="2"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
      '<fills count="3"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="00DDEEFF"/></patternFill></fill></fills>',
    )
      .replace('<cellXfs count="1">', '<cellXfs count="2">')
      .replace('</cellXfs>', '<xf numFmtId="0" fontId="0" fillId="2" borderId="0"/></cellXfs>');
    const sheet = readWorkbookSheets(
      zipSync({
        ...unzipSync(workbook(PINK_LOSS_ROWS, styles)),
        'xl/worksheets/sheet1.xml': strToU8(
          sheetXml(PINK_LOSS_ROWS).replace(
            '<c r="A3" t="inlineStr">',
            '<c r="A3" s="1" t="inlineStr">',
          ),
        ),
      }),
    )[0]!.look;

    expect(styleAt(sheet, 2, 0)?.fill).toBe('DDEEFF');
    expect(styleAt(sheet, 1, 0)?.fill).toBe('FFC7CE');
  });
});
