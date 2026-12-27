import { agiBrandScale, agiPalette, type AgiThemeMode } from '@agiworkforce/design-tokens';
import { translateUiPlural } from '@agiworkforce/ui';
import type { ChartCellValue, ChartRenderSpec, ChartSeriesSpec } from '@agiworkforce/types';

export {
  CHART_DONUT_TYPES,
  CHART_KINDS,
  CHART_RENDER_KINDS,
  CHART_ROW_CAP,
  CHART_SERIES_CAP,
  parseChartArtifact,
  toChartNumber,
} from '@agiworkforce/types';
export type {
  ChartCellValue,
  ChartKind,
  ChartParseResult,
  ChartRenderKind,
  ChartRenderSpec,
  ChartRow,
  ChartSeriesSpec,
  ChartSpec,
} from '@agiworkforce/types';

const HEX_SHORTHAND_LENGTH = 3;
const HEX_CHANNEL_OFFSETS = [0, 2, 4] as const;
const HEX_CHANNEL_WIDTH = 2;
const HEX_RADIX = 16;
const CHANNEL_MAX = 255;
const SERIES_SHADE_RATIO = 0.45;

const HEX_RE = /^[0-9a-f]{6}$/i;
const PERCENT = 100;
const TICK_SIGNIFICANT_DIGITS = 3;

export interface ChartChrome {
  grid: string;
  axis: string;
  label: string;
  surface: string;
  border: string;
  text: string;
  hover: string;
}

function parseHexChannels(value: string): number[] | null {
  const hex = value.trim().replace('#', '');
  const full =
    hex.length === HEX_SHORTHAND_LENGTH
      ? hex
          .split('')
          .map((char) => char + char)
          .join('')
      : hex;
  if (!HEX_RE.test(full)) return null;
  return HEX_CHANNEL_OFFSETS.map((offset) =>
    parseInt(full.slice(offset, offset + HEX_CHANNEL_WIDTH), HEX_RADIX),
  );
}

function toHexColor(channels: number[]): string {
  return `#${channels
    .map((channel) =>
      Math.max(0, Math.min(CHANNEL_MAX, channel))
        .toString(HEX_RADIX)
        .padStart(HEX_CHANNEL_WIDTH, '0'),
    )
    .join('')}`;
}

function mixColor(from: string, to: string, ratio: number): string {
  const a = parseHexChannels(from);
  const b = parseHexChannels(to);
  if (!a || !b) return from;
  return toHexColor(a.map((channel, index) => Math.round(channel + (b[index]! - channel) * ratio)));
}

/** Long enough that every series the parser admits gets its own colour. */
export function chartSeriesPalette(mode: AgiThemeMode): readonly string[] {
  const tokens = agiPalette[mode];
  const base = [
    tokens.accent.primary,
    agiBrandScale['terra-cotta'].DEFAULT,
    agiBrandScale.teal.DEFAULT,
    tokens.state.success,
    tokens.state.warning,
    tokens.state.danger,
    agiBrandScale['warm-peach'].DEFAULT,
  ];
  return [
    ...base,
    ...base.map((color) => mixColor(color, tokens.text.primary, SERIES_SHADE_RATIO)),
  ];
}

export function chartChrome(mode: AgiThemeMode): ChartChrome {
  const tokens = agiPalette[mode];
  return {
    grid: tokens.border.subtle,
    axis: tokens.text.muted,
    label: tokens.text.secondary,
    surface: tokens.surface.overlay,
    border: tokens.border.strong,
    text: tokens.text.primary,
    hover: tokens.surface.hover,
  };
}

function formatChartValue(value: ChartCellValue | undefined): string {
  if (typeof value === 'number') return value.toLocaleString();
  return value ?? '';
}

/** Hover text for one plotted point: the category, then the value. */
export function chartHoverText(
  label: unknown,
  value: unknown,
  formatValue: (value: number) => string = (number) => number.toLocaleString(),
): string {
  const category = label == null || label === '' ? 'Value' : String(label);
  const shown = typeof value === 'number' ? formatValue(value) : value == null ? '' : String(value);
  return shown ? `${category}: ${shown}` : category;
}

/** An axis tick in compact form: 1,600 reads 1.6K and 2,500,000 reads 2.5M. */
export function formatChartTick(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumSignificantDigits: TICK_SIGNIFICANT_DIGITS,
  }).format(value);
}

export function formatChartShare(share: number): string {
  const percent = share * PERCENT;
  if (percent > 0 && percent < 1) return '<1%';
  return `${Math.round(percent)}%`;
}

function describeSeries(spec: ChartRenderSpec, entry: ChartSeriesSpec): string | null {
  const points = spec.rows
    .map((row) => ({ category: row[spec.xKey], value: row[entry.dataKey] }))
    .filter(
      (point): point is { category: ChartCellValue | undefined; value: number } =>
        typeof point.value === 'number',
    );
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const label = entry.name ?? entry.dataKey;
  const at = (point: { category: ChartCellValue | undefined; value: number }) =>
    `${formatChartValue(point.value)} at ${formatChartValue(point.category)}`;
  const lowest = points.reduce((low, point) => (point.value < low.value ? point : low));
  const highest = points.reduce((high, point) => (point.value > high.value ? point : high));
  if (spec.kind === 'pie') {
    const total = points.reduce((sum, point) => sum + point.value, 0);
    if (spec.donut && total > 0) {
      const shares = points
        .map(
          (point) => `${formatChartValue(point.category)} ${formatChartShare(point.value / total)}`,
        )
        .join(', ');
      return `${label}: total ${formatChartValue(total)}, ${shares}.`;
    }
    return `${label}: total ${formatChartValue(total)}, largest ${at(highest)}, smallest ${at(lowest)}.`;
  }
  return `${label}: starts at ${at(first)}, ends at ${at(last)}, lowest ${at(lowest)}, highest ${at(highest)}.`;
}

export function summarizeChart(spec: ChartRenderSpec, fallbackTitle?: string): string {
  const rawTitle = spec.title ?? fallbackTitle?.trim();
  let titleEnd = rawTitle?.length ?? 0;
  while (titleEnd > 0 && '.!?'.includes(rawTitle![titleEnd - 1]!)) titleEnd -= 1;
  const title = rawTitle?.slice(0, titleEnd);
  const xAxis = spec.xLabel ?? spec.xKey;
  const pointCount = translateUiPlural('chat', 'counts.chartPoints', spec.rows.length, {
    one: '{{count}} point',
    other: '{{count}} points',
  });
  const plotted =
    spec.kind === 'pie'
      ? `${spec.donut ? 'Donut' : 'Pie'} chart of ${pointCount}, one slice per ${xAxis}.`
      : `${spec.kind === 'bar' ? 'Bar' : spec.kind === 'scatter' ? 'Scatter' : 'Line'} chart of ${pointCount}, ${xAxis} on the horizontal axis${spec.yLabel ? ` and ${spec.yLabel} on the vertical axis` : ''}.`;
  const truncated =
    spec.totalRows > spec.rows.length
      ? `Showing the first ${spec.rows.length} of ${spec.totalRows} points.`
      : null;
  return [
    title ? `${title}.` : null,
    plotted,
    truncated,
    ...spec.series.map((entry) => describeSeries(spec, entry)),
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ');
}
