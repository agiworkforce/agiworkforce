import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  executeWeatherTool,
  hasWeatherIntent,
  weatherCondition,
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

function forecastJson() {
  return {
    timezone: 'Asia/Tokyo',
    current: {
      time: '2026-11-26T15:00',
      temperature_2m: 14.4,
      apparent_temperature: 12.1,
      relative_humidity_2m: 58,
      weather_code: 2,
      wind_speed_10m: 9.6,
    },
    hourly: {
      time: Array.from(
        { length: 24 },
        (_, i) => `2026-11-${i < 9 ? 26 : 27}T${String((i + 15) % 24).padStart(2, '0')}:00`,
      ),
      temperature_2m: Array.from({ length: 24 }, (_, i) => 14 - i * 0.3),
      precipitation_probability: Array.from({ length: 24 }, () => 10),
    },
    daily: {
      time: ['2026-11-26', '2026-11-27', '2026-11-28'],
      weather_code: [2, 61, 0],
      temperature_2m_max: [16.2, 13.8, 15.1],
      temperature_2m_min: [8.1, 9.4, 6.9],
      precipitation_probability_max: [10, 80, 0],
    },
  };
}

function stubFetch(geocodeResults: unknown[]) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    const body = url.pathname.includes('/search') ? { results: geocodeResults } : forecastJson();
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
}

describe('get_weather', () => {
  it('returns live figures and a recognized answer card', async () => {
    const fetchImpl = stubFetch([TOKYO]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Japan', days: 3 },
      { toolCallId: 'call_1', env: {} as NodeJS.ProcessEnv, fetchImpl },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.card.recognized).toBe(true);
    expect(outcome.card.kind).toBe('answer-ui.v1');
    expect(outcome.report.units).toBe('celsius');
    expect(outcome.report.current?.temperature).toBe(14);
    expect(outcome.report.days.map((day) => day.conditions)).toEqual([
      'Partly cloudy',
      'Light rain',
      'Clear',
    ]);
    expect(outcome.report.days[1]?.rainChance).toBe(80);
    expect(outcome.report.hours).toHaveLength(24);
    expect(outcome.report.hours[0]).toMatchObject({ label: '3 PM', temperature: 14 });
    expect(JSON.stringify(outcome.card)).toContain('Next 24 hours');
    expect(outcome.content).toContain('Do not repeat the card');
  });

  it('puts the asked days first and keeps the charts and full table behind one disclosure', async () => {
    const fetchImpl = stubFetch([TOKYO]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Japan', days: 3, focus_dates: ['Saturday', '2026-11-27', '2026-11-28'] },
      { toolCallId: 'call_focus', env: {} as NodeJS.ProcessEnv, fetchImpl },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1') return;
    const blocks = outcome.card.body.blocks;
    expect(blocks.map((block) => block.type)).toEqual(['columns', 'text', 'disclosure', 'text']);
    const [days, now, forecast] = blocks;
    expect(days?.type === 'columns' && days.blocks.map((tile) => tile.id)).toEqual([
      'day_20261127',
      'day_20261128',
    ]);
    expect(days?.type === 'columns' && days.blocks[0]).toMatchObject({
      type: 'card',
      subtitle: 'Light rain',
    });
    expect(now?.type === 'text' && now.markdown).toContain('**Now** 14°C, partly cloudy');
    expect(forecast).toMatchObject({ type: 'disclosure', open: false });
    expect(forecast?.type === 'disclosure' && forecast.blocks.map((block) => block.type)).toEqual([
      'chart',
      'chart',
      'table',
    ]);
  });

  it('starts with the next days when no day was asked about', async () => {
    const fetchImpl = stubFetch([TOKYO]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Japan', days: 3, focus_dates: ['2027-01-01'] },
      { toolCallId: 'call_nofocus', env: {} as NodeJS.ProcessEnv, fetchImpl },
    );
    if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1')
      throw new Error('no card');
    const days = outcome.card.body.blocks[0];
    expect(days?.type === 'columns' && days.blocks.map((tile) => tile.id)).toEqual([
      'day_20261126',
      'day_20261127',
      'day_20261128',
    ]);
  });

  it('picks the place the country hint names', async () => {
    const fetchImpl = stubFetch([TOKYO_US, TOKYO]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Japan' },
      { toolCallId: 'call_2', env: {} as NodeJS.ProcessEnv, fetchImpl },
    );
    expect(outcome.ok && outcome.report.place).toBe('Tokyo, Japan');
  });

  it('uses Fahrenheit for a place in the United States', async () => {
    const fetchImpl = stubFetch([TOKYO_US]);
    const outcome = await executeWeatherTool(
      { location: 'Tokyo, Pennsylvania' },
      { toolCallId: 'call_3', env: {} as NodeJS.ProcessEnv, fetchImpl },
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
      { toolCallId: 'call_5', env: {} as NodeJS.ProcessEnv, fetchImpl: stubFetch([]) },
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
      { toolCallId: 'call_6', env: {} as NodeJS.ProcessEnv, fetchImpl },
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

  it('stays off in production without a commercial key unless turned on', () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    expect(weatherToolEnabled(env({ NODE_ENV: 'production' }))).toBe(false);
    expect(weatherToolEnabled(env({ NODE_ENV: 'production', OPEN_METEO_API_KEY: 'k' }))).toBe(true);
    expect(weatherToolEnabled(env({ NODE_ENV: 'production', AGI_WEATHER_TOOL: '1' }))).toBe(true);
    expect(weatherToolEnabled(env({ NODE_ENV: 'development' }))).toBe(true);
    expect(weatherToolEnabled(env({ NODE_ENV: 'development', AGI_WEATHER_TOOL: '0' }))).toBe(false);
  });

  it('names unknown codes rather than failing', () => {
    expect(weatherCondition(0)).toBe('Clear');
    expect(weatherCondition(42)).toBe('Mixed');
    expect(weatherCondition(undefined)).toBe('Unknown');
  });
});
