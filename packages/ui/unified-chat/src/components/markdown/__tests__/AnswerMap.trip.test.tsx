import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapStop } from '../answerSurfaces';
import { AnswerMap, resetAnswerMapTileConfig } from '../AnswerMap';

const CONFIG = {
  tileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}',
  attribution: 'Map data from OpenStreetMap contributors',
  darkTileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}?style=dark',
  darkAttribution: 'Map data from OpenStreetMap contributors',
  dimLightTiles: false,
  minZoom: 2,
  maxZoom: 19,
};

const TRIP: MapStop[] = [
  { name: 'Belém Tower', note: 'Day 1, 9:30. Riverside tower', lat: 38.6916, lon: -9.216 },
  { name: 'Jerónimos Monastery', note: 'Day 1, 11:00. Cloister', lat: 38.6979, lon: -9.2068 },
  { name: 'Sé de Lisboa', note: 'Day 2, 10:15. Cathedral', lat: 38.7099, lon: -9.133 },
  { name: 'Alfama Lookout', note: 'Day 2, 13:30. Viewpoint', lat: 38.7139, lon: -9.1294 },
  { name: 'Secret Bakery', note: 'Day 2, 16:00. Name only', lat: null, lon: null },
];

function stubConfig() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(CONFIG)),
  );
}

async function renderTrip(stops: MapStop[] = TRIP, streaming = false) {
  const view = render(<AnswerMap stops={stops} streaming={streaming} className="panel" />);
  if (!streaming) {
    await waitFor(() => expect(view.container.querySelector('[data-map-frame]')).not.toBeNull());
  }
  return view;
}

const pinNumbers = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-map-pin]')].map((pin) => pin.textContent);
const rowNumbers = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-map-stop]')].map((row) =>
    (row as HTMLLIElement).getAttribute('value'),
  );

beforeEach(() => {
  resetAnswerMapTileConfig();
  stubConfig();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a trip on the map', () => {
  it('numbers the pins as the list is numbered', async () => {
    const { container } = await renderTrip();

    expect(pinNumbers(container)).toEqual(['1', '2', '3', '4']);
    expect(rowNumbers(container)).toEqual(['1', '2', '3', '4', '5']);
    const badges = [...container.querySelectorAll('[data-map-stop-pin]')].map(
      (badge) => badge.textContent,
    );
    expect(badges).toEqual(['1', '2', '3', '4']);
  });

  it('lights a pin and its row together, from either side', async () => {
    const { container } = await renderTrip();
    const pins = () => [...container.querySelectorAll<HTMLElement>('[data-map-pin]')];
    const rows = () => [...container.querySelectorAll<HTMLElement>('[data-map-stop]')];

    fireEvent.mouseEnter(rows()[1]!);
    expect(pins()[1]!.dataset['active']).toBe('true');
    expect(rows()[1]!.dataset['active']).toBe('true');
    fireEvent.mouseLeave(rows()[1]!);
    expect(pins().some((pin) => pin.dataset['active'])).toBe(false);

    fireEvent.mouseEnter(pins()[2]!);
    expect(rows()[2]!.dataset['active']).toBe('true');
    fireEvent.mouseLeave(pins()[2]!);
    expect(rows().some((row) => row.dataset['active'])).toBe(false);

    fireEvent.click(pins()[0]!);
    expect(rows()[0]!.dataset['active']).toBe('true');
    expect(pins()[0]!.dataset['active']).toBe('true');
    fireEvent.click(pins()[0]!);
    expect(rows()[0]!.dataset['active']).toBeUndefined();
  });

  it('gives a keyboard or screen reader user the same highlight through a named toggle per stop', async () => {
    const { container } = await renderTrip();
    const stop = screen.getByRole('button', {
      name: 'Show stop 2, Jerónimos Monastery, on the map',
    });

    expect(stop.getAttribute('aria-pressed')).toBe('false');
    fireEvent.focus(stop);
    expect(container.querySelectorAll('[data-map-pin]')[1]?.getAttribute('data-active')).toBe(
      'true',
    );
    fireEvent.blur(stop);
    expect(container.querySelector('[data-map-pin][data-active]')).toBeNull();

    fireEvent.click(stop);
    expect(stop.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-map-pin][data-active]')?.textContent).toBe('2');
    for (const pin of container.querySelectorAll('[data-map-pin]')) {
      expect(pin.getAttribute('tabindex')).toBe('-1');
      expect(pin.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(pin.closest('[role="img"]')).toBeNull();
    }
    expect(screen.getByRole('img', { name: 'Map of the listed places' })).toBeTruthy();
  });

  it('tells the days apart with a button each, and shows only that day on the map and in the list', async () => {
    const { container } = await renderTrip();
    const days = within(screen.getByRole('group', { name: 'Days' }));

    expect(days.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'All days',
      'Day 1',
      'Day 2',
    ]);
    expect(days.getByRole('button', { name: 'All days' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(days.getByRole('button', { name: 'Day 2' }));
    expect(days.getByRole('button', { name: 'Day 2' }).getAttribute('aria-pressed')).toBe('true');
    expect(rowNumbers(container)).toEqual(['3', '4', '5']);
    expect(pinNumbers(container)).toEqual(['3', '4']);
    expect(container.textContent).toContain('Sé de Lisboa');
    expect(container.textContent).not.toContain('Belém Tower');
  });

  it('opens each day as a route in the maps app, through its own stops in order', async () => {
    await renderTrip();

    const routes = screen.getAllByRole('link', { name: /^Open route, Day \d/ });
    expect(routes.map((route) => route.textContent?.trim())).toEqual([
      'Open route, Day 1 (opens in a new tab)',
      'Open route, Day 2 (opens in a new tab)',
    ]);
    const [first, second] = routes.map((route) => new URL((route as HTMLAnchorElement).href));
    expect(first!.origin + first!.pathname).toBe('https://www.google.com/maps/dir/');
    expect(first!.searchParams.get('origin')).toBe('38.6916,-9.216');
    expect(first!.searchParams.get('destination')).toBe('38.6979,-9.2068');
    expect(first!.searchParams.get('waypoints')).toBeNull();
    expect(second!.searchParams.get('origin')).toBe('38.7099,-9.133');
    expect(second!.searchParams.get('destination')).toBe('38.7139,-9.1294');
    for (const route of routes as HTMLAnchorElement[]) {
      expect(route.target).toBe('_blank');
      expect(route.rel).toBe('noopener noreferrer');
    }

    fireEvent.click(screen.getByRole('button', { name: 'Day 1' }));
    expect(screen.getAllByRole('link', { name: /^Open route/ })).toHaveLength(1);
  });

  it('opens a plan that is not split into days as one route, and names a stop with no place as a link', async () => {
    const stops: MapStop[] = [
      { name: 'Chicago', note: 'Start', lat: 41.88, lon: -87.63 },
      { name: 'Joliet', note: 'Lunch', lat: 41.52, lon: -88.08 },
      { name: 'Indianapolis', note: 'End', lat: 39.77, lon: -86.16 },
      { name: 'Springfield', note: 'Maybe', lat: null, lon: null },
    ];
    await renderTrip(stops);

    expect(screen.queryByRole('group', { name: 'Days' })).toBeNull();
    const route = screen.getByRole('link', { name: /^Open route/ }) as HTMLAnchorElement;
    expect(route.textContent).toContain('Open route');
    const url = new URL(route.href);
    expect(url.searchParams.get('waypoints')).toBe('41.52,-88.08');
    expect(url.searchParams.get('destination')).toBe('39.77,-86.16');
    expect(screen.getAllByRole('link', { name: 'Open Springfield in Maps' })).toHaveLength(1);
  });

  it('opens a lone place in the maps app, since there is no route to go through it', async () => {
    const { container } = await renderTrip([
      { name: 'Time Out Market', note: 'Dinner', lat: 38.7066, lon: -9.1456 },
    ]);

    expect(screen.queryByRole('link', { name: /^Open route/ })).toBeNull();
    expect(container.querySelectorAll('[data-map-link]')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Open Time Out Market in Maps' })).toBeTruthy();
  });

  it('still opens the route when the map itself cannot be drawn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({}, { status: 503 })),
    );
    const view = render(<AnswerMap stops={TRIP} streaming={false} className="panel" />);

    await waitFor(() => expect(view.container.querySelectorAll('[data-map-link]')).toHaveLength(5));
    expect(view.container.querySelector('[data-map-frame]')).toBeNull();
    expect(screen.getAllByRole('link', { name: /^Open route/ })).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Days' })).toBeTruthy();
  });

  it('shows no tabs, routes or toggles while the answer is still being written', async () => {
    const { container } = await renderTrip(TRIP, true);

    expect(screen.queryByRole('group', { name: 'Days' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Open route/ })).toBeNull();
    expect(container.querySelector('[data-map-stop-pin]')).toBeNull();
    expect(container.textContent).toContain('Belém Tower');
  });

  it('keeps the attribution under the map', async () => {
    const { container } = await renderTrip();

    expect(container.querySelector('[data-map-attribution]')?.textContent).toBe(
      'Map data from OpenStreetMap contributors',
    );
  });
});

describe('a trip on a phone', () => {
  const NARROW = { width: 358, height: 240 };

  it('sizes the tiles, the zoom and the pins to the column, with every pin inside the frame', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      ...NARROW,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: NARROW.width,
      bottom: NARROW.height,
      toJSON: () => ({}),
    });
    const { container } = await renderTrip();

    const frame = container.querySelector<HTMLElement>('[data-map-frame]')!;
    expect(frame.className).toContain('w-full');
    expect(frame.className).toContain('min-h-60');
    const tiles = [...container.querySelectorAll<HTMLElement>('[data-map-tile]')];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThanOrEqual(6);
    for (const tile of tiles) {
      expect(Number.parseFloat(tile.style.left) + 256).toBeGreaterThan(0);
      expect(Number.parseFloat(tile.style.left)).toBeLessThan(NARROW.width);
    }
    for (const pin of container.querySelectorAll<HTMLElement>('[data-map-pin]')) {
      const left = Number.parseFloat(pin.style.left) + 12;
      const top = Number.parseFloat(pin.style.top) + 12;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(NARROW.width);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThanOrEqual(NARROW.height);
    }
  });

  it('wraps the day buttons and routes, and keeps every control a touch target', async () => {
    const { container } = await renderTrip();

    const toolbar = screen.getByRole('group', { name: 'Days' }).parentElement!;
    expect(toolbar.className).toContain('flex-wrap');
    const controls = [
      ...within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button'),
      ...(screen.getAllByRole('link', { name: /^Open route/ }) as HTMLElement[]),
    ];
    for (const control of controls) {
      expect(control.className).toContain('pointer-coarse:min-h-11');
    }
    for (const badge of container.querySelectorAll('[data-map-stop-pin]')) {
      expect(badge.className).toContain('pointer-coarse:before:-inset-2.5');
    }
  });
});
