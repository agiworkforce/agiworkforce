import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { cardForStorage, parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import type { PlacesCardBody } from '@agiworkforce/types';
import { PLACES_EMPTY_MESSAGE, PLACES_STORED_MESSAGE, PlacesCard } from './PlacesCard';

const BODY: PlacesCardBody = {
  query: 'best coffee',
  near: 'Union Square San Francisco',
  openNowRequested: true,
  localTime: 'Fri, Sep 05, 2026, 09:14',
  attribution: 'Powered by Google',
  termsUrl: 'https://www.google.com/help/terms_maps/',
  places: [
    {
      placeId: 'place-one',
      name: 'Blue Bottle Coffee',
      address: '66 Mint St, San Francisco',
      rating: 4.5,
      reviewCount: 1204,
      category: 'Coffee shop',
      priceLevel: 'moderate',
      openNow: true,
      directionsUrl: 'https://maps.google.com/?cid=123',
      websiteUrl: 'https://bluebottle.example.com',
      photos: [
        {
          reference: 'places/one/photos/a',
          attribution: 'A Google User',
          authorUrl: 'https://www.google.com/maps/contrib/1/reviews',
          sourceUrl: 'https://www.google.com/maps/place/?photo=a',
        },
        { reference: 'places/one/photos/b' },
      ],
    },
    {
      placeId: 'place-two',
      name: 'Sightglass Coffee',
      rating: 4.2,
      reviewCount: 860,
      category: 'Espresso bar',
      openNow: false,
    },
  ],
};

function storedBody(): PlacesCardBody {
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: 1,
      cardId: 'c1',
      kind: 'places.v1',
      createdAt: '2026-11-28T10:00:00.000Z',
      fallback: { headline: 'Places for best coffee', text: '1. Blue Bottle Coffee (rated 4.5)' },
      producedBy: { toolCallId: 'c1', toolName: 'search_places' },
      body: BODY,
    },
  });
  if (!card?.recognized || card.kind !== 'places.v1') throw new Error('not a places card');
  const stored = cardForStorage(card);
  if (!stored.recognized || stored.kind !== 'places.v1') throw new Error('not a places card');
  return stored.body;
}

describe('PlacesCard', () => {
  it('lists every place with no map, and says whose content it is in the words Google requires', () => {
    const { container } = render(<PlacesCard body={BODY} />);

    expect(screen.getAllByTestId('places-list-card')).toHaveLength(2);
    expect(
      container.querySelector('.leaflet-container, [data-testid="places-map-canvas"]'),
    ).toBeNull();
    const attribution = screen.getByTestId('places-card-attribution');
    const words = within(attribution).getByText('Google Maps');
    expect(words.getAttribute('translate')).toBe('no');
    expect(attribution.textContent).not.toContain('Powered by');
    expect(screen.getByText('Open')).toBeTruthy();
    expect(screen.getByText('Closed')).toBeTruthy();
  });

  it('opens a place to its details, directions out and the photo credit with both links', () => {
    render(<PlacesCard body={BODY} />);

    fireEvent.click(screen.getAllByTestId('places-list-card')[0] as HTMLElement);

    expect(screen.getByText('66 Mint St, San Francisco')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Directions' }).getAttribute('href')).toBe(
      'https://maps.google.com/?cid=123',
    );
    expect(screen.getByRole('link', { name: 'Website' }).getAttribute('href')).toBe(
      'https://bluebottle.example.com',
    );
    const credit = screen.getByTestId('places-photo-credit');
    expect(within(credit).getByRole('link', { name: 'A Google User' }).getAttribute('href')).toBe(
      'https://www.google.com/maps/contrib/1/reviews',
    );
    expect(within(credit).getByRole('link', { name: 'View on Google Maps' })).toBeTruthy();
  });

  it('builds the directions link from the place id when Google sent none', () => {
    render(<PlacesCard body={BODY} />);

    fireEvent.click(screen.getAllByTestId('places-list-card')[1] as HTMLElement);

    const href = screen.getByRole('link', { name: 'Directions' }).getAttribute('href') ?? '';
    const url = new URL(href);
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('query_place_id')).toBe('place-two');
    expect(url.searchParams.get('query')).toBe('best coffee near Union Square San Francisco');
  });

  it('shows the assistant note from the answer, labelled as such', () => {
    render(
      <PlacesCard
        body={BODY}
        assistantText={'**Blue Bottle Coffee** pours the cleanest filter on the block. Go early.'}
      />,
    );

    fireEvent.click(screen.getAllByTestId('places-list-card')[0] as HTMLElement);

    expect(screen.getByText('About, from this answer')).toBeTruthy();
    expect(
      screen.getByText('Blue Bottle Coffee pours the cleanest filter on the block.'),
    ).toBeTruthy();
  });

  it('keeps the photo square on a place with no photo, so the rows line up', () => {
    render(<PlacesCard body={BODY} />);

    expect(screen.getAllByTestId('places-photo-placeholder')).toHaveLength(1);
    const withoutPhoto = screen.getAllByTestId('places-list-card')[1] as HTMLElement;
    expect(withoutPhoto.querySelector('[data-testid="places-photo-placeholder"]')).not.toBeNull();
  });

  it('says plainly that nothing matched', () => {
    render(<PlacesCard body={{ ...BODY, places: [] }} />);

    expect(screen.getByTestId('places-card-empty')).toHaveTextContent(PLACES_EMPTY_MESSAGE);
  });

  it('reads back from storage as place links only, with no name, address, rating or photo', () => {
    const body = storedBody();
    render(<PlacesCard body={body} />);

    expect(screen.queryByText('Blue Bottle Coffee')).toBeNull();
    expect(screen.queryByText('66 Mint St, San Francisco')).toBeNull();
    expect(screen.queryByText('4.5')).toBeNull();
    const rows = screen.getAllByTestId('places-stored-row');
    expect(rows).toHaveLength(2);
    const url = new URL(rows[1]!.getAttribute('href') ?? '');
    expect(url.searchParams.get('query_place_id')).toBe('place-two');
    expect(screen.getByTestId('places-card-stored')).toHaveTextContent(PLACES_STORED_MESSAGE);
    expect(screen.getByTestId('places-card-attribution').textContent).toContain('Google Maps');
  });
});
