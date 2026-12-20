import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from '@agiworkforce/unified-chat/tabular';

import { buildWorkbook, exactCellNumber, isNumericCellText } from './managed-workbook-builder';

async function firstSheet(rows: (string | number)[][]): Promise<string> {
  const zip = await JSZip.loadAsync(await buildWorkbook([{ name: 'Data', rows }]));
  return zip.file('xl/worksheets/sheet1.xml')!.async('string');
}

describe('workbook cells written from strings', () => {
  it('writes a string holding a decimal number as a numeric cell', async () => {
    const xml = await firstSheet([['42', '-3.5', '0.25', ' 18 ']]);

    expect(xml).toContain('<c r="A1"><v>42</v></c>');
    expect(xml).toContain('<c r="B1"><v>-3.5</v></c>');
    expect(xml).toContain('<c r="C1"><v>0.25</v></c>');
    expect(xml).toContain('<c r="D1"><v>18</v></c>');
  });

  it('keeps a code with leading zeros as text', async () => {
    const xml = await firstSheet([['007', '00123']]);

    expect(xml).toContain('<c r="A1" t="inlineStr"><is><t xml:space="preserve">007</t></is></c>');
    expect(xml).toContain('<c r="B1" t="inlineStr"><is><t xml:space="preserve">00123</t></is></c>');
  });

  it('keeps number-like text that is not a plain amount as text', async () => {
    const xml = await firstSheet([['2026-02-30', '1e5', '1,200', '+4', '12.']]);

    for (const column of ['A', 'B', 'C', 'E']) {
      expect(xml).toMatch(new RegExp(`<c r="${column}1" t="inlineStr">`));
    }
    // Text that starts like a formula is quote-prefixed so it stays text when re-entered.
    expect(xml).toMatch(/<c r="D1" s="\d+" t="inlineStr"><is><t xml:space="preserve">\+4<\/t>/);
  });

  it('keeps a long digit string as text so no digit is lost', async () => {
    const xml = await firstSheet([['12345678901234567890', '9007199254740993']]);

    expect(xml).toContain(
      '<c r="A1" t="inlineStr"><is><t xml:space="preserve">12345678901234567890</t></is></c>',
    );
    expect(xml).toContain(
      '<c r="B1" t="inlineStr"><is><t xml:space="preserve">9007199254740993</t></is></c>',
    );
  });

  it('keeps a digit string of twelve or more digits as text so it does not open in scientific notation', async () => {
    const xml = await firstSheet([['4006381333931', '123456789012', '12345678901']]);

    expect(xml).toContain(
      '<c r="A1" t="inlineStr"><is><t xml:space="preserve">4006381333931</t></is></c>',
    );
    expect(xml).toContain(
      '<c r="B1" t="inlineStr"><is><t xml:space="preserve">123456789012</t></is></c>',
    );
    expect(xml).toContain('<c r="C1"><v>12345678901</v></c>');
  });

  it('keeps negative zero as text', async () => {
    const xml = await firstSheet([['-0']]);

    expect(xml).toMatch(
      /<c r="A1" s="\d+" t="inlineStr"><is><t xml:space="preserve">-0<\/t><\/is><\/c>/,
    );
  });

  it('still writes numbers as numbers and formulas as formulas, with their value', async () => {
    const xml = await firstSheet([[3, '=A1*2', '=NOW()']]);

    expect(xml).toContain('<c r="A1"><v>3</v></c>');
    expect(xml).toContain('<c r="B1"><f>A1*2</f><v>6</v></c>');
    expect(xml).toContain('<c r="C1"><f>NOW()</f></c>');
  });
});

async function shownSheet(
  rows: (string | number)[][],
  columnFormats?: { column: string; format: string }[],
): Promise<string> {
  const bytes = await buildWorkbook([
    { name: 'Budget', rows, ...(columnFormats ? { columnFormats } : {}) },
  ]);
  return readWorkbookSheets(new Uint8Array(bytes))[0]!.csv;
}

describe('workbook number formats', () => {
  it('reads the budget back as written, with the total as a formula in the same format', async () => {
    const bytes = await buildWorkbook([
      {
        name: 'Budget',
        rows: [
          ['Category', 'Amount'],
          ['Rent', '1200'],
          ['Food', '400.50'],
          ['Total', '=SUM(B2:B3)'],
        ],
      },
    ]);
    const [sheet] = readWorkbookSheets(new Uint8Array(bytes));

    expect(sheet!.csv).toBe('Category,Amount\nRent,1200\nFood,400.50\nTotal,"1,600.50"');
    expect(sheet!.formulas.get('B4')).toBe('=SUM(B2:B3)');
  });

  it('keeps whole numbers whole and text as text', async () => {
    expect(
      await shownSheet([
        ['Item', 'Count'],
        ['Mugs', '3'],
        ['Plates', 12],
      ]),
    ).toBe('Item,Count\nMugs,3\nPlates,12');
  });

  it('shows percentages, currency and dates in the form they were written', async () => {
    expect(
      await shownSheet([
        ['Rate', 'Price', 'Due'],
        ['15%', '$1,200.50', '2026-11-26'],
      ]),
    ).toBe('Rate,Price,Due\n15%,"$1,200.50",2026-11-26');
  });

  it('applies a stated column format to JSON numbers and to the formulas that read them', async () => {
    expect(
      await shownSheet(
        [
          ['Category', 'Amount'],
          ['Rent', 1200],
          ['Food', 400.5],
          ['Total', '=B2+B3'],
        ],
        [{ column: 'B', format: '#,##0.00' }],
      ),
    ).toBe('Category,Amount\nRent,"1,200.00"\nFood,400.50\nTotal,"1,600.50"');
  });

  it('writes a header that looks like a number as text', async () => {
    const xml = await firstSheet([
      ['Region', 'Name', '2026'],
      ['North', 'Ada', 5],
    ]);

    expect(xml).toContain('<c r="C1" t="inlineStr"><is><t xml:space="preserve">2026</t></is></c>');
    expect(xml).toContain('<c r="C2"><v>5</v></c>');
  });
});

describe('isNumericCellText', () => {
  it('accepts canonical decimals of up to eleven digits that read back as written', () => {
    expect(isNumericCellText('12345678901')).toBe(true);
    expect(isNumericCellText('123456789012')).toBe(false);
    expect(isNumericCellText('123456789012345')).toBe(false);
    expect(isNumericCellText('0.000123')).toBe(true);
    expect(isNumericCellText('1234567890123456')).toBe(false);
    expect(isNumericCellText('-0.5')).toBe(true);
    expect(isNumericCellText('3.10')).toBe(false);
    expect(isNumericCellText('0012')).toBe(false);
  });
});

describe('exactCellNumber', () => {
  it('reads canonical decimals up to fifteen significant digits', () => {
    expect(exactCellNumber('123456789012345')).toBe(123456789012345);
    expect(exactCellNumber('3.10')).toBe(3.1);
    expect(exactCellNumber('1234567890123456')).toBeUndefined();
    expect(exactCellNumber('0012')).toBeUndefined();
  });
});

describe('the value axis of a chart in a built workbook', () => {
  async function chartXml(
    type: 'line' | 'bar' | 'pie',
    values: number[],
    columnFormats?: { column: string; format: string }[],
  ): Promise<string> {
    const rows: (string | number)[][] = [
      ['Month', 'Revenue'],
      ...values.map((value, index): (string | number)[] => [`M${index + 1}`, value]),
    ];
    const zip = await JSZip.loadAsync(
      await buildWorkbook([
        {
          name: 'Data',
          rows,
          columnFormats,
          chart: {
            type,
            title: 'Revenue',
            categoryColumn: 'A',
            valueColumn: 'B',
            firstRow: 2,
            lastRow: rows.length,
          },
        },
      ]),
    );
    return zip.file('xl/charts/chart1.xml')!.async('string');
  }

  const minimum = (xml: string): number | null => {
    const match = /<c:valAx>[\s\S]*?<c:min val="([^"]+)"\/>[\s\S]*?<\/c:valAx>/.exec(xml);
    return match ? Number(match[1]) : null;
  };

  it('fits a line to its data even when the series grows by more than a sixth of its top value', async () => {
    const floor = minimum(await chartXml('line', [1240, 1310, 1180, 1620, 1890, 2140]));
    expect(floor).not.toBeNull();
    expect(floor!).toBeGreaterThan(0);
    expect(floor!).toBeLessThanOrEqual(1180);
  });

  it('fits a flat-looking line, a rate near one, without dropping below zero', async () => {
    const floor = minimum(await chartXml('line', [0.888, 0.897, 0.914, 0.911]));
    expect(floor!).toBeGreaterThan(0.8);
    expect(minimum(await chartXml('line', [2, 40, 90]))).toBe(0);
  });

  it('starts a bar chart at zero', async () => {
    expect(minimum(await chartXml('bar', [1240, 1310, 1180, 1620, 1890, 2140]))).toBe(0);
  });

  it('leaves a pie chart without a value axis', async () => {
    expect(await chartXml('pie', [3, 4, 5])).not.toContain('<c:valAx>');
  });
});
