'use client';

import { MapPinned } from '@agiworkforce/icons';
import { GOOGLE_MAPS_ATTRIBUTION, type PlacesCardBody } from '@agiworkforce/types';
import { PlaceRow } from './map/PlaceRow';

export const PLACES_EMPTY_MESSAGE = 'No places matched this search.';
export const PLACES_STORED_MESSAGE =
  'Place details are not saved with the chat. Ask again to see them.';

export interface PlacesCardProps {
  body: PlacesCardBody;
  assistantText?: string;
}

/**
 * Places from Google Maps are shown as a list with links out, never on a map of ours: Google's
 * terms allow its place content beside its own map or with no map at all, and the maps this app
 * draws are not Google's. The card's attribution is the words Google requires, whatever label
 * an older card carries.
 */
export function PlacesCard({ body, assistantText }: PlacesCardProps) {
  const places = body.places;
  const scope = body.near ? `${body.query} near ${body.near}` : body.query;
  const stored = places.length > 0 && places.every((place) => !place.name);

  return (
    <section
      aria-label={`Places for ${scope}`}
      data-testid="interactive-card-places"
      className="relative my-3 overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 pb-2 pt-3">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-[color:var(--chat-text-primary)]">
          <MapPinned
            className="size-4 shrink-0 text-[color:var(--chat-accent-primary-text)]"
            aria-hidden="true"
          />
          <span className="truncate">{scope}</span>
        </p>
        {body.localTime && !stored ? (
          <p className="text-xs text-[color:var(--chat-text-muted)]">
            {body.openNowRequested ? 'Open at' : 'Checked'} {body.localTime}
          </p>
        ) : null}
      </div>

      {places.length === 0 ? (
        <p
          data-testid="places-card-empty"
          className="px-3 pb-1 text-sm text-[color:var(--chat-text-secondary)]"
        >
          {PLACES_EMPTY_MESSAGE}
        </p>
      ) : (
        <ol data-testid="places-card-list" className="flex flex-col gap-2 px-3 pb-1">
          {places.map((place, index) => (
            <li key={place.placeId}>
              <PlaceRow place={place} index={index} scope={scope} assistantText={assistantText} />
            </li>
          ))}
        </ol>
      )}

      {stored ? (
        <p
          data-testid="places-card-stored"
          className="px-3 pb-1 pt-2 text-xs text-[color:var(--chat-text-secondary)]"
        >
          {PLACES_STORED_MESSAGE}
        </p>
      ) : null}

      <p
        data-testid="places-card-attribution"
        className="px-3 pb-3 pt-3 text-xs text-[color:var(--chat-text-muted)] sm:pt-2"
      >
        <span translate="no" className="whitespace-nowrap">
          {GOOGLE_MAPS_ATTRIBUTION}
        </span>
        {body.termsUrl ? (
          <>
            {' · '}
            <a
              href={body.termsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              Terms
            </a>
          </>
        ) : null}
      </p>
    </section>
  );
}
