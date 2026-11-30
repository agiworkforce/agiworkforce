import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { STOCK_QUOTE_CHART_PATH, StockQuoteCardBodySchema } from '@agiworkforce/cloud-contracts';
import {
  STOCK_QUOTE_CHART_RANGES,
  type StockQuoteCardBody,
  type StockQuoteChart,
  type StockQuoteChartRange,
} from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { api } from '@/services/api';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { type ColorScheme, useThemeColors } from '@/src/ui/theme';
import { radii, spacing, typeScale } from '@/src/ui/theme/tokens';

const PLOT_WIDTH = 320;
const PLOT_HEIGHT = 120;
const TOUCH_TARGET = 44;

function money(value: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}

function dateLabel(date: Date, timeZone = 'UTC', showTime = true): string {
  if (!Number.isFinite(date.getTime())) return '';
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    ...(showTime
      ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }
      : { year: 'numeric' }),
  };
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(date);
  }
}

function PriceChange({
  change,
  percent,
  colors,
}: {
  change: number;
  percent: number;
  colors: ColorScheme;
}) {
  const sign = change > 0 ? '+' : change < 0 ? '−' : '';
  return (
    <Text
      style={{
        color: change >= 0 ? colors.agentSuccess : colors.agentError,
        fontSize: typeScale.subhead,
        fontVariant: ['tabular-nums'],
      }}
    >
      {`${sign}${Math.abs(change).toFixed(2)} (${change >= 0 ? '▲' : '▼'} ${Math.abs(percent).toFixed(2)}%)`}
    </Text>
  );
}

function QuoteChart({
  chart,
  body,
  colors,
}: {
  chart: StockQuoteChart;
  body: StockQuoteCardBody;
  colors: ColorScheme;
}) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [width, setWidth] = useState(PLOT_WIDTH);
  const points = [...chart.points].sort(([left], [right]) => left - right);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const baseline = chart.range === '1D' ? body.previousClose : first[1];
  const quotes = points.map(([, price]) => price);
  if (baseline !== undefined) quotes.push(baseline);
  const low = Math.min(...quotes);
  const high = Math.max(...quotes);
  const pad = (high - low || Math.abs(high) || 1) * 0.08;
  const x = (at: number) => ((at - first[0]) / (last[0] - first[0] || 1)) * PLOT_WIDTH;
  const y = (price: number) => PLOT_HEIGHT * (1 - (price - low + pad) / (high - low + 2 * pad));
  const positive = baseline === undefined ? body.change >= 0 : last[1] >= baseline;
  const stroke = positive ? colors.agentSuccess : colors.agentError;
  const selected = selectedIndex === null ? undefined : points[selectedIndex];
  const showTime = chart.range === '1D' || chart.range === '5D';
  const describePoint = ([at, price]: [number, number]) =>
    `${dateLabel(new Date(at * 1000), chart.timeZone, showTime)}: ${money(price, body.currency)}`;
  const regularStart = chart.regularStart === undefined ? 0 : Math.max(0, x(chart.regularStart));
  const regularEnd =
    chart.regularEnd === undefined ? PLOT_WIDTH : Math.min(PLOT_WIDTH, x(chart.regularEnd));
  const previousClose =
    chart.range === '1D' && baseline !== undefined
      ? `Previous close ${money(baseline, body.currency)}`
      : null;

  return (
    <View style={{ gap: spacing.xs }}>
      {chart.range !== '1D' && baseline !== undefined && baseline !== 0 ? (
        <PriceChange
          change={last[1] - baseline}
          percent={((last[1] - baseline) / baseline) * 100}
          colors={colors}
        />
      ) : null}
      <PressableBox
        accessibilityRole="adjustable"
        accessibilityLabel={`${body.symbol} price chart, ${chart.range}`}
        accessibilityValue={{ text: describePoint(selected ?? last) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          const direction = actionName === 'increment' ? 1 : -1;
          setSelectedIndex((current) =>
            Math.max(0, Math.min(points.length - 1, (current ?? 0) + direction)),
          );
        }}
        onLayout={({ nativeEvent }) => setWidth(Math.max(1, nativeEvent.layout.width))}
        onPress={({ nativeEvent }) => {
          const target = (nativeEvent.locationX / width) * PLOT_WIDTH;
          setSelectedIndex(
            points.reduce(
              (nearest, [at], index) =>
                Math.abs(x(at) - target) < Math.abs(x(points[nearest]![0]) - target)
                  ? index
                  : nearest,
              0,
            ),
          );
        }}
      >
        <Svg
          width="100%"
          height={PLOT_HEIGHT}
          preserveAspectRatio="none"
          viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
          pointerEvents="none"
        >
          {chart.range === '1D' && regularStart > 0 ? (
            <Rect
              width={Math.min(PLOT_WIDTH, regularStart)}
              height={PLOT_HEIGHT}
              fill={colors.surfaceHover}
            />
          ) : null}
          {chart.range === '1D' && regularEnd < PLOT_WIDTH ? (
            <Rect
              x={Math.max(0, regularEnd)}
              width={Math.min(PLOT_WIDTH, PLOT_WIDTH - regularEnd)}
              height={PLOT_HEIGHT}
              fill={colors.surfaceHover}
            />
          ) : null}
          {baseline !== undefined ? (
            <Line
              x1={0}
              y1={y(baseline)}
              x2={PLOT_WIDTH}
              y2={y(baseline)}
              stroke={colors.textMuted}
              strokeDasharray="4 4"
            />
          ) : null}
          <Polyline
            points={points.map(([at, price]) => `${x(at)},${y(price)}`).join(' ')}
            stroke={stroke}
            strokeWidth={2}
            fill="none"
          />
          {selected ? <Circle cx={x(selected[0])} cy={y(selected[1])} r={4} fill={stroke} /> : null}
        </Svg>
      </PressableBox>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: spacing.xs,
        }}
      >
        <Text style={{ fontSize: typeScale.caption, color: colors.textSecondary }}>
          {dateLabel(new Date(first[0] * 1000), chart.timeZone, showTime)}
        </Text>
        <Text style={{ fontSize: typeScale.caption, color: colors.textSecondary }}>
          {dateLabel(new Date(last[0] * 1000), chart.timeZone, showTime)}
        </Text>
      </View>
      {previousClose || selected ? (
        <Text style={{ fontSize: typeScale.caption, color: colors.textSecondary }}>
          {selected ? describePoint(selected) : previousClose}
        </Text>
      ) : null}
    </View>
  );
}

interface StockQuoteCardProps {
  body: StockQuoteCardBody;
  canLoadFromCloud?: boolean;
}

function QuoteBody({ body, canLoadFromCloud }: StockQuoteCardProps) {
  const colors = useThemeColors();
  const [range, setRange] = useState<StockQuoteChartRange>(body.chart?.range ?? '1D');
  const [charts, setCharts] = useState<
    Partial<Record<StockQuoteChartRange, StockQuoteChart | null>>
  >({});
  const requests = useRef(new Map<StockQuoteChartRange, AbortController>());
  const [loading, setLoading] = useState<ReadonlySet<StockQuoteChartRange>>(new Set());
  const chart = body.chart?.range === range ? body.chart : charts[range];
  const canLoad = canLoadFromCloud && !body.sample;

  useEffect(() => {
    const pending = requests.current;
    return () => {
      for (const controller of pending.values()) controller.abort();
      pending.clear();
    };
  }, []);

  const choose = async (next: StockQuoteChartRange) => {
    setRange(next);
    if (!canLoad || body.chart?.range === next || charts[next] || requests.current.has(next))
      return;
    const accountEpoch = captureCloudAccountEpoch();
    if (!accountEpoch) return;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && isCloudAccountEpochCurrent(accountEpoch);
    requests.current.set(next, controller);
    setLoading((previous) => new Set(previous).add(next));
    try {
      const response = await api.get<{ chart?: unknown }>(
        `${STOCK_QUOTE_CHART_PATH}?symbol=${encodeURIComponent(body.symbol)}&range=${next}`,
        { signal: controller.signal, accountEpoch },
      );
      const result = StockQuoteCardBodySchema.shape.chart.safeParse(response.chart);
      if (isCurrent()) {
        setCharts((previous) => ({
          ...previous,
          [next]: result.data?.range === next ? result.data : null,
        }));
      }
    } catch {
      if (isCurrent()) setCharts((previous) => ({ ...previous, [next]: null }));
    } finally {
      requests.current.delete(next);
      if (!controller.signal.aborted) {
        setLoading((previous) => {
          const remaining = new Set(previous);
          remaining.delete(next);
          return remaining;
        });
      }
    }
  };

  const timeZone = body.chart?.timeZone;
  const caption = { fontSize: typeScale.caption, color: colors.textSecondary };
  const title = {
    fontSize: typeScale.callout,
    fontWeight: '600' as const,
    color: colors.textPrimary,
  };
  const divider = { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md };
  const extended = body.extended;
  return (
    <View
      style={{
        gap: spacing.md,
        marginVertical: spacing.sm,
        padding: spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radii.xl,
        borderCurve: 'continuous',
        backgroundColor: colors.surfaceElevated,
      }}
    >
      <View>
        <Text accessibilityRole="header" style={title}>
          {body.name}
        </Text>
        <Text style={caption}>{[body.symbol, body.exchange].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={{ ...divider, gap: spacing.sm }}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            gap: spacing.sm,
          }}
        >
          <Text
            selectable
            style={{ ...title, fontSize: typeScale.title1, fontVariant: ['tabular-nums'] }}
          >
            {money(body.price, body.currency)}
          </Text>
          <PriceChange change={body.change} percent={body.changePercent} colors={colors} />
        </View>
        <Text style={caption}>
          {body.session === 'regular' ? 'Live' : 'At close'}:{' '}
          {dateLabel(new Date(body.asOf), timeZone)}
        </Text>
        {extended ? (
          <View style={{ gap: spacing.xs }}>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                gap: spacing.sm,
              }}
            >
              <Text selectable style={{ ...title, fontVariant: ['tabular-nums'] }}>
                {money(extended.price, body.currency)}
              </Text>
              <PriceChange
                change={extended.change}
                percent={extended.changePercent}
                colors={colors}
              />
            </View>
            <Text style={caption}>
              {extended.session === 'pre' ? 'Pre-market' : 'After hours'}:{' '}
              {dateLabel(new Date(extended.asOf), timeZone)}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ ...divider, gap: spacing.xs }}>
        {canLoad ? (
          <View
            accessibilityRole="tablist"
            accessibilityLabel="Chart range"
            style={{ flexDirection: 'row', flexWrap: 'wrap' }}
          >
            {STOCK_QUOTE_CHART_RANGES.map((option) => (
              <PressableBox
                key={option}
                accessibilityRole="tab"
                accessibilityState={{ selected: option === range }}
                onPress={() => void choose(option)}
                style={{
                  minWidth: TOUCH_TARGET,
                  minHeight: TOUCH_TARGET,
                  paddingHorizontal: spacing.xs,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radii.lg,
                  ...(option === range ? { backgroundColor: colors.surfaceHover } : {}),
                }}
              >
                <Text style={option === range ? title : caption}>{option}</Text>
              </PressableBox>
            ))}
          </View>
        ) : null}
        {chart ? (
          <QuoteChart key={range} chart={chart} body={body} colors={colors} />
        ) : (
          <Text accessibilityLiveRegion="polite" style={caption}>
            {loading.has(range) ? 'Loading chart…' : 'Chart not available for this range.'}
          </Text>
        )}
      </View>
      {body.stats.length > 0 ? (
        <View style={{ ...divider, gap: spacing.sm }}>
          {body.stats.map(({ label, value }, index) => (
            <View
              key={`${label}-${index}`}
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}
            >
              <Text style={{ ...caption, flexShrink: 1 }}>{label}</Text>
              <Text
                selectable
                style={{
                  ...title,
                  flexShrink: 1,
                  textAlign: 'right',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {body.sample ? (
        <Text style={caption}>Sample data for testing.</Text>
      ) : (
        <View style={{ gap: spacing.xs }}>
          <PressableBox
            accessibilityRole="link"
            style={{ minHeight: TOUCH_TARGET, alignSelf: 'flex-start', justifyContent: 'center' }}
            onPress={() => {
              void openUntrustedUrlInAppBrowser(body.source.url).then((opened) => {
                if (!opened)
                  Alert.alert('Could not open this link', 'Check your connection and try again.');
              });
            }}
          >
            <Text style={{ ...caption, textDecorationLine: 'underline' }}>
              Data from {body.source.name}
            </Text>
          </PressableBox>
          <Text style={caption}>Prices may be delayed.</Text>
        </View>
      )}
    </View>
  );
}

export function StockQuoteCard(props: StockQuoteCardProps) {
  return <QuoteBody key={`${props.body.symbol}:${props.body.asOf}`} {...props} />;
}
