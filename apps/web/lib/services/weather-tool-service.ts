import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARD_SCHEMA_VERSION,
  WEATHER_TOOL_NAME,
  weatherAnswerUiBody,
  weatherConditionLabel,
  type InteractiveCard,
  type WeatherCardContent,
} from '@agiworkforce/types';

import { geocodePlaceName } from '@/lib/services/map-geocoding-service';
import {
  buildMetForecast,
  loadMetSeries,
  type MetForecastShape,
} from '@/lib/services/met-norway-forecast';
import {
  resolveWeatherSetup,
  weatherToolEnabled,
  type ForecastProviderId,
  type WeatherSetup,
} from '@/lib/services/weather-providers';

export { WEATHER_TOOL_NAME, weatherToolEnabled };

const WEATHER_TIMEOUT_MS = 6000;
const DEFAULT_DAYS = 7;
const HOURS_REPORTED = 24;
const STRIP_POINTS = 5;
const STRIP_STEP_HOURS = 3;
const STRIP_FIRST_HOUR = 9;
const MAX_DAYS = 10;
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

export function weatherCondition(code: unknown): string {
  return weatherConditionLabel(code);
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

const NumberSeries = z.array(z.number().nullable());
const TextSeries = z.array(z.string().nullable());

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
      temperature_2m: NumberSeries,
      precipitation_probability: NumberSeries.optional(),
      weather_code: NumberSeries.optional(),
    })
    .optional(),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: NumberSeries,
    temperature_2m_max: NumberSeries,
    temperature_2m_min: NumberSeries,
    precipitation_probability_max: NumberSeries.optional(),
    sunrise: TextSeries.optional(),
    sunset: TextSeries.optional(),
    wind_speed_10m_max: NumberSeries.optional(),
    wind_direction_10m_dominant: NumberSeries.optional(),
  }),
});
type Forecast = z.infer<typeof ForecastSchema>;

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

async function geocodeOpenMeteo(
  location: string,
  geocoder: Extract<WeatherSetup['geocoder'], { kind: 'open-meteo' }>,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
): Promise<GeocodeResult | null> {
  const { name, hint } = locationHint(location);
  const url = new URL(geocoder.url);
  url.searchParams.set('name', name);
  url.searchParams.set('count', '10');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  if (geocoder.apiKey) url.searchParams.set('apikey', geocoder.apiKey);
  const raw = (await getJson(url, signal, fetchImpl)) as { results?: unknown[] };
  const results = (raw.results ?? [])
    .map((entry) => GeocodeResultSchema.safeParse(entry))
    .filter((parsed) => parsed.success)
    .map((parsed) => parsed.data);
  if (results.length === 0) return null;
  return (hint ? results.find((result) => matchesHint(result, hint)) : undefined) ?? results[0]!;
}

async function geocode(
  location: string,
  setup: WeatherSetup,
  signal: AbortSignal,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
): Promise<GeocodeResult | null> {
  if (setup.geocoder.kind === 'open-meteo') {
    return geocodeOpenMeteo(location, setup.geocoder, signal, fetchImpl);
  }
  const found = await geocodePlaceName(location, signal, env, fetchImpl);
  if (!found) return null;
  return {
    name: found.name,
    latitude: found.latitude,
    longitude: found.longitude,
    ...(found.region ? { admin1: found.region } : {}),
    ...(found.countryCode ? { country_code: found.countryCode } : {}),
  };
}

async function forecastOpenMeteo(
  endpoints: NonNullable<WeatherSetup['openMeteo']>,
  place: GeocodeResult,
  days: number,
  units: 'celsius' | 'fahrenheit',
  signal: AbortSignal,
  fetchImpl: typeof fetch,
): Promise<Forecast> {
  const url = new URL(endpoints.forecast);
  url.searchParams.set('latitude', String(place.latitude));
  url.searchParams.set('longitude', String(place.longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,' +
      'sunrise,sunset,wind_speed_10m_max,wind_direction_10m_dominant',
  );
  url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,weather_code');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', String(days));
  if (units === 'fahrenheit') {
    url.searchParams.set('temperature_unit', 'fahrenheit');
    url.searchParams.set('wind_speed_unit', 'mph');
  }
  if (endpoints.apiKey) url.searchParams.set('apikey', endpoints.apiKey);
  const parsed = ForecastSchema.safeParse(await getJson(url, signal, fetchImpl));
  if (!parsed.success) throw new Error('weather provider returned an unexpected shape');
  return parsed.data;
}

async function forecastMetNorway(
  place: GeocodeResult,
  days: number,
  units: 'celsius' | 'fahrenheit',
  signal: AbortSignal,
  fetchImpl: typeof fetch,
  now: () => Date,
): Promise<{ forecast: Forecast; partialFirstDay: boolean }> {
  const series = await loadMetSeries(place.latitude, place.longitude, {
    fetchImpl,
    signal,
    now: () => now().getTime(),
  });
  const shape: MetForecastShape | null = buildMetForecast(
    series.points,
    place,
    days,
    units,
    now().getTime(),
  );
  if (!shape) throw new Error('weather provider returned no forecast');
  const parsed = ForecastSchema.safeParse({
    timezone: shape.timezone,
    current: shape.current,
    hourly: shape.hourly,
    daily: shape.daily,
  });
  if (!parsed.success) throw new Error('weather provider returned an unexpected shape');
  return { forecast: parsed.data, partialFirstDay: shape.firstDayStartsAt !== undefined };
}

interface ProviderForecast {
  provider: ForecastProviderId;
  forecast: Forecast;
  partialFirstDay: boolean;
}

/**
 * The first provider in the chain that answers. Each gets its own deadline, so one that hangs
 * falls through to the next, and a failure never falls through to memory. Only the caller's own
 * cancellation ends the chain.
 */
async function forecast(
  place: GeocodeResult,
  days: number,
  units: 'celsius' | 'fahrenheit',
  setup: WeatherSetup,
  callerSignal: AbortSignal | undefined,
  fetchImpl: typeof fetch,
  now: () => Date,
): Promise<ProviderForecast> {
  let lastError: unknown = new Error('no weather provider is configured');
  for (const provider of setup.forecastChain) {
    const signal = requestSignal(callerSignal);
    try {
      if (provider === 'open-meteo' && setup.openMeteo) {
        return {
          provider,
          forecast: await forecastOpenMeteo(setup.openMeteo, place, days, units, signal, fetchImpl),
          partialFirstDay: false,
        };
      }
      if (provider === 'met-norway') {
        return {
          provider,
          ...(await forecastMetNorway(place, days, units, signal, fetchImpl, now)),
        };
      }
    } catch (error) {
      if (callerSignal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

type Units = 'celsius' | 'fahrenheit';

function round(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
}

function inOtherUnit(value: number | null | undefined, units: Units): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(units === 'fahrenheit' ? ((value - 32) * 5) / 9 : (value * 9) / 5 + 32);
}

function otherUnits(units: Units): Units {
  return units === 'fahrenheit' ? 'celsius' : 'fahrenheit';
}

const LOCAL_TIME_RE = /T(\d{2}):(\d{2})/;

/** A provider's local ISO time ("2026-11-27T16:21") as a clock reading ("4:21 PM"). */
export function localClock(localIso: string, withMinutes = true): string | null {
  const match = LOCAL_TIME_RE.exec(localIso);
  if (!match) return null;
  const h = Number(match[1]);
  const hour = h % 12 === 0 ? 12 : h % 12;
  const suffix = h < 12 ? 'AM' : 'PM';
  return withMinutes ? `${hour}:${match[2]} ${suffix}` : `${hour} ${suffix}`;
}

const LOCAL_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return (
    Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) -
    Math.floor(instantMs / 1000) * 1000
  );
}

/** "CST", "GMT+9": the zone's own short name at that local time, or null when it has none. */
function zoneLabel(timeZone: string | undefined, localWallMs: number): string | null {
  if (!timeZone) return null;
  try {
    const guess = localWallMs - zoneOffsetMs(localWallMs, timeZone);
    const instant = localWallMs - zoneOffsetMs(guess, timeZone);
    return (
      new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
        .formatToParts(new Date(instant))
        .find((part) => part.type === 'timeZoneName')?.value ?? null
    );
  } catch {
    return null;
  }
}

/**
 * A provider's local ISO time as a date, a clock reading and the place's zone
 * ("Nov 27, 2026, 4:21 PM CST"), so a card opened a day later cannot pass for current.
 */
export function localDateTime(localIso: string, timeZone?: string | undefined): string | null {
  const match = LOCAL_DATE_TIME_RE.exec(localIso);
  const clock = localClock(localIso);
  if (!match || !clock) return null;
  const [, year, month, day, hour, minute] = match.map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const wallMs = Date.UTC(year, month - 1, day, hour, minute);
  const date = new Date(wallMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const zone = zoneLabel(timeZone, wallMs);
  return `${date}, ${clock}${zone ? ` ${zone}` : ''}`;
}

function localHour(localIso: string): number | null {
  const match = LOCAL_TIME_RE.exec(localIso);
  return match ? Number(match[1]) : null;
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function compassPoint(degrees: number | null | undefined): string | null {
  if (typeof degrees !== 'number' || !Number.isFinite(degrees)) return null;
  const normalized = ((degrees % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(normalized / 45) % COMPASS_POINTS.length] ?? null;
}

function noonUtc(isoDate: string): Date | null {
  const date = new Date(`${isoDate}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayLabel(isoDate: string, index: number, partialToday = false): string {
  if (index === 0) return partialToday ? 'Today (rest of day)' : 'Today';
  const date = noonUtc(isoDate);
  if (!date) return isoDate;
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function relativeDay(isoDate: string, index: number, partialToday = false): string {
  if (index === 0) return partialToday ? 'Today, rest of the day' : 'Today';
  if (index === 1) return 'Tomorrow';
  return (
    noonUtc(isoDate)?.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) ?? isoDate
  );
}

function longDate(isoDate: string): string {
  return (
    noonUtc(isoDate)?.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }) ?? isoDate
  );
}

function highest(values: Array<number | null>): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length > 0 ? Math.max(...known) : null;
}

export interface WeatherHour {
  /** Local time at the place, as the provider sends it. */
  time: string;
  label: string;
  conditions: string;
  temperature: number | null;
  rainChance: number | null;
}

export interface WeatherDay {
  date: string;
  label: string;
  conditions: string;
  high: number | null;
  low: number | null;
  /** The high and low in the other unit. */
  highOtherUnit: number | null;
  lowOtherUnit: number | null;
  rainChance: number | null;
  daytimeRainChance: number | null;
  overnightRainChance: number | null;
  sunrise: string | null;
  sunset: string | null;
  windSpeedMax: number | null;
  windDirection: string | null;
}

export interface WeatherReport {
  place: string;
  timezone: string | undefined;
  units: Units;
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
  /** The first asked day the forecast covers, or null when none was asked or covered. */
  focusDate: string | null;
  days: WeatherDay[];
  /** Up to a day of hours, local time: from now for today, from midnight for a later day. */
  hours: WeatherHour[];
  provider: ForecastProviderId;
  /** True when the provider sends no figures for the hours of today already past. */
  partialToday: boolean;
}

export interface WeatherReportOptions {
  provider?: ForecastProviderId;
  partialToday?: boolean;
}

export function buildWeatherReport(
  place: GeocodeResult,
  data: Forecast,
  units: Units,
  focusDates: readonly string[] = [],
  options: WeatherReportOptions = {},
): WeatherReport {
  const name = [place.name, place.admin1, place.country]
    .filter((part, i, all): part is string => Boolean(part) && all.indexOf(part) === i)
    .join(', ');
  const daily = data.daily;
  const hourly = data.hourly;
  const allHours: WeatherHour[] = (hourly?.time ?? []).map((time, i) => ({
    time,
    label: localClock(time, false) ?? time,
    conditions: weatherConditionLabel(hourly?.weather_code?.[i] ?? undefined),
    temperature: round(hourly?.temperature_2m[i]),
    rainChance: round(hourly?.precipitation_probability?.[i]),
  }));

  const days: WeatherDay[] = daily.time.map((date, i) => {
    const sunrise = daily.sunrise?.[i] ?? null;
    const sunset = daily.sunset?.[i] ?? null;
    const nextSunrise = daily.sunrise?.[i + 1] ?? null;
    const daytime =
      sunrise && sunset
        ? allHours.filter((hour) => hour.time >= sunrise && hour.time < sunset)
        : [];
    const overnight = sunset
      ? allHours.filter(
          (hour) =>
            hour.time >= sunset &&
            (nextSunrise ? hour.time < nextSunrise : hour.time.startsWith(date)),
        )
      : [];
    return {
      date,
      label: dayLabel(date, i, options.partialToday ?? false),
      conditions: weatherConditionLabel(daily.weather_code[i] ?? undefined),
      high: round(daily.temperature_2m_max[i]),
      low: round(daily.temperature_2m_min[i]),
      highOtherUnit: inOtherUnit(daily.temperature_2m_max[i], units),
      lowOtherUnit: inOtherUnit(daily.temperature_2m_min[i], units),
      rainChance: round(daily.precipitation_probability_max?.[i]),
      daytimeRainChance: highest(daytime.map((hour) => hour.rainChance)),
      overnightRainChance: highest(overnight.map((hour) => hour.rainChance)),
      sunrise: sunrise ? localClock(sunrise) : null,
      sunset: sunset ? localClock(sunset) : null,
      windSpeedMax: round(daily.wind_speed_10m_max?.[i]),
      windDirection: compassPoint(daily.wind_direction_10m_dominant?.[i]),
    };
  });

  const focusDate = days.find((day) => focusDates.includes(day.date))?.date ?? null;
  const heroDate = focusDate ?? days[0]?.date;
  const current = data.current;
  const start =
    !focusDate || focusDate === days[0]?.date
      ? current
        ? allHours.findIndex((hour) => hour.time > current.time)
        : allHours.findIndex((hour) => heroDate !== undefined && hour.time.startsWith(heroDate))
      : allHours.findIndex((hour) => hour.time.startsWith(focusDate));

  return {
    place: name,
    timezone: data.timezone ?? place.timezone,
    units,
    current: current
      ? {
          time: current.time,
          conditions: weatherConditionLabel(current.weather_code),
          temperature: round(current.temperature_2m),
          feelsLike: round(current.apparent_temperature),
          humidity: round(current.relative_humidity_2m),
          wind: round(current.wind_speed_10m),
        }
      : undefined,
    focusDate,
    days,
    hours: start === -1 ? [] : allHours.slice(start, start + HOURS_REPORTED),
    provider: options.provider ?? 'open-meteo',
    partialToday: options.partialToday ?? false,
  };
}

function deg(value: number | null, units: Units): string {
  return value === null ? '–' : `${value}°${units === 'fahrenheit' ? 'F' : 'C'}`;
}

function percent(value: number | null): string | null {
  return value === null ? null : `${value}%`;
}

function speedUnit(units: Units): string {
  return units === 'fahrenheit' ? 'mph' : 'km/h';
}

function windText(day: WeatherDay, units: Units): string | null {
  if (day.windSpeedMax === null) return null;
  const speed = `${day.windSpeedMax} ${speedUnit(units)}`;
  return day.windDirection ? `${day.windDirection}, up to ${speed}` : `Up to ${speed}`;
}

function nowText(report: WeatherReport): string | null {
  const now = report.current;
  if (!now) return null;
  return [
    `${deg(now.temperature, report.units)}, ${now.conditions.toLowerCase()}`,
    now.feelsLike !== null && now.feelsLike !== now.temperature
      ? `feels like ${deg(now.feelsLike, report.units)}`
      : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');
}

function stripHours(report: WeatherReport, heroIsToday: boolean): WeatherHour[] {
  const first =
    heroIsToday && report.current
      ? 0
      : Math.max(
          0,
          report.hours.findIndex((hour) => localHour(hour.time) === STRIP_FIRST_HOUR),
        );
  const strip: WeatherHour[] = [];
  for (
    let i = first;
    i < report.hours.length && strip.length < STRIP_POINTS;
    i += STRIP_STEP_HOURS
  ) {
    const hour = report.hours[i];
    if (hour && hour.temperature !== null) strip.push(hour);
  }
  return strip;
}

const SOURCE_CREDIT: Readonly<Record<ForecastProviderId, string>> = {
  'open-meteo': 'Forecast from [Open-Meteo](https://open-meteo.com/en/license)',
  'met-norway':
    'Based on data from [MET Norway](https://www.met.no/en), summarized here under ' +
    '[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)',
};

/**
 * The provider's credit and licence link, which its terms require wherever its data is
 * shown, then when the figures were issued. The links are markdown; each renderer draws them.
 */
export function weatherSourceLine(
  report: Pick<WeatherReport, 'current'> & {
    timezone?: string | undefined;
    provider?: ForecastProviderId;
  },
): string {
  const credit = SOURCE_CREDIT[report.provider ?? 'open-meteo'];
  const updated = report.current ? localDateTime(report.current.time, report.timezone) : null;
  return updated ? `${credit}, updated ${updated}.` : `${credit}.`;
}

export interface WeatherCardOptions {
  /** The place's own name, such as "Chicago". */
  name: string;
  /** Its state, region or country, such as "Illinois". */
  region?: string;
  /** Other days to list under the asked day. */
  listDates: readonly string[];
}

export function weatherCardContent(
  report: WeatherReport,
  options: WeatherCardOptions,
): WeatherCardContent | null {
  const heroIndex = Math.max(
    0,
    report.days.findIndex((day) => day.date === report.focusDate),
  );
  const hero = report.days[heroIndex];
  if (!hero) return null;
  const { units } = report;
  const other = otherUnits(units);
  const heroIsToday = heroIndex === 0;
  const place = [options.name, options.region]
    .filter((part, i, all): part is string => Boolean(part) && all.indexOf(part) === i)
    .join(', ');
  const temperature = (value: number | null, otherValue: number | null) =>
    value === null
      ? null
      : otherValue === null
        ? { primary: deg(value, units) }
        : { primary: deg(value, units), secondary: deg(otherValue, other) };
  const splitRain = hero.daytimeRainChance !== null || hero.overnightRainChance !== null;

  return {
    title: `${options.name} weather for ${longDate(hero.date)}`,
    placeLine: `${place} · ${relativeDay(hero.date, heroIndex, report.partialToday)}`,
    conditions: hero.conditions,
    high: temperature(hero.high, hero.highOtherUnit),
    low: temperature(hero.low, hero.lowOtherUnit),
    now: heroIsToday ? nowText(report) : null,
    dayRain: percent(hero.daytimeRainChance),
    nightRain: percent(hero.overnightRainChance),
    rain: splitRain ? null : percent(hero.rainChance),
    wind: windText(hero, units),
    sunrise: hero.sunrise,
    sunset: hero.sunset,
    hours: stripHours(report, heroIsToday).map((hour) => ({
      time: hour.label,
      conditions: hour.conditions,
      temperature: deg(hour.temperature, units),
    })),
    days: report.days
      .filter((day) => day.date !== hero.date && options.listDates.includes(day.date))
      .map((day) => ({
        label: day.label,
        conditions: day.conditions,
        high: deg(day.high, units),
        low: deg(day.low, units),
        rainChance: percent(day.rainChance) ?? '–',
      })),
    source: weatherSourceLine(report),
  };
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

function listedDates(report: WeatherReport, focusDates: readonly string[]): string[] {
  const asked = report.days.filter((day) => focusDates.includes(day.date));
  return (asked.length > 0 ? asked : report.days).map((day) => day.date);
}

function modelReport(report: WeatherReport): string {
  return JSON.stringify(report, (key, value: unknown) => (key === 'label' ? undefined : value));
}

export type WeatherToolOutcome =
  | {
      ok: true;
      content: string;
      /** The same figures for a client that draws no card: no card trailer, source and time stated. */
      plainContent: string;
      card: InteractiveCard;
      report: WeatherReport;
    }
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
  const setup = resolveWeatherSetup(env);
  if (!setup) {
    return {
      ok: false,
      content:
        'Weather is not available on this deployment. Say plainly that you could not get a ' +
        'live forecast and do not give weather figures from memory.',
    };
  }
  const fetchImpl = context.fetchImpl ?? fetch;
  const now = context.now ?? (() => new Date());
  const geocodeSignal = requestSignal(context.signal);
  const { location } = input.data;
  const days = input.data.days ?? DEFAULT_DAYS;
  const focusDates = input.data.focus_dates ?? [];

  let place: GeocodeResult | null;
  try {
    place = await geocode(location, setup, geocodeSignal, env, fetchImpl);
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
    const answered = await forecast(place, days, units, setup, context.signal, fetchImpl, now);
    report = buildWeatherReport(place, answered.forecast, units, focusDates, {
      provider: answered.provider,
      partialToday: answered.partialFirstDay,
    });
  } catch {
    return {
      ok: false,
      content:
        'The weather service could not be reached. Say plainly that you could not get a live ' +
        'forecast and do not give weather figures from memory.',
    };
  }

  const content = weatherCardContent(report, {
    name: place.name,
    ...(place.admin1 || place.country ? { region: place.admin1 ?? place.country } : {}),
    listDates: listedDates(report, focusDates),
  });
  if (!content) {
    return {
      ok: false,
      content:
        'The weather service returned no forecast for that place. Say plainly that you could not ' +
        'get a live forecast and do not give weather figures from memory.',
    };
  }
  const body = weatherAnswerUiBody(content);
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: 'answer-ui.v1',
      createdAt: now().toISOString(),
      fallback: { headline: content.title, text: fallbackText(report) },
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
      modelReport(report) +
      '\n\nThe user can already see this forecast as a weather card: the asked day (today when ' +
      'none was asked) with its high and low, conditions, rain chance, wind and sunset, an ' +
      'hourly strip, and the other asked days (the coming days when no day was asked). Do not ' +
      'repeat the card as a table or list. Give the one or two facts that matter for the request, ' +
      'use these figures (not memory) for any plan, and finish any other part of the request.',
    plainContent:
      modelReport(report) +
      "\n\nThis user's app draws no weather card, so give the forecast in your answer: the " +
      'figures the request needs (conditions, high and low, rain chance, wind, and any other ' +
      `asked day). Say where it is from and when: "${content.source}" Use these figures (not ` +
      'memory) for any plan, and finish any other part of the request.',
    card,
    report,
  };
}
