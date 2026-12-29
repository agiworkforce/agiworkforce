import { neutralizeSpreadsheetText } from '@agiworkforce/unified-chat/tabular';

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const DELIMITED_EXTENSIONS: ReadonlySet<string> = new Set(['csv', 'tsv', 'tab']);
const DELIMITED_MIME_TYPES: ReadonlySet<string> = new Set([
  'text/csv',
  'text/tab-separated-values',
]);

function isDelimitedText(filename: string, mimeType: string): boolean {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  const type = mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  return DELIMITED_EXTENSIONS.has(extension) || DELIMITED_MIME_TYPES.has(type);
}

/**
 * The encoding whose text writes back to the same bytes. Latin-1 maps every byte
 * to one character, so it also carries UTF-8 and the other ASCII-based encodings.
 */
function reversibleEncoding(data: Buffer): 'latin1' | 'utf16le' {
  return data[0] === 0xff && data[1] === 0xfe && data.byteLength % 2 === 0 ? 'utf16le' : 'latin1';
}

/**
 * A delimited file with an apostrophe before each cell a spreadsheet would run as
 * a formula, and every other byte as it was. Any other file comes back untouched.
 */
export function spreadsheetSafeDelimitedBytes(
  data: Buffer,
  filename: string,
  mimeType: string,
): Buffer {
  if (!isDelimitedText(filename, mimeType)) return data;
  const encoding = reversibleEncoding(data);
  const bom = encoding === 'latin1' && data.subarray(0, 3).equals(UTF8_BOM) ? UTF8_BOM.length : 0;
  const text = data.toString(encoding, bom);
  const guarded = neutralizeSpreadsheetText(text);
  if (guarded === text) return data;
  return Buffer.concat([data.subarray(0, bom), Buffer.from(guarded, encoding)]);
}
