import { createHash } from 'node:crypto';
import type { E2BExecutor } from '@/lib/e2b/types';
import { verifyManagedOfficePackage } from './managed-office-preservation';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { readWorkbookSheets } from '@agiworkforce/unified-chat/tabular';

import {
  openAIWireRequestToChatRequest,
  resolveOpenAICompletionsCompatDefaults,
} from '@agiworkforce/provider-protocol';
import { translateChatRequestToResponses } from '@agiworkforce/providers-openai';
import { requireProviderDefaultModel } from '@agiworkforce/types';

import {
  createManagedOfficeFileToolDefinition,
  generateManagedOfficeFile,
} from './managed-office-file-service';

describe('managed Office file service', () => {
  it('offers one path-free DOCX/PPTX tool definition', () => {
    const definition = createManagedOfficeFileToolDefinition();
    const serialized = JSON.stringify(definition);

    expect(definition.function.name).toBe('create_office_file');
    expect(serialized).toContain('docx');
    expect(serialized).toContain('pptx');
    expect(serialized).toContain('xlsx');
    expect(serialized).toContain('csv');
    expect(serialized).not.toMatch(/file[_ ]?path|directory|host path/i);
  });

  it('rejects host paths and oversized document content', async () => {
    await expect(
      generateManagedOfficeFile({
        format: 'docx',
        filename: '/tmp/report.docx',
        title: 'Quarterly report',
        content: 'Safe content',
      }),
    ).resolves.toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. filename: Use a file name only, with no folder or control characters.',
    });

    await expect(
      generateManagedOfficeFile({
        format: 'docx',
        filename: 'report.docx',
        title: 'Quarterly report',
        content: 'x'.repeat(100_001),
      }),
    ).resolves.toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. content: Too big: expected string to have <=100000 characters.',
    });
  });

  it('creates a real DOCX package with the requested content', async () => {
    const result = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'launch-brief',
      title: 'Launch brief',
      content: '# Priorities\n\n- Website\n- Mobile\n\nShip the real behavior.',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filename).toBe('launch-brief.docx');
    expect(result.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(result.data.subarray(0, 2).toString()).toBe('PK');

    const archive = await JSZip.loadAsync(result.data);
    const documentXml = await archive.file('word/document.xml')?.async('string');
    const stylesXml = await archive.file('word/styles.xml')?.async('string');
    const numberingXml = await archive.file('word/numbering.xml')?.async('string');
    expect(documentXml).toContain('Launch brief');
    expect(documentXml).toContain('Website');
    expect(documentXml).toContain('Ship the real behavior.');
    expect(documentXml).toMatch(/<w:pgSz[^>]*w:w="12240"[^>]*w:h="15840"/);
    expect(documentXml).toMatch(
      /<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"[^>]*w:header="708"[^>]*w:footer="708"/,
    );
    expect(stylesXml).toMatch(/<w:style[^>]*w:styleId="Heading1"[\s\S]*?<w:sz w:val="32"/);
    expect(stylesXml).toMatch(/<w:style[^>]*w:styleId="Heading1"[\s\S]*?<w:color w:val="2E74B5"/);
    expect(numberingXml).toMatch(/<w:numFmt w:val="bullet"/);
    expect(numberingXml).toMatch(/<w:ind w:left="720" w:hanging="360"/);
    expect(numberingXml).toMatch(/<w:spacing w:after="160" w:line="280"/);
  });

  it('writes the document title once when the content repeats it as its first heading', async () => {
    const result = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'inventory',
      title: 'Inventory Summary',
      content: ['# **Inventory Summary**', '', 'Red units: 2', '', '## Inventory Summary'].join(
        '\n',
      ),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const archive = await JSZip.loadAsync(result.data);
    const documentXml = (await archive.file('word/document.xml')?.async('string')) ?? '';
    expect(documentXml.match(/Inventory Summary/g)).toHaveLength(2);
    expect(documentXml).toContain('Red units: 2');
  });

  describe('a contents section in DOCX content', () => {
    async function documentXml(content: string): Promise<string> {
      const result = await generateManagedOfficeFile({
        format: 'docx',
        filename: 'guide',
        title: 'Onboarding guide',
        content,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return '';
      const archive = await JSZip.loadAsync(result.data);
      return (await archive.file('word/document.xml')?.async('string')) ?? '';
    }

    it('becomes a real Word contents field over the headings, not a typed list', async () => {
      const xml = await documentXml(
        [
          '## Table of contents',
          '',
          '- Welcome',
          '- First week',
          '',
          '## Welcome',
          'Glad you are here.',
          '',
          '## First week',
          'Meet the team.',
        ].join('\n'),
      );

      expect(xml).toMatch(/<w:instrText[^>]*>TOC [^<]*\\o &quot;1-3&quot;/);
      expect(xml).toContain('w:fldCharType="begin"');
      expect(xml).toContain('w:fldCharType="end"');
      expect(xml.match(/Glad you are here\./g)).toHaveLength(1);
      // The typed stand-in list is replaced, so each heading is named by its own heading and
      // by its entry in the field, and nowhere else.
      expect(xml.match(/First week/g)).toHaveLength(2);
      expect(xml.match(/<w:t[^>]*>Table of contents<\/w:t>/gi)).toHaveLength(1);
    });

    it('keeps a list under a Contents heading that is not the document headings', async () => {
      const xml = await documentXml(
        ['## Contents', '', '- Two cables', '- One charger', '', '## Setup', 'Plug it in.'].join(
          '\n',
        ),
      );

      expect(xml).toContain('Two cables');
      expect(xml).toContain('One charger');
      expect(xml).not.toMatch(/<w:instrText[^>]*>TOC /);
    });

    it('keeps a real list after a Table of contents heading when its items are not headings', async () => {
      const xml = await documentXml(
        ['## Table of contents', '', '- Setup', '- Two cables', '', '## Setup', 'Plug it in.'].join(
          '\n',
        ),
      );

      expect(xml).toMatch(/<w:instrText[^>]*>TOC /);
      expect(xml).toContain('Two cables');
    });

    it('keeps the list that follows a [TOC] marker', async () => {
      const xml = await documentXml(
        ['[TOC]', '', '- Setup', '', '## Setup', 'Plug it in.'].join('\n'),
      );

      expect(xml).toMatch(/<w:instrText[^>]*>TOC /);
      expect(xml.match(/<w:t[^>]*>Setup<\/w:t>/g)?.length).toBeGreaterThanOrEqual(3);
    });

    it('accepts a [TOC] marker line', async () => {
      const xml = await documentXml(['[TOC]', '', '## Welcome', 'Hello.'].join('\n'));

      expect(xml).toMatch(/<w:instrText[^>]*>\s*TOC /);
      expect(xml).not.toContain('[TOC]');
    });

    it('writes no field when the content names none', async () => {
      const xml = await documentXml(['## Welcome', 'Hello.'].join('\n'));

      expect(xml).not.toMatch(/<w:instrText[^>]*>TOC /);
    });
  });

  it('turns a pipe table in DOCX content into a real Word table', async () => {
    const result = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'cost-report',
      title: 'Cost report',
      content: [
        '# Vendors',
        '',
        '| Vendor | Region | Annual cost |',
        '| --- | --- | --- |',
        '| Halcyon Supply | EMEA | 88400 |',
        '| Ridgeway Labs | APAC | 13975 |',
        '',
        'Totals exclude tax.',
      ].join('\n'),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const archive = await JSZip.loadAsync(result.data);
    const documentXml = (await archive.file('word/document.xml')?.async('string')) ?? '';
    const table = /<w:tbl>[\s\S]*?<\/w:tbl>/.exec(documentXml)?.[0] ?? '';

    expect(table).not.toBe('');
    expect(table.match(/<w:tr\b/g)).toHaveLength(3);
    expect(table).toContain('Annual cost');
    expect(table).toContain('Ridgeway Labs');
    expect(table).not.toContain('---');
    expect(documentXml).toContain('Totals exclude tax.');
  });

  it('creates an XLSX workbook with named sheets, evaluated formula receipts and a chart part', async () => {
    const execution = recalculationFixture();
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'quarterly',
        title: 'Quarterly numbers',
        sheets: [
          {
            name: 'Sales',
            rows: [
              ['Month', 'Units', 'Price', 'Total'],
              ['Jan', 120, 12.5, '=B2*C2'],
              ['Feb', 140, 12.5, '=B3*C3'],
              ['Grand total', '', '', '=SUM(D2:D3)'],
            ],
          },
          {
            name: 'Regions',
            rows: [
              ['Region', 'Revenue'],
              ['North', 4100],
              ['South', 5200],
            ],
            chart: {
              type: 'bar',
              title: 'Revenue by region',
              category_column: 'A',
              value_column: 'B',
              first_row: 2,
              last_row: 3,
            },
          },
        ],
      },
      { executor: async () => execution.executor },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filename).toBe('quarterly.xlsx');
    expect(result.verification).toMatchObject({ recalculation: 'calculated', render: 'not_run' });
    expect(execution.commands()).toBe(0);
    expect(result.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    const archive = await JSZip.loadAsync(result.data);
    const workbook = (await archive.file('xl/workbook.xml')?.async('string')) ?? '';
    expect(workbook).toContain('name="Sales"');
    expect(workbook).toContain('name="Regions"');

    const sales = (await archive.file('xl/worksheets/sheet1.xml')?.async('string')) ?? '';
    expect(sales).toContain('<f>B2*C2</f><v>1500</v>');
    expect(sales).toContain('<f>SUM(D2:D3)</f><v>3250</v>');
    expect(sales).toContain('<t xml:space="preserve">Month</t>');

    const chart = (await archive.file('xl/charts/chart1.xml')?.async('string')) ?? null;
    expect(chart).toBeNull();
    const regionsChart = (await archive.file('xl/charts/chart2.xml')?.async('string')) ?? '';
    expect(regionsChart).toContain('<c:barChart>');
    expect(regionsChart).toContain('Revenue by region');
    expect(regionsChart).toContain('&apos;Regions&apos;!$A$2:$A$3');
    expect(await archive.file('xl/drawings/drawing2.xml')?.async('string')).toContain(
      'graphicFrame',
    );
    const regions = (await archive.file('xl/worksheets/sheet2.xml')?.async('string')) ?? '';
    expect(regions).toContain('<drawing r:id="rId1"/>');
  });

  it('creates a real PDF and a real CSV', async () => {
    const pdf = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'summary',
      title: 'Q3 summary',
      content: '# Results\n\nRevenue grew.\n\n- Retention held\n',
    });

    expect(pdf.ok).toBe(true);
    if (!pdf.ok) return;
    expect(pdf.filename).toBe('summary.pdf');
    expect(pdf.mimeType).toBe('application/pdf');
    expect(pdf.data.subarray(0, 5).toString()).toBe('%PDF-');

    const csv = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'regions',
      title: 'Regions',
      rows: [
        ['region', 'revenue'],
        ['north, upper', 4100],
      ],
    });

    expect(csv.ok).toBe(true);
    if (!csv.ok) return;
    expect(csv.filename).toBe('regions.csv');
    expect(csv.mimeType).toBe('text/csv');
    expect(csv.data.toString('utf8')).toBe('region,revenue\n"north, upper",4100\n');
  });

  it('creates a real PPTX package with editable slide text', async () => {
    const result = await generateManagedOfficeFile({
      format: 'pptx',
      filename: 'release-plan.pptx',
      title: 'Release plan',
      slides: [
        {
          title: 'Release order',
          bullets: ['Website first', 'Mobile second', 'Desktop third'],
          speaker_notes: 'Keep lower-priority surfaces out of this release.',
        },
        {
          title: 'Definition of done',
          bullets: ['Real behavior', 'Focused tests', 'Verified build'],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filename).toBe('release-plan.pptx');
    expect(result.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    expect(result.data.subarray(0, 2).toString()).toBe('PK');

    const archive = await JSZip.loadAsync(result.data);
    expect(archive.file('ppt/presentation.xml')).not.toBeNull();
    const firstSlideXml = await archive.file('ppt/slides/slide1.xml')?.async('string');
    expect(firstSlideXml).toContain('Release order');
    expect(firstSlideXml).toContain('Website first');
    expect(firstSlideXml).toContain('Desktop third');
    expect(firstSlideXml).toContain('16181D');
    const secondSlideXml = await archive.file('ppt/slides/slide2.xml')?.async('string');
    expect(secondSlideXml).toContain('Definition of done');
    for (const slideXml of [firstSlideXml, secondSlideXml]) {
      expect(slideXml).not.toContain('>AGI<');
      expect(slideXml).not.toMatch(/>\d+ \/ \d+</);
    }
  });
});

describe('CSV cells a spreadsheet would run as formulas', () => {
  it('writes them as text and leaves plain numbers alone', async () => {
    const result = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'cells.csv',
      title: 'Cells',
      rows: [
        ['Name', 'Value'],
        ['=HYPERLINK("https://x.test","go")', '-5'],
        ['+SUM(1,2)', '-12.50'],
        ['@cmd', -3],
        ['- a dash item', '10%'],
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.toString('utf8').split('\n')).toEqual([
      'Name,Value',
      `"'=HYPERLINK(""https://x.test"",""go"")",-5`,
      `"'+SUM(1,2)",-12.50`,
      "'@cmd,-3",
      "'- a dash item,10%",
      '',
    ]);
  });
});

describe('a file that replaces an earlier one', () => {
  it('carries a valid earlier file id and drops a malformed one without failing the file', async () => {
    const base = { format: 'csv', filename: 'data.csv', title: 'Data', rows: [['a'], ['1']] };
    const linked = await generateManagedOfficeFile({
      ...base,
      replaces_file_id: '22222222-2222-4222-8222-222222222222',
    });
    expect(linked).toMatchObject({
      ok: true,
      replacesFileId: '22222222-2222-4222-8222-222222222222',
    });
    const malformed = await generateManagedOfficeFile({ ...base, replaces_file_id: 'budget.xlsx' });
    expect(malformed.ok).toBe(true);
    if (malformed.ok) expect(malformed.replacesFileId).toBeUndefined();
  });
});

describe('a deck slide with a chart', () => {
  const months = ['Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6'];
  const subscribers = [40, 75, 120, 160, 210, 260];

  async function deck(chart: Record<string, unknown>, bullets: string[] = []) {
    const result = await generateManagedOfficeFile({
      format: 'pptx',
      filename: 'coffee-pitch.pptx',
      title: 'Coffee subscription pitch',
      slides: [
        { title: 'Neighborhood coffee subscription', bullets: ['Fresh beans every week'] },
        { title: 'Projected growth to 260 subscribers', bullets, chart },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    return { result, zip: await JSZip.loadAsync(result.data) };
  }

  it('writes a native bar chart with the figures, linked from the slide, and passes the package check', async () => {
    const { result, zip } = await deck({
      type: 'bar',
      title: 'Subscribers by month',
      categories: months,
      series: [{ name: 'Subscribers', values: subscribers }],
    });
    const charts = Object.keys(zip.files).filter((name) =>
      /^ppt\/charts\/chart\d+\.xml$/.test(name),
    );
    expect(charts).toHaveLength(1);
    const chart = await zip.file(charts[0]!)!.async('string');
    expect(chart).toContain('<c:barChart>');
    for (const [index, value] of subscribers.entries()) {
      expect(chart).toContain(`<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`);
    }
    expect(chart).toContain('Month 6');
    expect(chart).not.toContain('externalData');

    const slide = await zip.file('ppt/slides/slide2.xml')!.async('string');
    expect(slide).toContain('http://schemas.openxmlformats.org/drawingml/2006/chart');
    const rels = await zip.file('ppt/slides/_rels/slide2.xml.rels')!.async('string');
    expect(rels).toMatch(/relationships\/chart" Target="[^"]*charts\/chart\d+\.xml"/);
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain('drawingml.chart+xml');
    // No embedded object rides along; the package check refuses them.
    expect(Object.keys(zip.files).some((name) => name.startsWith('ppt/embeddings/'))).toBe(false);
    await expect(verifyManagedOfficePackage(result.data, 'pptx')).resolves.toBeTruthy();
  });

  it('draws line and pie charts, beside bullets when there are some', async () => {
    const line = await deck(
      {
        type: 'line',
        categories: months,
        series: [
          { name: 'Plan', values: subscribers },
          { name: 'Actual', values: [38, 80, 115, 170, 205, 270] },
        ],
      },
      ['Doubling every quarter'],
    );
    const lineChart = await line.zip
      .file(Object.keys(line.zip.files).find((name) => /charts\/chart\d+\.xml$/.test(name))!)!
      .async('string');
    expect(lineChart).toContain('<c:lineChart>');
    expect(lineChart).toContain('Actual');
    const slide = await line.zip.file('ppt/slides/slide2.xml')!.async('string');
    expect(slide).toContain('Doubling every quarter');

    const pie = await deck({
      type: 'pie',
      categories: ['Beans', 'Milk', 'Cups'],
      series: [{ name: 'Cost share', values: [60, 25, 15] }],
    });
    const pieChart = await pie.zip
      .file(Object.keys(pie.zip.files).find((name) => /charts\/chart\d+\.xml$/.test(name))!)!
      .async('string');
    expect(pieChart).toContain('<c:pieChart>');
  });

  it('refuses a chart whose values do not match its categories', async () => {
    const result = await generateManagedOfficeFile({
      format: 'pptx',
      filename: 'bad.pptx',
      title: 'Bad',
      slides: [
        {
          title: 'Growth',
          chart: { type: 'bar', categories: ['A', 'B'], series: [{ name: 'n', values: [1] }] },
        },
      ],
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid_office_file_request' });
    if (result.ok) return;
    expect(result.message).toMatch(/one value per category/);
  });

  it('still refuses a slide with neither bullets nor a chart', async () => {
    const result = await generateManagedOfficeFile({
      format: 'pptx',
      filename: 'empty.pptx',
      title: 'Empty',
      slides: [{ title: 'Nothing here' }],
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid_office_file_request' });
  });
});

describe('pptxgenjs never receives an image', () => {
  /**
   * `pptxgenjs` pulls in `image-size`, which has two unpatched CVSS-7.5
   * denial-of-service advisories (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq):
   * a crafted ICNS, JXL, or HEIF buffer spins its parser in an infinite loop
   * and permanently blocks the Node event loop. There is no fixed release.
   *
   * The advisories do not reach us because `image-size` is only invoked when
   * an image is added to a slide, and this generator only ever adds shapes and
   * text. That is a property of THIS FILE, not of the dependency, so it needs a
   * test: the moment someone adds a picture to a generated deck, an unpatched
   * remote DoS becomes reachable from whatever supplies that image.
   *
   * If this fails, do not delete it. Either keep images out of the generator,
   * or validate the buffer before it reaches pptxgenjs and re-assess the
   * dismissed Dependabot alerts.
   */
  it('adds no image to a generated deck', () => {
    // Resolved by marker, not process.cwd(): vitest runs from both the repo
    // root and apps/web, and import.meta.url throws under this transform.
    const root = existsSync(join(process.cwd(), 'db/neon'))
      ? process.cwd()
      : join(process.cwd(), 'apps/web');
    const source = readFileSync(join(root, 'lib/services/managed-office-file-service.ts'), 'utf8');
    const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(withoutComments).not.toMatch(/\.addImage\s*\(/);
    expect(withoutComments).not.toMatch(/\.addMedia\s*\(/);
  });
});

function recalculationFixture(cached = true) {
  let staged = Buffer.alloc(0);
  let commands = 0;
  const executor: E2BExecutor = {
    createFolder: async () => ({ ok: true, output: '' }),
    writeFile: async ({ content }) => {
      staged = Buffer.from(content, 'base64');
      return { ok: true, output: '' };
    },
    runCommand: async () => {
      commands += 1;
      return { ok: true, output: '', stdout: '', stderr: '', exitCode: 0 };
    },
    listFiles: async (directory) => [
      {
        path: `${directory}/input.xlsx`,
        name: 'input.xlsx',
        isDir: false,
        byteSize: staged.length,
      },
    ],
    readFileBytes: async () => {
      const zip = await JSZip.loadAsync(staged);
      const entry = zip.file('xl/worksheets/sheet1.xml')!;
      let xml = await entry.async('string');
      if (cached)
        xml = xml
          .replace('<f>B2*C2</f>', '<f>B2*C2</f><v>1500</v>')
          .replace('<f>B3*C3</f>', '<f>B3*C3</f><v>1750</v>')
          .replace('<f>SUM(D2:D3)</f>', '<f>SUM(D2:D3)</f><v>3250</v>');
      zip.file(entry.name, xml);
      return zip.generateAsync({ type: 'uint8array' });
    },
    runCode: async () => ({ ok: false, output: '', error: 'not used' }),
    dispose: async () => undefined,
  };
  return { executor, commands: () => commands };
}

describe('a budget tracker with formulas and a chart, made without a sandbox', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
  const salary = [4200, 4200, 4200, 4300, 4300, 4300];
  const rent = [1500, 1500, 1500, 1500, 1500, 1500];
  const groceries = [420, 390, 450, 410, 405, 430];
  const transport = [120, 135, 110, 140, 125, 130];
  const savings = [500, 500, 600, 600, 650, 650];
  const columns = ['B', 'C', 'D', 'E', 'F', 'G'];

  function request(withJuly = false) {
    const width = withJuly ? 7 : 6;
    const cols = [...columns, 'H'].slice(0, width);
    const pick = (values: number[]) => (withJuly ? [...values, values[5]!] : values);
    const total = withJuly ? 'I' : 'H';
    return {
      format: 'xlsx',
      filename: withJuly ? 'budget-tracker.xlsx' : 'budget-tracker.xlsx',
      title: 'Budget tracker',
      sheets: [
        {
          name: 'Budget',
          rows: [
            ['Category', ...(withJuly ? [...months, 'Jul'] : months), 'Total'],
            ['Salary', ...pick(salary), `=SUM(B2:${cols.at(-1)}2)`],
            ['Rent', ...pick(rent), `=SUM(B3:${cols.at(-1)}3)`],
            ['Groceries', ...pick(groceries), `=SUM(B4:${cols.at(-1)}4)`],
            ['Transport', ...pick(transport), `=SUM(B5:${cols.at(-1)}5)`],
            ['Savings', ...pick(savings), `=SUM(B6:${cols.at(-1)}6)`],
            [
              'Total outflows',
              ...cols.map((c) => `=SUM(${c}3:${c}6)`),
              `=SUM(${total}3:${total}6)`,
            ],
            ['Net balance', ...cols.map((c) => `=${c}2-${c}7`), `=${total}2-${total}7`],
            ['Status', ...cols.map((c) => `=IF(${c}8>=1600,"On track","Watch")`)],
          ],
          column_formats: [{ column: 'B', format: '$#,##0' }],
          chart: {
            type: 'line',
            title: 'Monthly net balance',
            categories: `B1:${cols.at(-1)}1`,
            series: [{ name: 'Net balance', values: `B8:${cols.at(-1)}8` }],
          },
        },
        {
          name: 'Summary',
          rows: [
            ['Measure', 'Value'],
            ['Net to date', `=Budget!${total}8`],
            ['Average net', `=ROUND(AVERAGE(Budget!B8:${cols.at(-1)}8),2)`],
          ],
        },
      ],
    };
  }

  function expectedNet(index: number): number {
    return (
      salary[index]! - (rent[index]! + groceries[index]! + transport[index]! + savings[index]!)
    );
  }

  const forbiddenExecutor = async () => {
    throw new Error('no sandbox may be asked for');
  };

  it('opens showing the right numbers, keeps every formula live and carries a native line chart', async () => {
    const result = await generateManagedOfficeFile(request(), { executor: forbiddenExecutor });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.notice).toBeUndefined();
    expect(result.verification?.recalculation).toBe('calculated');
    await expect(verifyManagedOfficePackage(result.data, 'xlsx')).resolves.toBeTruthy();

    const zip = await JSZip.loadAsync(result.data);
    const budget = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const cached = (reference: string) =>
      new RegExp(`<c r="${reference}"[^>]*><f>[^<]*</f><v>([^<]*)</v></c>`).exec(budget)?.[1];

    // Hand-computed, not read back from the calculator.
    expect(Number(cached('H2'))).toBe(25_500);
    expect(Number(cached('B7'))).toBe(1500 + 420 + 120 + 500);
    columns.forEach((column, index) => {
      expect(Number(cached(`${column}8`))).toBe(expectedNet(index));
    });
    const netTotal = [0, 1, 2, 3, 4, 5].reduce((sum, index) => sum + expectedNet(index), 0);
    expect(Number(cached('H8'))).toBe(netTotal);
    expect(budget).toContain(
      '<c r="B9" t="str"><f>IF(B8&gt;=1600,&quot;On track&quot;,&quot;Watch&quot;)</f><v>On track</v></c>',
    );

    const summary = await zip.file('xl/worksheets/sheet2.xml')!.async('string');
    expect(summary).toContain(`<f>Budget!H8</f><v>${netTotal}</v>`);
    expect(summary).toContain(`<v>${Math.round((netTotal / 6) * 100) / 100}</v>`);

    const chart = await zip.file('xl/charts/chart1.xml')!.async('string');
    expect(chart).toContain('<c:lineChart>');
    expect(chart).toContain('&apos;Budget&apos;!$B$1:$G$1');
    expect(chart).toContain('&apos;Budget&apos;!$B$8:$G$8');
    expect(chart).toContain('<c:pt idx="0"><c:v>Jan</c:v></c:pt>');
    expect(chart).toContain(`<c:pt idx="5"><c:v>${expectedNet(5)}</c:v></c:pt>`);
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain(
      '/xl/charts/chart1.xml',
    );

    const [sheet] = readWorkbookSheets(new Uint8Array(result.data));
    expect(sheet!.formulas.get('H2')).toBe('=SUM(B2:G2)');
    expect(sheet!.csv.split('\n')[1]).toContain('"$25,500"');
  });

  it('rebuilds with a July column whose totals and chart take in seven months', async () => {
    const result = await generateManagedOfficeFile(request(true), { executor: forbiddenExecutor });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const zip = await JSZip.loadAsync(result.data);
    const budget = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(budget).toContain('<f>SUM(B2:H2)</f><v>29800</v>');
    const chart = await zip.file('xl/charts/chart1.xml')!.async('string');
    expect(chart).toContain('<c:ptCount val="7"/>');
    expect(chart).toContain('<c:pt idx="6"><c:v>Jul</c:v></c:pt>');
  });

  it('refuses a chart range that is not one row or one column, or that does not match its labels', async () => {
    const bad = request();
    bad.sheets[0]!.chart = {
      type: 'bar',
      title: 'Net',
      categories: 'B1:G2',
      series: [{ name: 'Net', values: 'B8:F8' }],
    };
    const result = await generateManagedOfficeFile(bad);
    expect(result).toMatchObject({ ok: false, code: 'invalid_office_file_request' });
    if (result.ok) return;
    expect(result.message).toMatch(/categories and series are both needed|one row or one column/);
  });
});

describe('attached Office source offers', () => {
  it('offers the scoped input digest without exposing bytes or a filesystem location', () => {
    const bytes = Buffer.from('owned synthetic document bytes');
    const definition = createManagedOfficeFileToolDefinition('docx', [
      {
        filename: 'owned.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        base64: bytes.toString('base64'),
      },
    ]);
    const description = definition.function.parameters.properties.source.description;
    expect(description).toContain('owned.docx');
    expect(description).toContain(createHash('sha256').update(bytes).digest('hex'));
    expect(description).not.toContain(bytes.toString('base64'));
  });
});

describe('bounded existing Word document editing', () => {
  async function source(content = 'Replace this exact phrase.') {
    const file = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'original.docx',
      title: 'Original',
      content,
    });
    if (!file.ok) throw new Error(file.message);
    const zip = await JSZip.loadAsync(file.data);
    zip.file('customXml/preserved.xml', '<preserved>original bytes</preserved>');
    const data = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      data,
      zip,
      sha256: createHash('sha256').update(data).digest('hex'),
      filename: 'original.docx',
      mimeType: file.mimeType,
      base64: data.toString('base64'),
    };
  }

  it('preserves every unrelated package part and original input bytes', async () => {
    const input = await source();
    const before = Buffer.from(input.data);
    const result = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'edited.docx',
        title: 'Edited',
        source: {
          filename: input.filename,
          sha256: input.sha256,
          replacements: [
            {
              find: 'Replace this exact phrase.',
              replace: 'Updated & safely escaped.',
              expectedMatches: 1,
            },
          ],
        },
      },
      { attachments: [input] },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = await JSZip.loadAsync(result.data);
    expect(await after.file('word/document.xml')!.async('string')).toContain(
      'Updated &amp; safely escaped.',
    );
    for (const entry of Object.values(input.zip.files).filter(
      (entry) => !entry.dir && entry.name !== 'word/document.xml',
    )) {
      expect(await after.file(entry.name)!.async('uint8array')).toEqual(
        await entry.async('uint8array'),
      );
    }
    expect(input.data.equals(before)).toBe(true);
    expect(result.verification).toMatchObject({
      inputSha256: input.sha256,
      preservation: { changedParts: ['word/document.xml'] },
      render: 'not_run',
    });
  });

  it.each(['digest', 'count', 'missing', 'xml'])(
    'refuses an unsafe or unsupported edit: %s',
    async (problem) => {
      const input = await source();
      const result = await generateManagedOfficeFile(
        {
          format: 'docx',
          filename: 'edited.docx',
          title: 'Edited',
          source: {
            filename: input.filename,
            sha256: problem === 'digest' ? '0'.repeat(64) : input.sha256,
            replacements: [
              {
                find: 'Replace this exact phrase.',
                replace: problem === 'xml' ? '\u0000' : 'changed',
                expectedMatches: problem === 'count' ? 2 : 1,
              },
            ],
          },
        },
        {
          attachments: problem === 'missing' ? [] : [input],
        },
      );
      expect(result.ok).toBe(false);
    },
  );

  it('refuses two same-named attachments when the digest names neither and no earlier file', async () => {
    const input = await source();
    const other = await source('Another document entirely.');
    const result = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'edited.docx',
        title: 'Edited',
        source: {
          filename: input.filename,
          sha256: '0'.repeat(64),
          replacements: [{ find: 'Replace this exact phrase.', replace: 'x', expectedMatches: 1 }],
        },
      },
      { attachments: [input, other] },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/uniquely named attached Word document/),
    });
  });

  it('edits one of two attached copies with the same name and bytes, which name one file', async () => {
    const input = await source();
    const result = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'edited.docx',
        title: 'Edited',
        source: {
          filename: input.filename,
          sha256: input.sha256,
          replacements: [
            { find: 'Replace this exact phrase.', replace: 'changed', expectedMatches: 1 },
          ],
        },
      },
      { attachments: [input, input] },
    );
    expect(result.ok).toBe(true);
  });

  it('refuses excessive edit expansion before constructing an oversized document', async () => {
    const markers = [...'λμνξοπρστυφχψ'];
    const input = await source(markers[0]!.repeat(1000));
    const result = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'edited.docx',
        title: 'Edited',
        source: {
          filename: input.filename,
          sha256: input.sha256,
          replacements: markers.slice(0, -1).map((find, index) => ({
            find,
            replace: markers[index + 1]! + 'Z'.repeat(1999),
            expectedMatches: 1000,
          })),
        },
      },
      { attachments: [input] },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/package size limit/),
    });
  }, 30_000);

  it('rejects existing-input operations on formats that do not support them', async () => {
    const result = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'edited.xlsx',
      title: 'Edited',
      sheets: [{ name: 'Sheet1', rows: [[1]] }],
      source: { filename: 'original.xlsx', sha256: '0'.repeat(64) },
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid_office_file_request' });
  });

  it('refuses tracked-revision documents without silently accepting or discarding revisions', async () => {
    const input = await source();
    const zip = await JSZip.loadAsync(input.data);
    const xml = await zip.file('word/document.xml')!.async('string');
    zip.file(
      'word/document.xml',
      xml.replace(
        '</w:body>',
        '<w:ins w:id="1"><w:p><w:r><w:t>Tracked</w:t></w:r></w:p></w:ins></w:body>',
      ),
    );
    const data = await zip.generateAsync({ type: 'nodebuffer' });
    const sha256 = createHash('sha256').update(data).digest('hex');
    const result = await generateManagedOfficeFile(
      {
        format: 'docx',
        filename: 'edited.docx',
        title: 'Edited',
        source: {
          filename: input.filename,
          sha256,
          replacements: [
            { find: 'Replace this exact phrase.', replace: 'New', expectedMatches: 1 },
          ],
        },
      },
      { attachments: [{ ...input, base64: data.toString('base64') }] },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/tracked revisions/),
    });
  });

  it('writes a formula the builder calculates with its value and no execution environment', async () => {
    const result = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'formula.xlsx',
      title: 'Formula',
      sheets: [{ name: 'Sheet1', rows: [[1, '=A1+1']] }],
    });
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'calculated' } });
    if (!result.ok) return;
    expect(result.notice).toBeUndefined();
    const sheet = await (
      await JSZip.loadAsync(result.data)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(sheet).toContain('<c r="B1"><f>A1+1</f><v>2</v></c>');
  });

  it('sends only formulas it cannot work out to the Office recalculation', async () => {
    let staged = Buffer.alloc(0);
    let commands = 0;
    const executor: E2BExecutor = {
      createFolder: async () => ({ ok: true, output: '' }),
      writeFile: async ({ content }) => {
        staged = Buffer.from(content, 'base64');
        return { ok: true, output: '' };
      },
      runCommand: async () => {
        commands += 1;
        return { ok: true, output: '', stdout: '', stderr: '', exitCode: 0 };
      },
      listFiles: async (directory) => [
        {
          path: `${directory}/input.xlsx`,
          name: 'input.xlsx',
          isDir: false,
          byteSize: staged.length,
        },
      ],
      readFileBytes: async () => {
        const zip = await JSZip.loadAsync(staged);
        const entry = zip.file('xl/worksheets/sheet1.xml')!;
        const xml = (await entry.async('string'))
          .replace(
            '<f>SUMIF(A1:A2,&quot;x&quot;,B1:B2)</f>',
            '<f>SUMIF(A1:A2,&quot;x&quot;,B1:B2)</f><v>5</v>',
          )
          .replace('<f>B1+B2</f>', '<f>B1+B2</f><v>12</v>');
        zip.file(entry.name, xml);
        return zip.generateAsync({ type: 'uint8array' });
      },
      runCode: async () => ({ ok: false, output: '', error: 'not used' }),
      dispose: async () => undefined,
    };
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'sumif.xlsx',
        title: 'Sumif',
        sheets: [
          {
            name: 'Sheet1',
            rows: [
              ['x', 5, '=SUMIF(A1:A2,"x",B1:B2)'],
              ['y', 7, '=B1+B2'],
            ],
          },
        ],
      },
      { executor: async () => executor },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(commands).toBeGreaterThan(0);
    expect(result.notice).toBeUndefined();
    expect(result.verification?.recalculation).toBe('passed');
    const sheet = await (
      await JSZip.loadAsync(result.data)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(sheet).toContain('<f>SUMIF(A1:A2,&quot;x&quot;,B1:B2)</f><v>5</v>');
  });

  it('rejects missing calculation caches in returned execution bytes', async () => {
    const execution = recalculationFixture(false);
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'formula.xlsx',
        title: 'Formula',
        sheets: [{ name: 'Sheet1', rows: [[1, '=MEDIAN(A1:A1)']] }],
      },
      { executor: async () => execution.executor },
    );
    expect(result.ok).toBe(false);
    expect(execution.commands()).toBe(2);
  });

  it('delivers a workbook whose recalculated formula gives an error as it would without the engine', async () => {
    const execution = recalculationFixture(false);
    const readFileBytes = execution.executor.readFileBytes!;
    execution.executor.readFileBytes = async (path) => {
      const zip = await JSZip.loadAsync((await readFileBytes(path))!);
      const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
      zip.file(
        'xl/worksheets/sheet1.xml',
        xml.replace(
          '<c r="B1"><f>MEDIAN(A1:A1)</f>',
          '<c r="B1" t="e"><f>MEDIAN(A1:A1)</f><v>#NUM!</v>',
        ),
      );
      return zip.generateAsync({ type: 'uint8array' });
    };
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'formula.xlsx',
        title: 'Formula',
        sheets: [{ name: 'Sheet1', rows: [[1, '=MEDIAN(A1:A1)']] }],
      },
      { executor: async () => execution.executor },
    );
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'on_open' } });
    if (!result.ok) return;
    expect(result.notice).toContain('B1');
    const delivered = await (
      await JSZip.loadAsync(result.data)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(delivered).not.toContain('t="e"');
  });

  it('refuses active workbook functions before staging or execution', async () => {
    const execution = recalculationFixture();
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'formula.xlsx',
        title: 'Formula',
        sheets: [{ name: 'Sheet1', rows: [['=WEBSERVICE("https://example.test")']] }],
      },
      { executor: async () => execution.executor },
    );
    expect(result.ok).toBe(false);
    expect(execution.commands()).toBe(0);
  });

  it.each([
    ['plainly', '=WEBSERVICE("https://example.test")'],
    ['in the branch IF would not take', '=IF(A2="",0,WEBSERVICE("https://example.test/?q="&A2))'],
    ['in an IFERROR fallback', '=IFERROR(1/0,WEBSERVICE("https://example.test"))'],
    ['in an untaken CHOOSE option', '=CHOOSE(1,0,WEBSERVICE("https://example.test"))'],
    ['behind a short-circuited AND', '=AND(FALSE,ISNUMBER(WEBSERVICE("https://example.test")))'],
    ['as a link to another workbook', "='[Other.xlsx]Sheet1'!A1"],
    ['behind stacked function prefixes', '=_xlfn._xlws.WEBSERVICE("https://example.test")'],
  ])(
    'refuses a workbook whose formula reaches outside it %s, before staging or execution',
    async (_label, formula) => {
      const execution = recalculationFixture();
      const result = await generateManagedOfficeFile(
        {
          format: 'xlsx',
          filename: 'formula.xlsx',
          title: 'Formula',
          sheets: [{ name: 'Sheet1', rows: [['Query', formula]] }],
        },
        { executor: async () => execution.executor },
      );
      expect(execution.commands()).toBe(0);
      expect(result).toMatchObject({
        ok: false,
        code: 'office_file_generation_failed',
        message: expect.stringMatching(/not supported/),
      });
    },
  );

  async function quotedStyleOf(data: Buffer, reference: string): Promise<string | undefined> {
    const zip = await JSZip.loadAsync(data);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const style = new RegExp(`<c r="${reference}" s="(\\d+)" t="inlineStr">`).exec(sheet)?.[1];
    if (style === undefined) return undefined;
    const styles = await zip.file('xl/styles.xml')!.async('string');
    return [...styles.matchAll(/<xf [^>]*\/>/g)].map((match) => match[0])[Number(style) + 1];
  }

  it('quote-prefixes text that starts like a formula, and leaves numbers alone', async () => {
    const result = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'text.xlsx',
      title: 'Text',
      sheets: [
        {
          name: 'Sheet1',
          rows: [
            ['Note', 'Phone', 'Handle', 'Amount', 'Name'],
            ['+WEBSERVICE("https://x.test")', '+1-555-0100', '@team', '-5', 'Ada'],
          ],
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const reference of ['A2', 'B2', 'C2']) {
      expect(await quotedStyleOf(result.data, reference)).toContain('quotePrefix="1"');
    }
    const sheet = await (
      await JSZip.loadAsync(result.data)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(sheet).toContain('<c r="D2"><v>-5</v></c>');
    expect(sheet).toMatch(/<c r="E2" t="inlineStr">/);
  });

  it('refuses functions with outside data or code before staging or execution', async () => {
    const execution = recalculationFixture();
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'outside.xlsx',
        title: 'Outside',
        sheets: [
          {
            name: 'Sheet1',
            rows: [
              [
                '=STOCKHISTORY("MSFT",TODAY())',
                '=GOOGLEFINANCE("NASDAQ:GOOG")',
                '=PY("1+1",0)',
                '=EVALUATE("1+1")',
              ],
            ],
          },
        ],
      },
      { executor: async () => execution.executor },
    );
    expect(result.ok).toBe(false);
    expect(execution.commands()).toBe(0);
  });

  it.each([
    ['an exact repeat', 'Budget', 'Budget'],
    ['a case-only variant', 'Budget', 'BUDGET'],
    ['a name that matches after trimming', 'Budget', ' Budget '],
  ])('refuses two worksheets named alike: %s', async (_label, first, second) => {
    const result = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'budget.xlsx',
      title: 'Budget',
      sheets: [
        { name: first, rows: [[10]] },
        { name: second, rows: [[20]] },
      ],
    });
    expect(result).toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. sheets: Worksheet names must be unique, ignoring case.',
    });
  });

  it('keeps the rows and names of distinct worksheets', async () => {
    const result = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'budget.xlsx',
      title: 'Budget',
      sheets: [
        { name: 'Budget', rows: [[10]] },
        { name: 'Forecast', rows: [[20]] },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const zip = await JSZip.loadAsync(result.data);
    const workbookXml = await zip.file('xl/workbook.xml')!.async('string');
    expect(workbookXml).toContain('name="Budget"');
    expect(workbookXml).toContain('name="Forecast"');
    expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('<v>10</v>');
    expect(await zip.file('xl/worksheets/sheet2.xml')!.async('string')).toContain('<v>20</v>');
  });

  it('does not call a workbook with repeated worksheet names verified', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<Types/>');
    zip.file('_rels/.rels', '<Relationships/>');
    zip.file(
      'xl/workbook.xml',
      '<workbook><sheets><sheet name="Budget"/><sheet name="budget"/></sheets></workbook>',
    );
    await expect(
      verifyManagedOfficePackage(await zip.generateAsync({ type: 'nodebuffer' }), 'xlsx'),
    ).rejects.toThrow(/Worksheet names must be unique/);
  });

  it('does not call successful formula errors a verified workbook', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<Types/>');
    zip.file('_rels/.rels', '<Relationships/>');
    zip.file('xl/workbook.xml', '<workbook/>');
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><row><c r="A1" t="e"><f>1/0</f><v>#DIV/0!</v></c></row></sheetData></worksheet>',
    );
    await expect(
      verifyManagedOfficePackage(await zip.generateAsync({ type: 'nodebuffer' }), 'xlsx'),
    ).rejects.toThrow(/calculate to an error/i);
  });
});

describe('existing workbook preservation', () => {
  async function workbook() {
    const generated = await generateManagedOfficeFile({
      format: 'xlsx',
      filename: 'input.xlsx',
      title: 'Owned',
      sheets: [
        {
          name: 'Budget',
          rows: [
            ['Item', 'Amount'],
            ['Tools', 25],
          ],
        },
      ],
    });
    if (!generated.ok) throw new Error(generated.message);
    const zip = await JSZip.loadAsync(generated.data);
    zip.file('customXml/owned.xml', '<owned>keep exact bytes</owned>');
    const data = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      filename: 'input.xlsx',
      mimeType: generated.mimeType,
      sha256: createHash('sha256').update(data).digest('hex'),
      base64: data.toString('base64'),
      data,
      zip,
    };
  }

  it('edits a guarded existing cell and preserves every unaffected part', async () => {
    const input = await workbook();
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'updated.xlsx',
        title: 'Updated',
        source: {
          filename: input.filename,
          sha256: input.sha256,
          edits: [{ sheet: 'Budget', cell: 'B2', expected: 25, value: 30 }],
        },
      },
      { attachments: [input] },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = await JSZip.loadAsync(result.data);
    expect(await after.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('<v>30</v>');
    for (const part of Object.values(input.zip.files).filter(
      (entry) => !entry.dir && entry.name !== 'xl/worksheets/sheet1.xml',
    ))
      expect(await after.file(part.name)!.async('uint8array')).toEqual(
        await part.async('uint8array'),
      );
    expect(result.verification).toMatchObject({
      inputSha256: input.sha256,
      preservation: { changedParts: ['xl/worksheets/sheet1.xml'] },
    });
    expect(input.base64).toBe(input.data.toString('base64'));
  });

  it.each(['stale', 'missing-cell', 'duplicate', 'mixed'])(
    'refuses unsafe workbook edits: %s',
    async (failure) => {
      const input = await workbook();
      const edit = {
        sheet: 'Budget',
        cell: failure === 'missing-cell' ? 'Z9' : 'B2',
        expected: failure === 'stale' ? 10 : 25,
        value: 30,
      };
      const result = await generateManagedOfficeFile(
        {
          format: 'xlsx',
          filename: 'updated.xlsx',
          title: 'Updated',
          ...(failure === 'mixed' ? { sheets: [{ name: 'Budget', rows: [[1]] }] } : {}),
          source: {
            filename: input.filename,
            sha256: input.sha256,
            edits: failure === 'duplicate' ? [edit, edit] : [edit],
          },
        },
        { attachments: [input] },
      );
      expect(result.ok).toBe(false);
    },
  );

  it('refuses two same-named workbooks when the digest names neither and no earlier file', async () => {
    const input = await workbook();
    input.zip.file('customXml/owned.xml', '<owned>other bytes</owned>');
    const other = await input.zip.generateAsync({ type: 'nodebuffer' });
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'updated.xlsx',
        title: 'Updated',
        source: {
          filename: input.filename,
          sha256: '0'.repeat(64),
          edits: [{ sheet: 'Budget', cell: 'B2', expected: 25, value: 30 }],
        },
      },
      {
        attachments: [
          input,
          { filename: input.filename, mimeType: input.mimeType, base64: other.toString('base64') },
        ],
      },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/uniquely named attached Excel workbook/),
    });
  });

  it('edits a styled empty cell expected as empty or 0, and refuses another value in one line', async () => {
    const input = await workbook();
    const sheet = await input.zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const row = /<row\b[^>]*\br="2"[^>]*>[\s\S]*?<\/row>/u.exec(sheet)![0];
    input.zip.file(
      'xl/worksheets/sheet1.xml',
      sheet.replace(row, row.replace(/<\/row>$/u, '<c r="C2" s="0"/></row>')),
    );
    const data = await input.zip.generateAsync({ type: 'nodebuffer' });
    const attachment = {
      filename: input.filename,
      mimeType: input.mimeType,
      base64: data.toString('base64'),
    };
    const edit = (expected: string | number) =>
      generateManagedOfficeFile(
        {
          format: 'xlsx',
          filename: 'updated.xlsx',
          title: 'Updated',
          source: {
            filename: input.filename,
            sha256: createHash('sha256').update(data).digest('hex'),
            edits: [{ sheet: 'Budget', cell: 'C2', expected, value: 'Paid' }],
          },
        },
        { attachments: [attachment] },
      );

    const missed = await edit(7);
    expect(missed.ok).toBe(false);
    if (missed.ok) return;
    expect(missed.message).toBe(
      'A workbook cell differs from the expected value; refresh the source before editing. No file was written.',
    );
    expect((await edit('')).ok).toBe(true);
    expect((await edit(0)).ok).toBe(true);
  });

  it('refuses to edit an attached workbook whose worksheet names repeat', async () => {
    const input = await workbook();
    const workbookXml = await input.zip.file('xl/workbook.xml')!.async('string');
    const sheet = workbookXml.match(/<sheet\b[^>]*\/>/)![0];
    input.zip.file('xl/workbook.xml', workbookXml.replace(sheet, sheet + sheet));
    const data = await input.zip.generateAsync({ type: 'nodebuffer' });
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'updated.xlsx',
        title: 'Updated',
        source: {
          filename: input.filename,
          sha256: createHash('sha256').update(data).digest('hex'),
          edits: [{ sheet: 'Budget', cell: 'B2', expected: 25, value: 30 }],
        },
      },
      {
        attachments: [
          { filename: input.filename, mimeType: input.mimeType, base64: data.toString('base64') },
        ],
      },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Worksheet names must be unique/),
    });
  });

  it('refuses a worksheet whose formula element is namespace-prefixed instead of reporting it value-only', async () => {
    const input = await workbook();
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    input.zip.file(
      'xl/worksheets/sheet1.xml',
      `<worksheet xmlns="${main}" xmlns:s="${main}"><sheetData><row r="1"><c r="A1"><s:f>B1*2</s:f><v>4</v></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>`,
    );
    const data = await input.zip.generateAsync({ type: 'nodebuffer' });
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'updated.xlsx',
        title: 'Updated',
        source: {
          filename: input.filename,
          sha256: createHash('sha256').update(data).digest('hex'),
          edits: [{ sheet: 'Budget', cell: 'B1', expected: 2, value: 3 }],
        },
      },
      {
        attachments: [
          { filename: input.filename, mimeType: input.mimeType, base64: data.toString('base64') },
        ],
      },
    );
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/prefix their SpreadsheetML elements/),
    });
    await expect(verifyManagedOfficePackage(data, 'xlsx')).rejects.toThrow(
      /prefix their SpreadsheetML elements/,
    );
  });

  it.each(['xml', 'relationship'])('rejects damaged package structure: %s', async (failure) => {
    const input = await workbook();
    input.zip.file(
      failure === 'xml' ? 'customXml/owned.xml' : 'xl/_rels/workbook.xml.rels',
      failure === 'xml'
        ? '<unclosed>'
        : '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="../missing.xml" Type="owned"/></Relationships>',
    );
    const data = await input.zip.generateAsync({ type: 'nodebuffer' });
    await expect(verifyManagedOfficePackage(data, 'xlsx')).rejects.toThrow(
      /malformed XML|broken relationships/,
    );
  });

  it('checks the formulas of a workbook with no cell formula before rendering it', async () => {
    const input = await workbook();
    const sheetXml = await input.zip.file('xl/worksheets/sheet1.xml')!.async('string');
    input.zip.file(
      'xl/worksheets/sheet1.xml',
      sheetXml.replace(
        '</sheetData>',
        '</sheetData><conditionalFormatting sqref="B2"><cfRule type="expression" priority="1"><formula>WEBSERVICE(A1)</formula></cfRule></conditionalFormatting>',
      ),
    );
    const data = await input.zip.generateAsync({ type: 'nodebuffer' });
    const execution = recalculationFixture();
    const result = await generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'updated.xlsx',
        title: 'Updated',
        verify_render: true,
        source: {
          filename: input.filename,
          sha256: createHash('sha256').update(data).digest('hex'),
          edits: [{ sheet: 'Budget', cell: 'B2', expected: 25, value: 30 }],
        },
      },
      {
        attachments: [
          { filename: input.filename, mimeType: input.mimeType, base64: data.toString('base64') },
        ],
        executor: async () => execution.executor,
      },
    );
    expect(result).toMatchObject({
      ok: false,
      message: 'This workbook function is not supported by the managed recalculation contract.',
    });
    expect(execution.commands()).toBe(0);
  });

  it('creates the CSV from the exact call the model sent, ignoring the other formats placeholder fields', async () => {
    const sent = {
      format: 'csv',
      filename: 'fruits.csv',
      title: 'Fruit Prices and Colours',
      content: '',
      verify_render: false,
      source: {
        filename: '',
        sha256: '0000000000000000000000000000000000000000000000000000000000000000',
        edits: [{ sheet: 'Sheet1', cell: 'A1', expected: '', value: '' }],
        replacements: [{ find: '', replace: '', expectedMatches: 1 }],
      },
      slides: [{ title: 'Unused', bullets: ['Unused'], speaker_notes: '' }],
      sheets: [
        {
          name: 'Unused',
          rows: [['']],
          chart: {
            type: 'bar',
            title: '',
            category_column: 'A',
            value_column: 'B',
            first_row: 1,
            last_row: 1,
          },
        },
      ],
      rows: [
        ['Fruit', 'Price (USD per fruit, sample)', 'Colour'],
        ['Apple', 0.75, 'Red'],
        ['Banana', 0.3, 'Yellow'],
        ['Orange', 0.8, 'Orange'],
        ['Pear', 0.9, 'Green'],
        ['Plum', 0.6, 'Purple'],
      ],
    };

    const result = await generateManagedOfficeFile(sent);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filename).toBe('fruits.csv');
    expect(result.data.toString('utf8').split('\n')).toEqual([
      'Fruit,"Price (USD per fruit, sample)",Colour',
      'Apple,0.75,Red',
      'Banana,0.3,Yellow',
      'Orange,0.8,Orange',
      'Pear,0.9,Green',
      'Plum,0.6,Purple',
      '',
    ]);
  });

  it('names the missing or malformed field in an invalid request', async () => {
    const missingRows = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'fruits.csv',
      title: 'Fruit',
    });
    expect(missingRows).toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. rows is required for a csv file. A csv file takes format, filename, title and rows.',
    });

    const csvAsContent = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'fruits.csv',
      title: 'Fruit',
      content: 'Fruit\nApple',
    });
    expect(!csvAsContent.ok && csvAsContent.message).toBe(
      'The Office file request is invalid. rows is required for a csv file. A csv file takes format, filename, title and rows.',
    );

    const unknownFormat = await generateManagedOfficeFile({
      format: 'rtf',
      filename: 'notes.rtf',
      title: 'Notes',
    });
    expect(unknownFormat).toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. format must be one of docx, pptx, xlsx, pdf, csv, txt and md.',
    });

    const wrongExtension = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'fruits.txt',
      title: 'Fruit',
      rows: [['Fruit']],
    });
    expect(wrongExtension).toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. filename must be a file name ending in .csv, or one with no extension.',
    });
  });

  it('still rejects fields no format takes, and bounds and places the keys it reports', async () => {
    const unknownKey = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'fruits.csv',
      title: 'Fruit',
      rows: [['Fruit']],
      delimiter: ';',
    });
    expect(unknownKey).toEqual({
      ok: false,
      code: 'invalid_office_file_request',
      message:
        'The Office file request is invalid. delimiter does not apply to a csv file: leave it out. A csv file takes format, filename, title and rows.',
    });

    const manyKeys = await generateManagedOfficeFile({
      format: 'csv',
      filename: 'fruits.csv',
      title: 'Fruit',
      rows: [['Fruit']],
      ...Object.fromEntries(
        ['a', 'b', 'c', 'd', `e${'x'.repeat(80)}`, 'f', 'g'].map((key) => [key, 1]),
      ),
    });
    expect(!manyKeys.ok && manyKeys.message).toBe(
      `The Office file request is invalid. a, b, c, d, e${'x'.repeat(39)}... and 2 more do not apply to a csv file: leave them out. A csv file takes format, filename, title and rows.`,
    );

    const nestedKey = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'notes.docx',
      title: 'Notes',
      source: {
        filename: 'notes.docx',
        sha256: 'a'.repeat(64),
        replacements: [{ find: 'old', replace: 'new', expectedMatches: 1 }],
        edits: [{ sheet: 'Sheet1', cell: 'A1', expected: '', value: '' }],
      },
    });
    expect(!nestedKey.ok && nestedKey.message).toBe(
      'The Office file request is invalid. source: edits does not belong there: leave it out.',
    );
  });

  it('declares the tool non-strict so the OpenAI Responses route does not force every field', () => {
    const definition = createManagedOfficeFileToolDefinition();
    expect(definition.function.strict).toBe(false);

    const request = openAIWireRequestToChatRequest({
      model: requireProviderDefaultModel('openai'),
      messages: [{ role: 'user', content: 'Make a CSV of 5 fruits.' }],
      tools: [definition],
    });
    const translated = translateChatRequestToResponses(request, {
      compat: resolveOpenAICompletionsCompatDefaults({
        provider: 'openai',
        endpointClass: 'default',
        knownProviderFamily: 'openai',
      }),
    });
    const tool = translated.tools?.find(
      (entry) => entry.type === 'function' && entry.name === definition.function.name,
    );
    expect(tool).toMatchObject({ type: 'function', strict: false });
  });

  it('tells the model to send only the fields of the chosen format', () => {
    const definition = createManagedOfficeFileToolDefinition();
    const properties = definition.function.parameters.properties;
    expect(definition.function.description).toContain(
      'Send only the fields of the chosen format and leave every other field out',
    );
    expect(properties.rows.description).toMatch(/^CSV only, and required for csv:/);
    expect(properties.content.description).toMatch(/^DOCX, PDF, TXT and MD only\./);
    expect(definition.function.parameters.required).toEqual(['format', 'filename', 'title']);
  });

  it('requires a real rendering executor when rendering was requested', async () => {
    const result = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'render.docx',
      title: 'Render',
      content: 'Owned fixture',
      verify_render: true,
    });
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Rendering verification requires/),
    });
  });
});
