import { useEffect, useMemo, useState } from 'react';
import {
  MAP_CONFIG_PATH,
  parseMapTileConfig,
  type MapTileConfig,
} from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';
import { useDocumentTheme } from '../artifact-components/chartTheme';
import type { MapStop } from './answerSurfaces';

const TILE_SIZE = 256;
const FRAME_HEIGHT = 192;
/** Wider than any chat column, so the frame can crop the sides and keep the centre. */
const CANVAS_WIDTH = 768;
/** Every pin lands inside this box around the centre, which a narrow column still shows. */
const FIT_WIDTH = 240;
const FIT_HEIGHT = 120;
const FIT_MAX_ZOOM = 15;
const SINGLE_STOP_ZOOM = 13;
const MAX_LATITUDE = 85.05112878;
const PIN_SIZE = 24;
/** The web map cards darken light tiles for a dark transcript the same way (LeafletMapCanvas). */
const DIMMED_TILE_FILTER =
  'invert(1) hue-rotate(180deg) saturate(0.22) sepia(0.16) brightness(1.04) contrast(0.88)';

type LocatedStop = MapStop & { lat: number; lon: number };

function isLocated(stop: MapStop): stop is LocatedStop {
  return stop.lat !== null && stop.lon !== null;
}

function project(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
  const worldSize = TILE_SIZE * 2 ** zoom;
  const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
  const radians = (clamped * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * worldSize,
    y: ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * worldSize,
  };
}

function fitZoom(stops: readonly LocatedStop[], minZoom: number, maxZoom: number): number {
  const ceiling = Math.min(FIT_MAX_ZOOM, maxZoom);
  if (stops.length === 1) return Math.max(minZoom, Math.min(SINGLE_STOP_ZOOM, ceiling));
  for (let zoom = ceiling; zoom > minZoom; zoom -= 1) {
    const points = stops.map((stop) => project(stop.lat, stop.lon, zoom));
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    if (
      Math.max(...xs) - Math.min(...xs) <= FIT_WIDTH &&
      Math.max(...ys) - Math.min(...ys) <= FIT_HEIGHT
    ) {
      return zoom;
    }
  }
  return minZoom;
}

function tileUrl(template: string, zoom: number, x: number, y: number): string {
  return template.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y));
}

function mapsSearchUrl(name: string): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', name);
  return url.toString();
}

let pendingConfig: Promise<MapTileConfig | null> | null = null;

/**
 * One request per page for the deployment's tile endpoint, shared by every map
 * fence. It answers 503 on a deployment with no tile server it may use, and a
 * failure is not remembered, so a later map asks again.
 */
function loadMapTileConfig(): Promise<MapTileConfig | null> {
  if (pendingConfig) return pendingConfig;
  const request =
    typeof fetch === 'function'
      ? fetch(MAP_CONFIG_PATH, { credentials: 'same-origin' })
      : Promise.reject(new Error('fetch is not available'));
  pendingConfig = request
    .then((response) => (response.ok ? response.json() : null))
    .then((value: unknown) => {
      const config = parseMapTileConfig(value);
      if (!config) pendingConfig = null;
      return config;
    })
    .catch(() => {
      pendingConfig = null;
      return null;
    });
  return pendingConfig;
}

export function resetAnswerMapTileConfig(): void {
  pendingConfig = null;
}

type TileState =
  { status: 'idle' | 'loading' | 'unavailable' } | { status: 'ready'; config: MapTileConfig };

function useMapTileConfig(enabled: boolean): TileState {
  const [state, setState] = useState<TileState>({ status: 'idle' });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    void loadMapTileConfig().then((config) => {
      if (active) setState(config ? { status: 'ready', config } : { status: 'unavailable' });
    });
    return () => {
      active = false;
    };
  }, [enabled]);
  if (!enabled) return { status: 'idle' };
  // Before the first effect has run, a map that will be asked for is already loading.
  return state.status === 'idle' ? { status: 'loading' } : state;
}

function MapFrame({
  stops,
  allStops,
  config,
  dark,
  label,
  onUnavailable,
}: {
  stops: readonly LocatedStop[];
  allStops: readonly MapStop[];
  config: MapTileConfig;
  dark: boolean;
  label: string;
  onUnavailable: () => void;
}) {
  const [failedTiles, setFailedTiles] = useState(0);
  const template = dark ? config.darkTileUrlTemplate : config.tileUrlTemplate;
  const dim = dark && config.dimLightTiles;

  const view = useMemo(() => {
    const zoom = fitZoom(stops, config.minZoom, config.maxZoom);
    const projected = stops.map((stop) => project(stop.lat, stop.lon, zoom));
    const xs = projected.map((point) => point.x);
    const ys = projected.map((point) => point.y);
    const centre = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
    const originX = centre.x - CANVAS_WIDTH / 2;
    const originY = centre.y - FRAME_HEIGHT / 2;
    const last = 2 ** zoom - 1;
    const tiles: Array<{ key: string; src: string; left: number; top: number }> = [];
    for (
      let ty = Math.floor(originY / TILE_SIZE);
      ty <= Math.floor((originY + FRAME_HEIGHT) / TILE_SIZE);
      ty += 1
    ) {
      for (
        let tx = Math.floor(originX / TILE_SIZE);
        tx <= Math.floor((originX + CANVAS_WIDTH) / TILE_SIZE);
        tx += 1
      ) {
        if (tx < 0 || ty < 0 || tx > last || ty > last) continue;
        tiles.push({
          key: `${zoom}/${tx}/${ty}`,
          src: tileUrl(template, zoom, tx, ty),
          left: tx * TILE_SIZE - originX,
          top: ty * TILE_SIZE - originY,
        });
      }
    }
    const pins = stops.map((stop, index) => {
      const point = projected[index]!;
      return {
        key: `${stop.name}-${index}`,
        number: allStops.indexOf(stop) + 1,
        left: point.x - originX,
        top: point.y - originY,
      };
    });
    return { tiles, pins };
  }, [allStops, config.maxZoom, config.minZoom, stops, template]);

  useEffect(() => {
    if (view.tiles.length === 0 || failedTiles >= view.tiles.length) onUnavailable();
  }, [failedTiles, onUnavailable, view.tiles.length]);

  const canvasStyle = {
    width: CANVAS_WIDTH,
    height: FRAME_HEIGHT,
    transform: 'translate(-50%, -50%)',
  } as const;

  return (
    <div
      role="img"
      aria-label={label}
      data-map-frame=""
      className="relative w-full overflow-hidden bg-[var(--chat-surface-hover)]"
      style={{ height: FRAME_HEIGHT }}
    >
      <div
        className="absolute left-1/2 top-1/2"
        style={{ ...canvasStyle, ...(dim ? { filter: DIMMED_TILE_FILTER } : {}) }}
        data-tiles-dimmed={dim ? 'true' : undefined}
      >
        {view.tiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            width={TILE_SIZE}
            height={TILE_SIZE}
            draggable={false}
            data-map-tile=""
            className="absolute max-w-none select-none"
            style={{ left: tile.left, top: tile.top }}
            onError={() => setFailedTiles((count) => count + 1)}
          />
        ))}
      </div>
      <div className="absolute left-1/2 top-1/2" style={canvasStyle} aria-hidden="true">
        {view.pins.map((pin) => (
          <span
            key={pin.key}
            data-map-pin=""
            className="absolute inline-flex items-center justify-center rounded-full border-2 border-[var(--chat-bg)] bg-[var(--chat-text-primary)] text-sm font-semibold tabular-nums text-[var(--chat-bg)]"
            style={{
              width: PIN_SIZE,
              height: PIN_SIZE,
              left: pin.left - PIN_SIZE / 2,
              top: pin.top - PIN_SIZE / 2,
            }}
          >
            {pin.number}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The places of a `map` fence. With a tile endpoint this deployment may use, they
 * are drawn as pins on a small map with the vendor's attribution. Without one,
 * while streaming, or when the tiles do not load, the map is never drawn and
 * never taken from a public server: the places are listed, each with an Open in
 * Maps link.
 */
export function AnswerMap({
  stops,
  streaming,
  className,
}: {
  stops: readonly MapStop[];
  streaming: boolean;
  className: string;
}) {
  const { t } = useUiTranslation('chat');
  const located = useMemo(() => stops.filter(isLocated), [stops]);
  const locatedKey = located.map((stop) => `${stop.lat},${stop.lon}`).join('|');
  const tileState = useMapTileConfig(!streaming && located.length > 0);
  const dark = useDocumentTheme() === 'dark';
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const drawn = tileState.status === 'ready' && failedKey !== locatedKey;
  const waiting = tileState.status === 'loading';
  const label = t('answerSurface.map', 'Map');
  const attribution =
    tileState.status === 'ready'
      ? dark
        ? tileState.config.darkAttribution
        : tileState.config.attribution
      : '';

  return (
    <section className={className} data-answer-surface="map" aria-label={label}>
      {drawn && tileState.status === 'ready' ? (
        <MapFrame
          key={locatedKey}
          stops={located}
          allStops={stops}
          config={tileState.config}
          dark={dark}
          label={t('answerSurface.mapImage', 'Map of the listed places')}
          onUnavailable={() => setFailedKey(locatedKey)}
        />
      ) : waiting ? (
        <div
          data-map-loading=""
          className="w-full bg-[var(--chat-surface-hover)]"
          style={{ height: FRAME_HEIGHT }}
        />
      ) : null}
      <ol className="flex flex-col gap-2 px-4 py-3">
        {stops.map((stop, index) => (
          <li key={`${stop.name}-${index}`}>
            {drawn ? (
              <span className="tabular-nums text-[var(--chat-text-secondary)]">{index + 1}. </span>
            ) : null}
            <span className="font-medium">{stop.name}</span>
            {stop.note ? (
              <span className="text-[var(--chat-text-secondary)]">: {stop.note}</span>
            ) : null}
            {!drawn && !waiting && !streaming ? (
              <>
                {' '}
                <a
                  href={mapsSearchUrl(stop.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-map-link=""
                  aria-label={t('answerSurface.openStopInMaps', 'Open {{name}} in Maps', {
                    name: stop.name,
                  })}
                  className="text-[var(--chat-text-secondary)] underline underline-offset-2"
                >
                  {t('answerSurface.openInMaps', 'Open in Maps')}
                </a>
              </>
            ) : null}
          </li>
        ))}
      </ol>
      {drawn && attribution ? (
        <p
          data-map-attribution=""
          className="min-w-0 wrap-anywhere px-4 pb-3 text-sm text-[var(--chat-text-secondary)]"
        >
          {attribution}
        </p>
      ) : null}
    </section>
  );
}
