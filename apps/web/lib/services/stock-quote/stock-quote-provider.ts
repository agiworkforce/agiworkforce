import 'server-only';

import type {
  StockQuoteChart,
  StockQuoteChartRange,
  StockQuoteExtendedPrice,
  StockQuotePricePoint,
  StockQuoteSession,
} from '@agiworkforce/types';

/** What any market-data provider returns for one symbol, before formatting. */
export interface StockSnapshot {
  symbol: string;
  name: string;
  exchange?: string;
  currency: string;
  logoUrl?: string;
  price: number;
  /** Absent when the provider sent no change and no previous close to work it out from. */
  change?: number;
  changePercent?: number;
  /** Absent when the provider sent no timestamp: a price with no time is never stamped "now". */
  asOf?: Date;
  /** Absent with `asOf`: without a trade time there is nothing to say a session from. */
  session?: StockQuoteSession;
  extended?: Omit<StockQuoteExtendedPrice, 'asOf'> & { asOf: Date };
  previousClose?: number;
  open?: number;
  dayLow?: number;
  dayHigh?: number;
  yearLow?: number;
  yearHigh?: number;
  marketCap?: number;
  volume?: number;
  avgVolume?: number;
  peRatio?: number;
  eps?: number;
  dividendYieldPercent?: number;
}

export interface StockQuoteProvider {
  readonly name: string;
  readonly url: string;
  readonly sample: boolean;
  snapshot(symbol: string, signal: AbortSignal): Promise<StockSnapshot | null>;
  chart(
    symbol: string,
    range: StockQuoteChartRange,
    signal: AbortSignal,
  ): Promise<StockQuoteChart | null>;
}

export const US_MARKET_TIME_ZONE = 'America/New_York';
const MAX_POINTS = 390;

/** Unix seconds for a wall-clock time in a time zone ("2026-11-25 15:55:00"). */
export function zonedWallTimeToUnix(wall: string, timeZone: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m;
  const asUtc = Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(se ?? 0));
  // The zone's offset at that instant, found by formatting the UTC guess back.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(asUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const zonedAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - (zonedAsUtc - asUtc)) / 1000);
}

/** Keep at most `max` points, evenly, always keeping the last one. */
export function thinPoints(
  points: StockQuotePricePoint[],
  max = MAX_POINTS,
): StockQuotePricePoint[] {
  if (points.length <= max) return points;
  const step = points.length / max;
  const out: StockQuotePricePoint[] = [];
  for (let i = 0; i < max - 1; i += 1) out.push(points[Math.floor(i * step)]!);
  out.push(points[points.length - 1]!);
  return out;
}

export function usSessionFor(date: Date): StockQuoteSession {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: US_MARKET_TIME_ZONE,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value;
  if (weekday === 'Sat' || weekday === 'Sun') return 'closed';
  const minutes =
    Number(parts.find((p) => p.type === 'hour')?.value) * 60 +
    Number(parts.find((p) => p.type === 'minute')?.value);
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return 'pre';
  if (minutes >= 9 * 60 + 30 && minutes < 16 * 60) return 'regular';
  if (minutes >= 16 * 60 && minutes < 20 * 60) return 'post';
  return 'closed';
}

/**
 * How recent the latest trade must be for the market to count as open. A quote
 * older than this on a weekday is a holiday, an early close or a halted feed,
 * and is shown as a close rather than "Live".
 */
export const FRESH_TRADE_MS = 20 * 60_000;

/**
 * The session the data itself supports. The New York clock says which session
 * the market would be in, but only a recent trade in that same session shows it
 * is: a holiday weekday at 11:00 has a "regular" clock and a day-old last trade,
 * and reads closed.
 */
export function sessionFromTrade(latestTradeAt: Date, now: Date): StockQuoteSession {
  if (Math.abs(now.getTime() - latestTradeAt.getTime()) > FRESH_TRADE_MS) return 'closed';
  const session = usSessionFor(latestTradeAt);
  return session === usSessionFor(now) ? session : 'closed';
}
