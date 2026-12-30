import { describe, expect, it } from 'vitest';

import { spreadsheetSafeDelimitedBytes } from './spreadsheet-safe-bytes';

const guard = (data: Buffer, name = 'table.csv', type = 'text/csv') =>
  spreadsheetSafeDelimitedBytes(data, name, type);

describe('spreadsheetSafeDelimitedBytes', () => {
  it('puts an apostrophe before a formula and leaves numbers and other bytes alone', () => {
    const text = '\uFEFFnom;delta\r\nCaf\u00e9;-3.5\r\n"=HYPERLINK(""x"")";+1\r\n';
    expect(guard(Buffer.from(text)).toString('utf8')).toBe(
      '\uFEFFnom;delta\r\nCaf\u00e9;-3.5\r\n"\'=HYPERLINK(""x"")";+1\r\n',
    );
  });

  it('guards the first cell after a byte order mark', () => {
    expect(guard(Buffer.from('\uFEFF=1+1,a')).toString('utf8')).toBe("\uFEFF'=1+1,a");
  });

  it('keeps bytes that are not UTF-8, and UTF-16, readable', () => {
    const latin = Buffer.from('caf\u00e9,=1+1', 'latin1');
    expect(guard(latin).equals(Buffer.from("caf\u00e9,'=1+1", 'latin1'))).toBe(true);
    const wide = Buffer.from('\uFEFFa\t=1+1', 'utf16le');
    expect(guard(wide, 'a.tsv').toString('utf16le')).toBe("\uFEFFa\t'=1+1");
  });

  it('returns a harmless table and any other kind of file as the same buffer', () => {
    const plain = Buffer.from('a,b\n1,-2\n');
    expect(guard(plain)).toBe(plain);
    const script = Buffer.from('=1+1');
    expect(guard(script, 'notes.txt', 'text/plain')).toBe(script);
  });
});
