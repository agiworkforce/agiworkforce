import 'server-only';

import tzLookup from '@photostructure/tz-lookup';

import { logger } from '@/lib/logger';
import { sharedKeyValueStore } from '@/lib/server/shared-key-value-store';
import { outboundUserAgent } from '@/lib/services/map-geocoding-service';
import type { KeyValueStore } from '@agiworkforce/key-value';

/**
 * MET Norway's locationforecast, free for commercial use under CC BY 4.0 on these terms
 * (https://developer.yr.no/doc/TermsOfService/, read 2026-11-28): an identifying
 * User-Agent, coordinates cut to four decimals, no repeat of a request before its Expires
 * time, If-Modified-Since afterwards, and a stop on 429. The credit and licence link are
 * written by the weather card's source line.
 */
const MET_FORECAST_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
const COORDINATE_DECIMALS = 4;
const FALLBACK_FRESH_MS = 10 * 60_000;
/** The entry outlives its Expires time so an If-Modified-Since request has something to match. */
const RETAIN_PAST_EXPIRY_MS = 6 * 60 * 60_000;
/** Stale figures are served rather than none, but never older than this. */
const MAX_STALE_MS = 3 * 60 * 60_000;
const BACKOFF_MS = 5 * 60_000;
const CACHE_PREFIX = 'weather:met:';
const BACKOFF_KEY = `${CACHE_PREFIX}backoff`;
const DEPRECATED_STATUS = 203;

export type MetUnits = 'celsius' | 'fahrenheit';

/** One forecast time, reduced to what the card reads. Temperatures are Celsius, wind is m/s. */
export interface MetPoint {
  /** UTC instant. */
  t: string;
  temp: number;
  feels?: number;
  humidity?: number;
  wind?: number;
  windDir?: number;
  /** Symbol for the hour that starts here, present while the series is hourly. */
  symbol1?: string;
  /** Symbol for the six hours that start here. */
  symbol6?: string;
  max6?: number;
  min6?: number;
}

interface MetCacheEntry {
  points: MetPoint[];
  /** The provider's own time for these figures. */
  updatedAt: string;
  lastModified: string | null;
  expiresAtMs: number;
  fetchedAtMs: number;
}

interface MetTimeseriesWire {
  time?: unknown;
  data?: {
    instant?: { details?: Record<string, unknown> };
    next_1_hours?: { summary?: { symbol_code?: unknown } };
    next_6_hours?: {
      summary?: { symbol_code?: unknown };
      details?: Record<string, unknown>;
    };
  };
}

const PROCESS_CACHE_MAX_ENTRIES = 500;
const processCache = new Map<string, MetCacheEntry>();

function rememberInProcess(key: string, entry: MetCacheEntry): void {
  processCache.delete(key);
  processCache.set(key, entry);
  if (processCache.size > PROCESS_CACHE_MAX_ENTRIES) {
    const oldest = processCache.keys().next().value;
    if (oldest !== undefined) processCache.delete(oldest);
  }
}
let processBackoffUntilMs = 0;

async function isBackingOff(store: KeyValueStore | null, now: number): Promise<boolean> {
  if (processBackoffUntilMs > now) return true;
  if (!store) return false;
  const until = await store.get<number>(BACKOFF_KEY).catch(() => null);
  return typeof until === 'number' && until > now;
}

async function startBackoff(store: KeyValueStore | null, now: number): Promise<void> {
  processBackoffUntilMs = now + BACKOFF_MS;
  if (store) {
    await store
      .set(BACKOFF_KEY, now + BACKOFF_MS, { ttlMilliseconds: BACKOFF_MS })
      .catch(() => false);
  }
}

/** Test seam: forget what this process remembers. */
export function resetMetForecastProcessState(): void {
  processCache.clear();
  processBackoffUntilMs = 0;
}

export interface MetForecastDeps {
  fetchImpl?: typeof fetch;
  now?: () => number;
  store?: KeyValueStore | null;
  signal?: AbortSignal;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sym(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function truncateCoordinate(value: number): number {
  const factor = 10 ** COORDINATE_DECIMALS;
  return Math.trunc(value * factor) / factor;
}

export function reduceMetTimeseries(wire: unknown): MetPoint[] {
  const series = (wire as { properties?: { timeseries?: unknown } } | null)?.properties?.timeseries;
  if (!Array.isArray(series)) return [];
  const points: MetPoint[] = [];
  for (const entry of series as MetTimeseriesWire[]) {
    const t = typeof entry.time === 'string' ? entry.time : undefined;
    const details = entry.data?.instant?.details;
    const temp = num(details?.['air_temperature']);
    if (!t || !details || temp === undefined || Number.isNaN(Date.parse(t))) continue;
    const feels = num(details['apparent_air_temperature']);
    const humidity = num(details['relative_humidity']);
    const wind = num(details['wind_speed']);
    const windDir = num(details['wind_from_direction']);
    const symbol1 = sym(entry.data?.next_1_hours?.summary?.symbol_code);
    const symbol6 = sym(entry.data?.next_6_hours?.summary?.symbol_code);
    const max6 = num(entry.data?.next_6_hours?.details?.['air_temperature_max']);
    const min6 = num(entry.data?.next_6_hours?.details?.['air_temperature_min']);
    points.push({
      t,
      temp,
      ...(feels !== undefined ? { feels } : {}),
      ...(humidity !== undefined ? { humidity } : {}),
      ...(wind !== undefined ? { wind } : {}),
      ...(windDir !== undefined ? { windDir } : {}),
      ...(symbol1 ? { symbol1 } : {}),
      ...(symbol6 ? { symbol6 } : {}),
      ...(max6 !== undefined ? { max6 } : {}),
      ...(min6 !== undefined ? { min6 } : {}),
    });
  }
  return points;
}

function cacheKey(lat: number, lon: number): string {
  return `${CACHE_PREFIX}${lat.toFixed(COORDINATE_DECIMALS)},${lon.toFixed(COORDINATE_DECIMALS)}`;
}

async function readEntry(store: KeyValueStore | null, key: string): Promise<MetCacheEntry | null> {
  if (!store) return processCache.get(key) ?? null;
  try {
    return await store.get<MetCacheEntry>(key);
  } catch (error) {
    logger.warn({ error }, '[weather] the forecast cache could not be read');
    return processCache.get(key) ?? null;
  }
}

async function writeEntry(
  store: KeyValueStore | null,
  key: string,
  entry: MetCacheEntry,
  now: number,
): Promise<void> {
  const ttlMilliseconds = Math.max(entry.expiresAtMs - now, 0) + RETAIN_PAST_EXPIRY_MS;
  if (!store) {
    rememberInProcess(key, entry);
    return;
  }
  try {
    await store.set(key, entry, { ttlMilliseconds });
  } catch (error) {
    logger.warn({ error }, '[weather] the forecast cache could not be written');
    rememberInProcess(key, entry);
  }
}

function expiryFrom(response: Response, now: number): number {
  const parsed = Date.parse(response.headers.get('expires') ?? '');
  return Number.isFinite(parsed) && parsed > now ? parsed : now + FALLBACK_FRESH_MS;
}

export interface MetSeries {
  points: MetPoint[];
  updatedAt: string;
  /** Where the figures came from: the provider just now, or an earlier answer served again. */
  stale: boolean;
}

/**
 * The reduced forecast series for a point. Served from the shared cache until the provider's
 * Expires time, then revalidated with If-Modified-Since. When the provider is throttling or
 * down, an answer under three hours old is served again rather than none.
 */
export async function loadMetSeries(
  latitude: number,
  longitude: number,
  deps: MetForecastDeps = {},
): Promise<MetSeries> {
  const now = (deps.now ?? Date.now)();
  const lat = truncateCoordinate(latitude);
  const lon = truncateCoordinate(longitude);
  const key = cacheKey(lat, lon);
  const store = deps.store === undefined ? sharedKeyValueStore(process.env.NODE_ENV) : deps.store;
  const cached = await readEntry(store, key);

  if (cached && now < cached.expiresAtMs) {
    return { points: cached.points, updatedAt: cached.updatedAt, stale: false };
  }

  const serveStale = (reason: string): MetSeries => {
    if (cached && now - cached.fetchedAtMs < MAX_STALE_MS) {
      logger.warn({ reason }, '[weather] serving the last MET Norway forecast again');
      return { points: cached.points, updatedAt: cached.updatedAt, stale: true };
    }
    throw new Error(`weather provider unavailable: ${reason}`);
  };

  if (await isBackingOff(store, now)) return serveStale('provider asked to slow down');

  const url = new URL(MET_FORECAST_URL);
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));
  const headers: Record<string, string> = {
    'User-Agent': outboundUserAgent(),
    Accept: 'application/json',
  };
  if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;

  let response: Response;
  try {
    response = await (deps.fetchImpl ?? fetch)(url, {
      headers,
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
  } catch (error) {
    if (deps.signal?.aborted) throw error;
    return serveStale('request failed');
  }

  if (response.status === DEPRECATED_STATUS) {
    logger.warn('[weather] MET Norway marks this forecast version as deprecated');
  }

  if (response.status === 304 && cached) {
    const renewed = { ...cached, expiresAtMs: expiryFrom(response, now), fetchedAtMs: now };
    await writeEntry(store, key, renewed, now);
    return { points: renewed.points, updatedAt: renewed.updatedAt, stale: false };
  }

  if (response.status === 429 || response.status === 403) {
    // Throttling is a breach signal in MET's terms: stop asking, for every place, for a while.
    await startBackoff(store, now);
    logger.error({ status: response.status }, '[weather] MET Norway refused the request');
    return serveStale(`provider answered ${response.status}`);
  }
  if (!response.ok) return serveStale(`provider answered ${response.status}`);

  const wire: unknown = await response.json();
  const points = reduceMetTimeseries(wire);
  if (points.length === 0) return serveStale('provider returned no forecast');
  const updatedAt = (wire as { properties?: { meta?: { updated_at?: unknown } } }).properties?.meta
    ?.updated_at;
  const entry: MetCacheEntry = {
    points,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : new Date(now).toISOString(),
    lastModified: response.headers.get('last-modified'),
    expiresAtMs: expiryFrom(response, now),
    fetchedAtMs: now,
  };
  await writeEntry(store, key, entry, now);
  return { points: entry.points, updatedAt: entry.updatedAt, stale: false };
}

const WMO_BY_SYMBOL: Readonly<Record<string, number>> = {
  clearsky: 0,
  fair: 1,
  partlycloudy: 2,
  cloudy: 3,
  fog: 45,
  lightrain: 61,
  rain: 63,
  heavyrain: 65,
  lightrainshowers: 80,
  rainshowers: 81,
  heavyrainshowers: 82,
  lightsleet: 68,
  sleet: 68,
  heavysleet: 68,
  lightsleetshowers: 68,
  sleetshowers: 68,
  heavysleetshowers: 68,
  lightsnow: 71,
  snow: 73,
  heavysnow: 75,
  lightsnowshowers: 85,
  snowshowers: 85,
  heavysnowshowers: 86,
};

/** The WMO code the cards read, for a MET symbol such as "lightrain_day" or "rainandthunder". */
export function wmoCodeForMetSymbol(symbol: string | undefined): number | undefined {
  if (!symbol) return undefined;
  const base = symbol.replace(/_(?:day|night|polartwilight)$/u, '');
  if (base.endsWith('andthunder')) return 95;
  return WMO_BY_SYMBOL[base];
}

/** Worst-weather-last order, so a tie between two symbols reads as the milder one. */
function severity(code: number | undefined): number {
  if (code === undefined) return -1;
  if (code >= 95) return 6;
  if (code >= 71) return 5;
  if (code >= 61) return 4;
  if (code >= 51) return 3;
  if (code === 45) return 2;
  return code;
}

interface LocalParts {
  date: string;
  hour: number;
  iso: string;
}

function localParts(instantMs: number, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '00';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return { date, hour: Number(get('hour')), iso: `${date}T${get('hour')}:${get('minute')}` };
}

function convertTemperature(celsius: number, units: MetUnits): number {
  return units === 'fahrenheit' ? (celsius * 9) / 5 + 32 : celsius;
}

function convertWind(metersPerSecond: number, units: MetUnits): number {
  return units === 'fahrenheit' ? metersPerSecond * 2.236936 : metersPerSecond * 3.6;
}

export interface MetForecastShape {
  timezone: string;
  /** Local time at which the first forecast day's figures begin. */
  firstDayStartsAt: string | undefined;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    weather_code: Array<number | null>;
  };
  daily: {
    time: string[];
    weather_code: Array<number | null>;
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    wind_speed_10m_max: Array<number | null>;
    wind_direction_10m_dominant: Array<number | null>;
  };
}

const DAYTIME_FIRST_HOUR = 6;
const DAYTIME_END_HOUR = 21;

/**
 * Local-time forecast days from the reduced series, in the shape the weather card reads.
 * MET Norway sends UTC times and no sunrise, sunset or rain chance, so the day grouping uses
 * the place's own zone and those figures are left out, not estimated. The figures start at the
 * current hour, so the first day's high and low cover the rest of that day.
 */
export function buildMetForecast(
  points: readonly MetPoint[],
  place: { latitude: number; longitude: number },
  days: number,
  units: MetUnits,
  nowMs: number,
): MetForecastShape | null {
  if (points.length === 0) return null;
  const timeZone = tzLookup(place.latitude, place.longitude);
  const local = points.map((point) => ({
    point,
    ms: Date.parse(point.t),
    ...localParts(Date.parse(point.t), timeZone),
  }));

  let current = local[0];
  for (const entry of local) {
    if (entry.ms <= nowMs) current = entry;
  }
  if (!current) return null;

  const firstDate = localParts(current.ms, timeZone).date;
  const wanted: string[] = [];
  for (const entry of local) {
    if (entry.date >= firstDate && !wanted.includes(entry.date)) wanted.push(entry.date);
  }
  const dates = wanted.slice(0, days);

  const hourly = local.filter(
    (entry) => entry.point.symbol1 !== undefined && entry.ms >= current.ms,
  );

  const daily = dates.map((date) => {
    const entries = local.filter((entry) => entry.date === date && entry.ms >= current.ms);
    const temps = entries.flatMap(({ point }) => [
      point.temp,
      ...(point.max6 !== undefined ? [point.max6] : []),
      ...(point.min6 !== undefined ? [point.min6] : []),
    ]);
    const votes = new Map<number, number>();
    for (const entry of entries) {
      if (entry.hour < DAYTIME_FIRST_HOUR || entry.hour >= DAYTIME_END_HOUR) continue;
      const hourlySymbol = entry.point.symbol1;
      const code = wmoCodeForMetSymbol(hourlySymbol ?? entry.point.symbol6);
      if (code === undefined) continue;
      votes.set(code, (votes.get(code) ?? 0) + (hourlySymbol ? 1 : 6));
    }
    const code =
      [...votes.entries()].sort((a, b) => b[1] - a[1] || severity(a[0]) - severity(b[0]))[0]?.[0] ??
      wmoCodeForMetSymbol(entries[0]?.point.symbol1 ?? entries[0]?.point.symbol6);
    const windiest = entries
      .filter(({ point }) => point.wind !== undefined)
      .sort((a, b) => (b.point.wind ?? 0) - (a.point.wind ?? 0))[0];
    return {
      date,
      code: code ?? null,
      max: convertTemperature(Math.max(...temps), units),
      min: convertTemperature(Math.min(...temps), units),
      wind: windiest?.point.wind !== undefined ? convertWind(windiest.point.wind, units) : null,
      windDir: windiest?.point.windDir ?? null,
    };
  });
  if (daily.length === 0) return null;

  const firstDayIsWhole = current.hour === 0;
  return {
    timezone: timeZone,
    firstDayStartsAt: firstDayIsWhole ? undefined : current.iso,
    current: {
      time: current.iso,
      temperature_2m: convertTemperature(current.point.temp, units),
      ...(current.point.feels !== undefined
        ? { apparent_temperature: convertTemperature(current.point.feels, units) }
        : {}),
      ...(current.point.humidity !== undefined
        ? { relative_humidity_2m: current.point.humidity }
        : {}),
      ...(wmoCodeForMetSymbol(current.point.symbol1 ?? current.point.symbol6) !== undefined
        ? { weather_code: wmoCodeForMetSymbol(current.point.symbol1 ?? current.point.symbol6)! }
        : {}),
      ...(current.point.wind !== undefined
        ? { wind_speed_10m: convertWind(current.point.wind, units) }
        : {}),
    },
    hourly: {
      time: hourly.map((entry) => entry.iso),
      temperature_2m: hourly.map((entry) => convertTemperature(entry.point.temp, units)),
      weather_code: hourly.map((entry) => wmoCodeForMetSymbol(entry.point.symbol1) ?? null),
    },
    daily: {
      time: daily.map((day) => day.date),
      weather_code: daily.map((day) => day.code),
      temperature_2m_max: daily.map((day) => day.max),
      temperature_2m_min: daily.map((day) => day.min),
      wind_speed_10m_max: daily.map((day) => day.wind),
      wind_direction_10m_dominant: daily.map((day) => day.windDir),
    },
  };
}
