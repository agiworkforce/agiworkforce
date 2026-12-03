import 'server-only';

import type {
  StockQuoteChart,
  StockQuoteChartRange,
  StockQuotePricePoint,
} from '@agiworkforce/types';
import {
  thinPoints,
  US_MARKET_TIME_ZONE,
  sessionFromTrade,
  usSessionFor,
  zonedWallTimeToUnix,
  type StockQuoteProvider,
  type StockSnapshot,
} from './stock-quote-provider';

const FMP_BASE = 'https://financialmodelingprep.com/stable/';

type Json = Record<string, unknown>;

function num(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return undefined;
}

function str(...values: unknown[]): string | undefined {
  for (const value of values) if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}

function first(value: unknown): Json | undefined {
  if (Array.isArray(value)) return (value[0] as Json | undefined) ?? undefined;
  return value && typeof value === 'object' ? (value as Json) : undefined;
}

/** FMP timestamps come in seconds or milliseconds depending on the endpoint. */
function fromEpoch(value: number | undefined): Date | undefined {
  if (value === undefined) return undefined;
  return new Date(value > 1e12 ? value : value * 1000);
}

function isoDay(date: Date, timeZone = US_MARKET_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function shiftDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function createFmpStockProvider(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): StockQuoteProvider {
  async function get(
    path: string,
    params: Record<string, string>,
    signal: AbortSignal,
  ): Promise<unknown> {
    const url = new URL(path, FMP_BASE);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    url.searchParams.set('apikey', apiKey);
    const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`market data provider returned ${response.status}`);
    return response.json();
  }

  async function optional(path: string, params: Record<string, string>, signal: AbortSignal) {
    try {
      return await get(path, params, signal);
    } catch {
      return undefined;
    }
  }

  async function intraday(
    symbol: string,
    interval: '5min' | '30min' | '1hour',
    from: string,
    to: string,
    signal: AbortSignal,
  ): Promise<StockQuotePricePoint[]> {
    const rows = await get(`historical-chart/${interval}`, { symbol, from, to }, signal);
    if (!Array.isArray(rows)) return [];
    const points: StockQuotePricePoint[] = [];
    for (const row of rows as Json[]) {
      const at =
        typeof row['date'] === 'string'
          ? zonedWallTimeToUnix(row['date'], US_MARKET_TIME_ZONE)
          : null;
      const close = num(row['close']);
      if (at !== null && close !== undefined) points.push([at, close]);
    }
    return points.sort((a, b) => a[0] - b[0]);
  }

  async function daily(
    symbol: string,
    from: string,
    signal: AbortSignal,
  ): Promise<StockQuotePricePoint[]> {
    const raw = await get(
      'historical-price-eod/light',
      { symbol, from, to: isoDay(now()) },
      signal,
    );
    const rows = Array.isArray(raw)
      ? raw
      : (((raw as Json | undefined)?.['historical'] as unknown[] | undefined) ?? []);
    const points: StockQuotePricePoint[] = [];
    for (const row of rows as Json[]) {
      const at =
        typeof row['date'] === 'string'
          ? zonedWallTimeToUnix(`${row['date']} 16:00`, US_MARKET_TIME_ZONE)
          : null;
      const close = num(row['price'], row['close'], row['adjClose']);
      if (at !== null && close !== undefined) points.push([at, close]);
    }
    return points.sort((a, b) => a[0] - b[0]);
  }

  async function chart(
    symbol: string,
    range: StockQuoteChartRange,
    signal: AbortSignal,
  ): Promise<StockQuoteChart | null> {
    const today = now();
    let points: StockQuotePricePoint[];
    let regularStart: number | undefined;
    let regularEnd: number | undefined;
    if (range === '1D') {
      // The last trading day, which is not today on a weekend or holiday.
      const week = await intraday(
        symbol,
        '5min',
        isoDay(shiftDays(today, -6)),
        isoDay(today),
        signal,
      );
      const last = week.at(-1);
      if (!last) return null;
      const day = isoDay(new Date(last[0] * 1000));
      points = week.filter(([at]) => isoDay(new Date(at * 1000)) === day);
      regularStart = zonedWallTimeToUnix(`${day} 09:30`, US_MARKET_TIME_ZONE) ?? undefined;
      regularEnd = zonedWallTimeToUnix(`${day} 16:00`, US_MARKET_TIME_ZONE) ?? undefined;
    } else if (range === '5D') {
      points = await intraday(symbol, '30min', isoDay(shiftDays(today, -8)), isoDay(today), signal);
      points = points.slice(-5 * 14);
    } else {
      const from =
        range === '1M'
          ? shiftDays(today, -31)
          : range === '6M'
            ? shiftDays(today, -183)
            : range === '1Y'
              ? shiftDays(today, -366)
              : range === '5Y'
                ? shiftDays(today, -5 * 366)
                : new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
      points = await daily(symbol, isoDay(from), signal);
    }
    if (points.length < 2) return null;
    return {
      range,
      timeZone: US_MARKET_TIME_ZONE,
      points: thinPoints(points),
      ...(regularStart !== undefined ? { regularStart } : {}),
      ...(regularEnd !== undefined ? { regularEnd } : {}),
    };
  }

  return {
    name: 'Financial Modeling Prep',
    url: 'https://financialmodelingprep.com',
    sample: false,
    chart,
    async snapshot(symbol, signal) {
      const quote = first(await get('quote', { symbol }, signal));
      const price = num(quote?.['price']);
      if (!quote || price === undefined) return null;
      // No timestamp means no time: stamping the quote "now" would make an old price read as live.
      const asOf = fromEpoch(num(quote['timestamp']));
      const clock = now();
      const tradingNow = asOf !== undefined && sessionFromTrade(asOf, clock) === 'regular';
      const [profileRaw, ratiosRaw, afterRaw] = await Promise.all([
        optional('profile', { symbol }, signal),
        optional('ratios-ttm', { symbol }, signal),
        tradingNow ? Promise.resolve(undefined) : optional('aftermarket-trade', { symbol }, signal),
      ]);
      const profile = first(profileRaw);
      const ratios = first(ratiosRaw);
      const after = first(afterRaw);

      const previousClose = num(quote['previousClose']);
      const change = num(quote['change']) ?? (previousClose ? price - previousClose : undefined);
      const changePercent =
        num(quote['changePercentage'], quote['changesPercentage']) ??
        (previousClose && change !== undefined ? (change / previousClose) * 100 : undefined);

      const afterPrice = num(after?.['price']);
      const afterAt = fromEpoch(num(after?.['timestamp']));
      const extended =
        afterPrice !== undefined &&
        afterAt &&
        asOf &&
        afterAt.getTime() > asOf.getTime() &&
        afterPrice !== price
          ? {
              session: (usSessionFor(afterAt) === 'pre' ? 'pre' : 'post') as 'pre' | 'post',
              price: afterPrice,
              change: afterPrice - price,
              changePercent: ((afterPrice - price) / price) * 100,
              asOf: afterAt,
            }
          : undefined;
      const latestTrade = extended?.asOf ?? asOf;
      const session = latestTrade ? sessionFromTrade(latestTrade, clock) : undefined;

      const dividendYield = num(ratios?.['dividendYieldTTM']);
      const peRatio = num(quote['pe'], ratios?.['priceToEarningsRatioTTM'], ratios?.['peRatioTTM']);
      return {
        symbol: str(quote['symbol']) ?? symbol,
        name: str(quote['name'], profile?.['companyName']) ?? symbol,
        exchange: str(quote['exchange'], profile?.['exchange'], profile?.['exchangeShortName']),
        currency: str(profile?.['currency']) ?? 'USD',
        logoUrl: str(profile?.['image'])?.startsWith('https://')
          ? str(profile?.['image'])
          : undefined,
        price,
        change,
        changePercent,
        asOf,
        session,
        extended,
        previousClose,
        open: num(quote['open']),
        dayLow: num(quote['dayLow']),
        dayHigh: num(quote['dayHigh']),
        yearLow: num(quote['yearLow']),
        yearHigh: num(quote['yearHigh']),
        marketCap: num(quote['marketCap'], profile?.['marketCap']),
        volume: num(quote['volume']),
        avgVolume: num(quote['avgVolume'], profile?.['averageVolume']),
        peRatio,
        eps:
          num(quote['eps'], ratios?.['netIncomePerShareTTM']) ??
          (peRatio ? price / peRatio : undefined),
        dividendYieldPercent:
          dividendYield === undefined
            ? undefined
            : dividendYield < 1
              ? dividendYield * 100
              : dividendYield,
      } satisfies StockSnapshot;
    },
  };
}
