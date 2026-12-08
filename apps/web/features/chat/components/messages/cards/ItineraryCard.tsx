'use client';

import { useMemo } from 'react';
import { isAllowedItineraryRouteUrl } from '@agiworkforce/cloud-contracts';
import { CircleAlert, MapPinned, Navigation } from '@agiworkforce/icons';
import { translateUiPlural } from '@agiworkforce/ui';
import { AnswerMap } from '@agiworkforce/unified-chat';
import type { MapStop } from '@agiworkforce/unified-chat/answer-surfaces';
import {
  GOOGLE_MAPS_ATTRIBUTION,
  GOOGLE_PLACES_PROVIDER_ID,
  itineraryDays,
  itineraryPlaceNotice,
  itineraryRouteNotice,
  type ItineraryCardBody,
  type ItineraryRoute,
  type ItineraryStop,
  type ItineraryTravelMode,
  placeIdentityLabel,
  type PlaceIdentity,
} from '@agiworkforce/types';
const STOPS_NOT_CHECKED = 'Stops not checked against live place data.';
const PLACE_NOT_FOUND = 'Not found on the map';
const PLACE_LOOKUP_FAILED = 'Could not be looked up';
const NEW_TAB_HINT = '(opens in a new tab)';
const MAP_APPROXIMATE = 'Map positions are approximate.';

const TRAVEL_MODE_DIRECTIONS: Record<ItineraryTravelMode, string> = {
  walking: 'Walking directions in Google Maps',
  driving: 'Driving directions in Google Maps',
  transit: 'Transit directions in Google Maps',
  bicycling: 'Cycling directions in Google Maps',
};

type ResolvedPlace = Extract<PlaceIdentity, { status: 'resolved' }>;

function isResolved(place: PlaceIdentity | undefined): place is ResolvedPlace {
  return place?.status === 'resolved';
}

function unresolvedLabel(place: PlaceIdentity | undefined): string | null {
  const notice = itineraryPlaceNotice(place);
  return notice === 'lookup_failed'
    ? PLACE_LOOKUP_FAILED
    : notice === 'not_found'
      ? PLACE_NOT_FOUND
      : null;
}

/** A plan drawn without a places provider: every stop is a name the model gave, none was looked up. */
function noStopWasLookedUp(places: readonly PlaceIdentity[]): boolean {
  return (
    places.length > 0 &&
    places.every((place) => place.status === 'unresolved' && place.reason === 'not_looked_up')
  );
}

function routeUnavailableMessage(route: ItineraryRoute): string | null {
  const notice = itineraryRouteNotice(route);
  if (notice === 'missing_places' && route.status === 'unavailable') {
    return translateUiPlural('chat', 'counts.unresolvedStops', route.unresolvedStopCount, {
      one: 'No route, because one place is missing from the map.',
      other: 'No route, because {{count}} places are missing from the map.',
    });
  }
  return notice === 'unavailable' ? 'No route is available for this plan.' : null;
}

const pinBadgeClass =
  'inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums';

export interface ItineraryCardProps {
  body: ItineraryCardBody;
}

/**
 * The stops of a plan, in order, with a route link out. A stop looked up with Google Places is
 * never drawn on a map here, because those terms allow the content only beside Google's own map
 * or with none. A stop nobody looked up may carry the position the model gave, and then the plan
 * is drawn as the map block is, with day buttons from each stop's own day and an Open route link;
 * the card says the positions are approximate.
 */
export function ItineraryCard({ body }: ItineraryCardProps) {
  const resolved = body.places.find(isResolved);
  const attribution = resolved
    ? {
        label:
          resolved.provider === GOOGLE_PLACES_PROVIDER_ID
            ? GOOGLE_MAPS_ATTRIBUTION
            : resolved.attribution.providerLabel,
        url: resolved.attribution.providerUrl,
      }
    : null;
  const routeMessage = routeUnavailableMessage(body.route);
  const days = useMemo(() => itineraryDays(body.stops), [body.stops]);
  const mapStops = useMemo<MapStop[]>(
    () =>
      body.stops.map((stop) => {
        const place = body.places[stop.placeIndex];
        const at = place?.status === 'unresolved' ? place.approximate : undefined;
        return {
          name: placeIdentityLabel(place, ''),
          note: [stop.startTimeLabel, stop.note].filter(Boolean).join('. '),
          lat: at?.lat ?? null,
          lon: at?.lng ?? null,
          day: stop.dayLabel?.trim() || null,
        };
      }),
    [body.places, body.stops],
  );
  const drawsMap = mapStops.some((stop) => stop.lat !== null);
  const routeLegs =
    body.route.status === 'available'
      ? body.route.legs.filter((leg) => isAllowedItineraryRouteUrl(leg.url))
      : [];

  const renderStop = (stop: ItineraryStop) => {
    const place = body.places[stop.placeIndex];
    const unresolved = unresolvedLabel(place);
    return (
      <li key={stop.id} data-testid="itinerary-stop" className="flex gap-2.5">
        <span
          aria-hidden="true"
          className={`${pinBadgeClass} border-[var(--chat-border-strong)] text-[color:var(--chat-text-secondary)]`}
        >
          {stop.pin}
        </span>
        <div className="min-w-0 flex-1">
          {stop.startTimeLabel ? (
            <p className="text-xs tabular-nums text-[color:var(--chat-text-muted)]">
              {stop.startTimeLabel}
            </p>
          ) : null}
          <p className="text-sm font-medium text-[color:var(--chat-text-primary)]">
            {placeIdentityLabel(place, '')}
          </p>
          {isResolved(place) ? (
            place.formattedAddress ? (
              <p className="truncate text-xs text-[color:var(--chat-text-muted)]">
                {place.formattedAddress}
              </p>
            ) : null
          ) : unresolved ? (
            <p className="flex items-center gap-1 text-xs text-[color:var(--chat-text-secondary)]">
              <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              {unresolved}
            </p>
          ) : null}
          {stop.note ? (
            <p className="mt-1 text-sm text-[color:var(--chat-text-secondary)]">{stop.note}</p>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <section
      aria-label={body.title}
      data-testid="interactive-card-itinerary"
      className="my-3 overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)]"
    >
      <div className="px-3 pb-2 pt-3">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-[color:var(--chat-text-primary)]">
          <MapPinned
            className="size-4 shrink-0 text-[color:var(--chat-accent-primary-text)]"
            aria-hidden="true"
          />
          <span className="truncate">{body.title}</span>
        </p>
        <p className="mt-0.5 text-xs text-[color:var(--chat-text-muted)]">{body.region.label}</p>
        {body.summary ? (
          <p className="mt-2 text-sm text-[color:var(--chat-text-secondary)]">{body.summary}</p>
        ) : null}
        {noStopWasLookedUp(body.places) ? (
          <p
            data-testid="itinerary-not-checked"
            className="mt-2 text-sm text-[color:var(--chat-text-secondary)]"
          >
            {STOPS_NOT_CHECKED}
          </p>
        ) : null}
      </div>

      {drawsMap ? (
        <div data-testid="itinerary-stops">
          <AnswerMap
            stops={mapStops}
            streaming={false}
            className="overflow-clip border-t border-[var(--chat-border-subtle)]"
          />
          <p
            data-testid="itinerary-map-approximate"
            className="px-3 pb-2 text-xs text-[color:var(--chat-text-muted)]"
          >
            {MAP_APPROXIMATE}
          </p>
        </div>
      ) : (
        <div data-testid="itinerary-stops" className="flex flex-col gap-4 px-3 py-3">
          {days.map((day) => (
            <section
              key={day.stops[0]!.id}
              aria-label={day.label ?? undefined}
              data-testid="itinerary-day"
            >
              {day.label ? (
                <h4 className="mb-2 text-sm font-semibold text-[color:var(--chat-text-primary)]">
                  {day.label}
                </h4>
              ) : null}
              <ol className="flex flex-col gap-3">{day.stops.map((stop) => renderStop(stop))}</ol>
            </section>
          ))}
        </div>
      )}

      {body.route.status === 'available' && routeLegs.length > 0 ? (
        <div className="px-3 pb-2" data-testid="itinerary-route">
          <p className="text-xs text-[color:var(--chat-text-muted)]">
            {TRAVEL_MODE_DIRECTIONS[body.route.travelMode]}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {routeLegs.map((leg) => (
              <a
                key={leg.url}
                href={leg.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--chat-border-strong)] px-3 text-xs font-medium text-[color:var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
              >
                <Navigation className="size-3.5 shrink-0" aria-hidden="true" />
                {leg.label}
                <span className="sr-only"> {NEW_TAB_HINT}</span>
              </a>
            ))}
          </div>
        </div>
      ) : routeMessage ? (
        <p className="px-3 pb-2 text-xs text-[color:var(--chat-text-secondary)]">{routeMessage}</p>
      ) : null}

      {attribution ? (
        <p
          data-testid="itinerary-attribution"
          className="px-3 pb-3 pt-1 text-xs text-[color:var(--chat-text-muted)]"
        >
          <span translate="no" className="whitespace-nowrap">
            {attribution.label}
          </span>
          {attribution.url ? (
            <>
              {' · '}
              <a
                href={attribution.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                Terms
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}
