import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { weatherCardView } from '@agiworkforce/types';
import {
  compassPoint,
  executeWeatherTool,
  hasWeatherIntent,
  localClock,
  localDateTime,
  weatherCondition,
  weatherSourceLine,
  weatherToolEnabled,
} from './weather-tool-service';

const TOKYO = {
  name: 'Tokyo',
  latitude: 35.6895,
  longitude: 139.6917,
  country: 'Japan',
  country_code: 'JP',
  admin1: 'Tokyo',
  timezone: 'Asia/Tokyo',
};
const TOKYO_US = {
  ...TOKYO,
  latitude: 40.1,
  longitude: -77.1,
  country: 'United States',
  country_code: 'US',
  admin1: 'Pennsylvania',
};

const DAYS = ['2026-11-26', '2026-11-27', '2026-11-28'];

/** A commercial Open-Meteo key, the one setup that reaches Open-Meteo from a deployment. */
const OM_ENV = { OPEN_METEO_API_KEY: 'k-test' } as unknown as NodeJS.ProcessEnv;

function forecastJson() {
  const hours = Array.from({ length: 72 }, (_, i) => ({ day: Math.floor(i / 24), hour: i % 24 }));
  return {
    timezone: 'Asia/Tokyo',
    current: {
      time: '2026-11-26T15:30',
      temperature_2m: 14.4,
      apparent_temperature: 12.1,
      relative_humidity_2m: 58,
      weather_code: 2,
      wind_speed_10m: 9.6,
    },
    hourly: {
      time: hours.map(({ day, hour }) => `${DAYS[day]}T${String(hour).padStart(2, '0')}:00`),
      temperature_2m: hours.map(({ hour }) => 8 + hour / 2),
      precipitation_probability: hours.map(({ day, hour }) =>
        day === 1 ? (hour >= 7 && hour < 17 ? 60 : 90) : 10,
      ),
      weather_code: hours.map(({ day }) => (day === 1 ? 61 : 2)),
    },
    daily: {
      time: DAYS,
      weather_code: [2, 61, 0],
      temperature_2m_max: [16.2, 13.8, 15.1],
      temperature_2m_min: [8.1, 9.4, 6.9],
      precipitation_probability_max: [10, 90, 0],
      sunrise: DAYS.map((day, i) => `${day}T06:3${i}`),
      sunset: DAYS.map((day, i) => `${day}T16:3${i}`),
      wind_speed_10m_max: [12.4, 20.6, 8],
      wind_direction_10m_dominant: [225, 300, 90],
    },
  };
}

function stubFetch(geocodeResults: unknown[], forecast: unknown = forecastJson()) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    const body = url.pathname.includes('/search') ? { results: geocodeResults } : forecast;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
}

async function weatherCard(args: Record<string, unknown>, forecast?: unknown) {
  const fetchImpl = stubFetch([TOKYO], forecast);
  const outcome = await executeWeatherTool(args, {
    toolCallId: 'call_card',
    env: OM_ENV,
    fetchImpl,
  });
  if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1') {
    throw new Error('no weather card');
  }
  const view = weatherCardView(outcome.card);
  if (!view) throw new Error('the card does not read back as a weather card');
  return { outcome, view, fetchImpl };
}

describe('get_weather', () => {
  it('returns live figures and a recognized answer card', async () => {
    const { outcome } = await weatherCard({ location: 'Tokyo, Japan', days: 3 });

    expect(outcome.card.kind).toBe('answer-ui.v1');
    expect(outcome.report.units).toBe('celsius');
    expect(outcome.report.current?.temperature).toBe(14);
    expect(outcome.report.days.map((day) => day.conditions)).toEqual([
      'Partly cloudy',
      'Light rain',
      'Clear',
    ]);
    expect(outcome.report.days[1]).toMatchObject({
      rainChance: 90,
      daytimeRainChance: 60,
      overnightRainChance: 90,
      sunrise: '6:31 AM',
      sunset: '4:31 PM',
      windSpeedMax: 21,
      windDirection: 'NW',
      highOtherUnit: 57,
    });
    expect(outcome.report.hours).toHaveLength(24);
    expect(outcome.report.hours[0]).toMatchObject({ label: '4 PM', temperature: 16 });
    expect(outcome.content).toContain('Do not repeat the card');
    expect(outcome.content).toContain('hourly strip');
    expect(outcome.content).toContain('"time":"2026-11-26T16:00"');
    expect(outcome.content).not.toContain('"label"');
  });

  it('gives a client with no card the same figures with the source and time, and no card trailer', async () => {
    const { outcome } = await weatherCard({ location: 'Tokyo, Japan', days: 3 });

    expect(outcome.plainContent).toContain('"time":"2026-11-26T16:00"');
    expect(outcome.plainContent).toContain('draws no weather card');
    expect(outcome.plainContent).toContain(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license)',
    );
    expect(outcome.plainContent).not.toContain('Do not repeat the card');
    expect(outcome.plainContent).not.toContain('already see');
    expect(outcome.content).toContain('Do not repeat the card');
  });

  it('asks the provider for sunset, wind and hourly conditions over the forecast days only', async () => {
    const { fetchImpl } = await weatherCard({ location: 'Tokyo, Japan', days: 3 });
    const url = new URL(String(vi.mocked(fetchImpl).mock.calls[1]?.[0]));
    expect(url.searchParams.get('daily')?.split(',')).toEqual(
      expect.arrayContaining([
        'sunrise',
        'sunset',
        'wind_speed_10m_max',
        'wind_direction_10m_dominant',
        'precipitation_probability_max',
      ]),
    );
    expect(url.searchParams.get('hourly')).toBe(
      'temperature_2m,precipitation_probability,weather_code',
    );
    expect(url.searchParams.get('forecast_days')).toBe('3');
    expect(url.searchParams.has('forecast_hours')).toBe(false);
  });

  it('shows today with now inside the card, the next hours and the coming days when no day was asked', async () => {
    const { view } = await weatherCard({ location: 'Tokyo, Japan' });

    expect(view.title).toBe('Tokyo weather for Thursday, November 26');
    expect(view.placeLine).toBe('Tokyo · Today');
    expect(view.icon).toBe('partly-cloudy');
    expect(view.high).toEqual({ primary: '16°C', secondary: '61°F' });
    expect(view.low).toEqual({ primary: '8°C', secondary: '47°F' });
    expect(view.now).toBe('14°C, partly cloudy, feels like 12°C');
    expect(view.grid).toEqual([
      { label: 'Daytime rain', value: '10%' },
      { label: 'Overnight rain', value: '90%' },
      { label: 'Wind', value: 'SW, up to 12 km/h' },
      { label: 'Sunset', value: '4:30 PM' },
    ]);
    expect(view.hours.map((hour) => [hour.time, hour.icon])).toEqual([
      ['4 PM', 'partly-cloudy'],
      ['7 PM', 'partly-cloudy-night'],
      ['10 PM', 'partly-cloudy-night'],
      ['1 AM', 'rain'],
      ['4 AM', 'rain'],
    ]);
    expect(view.days.map((day) => day.label)).toEqual(['Fri, Nov 27', 'Sat, Nov 28']);
    expect(view.source).toBe(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license), updated Nov 26, 2026, 3:30 PM GMT+9.',
    );
  });

  it('shows the asked day across the day, drops now, and lists the other asked days', async () => {
    const { view } = await weatherCard({
      location: 'Tokyo, Japan',
      days: 3,
      focus_dates: ['Saturday', '2026-11-27', '2026-11-28'],
    });

    expect(view.title).toBe('Tokyo weather for Friday, November 27');
    expect(view.placeLine).toBe('Tokyo · Tomorrow');
    expect(view.conditions).toBe('Light rain');
    expect(view.now).toBeNull();
    expect(view.dayRain).toBe('60%');
    expect(view.nightRain).toBe('90%');
    expect(view.wind).toBe('NW, up to 21 km/h');
    expect(view.hours.map((hour) => [hour.time, hour.temperature])).toEqual([
      ['9 AM', '13°C'],
      ['12 PM', '14°C'],
      ['3 PM', '16°C'],
      ['6 PM', '17°C'],
      ['9 PM', '19°C'],
    ]);
    expect(view.days.map((day) => [day.label, day.icon, day.high, day.low])).toEqual([
      ['Sat, Nov 28', 'clear', '15°C', '7°C'],
    ]);
  });

  it('shows only the asked day when one day was asked', async () => {
    const { view } = await weatherCard({ location: 'Tokyo, Japan', focus_dates: ['2026-11-28'] });
    expect(view.placeLine).toBe('Tokyo · Saturday');
    expect(view.days).toEqual([]);
  });

  it('starts with today and lists every day when the asked day is not covered', async () => {
    const { view } = await weatherCard({
      location: 'Tokyo, Japan',
      days: 3,
      focus_dates: ['2027-01-01'],
    });
    expect(view.placeLine).toBe('Tokyo · Today');
    expect(view.days.map((day) => day.label)).toEqual(['Fri, Nov 27', 'Sat, Nov 28']);
  });

  it('keeps a card when the provider sends only daily figures', async () => {
    const daily = forecastJson().daily;
    const { view } = await weatherCard(
      { location: 'Tokyo, Japan' },
      {
        timezone: 'Asia/Tokyo',
        daily: {
          time: daily.time,
          weather_code: daily.weather_code,
          temperature_2m_max: daily.temperature_2m_max,
          temperature_2m_min: daily.temperature_2m_min,
          precipitation_probability_max: daily.precipitation_probability_max,
        },
      },
    );
    expect(view.now).toBeNull();
    expect(view.grid).toEqual([{ label: 'Chance of rain', value: '10%' }]);
    expect(view.hours).toEqual([]);
    expect(view.source).toBe('Forecast from [Open-Meteo](https://open-meteo.com/en/license).');
  });

  it('picks the place the country hint names', async () => {
    const fetchImpl = stubFetch([TOKYO_US, TOKYO]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Japan' },
      { toolCallId: 'call_2', env: OM_ENV, fetchImpl },
    );
    expect(outcome.ok && outcome.report.place).toBe('Tokyo, Japan');
  });

  it('uses Fahrenheit for a place in the United States', async () => {
    const fetchImpl = stubFetch([TOKYO_US]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Pennsylvania' },
      { toolCallId: 'call_3', env: OM_ENV, fetchImpl },
    );
    expect(outcome.ok && outcome.report.units).toBe('fahrenheit');
    const forecastUrl = String(vi.mocked(fetchImpl).mock.calls[1]?.[0]);
    expect(forecastUrl).toContain('temperature_unit=fahrenheit');
  });

  it('sends the commercial key to the customer endpoints only when one is set', async () => {
    const fetchImpl = stubFetch([TOKYO]);
    await executeWeatherTool(
      { location: 'Tokyo' },
      {
        toolCallId: 'call_4',
        env: { OPEN_METEO_API_KEY: 'k-test' } as unknown as NodeJS.ProcessEnv,
        fetchImpl,
      },
    );
    const urls = vi.mocked(fetchImpl).mock.calls.map((call) => String(call[0]));
    expect(urls.every((url) => url.includes('customer-') && url.includes('apikey=k-test'))).toBe(
      true,
    );
  });

  it('asks which place when nothing matches', async () => {
    const outcome = await executeWeatherTool(
      { location: 'Nowhereville' },
      { toolCallId: 'call_5', env: OM_ENV, fetchImpl: stubFetch([]) },
    );
    expect(outcome).toEqual({
      ok: false,
      content: 'No place called "Nowhereville" was found. Ask the user which place they mean.',
    });
  });

  it('tells the model not to guess when the provider fails', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('busy', { status: 503 }),
    ) as unknown as typeof fetch;
    const outcome = await executeWeatherTool(
      { location: 'Tokyo' },
      { toolCallId: 'call_6', env: OM_ENV, fetchImpl },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain('do not give weather figures from memory');
  });

  it('rejects a call with no location', async () => {
    const outcome = await executeWeatherTool({}, { toolCallId: 'call_7' });
    expect(outcome.ok).toBe(false);
  });
});

describe('weather intent and gating', () => {
  it('recognizes weather questions and plans that depend on the weather', () => {
    expect(hasWeatherIntent("What's the weather in Tokyo this weekend?")).toBe(true);
    expect(hasWeatherIntent('Plan 3 days in Kyoto and check the forecast')).toBe(true);
    expect(hasWeatherIntent('Do I need an umbrella in London tomorrow?')).toBe(true);
    expect(hasWeatherIntent('How cold is Chicago right now')).toBe(true);
  });

  it('ignores model temperature settings and unrelated text', () => {
    expect(hasWeatherIntent('Set temperature to 0.7 and retry')).toBe(false);
    expect(hasWeatherIntent('Write a binary search in Rust')).toBe(false);
  });

  it('is offered only where a forecast provider and a permitted geocoder both exist', () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    const production = { VERCEL_ENV: 'production' };
    const geocoder = { AGI_MAP_GEOCODER_URL: 'https://geocoder.example.com/search' };
    // MET Norway has no geocoder, so production needs one of the permitted ones.
    expect(weatherToolEnabled(env({ ...production }))).toBe(false);
    expect(weatherToolEnabled(env({ ...production, ...geocoder }))).toBe(true);
    expect(weatherToolEnabled(env({ ...production, OPEN_METEO_API_KEY: 'k' }))).toBe(true);
    expect(
      weatherToolEnabled(
        env({ ...production, AGI_OPEN_METEO_URL: 'https://om.example.com', ...geocoder }),
      ),
    ).toBe(true);
    // A self-hosted forecast with no geocoder of any kind cannot resolve a place name.
    expect(
      weatherToolEnabled(env({ ...production, AGI_OPEN_METEO_URL: 'https://om.example.com' })),
    ).toBe(false);
    // The public Nominatim server is no production geocoder.
    expect(
      weatherToolEnabled(
        env({
          ...production,
          AGI_MAP_GEOCODER_URL: 'https://nominatim.openstreetmap.org/search',
        }),
      ),
    ).toBe(false);
    // Nothing turns it on past these rules, including the old switch.
    expect(weatherToolEnabled(env({ ...production, AGI_WEATHER_TOOL: '1' }))).toBe(false);
    expect(weatherToolEnabled(env({ NODE_ENV: 'development' }))).toBe(true);
    expect(weatherToolEnabled(env({ NODE_ENV: 'development', AGI_WEATHER_TOOL: '0' }))).toBe(false);
    expect(weatherToolEnabled(env({ ...production, ...geocoder, AGI_WEATHER_TOOL: '0' }))).toBe(
      false,
    );
  });

  it('never calls the hosted free Open-Meteo endpoints', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
      urls.push(String(input));
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await executeWeatherTool(
      { location: 'Tokyo' },
      {
        toolCallId: 'c',
        env: { NODE_ENV: 'development' } as unknown as NodeJS.ProcessEnv,
        fetchImpl,
      },
    );
    expect(urls.some((url) => /^https:\/\/(?:geocoding-)?api\.open-meteo\.com/u.test(url))).toBe(
      false,
    );
    // Every request the tool makes, the place-name geocoder included, goes through the injected
    // fetch, so the test never reaches the network.
    expect(urls.length).toBeGreaterThan(0);
  });

  it('names unknown codes rather than failing', () => {
    expect(weatherCondition(0)).toBe('Clear');
    expect(weatherCondition(42)).toBe('Mixed');
    expect(weatherCondition(undefined)).toBe('Unknown');
  });
});

describe('weather wording', () => {
  it('writes the source line with a date, a clock time and the zone, never an ISO timestamp', () => {
    expect(weatherSourceLine({ current: undefined })).toBe(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license).',
    );
    const line = (time: string, timezone?: string) =>
      weatherSourceLine({
        timezone,
        current: {
          time,
          conditions: 'Clear',
          temperature: 1,
          feelsLike: null,
          humidity: null,
          wind: null,
        },
      });
    expect(line('2026-11-27T11:30', 'America/Chicago')).toBe(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license), updated Nov 27, 2026, 11:30 AM CST.',
    );
    expect(line('2026-07-04T00:05', 'America/Chicago')).toBe(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license), updated Jul 4, 2026, 12:05 AM CDT.',
    );
    expect(line('2026-11-27T12:00', 'Asia/Tokyo')).toBe(
      'Forecast from [Open-Meteo](https://open-meteo.com/en/license), updated Nov 27, 2026, 12:00 PM GMT+9.',
    );
    expect(line('2026-11-27T23:45', 'America/Chicago')).not.toMatch(/\d{4}-\d{2}-\d{2}|T\d{2}:/);
    expect(localClock('not a time')).toBeNull();
  });

  it('keeps the date when the zone is unknown, and says nothing it cannot work out', () => {
    expect(localDateTime('2026-11-27T16:21')).toBe('Nov 27, 2026, 4:21 PM');
    expect(localDateTime('2026-11-27T16:21', 'Not/AZone')).toBe('Nov 27, 2026, 4:21 PM');
    expect(localDateTime('4:21 PM', 'America/Chicago')).toBeNull();
  });

  it('reads the zone at the local time, across a daylight saving change', () => {
    // US clocks went back at 2:00 AM on 2026-11-01: the 1:30 AM reading is CDT or CST by the hour.
    expect(localDateTime('2026-11-01T12:30', 'America/Chicago')).toContain('CST');
    expect(localDateTime('2026-10-31T12:30', 'America/Chicago')).toContain('CDT');
  });

  it('names the wind direction on an eight-point compass', () => {
    expect([0, 44, 46, 180, 225, 300, 359, -45].map(compassPoint)).toEqual([
      'N',
      'NE',
      'NE',
      'S',
      'SW',
      'NW',
      'N',
      'NW',
    ]);
    expect(compassPoint(null)).toBeNull();
  });
});
