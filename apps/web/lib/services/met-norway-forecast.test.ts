import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { weatherCardView } from '@agiworkforce/types';
import type { KeyValueStore } from '@agiworkforce/key-value';
import {
  buildMetForecast,
  loadMetSeries,
  reduceMetTimeseries,
  resetMetForecastProcessState,
  truncateCoordinate,
  wmoCodeForMetSymbol,
} from './met-norway-forecast';
import { executeWeatherTool } from './weather-tool-service';

const HOUR = 3_600_000;
const START = Date.UTC(2026, 10, 28, 10, 0);

/** Hourly for two days, then every six hours, the way locationforecast 2.0 sends it. */
function metWire(updatedAt = '2026-11-28T09:40:00Z') {
  const timeseries: unknown[] = [];
  for (let i = 0; i < 48; i += 1) {
    timeseries.push(entry(START + i * HOUR, { hourly: true, temp: 5 + (i % 24) / 3 }));
  }
  for (let i = 0; i < 24; i += 1) {
    timeseries.push(entry(START + (48 + i * 6) * HOUR, { hourly: false, temp: 4 }));
  }
  return {
    type: 'Feature',
    properties: { meta: { updated_at: updatedAt }, timeseries },
  };
}

function entry(ms: number, options: { hourly: boolean; temp: number }) {
  return {
    time: new Date(ms).toISOString().replace('.000Z', 'Z'),
    data: {
      instant: {
        details: {
          air_temperature: options.temp,
          apparent_air_temperature: options.temp - 2,
          relative_humidity: 70,
          wind_speed: 3,
          wind_from_direction: 225,
        },
      },
      ...(options.hourly
        ? {
            next_1_hours: {
              summary: { symbol_code: 'lightrain_day' },
              details: { precipitation_amount: 0.2 },
            },
          }
        : {}),
      next_6_hours: {
        summary: { symbol_code: 'cloudy' },
        details: { air_temperature_max: options.temp + 2, air_temperature_min: options.temp - 2 },
      },
    },
  };
}

function metResponse(
  headers: Record<string, string> = {},
  status = 200,
  body: unknown = metWire(),
) {
  return new Response(status === 304 ? null : JSON.stringify(body), {
    status,
    headers: {
      expires: new Date(START + 20 * 60_000).toUTCString(),
      'last-modified': new Date(START - 60_000).toUTCString(),
      ...headers,
    },
  });
}

function memoryStore(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key: string) => (data.has(key) ? (data.get(key) as never) : null),
    set: async (key: string, value: unknown) => {
      data.set(key, JSON.parse(JSON.stringify(value)));
      return true;
    },
  } as unknown as KeyValueStore & { data: Map<string, unknown> };
}

beforeEach(() => {
  resetMetForecastProcessState();
});

describe('MET Norway symbols', () => {
  it('maps day, night and thunder variants to the codes the cards read', () => {
    expect(wmoCodeForMetSymbol('clearsky_day')).toBe(0);
    expect(wmoCodeForMetSymbol('partlycloudy_night')).toBe(2);
    expect(wmoCodeForMetSymbol('heavyrainshowersandthunder_polartwilight')).toBe(95);
    expect(wmoCodeForMetSymbol('lightsleet')).toBe(68);
    expect(wmoCodeForMetSymbol('somethingnew')).toBeUndefined();
  });
});

describe('MET Norway request rules', () => {
  it('identifies itself and truncates coordinates to four decimals', async () => {
    const fetchImpl = vi.fn(async () => metResponse());
    await loadMetSeries(48.856614, 2.352222, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => START,
      store: memoryStore(),
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('lat')).toBe('48.8566');
    expect(url.searchParams.get('lon')).toBe('2.3522');
    const userAgent = (init.headers as Record<string, string>)['User-Agent'] ?? '';
    expect(userAgent).toMatch(/^AGIWorkforce\/\d+\.\d+ \(.+\)$/u);
    expect(truncateCoordinate(-87.623777)).toBe(-87.6237);
  });

  it('does not ask again before the Expires time, and then revalidates with If-Modified-Since', async () => {
    const store = memoryStore();
    const lastModified = new Date(START - 60_000).toUTCString();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(metResponse({ 'last-modified': lastModified }))
      .mockResolvedValueOnce(
        metResponse({ expires: new Date(START + 50 * 60_000).toUTCString() }, 304),
      );
    const load = (at: number) =>
      loadMetSeries(48.8566, 2.3522, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        now: () => at,
        store,
      });

    await load(START);
    await load(START + 10 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const renewed = await load(START + 21 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const init = fetchImpl.mock.calls[1]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)['If-Modified-Since']).toBe(lastModified);
    expect(renewed.points.length).toBeGreaterThan(0);

    await load(START + 40 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('stops asking for everyone after a 429 and serves the last answer meanwhile', async () => {
    const store = memoryStore();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(metResponse())
      .mockResolvedValueOnce(new Response('slow down', { status: 429 }));
    const load = (lat: number, at: number) =>
      loadMetSeries(lat, 2.3522, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        now: () => at,
        store,
      });

    await load(48.8566, START);
    const stale = await load(48.8566, START + 30 * 60_000);
    expect(stale.stale).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    await expect(load(35.6895, START + 31 * 60_000)).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not serve figures more than three hours old', async () => {
    const store = memoryStore();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(metResponse())
      .mockResolvedValueOnce(new Response('down', { status: 503 }));
    const load = (at: number) =>
      loadMetSeries(48.8566, 2.3522, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        now: () => at,
        store,
      });
    await load(START);
    await expect(load(START + 4 * HOUR)).rejects.toThrow();
  });
});

describe('MET Norway forecast days', () => {
  const points = reduceMetTimeseries(metWire());

  it('groups days in the place own time zone, not in UTC', () => {
    // 10:00 UTC on 28 Nov is 19:00 in Tokyo; Tokyo's day then runs to 15:00 UTC.
    const tokyo = buildMetForecast(
      points,
      { latitude: 35.6895, longitude: 139.6917 },
      3,
      'celsius',
      START,
    );
    expect(tokyo?.timezone).toBe('Asia/Tokyo');
    expect(tokyo?.current.time).toBe('2026-11-28T19:00');
    expect(tokyo?.daily.time).toEqual(['2026-11-28', '2026-11-29', '2026-11-30']);
    expect(tokyo?.firstDayStartsAt).toBe('2026-11-28T19:00');
  });

  it('converts to Fahrenheit and miles an hour on request, and sends no sunrise or rain chance', () => {
    const paris = buildMetForecast(
      points,
      { latitude: 48.8566, longitude: 2.3522 },
      2,
      'fahrenheit',
      START,
    )!;
    expect(paris.current.temperature_2m).toBeCloseTo((5 * 9) / 5 + 32, 5);
    expect(paris.current.wind_speed_10m).toBeCloseTo(3 * 2.236936, 5);
    expect(paris.daily).not.toHaveProperty('sunrise');
    expect(paris.hourly).not.toHaveProperty('precipitation_probability');
    expect(paris.daily.weather_code[0]).toBe(61);
  });

  it('reads a forecast of one place through the weather tool with the MET credit and licence link', async () => {
    const metFetch = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.hostname === 'api.met.no') return metResponse();
      return new Response(
        JSON.stringify([
          {
            lat: '48.8566',
            lon: '2.3522',
            display_name: 'Paris, Île-de-France, France',
            name: 'Paris',
            importance: 0.9,
            category: 'boundary',
            type: 'administrative',
            address: { state: 'Île-de-France', country: 'France', country_code: 'fr' },
          },
        ]),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', metFetch);
    try {
      const outcome = await executeWeatherTool(
        { location: 'Paris, France' },
        {
          toolCallId: 'call_met',
          env: {
            VERCEL_ENV: 'production',
            AGI_MAP_GEOCODER_URL: 'https://geocoder.example.com/search',
          } as unknown as NodeJS.ProcessEnv,
          fetchImpl: metFetch,
          now: () => new Date(START),
        },
      );
      if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1') {
        throw new Error('no weather card');
      }
      const view = weatherCardView(outcome.card)!;
      expect(outcome.report.provider).toBe('met-norway');
      expect(outcome.report.units).toBe('celsius');
      expect(view.source).toContain('[MET Norway](https://www.met.no/en)');
      expect(view.source).toContain('[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)');
      expect(view.placeLine).toContain('Today, rest of the day');
      expect(view.sunrise).toBeNull();
      expect(view.rain).toBeNull();
      expect(outcome.content).toContain('"provider":"met-norway"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls to MET Norway when a configured Open-Meteo plan fails or hangs', async () => {
    const calls: string[] = [];
    const chain = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      calls.push(url.hostname);
      if (url.hostname === 'customer-geocoding-api.open-meteo.com') {
        return new Response(
          JSON.stringify({
            results: [
              {
                name: 'Paris',
                latitude: 48.8566,
                longitude: 2.3522,
                country: 'France',
                country_code: 'FR',
                timezone: 'Europe/Paris',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.hostname === 'customer-api.open-meteo.com') {
        return new Response('down', { status: 503 });
      }
      return metResponse();
    }) as unknown as typeof fetch;

    const outcome = await executeWeatherTool(
      { location: 'Paris, France' },
      {
        toolCallId: 'call_fallback',
        env: { OPEN_METEO_API_KEY: 'k-test' } as unknown as NodeJS.ProcessEnv,
        fetchImpl: chain,
        now: () => new Date(START),
      },
    );

    expect(outcome.ok && outcome.report.provider).toBe('met-norway');
    expect(calls).toEqual([
      'customer-geocoding-api.open-meteo.com',
      'customer-api.open-meteo.com',
      'api.met.no',
    ]);
  });

  it('does not keep an unbounded number of places in process memory', async () => {
    const fetchImpl = vi.fn(async () => metResponse());
    for (let i = 0; i < 520; i += 1) {
      await loadMetSeries(10 + i / 100, 20, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        now: () => START,
        store: null,
      });
    }
    await loadMetSeries(10, 20, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => START,
      store: null,
    });

    // The oldest places were forgotten, so the first one is asked for again.
    expect(fetchImpl).toHaveBeenCalledTimes(521);
  });
});
