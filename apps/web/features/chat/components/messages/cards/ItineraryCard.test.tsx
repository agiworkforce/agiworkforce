import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { ItineraryCardBody } from '@agiworkforce/types';

import { ItineraryCard } from './ItineraryCard';

const PLAN: ItineraryCardBody = {
  title: 'Three days in Lisbon',
  summary: 'Old town first, Belém second.',
  summarySources: [],
  region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
  places: [
    { status: 'unresolved', query: 'Castelo de São Jorge', reason: 'not_looked_up' },
    { status: 'unresolved', query: 'Time Out Market', reason: 'not_looked_up' },
    { status: 'unresolved', query: 'Jerónimos Monastery', reason: 'not_looked_up' },
  ],
  stops: [
    {
      id: 'stop-1',
      pin: 1,
      placeIndex: 0,
      dayLabel: 'Day 1',
      startTimeLabel: '9:00',
      note: 'Start high.',
      sources: [],
    },
    {
      id: 'stop-2',
      pin: 2,
      placeIndex: 1,
      dayLabel: 'Day 1',
      startTimeLabel: '13:00',
      note: '',
      sources: [],
    },
    {
      id: 'stop-3',
      pin: 3,
      placeIndex: 2,
      dayLabel: 'Day 2',
      startTimeLabel: 'Morning',
      note: '',
      sources: [],
    },
  ],
  route: { status: 'unavailable', reason: 'provider_unavailable', unresolvedStopCount: 0 },
};

describe('ItineraryCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws a plan that was not looked up as days of stops, with no failure notes', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    render(<ItineraryCard body={PLAN} />);

    const days = screen.getAllByTestId('itinerary-day');
    expect(days.map((day) => day.getAttribute('aria-label'))).toEqual(['Day 1', 'Day 2']);
    expect(within(days[0]!).getAllByTestId('itinerary-stop')).toHaveLength(2);
    expect(within(days[1]!).getByText('Jerónimos Monastery')).toBeInTheDocument();
    expect(screen.queryByText('Not found on the map')).not.toBeInTheDocument();
    expect(screen.queryByText('Could not be looked up')).not.toBeInTheDocument();
    expect(screen.queryByText(/No route/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('itinerary-route')).not.toBeInTheDocument();
  });

  it('says once, in one line, that the stops were not checked against live place data', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    render(<ItineraryCard body={PLAN} />);

    const notice = screen.getByTestId('itinerary-not-checked');
    expect(notice).toHaveTextContent('Stops not checked against live place data.');
    expect(notice.textContent).not.toContain('\n');
    expect(screen.getAllByText(/not checked/i)).toHaveLength(1);
  });

  it('says nothing about checking when a provider was asked, even if it found nothing', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    render(
      <ItineraryCard
        body={{
          ...PLAN,
          places: PLAN.places.map((place) =>
            place.status === 'unresolved' ? { ...place, reason: 'no_match' as const } : place,
          ),
        }}
      />,
    );

    expect(screen.queryByTestId('itinerary-not-checked')).not.toBeInTheDocument();
  });

  it('still flags a stop the provider could not find', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    render(
      <ItineraryCard
        body={{
          ...PLAN,
          places: PLAN.places.map((place) =>
            place.status === 'unresolved' ? { ...place, reason: 'no_match' as const } : place,
          ),
          route: { status: 'unavailable', reason: 'unresolved_stops', unresolvedStopCount: 3 },
        }}
      />,
    );

    expect(screen.getAllByText('Not found on the map')).toHaveLength(3);
    expect(screen.getByText(/No route, because 3 places are missing/)).toBeInTheDocument();
  });

  describe('with stops Google Places resolved', () => {
    const RESOLVED: ItineraryCardBody = {
      ...PLAN,
      places: [
        {
          status: 'resolved',
          provider: 'google_places',
          providerPlaceId: 'ChIJ_castelo',
          query: 'Castelo de São Jorge, Lisbon',
          displayName: 'Castelo de S. Jorge',
          formattedAddress: 'R. de Santa Cruz do Castelo, Lisboa',
          resolvedAt: '2026-11-28T10:00:00.000Z',
          attribution: { providerLabel: 'Powered by Google' },
        },
        ...PLAN.places.slice(1),
      ],
    };

    it('draws no map, and credits Google Maps in the words its terms require', () => {
      const fetchMock = vi.fn().mockReturnValue(new Promise(() => undefined));
      vi.stubGlobal('fetch', fetchMock);
      const { container } = render(<ItineraryCard body={RESOLVED} />);

      expect(container.querySelector('.leaflet-container')).toBeNull();
      expect(screen.queryByTestId('itinerary-map-marker')).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
      const attribution = screen.getByTestId('itinerary-attribution');
      expect(attribution).toHaveTextContent('Google Maps');
      expect(attribution).not.toHaveTextContent('Powered by');
      expect(within(attribution).getByText('Google Maps')).toHaveAttribute('translate', 'no');
      expect(screen.getByText('Castelo de S. Jorge')).toBeInTheDocument();
      expect(screen.getByText('R. de Santa Cruz do Castelo, Lisboa')).toBeInTheDocument();
    });

    it('names a stop by the plan own words once the provider name is no longer stored', () => {
      vi.stubGlobal('fetch', vi.fn());
      const {
        displayName: _name,
        formattedAddress: _address,
        ...kept
      } = RESOLVED.places[0] as {
        displayName?: string;
        formattedAddress?: string;
      } & Record<string, unknown>;
      render(
        <ItineraryCard
          body={{ ...RESOLVED, places: [kept as never, ...RESOLVED.places.slice(1)] }}
        />,
      );

      expect(screen.getByText('Castelo de São Jorge, Lisbon')).toBeInTheDocument();
      expect(screen.queryByText('Castelo de S. Jorge')).not.toBeInTheDocument();
    });
  });

  describe('with positions the model gave', () => {
    const TILE_CONFIG = {
      tileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}',
      attribution: 'Map data from OpenStreetMap contributors',
      darkTileUrlTemplate: '/api/maps/tile/{z}/{x}/{y}?style=dark',
      darkAttribution: 'Map data from OpenStreetMap contributors',
      dimLightTiles: false,
      minZoom: 2,
      maxZoom: 19,
    };
    const AT = [
      { lat: 38.7139, lng: -9.1334 },
      { lat: 38.7066, lng: -9.1456 },
      { lat: 38.6979, lng: -9.2068 },
    ];
    const LOCATED: ItineraryCardBody = {
      ...PLAN,
      places: PLAN.places.map((place, index) => ({ ...place, approximate: AT[index]! })),
    };

    it('draws the plan as a map with day buttons from each stop own day, never from its note', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json(TILE_CONFIG)),
      );
      const body: ItineraryCardBody = {
        ...LOCATED,
        stops: LOCATED.stops.map((stop) => ({ ...stop, note: `Day 9, ${stop.note}` })),
      };
      const { container } = render(<ItineraryCard body={body} />);

      await waitFor(() => expect(container.querySelector('[data-map-frame]')).not.toBeNull());
      const group = within(screen.getByRole('group', { name: 'Days' }));
      expect(group.getAllByRole('button').map((button) => button.textContent)).toEqual([
        'All days',
        'Day 1',
        'Day 2',
      ]);
      expect(
        [...container.querySelectorAll('[data-map-pin]')].map((pin) => pin.textContent),
      ).toEqual(['1', '2', '3']);
      expect(screen.getAllByRole('link', { name: /^Open route/ })).toHaveLength(1);
      expect(screen.getByTestId('itinerary-map-approximate').textContent).toBe(
        'Map positions are approximate.',
      );
      expect(screen.getByText(/Stops not checked against live place data/)).toBeInTheDocument();
      expect(container.querySelector('[data-map-attribution]')?.textContent).toContain(
        'OpenStreetMap',
      );
    });

    it('keeps the list when no stop has a position, and never maps a place a provider looked up', () => {
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
      const resolved: ItineraryCardBody = {
        ...PLAN,
        places: PLAN.places.map((place, index) => ({
          status: 'resolved' as const,
          provider: 'google-places',
          providerPlaceId: `p${index}`,
          query: place.query,
          displayName: place.query,
          resolvedAt: '2026-12-07T09:00:00.000Z',
          attribution: { providerLabel: 'Google Maps' },
        })),
      };
      const { container } = render(<ItineraryCard body={resolved} />);

      expect(container.querySelector('[data-map-frame], [data-map-loading]')).toBeNull();
      expect(screen.queryByTestId('itinerary-map-approximate')).toBeNull();
      expect(screen.getAllByTestId('itinerary-day')).toHaveLength(2);
    });
  });
});
