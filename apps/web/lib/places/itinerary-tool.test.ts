import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cardForStorage } from '@agiworkforce/cloud-contracts';
import type { InteractiveCard } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const reservePlacesSearchCharge = vi.hoisted(() => vi.fn());
const settlePlacesSearchCall = vi.hoisted(() => vi.fn());
vi.mock('./places-cost', () => ({ reservePlacesSearchCharge, settlePlacesSearchCall }));

import { executeItineraryTool, itineraryToolDefinition } from './itinerary-tool';
import type { PlacesSearchBilling } from './places-cost';
import type { PlacesProvider } from './places-provider';

const TRIP = {
  title: 'Three days in Lisbon',
  summary: 'Old town first, Belém second, Sintra last.',
  region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
  travelMode: 'transit',
  stops: [
    {
      dayLabel: 'Day 1',
      startTimeLabel: '9:00',
      note: 'Start high.',
      placeQuery: 'Castelo de São Jorge',
      localityHint: 'Lisbon, Portugal',
    },
    {
      dayLabel: 'Day 1',
      startTimeLabel: '13:00',
      note: 'Lunch by the river.',
      placeQuery: 'Time Out Market',
      localityHint: 'Lisbon, Portugal',
    },
    {
      dayLabel: 'Day 2',
      startTimeLabel: 'Morning',
      note: 'Go early to beat the queue.',
      placeQuery: 'Jerónimos Monastery',
      localityHint: 'Lisbon, Portugal',
    },
  ],
};

const BILLING = { userId: 'u1', requestId: 'r1' } as unknown as PlacesSearchBilling;

function provider(overrides: Partial<PlacesProvider> = {}): PlacesProvider {
  return {
    id: 'test_places',
    attribution: 'Test Places',
    configured: () => true,
    search: vi.fn(async ({ query }) => ({
      ok: true as const,
      providerId: 'test_places',
      attribution: 'Test Places',
      places: [
        {
          placeId: `id:${query}`,
          name: query,
          address: `${query}, Lisbon`,
          latitude: 38.7,
          longitude: -9.1,
        },
      ],
      billableCalls: 1,
    })),
    photo: vi.fn(),
    ...overrides,
  };
}

function itineraryBody(card: InteractiveCard) {
  if (!card.recognized || card.kind !== 'itinerary.v1') throw new Error('not an itinerary card');
  return card.body;
}

describe('executeItineraryTool', () => {
  beforeEach(() => {
    reservePlacesSearchCharge.mockReset();
    settlePlacesSearchCall.mockReset();
  });

  it('draws the plan by day without a places provider, with no address, map or route', async () => {
    const search = vi.fn();
    const outcome = await executeItineraryTool(TRIP, {
      toolCallId: 'call-1',
      provider: provider({ configured: () => false, search }),
      billing: BILLING,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const body = itineraryBody(outcome.card);
    expect(body.places.map((place) => place.status)).toEqual([
      'unresolved',
      'unresolved',
      'unresolved',
    ]);
    expect(
      body.places.every(
        (place) => place.status === 'unresolved' && place.reason === 'not_looked_up',
      ),
    ).toBe(true);
    expect(body.stops.map((stop) => stop.dayLabel)).toEqual(['Day 1', 'Day 1', 'Day 2']);
    expect(body.route).toEqual({
      status: 'unavailable',
      reason: 'provider_unavailable',
      unresolvedStopCount: 0,
    });
    expect(search).not.toHaveBeenCalled();
    expect(reservePlacesSearchCharge).not.toHaveBeenCalled();
    expect(outcome.card.fallback.text).toContain('1. Castelo de São Jorge (Day 1, 9:00)');
    expect(outcome.card.fallback.text).not.toMatch(/not found|looked up/i);
    expect(outcome.content).toContain('The stops were not looked up');
    expect(outcome.content).toContain('Do not present remembered addresses');
    expect(outcome.content).not.toContain('route link');
    expect(outcome.content).not.toMatch(/\b(above|below)\b/i);
  });

  describe('positions the model gives', () => {
    const withPositions = (
      positions: Array<{ latitude?: unknown; longitude?: unknown } | null>,
    ) => ({
      ...TRIP,
      stops: TRIP.stops.map((stop, index) => ({ ...stop, ...(positions[index] ?? {}) })),
    });
    const run = (args: Record<string, unknown>, configured = false) =>
      executeItineraryTool(args, {
        toolCallId: 'call-pos',
        provider: provider({ configured: () => configured }),
      });
    const approximate = (outcome: Awaited<ReturnType<typeof run>>) => {
      if (!outcome.ok) throw new Error(outcome.content);
      return itineraryBody(outcome.card).places.map((place) =>
        place.status === 'unresolved' ? (place.approximate ?? null) : 'resolved',
      );
    };

    it('keeps them as approximate positions on places nobody looked up, and tells the model so', async () => {
      const outcome = await run(
        withPositions([
          { latitude: 38.7139, longitude: -9.1334 },
          { latitude: 38.7066, longitude: -9.1456 },
          { latitude: 38.6979, longitude: -9.2068 },
        ]),
      );

      expect(approximate(outcome)).toEqual([
        { lat: 38.7139, lng: -9.1334 },
        { lat: 38.7066, lng: -9.1456 },
        { lat: 38.6979, lng: -9.2068 },
      ]);
      if (!outcome.ok) return;
      expect(outcome.content).toContain('approximate map');
      expect(outcome.content).toContain('The stops were not looked up');
    });

    it('drops a position that is half given, out of range, not a number, or 0,0 for unknown', async () => {
      const outcome = await run(
        withPositions([
          { latitude: 38.7 },
          { latitude: 123, longitude: -9.1 },
          { latitude: 0, longitude: 0 },
        ]),
      );
      expect(approximate(outcome)).toEqual([null, null, null]);

      const text = await run(withPositions([{ latitude: 'north', longitude: '-9' }, null, null]));
      expect(approximate(text)).toEqual([null, null, null]);
      if (!text.ok) return;
      expect(text.content).not.toContain('approximate map');
    });

    it('drops one far from the rest, which would stretch the map across the world', async () => {
      const outcome = await run({
        ...TRIP,
        stops: [
          ...TRIP.stops.map((stop, index) => ({
            ...stop,
            latitude: 38.7 + index / 100,
            longitude: -9.1,
          })),
          {
            ...TRIP.stops[0]!,
            placeQuery: 'Sintra National Palace',
            latitude: -33.9,
            longitude: 151.2,
          },
        ],
      });

      const shown = approximate(outcome);
      expect(shown[3]).toBeNull();
      expect(shown.slice(0, 3)).toEqual(
        [0, 1, 2].map((index) => ({ lat: 38.7 + index / 100, lng: -9.1 })),
      );
    });

    it('never stores one beside a place a provider looked up', async () => {
      const outcome = await run(
        withPositions([{ latitude: 38.7139, longitude: -9.1334 }, null, null]),
        true,
      );

      expect(approximate(outcome)).toEqual(['resolved', 'resolved', 'resolved']);
    });

    it('is offered in the tool definition as optional, bounded numbers', () => {
      const stop = itineraryToolDefinition().function.parameters.properties.stops.items;
      expect(stop.properties.latitude).toMatchObject({ type: 'number', minimum: -90, maximum: 90 });
      expect(stop.properties.longitude).toMatchObject({
        type: 'number',
        minimum: -180,
        maximum: 180,
      });
      expect(stop.required).toEqual(['placeQuery', 'localityHint']);
    });
  });

  it('draws the same plan, uncharged, when the usage window cannot cover the lookups', async () => {
    reservePlacesSearchCharge.mockResolvedValue({ outcome: 'refused', error: new Error('no') });
    const search = vi.fn();
    const outcome = await executeItineraryTool(TRIP, {
      toolCallId: 'call-2',
      provider: provider({ search }),
      billing: BILLING,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(itineraryBody(outcome.card).route).toMatchObject({ reason: 'provider_unavailable' });
    expect(search).not.toHaveBeenCalled();
    expect(outcome.content).not.toMatch(/credit/i);
  });

  it('looks stops up and builds a route when a provider is configured', async () => {
    const outcome = await executeItineraryTool(TRIP, {
      toolCallId: 'call-3',
      provider: provider(),
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const body = itineraryBody(outcome.card);
    expect(body.places.every((place) => place.status === 'resolved')).toBe(true);
    expect(body.route.status).toBe('available');
    expect(body.stops[2]?.dayLabel).toBe('Day 2');
    expect(outcome.content).toContain('route link');
    expect(outcome.content).not.toMatch(/\b(above|below)\b/i);
    expect(outcome.content).toContain('Do not say where on the screen it sits');
  });

  it('builds the route from the stops own words and place ids, with no coordinates', async () => {
    const google = provider({
      id: 'google_places',
      search: vi.fn(async ({ query }) => ({
        ok: true as const,
        providerId: 'google_places',
        attribution: 'Google Maps',
        places: [
          { placeId: `id:${query}`, name: `${query} (Google name)`, address: 'Rua 1, Lisbon' },
        ],
        billableCalls: 1,
      })),
    });
    const outcome = await executeItineraryTool(TRIP, { toolCallId: 'call-g', provider: google });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const body = itineraryBody(outcome.card);
    if (body.route.status !== 'available') throw new Error('no route');
    const url = new URL(body.route.legs[0]!.url);
    expect(url.searchParams.get('origin')).toBe('Castelo de São Jorge, Lisbon, Portugal');
    expect(url.searchParams.get('origin_place_id')).toBe('id:Castelo de São Jorge');
    expect(url.searchParams.get('destination')).toBe('Jerónimos Monastery, Lisbon, Portugal');
    expect(url.toString()).not.toMatch(/-?\d+\.\d{3,}/u);
    expect(JSON.stringify(body)).not.toMatch(/"lat"|"lng"/u);
  });

  it('keeps only place ids and the plan own words once the card is stored', async () => {
    const google = provider({
      id: 'google_places',
      search: vi.fn(async ({ query }) => ({
        ok: true as const,
        providerId: 'google_places',
        attribution: 'Google Maps',
        places: [
          { placeId: `id:${query}`, name: `${query} (Google name)`, address: 'Rua 1, Lisbon' },
        ],
        billableCalls: 1,
      })),
    });
    const outcome = await executeItineraryTool(TRIP, { toolCallId: 'call-s', provider: google });
    if (!outcome.ok) throw new Error('no card');

    const stored = cardForStorage(outcome.card);
    const serialized = JSON.stringify(stored);

    expect(serialized).not.toContain('Google name');
    expect(serialized).not.toContain('Rua 1');
    const body = itineraryBody(stored);
    expect(body.places[0]).toMatchObject({
      status: 'resolved',
      providerPlaceId: 'id:Castelo de São Jorge',
      query: 'Castelo de São Jorge, Lisbon, Portugal',
    });
    expect(body.places[0]).not.toHaveProperty('displayName');
    expect(stored.fallback.text).toContain('1. Castelo de São Jorge, Lisbon, Portugal');
    expect(body.stops[0]?.note).toBe('Start high.');
  });

  it('leaves the day out of a one-day plan', async () => {
    const outcome = await executeItineraryTool(
      { ...TRIP, stops: TRIP.stops.map(({ dayLabel: _day, ...stop }) => stop) },
      { toolCallId: 'call-4', provider: provider({ configured: () => false }) },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(itineraryBody(outcome.card).stops.every((stop) => stop.dayLabel === undefined)).toBe(
      true,
    );
  });

  it('tells the model which part of a refused plan to fix', async () => {
    const stops = Array.from({ length: 13 }, (_, index) => ({
      ...TRIP.stops[0]!,
      placeQuery: `Stop ${index + 1}`,
    }));
    const outcome = await executeItineraryTool(
      { ...TRIP, stops },
      { toolCallId: 'call-5', provider: provider({ configured: () => false }) },
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.content).toMatch(/This call was refused: stops .*12/);
    expect(outcome.content).toContain('call it again');
  });

  it('asks the model for a day label on plans of several days', () => {
    const stop = itineraryToolDefinition().function.parameters.properties.stops.items;
    expect(stop.properties.dayLabel.type).toBe('string');
    expect(stop.required).not.toContain('dayLabel');
  });
});
