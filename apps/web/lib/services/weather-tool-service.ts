import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { INTERACTIVE_CARD_SCHEMA_VERSION, type InteractiveCard } from '@agiworkforce/types';

export const WEATHER_TOOL_NAME = 'get_weather';

const WEATHER_TIMEOUT_MS = 6000;
const DEFAULT_DAYS = 7;
const HOURS_AHEAD = 24;
const MAX_DAYS = 10;
const MAX_DAY_TILES = 4;
const DEFAULT_DAY_TILES = 3;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const WeatherToolInputSchema = z
  .object({
    location: z.string().trim().min(1).max(160),
    days: z.number().int().min(1).max(MAX_DAYS).optional(),
    focus_dates: z
      .array(z.unknown())
      .max(MAX_DAYS)
      .transform((dates) =>
        dates.filter((date): date is string => typeof date === 'string' && ISO_DATE_RE.test(date)),
      )
      .optional(),
    units: z.enum(['celsius', 'fahrenheit']).optional(),
  })
  .strict();

export function isWeatherTool(name: string): boolean {
  return name === WEATHER_TOOL_NAME;
}

/**
 * Open-Meteo's free endpoints are for non-commercial use. A deployment with an
 * OPEN_METEO_API_KEY uses the customer endpoints; without one the tool runs only
 * outside production unless AGI_WEATHER_TOOL=1 turns it on deliberately.
 * AGI_WEATHER_TOOL=0 turns it off everywhere.
 */
export function weatherToolEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env['AGI_WEATHER_TOOL'] === '0') return false;
  if (env['OPEN_METEO_API_KEY']) return true;
  if (env['AGI_WEATHER_TOOL'] === '1') return true;
  return env['NODE_ENV'] !== 'production';
}

const WEATHER_INTENT_RE =
  /\b(?:weather|forecasts?|temperatures?|rain(?:ing|fall|y)?|snow(?:ing|fall)?|humidity|heat ?waves?|umbrella|sunny|windy|chilly|how (?:hot|cold|warm))\b/i;
// "temperature 0.7" is a model setting, not the weather.
const MODEL_TEMPERATURE_RE = /\btemperature\s*(?:=|:|to|of|at)?\s*[0-9]*\.[0-9]/i;

export function hasWeatherIntent(userMessage: string): boolean {
  return WEATHER_INTENT_RE.test(userMessage) && !MODEL_TEMPERATURE_RE.test(userMessage);
}

export function createWeatherToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: WEATHER_TOOL_NAME,
      description:
        'Get the live current conditions and daily forecast for a city or town, and show them ' +
        'to the user as a weather card. Call this whenever an answer depends on current or ' +
        'upcoming weather (a forecast, what to wear or pack, whether to plan outdoors) instead ' +
        'of searching the web or saying you cannot check the weather. Call it once per place. ' +
        'It covers up to 10 days ahead, not past weather or climate averages.',
      parameters: {
        type: 'object',
        properties: {
          location: {
            type: 'string',
            maxLength: 160,
            description: 'The place, with country or region when known, such as "Tokyo, Japan".',
          },
          days: {
            type: 'integer',
            minimum: 1,
            maximum: MAX_DAYS,
            description: 'Days of forecast to show, counting today. Default 7.',
          },
          focus_dates: {
            type: 'array',
            items: { type: 'string' },
            maxItems: MAX_DAYS,
            description:
              'The local dates (YYYY-MM-DD) the user asked about, such as the two days of "this ' +
              'weekend". The card shows these days first. Omit when no day was named.',
          },
          units: {
            type: 'string',
            enum: ['celsius', 'fahrenheit'],
            description:
              'Omit to use the usual units for the place (Fahrenheit in the United States).',
          },
        },
        required: ['location'],
        additionalProperties: false,
      },
    },
  };
}

// WMO weather interpretation codes, as Open-Meteo reports them.
const WMO_CONDITIONS: Record<number, string> = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with hail',
};

export function weatherCondition(code: unknown): string {
  return typeof code === 'number' ? (WMO_CONDITIONS[code] ?? 'Mixed') : 'Unknown';
}

const GeocodeResultSchema = z.object({
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  country: z.string().optional(),
  country_code: z.string().optional(),
  admin1: z.string().optional(),
  timezone: z.string().optional(),
});
type GeocodeResult = z.infer<typeof GeocodeResultSchema>;

const ForecastSchema = z.object({
  timezone: z.string().optional(),
  current: z
    .object({
      time: z.string(),
      temperature_2m: z.number(),
      apparent_temperature: z.number().optional(),
      relative_humidity_2m: z.number().optional(),
      weather_code: z.number().optional(),
      wind_speed_10m: z.number().optional(),
    })
    .optional(),
  hourly: z
    .object({
      time: z.array(z.string()),
      temperature_2m: z.array(z.number().nullable()),
      precipitation_probability: z.array(z.number().nullable()).optional(),
    })
    .optional(),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number().nullable()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
    precipitation_probability_max: z.array(z.number().nullable()).optional(),
  }),
});
type Forecast = z.infer<typeof ForecastSchema>;

function endpoints(env: NodeJS.ProcessEnv) {
  const key = env['OPEN_METEO_API_KEY'];
  return key
    ? {
        geocode: 'https://customer-geocoding-api.open-meteo.com/v1/search',
        forecast: 'https://customer-api.open-meteo.com/v1/forecast',
        key,
      }
    : {
        geocode: 'https://geocoding-api.open-meteo.com/v1/search',
        forecast: 'https://api.open-meteo.com/v1/forecast',
        key: undefined,
      };
}

function requestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(WEATHER_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function getJson(url: URL, signal: AbortSignal, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`weather provider returned ${response.status}`);
  return response.json();
}

function locationHint(location: string): { name: string; hint: string | undefined } {
  const [name, ...rest] = location.split(',');
  const hint = rest.join(',').trim().toLowerCase();
  return { name: (name ?? location).trim(), hint: hint || undefined };
}

function matchesHint(result: GeocodeResult, hint: string): boolean {
  return [result.country, result.admin1, result.country_code]
    .filter((value): value is string => Boolean(value))
    .some((value) => {
      const v = value.toLowerCase();
      return v === hint || hint.includes(v) || v.includes(hint);
    });
}

async function geocode(
  location: string,
  signal: AbortSignal,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
): Promise<GeocodeResult | null> {
  const { geocode: base, key } = endpoints(env);
  const { name, hint } = locationHint(location);
  const url = new URL(base);
  url.searchParams.set('name', name);
  url.searchParams.set('count', '10');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  if (key) url.searchParams.set('apikey', key);
  const raw = (await getJson(url, signal, fetchImpl)) as { results?: unknown[] };
  const results = (raw.results ?? [])
    .map((entry) => GeocodeResultSchema.safeParse(entry))
    .filter((parsed) => parsed.success)
    .map((parsed) => parsed.data);
  if (results.length === 0) return null;
  return (hint ? results.find((result) => matchesHint(result, hint)) : undefined) ?? results[0]!;
}

async function forecast(
  place: GeocodeResult,
  days: number,
  units: 'celsius' | 'fahrenheit',
  signal: AbortSignal,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
): Promise<Forecast> {
  const { forecast: base, key } = endpoints(env);
  const url = new URL(base);
  url.searchParams.set('latitude', String(place.latitude));
  url.searchParams.set('longitude', String(place.longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  );
  url.searchParams.set('hourly', 'temperature_2m,precipitation_probability');
  url.searchParams.set('forecast_hours', String(HOURS_AHEAD));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', String(days));
  if (units === 'fahrenheit') {
    url.searchParams.set('temperature_unit', 'fahrenheit');
    url.searchParams.set('wind_speed_unit', 'mph');
  }
  if (key) url.searchParams.set('apikey', key);
  const parsed = ForecastSchema.safeParse(await getJson(url, signal, fetchImpl));
  if (!parsed.success) throw new Error('weather provider returned an unexpected shape');
  return parsed.data;
}

function dayLabel(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  const date = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function round(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
}

export interface WeatherDay {
  date: string;
  label: string;
  conditions: string;
  high: number | null;
  low: number | null;
  rainChance: number | null;
}

export interface WeatherReport {
  place: string;
  timezone: string | undefined;
  units: 'celsius' | 'fahrenheit';
  current:
    | {
        time: string;
        conditions: string;
        temperature: number | null;
        feelsLike: number | null;
        humidity: number | null;
        wind: number | null;
      }
    | undefined;
  days: WeatherDay[];
  /** The next hours, local time, when the provider sent them. */
  hours: Array<{ label: string; temperature: number | null; rainChance: number | null }>;
}

function hourLabel(localIso: string): string {
  const m = /T(\d{2}):/.exec(localIso);
  if (!m) return localIso;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
}

export function buildWeatherReport(
  place: GeocodeResult,
  data: Forecast,
  units: 'celsius' | 'fahrenheit',
): WeatherReport {
  const name = [place.name, place.admin1, place.country]
    .filter((part, i, all): part is string => Boolean(part) && all.indexOf(part) === i)
    .join(', ');
  const daily = data.daily;
  return {
    place: name,
    timezone: data.timezone ?? place.timezone,
    units,
    current: data.current
      ? {
          time: data.current.time,
          conditions: weatherCondition(data.current.weather_code),
          temperature: round(data.current.temperature_2m),
          feelsLike: round(data.current.apparent_temperature),
          humidity: round(data.current.relative_humidity_2m),
          wind: round(data.current.wind_speed_10m),
        }
      : undefined,
    hours: (data.hourly?.time ?? []).slice(0, HOURS_AHEAD).map((time, i) => ({
      label: hourLabel(time),
      temperature: round(data.hourly?.temperature_2m[i]),
      rainChance: round(data.hourly?.precipitation_probability?.[i]),
    })),
    days: daily.time.map((date, i) => ({
      date,
      label: dayLabel(date, i),
      conditions: weatherCondition(daily.weather_code[i]),
      high: round(daily.temperature_2m_max[i]),
      low: round(daily.temperature_2m_min[i]),
      rainChance: round(daily.precipitation_probability_max?.[i]),
    })),
  };
}

function deg(value: number | null, units: 'celsius' | 'fahrenheit'): string {
  return value === null ? '–' : `${value}°${units === 'fahrenheit' ? 'F' : 'C'}`;
}

function focusedDays(report: WeatherReport, focusDates: readonly string[]): WeatherDay[] {
  const asked = report.days.filter((day) => focusDates.includes(day.date));
  return (asked.length > 0 ? asked : report.days.slice(0, DEFAULT_DAY_TILES)).slice(
    0,
    MAX_DAY_TILES,
  );
}

function dayTile(day: WeatherDay, units: 'celsius' | 'fahrenheit') {
  const temperatures =
    day.high === null && day.low === null
      ? []
      : [`**${deg(day.high, units)}** / ${deg(day.low, units)}`];
  const rain = day.rainChance === null ? [] : [`${day.rainChance}% chance of rain`];
  const id = `day_${day.date.replace(/-/g, '')}`;
  return {
    type: 'card',
    id,
    title: day.label,
    subtitle: day.conditions,
    blocks: [
      { type: 'text', id: `${id}_text`, markdown: [...temperatures, ...rain].join('  \n') || '–' },
    ],
  };
}

function nowLine(report: WeatherReport): string | null {
  const now = report.current;
  if (!now) return null;
  const speed = report.units === 'fahrenheit' ? 'mph' : 'km/h';
  const parts = [
    `**Now** ${deg(now.temperature, report.units)}, ${now.conditions.toLowerCase()}`,
    now.feelsLike !== null && now.feelsLike !== now.temperature
      ? `feels like ${deg(now.feelsLike, report.units)}`
      : null,
    now.humidity !== null ? `humidity ${now.humidity}%` : null,
    now.wind !== null ? `wind ${now.wind} ${speed}` : null,
  ].filter((part): part is string => part !== null);
  return parts.join(' · ');
}

export function weatherCardBody(report: WeatherReport, focusDates: readonly string[] = []) {
  const { units } = report;
  const now = report.current;
  const blocks: unknown[] = [];
  const tiles = focusedDays(report, focusDates).map((day) => dayTile(day, units));
  if (tiles.length === 1) blocks.push(tiles[0]);
  else if (tiles.length > 1) blocks.push({ type: 'columns', id: 'asked_days', blocks: tiles });
  const current = nowLine(report);
  if (current) blocks.push({ type: 'text', id: 'now', markdown: current });

  const detail: unknown[] = [];
  const hourly = report.hours.filter((hour) => hour.temperature !== null);
  if (hourly.length >= 6) {
    detail.push({
      type: 'chart',
      id: 'hourly',
      title: `Next ${hourly.length} hours`,
      chart: 'line',
      yLabel: units === 'fahrenheit' ? '°F' : '°C',
      series: [
        {
          name: 'Temperature',
          points: hourly.map((hour) => ({ x: hour.label, y: hour.temperature! })),
        },
      ],
    });
  }
  const charted = report.days.filter((day) => day.high !== null && day.low !== null);
  if (charted.length >= 2) {
    detail.push({
      type: 'chart',
      id: 'temps',
      title: 'Daily high and low',
      chart: 'line',
      yLabel: units === 'fahrenheit' ? '°F' : '°C',
      series: [
        { name: 'High', points: charted.map((day) => ({ x: day.label, y: day.high! })) },
        { name: 'Low', points: charted.map((day) => ({ x: day.label, y: day.low! })) },
      ],
    });
  }
  detail.push({
    type: 'table',
    id: 'days',
    columns: ['Day', 'Conditions', 'High', 'Low', 'Rain chance'],
    rows: report.days.map((day) => [
      day.label,
      day.conditions,
      deg(day.high, units),
      deg(day.low, units),
      day.rainChance === null ? '–' : `${day.rainChance}%`,
    ]),
  });
  blocks.push({
    type: 'disclosure',
    id: 'forecast',
    summary: `Hourly and ${report.days.length}-day forecast`,
    open: false,
    blocks: detail,
  });
  blocks.push({
    type: 'text',
    id: 'source',
    markdown: `Forecast from Open-Meteo${now ? `, as of ${now.time.replace('T', ' ')} local time` : ''}.`,
  });
  return { title: `Weather in ${report.place}`, blocks };
}

function fallbackText(report: WeatherReport): string {
  const lines = report.days.map(
    (day) =>
      `${day.label}: ${day.conditions}, ${deg(day.high, report.units)} / ${deg(day.low, report.units)}` +
      (day.rainChance === null ? '' : `, ${day.rainChance}% rain`),
  );
  return [
    ...(report.current
      ? [`Now: ${report.current.conditions}, ${deg(report.current.temperature, report.units)}`]
      : []),
    ...lines,
  ].join('\n');
}

export type WeatherToolOutcome =
  | { ok: true; content: string; card: InteractiveCard; report: WeatherReport }
  | { ok: false; content: string };

export async function executeWeatherTool(
  args: unknown,
  context: {
    toolCallId: string;
    signal?: AbortSignal;
    now?: () => Date;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  },
): Promise<WeatherToolOutcome> {
  const input = WeatherToolInputSchema.safeParse(args);
  if (!input.success) {
    return { ok: false, content: 'get_weather needs a location, such as "Tokyo, Japan".' };
  }
  const env = context.env ?? process.env;
  const fetchImpl = context.fetchImpl ?? fetch;
  const signal = requestSignal(context.signal);
  const { location } = input.data;
  const days = input.data.days ?? DEFAULT_DAYS;

  let place: GeocodeResult | null;
  try {
    place = await geocode(location, signal, env, fetchImpl);
  } catch {
    return {
      ok: false,
      content:
        'The weather service could not be reached. Say plainly that you could not get a live ' +
        'forecast and do not give weather figures from memory.',
    };
  }
  if (!place) {
    return {
      ok: false,
      content: `No place called "${location}" was found. Ask the user which place they mean.`,
    };
  }
  const units = input.data.units ?? (place.country_code === 'US' ? 'fahrenheit' : 'celsius');

  let report: WeatherReport;
  try {
    report = buildWeatherReport(
      place,
      await forecast(place, days, units, signal, env, fetchImpl),
      units,
    );
  } catch {
    return {
      ok: false,
      content:
        'The weather service could not be reached. Say plainly that you could not get a live ' +
        'forecast and do not give weather figures from memory.',
    };
  }

  const body = weatherCardBody(report, input.data.focus_dates ?? []);
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: 'answer-ui.v1',
      createdAt: (context.now ?? (() => new Date()))().toISOString(),
      fallback: { headline: body.title, text: fallbackText(report) },
      producedBy: { toolCallId: context.toolCallId, toolName: WEATHER_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== 'answer-ui.v1') {
    return { ok: false, content: 'The weather card could not be rendered.' };
  }

  return {
    ok: true,
    content:
      JSON.stringify(report) +
      '\n\nThe user can already see this forecast as a weather card: the asked days, the current ' +
      'conditions, and an hourly and daily forecast behind a toggle. Do not repeat the card as a ' +
      'table or list. Give the one or two facts that matter for the request, ' +
      'use these figures (not memory) for any plan, and finish any other part of the request.',
    card,
    report,
  };
}
