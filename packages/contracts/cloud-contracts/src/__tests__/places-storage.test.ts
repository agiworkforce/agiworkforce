import { describe, expect, it } from 'vitest';
import { INTERACTIVE_CARDS_METADATA_KEY } from '@agiworkforce/types';
import {
  PLACES_RESULT_NOT_SAVED_TEXT,
  cardForStorage,
  isPlacesContentTool,
  toolOutputForStorage,
  googleMapsPlaceUrl,
  isAllowedItineraryRouteUrl,
  isGoogleMapsLinkUrl,
  parseInteractiveCardDelta,
  readPersistedInteractiveCards,
} from '../index';

const CREATED_AT = '2026-11-01T10:00:00.000Z';

/** A places card as it was stored before Places content was limited to the place ID. */
const LEGACY_PLACES = {
  schemaVersion: 1,
  cardId: 'legacy-places',
  kind: 'places.v1',
  createdAt: CREATED_AT,
  fallback: {
    headline: 'Places for ramen near Shibuya',
    text: '1. Ichiran Shibuya (rated 4.4, Ramen restaurant, 1-22-7 Jinnan)',
  },
  producedBy: { toolCallId: 'legacy-places', toolName: 'search_places' },
  body: {
    query: 'ramen',
    near: 'Shibuya',
    openNowRequested: false,
    localTime: 'Sun, Nov 1, 2026, 7:00 PM',
    attribution: 'Powered by Google',
    termsUrl: 'https://www.google.com/help/terms_maps/',
    places: [
      {
        placeId: 'ChIJ_ichiran',
        name: 'Ichiran Shibuya',
        latitude: 35.6618,
        longitude: 139.6988,
        address: '1-22-7 Jinnan, Shibuya City',
        rating: 4.4,
        reviewCount: 9000,
        category: 'Ramen restaurant',
        openNow: true,
        directionsUrl: 'https://maps.google.com/?cid=111',
        websiteUrl: 'https://ichiran.example.com',
        photos: [{ reference: 'places/ChIJ_ichiran/photos/p1', attribution: 'A Google User' }],
      },
    ],
  },
};

const LEGACY_ITINERARY = {
  schemaVersion: 1,
  cardId: 'legacy-itinerary',
  kind: 'itinerary.v1',
  createdAt: CREATED_AT,
  fallback: { headline: 'Lisbon', text: '1. Castelo de Sao Jorge\n2. Time Out Market' },
  producedBy: { toolCallId: 'legacy-itinerary', toolName: 'plan_itinerary' },
  body: {
    title: 'Lisbon in a day',
    summary: 'Old town first.',
    summarySources: [],
    region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
    places: [
      {
        status: 'resolved',
        provider: 'google_places',
        providerPlaceId: 'ChIJ_castelo',
        lat: 38.7139,
        lng: -9.1334,
        displayName: 'Castelo de S. Jorge',
        formattedAddress: 'R. de Santa Cruz do Castelo, 1100-129 Lisboa',
        resolvedAt: CREATED_AT,
        attribution: { providerLabel: 'Powered by Google' },
      },
      {
        status: 'resolved',
        provider: 'google_places',
        providerPlaceId: 'ChIJ_market',
        lat: 38.7071,
        lng: -9.1459,
        displayName: 'Time Out Market Lisboa',
        formattedAddress: 'Av. 24 de Julho 49, 1200-479 Lisboa',
        resolvedAt: CREATED_AT,
        attribution: { providerLabel: 'Powered by Google' },
      },
    ],
    stops: [
      { id: 's1', pin: 1, placeIndex: 0, startTimeLabel: '9:00', note: 'Start high.', sources: [] },
      { id: 's2', pin: 2, placeIndex: 1, startTimeLabel: '13:00', note: 'Lunch.', sources: [] },
    ],
    route: {
      status: 'available',
      travelMode: 'walking',
      legs: [
        {
          label: 'Full route',
          url: 'https://www.google.com/maps/dir/?api=1&origin=38.7139%2C-9.1334&origin_place_id=ChIJ_castelo&destination=38.7071%2C-9.1459&destination_place_id=ChIJ_market&travelmode=walking',
          stopIds: ['s1', 's2'],
        },
      ],
    },
  },
};

function read(card: unknown) {
  return readPersistedInteractiveCards({ [INTERACTIVE_CARDS_METADATA_KEY]: [card] })[0];
}

describe('a Places card read back from storage', () => {
  it('keeps the place id and the words of the search, and nothing Google returned', () => {
    const stored = read(LEGACY_PLACES);
    if (!stored?.recognized || stored.kind !== 'places.v1') throw new Error('not a places card');

    expect(stored.body.places).toEqual([{ placeId: 'ChIJ_ichiran' }]);
    expect(stored.body.query).toBe('ramen');
    expect(stored.body.near).toBe('Shibuya');
    expect(stored.body.attribution).toBe('Google Maps');
    const serialized = JSON.stringify(stored);
    for (const content of [
      'Ichiran',
      'Jinnan',
      'Ramen restaurant',
      '35.6618',
      'photos/p1',
      '4.4',
    ]) {
      expect(serialized).not.toContain(content);
    }
    expect(stored.fallback.headline).toBe('Places for ramen near Shibuya');
  });

  it('does not change a card twice, or the row it was read from', () => {
    const before = JSON.stringify(LEGACY_PLACES);
    const once = read(LEGACY_PLACES);
    const twice = read(once);

    expect(twice).toEqual(once);
    expect(JSON.stringify(LEGACY_PLACES)).toBe(before);
  });

  it('opens a place in Google Maps from its id and the words of the search only', () => {
    const url = new URL(googleMapsPlaceUrl('ChIJ_ichiran', 'ramen near Shibuya'));

    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('query_place_id')).toBe('ChIJ_ichiran');
    expect(url.searchParams.get('query')).toBe('ramen near Shibuya');
  });

  it('leaves a card that holds no Places content as it is', () => {
    const card = parseInteractiveCardDelta({
      card: {
        schemaVersion: 1,
        cardId: 'c',
        kind: 'map-search.v1',
        createdAt: CREATED_AT,
        fallback: { headline: 'Map', text: 'Map search: coffee near Austin' },
        producedBy: { toolCallId: 'c', toolName: 'search_maps' },
        body: {
          title: 'Coffee near Austin',
          query: 'coffee near Austin',
          actions: [
            {
              provider: 'openstreetmap',
              label: 'Open in OpenStreetMap',
              url: 'https://www.openstreetmap.org/search?query=coffee%20near%20Austin',
            },
          ],
        },
      },
    });
    if (!card) throw new Error('no card');

    expect(cardForStorage(card)).toBe(card);
  });
});

describe('an itinerary card read back from storage', () => {
  it('keeps the place ids, the plan, and the route without the coordinates', () => {
    const stored = read(LEGACY_ITINERARY);
    if (!stored?.recognized || stored.kind !== 'itinerary.v1') throw new Error('not an itinerary');

    const [first, second] = stored.body.places;
    expect(first).toMatchObject({ status: 'resolved', providerPlaceId: 'ChIJ_castelo' });
    expect(first).not.toHaveProperty('displayName');
    expect(first).not.toHaveProperty('lat');
    expect(second).not.toHaveProperty('formattedAddress');
    expect(stored.body.stops.map((stop) => stop.note)).toEqual(['Start high.', 'Lunch.']);
    expect(stored.body.title).toBe('Lisbon in a day');

    if (stored.body.route.status !== 'available') throw new Error('no route');
    const leg = stored.body.route.legs[0]!;
    expect(isAllowedItineraryRouteUrl(leg.url)).toBe(true);
    const url = new URL(leg.url);
    expect(url.searchParams.get('origin')).toBe('Stop 1');
    expect(url.searchParams.get('destination')).toBe('Stop 2');
    expect(url.searchParams.get('origin_place_id')).toBe('ChIJ_castelo');
    expect(leg.url).not.toMatch(/\d+\.\d{3,}/u);
    expect(JSON.stringify(stored)).not.toMatch(/Castelo de S|Time Out|Santa Cruz|Powered by/u);
    expect(stored.fallback.text).toBe('1. Stop 1 (9:00)\n2. Stop 2 (13:00)');
  });
});

describe('isGoogleMapsLinkUrl', () => {
  it.each([
    'https://www.google.com/maps/contrib/114/reviews',
    'https://maps.google.com/maps/contrib/114',
    'https://maps.google.com/?cid=123',
    'https://maps.app.goo.gl/abc',
  ])('accepts %s', (url) => {
    expect(isGoogleMapsLinkUrl(url)).toBe(true);
  });

  it.each([
    'http://www.google.com/maps/place/x',
    'https://www.google.com/search?q=x',
    'https://evil.example/maps/place/x',
    'https://user:pass@www.google.com/maps/x',
    'https://www.google.com.evil.example/maps/x',
    'not a url',
  ])('refuses %s', (url) => {
    expect(isGoogleMapsLinkUrl(url)).toBe(false);
  });
});

describe('a Places tool output kept for replay', () => {
  it('is replaced by the note, and any other tool output is kept', () => {
    expect(isPlacesContentTool('search_places')).toBe(true);
    expect(isPlacesContentTool('plan_itinerary')).toBe(true);
    expect(isPlacesContentTool('search_files')).toBe(false);

    expect(toolOutputForStorage('search_places', '1. Ichiran Shibuya (rated 4.4)')).toBe(
      PLACES_RESULT_NOT_SAVED_TEXT,
    );
    const other = { rows: ['Ichiran'] };
    expect(toolOutputForStorage('search_files', other)).toBe(other);
  });
});
