import 'server-only';

import type { EnvironmentSource } from '@/lib/config/runtime-environment';
import { geocoderEndpoint } from '@/lib/services/map-geocoding-service';

export type ForecastProviderId = 'open-meteo' | 'met-norway';

export const OPEN_METEO_API_KEY_ENV = 'OPEN_METEO_API_KEY';
export const OPEN_METEO_URL_ENV = 'AGI_OPEN_METEO_URL';
export const OPEN_METEO_GEOCODING_URL_ENV = 'AGI_OPEN_METEO_GEOCODING_URL';

export interface OpenMeteoEndpoints {
  forecast: string;
  /** Null when this Open-Meteo deployment has no geocoding service of its own. */
  geocode: string | null;
  apiKey?: string;
}

export type WeatherGeocoder =
  { kind: 'open-meteo'; url: string; apiKey?: string } | { kind: 'map' };

export interface WeatherSetup {
  /** Providers in the order they are tried. MET Norway is always last. */
  forecastChain: readonly ForecastProviderId[];
  openMeteo: OpenMeteoEndpoints | null;
  geocoder: WeatherGeocoder;
}

function httpsOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Open-Meteo's hosted free endpoints are for non-commercial use, so this app never calls
 * them. Open-Meteo is used only through a commercial key (its customer endpoints) or a
 * deployment of its own (AGI_OPEN_METEO_URL). MET Norway, which is free for commercial use
 * with credit, is the forecast every deployment has; it has no geocoder, so a place name
 * resolves through a commercial or own Open-Meteo geocoder or the maps geocoder.
 *
 * Null when the tool cannot run on this deployment: it is off by AGI_WEATHER_TOOL=0, or no
 * geocoder this deployment may use exists. There is no switch that forces it on.
 */
export function resolveWeatherSetup(env: EnvironmentSource = process.env): WeatherSetup | null {
  if (env['AGI_WEATHER_TOOL'] === '0') return null;

  const apiKey = env[OPEN_METEO_API_KEY_ENV]?.trim() || undefined;
  const ownOrigin = httpsOrigin(env[OPEN_METEO_URL_ENV]);
  const ownGeocodingOrigin = httpsOrigin(env[OPEN_METEO_GEOCODING_URL_ENV]);

  const openMeteo: OpenMeteoEndpoints | null = apiKey
    ? {
        forecast: 'https://customer-api.open-meteo.com/v1/forecast',
        geocode: 'https://customer-geocoding-api.open-meteo.com/v1/search',
        apiKey,
      }
    : ownOrigin
      ? {
          forecast: `${ownOrigin}/v1/forecast`,
          geocode: ownGeocodingOrigin ? `${ownGeocodingOrigin}/v1/search` : null,
        }
      : null;

  const geocoder: WeatherGeocoder | null = openMeteo?.geocode
    ? {
        kind: 'open-meteo',
        url: openMeteo.geocode,
        ...(openMeteo.apiKey ? { apiKey: openMeteo.apiKey } : {}),
      }
    : geocoderEndpoint(env) !== null
      ? { kind: 'map' }
      : null;
  if (!geocoder) return null;

  return {
    forecastChain: openMeteo ? ['open-meteo', 'met-norway'] : ['met-norway'],
    openMeteo,
    geocoder,
  };
}

/** Whether the weather tool is offered on this deployment. */
export function weatherToolEnabled(env: EnvironmentSource = process.env): boolean {
  return resolveWeatherSetup(env) !== null;
}
