import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type PieLabelRenderProps,
} from 'recharts';
import { barValueAxis, lineChartDomain } from './chart-domain';
import {
  chartHoverText,
  formatChartShare,
  formatChartTick,
  type ChartChrome,
  type ChartRenderSpec,
} from './chart-spec';

const AXIS_FONT_SIZE_PX = 12;
const LABELED_X_AXIS_HEIGHT_PX = 48;
const LINE_STROKE_WIDTH = 2;
const LINE_MARKER_MAX_POINTS = 24;
const LINE_MARKER_RADIUS = 3;
const PIE_OUTER_RADIUS = '70%';
const DONUT_INNER_RADIUS = '50%';
const DONUT_LABEL_FONT_SIZE_PX = 14;
const PIE_CENTER = '50%';
const PIE_NAME_MAX_CHARS = 12;
const BAR_RADIUS: [number, number, number, number] = [6, 6, 0, 0];
const BAR_MAX_WIDTH_PX = 64;
const TOOLTIP_RADIUS_PX = 8;
const DEFAULT_SERIES_KEY = 'value';
const SCATTER_X_KEY = 'x';
const SCATTER_Y_KEY = 'y';
/** Up to this many categories every one gets a label; above it recharts thins them. */
const CATEGORY_LABEL_ALL_MAX = 12;
const CATEGORY_LABEL_MAX_LINES = 2;
const CATEGORY_LABEL_LINE_HEIGHT_PX = 14;
const CATEGORY_LABEL_CHAR_WIDTH_EM = 0.6;
const WRAPPED_X_AXIS_HEIGHT_PX = 40;
const ELLIPSIS = '\u2026';

/** Word-wraps a category name into at most `maxLines` lines of `maxChars`, ending the last line
 *  with an ellipsis when it does not fit. The full name stays in the tick's <title>. */
export function wrapCategoryLabel(label: string, maxChars: number, maxLines: number): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const lines: string[] = [];
  let current = '';
  for (const word of label.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= limit || !current) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  const kept = lines
    .slice(0, maxLines)
    .map((line) =>
      line.length > limit ? `${line.slice(0, Math.max(1, limit - 1))}${ELLIPSIS}` : line,
    );
  if (lines.length > maxLines) {
    const last = kept[maxLines - 1]!;
    kept[maxLines - 1] =
      `${last.slice(0, Math.max(1, limit - 1)).replace(new RegExp(`${ELLIPSIS}$`), '')}${ELLIPSIS}`;
  }
  return kept;
}

function CategoryTick({
  x,
  y,
  width,
  visibleTicksCount,
  payload,
  fill,
}: {
  x?: number;
  y?: number;
  width?: number;
  visibleTicksCount?: number;
  payload?: { value?: unknown };
  fill: string;
}) {
  const label = String(payload?.value ?? '');
  const band = (width ?? 0) / Math.max(1, visibleTicksCount ?? 1);
  const lines = wrapCategoryLabel(
    label,
    band / (AXIS_FONT_SIZE_PX * CATEGORY_LABEL_CHAR_WIDTH_EM),
    CATEGORY_LABEL_MAX_LINES,
  );
  // A shortened name keeps the whole one as the tick's hover title; a name shown in full needs none.
  const shortened = lines.join(' ') !== label.trim().split(/\s+/).join(' ');
  return (
    <g transform={`translate(${x ?? 0},${y ?? 0})`} data-chart-category-tick="">
      {shortened ? <title>{label}</title> : null}
      <text
        className="recharts-cartesian-axis-tick-value"
        textAnchor="middle"
        fill={fill}
        fontSize={AXIS_FONT_SIZE_PX}
      >
        {lines.length === 1 ? (
          <tspan x={0} dy={AXIS_FONT_SIZE_PX}>
            {lines[0]}
          </tspan>
        ) : (
          lines.map((line, index) => (
            <tspan
              key={index}
              x={0}
              dy={index === 0 ? AXIS_FONT_SIZE_PX : CATEGORY_LABEL_LINE_HEIGHT_PX}
            >
              {index < lines.length - 1 ? `${line} ` : line}
            </tspan>
          ))
        )}
      </text>
    </g>
  );
}

function ChartHover({
  active,
  label,
  payload,
  chrome,
  formatValue,
}: {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<{
    value?: string | number;
    name?: string | number;
    dataKey?: string | number;
  }>;
  chrome: ChartChrome;
  formatValue?: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div
      data-testid="chart-hover"
      className="rounded-md border px-3 py-2 text-sm"
      style={{ backgroundColor: chrome.surface, borderColor: chrome.border, color: chrome.text }}
    >
      {payload.length === 1
        ? chartHoverText(label, payload[0]?.value, formatValue)
        : payload.map((entry, index) => (
            <p key={entry.dataKey ?? index}>
              {chartHoverText(
                `${label ?? ''}, ${entry.name ?? entry.dataKey ?? ''}`,
                entry.value,
                formatValue,
              )}
            </p>
          ))}
    </div>
  );
}

export interface ChartCanvasProps {
  spec: ChartRenderSpec;
  palette: readonly string[];
  chrome: ChartChrome;
  animate: boolean;
  /** Formats hover values; a surface passes its own rule so hover matches its other figures. */
  formatValue?: (value: number) => string;
}

export default function ChartCanvas({
  spec,
  palette,
  chrome,
  animate,
  formatValue,
}: ChartCanvasProps) {
  const { kind, rows, xKey, series, showLegend } = spec;
  const lineDomain =
    kind === 'line'
      ? lineChartDomain(
          rows as ReadonlyArray<Record<string, unknown>>,
          series.map((entry) => entry.dataKey),
        )
      : null;
  const barAxis =
    kind === 'bar'
      ? barValueAxis(
          rows as ReadonlyArray<Record<string, unknown>>,
          series.map((entry) => entry.dataKey),
        )
      : null;
  const showLineMarkers = rows.length <= LINE_MARKER_MAX_POINTS;
  const colorAt = (index: number, override?: string) =>
    override ?? palette[index % palette.length]!;

  const axisTick = { fill: chrome.axis, fontSize: AXIS_FONT_SIZE_PX };
  const labelEveryCategory = kind === 'bar' && rows.length <= CATEGORY_LABEL_ALL_MAX;
  const categoryAxis = labelEveryCategory
    ? { interval: 0 as const, tick: <CategoryTick fill={chrome.axis} /> }
    : { tick: axisTick };
  const categoryAxisHeight = (labeled: boolean) =>
    labeled
      ? LABELED_X_AXIS_HEIGHT_PX + (labelEveryCategory ? CATEGORY_LABEL_LINE_HEIGHT_PX : 0)
      : labelEveryCategory
        ? WRAPPED_X_AXIS_HEIGHT_PX
        : undefined;
  const xLabel = spec.xLabel
    ? {
        value: spec.xLabel,
        position: 'insideBottom' as const,
        fill: chrome.axis,
        fontSize: AXIS_FONT_SIZE_PX,
      }
    : undefined;
  const tickFormatter = (value: number) => formatChartTick(value);
  const tooltipStyles = {
    contentStyle: {
      background: chrome.surface,
      border: `1px solid ${chrome.border}`,
      borderRadius: TOOLTIP_RADIUS_PX,
      color: chrome.text,
      fontSize: AXIS_FONT_SIZE_PX,
    },
    labelStyle: { color: chrome.label },
    itemStyle: { color: chrome.text },
    ...(formatValue
      ? {
          formatter: (value: unknown) =>
            typeof value === 'number' ? formatValue(value) : String(value ?? ''),
        }
      : {}),
  };
  const legendStyle = { color: chrome.label, fontSize: AXIS_FONT_SIZE_PX };
  // Words in the colour of their mark are too faint in some of the colours.
  const legendText = (name: unknown) => (
    <span style={{ color: chrome.label }}>{String(name ?? '')}</span>
  );
  // Named on the slice too, so that no slice is told from another by its colour alone.
  const shareLabel = ({ x, y, textAnchor, percent, name }: PieLabelRenderProps) => (
    <text
      data-chart-share=""
      x={x}
      y={y}
      textAnchor={textAnchor}
      dominantBaseline="central"
      fill={chrome.label}
      fontSize={DONUT_LABEL_FONT_SIZE_PX}
    >
      {`${wrapCategoryLabel(String(name ?? ''), PIE_NAME_MAX_CHARS, 1)[0] ?? ''} ${formatChartShare(percent ?? 0)}`.trim()}
    </text>
  );

  const chart =
    kind === 'bar' ? (
      <BarChart data={rows}>
        <CartesianGrid vertical={false} stroke={chrome.grid} />
        <XAxis
          dataKey={xKey}
          {...categoryAxis}
          tickLine={false}
          stroke={chrome.grid}
          label={xLabel}
          height={categoryAxisHeight(Boolean(xLabel))}
        />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          tickFormatter={tickFormatter}
          domain={barAxis?.domain ?? [0, 'auto']}
          ticks={barAxis?.ticks}
        />
        <Tooltip
          {...tooltipStyles}
          content={<ChartHover chrome={chrome} formatValue={formatValue} />}
          cursor={{ fill: chrome.hover }}
        />
        {showLegend && <Legend wrapperStyle={legendStyle} formatter={legendText} />}
        {series.map((entry, index) => (
          <Bar
            key={entry.dataKey}
            dataKey={entry.dataKey}
            name={entry.name ?? entry.dataKey}
            fill={colorAt(index, entry.color)}
            radius={BAR_RADIUS}
            maxBarSize={BAR_MAX_WIDTH_PX}
            isAnimationActive={animate}
          />
        ))}
      </BarChart>
    ) : kind === 'line' ? (
      <LineChart data={rows}>
        <CartesianGrid vertical={false} stroke={chrome.grid} />
        <XAxis
          dataKey={xKey}
          tick={axisTick}
          tickLine={false}
          stroke={chrome.grid}
          label={xLabel}
          height={xLabel ? LABELED_X_AXIS_HEIGHT_PX : undefined}
        />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          domain={lineDomain?.domain ?? [0, 'auto']}
          allowDecimals={lineDomain?.allowDecimals ?? false}
        />
        <Tooltip
          {...tooltipStyles}
          content={<ChartHover chrome={chrome} formatValue={formatValue} />}
        />
        {showLegend && <Legend wrapperStyle={legendStyle} formatter={legendText} />}
        {series.map((entry, index) => (
          <Line
            key={entry.dataKey}
            type="monotone"
            dataKey={entry.dataKey}
            name={entry.name ?? entry.dataKey}
            stroke={colorAt(index, entry.color)}
            strokeWidth={LINE_STROKE_WIDTH}
            dot={
              showLineMarkers
                ? {
                    r: LINE_MARKER_RADIUS,
                    fill: colorAt(index, entry.color),
                    stroke: colorAt(index, entry.color),
                  }
                : false
            }
            isAnimationActive={animate}
          />
        ))}
      </LineChart>
    ) : kind === 'scatter' ? (
      <ScatterChart>
        <CartesianGrid stroke={chrome.grid} />
        <XAxis
          type="number"
          dataKey={SCATTER_X_KEY}
          name={spec.xLabel ?? xKey}
          tick={axisTick}
          tickLine={false}
          stroke={chrome.grid}
          label={xLabel}
          height={xLabel ? LABELED_X_AXIS_HEIGHT_PX : undefined}
        />
        <YAxis
          type="number"
          dataKey={SCATTER_Y_KEY}
          name={spec.yLabel}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip {...tooltipStyles} cursor={{ stroke: chrome.grid }} />
        {showLegend && <Legend wrapperStyle={legendStyle} formatter={legendText} />}
        {series.map((entry, index) => (
          <Scatter
            key={entry.dataKey}
            name={entry.name ?? entry.dataKey}
            data={rows.flatMap((row) => {
              const x = row[xKey];
              const y = row[entry.dataKey];
              return typeof x === 'number' && typeof y === 'number'
                ? [{ [SCATTER_X_KEY]: x, [SCATTER_Y_KEY]: y }]
                : [];
            })}
            fill={colorAt(index, entry.color)}
            isAnimationActive={animate}
          />
        ))}
      </ScatterChart>
    ) : (
      <PieChart>
        <Pie
          data={rows}
          dataKey={series[0]?.dataKey ?? DEFAULT_SERIES_KEY}
          nameKey={xKey}
          cx={PIE_CENTER}
          cy={PIE_CENTER}
          outerRadius={PIE_OUTER_RADIUS}
          label={shareLabel}
          {...(spec.donut ? { innerRadius: DONUT_INNER_RADIUS } : {})}
          isAnimationActive={animate}
        >
          {rows.map((row, index) => (
            <Cell key={String(row[xKey] ?? index)} fill={colorAt(index, series[0]?.color)} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyles} />
        {showLegend && (
          <Legend wrapperStyle={legendStyle} formatter={legendText} itemSorter={null} />
        )}
      </PieChart>
    );

  return (
    <ResponsiveContainer width="100%" height="100%">
      {chart}
    </ResponsiveContainer>
  );
}
