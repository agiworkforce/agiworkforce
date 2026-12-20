import { describe, expect, it } from 'vitest';
import {
  admitInteractiveCard,
  capInteractiveCards,
  INTERACTIVE_CARD_IDENTITY_GUARD,
  KNOWN_INTERACTIVE_CARD_KINDS,
  interactiveCardRendersBeforeProse,
  isKnownInteractiveCardKind,
  isResolvedPlace,
  itineraryDays,
  itineraryPlaceNotice,
  itineraryRouteNotice,
  orderInteractiveCards,
  type ItineraryStop,
  type InteractiveCard,
  type ItineraryRoute,
  type ItineraryToolInputStop,
  type PlaceIdentity,
} from '../interactive-cards';

/**
 * The type-level half of the wrong-city fix.
 *
 * The runtime schemas in @agiworkforce/cloud-contracts make the wrong PAYLOAD
 * impossible. This file proves the wrong CODE does not compile, that a renderer
 * cannot reach for an unvalidated body, routing cannot reach for coordinates
 * that were never resolved, and the model-facing tool input cannot carry
 * identity at all.
 *
 * The `@ts-expect-error` lines ARE the assertions: each one fails the build if
 * the access it guards ever becomes legal again. The runtime `expect` calls
 * exist so the file is also a real test rather than a silently-skipped one.
 */

describe('unrecognized cards cannot be read as if validated', () => {
  it('has no body on the unrecognized branch', () => {
    const card = {
      recognized: false as const,
      kind: 'weather.v1',
      schemaVersion: 1,
      cardId: 'toolu_1',
      createdAt: '2026-08-05T10:00:00.000Z',
      fallback: { headline: 'h', text: 't' },
      producedBy: { toolCallId: 'toolu_1', toolName: 'x' },
    } satisfies InteractiveCard;

    // @ts-expect-error `body` is ABSENT from the unrecognized branch, not
    const leaked = card.body;

    expect(leaked).toBeUndefined();
    expect(card.fallback.text).toBe('t');
  });
});

describe('unresolved places carry no identity', () => {
  const unresolved: PlaceIdentity = {
    status: 'unresolved',
    query: 'South Park',
    reason: 'ambiguous',
  };

  it('has no coordinates', () => {
    // @ts-expect-error An optional `lat?` would have been silently skipped by
    const lat = unresolved.lat;

    // @ts-expect-error Same for longitude.
    const lng = unresolved.lng;

    expect(lat).toBeUndefined();
    expect(lng).toBeUndefined();
  });

  it('has no provider place id and no address', () => {
    // @ts-expect-error The opaque provider id only exists once a resolver
    const id = unresolved.providerPlaceId;

    // @ts-expect-error A resolver-authored address likewise.
    const address = unresolved.formattedAddress;

    expect(id).toBeUndefined();
    expect(address).toBeUndefined();
  });

  it('narrows to the resolved branch through the guard', () => {
    const resolved: PlaceIdentity = {
      status: 'resolved',
      provider: 'test',
      providerPlaceId: 'places/ChIJtest',
      lat: 37.7955,
      lng: -122.3937,
      displayName: 'Ferry Building',
      formattedAddress: '1 Ferry Building, San Francisco, CA 94111',
      resolvedAt: '2026-08-05T09:00:00.000Z',
      attribution: { providerLabel: 'Test Places' },
    };
    expect(isResolvedPlace(resolved)).toBe(true);
    expect(isResolvedPlace(unresolved)).toBe(false);
    if (isResolvedPlace(resolved)) expect(resolved.lat).toBeCloseTo(37.7955);
  });
});

describe('an unavailable route has nothing to open', () => {
  const route: ItineraryRoute = {
    status: 'unavailable',
    reason: 'unresolved_stops',
    unresolvedStopCount: 2,
  };

  it('has no legs and no url', () => {
    // @ts-expect-error "Open route" is not disabled by a runtime `if` that
    const legs = route.legs;

    // @ts-expect-error And no travel mode to label it with.
    const mode = route.travelMode;

    expect(legs).toBeUndefined();
    expect(mode).toBeUndefined();
    expect(route.unresolvedStopCount).toBe(2);
  });
});

describe('the model cannot author place identity', () => {
  it('compiles the identity guard', () => {
    expect(INTERACTIVE_CARD_IDENTITY_GUARD).toBe(true);
  });

  it('offers the model intent and presentation only', () => {
    const stop: ItineraryToolInputStop = {
      startTimeLabel: '08:30',
      note: 'Coffee before the first meeting.',
      placeQuery: 'South Park',
      localityHint: 'San Francisco, CA',
    };

    // @ts-expect-error No place id.
    stop.placeId = 'places/ChIJanything';

    // @ts-expect-error No coordinates.
    stop.lat = 32.8;

    // @ts-expect-error No URL, the documented anti-pattern is letting the model
    stop.url = 'https://maps.example/anything';

    // @ts-expect-error No display name either: a model-authored name beside a
    stop.displayName = 'South Park';

    expect(stop.placeQuery).toBe('South Park');
    expect(stop.localityHint).toBe('San Francisco, CA');
  });
});

describe('kind allowlist', () => {
  it('recognizes exactly the kinds this build ships', () => {
    expect([...KNOWN_INTERACTIVE_CARD_KINDS]).toEqual([
      'answer-ui.v1',
      'clarify.v1',
      'image.v1',
      'itinerary.v1',
      'map-search.v1',
      'mcp-app.v1',
      'places.v1',
      'product-comparison.v1',
      'quiz.v1',
      'stock-quote.v1',
      'translation.v1',
      'web-images.v1',
    ]);
  });

  it('leads the turn with the answer UI, images, the places map, the itinerary, the product comparison, the quiz, the stock quote and web images', () => {
    const leading = new Set([
      'answer-ui.v1',
      'image.v1',
      'itinerary.v1',
      'places.v1',
      'product-comparison.v1',
      'quiz.v1',
      'stock-quote.v1',
      'web-images.v1',
    ]);
    for (const kind of KNOWN_INTERACTIVE_CARD_KINDS) {
      expect(interactiveCardRendersBeforeProse(kind)).toBe(leading.has(kind));
    }
  });

  it('treats anything else as unknown rather than throwing', () => {
    expect(isKnownInteractiveCardKind('clarify.v1')).toBe(true);
    expect(isKnownInteractiveCardKind('weather.v1')).toBe(false);
    expect(isKnownInteractiveCardKind('')).toBe(false);
  });
});

describe('itinerary presentation helpers', () => {
  const stop = (id: string, dayLabel?: string): ItineraryStop => ({
    id,
    pin: Number(id),
    placeIndex: 0,
    ...(dayLabel ? { dayLabel } : {}),
    startTimeLabel: '',
    note: '',
    sources: [],
  });

  it('groups consecutive stops by day and keeps a one-day plan in one group', () => {
    expect(
      itineraryDays([stop('1', 'Day 1'), stop('2', 'Day 1'), stop('3', 'Day 2')]).map((day) => [
        day.label,
        day.stops.map((item) => item.id),
      ]),
    ).toEqual([
      ['Day 1', ['1', '2']],
      ['Day 2', ['3']],
    ]);
    expect(itineraryDays([stop('1'), stop('2')])).toEqual([
      { label: null, stops: [stop('1'), stop('2')] },
    ]);
  });

  it('says nothing about a stop no provider was asked about', () => {
    expect(
      itineraryPlaceNotice({ status: 'unresolved', query: 'x', reason: 'not_looked_up' }),
    ).toBe(null);
    expect(itineraryPlaceNotice({ status: 'unresolved', query: 'x', reason: 'no_match' })).toBe(
      'not_found',
    );
    expect(
      itineraryPlaceNotice({ status: 'unresolved', query: 'x', reason: 'provider_error' }),
    ).toBe('lookup_failed');
  });

  it('expects no route when nothing was looked up', () => {
    expect(
      itineraryRouteNotice({
        status: 'unavailable',
        reason: 'provider_unavailable',
        unresolvedStopCount: 0,
      }),
    ).toBe(null);
    expect(
      itineraryRouteNotice({
        status: 'unavailable',
        reason: 'unresolved_stops',
        unresolvedStopCount: 1,
      }),
    ).toBe('missing_places');
  });

  it('puts the plan ahead of utility cards and keeps the rest in order', () => {
    const kinds = orderInteractiveCards([
      { kind: 'answer-ui.v1', id: 'currency' },
      { kind: 'answer-ui.v1', id: 'weather' },
      { kind: 'itinerary.v1', id: 'plan' },
    ]).map((card) => card.id);
    expect(kinds).toEqual(['plan', 'currency', 'weather']);
  });

  const extra = (cardId: string) => ({ cardId, kind: 'web-images.v1' });
  const plan = (cardId: string) => ({ cardId, kind: 'itinerary.v1' });
  const utility = (cardId: string) => ({ cardId, kind: 'answer-ui.v1' });

  it('admits cards up to the cap and refuses an extra past it', () => {
    const full = [extra('a'), extra('b')];
    expect(admitInteractiveCard([extra('a')], extra('b'), 2)).toEqual(full);
    expect(admitInteractiveCard(full, extra('c'), 2)).toBe(full);
  });

  it('replaces a card that arrives again under the same id', () => {
    const updated = { cardId: 'a', kind: 'web-images.v1', version: 2 };
    expect(admitInteractiveCard([extra('a'), extra('b')], updated, 2)).toEqual([
      updated,
      extra('b'),
    ]);
  });

  it('makes room for a late plan by dropping the newest extra card', () => {
    expect(
      admitInteractiveCard([extra('a'), plan('p1'), extra('b')], plan('p2'), 3).map(
        (card) => card.cardId,
      ),
    ).toEqual(['a', 'p1', 'p2']);
  });

  it('refuses a plan when every kept card is a plan', () => {
    const full = [plan('p1'), plan('p2')];
    expect(admitInteractiveCard(full, plan('p3'), 2)).toBe(full);
  });

  it('gives up photos before a weather or currency card the user asked for', () => {
    const arrivals = [
      utility('currency'),
      extra('photos-1'),
      extra('photos-2'),
      extra('photos-3'),
      plan('plan'),
      utility('weather'),
    ];
    expect(capInteractiveCards(arrivals, 4).map((card) => card.cardId)).toEqual([
      'currency',
      'photos-1',
      'plan',
      'weather',
    ]);
  });

  it('refuses a utility card when only plans and utility cards are kept', () => {
    const full = [plan('plan'), utility('currency')];
    expect(admitInteractiveCard(full, utility('weather'), 2)).toBe(full);
  });

  it('shows the plan, then utility cards, then photos, whatever order they arrived in', () => {
    const arrivals = [utility('currency'), extra('photos'), plan('plan'), utility('weather')];
    const shown = orderInteractiveCards(arrivals).map((card) => card.cardId);
    expect(shown).toEqual(['plan', 'currency', 'weather', 'photos']);
    expect(orderInteractiveCards(orderInteractiveCards(arrivals))).toEqual(
      orderInteractiveCards(arrivals),
    );
  });

  it('caps stored cards by the same rule as live ones', () => {
    expect(
      capInteractiveCards([extra('a'), extra('b'), extra('c'), plan('p')], 3).map(
        (card) => card.cardId,
      ),
    ).toEqual(['a', 'b', 'p']);
  });
});
