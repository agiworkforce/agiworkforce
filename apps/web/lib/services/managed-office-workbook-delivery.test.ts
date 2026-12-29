import { createHash } from 'node:crypto';
import type { E2BExecutor } from '@/lib/e2b/types';

import JSZip from 'jszip';
import { XLSX_NOT_CALCULATED } from '@agiworkforce/unified-chat/tabular';
import { describe, expect, it } from 'vitest';

import { generateManagedOfficeFile } from './managed-office-file-service';

const FRUIT_REQUEST = {
  format: 'xlsx',
  filename: 'QA-1209-fruit',
  title: 'Fruit prices',
  sheets: [
    {
      name: 'Fruit',
      rows: [
        ['Fruit', 'Price'],
        ['apple', '1.20'],
        ['banana', '0.50'],
        ['cherry', '3.00'],
        ['Total', '=SUM(B2:B4)'],
      ],
    },
  ],
};

/** An execution environment whose Office recalculation command fails, as in production. */
function failingRecalculation() {
  let commands = 0;
  const executor: E2BExecutor = {
    createFolder: async () => ({ ok: true, output: '' }),
    writeFile: async () => ({ ok: true, output: '' }),
    runCommand: async ({ command }) => {
      commands += 1;
      if (command.includes('rmtree')) {
        return { ok: true, output: '', stdout: '', stderr: '', exitCode: 0 };
      }
      return {
        ok: false,
        output: '',
        stdout: '',
        stderr: 'RuntimeError: Office recalculation is not installed in this execution environment',
        exitCode: 1,
      };
    },
    listFiles: async () => [],
    readFileBytes: async () => null,
    runCode: async () => ({ ok: false, output: '', error: 'not used' }),
    dispose: async () => undefined,
  };
  return { executor, commands: () => commands };
}

/** An environment whose engine runs but drops a formula; cleanup may fail as well. */
function droppingRecalculation(cleanupFails: boolean) {
  let staged = Buffer.alloc(0);
  const executor: E2BExecutor = {
    createFolder: async () => ({ ok: true, output: '' }),
    writeFile: async ({ content }) => {
      staged = Buffer.from(content, 'base64');
      return { ok: true, output: '' };
    },
    runCommand: async ({ command }) => {
      const ok = !(cleanupFails && command.includes('rmtree'));
      return { ok, output: '', stdout: '', stderr: '', exitCode: ok ? 0 : 1 };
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
      const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
      zip.file('xl/worksheets/sheet1.xml', xml.replace('<f>MEDIAN(A2:A2)</f>', '<v>3</v>'));
      return zip.generateAsync({ type: 'uint8array' });
    },
    runCode: async () => ({ ok: false, output: '', error: 'not used' }),
    dispose: async () => undefined,
  };
  return executor;
}

/** An environment whose engine runs and calculates every formula cell to #DIV/0!. */
function erroringRecalculation() {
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
      const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
      zip.file(
        'xl/worksheets/sheet1.xml',
        xml.replace(
          /<c r="([A-Z]+\d+)"([^>]*)><f>([^<]*)<\/f>(?:<v>[^<]*<\/v>)?<\/c>/g,
          '<c r="$1"$2 t="e"><f>$3</f><v>#DIV/0!</v></c>',
        ),
      );
      return zip.generateAsync({ type: 'uint8array' });
    },
    runCode: async () => ({ ok: false, output: '', error: 'not used' }),
    dispose: async () => undefined,
  };
  return { executor, commands: () => commands };
}

async function sheetXml(data: Buffer, part = 'xl/worksheets/sheet1.xml'): Promise<string> {
  const archive = await JSZip.loadAsync(data);
  return (await archive.file(part)?.async('string')) ?? '';
}

describe('generated workbooks are delivered without a sandbox recalculation', () => {
  it('writes the SUM formula with its cached total and never calls the sandbox', async () => {
    const execution = failingRecalculation();
    let executorRequested = false;
    const result = await generateManagedOfficeFile(FRUIT_REQUEST, {
      executor: async () => {
        executorRequested = true;
        return execution.executor;
      },
    });

    expect(result).toMatchObject({ ok: true, filename: 'QA-1209-fruit.xlsx' });
    if (!result.ok) return;
    expect(executorRequested).toBe(false);
    expect(execution.commands()).toBe(0);
    expect(result.verification).toMatchObject({ recalculation: 'calculated' });
    expect(result.notice).toBeUndefined();
    const xml = await sheetXml(result.data);
    expect(xml).toMatch(/<c r="B5"[^>]*><f>SUM\(B2:B4\)<\/f><v>4\.7<\/v><\/c>/);
  });

  it.each([
    ['the sandbox is down', false],
    ['the sandbox is up', true],
  ])('refuses a division by zero the same way when %s', async (_, sandboxUp) => {
    const execution = failingRecalculation();
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Growth',
            rows: [
              ['Old', 'New', 'Growth'],
              [0, 5, '=(B2-A2)/A2'],
            ],
          },
        ],
      },
      sandboxUp ? { executor: async () => execution.executor } : {},
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('The formulas in C2 calculate to an error such as #DIV/0!');
    }
    expect(execution.commands()).toBe(0);
  });

  it.each([
    ['the sandbox is down', false],
    ['the sandbox is up and its engine finds the error', true],
  ])(
    'delivers a division by zero the evaluator cannot see the same way when %s',
    async (_, sandboxUp) => {
      const execution = erroringRecalculation();
      const result = await generateManagedOfficeFile(
        {
          ...FRUIT_REQUEST,
          sheets: [
            {
              name: 'Growth',
              rows: [
                ['Old', 'New', 'Growth'],
                [0, 5, '=ROUND((B2-A2)/A2,2)'],
              ],
            },
          ],
        },
        sandboxUp ? { executor: async () => execution.executor } : {},
      );

      expect(result).toMatchObject({ ok: true, verification: { recalculation: 'on_open' } });
      if (!result.ok) return;
      expect(result.notice).toContain('C2');
      expect(result.notice).toContain('calculated when the file is opened');
      const xml = await sheetXml(result.data);
      expect(xml).not.toContain('t="e"');
      expect(xml).toContain('<f>ROUND((B2-A2)/A2,2)</f>');
      expect(execution.commands() > 0).toBe(sandboxUp);
    },
  );

  it('names the sheet of each cell in a workbook with more than one sheet, and what the preview shows', async () => {
    const execution = failingRecalculation();
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Fruit list',
            rows: [
              ['Fruit', 'Price', 'Doubled'],
              ['apple', '1.20', '=PRODUCT(B2,2)'],
            ],
          },
          { name: 'Notes', rows: [['Plain text only']] },
        ],
      },
      { executor: async () => execution.executor },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.notice).toContain("'Fruit list'!C2");
    expect(result.notice).toContain(`"${XLSX_NOT_CALCULATED}"`);
  });

  it('delivers the file with formulas intact when they cannot be calculated here and recalculation fails', async () => {
    const execution = failingRecalculation();
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Fruit',
            rows: [
              ['Fruit', 'Price', 'Doubled'],
              ['apple', '1.20', '=PRODUCT(B2,2)'],
              ['banana', '0.50', '=PRODUCT(B3,2)'],
              ['cherry', '3.00', '=PRODUCT(B4,2)'],
              ['Total', '=SUM(B2:B4)', ''],
            ],
          },
        ],
      },
      { executor: async () => execution.executor },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(execution.commands()).toBeGreaterThan(0);
    expect(result.verification).toMatchObject({ recalculation: 'on_open' });
    expect(result.notice).toMatch(/C2, C3, C4/);
    expect(result.notice).not.toMatch(/fail|error|unavailable/i);
    const xml = await sheetXml(result.data);
    expect(xml).toMatch(/<f>PRODUCT\(B2,2\)<\/f><\/c>/);
    expect(xml).toMatch(/<f>SUM\(B2:B4\)<\/f><v>4\.7<\/v>/);
    const workbook = await sheetXml(result.data, 'xl/workbook.xml');
    expect(workbook).toContain('fullCalcOnLoad="1"');
  });

  it('delivers the file with formulas intact when no execution environment is available', async () => {
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Fruit',
            rows: [
              ['Price', 'Middle'],
              [3, '=MEDIAN(A2:A2)'],
            ],
          },
        ],
      },
      { executor: async () => null },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.verification).toMatchObject({ recalculation: 'on_open' });
    expect(await sheetXml(result.data)).toContain('<f>MEDIAN(A2:A2)</f>');
  });

  it('delivers the file when the execution environment cannot start', async () => {
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Fruit',
            rows: [
              ['Price', 'Middle'],
              [3, '=MEDIAN(A2:A2)'],
            ],
          },
        ],
      },
      {
        executor: async () => {
          throw new Error('sandbox start timed out');
        },
      },
    );
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'on_open' } });
  });

  it.each([false, true])(
    'refuses a generated workbook whose recalculation dropped a formula (cleanup fails: %s)',
    async (cleanupFails) => {
      const result = await generateManagedOfficeFile(
        {
          ...FRUIT_REQUEST,
          sheets: [
            {
              name: 'Fruit',
              rows: [
                ['Price', 'Middle'],
                [3, '=MEDIAN(A2:A2)'],
              ],
            },
          ],
        },
        { executor: async () => droppingRecalculation(cleanupFails) },
      );
      expect(result).toMatchObject({
        ok: false,
        message: 'Recalculation removed a workbook formula.',
      });
    },
  );

  it.each(['=INDIRECT(A1)', '=WEBSERVICE(A1)'])(
    'refuses %s on the function allowlist alone',
    async (formula) => {
      const result = await generateManagedOfficeFile(
        { ...FRUIT_REQUEST, sheets: [{ name: 'Fruit', rows: [['Cell'], [formula]] }] },
        { executor: async () => null },
      );
      expect(result).toMatchObject({
        ok: false,
        message: 'This workbook function is not supported by the managed recalculation contract.',
      });
    },
  );

  it('delivers a whole-grid SUM in milliseconds with its value', async () => {
    const started = performance.now();
    const result = await generateManagedOfficeFile(
      { ...FRUIT_REQUEST, sheets: [{ name: 'Fruit', rows: [[1, 2], ['=SUM(A1:XFD1)']] }] },
      { executor: async () => null },
    );
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'calculated' } });
    if (!result.ok) return;
    expect(await sheetXml(result.data)).toContain('<f>SUM(A1:XFD1)</f><v>3</v>');
  });

  it('keeps a formula naming a cell outside the grid uncached for the spreadsheet program', async () => {
    const result = await generateManagedOfficeFile(
      { ...FRUIT_REQUEST, sheets: [{ name: 'Fruit', rows: [['Value'], ['=XFE1+5']] }] },
      { executor: async () => null },
    );
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'on_open' } });
    if (!result.ok) return;
    expect(await sheetXml(result.data)).toContain('<f>XFE1+5</f></c>');
  });

  it('still stops on an abort instead of delivering a file', async () => {
    const controller = new AbortController();
    const executor: E2BExecutor = {
      ...failingRecalculation().executor,
      createFolder: async () => {
        controller.abort();
        return { ok: true, output: '' };
      },
    };
    const result = await generateManagedOfficeFile(
      {
        ...FRUIT_REQUEST,
        sheets: [
          {
            name: 'Fruit',
            rows: [
              ['Price', 'Middle'],
              [3, '=MEDIAN(A2:A2)'],
            ],
          },
        ],
      },
      { executor: async () => executor, signal: controller.signal },
    );
    expect(result.ok).toBe(false);
  });

  it('still refuses a formula that reaches outside the workbook, with or without an environment', async () => {
    for (const executor of [async () => null, async () => failingRecalculation().executor]) {
      const result = await generateManagedOfficeFile(
        {
          ...FRUIT_REQUEST,
          sheets: [{ name: 'Fruit', rows: [['Feed'], ['=WEBSERVICE("https://example.test/x")']] }],
        },
        { executor },
      );
      expect(result).toMatchObject({
        ok: false,
        code: 'office_file_generation_failed',
        message: expect.stringMatching(/not supported/),
      });
    }
  });
});

describe('an edited workbook that holds formulas', () => {
  const NAMES = '<definedNames><definedName name="Total">Fruit!$B$5</definedName></definedNames>';
  const EXTENSIONS = '<extLst><ext uri="{0}"/></extLst>';

  /** The fruit workbook as a spreadsheet program saves it, with `calculation` as its setting. */
  async function savedWorkbook(calculation: string) {
    const made = await generateManagedOfficeFile(FRUIT_REQUEST, {});
    if (!made.ok) throw new Error(made.message);
    const archive = await JSZip.loadAsync(made.data);
    const workbook = await archive.file('xl/workbook.xml')!.async('string');
    archive.file(
      'xl/workbook.xml',
      workbook.replace(/<calcPr[^>]*\/>/, `${NAMES}${calculation}${EXTENSIONS}`),
    );
    return archive.generateAsync({ type: 'nodebuffer' });
  }

  function edit(saved: Buffer, executor: () => Promise<E2BExecutor | null>) {
    return generateManagedOfficeFile(
      {
        format: 'xlsx',
        filename: 'fruit-edited',
        title: 'Fruit prices',
        source: {
          filename: 'fruit.xlsx',
          sha256: createHash('sha256').update(saved).digest('hex'),
          edits: [{ sheet: 'Fruit', cell: 'B2', expected: 1.2, value: 2.2 }],
        },
      },
      {
        attachments: [
          {
            filename: 'fruit.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            base64: saved.toString('base64'),
          },
        ],
        executor,
      },
    );
  }

  it.each([
    [
      '<calcPr calcId="191029" iterate="1" fullCalcOnLoad="0"/>',
      '<calcPr calcId="191029" iterate="1" fullCalcOnLoad="1"/>',
    ],
    ['', '<calcPr fullCalcOnLoad="1"/>'],
  ])(
    'is delivered without its old results when they cannot be calculated here (%s)',
    async (saved, delivered) => {
      const source = await savedWorkbook(saved);
      expect(await sheetXml(source)).toContain('<v>4.7</v>');

      for (const executor of [async () => null, async () => failingRecalculation().executor]) {
        const result = await edit(source, executor);
        if (!result.ok) throw new Error(result.message);
        const sheet = await sheetXml(result.data);
        expect(sheet).toContain('<v>2.2</v>');
        expect(sheet).toContain('<f>SUM(B2:B4)</f>');
        expect(sheet).not.toContain('4.7');
        expect(await sheetXml(result.data, 'xl/workbook.xml')).toContain(
          `</sheets>${NAMES}${delivered}${EXTENSIONS}`,
        );
        expect(result.verification).toMatchObject({
          recalculation: 'on_open',
          preservation: { changedParts: expect.arrayContaining(['xl/workbook.xml']) },
        });
        expect(result.notice).toContain('B5');
        expect(result.notice).toContain(XLSX_NOT_CALCULATED);
      }
    },
  );

  it('is refused when the engine shows the edit breaks a formula', async () => {
    const result = await edit(
      await savedWorkbook(''),
      async () => erroringRecalculation().executor,
    );

    expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/B5.*error/u) });
  });
});

describe('CSV cells a spreadsheet program would run as formulas', () => {
  // Written through the shared spreadsheet guard (`toCsv` in unified-chat's tabular), so these
  // are its outputs: a cell another importer's separator would split out is guarded too, and a
  // row's leading signed number is quoted because a ';' importer reads that whole line as one cell.
  it('writes them behind a single quote, as the shared spreadsheet guard writes every CSV', async () => {
    const result = await generateManagedOfficeFile(
      {
        format: 'csv',
        filename: 'cells.csv',
        title: 'Cells',
        rows: [
          ['=HYPERLINK("https://example.test","x")', '+SUM(1,2)', '-2+3', '@cmd', '\tx', '\rx'],
          ['-5', '+3.2', -7, '1.5e3', 'plain', '=1,2'],
          ['b;=1+1', '-3.2%', '-$1,200.00', 'note\t=1+1', 'ok', 'ok'],
        ],
      },
      {},
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.toString('utf8')).toBe(
      `"'=HYPERLINK(""https://example.test"",""x"")","'+SUM(1,2)",'-2+3,'@cmd,"'\tx","'\rx"\n` +
        `'-5,+3.2,-7,1.5e3,plain,"'=1,2"\n` +
        `"b;'=1+1",-3.2%,"-$1,200.00","note\t'=1+1",ok,ok\n`,
    );
  });
});
