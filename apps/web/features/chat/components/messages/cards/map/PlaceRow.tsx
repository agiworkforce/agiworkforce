'use client';

import { useState } from 'react';
import { ExternalLink, Globe, MapPinned, Navigation, Star } from '@agiworkforce/icons';
import type { PlacesCardPlace } from '@agiworkforce/types';
import {
  googleMapsPlaceUrl,
  placePhotoUrl,
  PLACE_PHOTO_THUMBNAIL_WIDTH_PX,
} from '@agiworkforce/cloud-contracts';
import { cn } from '@shared/lib/utils';
import {
  ASSISTANT_NOTE_HEADING,
  assistantNoteForPlace,
  openNowLabel,
  placeSummaryLine,
  ratingLabel,
  reviewCountLabel,
} from '@agiworkforce/unified-chat/place-facts';
import { PlacePhotoCarousel } from './PlacePhotoCarousel';

interface PlaceRowProps {
  place: PlacesCardPlace;
  index: number;
  scope: string;
  assistantText: string | undefined;
}

const LINK_CLASS =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--chat-border)] px-2.5 text-sm font-medium text-[color:var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)]';

/**
 * One place. While the search is on screen the row opens to its details; once the card has been
 * stored only the place ID is left, so the row is a link that opens the place in Google Maps.
 */
export function PlaceRow({ place, index, scope, assistantText }: PlaceRowProps) {
  const [open, setOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  if (!place.name) {
    return (
      <a
        href={googleMapsPlaceUrl(place.placeId, scope)}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="places-stored-row"
        className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[var(--chat-border-strong)] p-2 text-sm font-medium text-[color:var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)]"
      >
        <span>Place {index + 1}</span>
        <span className="inline-flex items-center gap-1 text-xs text-[color:var(--chat-text-secondary)]">
          Open in Google Maps
          <ExternalLink className="size-3" aria-hidden="true" />
        </span>
      </a>
    );
  }

  const photo = place.photos?.[0];
  const rating = ratingLabel(place.rating);
  const reviews = reviewCountLabel(place.reviewCount);
  const hours = openNowLabel(place.openNow);
  const summary = placeSummaryLine(place);
  const note = assistantNoteForPlace(assistantText, place.name);
  const directionsUrl = place.directionsUrl ?? googleMapsPlaceUrl(place.placeId, scope);
  const detailsId = `place-details-${place.placeId}`;

  return (
    <div
      data-testid="places-row"
      className={cn(
        'rounded-xl border bg-[var(--chat-surface-elevated)]',
        open ? 'border-[var(--chat-accent-primary)]' : 'border-[var(--chat-border-strong)]',
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={detailsId}
        data-testid="places-list-card"
        className="flex w-full items-center gap-2.5 rounded-xl p-2 text-start transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
      >
        {photo && !photoFailed ? (
          <img
            src={placePhotoUrl(photo.reference, PLACE_PHOTO_THUMBNAIL_WIDTH_PX)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="size-12 shrink-0 rounded-lg bg-[var(--chat-surface-hover)] object-cover"
          />
        ) : (
          <span
            data-testid="places-photo-placeholder"
            className="grid size-12 shrink-0 place-items-center rounded-lg bg-[var(--chat-surface-hover)]"
          >
            <MapPinned
              className="size-5 text-[color:var(--chat-text-secondary)]"
              aria-hidden="true"
            />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-[color:var(--chat-text-primary)]">
            {place.name}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-xs text-[color:var(--chat-text-secondary)]">
            {rating ? (
              <>
                <Star
                  className="size-3 shrink-0 text-[color:var(--chat-warning)]"
                  fill="currentColor"
                  aria-hidden="true"
                />
                <span className="font-medium text-[color:var(--chat-text-primary)]">{rating}</span>
                {reviews ? <span className="shrink-0">{reviews}</span> : null}
              </>
            ) : null}
            {summary ? <span className="truncate">{summary}</span> : null}
          </span>
          {hours ? (
            <span
              className={cn(
                'mt-0.5 block text-xs font-medium',
                place.openNow ? 'text-success-text' : 'text-[color:var(--chat-text-secondary)]',
              )}
            >
              {hours}
            </span>
          ) : null}
        </span>
      </button>

      {open ? (
        <div id={detailsId} data-testid="places-detail" className="space-y-2 px-2 pb-2">
          {place.photos && place.photos.length > 0 ? (
            <PlacePhotoCarousel photos={place.photos} placeName={place.name} />
          ) : null}
          {place.address ? (
            <p className="text-sm text-[color:var(--chat-text-secondary)]">{place.address}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--chat-accent-primary)] px-2.5 text-sm font-medium text-[color:var(--chat-accent-on-primary)] transition-opacity hover:opacity-90"
            >
              <Navigation className="size-3.5" aria-hidden="true" />
              Directions
            </a>
            {place.websiteUrl ? (
              <a
                href={place.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK_CLASS}
              >
                <Globe className="size-3.5" aria-hidden="true" />
                Website
              </a>
            ) : null}
          </div>
          {note ? (
            <div className="rounded-lg bg-[var(--chat-surface-hover)] p-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[color:var(--chat-text-secondary)]">
                {ASSISTANT_NOTE_HEADING}
              </p>
              <p className="mt-1 text-sm text-[color:var(--chat-text-primary)]">{note}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
