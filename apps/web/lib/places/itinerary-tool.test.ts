import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    expect(outcome.content).not.toContain('numbered on a map');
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
    expect(outcome.content).toContain('numbered on a map');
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
