import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnswerUiCardBody, InteractiveCard } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
vi.mock('leaflet', async () => await import('@/test/__mocks__/leaflet'));
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { executeWeatherTool } from '@/lib/services/weather-tool-service';
import { executeCurrencyTool } from '@/lib/services/currency-tool-service';
import { AnswerUiCard, type AnswerUiCardContext } from './AnswerUiCard';

const CHICAGO = {
  name: 'Chicago',
  latitude: 41.85,
  longitude: -87.65,
  country: 'United States',
  country_code: 'US',
  admin1: 'Illinois',
  timezone: 'America/Chicago',
};

const FORECAST = {
  timezone: 'America/Chicago',
  current: {
    time: '2026-11-26T23:15',
    temperature_2m: 42,
    apparent_temperature: 32,
    relative_humidity_2m: 78,
    weather_code: 61,
    wind_speed_10m: 18,
  },
  hourly: {
    time: Array.from({ length: 24 }, (_, i) => `2026-11-27T${String(i).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, i) => 40 + (i % 6)),
    precipitation_probability: Array.from({ length: 24 }, () => 40),
  },
  daily: {
    time: ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'],
    weather_code: [61, 61, 3, 53],
    temperature_2m_max: [45, 43, 49, 46],
    temperature_2m_min: [40, 34, 34, 36],
    precipitation_probability_max: [97, 94, 10, 85],
  },
};

function bodyOf(card: InteractiveCard): AnswerUiCardBody {
  if (!card.recognized || card.kind !== 'answer-ui.v1') throw new Error('not an answer card');
  return card.body;
}

function renderBody(body: AnswerUiCardBody) {
  return render(
    <AnswerUiCard
      body={body}
      label="Answer"
      ctx={{ canRespond: false, canSend: false } as AnswerUiCardContext}
    />,
  );
}

afterEach(cleanup);

describe('weather card', () => {
  it('shows the weekend asked about first, then now, with the forecast folded away', async () => {
    const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      const body = url.pathname.includes('/search') ? { results: [CHICAGO] } : FORECAST;
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const outcome = await executeWeatherTool(
      { location: 'Chicago, Illinois', days: 4, focus_dates: ['2026-11-28', '2026-11-29'] },
      { toolCallId: 'weather', env: {} as NodeJS.ProcessEnv, fetchImpl },
    );
    if (!outcome.ok) throw new Error(outcome.content);

    const { container } = renderBody(bodyOf(outcome.card));

    const tiles = screen.getAllByTestId('answer-ui-card');
    expect(tiles.map((tile) => within(tile).getByRole('heading').textContent)).toEqual([
      'Sat, Nov 28',
      'Sun, Nov 29',
    ]);
    expect(within(tiles[0]!).getByText('Overcast')).toBeTruthy();
    expect((await within(tiles[0]!).findByText('49°F')).tagName).toBe('STRONG');
    expect(await within(tiles[1]!).findByText(/85% chance of rain/)).toBeTruthy();
    await screen.findByText('Now');
    expect(container.textContent?.indexOf('Sat, Nov 28')).toBeLessThan(
      container.textContent?.indexOf('Now') ?? -1,
    );

    const disclosure = screen.getByTestId('answer-ui-disclosure') as HTMLDetailsElement;
    expect(disclosure.open).toBe(false);
    expect(within(disclosure).getByText('Hourly and 4-day forecast')).toBeTruthy();
    expect(
      screen.getAllByTestId('answer-ui-table').every((table) => disclosure.contains(table)),
    ).toBe(true);
  });
});

describe('currency card', () => {
  it('recomputes the conversion both ways as the amounts change', async () => {
    const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input);
      const body = url.includes('latest')
        ? { date: '2026-11-26', rates: { EUR: 0.9112 } }
        : {
            rates: Object.fromEntries(
              Array.from({ length: 5 }, (_, i) => [`2026-11-2${i}`, { EUR: 0.9 + i / 1000 }]),
            ),
          };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const outcome = await executeCurrencyTool(
      { from: 'USD', to: 'EUR', amount: 250 },
      { toolCallId: 'fx', now: () => new Date('2026-11-26T12:00:00Z'), fetchImpl },
    );
    if (!outcome.ok) throw new Error(outcome.content);

    renderBody(bodyOf(outcome.card));

    const from = screen.getByLabelText('Amount in USD');
    const to = screen.getByLabelText('Amount in EUR');
    expect(from).toHaveValue(250);
    expect(to).toHaveValue(227.8);
    const readouts = () =>
      screen.getAllByTestId('answer-ui-readout').map((node) => node.textContent);
    expect(readouts()[0]).toBe('250 USD = 227.8 EUR');

    fireEvent.change(from, { target: { value: '300' } });
    expect(readouts()[0]).toBe('300 USD = 273.36 EUR');

    fireEvent.change(to, { target: { value: '100' } });
    expect(readouts()[1]).toBe('100 EUR = 109.75 USD');

    const trend = screen.getByTestId('answer-ui-disclosure') as HTMLDetailsElement;
    expect(trend.open).toBe(false);
    expect(within(trend).getByText('Last 30 days')).toBeTruthy();
  });
});
