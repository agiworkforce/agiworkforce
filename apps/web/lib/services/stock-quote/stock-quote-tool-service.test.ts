import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  projectPersistedMessageMetadata,
  readPersistedInteractiveCards,
} from '@agiworkforce/cloud-contracts';
import { createFmpStockProvider } from './fmp-stock-provider';
import { createSampleStockProvider } from './sample-stock-provider';
import {
  sessionFromTrade,
  thinPoints,
  usSessionFor,
  zonedWallTimeToUnix,
} from './stock-quote-provider';
import {
  executeStockQuoteTool,
  fitStockCardBody,
  hasStockQuoteIntent,
  resolveStockQuoteProvider,
} from './stock-quote-tool-service';

const NOW = new Date('2026-11-26T01:30:00Z'); // 8:30 PM New York, Nov 25: closed

function fmpFetch(overrides: Record<string, unknown> = {}) {
  const responses: Record<string, unknown> = {
    quote: [
      {
        symbol: 'NVDA',
        name: 'NVIDIA Corporation',
        price: 149.3,
        changePercentage: -3.91,
        change: -6.08,
        volume: 359_530_000,
        dayLow: 141.17,
        dayHigh: 150.37,
        yearHigh: 243.37,
        yearLow: 124.5,
        marketCap: 3_600_000_000_000,
        exchange: 'NASDAQ',
        open: 144.02,
        previousClose: 155.38,
        timestamp: 1795640401,
      },
    ],
    profile: [
      {
        companyName: 'NVIDIA Corporation',
        currency: 'USD',
        image: 'https://images.example/NVDA.png',
      },
    ],
    'ratios-ttm': [{ priceToEarningsRatioTTM: 16.04, dividendYieldTTM: 0.0035 }],
    'aftermarket-trade': [{ symbol: 'NVDA', price: 151.22, timestamp: 1795654799000 }],
    'historical-chart/5min': [
      { date: '2026-11-25 15:55:00', close: 149.4 },
      { date: '2026-11-25 09:30:00', close: 144.1 },
      { date: '2026-11-24 15:55:00', close: 155.3 },
      { date: '2026-11-25 19:55:00', close: 151.2 },
    ],
    ...overrides,
  };
  const calls: string[] = [];
  const impl = vi.fn(async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/stable/', '');
    calls.push(path);
    if (!(path in responses)) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(responses[path]), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('get_stock_quote with Financial Modeling Prep', () => {
  it('builds a recognized card with close, after-hours, stats and the last trading day', async () => {
    const { impl } = fmpFetch();
    const provider = createFmpStockProvider('k-test', impl, () => NOW);
    const outcome = await executeStockQuoteTool(
      { symbol: '$nvda' },
      { toolCallId: 'call_1', provider },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.card.recognized).toBe(true);
    const body = outcome.body;
    expect(body).toMatchObject({
      symbol: 'NVDA',
      price: 149.3,
      change: -6.08,
      previousClose: 155.38,
    });
    expect(body.extended).toMatchObject({ session: 'post', price: 151.22 });
    expect(body.extended!.change).toBeCloseTo(1.92, 2);
    expect(body.chart?.points.map(([, p]) => p)).toEqual([144.1, 149.4, 151.2]);
    expect(body.stats.map((s) => s.label)).toEqual([
      'Market cap',
      'P/E ratio',
      'EPS',
      'Open',
      'Day range',
      '52W range',
      'Volume',
      'Dividend yield',
      'Previous close',
    ]);
    expect(body.stats.find((s) => s.label === 'Market cap')?.value).toBe('$3.6T');
    expect(body.stats.find((s) => s.label === 'Dividend yield')?.value).toBe('0.35%');
    expect(body.logoUrl).toBe('https://images.example/NVDA.png');
    expect(outcome.content).not.toContain('"chart"');
  });

  it('gives a client with no card the quote, its time and source, and no card trailer', async () => {
    const { impl } = fmpFetch();
    const provider = createFmpStockProvider('k-test', impl, () => NOW);
    const outcome = await executeStockQuoteTool(
      { symbol: '$nvda' },
      { toolCallId: 'call_1', provider },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.content).toContain('already see this as a stock card');
    expect(outcome.plainContent).toContain('"price":149.3');
    expect(outcome.plainContent).toContain(`"asOf":"${outcome.body.asOf}"`);
    expect(outcome.plainContent).toContain(outcome.body.source.name);
    expect(outcome.plainContent).toContain('draws no stock card');
    expect(outcome.plainContent).not.toContain('already see');
    expect(outcome.plainContent).not.toContain('"chart"');
    expect(outcome.plainContent).not.toContain('k-test');
  });

  it('sends the key to the provider and never to the model', async () => {
    const { impl } = fmpFetch();
    const provider = createFmpStockProvider('k-secret', impl, () => NOW);
    const outcome = await executeStockQuoteTool({ symbol: 'NVDA' }, { toolCallId: 'c', provider });
    const urls = vi.mocked(impl).mock.calls.map((call) => String(call[0]));
    expect(urls.every((url) => url.includes('apikey=k-secret'))).toBe(true);
    expect(outcome.content).not.toContain('k-secret');
  });

  it('still shows a card when the optional lookups fail', async () => {
    const { impl } = fmpFetch({ profile: undefined, 'ratios-ttm': undefined });
    const provider = createFmpStockProvider('k', impl, () => NOW);
    const outcome = await executeStockQuoteTool({ symbol: 'NVDA' }, { toolCallId: 'c', provider });
    expect(outcome.ok).toBe(true);
  });

  it('asks for the ticker when there is no quote', async () => {
    const { impl } = fmpFetch({ quote: [] });
    const provider = createFmpStockProvider('k', impl, () => NOW);
    const outcome = await executeStockQuoteTool({ symbol: 'ZZZZ' }, { toolCallId: 'c', provider });
    expect(outcome).toEqual({
      ok: false,
      content:
        'No quote was found for "ZZZZ". Check the ticker or ask the user which company they mean.',
    });
  });

  it('tells the model not to quote from memory when the provider is down', async () => {
    const impl = vi.fn(
      async () => new Response('busy', { status: 503 }),
    ) as unknown as typeof fetch;
    const provider = createFmpStockProvider('k', impl, () => NOW);
    const outcome = await executeStockQuoteTool({ symbol: 'NVDA' }, { toolCallId: 'c', provider });
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain('do not give a price from memory');
  });

  it('rejects something that is not a ticker', async () => {
    const outcome = await executeStockQuoteTool(
      { symbol: 'nvidia corporation' },
      { toolCallId: 'c', provider: createSampleStockProvider() },
    );
    expect(outcome.ok).toBe(false);
  });
});

describe('a quote is never completed with a guess', () => {
  const quoteRow = (fields: Record<string, unknown>) => ({
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    price: 149.3,
    exchange: 'NASDAQ',
    ...fields,
  });

  it('leaves the time absent when the quote has no timestamp, and gives the model text', async () => {
    const { impl } = fmpFetch({ quote: [quoteRow({ change: -6.08, changePercentage: -3.91 })] });
    const provider = createFmpStockProvider('k', impl, () => NOW);
    const snapshot = await provider.snapshot('NVDA', new AbortController().signal);
    expect(snapshot?.asOf).toBeUndefined();
    expect(snapshot?.session).toBeUndefined();

    const outcome = await executeStockQuoteTool({ symbol: 'NVDA' }, { toolCallId: 'c', provider });
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain('$149.30');
    expect(outcome.content).toContain('its time is not known');
    expect(outcome.content).toContain('do not call it live');
  });

  it('leaves the change absent when there is no change and no previous close', async () => {
    const { impl } = fmpFetch({ quote: [quoteRow({ timestamp: 1795640401 })] });
    const provider = createFmpStockProvider('k', impl, () => NOW);
    const snapshot = await provider.snapshot('NVDA', new AbortController().signal);
    expect(snapshot?.change).toBeUndefined();
    expect(snapshot?.changePercent).toBeUndefined();
    expect(snapshot?.asOf?.toISOString()).toBe('2026-11-25T21:00:01.000Z');

    const outcome = await executeStockQuoteTool({ symbol: 'NVDA' }, { toolCallId: 'c', provider });
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain('its change since the previous close is not known');
  });

  it('works the change out from a real previous close, and not from a zero one', async () => {
    const withClose = fmpFetch({
      quote: [quoteRow({ timestamp: 1795640401, previousClose: 149.3 + 5 })],
    });
    const snapshot = await createFmpStockProvider('k', withClose.impl, () => NOW).snapshot(
      'NVDA',
      new AbortController().signal,
    );
    expect(snapshot?.change).toBeCloseTo(-5, 6);
    expect(snapshot?.changePercent).toBeCloseTo((-5 / 154.3) * 100, 6);

    const zeroClose = fmpFetch({ quote: [quoteRow({ timestamp: 1795640401, previousClose: 0 })] });
    const unknown = await createFmpStockProvider('k', zeroClose.impl, () => NOW).snapshot(
      'NVDA',
      new AbortController().signal,
    );
    expect(unknown?.change).toBeUndefined();
  });

  it('does not call a holiday morning live', async () => {
    // Thanksgiving 2026-11-26, 11:00 New York: the clock says regular, the last trade is yesterday's close.
    const holiday = new Date('2026-11-26T16:00:00Z');
    const { impl } = fmpFetch({
      quote: [quoteRow({ change: -6.08, changePercentage: -3.91, timestamp: 1795640401 })],
      'aftermarket-trade': [],
    });
    const snapshot = await createFmpStockProvider('k', impl, () => holiday).snapshot(
      'NVDA',
      new AbortController().signal,
    );
    expect(usSessionFor(holiday)).toBe('regular');
    expect(snapshot?.session).toBe('closed');
  });

  it('calls a fresh trade in the regular session live, and skips the after-hours lookup', async () => {
    const open = new Date('2026-11-25T15:00:00Z');
    const { impl, calls } = fmpFetch({
      quote: [
        quoteRow({
          change: 1,
          changePercentage: 0.7,
          timestamp: Math.floor(open.getTime() / 1000) - 60,
        }),
      ],
    });
    const snapshot = await createFmpStockProvider('k', impl, () => open).snapshot(
      'NVDA',
      new AbortController().signal,
    );
    expect(snapshot?.session).toBe('regular');
    expect(calls).not.toContain('aftermarket-trade');
  });

  it('reads the session from the trades, not from the clock alone', () => {
    const at = (iso: string) => new Date(iso);
    expect(sessionFromTrade(at('2026-11-25T14:50:00Z'), at('2026-11-25T15:00:00Z'))).toBe(
      'regular',
    );
    // A stale trade in market hours.
    expect(sessionFromTrade(at('2026-11-24T21:00:00Z'), at('2026-11-25T15:00:00Z'))).toBe('closed');
    // A fresh trade in post-market, read while post-market is still on.
    expect(sessionFromTrade(at('2026-11-25T21:50:00Z'), at('2026-11-25T22:00:00Z'))).toBe('post');
    // The same trade once the clock has moved past the session.
    expect(sessionFromTrade(at('2026-11-26T00:59:00Z'), at('2026-11-26T01:05:00Z'))).toBe('closed');
  });
});

describe('saved chats', () => {
  it('keeps the card, chart included, through the saved-message projection', async () => {
    const outcome = await executeStockQuoteTool(
      { symbol: 'NVDA' },
      { toolCallId: 'call_saved', provider: createSampleStockProvider() },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const projected = projectPersistedMessageMetadata({ interactiveCards: [outcome.card] });
    const [card] = readPersistedInteractiveCards(projected);
    expect(card?.recognized).toBe(true);
    expect(card?.kind).toBe('stock-quote.v1');
    if (card?.recognized && card.kind === 'stock-quote.v1') {
      expect(card.body.chart?.points.length).toBeGreaterThanOrEqual(24);
      expect(card.body.chart?.points.at(-1)).toEqual(outcome.body.chart?.points.at(-1));
    }
  });

  it('drops the chart before anything else when the card is still too long', () => {
    const points = Array.from({ length: 300 }, (_, i): [number, number] => [
      1795600800 + i * 300,
      100 + i,
    ]);
    const body = {
      symbol: 'NVDA',
      name: 'NVIDIA Corporation',
      currency: 'USD',
      price: 1,
      change: 0,
      changePercent: 0,
      asOf: '2026-11-25T21:00:00.000Z',
      session: 'closed' as const,
      chart: { range: '1D' as const, timeZone: 'America/New_York', points },
      stats: [{ label: 'Market cap', value: '$3.6T' }],
      source: { name: 'x', url: 'https://x.test' },
    };
    expect(fitStockCardBody(body, 2_600).chart!.points.length).toBeLessThan(300);
    expect(fitStockCardBody(body, 300).chart).toBeUndefined();
    expect(fitStockCardBody(body, 300).stats).toHaveLength(1);
  });
});

describe('sample provider', () => {
  it('marks the card and the model text as sample data', async () => {
    const outcome = await executeStockQuoteTool(
      { symbol: 'NVDA' },
      { toolCallId: 'c', provider: createSampleStockProvider() },
    );
    expect(outcome.ok && outcome.body.sample).toBe(true);
    expect(outcome.ok && outcome.content).toContain('SAMPLE prices');
    expect(outcome.ok && outcome.plainContent).toContain('SAMPLE prices');
  });

  it('says sample data in the text a client without the card shows, and keeps the flag in the saved card', async () => {
    const outcome = await executeStockQuoteTool(
      { symbol: 'NVDA' },
      { toolCallId: 'c', provider: createSampleStockProvider() },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.card.fallback.text).toContain('Sample data');
    const [saved] = readPersistedInteractiveCards(
      projectPersistedMessageMetadata({ interactiveCards: [outcome.card] }),
    );
    expect(saved?.recognized && saved.kind === 'stock-quote.v1' && saved.body.sample).toBe(true);
  });

  it('is chosen only in an explicitly named development environment', () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    const sample = { AGI_STOCK_SAMPLE: '1' };
    expect(resolveStockQuoteProvider(env(sample))).toBeNull();
    expect(resolveStockQuoteProvider(env({ ...sample, NODE_ENV: 'production' }))).toBeNull();
    expect(resolveStockQuoteProvider(env({ ...sample, NODE_ENV: 'development' }))).toBeNull();
    expect(resolveStockQuoteProvider(env({ ...sample, VERCEL: '1' }))).toBeNull();
    for (const named of ['production', 'preview', 'staging']) {
      expect(resolveStockQuoteProvider(env({ ...sample, AGI_DEPLOY_ENV: named }))).toBeNull();
      expect(resolveStockQuoteProvider(env({ ...sample, VERCEL_ENV: named }))).toBeNull();
    }
    expect(
      resolveStockQuoteProvider(env({ ...sample, AGI_DEPLOY_ENV: 'development' }))?.sample,
    ).toBe(true);
    expect(
      resolveStockQuoteProvider(env({ ...sample, VERCEL: '1', VERCEL_ENV: 'development' }))?.sample,
    ).toBe(true);
    expect(
      resolveStockQuoteProvider(env({ FMP_API_KEY: 'k', AGI_FMP_DISPLAY_LICENSE: '1' }))?.sample,
    ).toBe(false);
    expect(resolveStockQuoteProvider(env({}))).toBeNull();
  });

  it('never turns FMP on from the key alone, because its plans forbid showing quotes to others', () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    expect(resolveStockQuoteProvider(env({ FMP_API_KEY: 'k' }))).toBeNull();
    expect(
      resolveStockQuoteProvider(env({ FMP_API_KEY: 'k', AGI_FMP_DISPLAY_LICENSE: '0' })),
    ).toBeNull();
    expect(resolveStockQuoteProvider(env({ AGI_FMP_DISPLAY_LICENSE: '1' }))).toBeNull();
  });
});

describe('helpers', () => {
  it('reads New York wall time across daylight saving', () => {
    expect(zonedWallTimeToUnix('2026-11-25 16:00:00', 'America/New_York')).toBe(
      Date.UTC(2026, 10, 25, 21, 0) / 1000,
    );
    expect(zonedWallTimeToUnix('2026-07-01 16:00', 'America/New_York')).toBe(
      Date.UTC(2026, 6, 1, 20, 0) / 1000,
    );
  });

  it('names the US session', () => {
    expect(usSessionFor(new Date('2026-11-25T15:00:00Z'))).toBe('regular');
    expect(usSessionFor(new Date('2026-11-25T22:00:00Z'))).toBe('post');
    expect(usSessionFor(new Date('2026-11-25T12:00:00Z'))).toBe('pre');
    expect(usSessionFor(new Date('2026-11-28T15:00:00Z'))).toBe('closed');
  });

  it('thins a long series and keeps the last point', () => {
    const points = Array.from({ length: 1000 }, (_, i): [number, number] => [i, i]);
    const thinned = thinPoints(points, 100);
    expect(thinned).toHaveLength(100);
    expect(thinned.at(-1)).toEqual([999, 999]);
  });

  it('recognizes stock questions', () => {
    expect(hasStockQuoteIntent('How is Nvidia stock doing today?')).toBe(true);
    expect(hasStockQuoteIntent("What's $AAPL trading at")).toBe(true);
    expect(hasStockQuoteIntent('Apple market cap')).toBe(true);
    expect(hasStockQuoteIntent('Write a haiku about autumn')).toBe(false);
  });
});
