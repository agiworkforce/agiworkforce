'use client';

import { useEffect, useState } from 'react';
import type { PlacesCardPhoto } from '@agiworkforce/types';
import { placePhotoUrl, PLACE_PHOTO_DETAIL_WIDTH_PX } from '@agiworkforce/cloud-contracts';
import { cn } from '@shared/lib/utils';

interface PlacePhotoCarouselProps {
  photos: readonly PlacesCardPhoto[];
  placeName: string;
}

const CREDIT_LINK_CLASS = 'underline underline-offset-2';

/**
 * A photo is shown with its author, linked to their Google Maps profile when Google sent one,
 * and a link to the photo itself on Google Maps, because Google's terms require both wherever
 * a photo is shown larger than a thumbnail.
 */
export function PlacePhotoCarousel({ photos, placeName }: PlacePhotoCarouselProps) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setIndex(0);
  }, [placeName]);

  const current = photos[index];
  if (!current || photos.every((photo) => failed[photo.reference])) return null;
  const currentFailed = failed[current.reference] === true;

  return (
    <div>
      <div className="relative overflow-hidden rounded-lg">
        {currentFailed ? (
          <div className="grid h-24 w-full place-items-center bg-[var(--chat-surface-hover)] text-sm text-[color:var(--chat-text-secondary)]">
            Photo unavailable
          </div>
        ) : (
          <img
            src={placePhotoUrl(current.reference, PLACE_PHOTO_DETAIL_WIDTH_PX)}
            alt={`Photo of ${placeName}`}
            loading="lazy"
            decoding="async"
            onError={() => setFailed((state) => ({ ...state, [current.reference]: true }))}
            className="h-32 w-full bg-[var(--chat-surface-hover)] object-cover"
          />
        )}
        {photos.length > 1 ? (
          <div className="absolute inset-x-0 bottom-0 flex justify-center">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo.reference}
                type="button"
                onClick={() => setIndex(photoIndex)}
                aria-label={`Show photo ${photoIndex + 1} of ${photos.length}`}
                aria-current={photoIndex === index}
                className="grid size-7 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 rounded-full border border-[var(--chat-border-strong)] transition-colors',
                    photoIndex === index
                      ? 'bg-[var(--chat-accent-primary)]'
                      : 'bg-[var(--chat-surface-elevated)]',
                  )}
                />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {!currentFailed && (current.attribution || current.sourceUrl) ? (
        <p
          data-testid="places-photo-credit"
          className="mt-1 text-xs text-[color:var(--chat-text-muted)]"
        >
          {current.attribution ? (
            <>
              Photo:{' '}
              {current.authorUrl ? (
                <a
                  href={current.authorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={CREDIT_LINK_CLASS}
                >
                  {current.attribution}
                </a>
              ) : (
                current.attribution
              )}
            </>
          ) : null}
          {current.attribution && current.sourceUrl ? ' · ' : null}
          {current.sourceUrl ? (
            <a
              href={current.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={CREDIT_LINK_CLASS}
            >
              View on Google Maps
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
