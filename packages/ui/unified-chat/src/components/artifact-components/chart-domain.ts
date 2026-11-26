/**
 * The y range of a line chart. A line shows change, so the axis fits the data
 * with a little room, instead of starting at zero and flattening a series that
 * moves between 0.89 and 0.91. Data that comes near zero keeps zero as its floor.
 */
export function lineChartDomain(
  rows: ReadonlyArray<Record<string, unknown>>,
  keys: readonly string[],
): { domain: [number, number]; allowDecimals: boolean } | null {
  const values: number[] = [];
  for (const row of rows) {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
    }
  }
  if (values.length === 0) return null;
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const span = hi - lo || Math.abs(hi) * 0.1 || 1;
  if (lo >= 0 && lo <= span) lo = 0;
  else lo -= span * 0.1;
  hi += span * 0.1;
  const unit = 10 ** Math.floor(Math.log10(hi - lo));
  const round = (value: number) => Number(value.toPrecision(12));
  return {
    domain: [round(Math.floor(lo / unit) * unit), round(Math.ceil(hi / unit) * unit)],
    allowDecimals: hi - lo < 10,
  };
}
