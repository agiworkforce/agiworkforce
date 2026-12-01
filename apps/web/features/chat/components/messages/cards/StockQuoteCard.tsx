'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { STOCK_QUOTE_CHART_PATH } from '@agiworkforce/cloud-contracts';
import { Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@agiworkforce/ui';
import {
  STOCK_QUOTE_CHART_RANGES,
  type StockQuoteCardBody,
  type StockQuoteChart,
  type StockQuoteChartRange,
} from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';

const DEFAULT_W = 640;
const PAD_TOP = 14;
const PAD_BOTTOM = 26;
const PAD_RIGHT = 52;

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function signed(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
}

function when(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

function tickLabel(at: number, range: StockQuoteChartRange, timeZone: string): string {
  const date = new Date(at * 1000);
  if (range === '1D') {
    return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric' }).format(date);
  }
  if (range === '5D') {
    return new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date);
  }
  if (range === '5Y') {
    return new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric' }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(
    date,
  );
}

function pointLabel(at: number, range: StockQuoteChartRange, timeZone: string): string {
  const date = new Date(at * 1000);
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    ...(range === '1D' || range === '5D'
      ? { hour: 'numeric', minute: '2-digit' }
      : { year: 'numeric' }),
  }).format(date);
}

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step)
    ticks.push(Number(v.toFixed(6)));
  return ticks;
}

interface ChartGeometry {
  x: (at: number) => number;
  y: (price: number) => number;
  min: number;
  max: number;
  t0: number;
  t1: number;
}

function geometry(
  chart: StockQuoteChart,
  baseline: number | undefined,
  W: number,
  H: number,
): ChartGeometry {
  const prices = chart.points.map(([, p]) => p);
  let min = Math.min(...prices, baseline ?? Infinity);
  let max = Math.max(...prices, baseline ?? -Infinity);
  const pad = (max - min) * 0.08 || max * 0.01 || 1;
  min -= pad;
  max += pad;
  const t0 = chart.points[0]![0];
  const t1 = chart.points.at(-1)![0];
  const innerW = W - PAD_RIGHT;
  const innerH = H - PAD_TOP - PAD_BOTTOM;
  return {
    min,
    max,
    t0,
    t1,
    x: (at) => (t1 === t0 ? 0 : ((at - t0) / (t1 - t0)) * innerW),
    y: (price) => PAD_TOP + (1 - (price - min) / (max - min)) * innerH,
  };
}

function PriceChart({
  chart,
  baseline,
  baselineLabel,
  currency,
  up,
}: {
  chart: StockQuoteChart;
  baseline: number | undefined;
  baselineLabel: string | undefined;
  currency: string;
  up: boolean;
}) {
  const gradientId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at the container's real width, so axis text stays legible on a phone.
  const [W, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry?.contentRect.width ?? 0);
      if (width > 0) setW(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const H = W < 480 ? 180 : 220;
  const g = useMemo(() => geometry(chart, baseline, W, H), [chart, baseline, W, H]);
  const color = up ? 'var(--chat-success-text)' : 'var(--chat-destructive-text)';
  const line = chart.points
    .map(([at, p], i) => `${i ? 'L' : 'M'}${g.x(at).toFixed(1)},${g.y(p).toFixed(1)}`)
    .join('');
  const area = `${line}L${g.x(g.t1).toFixed(1)},${H - PAD_BOTTOM}L0,${H - PAD_BOTTOM}Z`;
  const ticks = niceTicks(g.min, g.max);
  const xTicks = useMemo(() => {
    const count = W < 480 ? 3 : 5;
    return Array.from({ length: count + 1 }, (_, i) => g.t0 + ((g.t1 - g.t0) * i) / count);
  }, [g, W]);

  const onMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = ((event.clientX - rect.left) / rect.width) * W;
      let best = 0;
      let bestDist = Infinity;
      chart.points.forEach(([at], i) => {
        const dist = Math.abs(g.x(at) - ratio);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      setHover(best);
    },
    [chart.points, g, W],
  );

  const hovered = hover === null ? null : chart.points[hover];
  const first = chart.points[0]![1];
  const last = chart.points.at(-1)![1];
  const summary =
    `${chart.range} price chart from ${money(first, currency)} to ${money(last, currency)}, ` +
    `low ${money(Math.min(...chart.points.map(([, p]) => p)), currency)}, ` +
    `high ${money(Math.max(...chart.points.map(([, p]) => p)), currency)}.`;

  return (
    <div ref={wrapRef} className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y select-none"
        role="img"
        aria-label={summary}
        data-testid="stock-quote-chart"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1="0"
              x2={W - PAD_RIGHT}
              y1={g.y(tick)}
              y2={g.y(tick)}
              stroke="var(--chat-border)"
              strokeWidth="1"
            />
            <text
              x={W - PAD_RIGHT + 6}
              y={g.y(tick) + 4}
              fontSize="11"
              fill="var(--chat-text-muted)"
              className="tabular-nums"
            >
              {tick.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </text>
          </g>
        ))}
        {chart.regularStart !== undefined && chart.regularStart > g.t0 ? (
          <rect
            data-testid="stock-quote-extended-shade"
            x="0"
            y={PAD_TOP}
            width={Math.max(0, g.x(chart.regularStart))}
            height={H - PAD_TOP - PAD_BOTTOM}
            fill="var(--chat-surface-hover)"
            opacity="0.6"
          />
        ) : null}
        {chart.regularEnd !== undefined && chart.regularEnd < g.t1 ? (
          <rect
            data-testid="stock-quote-extended-shade"
            x={g.x(chart.regularEnd)}
            y={PAD_TOP}
            width={Math.max(0, W - PAD_RIGHT - g.x(chart.regularEnd))}
            height={H - PAD_TOP - PAD_BOTTOM}
            fill="var(--chat-surface-hover)"
            opacity="0.6"
          />
        ) : null}
        <path d={area} fill={`url(#${gradientId})`} />
        {baseline !== undefined ? (
          <g data-testid="stock-quote-baseline">
            <line
              x1="0"
              x2={W - PAD_RIGHT}
              y1={g.y(baseline)}
              y2={g.y(baseline)}
              stroke="var(--chat-text-muted)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          </g>
        ) : null}
        <path d={line} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" />
        {xTicks.map((at, i) => (
          <text
            key={at}
            x={Math.min(Math.max(g.x(at), 14), W - PAD_RIGHT - 14)}
            y={H - 8}
            fontSize="11"
            textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            fill="var(--chat-text-muted)"
          >
            {tickLabel(at, chart.range, chart.timeZone)}
          </text>
        ))}
        {hovered ? (
          <g>
            <line
              x1={g.x(hovered[0])}
              x2={g.x(hovered[0])}
              y1={PAD_TOP}
              y2={H - PAD_BOTTOM}
              stroke="var(--chat-text-muted)"
              strokeWidth="1"
            />
            <circle cx={g.x(hovered[0])} cy={g.y(hovered[1])} r="3.5" fill={color} />
          </g>
        ) : null}
      </svg>
      {baseline !== undefined && baselineLabel ? (
        <span
          className="pointer-events-none absolute right-14 rounded-full border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] px-2 py-0.5 text-caption text-[color:var(--chat-text-muted)] tabular-nums"
          style={{ top: `calc(${(g.y(baseline) / H) * 100}% - 22px)` }}
        >
          {baselineLabel} {money(baseline, currency)}
        </span>
      ) : null}
      {hovered ? (
        <div
          data-testid="stock-quote-tooltip"
          className="pointer-events-none absolute top-1 rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] px-2 py-1 text-xs shadow-sm"
          style={{
            left: `clamp(0px, calc(${(g.x(hovered[0]) / W) * 100}% - 60px), calc(100% - 140px))`,
          }}
        >
          <div className="font-semibold tabular-nums text-[color:var(--chat-text-primary)]">
            {money(hovered[1], currency)}
          </div>
          <div className="text-[color:var(--chat-text-muted)]">
            {pointLabel(hovered[0], chart.range, chart.timeZone)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ChartData({
  chart,
  currency,
  symbol,
}: {
  chart: StockQuoteChart;
  currency: string;
  symbol: string;
}) {
  const [open, setOpen] = useState(false);
  const formatDate = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: chart.timeZone,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }),
    [chart.timeZone],
  );
  return (
    <details
      className="mt-2 rounded-lg border border-[var(--chat-border)]"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="min-h-8 cursor-pointer rounded-lg px-3 py-2 text-xs font-medium text-[color:var(--chat-text-secondary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--chat-focus-ring)] pointer-coarse:min-h-11">
        View chart data
      </summary>
      {open ? (
        <div
          role="region"
          aria-label={`${symbol} ${chart.range} chart data`}
          tabIndex={0}
          className="max-h-64 overflow-auto border-t border-[var(--chat-border)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--chat-focus-ring)]"
        >
          <table className="w-full text-start text-xs tabular-nums">
            <caption className="sr-only">
              {symbol} {chart.range} prices
            </caption>
            <thead>
              <tr className="border-b border-[var(--chat-border)] text-[color:var(--chat-text-secondary)]">
                <th scope="col" className="px-3 py-2 text-start font-medium">
                  Date and time
                </th>
                <th scope="col" className="px-3 py-2 text-end font-medium">
                  Price
                </th>
              </tr>
            </thead>
            <tbody>
              {chart.points.map(([at, price], index) => {
                const date = new Date(at * 1000);
                return (
                  <tr
                    key={`${at}-${index}`}
                    className="border-b border-[var(--chat-border)] last:border-b-0"
                  >
                    <th
                      scope="row"
                      className="px-3 py-2 text-start font-normal text-[color:var(--chat-text-secondary)]"
                    >
                      <time dateTime={date.toISOString()}>{formatDate.format(date)}</time>
                    </th>
                    <td className="px-3 py-2 text-end text-[color:var(--chat-text-primary)]">
                      {money(price, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}

function Change({
  change,
  percent,
  className,
}: {
  change: number;
  percent: number;
  className?: string;
}) {
  const up = change >= 0;
  return (
    <span
      className={cn(
        'tabular-nums',
        up ? 'text-[color:var(--chat-success-text)]' : 'text-[color:var(--chat-destructive-text)]',
        className,
      )}
    >
      {signed(change)} ({up ? '▲' : '▼'} {Math.abs(percent).toFixed(2)}%)
    </span>
  );
}

function Logo({ body }: { body: StockQuoteCardBody }) {
  const [failed, setFailed] = useState(false);
  if (body.logoUrl && !failed) {
    return (
      <img
        src={body.logoUrl}
        alt=""
        className="size-9 shrink-0 rounded-lg bg-[var(--plate-fill)] object-contain p-0.5"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--chat-accent-primary-soft,var(--chat-border))] text-xs font-semibold text-[color:var(--chat-text-primary)]"
    >
      {body.symbol.slice(0, 4)}
    </span>
  );
}

export interface StockQuoteCardProps {
  body: StockQuoteCardBody;
  fetchChart?: (symbol: string, range: StockQuoteChartRange) => Promise<StockQuoteChart | null>;
}

async function defaultFetchChart(symbol: string, range: StockQuoteChartRange) {
  const url = `${STOCK_QUOTE_CHART_PATH}?symbol=${encodeURIComponent(symbol)}&range=${range}`;
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) return null;
  const json = (await response.json()) as { chart?: StockQuoteChart | null };
  return json.chart ?? null;
}

export function StockQuoteCard({ body, fetchChart = defaultFetchChart }: StockQuoteCardProps) {
  const timeZone = body.chart?.timeZone ?? 'America/New_York';
  const [range, setRange] = useState<StockQuoteChartRange>(body.chart?.range ?? '1D');
  const [charts, setCharts] = useState<
    Partial<Record<StockQuoteChartRange, StockQuoteChart | 'loading' | null>>
  >(body.chart ? { [body.chart.range]: body.chart } : {});
  const pending = useRef(new Set<StockQuoteChartRange>());
  const activeChart = charts[range];
  const loading = activeChart === 'loading';
  const chart = loading ? null : activeChart;

  const choose = useCallback(
    async (next: StockQuoteChartRange) => {
      setRange(next);
      if (charts[next] !== undefined || pending.current.has(next)) return;
      pending.current.add(next);
      setCharts((prev) => ({ ...prev, [next]: 'loading' }));
      try {
        const loaded = await fetchChart(body.symbol, next);
        setCharts((prev) => ({ ...prev, [next]: loaded }));
      } catch {
        setCharts((prev) => ({ ...prev, [next]: null }));
      } finally {
        pending.current.delete(next);
      }
    },
    [body.symbol, charts, fetchChart],
  );

  const baseline = range === '1D' ? body.previousClose : chart?.points[0]?.[1];
  const lastPrice = chart?.points.at(-1)?.[1] ?? body.price;
  const up = baseline === undefined ? body.change >= 0 : lastPrice >= baseline;
  const rangeChange =
    range !== '1D' && chart && baseline !== undefined
      ? { change: lastPrice - baseline, percent: ((lastPrice - baseline) / baseline) * 100 }
      : null;
  const priceLabel = body.session === 'regular' ? 'Live' : 'At close';

  return (
    <section
      aria-label={`${body.name} stock quote`}
      data-testid="interactive-card-stock-quote"
      className="my-3 overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)]"
    >
      <header className="flex items-center gap-3 px-4 pb-2 pt-3">
        <Logo body={body} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[color:var(--chat-text-primary)]">
            {body.name}
          </p>
          <p className="truncate text-xs text-[color:var(--chat-text-muted)]">
            {body.symbol}
            {body.exchange ? ` · ${body.exchange}` : ''}
          </p>
        </div>
        {body.sample ? (
          <span
            data-testid="stock-quote-sample"
            className="shrink-0 rounded-full border border-[var(--chat-warning-border)] bg-[var(--chat-warning-bg)] px-2 py-0.5 text-caption font-medium text-[color:var(--chat-warning-fg)]"
          >
            Sample data
          </span>
        ) : null}
      </header>

      <div className="grid gap-3 border-y border-[var(--chat-border)] px-4 py-3 sm:grid-cols-2">
        <div>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span
              data-testid="stock-quote-price"
              className="text-2xl font-semibold tabular-nums text-[color:var(--chat-text-primary)]"
            >
              {money(body.price, body.currency)}
            </span>
            <Change
              change={body.change}
              percent={body.changePercent}
              className="text-sm font-medium"
            />
          </p>
          <p className="mt-0.5 text-xs text-[color:var(--chat-text-muted)]">
            {priceLabel}: {when(body.asOf, timeZone)}
          </p>
        </div>
        {body.extended ? (
          <div
            data-testid="stock-quote-extended"
            className="sm:border-l sm:border-[var(--chat-border)] sm:pl-4"
          >
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-semibold tabular-nums text-[color:var(--chat-text-primary)]">
                {money(body.extended.price, body.currency)}
              </span>
              <Change
                change={body.extended.change}
                percent={body.extended.changePercent}
                className="text-sm font-medium"
              />
            </p>
            <p className="mt-0.5 text-xs text-[color:var(--chat-text-muted)]">
              {body.extended.session === 'pre' ? 'Pre-market' : 'After hours'}:{' '}
              {when(body.extended.asOf, timeZone)}
            </p>
          </div>
        ) : null}
      </div>

      <Tabs
        className="px-4 pt-3"
        value={range}
        activationMode="manual"
        onValueChange={(value) => {
          const next = STOCK_QUOTE_CHART_RANGES.find((option) => option === value);
          if (next) void choose(next);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList
            aria-label="Chart range"
            className="flex h-auto flex-wrap justify-start gap-1 bg-transparent p-0"
          >
            {STOCK_QUOTE_CHART_RANGES.map((option) => (
              <TabsTrigger
                key={option}
                value={option}
                data-testid={`stock-quote-range-${option}`}
                onClick={
                  option === range && activeChart === undefined
                    ? () => void choose(option)
                    : undefined
                }
                className="min-h-8 rounded-full px-2.5 py-0 text-xs font-medium tabular-nums text-[color:var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-border)] focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11 data-[state=active]:bg-[var(--chat-text-primary)] data-[state=active]:text-[color:var(--chat-surface-elevated)] data-[state=active]:shadow-none"
              >
                {option}
              </TabsTrigger>
            ))}
          </TabsList>
          {rangeChange ? (
            <Change
              change={rangeChange.change}
              percent={rangeChange.percent}
              className="text-xs font-medium"
            />
          ) : null}
        </div>
        {STOCK_QUOTE_CHART_RANGES.map((option) => (
          <TabsContent
            key={option}
            value={option}
            className="min-h-[120px]"
            aria-busy={option === range && loading}
          >
            {option === range &&
              (chart ? (
                <>
                  <PriceChart
                    chart={chart}
                    baseline={baseline}
                    baselineLabel={range === '1D' ? 'Prev close' : undefined}
                    currency={body.currency}
                    up={up}
                  />
                  <ChartData chart={chart} currency={body.currency} symbol={body.symbol} />
                </>
              ) : loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[color:var(--chat-text-muted)]">
                  <Spinner size="sm" aria-hidden="true" />
                  <span>Loading chart…</span>
                </div>
              ) : (
                <p className="py-10 text-center text-xs text-[color:var(--chat-text-muted)]">
                  Chart not available for this range.
                </p>
              ))}
          </TabsContent>
        ))}
      </Tabs>

      {body.stats.length > 0 ? (
        <div className="mt-3 overflow-hidden border-t border-[var(--chat-border)]">
          <dl
            data-testid="stock-quote-stats"
            className="-mb-px -mr-px grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          >
            {body.stats.map((stat) => (
              <div
                key={stat.label}
                className="flex min-w-0 items-baseline justify-between gap-3 border-b border-r border-[var(--chat-border)] px-4 py-2 text-sm"
              >
                <dt className="shrink-0 text-[color:var(--chat-text-muted)]">{stat.label}</dt>
                <dd className="min-w-0 truncate whitespace-nowrap text-right font-medium tabular-nums text-[color:var(--chat-text-primary)]">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <p className="px-4 py-2 text-caption text-[color:var(--chat-text-muted)]">
        {body.sample ? (
          'Made-up prices for testing. Not market data.'
        ) : (
          <>
            Data from{' '}
            <a
              href={body.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              {body.source.name}
            </a>
            . Prices may be delayed. Not investment advice.
          </>
        )}
      </p>
    </section>
  );
}
