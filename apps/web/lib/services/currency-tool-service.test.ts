import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { executeCurrencyTool, hasCurrencyIntent } from './currency-tool-service';

const NOW = () => new Date('2026-11-26T12:00:00Z');

function stub(latest: unknown, series: unknown, status = 200) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const url = String(input);
    if (status !== 200) return new Response('{}', { status });
    return new Response(JSON.stringify(url.includes('latest') ? latest : series), { status: 200 });
  }) as unknown as typeof fetch;
}

const SERIES = {
  rates: Object.fromEntries(
    Array.from({ length: 21 }, (_, i) => [
      `2026-11-${String(i + 1).padStart(2, '0')}`,
      { EUR: 0.9 + i * 0.001 },
    ]),
  ),
};

describe('convert_currency', () => {
  it('builds a converter card with a live readout, rate details and a trend', async () => {
    const fetchImpl = stub({ date: '2026-11-25', rates: { EUR: 0.92 } }, SERIES);
    const outcome = await executeCurrencyTool(
      { from: 'usd', to: 'eur', amount: 250 },
      { toolCallId: 'call_fx', now: NOW, fetchImpl },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.card.recognized).toBe(true);
    const json = JSON.stringify(outcome.card);
    expect(json).toContain('{= amount * 0.92}');
    expect(json).toContain('"value":"250"');
    expect(json).toContain('30-day change');
    expect(json).toContain('"chart":"line"');
    expect(json).toContain('{= amount_back / 0.92}');
    expect(json).toContain('"value":"230"');
    expect(
      outcome.card.recognized &&
        outcome.card.kind === 'answer-ui.v1' &&
        outcome.card.body.blocks.map((b) => b.type),
    ).toEqual(['columns', 'keyvalue', 'disclosure', 'text']);
    expect(outcome.content).toContain('"converted":230');
    expect(json).toContain('{"label":"Rate date","value":"Nov 25, 2026"}');
    expect(json).not.toContain('2026-11-25');
    expect(outcome.card.fallback.text).toBe('250 USD = 230 EUR (rate 0.9200, Nov 25, 2026)');
    expect(outcome.content).toContain('"date":"2026-11-25"');
    const urls = vi.mocked(fetchImpl).mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toBe('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR');
    expect(urls[1]).toBe('https://api.frankfurter.dev/v1/2026-10-27..?from=USD&to=EUR');
  });

  it('gives a client with no card the figures, source and date, and no card trailer', async () => {
    const fetchImpl = stub({ date: '2026-11-25', rates: { EUR: 0.92 } }, SERIES);
    const outcome = await executeCurrencyTool(
      { from: 'usd', to: 'eur', amount: 250 },
      { toolCallId: 'call_fx', now: NOW, fetchImpl },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.content).toContain('converter card');
    expect(outcome.plainContent).toContain('"converted":230');
    expect(outcome.plainContent).toContain('"date":"2026-11-25"');
    expect(outcome.plainContent).toContain('Frankfurter');
    expect(outcome.plainContent).toContain('draws no converter card');
    expect(outcome.plainContent).not.toMatch(/user sees|Do not repeat the card/);
  });

  it('still converts when the trend is unavailable', async () => {
    const outcome = await executeCurrencyTool(
      { from: 'GBP', to: 'JPY' },
      {
        toolCallId: 'c',
        now: NOW,
        fetchImpl: stub({ date: '2026-11-25', rates: { JPY: 191.3 } }, { nope: 1 }),
      },
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.ok && JSON.stringify(outcome.card)).not.toContain('"chart"');
  });

  it('says when a pair has no reference rate, and when the service is down', async () => {
    const missing = await executeCurrencyTool(
      { from: 'USD', to: 'XYZ' },
      { toolCallId: 'c', now: NOW, fetchImpl: stub(null, null, 404) },
    );
    expect(missing.ok).toBe(false);
    expect(missing.content).toContain('No reference rate');
    const down = await executeCurrencyTool(
      { from: 'USD', to: 'EUR' },
      { toolCallId: 'c', now: NOW, fetchImpl: stub(null, null, 503) },
    );
    expect(down.content).toContain('do not give a rate from memory');
  });

  it('recognizes currency questions', () => {
    expect(hasCurrencyIntent('Convert 100 USD to EUR')).toBe(true);
    expect(hasCurrencyIntent("What's the exchange rate for yen?")).toBe(true);
    expect(hasCurrencyIntent('How much is 500 dollars in rupees')).toBe(true);
    expect(hasCurrencyIntent('GBP to INR today')).toBe(true);
    expect(hasCurrencyIntent('Convert this PDF to Word')).toBe(false);
  });
});
