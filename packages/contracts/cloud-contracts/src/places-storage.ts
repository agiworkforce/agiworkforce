import {
  GOOGLE_MAPS_ATTRIBUTION,
  GOOGLE_PLACES_PROVIDER_ID,
  ITINERARY_TOOL_NAME,
  PLACES_SEARCH_TOOL_NAME,
  placeIdentityLabel,
  type InteractiveCard,
  type ItineraryCardBody,
  type PlaceIdentity,
  type PlacesCardBody,
} from '@agiworkforce/types';

/**
 * What of a Places search a chat may keep. Google Maps Platform allows an app to store a place
 * ID and nothing else Places returns (Terms of Service 3.2.3 (a) and (b), Service Specific Terms
 * 3 and 15.3, read 2026-11-28): not names, addresses, ratings, hours, photos or links Google
 * built, and the coordinates only for 30 days, which nothing here needs because no map may draw
 * them. A card read back from storage is therefore reduced to the place IDs, the words the user
 * and the plan used, and links rebuilt from those, so a chat stored before this rule reads the
 * same as one stored after it.
 */

function placesCardForStorage(card: InteractiveCard, body: PlacesCardBody): InteractiveCard {
  const scope = body.near ? `${body.query} near ${body.near}` : body.query;
  const stored: PlacesCardBody = {
    query: body.query,
    ...(body.near ? { near: body.near } : {}),
    openNowRequested: body.openNowRequested,
    ...(body.localTime ? { localTime: body.localTime } : {}),
    attribution: GOOGLE_MAPS_ATTRIBUTION,
    places: body.places.map((place) => ({ placeId: place.placeId })),
  };
  return {
    ...card,
    fallback: {
      headline: card.fallback.headline,
      text:
        body.places.length === 0
          ? card.fallback.text
          : `${body.places.length} place(s) from ${GOOGLE_MAPS_ATTRIBUTION} for ${scope}. ` +
            'Place details are not saved; ask again to see them.',
    },
    body: stored,
  } as InteractiveCard;
}

function isGooglePlace(
  place: PlaceIdentity,
): place is Extract<PlaceIdentity, { status: 'resolved' }> {
  return place.status === 'resolved' && place.provider === GOOGLE_PLACES_PROVIDER_ID;
}

const COORDINATE_PAIR_RE = /^-?\d{1,3}(?:\.\d+)?,\s*-?\d{1,3}(?:\.\d+)?$/u;

/** A route link with the coordinates Places returned replaced by the stops' own words. */
function routeUrlWithoutCoordinates(url: string, labels: readonly string[]): string {
  try {
    const parsed = new URL(url);
    const swap = (param: string, label: string | undefined): void => {
      const value = parsed.searchParams.get(param);
      if (value !== null && COORDINATE_PAIR_RE.test(value) && label) {
        parsed.searchParams.set(param, label);
      }
    };
    swap('origin', labels[0]);
    swap('destination', labels[labels.length - 1]);
    const waypoints = parsed.searchParams.get('waypoints');
    if (waypoints !== null) {
      const middle = labels.slice(1, -1);
      const points = waypoints.split('|');
      if (points.length === middle.length) {
        parsed.searchParams.set(
          'waypoints',
          points
            .map((point, index) => (COORDINATE_PAIR_RE.test(point) ? middle[index]! : point))
            .join('|'),
        );
      }
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

function itineraryCardForStorage(card: InteractiveCard, body: ItineraryCardBody): InteractiveCard {
  if (!body.places.some(isGooglePlace)) return card;
  const places: PlaceIdentity[] = body.places.map((place) =>
    isGooglePlace(place)
      ? {
          status: 'resolved',
          provider: place.provider,
          providerPlaceId: place.providerPlaceId,
          ...(place.query ? { query: place.query } : {}),
          resolvedAt: place.resolvedAt,
          attribution: { providerLabel: GOOGLE_MAPS_ATTRIBUTION },
        }
      : place,
  );
  const labelOfStop = (stopId: string): string => {
    const stop = body.stops.find((candidate) => candidate.id === stopId);
    return stop ? placeIdentityLabel(places[stop.placeIndex], `Stop ${stop.pin}`) : '';
  };
  const route: ItineraryCardBody['route'] =
    body.route.status === 'available'
      ? {
          ...body.route,
          legs: body.route.legs.map((leg) => ({
            ...leg,
            url: routeUrlWithoutCoordinates(leg.url, leg.stopIds.map(labelOfStop)),
          })),
        }
      : body.route;
  const text = body.stops
    .map((stop) => {
      const when = [stop.dayLabel, stop.startTimeLabel].filter(Boolean).join(', ');
      return `${stop.pin}. ${placeIdentityLabel(places[stop.placeIndex], `Stop ${stop.pin}`)}${when ? ` (${when})` : ''}`;
    })
    .join('\n');
  return {
    ...card,
    fallback: { headline: card.fallback.headline, text: text || card.fallback.text },
    body: { ...body, places, route },
  } as InteractiveCard;
}

/** The form of a card a chat may keep and show again. Cards that hold no Places content are returned as they are. */
export function cardForStorage(card: InteractiveCard): InteractiveCard {
  if (!card.recognized) return card;
  if (card.kind === 'places.v1') return placesCardForStorage(card, card.body);
  if (card.kind === 'itinerary.v1') return itineraryCardForStorage(card, card.body);
  return card;
}

/** What a store that keeps a Places tool's result holds in place of the words the model read. */
export const PLACES_RESULT_NOT_SAVED_TEXT =
  'Place details are not saved; search again to see them.';

/**
 * Whether a tool is one whose result carries Google Places content, so a store that keeps tool
 * results for replay must reduce what it keeps (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01).
 */
export function isPlacesContentTool(toolName: string): boolean {
  return toolName === PLACES_SEARCH_TOOL_NAME || toolName === ITINERARY_TOOL_NAME;
}

/**
 * The form of a Places tool's output a store may keep for replay. The output is the words the
 * model read, which hold names, addresses and ratings the place ID is the only part of that a
 * store may keep; a tool that returns no Places content is returned as it came.
 */
export function toolOutputForStorage<T>(toolName: string, output: T): T | string {
  return isPlacesContentTool(toolName) ? PLACES_RESULT_NOT_SAVED_TEXT : output;
}
