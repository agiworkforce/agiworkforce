import 'server-only';

import type {
  StockQuoteChart,
  StockQuoteChartRange,
  StockQuotePricePoint,
} from '@agiworkforce/types';
import {
  US_MARKET_TIME_ZONE,
  zonedWallTimeToUnix,
  type StockQuoteProvider,
  type StockSnapshot,
} from './stock-quote-provider';

/**
 * Made-up prices for development and QA without a market-data key. The card
 * labels these as sample data, and the provider is never chosen in production.
 */
const NAMES: Record<string, string> = {
  AAPL: 'Apple Inc.',
  AMZN: 'Amazon.com, Inc.',
  GOOGL: 'Alphabet Inc.',
  META: 'Meta Platforms, Inc.',
  MSFT: 'Microsoft Corporation',
  NVDA: 'NVIDIA Corporation',
  TSLA: 'Tesla, Inc.',
};

function seeded(symbol: string): () => number {
  let state = [...symbol].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10_000) / 10_000;
  };
}

function walk(symbol: string, start: number, count: number, volatility: number): number[] {
  const rand = seeded(symbol);
  const out: number[] = [];
  let value = start;
  for (let i = 0; i < count; i += 1) {
    value = Math.max(1, value * (1 + (rand() - 0.5) * volatility));
    out.push(Math.round(value * 100) / 100);
  }
  return out;
}

const SAMPLE_DAY = '2026-11-25';

export function createSampleStockProvider(): StockQuoteProvider {
  function base(symbol: string): number {
    return 50 + seeded(symbol)() * 400;
  }

  async function chart(symbol: string, range: StockQuoteChartRange): Promise<StockQuoteChart> {
    if (range === '1D') {
      const startAt = zonedWallTimeToUnix(`${SAMPLE_DAY} 04:00`, US_MARKET_TIME_ZONE)!;
      const prices = walk(symbol, base(symbol), 192, 0.006);
      return {
        range,
        timeZone: US_MARKET_TIME_ZONE,
        points: prices.map((p, i): StockQuotePricePoint => [startAt + i * 300, p]),
        regularStart: zonedWallTimeToUnix(`${SAMPLE_DAY} 09:30`, US_MARKET_TIME_ZONE)!,
        regularEnd: zonedWallTimeToUnix(`${SAMPLE_DAY} 16:00`, US_MARKET_TIME_ZONE)!,
      };
    }
    const days = { '5D': 5, '1M': 22, '6M': 126, YTD: 228, '1Y': 252, '5Y': 1260 }[range];
    const step = range === '5D' ? 1800 : 86_400;
    const count = range === '5D' ? 70 : Math.min(days, 390);
    const endAt = zonedWallTimeToUnix(`${SAMPLE_DAY} 16:00`, US_MARKET_TIME_ZONE)!;
    const raw = walk(`${symbol}${range}`, base(symbol) * 0.8, count, range === '5D' ? 0.008 : 0.03);
    // End every range at the quoted close, so the sample card agrees with itself.
    const day = await chart(symbol, '1D');
    const close = day.points.filter(([at]) => at <= day.regularEnd!).at(-1)![1];
    const scale = close / raw.at(-1)!;
    const prices = raw.map((p) => Math.round(p * scale * 100) / 100);
    const spacing = range === '5Y' ? Math.round((days / count) * step) : step;
    return {
      range,
      timeZone: US_MARKET_TIME_ZONE,
      points: prices.map((p, i): StockQuotePricePoint => [endAt - (count - 1 - i) * spacing, p]),
    };
  }

  return {
    name: 'Sample data',
    url: 'https://agiworkforce.com',
    sample: true,
    chart: async (symbol, range) => chart(symbol, range),
    async snapshot(symbol) {
      const day = await chart(symbol, '1D');
      const regular = day.points.filter(([at]) => at >= day.regularStart! && at <= day.regularEnd!);
      const close = regular.at(-1)![1];
      const open = regular[0]![1];
      const previousClose = Math.round(open * 1.012 * 100) / 100;
      const last = day.points.at(-1)!;
      const prices = regular.map(([, p]) => p);
      return {
        symbol,
        name: NAMES[symbol] ?? symbol,
        exchange: 'NASDAQ',
        currency: 'USD',
        price: close,
        change: close - previousClose,
        changePercent: ((close - previousClose) / previousClose) * 100,
        asOf: new Date(day.regularEnd! * 1000),
        session: 'closed',
        extended: {
          session: 'post',
          price: last[1],
          change: last[1] - close,
          changePercent: ((last[1] - close) / close) * 100,
          asOf: new Date(last[0] * 1000),
        },
        previousClose,
        open,
        dayLow: Math.min(...prices),
        dayHigh: Math.max(...prices),
        yearLow: Math.round(close * 0.7 * 100) / 100,
        yearHigh: Math.round(close * 1.4 * 100) / 100,
        marketCap: close * 24_300_000_000,
        volume: 182_400_000,
        avgVolume: 205_000_000,
        peRatio: 42.18,
        eps: Math.round((close / 42.18) * 100) / 100,
        dividendYieldPercent: 0.03,
      } satisfies StockSnapshot;
    },
  };
}
