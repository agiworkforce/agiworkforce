const ZERO_BASELINE_MIN_SPREAD = 0.15;

/**
 * The y range of a line chart. A series that moves by a small fraction of its
 * own level (0.89 to 0.91, 150 to 155) is fitted with a little room, because a
 * zero floor would flatten it. Any series that moves by more than that keeps
 * zero as its floor, so growth is never drawn larger than it is.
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
  const spread = hi - lo;
  const span = spread || Math.abs(hi) * 0.1 || 1;
  if (lo >= 0 && spread >= hi * ZERO_BASELINE_MIN_SPREAD) lo = 0;
  else lo -= span * 0.1;
  hi += span * 0.1;
  const unit = 10 ** Math.floor(Math.log10(hi - lo));
  const round = (value: number) => Number(value.toPrecision(12));
  return {
    domain: [round(Math.floor(lo / unit) * unit), round(Math.ceil(hi / unit) * unit)],
    allowDecimals: hi - lo < 10,
  };
}

const NICE_STEP_FACTORS = [1, 2, 2.5, 4, 5, 10] as const;
const VALUE_AXIS_TICK_TARGET = 5;
const VALUE_AXIS_TICK_CAP = 12;

function roundTick(value: number): number {
  return Number(value.toPrecision(12));
}

/**
 * The value axis of a bar chart: zero included, round steps of 1, 2, 2.5, 4 or
 * 5 times a power of ten, and the domain ending on the last tick, so the top
 * label is a round number rather than the data maximum plus padding.
 */
export function barValueAxis(
  rows: ReadonlyArray<Record<string, unknown>>,
  keys: readonly string[],
  tickTarget: number = VALUE_AXIS_TICK_TARGET,
): { domain: [number, number]; ticks: number[] } | null {
  const values: number[] = [];
  for (const row of rows) {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
    }
  }
  if (values.length === 0) return null;
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const wholeNumbers = values.every(Number.isInteger);
  const raw = span / Math.max(1, tickTarget - 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    NICE_STEP_FACTORS.map((factor) => roundTick(factor * power)).find(
      (candidate) => candidate >= raw && (!wholeNumbers || Number.isInteger(candidate)),
    ) ?? Math.max(1, roundTick(10 * power));
  const start = roundTick(Math.floor(lo / step) * step);
  const end = roundTick(Math.max(Math.ceil(hi / step) * step, start + step));
  if (![step, start, end].every(Number.isFinite)) return null;
  const ticks: number[] = [];
  for (
    let index = 0;
    index < VALUE_AXIS_TICK_CAP && start + index * step <= end + step / 2;
    index += 1
  ) {
    ticks.push(roundTick(start + index * step));
  }
  return { domain: [start, end], ticks };
}
