export const CHART_KINDS = ['bar', 'line', 'pie'] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
export const CHART_RENDER_KINDS = [...CHART_KINDS, 'scatter'] as const;
export type ChartRenderKind = (typeof CHART_RENDER_KINDS)[number];
export const CHART_DONUT_TYPES = ['donut', 'doughnut'] as const;

export const CHART_ROW_CAP = 500;
export const CHART_SERIES_CAP = 12;

const DEFAULT_X_KEY = 'name';

const KIND_KEYS = ['type', 'chartType', 'chart_type', 'kind'] as const;
const X_KEYS = ['xKey', 'x_key', 'nameKey', 'name_key', 'labelKey', 'categoryKey'] as const;
const AXIS_CONTAINER_KEYS = { x: ['xAxis', 'x_axis'], y: ['yAxis', 'y_axis'] } as const;
const SERIES_CONTAINER_KEYS = ['series', 'bars', 'lines', 'slices', 'datasets'] as const;
const SERIES_KEY_KEYS = ['dataKey', 'data_key', 'key', 'field'] as const;
const SERIES_LABEL_KEYS = ['name', 'label', 'title'] as const;
const SERIES_COLOR_KEYS = ['color', 'fill', 'stroke'] as const;
const ROWS_KEYS = ['data', 'rows', 'values', 'points'] as const;
const LEGEND_KEYS = ['showLegend', 'show_legend', 'legend'] as const;
const TITLE_KEYS = ['title', 'caption'] as const;

const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\(\s*[\d\s.,%/-]+\s*\)|[a-z]{3,20})$/i;

export type ChartCellValue = string | number;
export type ChartRow = Record<string, ChartCellValue>;

export interface ChartSeriesSpec {
  dataKey: string;
  name?: string;
  color?: string;
}

export interface ChartSpec {
  kind: ChartKind;
  rows: ChartRow[];
  xKey: string;
  series: ChartSeriesSpec[];
  showLegend: boolean;
  totalRows: number;
  /** Every parsed row, present only when `rows` was capped, so an export is not cut at the plotted rows. */
  exportRows?: ChartRow[];
  donut?: true;
  title?: string;
  xLabel?: string;
  yLabel?: string;
}

export interface ChartRenderSpec extends Omit<ChartSpec, 'kind'> {
  kind: ChartRenderKind;
}

export type ChartParseResult = { ok: true; spec: ChartSpec } | { ok: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(source: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function readBoolean(
  source: Record<string, unknown>,
  keys: readonly string[],
): boolean | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'boolean') return value;
  }
  return undefined;
}

function readArray(
  source: Record<string, unknown>,
  keys: readonly string[],
): unknown[] | undefined {
  for (const key of keys) {
    const value = source[key];
    if (Array.isArray(value)) return value;
  }
  return undefined;
}

function readAxis(
  spec: Record<string, unknown>,
  containers: readonly string[],
): Record<string, unknown> | undefined {
  for (const key of containers) {
    const value = spec[key];
    if (isRecord(value)) return value;
  }
  return undefined;
}

function readAxisLabel(
  spec: Record<string, unknown>,
  containers: readonly string[],
): string | undefined {
  const axis = readAxis(spec, containers);
  return axis ? readString(axis, SERIES_LABEL_KEYS) : undefined;
}

function readAxisKey(
  spec: Record<string, unknown>,
  containers: readonly string[],
): string | undefined {
  const axis = readAxis(spec, containers);
  return axis ? readString(axis, SERIES_KEY_KEYS) : undefined;
}

export function toChartNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeRow(raw: unknown): ChartRow | null {
  if (!isRecord(raw)) return null;
  const row: ChartRow = Object.create(null) as ChartRow;
  for (const [key, value] of Object.entries(raw)) {
    const asNumber = toChartNumber(value);
    if (asNumber !== null) {
      row[key] = asNumber;
      continue;
    }
    if (typeof value === 'string') row[key] = value;
    else if (typeof value === 'boolean') row[key] = String(value);
  }
  return Object.keys(row).length > 0 ? { ...row } : null;
}

function safeColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

function pickXKey(rows: ChartRow[], requested: string | undefined): string {
  const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  if (requested && keys.includes(requested)) return requested;
  const categorical = keys.find((key) => rows.every((row) => typeof row[key] !== 'number'));
  return categorical ?? keys[0] ?? DEFAULT_X_KEY;
}

function declaredSeries(spec: Record<string, unknown>): ChartSeriesSpec[] {
  const entries = readArray(spec, SERIES_CONTAINER_KEYS);
  if (!entries) {
    const yKey = readAxisKey(spec, AXIS_CONTAINER_KEYS.y);
    return yKey ? [{ dataKey: yKey }] : [];
  }
  const series: ChartSeriesSpec[] = [];
  for (const entry of entries) {
    if (typeof entry === 'string' && entry.trim()) {
      series.push({ dataKey: entry.trim() });
      continue;
    }
    if (!isRecord(entry)) continue;
    const dataKey = readString(entry, SERIES_KEY_KEYS) ?? readString(entry, SERIES_LABEL_KEYS);
    if (!dataKey) continue;
    series.push({
      dataKey,
      name: readString(entry, SERIES_LABEL_KEYS),
      color: safeColor(
        SERIES_COLOR_KEYS.map((key) => entry[key]).find((value) => typeof value === 'string'),
      ),
    });
  }
  return series;
}

function inferSeries(rows: ChartRow[], xKey: string): ChartSeriesSpec[] {
  const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return keys
    .filter((key) => key !== xKey && rows.some((row) => typeof row[key] === 'number'))
    .map((dataKey) => ({ dataKey }));
}

export function parseChartArtifact(content: string): ChartParseResult {
  const source = (content ?? '').trim();
  if (!source) return { ok: false, reason: 'This chart artifact has no content yet.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return { ok: false, reason: 'This chart is not valid JSON, so it cannot be plotted.' };
  }

  if (!Array.isArray(parsed) && !isRecord(parsed)) {
    return { ok: false, reason: 'This chart is not a chart definition object.' };
  }
  const spec: Record<string, unknown> = Array.isArray(parsed) ? { data: parsed } : parsed;

  const requestedType = readString(spec, KIND_KEYS)?.toLowerCase();
  const donut = Boolean(
    requestedType && (CHART_DONUT_TYPES as readonly string[]).includes(requestedType),
  );
  const requestedKind = donut ? 'pie' : requestedType;
  if (requestedKind && !(CHART_KINDS as readonly string[]).includes(requestedKind)) {
    return {
      ok: false,
      reason: `Unsupported chart type "${requestedKind}". Supported types: ${[...CHART_KINDS, CHART_DONUT_TYPES[0]].join(', ')}.`,
    };
  }
  const kind = (requestedKind ?? CHART_KINDS[0]) as ChartKind;

  const rawRows = readArray(spec, ROWS_KEYS);
  if (!rawRows) return { ok: false, reason: 'This chart has no data array to plot.' };

  const allRows = rawRows.map(normalizeRow).filter((row): row is ChartRow => row !== null);
  if (allRows.length === 0) return { ok: false, reason: 'This chart has no usable data rows.' };

  const rows = allRows.slice(0, CHART_ROW_CAP);
  const requestedXKey =
    readString(spec, X_KEYS) ?? readAxisKey(spec, AXIS_CONTAINER_KEYS.x) ?? undefined;
  const xKey = pickXKey(rows, requestedXKey);

  const declared = declaredSeries(spec).filter(
    (entry) => entry.dataKey !== xKey && rows.some((row) => typeof row[entry.dataKey] === 'number'),
  );
  const series = (declared.length > 0 ? declared : inferSeries(rows, xKey)).slice(
    0,
    CHART_SERIES_CAP,
  );
  if (series.length === 0) {
    return { ok: false, reason: 'This chart has no numeric series to plot.' };
  }

  return {
    ok: true,
    spec: {
      kind,
      rows,
      xKey,
      series,
      showLegend: readBoolean(spec, LEGEND_KEYS) ?? (series.length > 1 || kind === 'pie'),
      totalRows: allRows.length,
      ...(allRows.length > rows.length ? { exportRows: allRows } : {}),
      title: readString(spec, TITLE_KEYS),
      xLabel: readAxisLabel(spec, AXIS_CONTAINER_KEYS.x),
      yLabel: readAxisLabel(spec, AXIS_CONTAINER_KEYS.y),
      ...(donut ? { donut: true as const } : {}),
    },
  };
}
