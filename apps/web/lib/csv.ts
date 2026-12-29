import { toCsv as toGuardedCsv } from '@agiworkforce/unified-chat/tabular';

/** Rows as a CSV file, through the shared spreadsheet guard, so no cell starts a formula. */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  const [columns = [], ...body] = rows.map((row) => row.map(String));
  // The writer reads only columns and rows; the other fields describe parsed input.
  return `${toGuardedCsv({ columns, rows: body, numericColumns: [], source: 'delimited' })}\n`;
}
