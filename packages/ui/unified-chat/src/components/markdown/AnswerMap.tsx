import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Navigation } from 'lucide-react';
import {
  MAP_CONFIG_PATH,
  parseMapTileConfig,
  type MapTileConfig,
} from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';
import { useDocumentTheme } from '../artifact-components/chartTheme';
import type { MapStop } from './answerSurfaces';
import { isLocated, mapDays, routeLegs, type LocatedStop } from './mapDays';

const TILE_SIZE = 256;
/** What the frame is taken to measure until it has been laid out, and in a renderer with no layout. */
const DEFAULT_FRAME = { width: 640, height: 320 };
/** Every pin lands this far inside the frame, so a pin and its number are never cut at an edge. */
const FIT_MARGIN = 32;
const FIT_MAX_ZOOM = 15;
const SINGLE_STOP_ZOOM = 13;
const MAX_LATITUDE = 85.05112878;
const PIN_SIZE = 24;
/** The web map cards darken light tiles for a dark transcript the same way (LeafletMapCanvas). */
const DIMMED_TILE_FILTER =
  'invert(1) hue-rotate(180deg) saturate(0.22) sepia(0.16) brightness(1.04) contrast(0.88)';

function project(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
  const worldSize = TILE_SIZE * 2 ** zoom;
  const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude));
  const radians = (clamped * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * worldSize,
    y: ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * worldSize,
  };
}

interface FrameSize {
  width: number;
  height: number;
}

function fitZoom(
  stops: readonly LocatedStop[],
  minZoom: number,
  maxZoom: number,
  frame: FrameSize,
): number {
  const fitWidth = Math.max(1, frame.width - 2 * FIT_MARGIN);
  const fitHeight = Math.max(1, frame.height - 2 * FIT_MARGIN);
  const ceiling = Math.min(FIT_MAX_ZOOM, maxZoom);
  if (stops.length === 1) return Math.max(minZoom, Math.min(SINGLE_STOP_ZOOM, ceiling));
  for (let zoom = ceiling; zoom > minZoom; zoom -= 1) {
    const points = stops.map((stop) => project(stop.lat, stop.lon, zoom));
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    if (
      Math.max(...xs) - Math.min(...xs) <= fitWidth &&
      Math.max(...ys) - Math.min(...ys) <= fitHeight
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

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The frame's own size, so the tiles, the zoom and the pins all follow the column it sits in. */
function useFrameSize(ref: RefObject<HTMLElement | null>): FrameSize {
  const [size, setSize] = useState<FrameSize>(DEFAULT_FRAME);
  useBrowserLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!(width > 0) || !(height > 0)) return;
      const next = { width: Math.round(width), height: Math.round(height) };
      setSize((current) =>
        current.width === next.width && current.height === next.height ? current : next,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

const pinBase =
  'inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold tabular-nums';
const pinIdle = 'border-[var(--chat-bg)] bg-[var(--chat-text-primary)] text-[var(--chat-bg)]';
const pinActive =
  'border-[var(--chat-bg)] bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] ring-2 ring-[var(--chat-focus-ring)]';
const chipClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11';
const chipIdle =
  'border-[var(--chat-border-strong)] text-[var(--chat-text-primary)] hover:bg-[var(--chat-surface-hover)]';
const chipOn = 'border-transparent bg-[var(--chat-text-primary)] text-[var(--chat-bg)]';

function MapFrame({
  stops,
  allStops,
  config,
  dark,
  label,
  active,
  onHover,
  onSelect,
  onUnavailable,
}: {
  stops: readonly LocatedStop[];
  allStops: readonly MapStop[];
  config: MapTileConfig;
  dark: boolean;
  label: string;
  active: number | null;
  onHover: (index: number | null) => void;
  onSelect: (index: number) => void;
  onUnavailable: () => void;
}) {
  const [failedTiles, setFailedTiles] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);
  const frame = useFrameSize(frameRef);
  const template = dark ? config.darkTileUrlTemplate : config.tileUrlTemplate;
  const dim = dark && config.dimLightTiles;

  const view = useMemo(() => {
    const zoom = fitZoom(stops, config.minZoom, config.maxZoom, frame);
    const projected = stops.map((stop) => project(stop.lat, stop.lon, zoom));
    const xs = projected.map((point) => point.x);
    const ys = projected.map((point) => point.y);
    const centre = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
    const originX = centre.x - frame.width / 2;
    const originY = centre.y - frame.height / 2;
    const last = 2 ** zoom - 1;
    const tiles: Array<{ key: string; src: string; left: number; top: number }> = [];
    for (
      let ty = Math.floor(originY / TILE_SIZE);
      ty <= Math.floor((originY + frame.height) / TILE_SIZE);
      ty += 1
    ) {
      for (
        let tx = Math.floor(originX / TILE_SIZE);
        tx <= Math.floor((originX + frame.width) / TILE_SIZE);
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
    const pins = stops.map((stop, position) => {
      const point = projected[position]!;
      return {
        key: `${stop.name}-${position}`,
        index: allStops.indexOf(stop),
        left: point.x - originX,
        top: point.y - originY,
      };
    });
    return { tiles, pins };
  }, [allStops, config.maxZoom, config.minZoom, frame, stops, template]);

  useEffect(() => {
    if (view.tiles.length === 0 || failedTiles >= view.tiles.length) onUnavailable();
  }, [failedTiles, onUnavailable, view.tiles.length]);

  return (
    <div
      ref={frameRef}
      data-map-frame=""
      className="relative aspect-[5/3] max-h-[22.5rem] min-h-60 w-full overflow-hidden bg-[var(--chat-surface-hover)]"
    >
      <div role="img" aria-label={label} className="absolute inset-0">
        <div
          className="absolute inset-0"
          style={dim ? { filter: DIMMED_TILE_FILTER } : undefined}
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
      </div>
      <div aria-hidden="true" className="absolute inset-0">
        {view.pins.map((pin) => {
          const highlighted = active === pin.index;
          return (
            <button
              key={pin.key}
              type="button"
              tabIndex={-1}
              data-map-pin=""
              data-active={highlighted || undefined}
              className={`absolute cursor-pointer transition-transform ${pinBase} ${
                highlighted ? `z-[var(--z-control)] scale-125 ${pinActive}` : pinIdle
              }`}
              style={{ left: pin.left - PIN_SIZE / 2, top: pin.top - PIN_SIZE / 2 }}
              onMouseEnter={() => onHover(pin.index)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(pin.index)}
            >
              {pin.index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The places of a `map` fence. With a tile endpoint this deployment may use, they
 * are drawn as numbered pins on a map with the vendor's attribution, and each pin
 * and its row in the list light up together. Without one, while streaming, or when
 * the tiles do not load, the map is never drawn and never taken from a public
 * server: the places are listed, each with an Open in Maps link. A route through
 * the places opens in the user's maps app either way.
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
  const [dayPosition, setDayPosition] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const days = useMemo(() => (streaming ? null : mapDays(stops)), [stops, streaming]);
  const day = days && dayPosition !== null ? (days[dayPosition] ?? null) : null;
  const shown = useMemo(() => (day ? day.indexes : stops.map((_, index) => index)), [day, stops]);
  const located = useMemo(
    () => shown.map((index) => stops[index]!).filter(isLocated),
    [shown, stops],
  );
  const locatedKey = located.map((stop) => `${stop.lat},${stop.lon}`).join('|');
  const tileState = useMapTileConfig(!streaming && located.length > 0);
  const dark = useDocumentTheme() === 'dark';
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const onUnavailable = useCallback(() => setFailedKey(locatedKey), [locatedKey]);

  const drawn = tileState.status === 'ready' && failedKey !== locatedKey;
  const waiting = tileState.status === 'loading';
  const label = t('answerSurface.map', 'Map');
  const attribution =
    tileState.status === 'ready'
      ? dark
        ? tileState.config.darkAttribution
        : tileState.config.attribution
      : '';
  const active = hovered ?? selected;

  const { routes, routed } = useMemo(() => {
    const routed = new Set<MapStop>();
    if (streaming) return { routes: [], routed };
    const parts = days ? (day ? [day] : days) : [{ label: null, indexes: shown }];
    const routes = parts.flatMap((part) => {
      const legs = routeLegs(part.indexes.map((index) => stops[index]!).filter(isLocated));
      return legs.map((leg) => {
        for (const stop of leg.stops) routed.add(stop);
        const first = stops.indexOf(leg.stops[0]!) + 1;
        const last = stops.indexOf(leg.stops[leg.stops.length - 1]!) + 1;
        const detail = [
          part.label,
          legs.length > 1
            ? t('answerSurface.routeStops', 'stops {{from}} to {{to}}', { from: first, to: last })
            : null,
        ].filter((piece): piece is string => piece !== null);
        return {
          url: leg.url,
          key: `${part.label ?? ''}-${first}`,
          label:
            detail.length === 0
              ? t('answerSurface.openRoute', 'Open route')
              : t('answerSurface.openRouteFor', 'Open route, {{part}}', {
                  part: detail.join(', '),
                }),
        };
      });
    });
    return { routes, routed };
  }, [day, days, shown, stops, streaming, t]);

  const chooseDay = (position: number | null) => {
    setDayPosition(position);
    setSelected(null);
    setHovered(null);
  };
  const toggleSelected = (index: number) =>
    setSelected((current) => (current === index ? null : index));

  return (
    <section className={className} data-answer-surface="map" aria-label={label}>
      {days || routes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-3">
          {days ? (
            <div
              role="group"
              aria-label={t('answerSurface.mapDays', 'Days')}
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                data-map-day=""
                aria-pressed={dayPosition === null}
                className={`${chipClass} ${dayPosition === null ? chipOn : chipIdle}`}
                onClick={() => chooseDay(null)}
              >
                {t('answerSurface.mapAllDays', 'All days')}
              </button>
              {days.map((entry, position) => (
                <button
                  key={entry.label}
                  type="button"
                  data-map-day=""
                  aria-pressed={dayPosition === position}
                  className={`${chipClass} ${dayPosition === position ? chipOn : chipIdle}`}
                  onClick={() => chooseDay(position)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          ) : null}
          {routes.map((route) => (
            <a
              key={route.key}
              href={route.url}
              target="_blank"
              rel="noopener noreferrer"
              data-map-route=""
              className={`${chipClass} ${chipIdle}`}
            >
              <Navigation className="size-4 shrink-0" aria-hidden="true" />
              {route.label}
              <span className="sr-only">
                {' '}
                {t('answerSurface.opensInNewTab', '(opens in a new tab)')}
              </span>
            </a>
          ))}
        </div>
      ) : null}
      {drawn && tileState.status === 'ready' ? (
        <MapFrame
          key={locatedKey}
          stops={located}
          allStops={stops}
          config={tileState.config}
          dark={dark}
          label={t('answerSurface.mapImage', 'Map of the listed places')}
          active={active}
          onHover={setHovered}
          onSelect={toggleSelected}
          onUnavailable={onUnavailable}
        />
      ) : waiting ? (
        <div
          data-map-loading=""
          className="aspect-[5/3] max-h-[22.5rem] min-h-60 w-full bg-[var(--chat-surface-hover)]"
        />
      ) : null}
      <ol className="flex flex-col gap-1 px-2 py-3">
        {shown.map((index) => {
          const stop = stops[index]!;
          const onMap = drawn && isLocated(stop);
          const highlighted = onMap && active === index;
          return (
            <li
              key={`${stop.name}-${index}`}
              value={index + 1}
              data-map-stop=""
              data-active={highlighted || undefined}
              className={`flex gap-2 rounded-[var(--chat-radius-md)] px-2 py-1 ${
                highlighted ? 'bg-[var(--chat-surface-hover)]' : ''
              }`}
              onMouseEnter={onMap ? () => setHovered(index) : undefined}
              onMouseLeave={onMap ? () => setHovered(null) : undefined}
            >
              {drawn ? (
                onMap ? (
                  <button
                    type="button"
                    data-map-stop-pin=""
                    aria-pressed={selected === index}
                    aria-label={t(
                      'answerSurface.highlightStop',
                      'Show stop {{number}}, {{name}}, on the map',
                      {
                        number: index + 1,
                        name: stop.name,
                      },
                    )}
                    className={`relative mt-px cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:before:absolute pointer-coarse:before:-inset-2.5 ${pinBase} ${
                      highlighted ? pinActive : pinIdle
                    }`}
                    onFocus={() => setHovered(index)}
                    onBlur={() => setHovered(null)}
                    onClick={() => toggleSelected(index)}
                  >
                    {index + 1}
                  </button>
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-px inline-flex size-6 shrink-0 items-center justify-center text-sm tabular-nums text-[var(--chat-text-secondary)]"
                  >
                    {index + 1}
                  </span>
                )
              ) : null}
              <div className="min-w-0 flex-1 pt-px">
                {drawn ? null : (
                  <span className="tabular-nums text-[var(--chat-text-secondary)]">
                    {index + 1}.{' '}
                  </span>
                )}
                <span className="font-medium">{stop.name}</span>
                {stop.note ? (
                  <span className="text-[var(--chat-text-secondary)]">: {stop.note}</span>
                ) : null}
                {!(onMap && routed.has(stop)) && !waiting && !streaming ? (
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
              </div>
            </li>
          );
        })}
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
