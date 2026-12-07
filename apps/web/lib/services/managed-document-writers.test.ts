import { inflateSync } from 'node:zlib';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { generateManagedOfficeFile } from './managed-office-file-service';

const INVOICE = [
  '# INVOICE',
  '**From:** Northwind Studio',
  '**Bill to:** Harbor Cafe',
  'Invoice date: December 7, 2026',
  '',
  '| Item | Amount |',
  '| --- | ---: |',
  '| Logo design | $450.00 |',
  '| Menu layout | $300.00 |',
  '| Signage mockups | $250.00 |',
  '| Subtotal | $1,000.00 |',
  '| Tax (8%) | $80.00 |',
  '| Total due | $1,080.00 |',
  '',
  '## Notes',
  '1. Payment within 30 days',
  '2. Bank transfer preferred',
  '',
  'Thank you for your business.',
].join('\n');

/** Every content stream of the PDF, inflated, in page order. */
function pageStreams(pdf: Buffer): string[] {
  const text = pdf.toString('latin1');
  const streams: string[] = [];
  const pattern = /<<([^]*?)>>\s*stream\r?\n/g;
  for (const match of text.matchAll(pattern)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = text.indexOf('endstream', start);
    const raw = pdf.subarray(start, end);
    const body = /FlateDecode/.test(match[1] ?? '')
      ? inflateSync(raw).toString('latin1')
      : raw.toString('latin1');
    if (/\bBT\b/.test(body)) streams.push(body);
  }
  return streams;
}

interface DrawnText {
  text: string;
  x: number;
  y: number;
  font: string;
}

/** The strings a page draws, with where it draws them and in which font resource. */
function drawnText(stream: string): DrawnText[] {
  const out: DrawnText[] = [];
  let font = '';
  for (const match of stream.matchAll(
    /\/(F\d+) [\d.]+ Tf|([\d.-]+) ([\d.-]+) Td\s*\(((?:\\.|[^\\)])*)\) Tj/g,
  )) {
    if (match[1]) font = match[1];
    else
      out.push({
        text: match[4]!.replace(/\\(.)/g, '$1'),
        x: Number(match[2]),
        y: Number(match[3]),
        font,
      });
  }
  return out;
}

describe('a PDF from document content', () => {
  it('lays an invoice out as a designed page with a real table, not lines of pipes', async () => {
    const result = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'invoice.pdf',
      title: 'Invoice',
      content: INVOICE,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.subarray(0, 5).toString()).toBe('%PDF-');

    const [page] = pageStreams(result.data);
    expect(page).toBeDefined();
    const drawn = drawnText(page!);
    const texts = drawn.map((entry) => entry.text);

    expect(texts.join(' ')).not.toContain('|');
    // The title is written once: the content's own "# INVOICE" repeats it.
    expect(texts.filter((text) => /^invoice$/i.test(text))).toHaveLength(1);

    // Each cell is its own string, and the amounts share one right edge far from the labels.
    const amount = (text: string) => drawn.find((entry) => entry.text === text)!;
    const label = (text: string) => drawn.find((entry) => entry.text === text)!;
    for (const [item, price] of [
      ['Logo design', '$450.00'],
      ['Total due', '$1,080.00'],
    ] as const) {
      expect(label(item)).toBeDefined();
      expect(amount(price)).toBeDefined();
      expect(amount(price).y).toBeCloseTo(label(item).y, 1);
      expect(amount(price).x).toBeGreaterThan(label(item).x + 250);
    }
    expect(amount('$1,080.00').x).toBeLessThan(amount('$450.00').x);

    // The header row is shaded and the totals are set in bold.
    expect(page).toMatch(/0\.93 0\.95 0\.98 rg/);
    expect(page).toMatch(/ re\s*\n?f/);
    const fontOf = (text: string) => drawn.find((entry) => entry.text === text)!.font;
    expect(fontOf('Total due')).not.toBe(fontOf('Logo design'));
    expect(fontOf('Item')).toBe(fontOf('Total due'));

    // Bold labels stay inline with their values, and numbered items keep their numbers.
    expect(texts).toContain('From:');
    expect(texts).toContain(' Northwind Studio');
    expect(texts).toContain('1.');
    expect(texts).toContain('Payment within 30 days');
  });

  it('repeats the table header on the next page and numbers the pages', async () => {
    const rows = Array.from(
      { length: 80 },
      (_, index) => `| Line ${index + 1} | ${index + 1}.00 |`,
    );
    const result = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'long.pdf',
      title: 'Long table',
      content: ['| Item | Amount |', '| --- | --- |', ...rows].join('\n'),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const pages = pageStreams(result.data);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      const texts = drawnText(page).map((entry) => entry.text);
      expect(texts).toContain('Item');
      expect(texts.some((text) => /^Page \d+ of \d+$/.test(text))).toBe(true);
    }
  });
});

describe('a Word file from the same content', () => {
  it('right-aligns amounts, sets totals apart, numbers lists and keeps inline bold', async () => {
    const result = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'invoice.docx',
      title: 'Invoice',
      content: INVOICE,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const zip = await JSZip.loadAsync(result.data);
    const document = await zip.file('word/document.xml')!.async('string');

    const rows = [...document.matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map((match) => match[0]);
    expect(rows).toHaveLength(7);
    const logo = rows.find((row) => row.includes('Logo design'))!;
    expect(logo).toMatch(/<w:jc w:val="(?:right|end)"\/>[\s\S]*\$450\.00/);
    expect(logo).not.toContain('<w:b/>');
    const total = rows.find((row) => row.includes('Total due'))!;
    expect(total).toContain('<w:b/>');
    const subtotal = rows.find((row) => row.includes('Subtotal'))!;
    expect(subtotal).toMatch(/<w:top w:val="single" w:color="16181D"/);

    // The table fills the text width with explicit column widths, label column widest.
    expect(document).toContain('<w:tblLayout w:type="fixed"/>');
    const columns = [...document.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) =>
      Number(match[1]),
    );
    expect(columns.reduce((sum, width) => sum + width, 0)).toBe(9360);
    expect(columns[0]).toBeGreaterThan(columns[1]!);

    const numbering = await zip.file('word/numbering.xml')!.async('string');
    expect(numbering).toContain('w:val="decimal"');
    expect(document).toMatch(/<w:b\/>[\s\S]{0,200}From:/);
    expect(document.match(/>(?:Invoice|INVOICE)</g) ?? []).toHaveLength(1);
  });
});

describe('document layout cost', () => {
  it('lays out a 20,000-character unbroken token in a small time', async () => {
    const started = Date.now();
    const result = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'token.pdf',
      title: 'Token',
      content: 'x'.repeat(20_000),
    });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const drawn = pageStreams(result.data).flatMap((stream) => drawnText(stream));
    const xs = drawn.filter((entry) => /^x+$/.test(entry.text));
    expect(xs.reduce((total, entry) => total + entry.text.length, 0)).toBe(20_000);
  });

  it('reads a long line of unmatched emphasis markers in linear time', async () => {
    const line = '*a'.repeat(25_000);
    const started = Date.now();
    const pdf = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'm.pdf',
      title: 'M',
      content: line,
    });
    const docx = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'm.docx',
      title: 'M',
      content: line,
    });
    expect(Date.now() - started).toBeLessThan(4_000);
    expect(pdf.ok && docx.ok).toBe(true);
  });

  it('reads a 100,000-character run of link brackets in linear time', async () => {
    const line = '['.repeat(100_000);
    const started = Date.now();
    const pdf = await generateManagedOfficeFile({
      format: 'pdf',
      filename: 'b.pdf',
      title: 'B',
      content: line,
    });
    const docx = await generateManagedOfficeFile({
      format: 'docx',
      filename: 'b.docx',
      title: 'B',
      content: line,
    });
    expect(Date.now() - started).toBeLessThan(6_000);
    expect(pdf.ok && docx.ok).toBe(true);
  });
});
