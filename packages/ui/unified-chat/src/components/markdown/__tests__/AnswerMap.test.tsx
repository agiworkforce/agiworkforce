import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapStop } from '../answerSurfaces';
import { AnswerMap, resetAnswerMapTileConfig } from '../AnswerMap';

const CONFIG = {
  tileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}',
  attribution: 'Tiles by Example Maps',
  darkTileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}?style=dark',
  darkAttribution: 'Night tiles by Example Maps',
  dimLightTiles: false,
  minZoom: 2,
  maxZoom: 19,
};

const CHICAGO: MapStop = { name: 'Chicago', note: 'Start', lat: 41.88, lon: -87.63 };
const INDIANAPOLIS: MapStop = { name: 'Indianapolis', note: '', lat: 39.77, lon: -86.16 };
const NAMED: MapStop = { name: 'Springfield', note: 'Maybe', lat: null, lon: null };

function stubConfig(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response.clone();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderMap(stops: MapStop[], streaming = false) {
  return render(<AnswerMap stops={stops} streaming={streaming} className="panel" />);
}

beforeEach(() => {
  resetAnswerMapTileConfig();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('the map fence', () => {
  it('draws pins on tiles from the deployment tile endpoint, with its attribution', async () => {
    const fetchMock = stubConfig(Response.json(CONFIG));
    const { container } = renderMap([CHICAGO, INDIANAPOLIS, NAMED]);

    await waitFor(() => expect(container.querySelector('[data-map-frame]')).not.toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toEqual(['/api/maps/config', { credentials: 'same-origin' }]);

    const tiles = [...container.querySelectorAll('[data-map-tile]')];
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile.getAttribute('src')).toMatch(/^\/api\/maps\/tile\/\d+\/\d+\/\d+$/);
    }
    expect(container.innerHTML).not.toContain('openstreetmap.org');
    expect([...container.querySelectorAll('[data-map-pin]')].map((pin) => pin.textContent)).toEqual(
      ['1', '2'],
    );
    expect(container.querySelector('[data-map-attribution]')?.textContent).toBe(
      'Tiles by Example Maps',
    );
    const links = [...container.querySelectorAll<HTMLAnchorElement>('[data-map-link]')];
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Open Springfield in Maps',
    ]);
    expect(container.textContent).toContain('Springfield');
  });

  it('holds a placeholder from the first paint, and shows no links until it knows', async () => {
    stubConfig(Response.json(CONFIG));
    const { container } = renderMap([CHICAGO]);

    expect(container.querySelector('[data-map-loading]')).not.toBeNull();
    expect(container.querySelector('[data-map-link]')).toBeNull();
    await waitFor(() => expect(container.querySelector('[data-map-frame]')).not.toBeNull());
    expect(container.querySelector('[data-map-loading]')).toBeNull();
  });

  it('keeps a long attribution whole and wrapping, never clipped or truncated', async () => {
    const long =
      'Map data from OpenStreetMap contributors, tiles by Example Maps (terms apply), imagery licensed to the deployment';
    stubConfig(Response.json({ ...CONFIG, attribution: long }));
    const { container } = renderMap([CHICAGO]);

    await waitFor(() => expect(container.querySelector('[data-map-attribution]')).not.toBeNull());
    const credit = container.querySelector('[data-map-attribution]')!;
    expect(credit.textContent).toBe(long);
    expect(credit.className).toContain('wrap-anywhere');
    expect(credit.className).not.toMatch(/truncate|whitespace-nowrap|overflow-hidden|line-clamp/);
    expect(credit.closest('[data-map-frame]')).toBeNull();
  });

  it('uses the dark endpoint and its attribution in a dark transcript', async () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    stubConfig(Response.json(CONFIG));
    const { container } = renderMap([CHICAGO]);

    await waitFor(() => expect(container.querySelector('[data-map-tile]')).not.toBeNull());
    expect(container.querySelector('[data-map-tile]')?.getAttribute('src')).toContain('style=dark');
    expect(container.querySelector('[data-map-attribution]')?.textContent).toBe(
      'Night tiles by Example Maps',
    );
  });

  it.each([
    ['answers 503 because no tile server may be used', () => Response.json({}, { status: 503 })],
    ['answers something that is not a tile config', () => Response.json({ tileUrlTemplate: 1 })],
    ['cannot be reached', () => new Error('offline')],
  ])(
    'lists the places with Open in Maps links when the config request %s',
    async (_label, make) => {
      stubConfig(make());
      const { container } = renderMap([CHICAGO, INDIANAPOLIS]);

      await waitFor(() => expect(container.querySelectorAll('[data-map-link]')).toHaveLength(2));
      expect(container.querySelector('[data-map-frame]')).toBeNull();
      expect(container.querySelector('[data-map-tile]')).toBeNull();
      const [first] = [...container.querySelectorAll<HTMLAnchorElement>('[data-map-link]')];
      const url = new URL(first!.href);
      expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
      expect(url.searchParams.get('query')).toBe('Chicago');
      expect(first!.target).toBe('_blank');
      expect(first!.rel).toBe('noopener noreferrer');
      expect(first!.textContent).toBe('Open in Maps');
      expect(first!.getAttribute('aria-label')).toBe('Open Chicago in Maps');
      expect(container.innerHTML).not.toContain('openstreetmap.org');
    },
  );

  it('falls back to the list when none of the tiles load', async () => {
    stubConfig(Response.json(CONFIG));
    const { container } = renderMap([CHICAGO, INDIANAPOLIS]);

    await waitFor(() => expect(container.querySelector('[data-map-tile]')).not.toBeNull());
    for (const tile of [...container.querySelectorAll('[data-map-tile]')]) fireEvent.error(tile);

    await waitFor(() => expect(container.querySelectorAll('[data-map-link]')).toHaveLength(2));
    expect(container.querySelector('[data-map-frame]')).toBeNull();
    expect(container.querySelector('[data-map-attribution]')).toBeNull();
  });

  it('asks nobody while the answer is still streaming', () => {
    const fetchMock = stubConfig(Response.json(CONFIG));
    const { container } = renderMap([CHICAGO, INDIANAPOLIS], true);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector('[data-map-frame]')).toBeNull();
    expect(container.querySelector('[data-map-link]')).toBeNull();
    expect(container.textContent).toContain('Chicago');
  });

  it('does not ask for tiles when no stop has coordinates, and still links the names', () => {
    const fetchMock = stubConfig(Response.json(CONFIG));
    renderMap([NAMED]);

    expect(fetchMock).not.toHaveBeenCalled();
    const link = within(screen.getByLabelText('Map')).getByRole('link');
    expect(new URL((link as HTMLAnchorElement).href).searchParams.get('query')).toBe('Springfield');
  });
});
