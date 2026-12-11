import 'server-only';

import {
  MAP_SEARCH_MAX_PLACES,
  MAP_SEARCH_MAX_ZOOM,
  MAP_SEARCH_MIN_ZOOM,
  MAP_SEARCH_UNRESOLVED_STOP_MAX_LENGTH,
  type MapSearchPlace,
  type MapSearchView,
} from '@agiworkforce/types';
import { isProductionRuntime, type EnvironmentSource } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { SITE_URL } from '@/lib/seo/site';

export const MAP_GEOCODER_URL_ENV = 'AGI_MAP_GEOCODER_URL';

/**
 * The public Nominatim server is the development default only: its usage policy
 * caps the whole app at one request a second and forbids relying on it, so a
 * production deployment names its own Nominatim-compatible /search endpoint and,
 * with none, resolves no places.
 */
const DEVELOPMENT_GEOCODER_URL = 'https://nominatim.openstreetmap.org/search';
const GEOCODE_TIMEOUT_MS = 4_000;

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

const PUBLIC_NOMINATIM_HOST = /(^|\.)nominatim\.openstreetmap\.org$/iu;

/**
 * The search endpoint to geocode with, or null when this deployment has none it
 * may use: a production deployment without a valid AGI_MAP_GEOCODER_URL, or one
 * that names the public Nominatim server, which no production app may rely on.
 */
export function geocoderEndpoint(env: EnvironmentSource = process.env): string | null {
  const production = isProductionRuntime(env);
  const fallback = production ? null : DEVELOPMENT_GEOCODER_URL;
  const configured = env[MAP_GEOCODER_URL_ENV]?.trim();
  if (!configured) return fallback;
  try {
    const url = new URL(configured);
    if (production && PUBLIC_NOMINATIM_HOST.test(url.hostname)) {
      logger.error(
        { env: MAP_GEOCODER_URL_ENV },
        '[maps] the public Nominatim server may not serve a production app',
      );
      return null;
    }
    if (url.protocol === 'https:' && !url.username && !url.password) return url.toString();
  } catch {
    // Reported below with the other unusable values.
  }
  logger.error({ env: MAP_GEOCODER_URL_ENV }, '[maps] the geocoder must be an https url');
  return fallback;
}

/** The identifying User-Agent that OpenStreetMap and MET Norway both require of an app. */
export function outboundUserAgent(): string {
  const contact = process.env['AGI_MAP_GEOCODER_CONTACT']?.trim();
  return `AGIWorkforce/1.0 (${contact && contact.length <= 120 ? contact : SITE_URL})`;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  address?: { state?: string; country?: string; country_code?: string };
  importance?: number;
  category?: string;
  class?: string;
  type?: string;
  boundingbox?: [string, string, string, string];
}

const PLACE_CATEGORIES = new Set(['place', 'boundary']);
const STREET_CATEGORIES = new Set(['highway']);

function candidateRank(result: NominatimResult): number {
  const category = result.category ?? result.class ?? '';
  if (STREET_CATEGORIES.has(category)) return 0;
  if (PLACE_CATEGORIES.has(category)) return 2;
  return 1;
}

function humanKind(type: string): string {
  if (type === 'administrative') return 'Locality';
  const spaced = type.replace(/[_-]+/g, ' ').trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : type;
}

function pickBestResult(results: NominatimResult[]): NominatimResult | undefined {
  return [...results].sort((a, b) => {
    const rank = candidateRank(b) - candidateRank(a);
    if (rank !== 0) return rank;
    return (b.importance ?? 0) - (a.importance ?? 0);
  })[0];
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isUsableResult(value: unknown): value is NominatimResult {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<NominatimResult>;
  return (
    typeof candidate.display_name === 'string' &&
    candidate.display_name.length > 0 &&
    finiteNumber(candidate.lat) !== null &&
    finiteNumber(candidate.lon) !== null
  );
}

/** Great-circle distance in kilometres. */
function distanceKm(a: MapSearchPlace, b: MapSearchPlace): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Two places named in one request are almost always in one place. Beyond this
 * radius a second match is far likelier to be a same-name somewhere else than a
 * genuine destination - the audit found "Millennium Park" beside the Art
 * Institute of Chicago resolving to Rundu, Namibia, with a route offered.
 */
const SAME_CONTEXT_RADIUS_KM = 400;
/** A named road trip can cross a state. Two-stop lookups stay on the tighter radius. */
const ROUTE_RADIUS_KM = 1_600;

async function geocodeOne(
  endpoint: string,
  query: string,
  signal: AbortSignal,
  near?: MapSearchPlace,
): Promise<MapSearchPlace | null> {
  const url = new URL(endpoint);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '5');
  url.searchParams.set('addressdetails', '0');
  if (near) {
    // Bias, not restrict: a genuine long-distance pair still resolves, it just
    // has to outrank a local match to do so.
    const pad = 2.5;
    url.searchParams.set(
      'viewbox',
      [near.longitude - pad, near.latitude + pad, near.longitude + pad, near.latitude - pad].join(
        ',',
      ),
    );
  }

  const response = await fetch(url, {
    signal,
    headers: { 'User-Agent': outboundUserAgent(), Accept: 'application/json' },
    next: { revalidate: 86_400 },
  });
  if (!response.ok) return null;

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) return null;
  const first = pickBestResult(payload.filter(isUsableResult));
  if (!first) return null;

  const latitude = finiteNumber(first.lat);
  const longitude = finiteNumber(first.lon);
  if (latitude === null || longitude === null) return null;
  if (Math.abs(latitude) > 85.05112878 || Math.abs(longitude) > 180) return null;

  return {
    label: first.display_name.slice(0, 160),
    latitude,
    longitude,
    ...(first.type ? { kind: humanKind(first.type) } : {}),
  };
}

function cleanStop(part: string): string {
  const colon = part.lastIndexOf(':');
  const sliced = (colon >= 0 ? part.slice(colon + 1) : part).trim();
  return sliced.replace(/^(?:a|the)\s+/iu, '').trim();
}

/**
 * One map query can name a whole trip. "Chicago to Indianapolis to Cincinnati"
 * and "Chicago, Indianapolis, and Cincinnati" are three stops, not one place
 * called the whole sentence. A single "City, Region" is left whole.
 */
export function splitRouteQuery(query: string): string[] | null {
  const trimmed = query.trim();
  const directed = trimmed.split(/\s+(?:to|->|→)\s+/iu);
  if (directed.length >= 2) {
    const stops = directed
      .flatMap((part) => part.split(/\s+(?:via|through|thru|until)\s+/iu))
      .map(cleanStop)
      .filter((part) => part.length >= 2);
    return stops.length >= 2 ? stops : null;
  }
  if (/,/.test(trimmed) && /\band\b/iu.test(trimmed)) {
    const stops = trimmed
      .split(/\s*,\s*|\s+\band\b\s+/iu)
      .map(cleanStop)
      .filter((part) => part.length >= 2);
    return stops.length >= 2 ? stops : null;
  }
  return null;
}

function mercatorY(latitude: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const radians = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2;
}

export function fitZoom(places: MapSearchPlace[], tilesAcross: number, tilesDown: number): number {
  if (places.length < 2) return 11;

  const xs = places.map((place) => (place.longitude + 180) / 360);
  const ys = places.map((place) => mercatorY(place.latitude));
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const usableX = tilesAcross * 0.8;
  const usableY = tilesDown * 0.8;

  let zoom = MAP_SEARCH_MIN_ZOOM;
  for (let candidate = MAP_SEARCH_MAX_ZOOM; candidate >= MAP_SEARCH_MIN_ZOOM; candidate--) {
    const tiles = 2 ** candidate;
    if (spanX * tiles <= usableX && spanY * tiles <= usableY) {
      zoom = candidate;
      break;
    }
  }
  return zoom;
}

export interface ResolvedMapView {
  view: MapSearchView;
  places: MapSearchPlace[];
  unresolvedStops: string[];
}

/**
 * Null when the places cannot be resolved, whether the geocoder is missing, down
 * or found nothing; the caller then ships a link-only card.
 */
export async function resolveMapView(
  query: string,
  grid: { tilesAcross: number; tilesDown: number },
): Promise<ResolvedMapView | null> {
  const endpoint = geocoderEndpoint();
  if (!endpoint) {
    logger.warn(
      { env: MAP_GEOCODER_URL_ENV },
      'No geocoder is configured for this deployment; shipping link-only card',
    );
    return null;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS);
  try {
    const route = splitRouteQuery(query);
    const targets = route ?? [query];
    const radiusKm = targets.length >= 3 ? ROUTE_RADIUS_KM : SAME_CONTEXT_RADIUS_KM;
    const resolved: MapSearchPlace[] = [];
    const unresolvedStops: string[] = [];

    // The first place establishes the geography; later ones are searched near
    // it and then checked against it, so a same-name match on another continent
    // is marked unconfirmed rather than silently accepted.
    let anchor: MapSearchPlace | undefined;
    for (const target of targets.slice(0, MAP_SEARCH_MAX_PLACES)) {
      const place = await geocodeOne(endpoint, target, controller.signal, anchor);
      if (!place) {
        unresolvedStops.push(target.slice(0, MAP_SEARCH_UNRESOLVED_STOP_MAX_LENGTH));
        continue;
      }
      if (!anchor) {
        anchor = place;
        resolved.push({ ...place, confident: true });
        continue;
      }
      const plausible = distanceKm(anchor, place) <= radiusKm;
      if (!plausible) {
        logger.warn(
          { target, anchor: anchor.label, candidate: place.label },
          'Map place resolved far from the rest of the request; marking it unconfirmed',
        );
      }
      resolved.push({ ...place, confident: plausible });
    }
    if (resolved.length === 0) return null;

    const zoom = fitZoom(resolved, grid.tilesAcross, grid.tilesDown);
    const latitude = resolved.reduce((sum, place) => sum + place.latitude, 0) / resolved.length;
    const longitude = resolved.reduce((sum, place) => sum + place.longitude, 0) / resolved.length;

    return {
      view: { latitude, longitude, zoom, attribution: OSM_ATTRIBUTION },
      places: resolved,
      unresolvedStops,
    };
  } catch (error) {
    logger.warn({ error }, 'Map card geocoding failed; shipping link-only card');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export interface GeocodedPlaceName {
  /** The place's own name, such as "Chicago". */
  name: string;
  /** Its state or country, such as "Illinois". */
  region?: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
}

/**
 * One place name to coordinates for tools that need only a point, such as the
 * forecast. Null when this deployment has no geocoder it may use, or no match.
 */
export async function geocodePlaceName(
  query: string,
  signal: AbortSignal,
  env: EnvironmentSource = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<GeocodedPlaceName | null> {
  const endpoint = geocoderEndpoint(env);
  if (!endpoint) return null;
  const url = new URL(endpoint);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '5');
  url.searchParams.set('addressdetails', '1');
  const response = await fetchImpl(url, {
    signal,
    headers: { 'User-Agent': outboundUserAgent(), Accept: 'application/json' },
    next: { revalidate: 86_400 },
  });
  if (!response.ok) throw new Error(`geocoder returned ${response.status}`);
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) return null;
  const first = pickBestResult(payload.filter(isUsableResult));
  if (!first) return null;
  const latitude = finiteNumber(first.lat);
  const longitude = finiteNumber(first.lon);
  if (latitude === null || longitude === null) return null;
  if (Math.abs(latitude) > 85.05112878 || Math.abs(longitude) > 180) return null;
  const region = first.address?.state ?? first.address?.country;
  const countryCode = first.address?.country_code?.toUpperCase();
  return {
    name: first.name?.trim() || first.display_name.split(',')[0]!.trim(),
    ...(region ? { region } : {}),
    ...(countryCode ? { countryCode } : {}),
    latitude,
    longitude,
  };
}
