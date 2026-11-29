import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import {
  weatherAnswerUiBody,
  weatherCardView,
  type InteractiveCard,
  type WeatherCardView,
} from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { executeWeatherTool } from '@/lib/services/weather-tool-service';
import { WEATHER_DAYS_LABEL, WEATHER_HOURLY_LABEL, WeatherCard } from './WeatherCard';

const CHICAGO = {
  name: 'Chicago',
  latitude: 41.85,
  longitude: -87.65,
  country: 'United States',
  country_code: 'US',
  admin1: 'Illinois',
  timezone: 'America/Chicago',
};

const DATES = ['2026-11-27', '2026-11-28', '2026-11-29'];
const HOURS = Array.from({ length: 72 }, (_, i) => ({ day: Math.floor(i / 24), hour: i % 24 }));

const FORECAST = {
  timezone: 'America/Chicago',
  current: {
    time: '2026-11-27T11:30',
    temperature_2m: 41.2,
    apparent_temperature: 33.4,
    relative_humidity_2m: 78,
    weather_code: 3,
    wind_speed_10m: 11,
  },
  hourly: {
    time: HOURS.map(({ day, hour }) => `${DATES[day]}T${String(hour).padStart(2, '0')}:00`),
    temperature_2m: HOURS.map(({ hour }) => 34 + hour / 2),
    precipitation_probability: HOURS.map(({ hour }) => (hour >= 7 && hour < 17 ? 9 : 20)),
    weather_code: HOURS.map(({ hour }) => (hour < 12 ? 0 : 3)),
  },
  daily: {
    time: DATES,
    weather_code: [3, 2, 61],
    temperature_2m_max: [45, 49, 46],
    temperature_2m_min: [33, 33, 36],
    precipitation_probability_max: [30, 20, 85],
    sunrise: DATES.map((date) => `${date}T06:55`),
    sunset: DATES.map((date) => `${date}T16:21`),
    wind_speed_10m_max: [14, 18, 9],
    wind_direction_10m_dominant: [320, 225, 180],
  },
};

async function chicagoCard(args: Record<string, unknown>): Promise<InteractiveCard> {
  const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    const body = url.pathname.includes('/search') ? { results: [CHICAGO] } : FORECAST;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const outcome = await executeWeatherTool(
    { location: 'Chicago, Illinois', ...args },
    {
      toolCallId: 'weather',
      env: { OPEN_METEO_API_KEY: 'k-test' } as unknown as NodeJS.ProcessEnv,
      fetchImpl,
    },
  );
  if (!outcome.ok) throw new Error(outcome.content);
  return outcome.card;
}

function viewOf(card: InteractiveCard): WeatherCardView {
  if (!card.recognized || card.kind !== 'answer-ui.v1') throw new Error('not an answer card');
  const view = weatherCardView(card);
  if (!view) throw new Error('not a weather card');
  return view;
}

function iconsIn(element: HTMLElement): Array<string | null> {
  return Array.from(element.querySelectorAll('[data-weather-icon]')).map((icon) =>
    icon.getAttribute('data-weather-icon'),
  );
}

afterEach(cleanup);

describe('WeatherCard', () => {
  it('shows the asked day like the leaders: icon, high and low in both units, facts and hours', async () => {
    render(<WeatherCard view={viewOf(await chicagoCard({ focus_dates: ['2026-11-28'] }))} />);

    const card = screen.getByTestId('weather-card');
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(
      'Chicago weather for Saturday, November 28',
    );
    expect(within(card).getByText('Chicago, Illinois · Tomorrow')).toBeTruthy();
    expect(screen.getByTestId('weather-temperatures').textContent).toBe('49°F / 33°F');
    expect(within(card).getByText('Partly cloudy')).toBeTruthy();
    expect(within(card).getByText('High 9°C · Low 1°C')).toBeTruthy();
    expect(screen.queryByTestId('weather-now')).toBeNull();

    const facts = screen.getByTestId('weather-facts');
    const pairs = Array.from(facts.querySelectorAll('div')).map((row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.textContent,
    ]);
    expect(pairs).toEqual([
      ['Daytime rain', '9%'],
      ['Overnight rain', '20%'],
      ['Wind', 'SW, up to 18 mph'],
      ['Sunset', '4:21 PM'],
    ]);

    const hours = screen.getByRole('list', { name: WEATHER_HOURLY_LABEL });
    expect(hours.closest('details')).toBeNull();
    const items = within(hours).getAllByRole('listitem');
    expect(items.map((item) => item.firstChild?.textContent)).toEqual([
      '9 AM',
      '12 PM',
      '3 PM',
      '6 PM',
      '9 PM',
    ]);
    expect(iconsIn(hours)).toEqual(['clear', 'cloudy', 'cloudy', 'cloudy', 'cloudy']);
    expect(within(items[0]!).getByText('39°F')).toBeTruthy();
    expect(iconsIn(card)[0]).toBe('partly-cloudy');
    expect(screen.queryByRole('list', { name: WEATHER_DAYS_LABEL })).toBeNull();

    const licence = within(card).getByRole('link', { name: 'Open-Meteo' });
    expect(licence.getAttribute('href')).toBe('https://open-meteo.com/en/license');
    expect(licence.getAttribute('rel')).toContain('noopener');
    expect(licence.parentElement?.textContent).toBe(
      'Forecast from Open-Meteo, updated Nov 27, 2026, 11:30 AM CST.',
    );
    expect(card.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|local time/);
  });

  it('puts now inside the card for today and draws night hours with the moon', async () => {
    render(<WeatherCard view={viewOf(await chicagoCard({}))} />);

    expect(screen.getByText('Chicago, Illinois · Today')).toBeTruthy();
    const card = screen.getByTestId('weather-card');
    const now = screen.getByTestId('weather-now');
    expect(card.contains(now)).toBe(true);
    expect(now.textContent).toBe('Now 41°F, overcast, feels like 33°F');
    const hours = screen.getByRole('list', { name: WEATHER_HOURLY_LABEL });
    expect(
      within(hours)
        .getAllByRole('listitem')
        .map((item) => item.firstChild?.textContent),
    ).toEqual(['12 PM', '3 PM', '6 PM', '9 PM', '12 AM']);
    expect(iconsIn(hours)).toEqual(['cloudy', 'cloudy', 'cloudy', 'cloudy', 'clear-night']);
  });

  it('lists the other asked days under the asked day', async () => {
    render(
      <WeatherCard
        view={viewOf(await chicagoCard({ focus_dates: ['2026-11-28', '2026-11-29'] }))}
      />,
    );
    const days = screen.getByRole('list', { name: WEATHER_DAYS_LABEL });
    const rows = within(days).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Sun, Nov 29Light rain46°F / 36°F']);
    expect(iconsIn(days)).toEqual(['rain']);
  });

  it('draws only what a partial forecast has', () => {
    const view = weatherCardView({
      kind: 'answer-ui.v1',
      producedBy: { toolName: 'get_weather' },
      body: weatherAnswerUiBody({
        title: 'Lima weather for Friday, November 27',
        placeLine: 'Lima, Peru · Today',
        conditions: 'Mixed',
        high: { primary: '24°C' },
        low: null,
        now: null,
        dayRain: null,
        nightRain: null,
        rain: null,
        wind: null,
        sunrise: null,
        sunset: null,
        hours: [],
        days: [],
        source: 'Forecast from Open-Meteo.',
      }),
    });
    if (!view) throw new Error('not a weather card');
    render(<WeatherCard view={view} />);

    expect(screen.getByTestId('weather-temperatures').textContent).toBe('24°C');
    expect(screen.queryByTestId('weather-facts')).toBeNull();
    expect(screen.queryByTestId('weather-hours')).toBeNull();
    expect(screen.queryByTestId('weather-days')).toBeNull();
    expect(screen.queryByText(/^High /)).toBeNull();
    expect(iconsIn(screen.getByTestId('weather-card'))).toEqual(['cloudy']);
    expect(screen.getByText('Forecast from Open-Meteo.')).toBeTruthy();
  });
});
