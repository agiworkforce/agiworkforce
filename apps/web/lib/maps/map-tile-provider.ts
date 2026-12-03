import 'server-only';

import { isProductionRuntime, type EnvironmentSource } from '@/lib/config/runtime-environment';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export const MAP_TILE_URL_TEMPLATE_ENV = 'AGI_MAP_TILE_URL_TEMPLATE';
export const MAP_TILE_ATTRIBUTION_ENV = 'AGI_MAP_TILE_ATTRIBUTION';
export const MAP_TILE_MAX_ZOOM_ENV = 'AGI_MAP_TILE_MAX_ZOOM';
export const MAP_TILE_DARK_URL_TEMPLATE_ENV = 'AGI_MAP_TILE_DARK_URL_TEMPLATE';
export const MAP_TILE_DARK_ATTRIBUTION_ENV = 'AGI_MAP_TILE_DARK_ATTRIBUTION';

/**
 * The public OpenStreetMap tiles are the development default only: their usage
 * policy forbids a production app, so a production deployment points these at a
 * tile endpoint it may use, and with none configured draws no map at all.
 * Nothing in the client knows which endpoint it got.
 */
const DEVELOPMENT_TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEVELOPMENT_TILE_ATTRIBUTION = 'Map data from OpenStreetMap contributors';
const DEVELOPMENT_TILE_MAX_ZOOM = 19;

export const MAP_TILE_MIN_ZOOM = 2;
export const MAP_TILE_ZOOM_CEILING = 22;
export const MAP_TILE_ATTRIBUTION_MAX_LENGTH = 200;

const TEMPLATE_SLOTS = ['{z}', '{x}', '{y}'] as const;

export const MAP_TILE_STYLES = ['light', 'dark'] as const;
export type MapTileStyle = (typeof MAP_TILE_STYLES)[number];

export function parseMapTileStyle(raw: string | null): MapTileStyle {
  return raw === 'dark' ? 'dark' : 'light';
}

export interface MapTileProvider {
  urlTemplate: string;
  attribution: string;
  maxZoom: number;
  /**
   * A dark transcript with a bright basemap reads as a bug, and no tile vendor
   * serves both looks from one URL, so the dark style is its own endpoint.
   * Unset, it is the light endpoint and `dimLightTiles` tells the client to
   * darken what it draws instead, which is the only option a deployment
   * without a dark basemap has.
   */
  darkUrlTemplate: string;
  darkAttribution: string;
  dimLightTiles: boolean;
}

/** Raised when a production deployment has no tile endpoint it may use. */
export function mapTilesUnavailableError() {
  return createError.capabilityUnavailable('Maps are not available on this deployment.');
}

const PUBLIC_OSM_TILE_HOST = /(^|\.)tile\.openstreetmap\.org$/iu;

function isPublicOsmTileServer(template: string): boolean {
  try {
    return PUBLIC_OSM_TILE_HOST.test(new URL(template.replace(/\{[zxy]\}/gu, '0')).hostname);
  } catch {
    return false;
  }
}

function configuredString(env: EnvironmentSource, name: string): string | undefined {
  const raw = env[name];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : undefined;
}

function isUsableTemplate(template: string): boolean {
  if (!TEMPLATE_SLOTS.every((slot) => template.includes(slot))) return false;
  try {
    return new URL(template.replace(/\{[zxy]\}/gu, '0')).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The endpoint named by `name`, or `fallback` when it is unset or unusable. A
 * production deployment gets no fallback and no public OSM server: null.
 */
function resolveTemplate(
  env: EnvironmentSource,
  name: string,
  fallback: string | null,
  production: boolean,
): string | null {
  const configured = configuredString(env, name);
  if (configured === undefined) return fallback;
  if (!isUsableTemplate(configured)) {
    logger.error(
      { env: name },
      '[maps] tile template must be an https url containing {z}, {x} and {y}',
    );
    return fallback;
  }
  if (production && isPublicOsmTileServer(configured)) {
    logger.error(
      { env: name },
      '[maps] the public OpenStreetMap tile server may not serve a production app',
    );
    return null;
  }
  return configured;
}

function resolveMaxZoom(env: EnvironmentSource): number {
  const configured = configuredString(env, MAP_TILE_MAX_ZOOM_ENV);
  if (configured === undefined) return DEVELOPMENT_TILE_MAX_ZOOM;
  const parsed = Number.parseInt(configured, 10);
  if (!Number.isInteger(parsed) || parsed < MAP_TILE_MIN_ZOOM || parsed > MAP_TILE_ZOOM_CEILING) {
    logger.error(
      { env: MAP_TILE_MAX_ZOOM_ENV, value: configured },
      '[maps] tile max zoom out of range; using the default',
    );
    return DEVELOPMENT_TILE_MAX_ZOOM;
  }
  return parsed;
}

function resolveAttribution(env: EnvironmentSource, name: string, fallback: string): string {
  return (configuredString(env, name) ?? fallback).slice(0, MAP_TILE_ATTRIBUTION_MAX_LENGTH);
}

/**
 * The tile endpoint this deployment may draw maps from, or null when it has none:
 * a production deployment without a usable AGI_MAP_TILE_URL_TEMPLATE. Callers
 * show the places as a list then. Outside production, unset means the public
 * OpenStreetMap tiles, for development and tests.
 */
export function resolveMapTileProvider(
  env: EnvironmentSource = process.env,
): MapTileProvider | null {
  const production = isProductionRuntime(env);
  const lightTemplate = resolveTemplate(
    env,
    MAP_TILE_URL_TEMPLATE_ENV,
    production ? null : DEVELOPMENT_TILE_URL_TEMPLATE,
    production,
  );
  if (lightTemplate === null) return null;
  const lightAttribution = resolveAttribution(
    env,
    MAP_TILE_ATTRIBUTION_ENV,
    DEVELOPMENT_TILE_ATTRIBUTION,
  );
  const darkTemplate =
    resolveTemplate(env, MAP_TILE_DARK_URL_TEMPLATE_ENV, lightTemplate, production) ??
    lightTemplate;

  return {
    urlTemplate: lightTemplate,
    attribution: lightAttribution,
    darkUrlTemplate: darkTemplate,
    darkAttribution: resolveAttribution(env, MAP_TILE_DARK_ATTRIBUTION_ENV, lightAttribution),
    dimLightTiles: darkTemplate === lightTemplate,
    maxZoom: resolveMaxZoom(env),
  };
}

/**
 * For the tile and config routes, which run inside the API error boundary: a
 * deployment with no usable endpoint answers 503 with a plain message, and the
 * client then lists the places instead of drawing a map.
 */
export function mapTileProvider(env: EnvironmentSource = process.env): MapTileProvider {
  const provider = resolveMapTileProvider(env);
  if (!provider) throw mapTilesUnavailableError();
  return provider;
}

export function upstreamTileUrl(
  provider: MapTileProvider,
  zoom: number,
  tileX: number,
  tileY: number,
  style: MapTileStyle = 'light',
): string {
  return (style === 'dark' ? provider.darkUrlTemplate : provider.urlTemplate)
    .replace('{z}', String(zoom))
    .replace('{x}', String(tileX))
    .replace('{y}', String(tileY));
}
