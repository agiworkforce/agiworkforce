import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking, View as MockView } from 'react-native';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import { cardForStorage } from '@agiworkforce/cloud-contracts';
import type { InteractiveCard, PlacesCardBody } from '@agiworkforce/types';
import { ASSISTANT_NOTE_HEADING } from '@agiworkforce/unified-chat/place-facts';

const mockExpoImage = jest.fn();
const mockGetAuthHeaders = jest.fn();
const mockOpenUntrustedUrl = jest.fn();
let mockIsDark = false;

jest.mock('expo-image', () => ({
  Image: (props: Record<string, unknown>) => {
    mockExpoImage(props);
    return null;
  },
}));

jest.mock('lucide-react-native', () => {
  const icon = (props: Record<string, unknown>) => <MockView {...props} />;
  return {
    AlertCircle: icon,
    ChevronLeft: icon,
    ChevronRight: icon,
    ExternalLink: icon,
    Globe: icon,
    MapPinned: icon,
    Maximize2: icon,
    Minus: icon,
    Navigation: icon,
    Plus: icon,
    Star: icon,
    X: icon,
  };
});

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: (...args: unknown[]) => mockGetAuthHeaders(...args),
}));

jest.mock('@/lib/safeOpenURL', () => ({
  isInAppBrowsableUrl: jest.requireActual('@/lib/safeOpenURL').isInAppBrowsableUrl,
  openUntrustedUrlInAppBrowser: (...args: unknown[]) => mockOpenUntrustedUrl(...args),
}));

jest.mock('@/src/ui/theme', () => {
  const colors = {
    background: 'colour-background',
    border: 'colour-border',
    surfaceBase: 'colour-base',
    surfaceElevated: 'colour-elevated',
    surfaceOverlay: 'colour-overlay',
    surfaceHover: 'colour-hover',
    scrim: 'colour-scrim',
    teal: 'colour-teal',
    accentText: 'colour-accent-text',
    agentWarning: 'colour-warning',
    agentSuccess: 'colour-success',
    cameraOverlayText: 'colour-overlay-text',
    textMuted: 'colour-muted',
    textPrimary: 'colour-primary',
    textSecondary: 'colour-secondary',
    transparent: 'transparent',
  };
  return {
    useThemeColors: () => colors,
    useTheme: () => ({ colors, isDark: mockIsDark }),
  };
});

import { InteractiveCardBlock } from '../../InteractiveCardBlock';
import * as PlaceDetailSheetModule from '../PlaceDetailSheet';

const TILE_ORIGIN = 'https://app.agi.example/';
const DIRECTIONS_URL = 'https://maps.google.com/?cid=1111';
const WEBSITE_URL = 'https://cafe-one.example/';
const TERMS_URL = 'https://maps.example/terms';

const BODY: PlacesCardBody = {
  query: 'coffee',
  near: 'Austin',
  openNowRequested: true,
  localTime: '7:42 PM',
  attribution: 'Powered by Google',
  termsUrl: TERMS_URL,
  places: [
    {
      placeId: 'place-one',
      name: 'Cafe One',
      address: '100 Congress Ave, Austin',
      rating: 4.6,
      reviewCount: 1234,
      category: 'Cafe',
      priceLevel: 'moderate',
      openNow: true,
      directionsUrl: DIRECTIONS_URL,
      websiteUrl: WEBSITE_URL,
    },
    {
      placeId: 'place-two',
      name: 'Bean Two',
      openNow: false,
    },
  ],
};

function placesCard(body: PlacesCardBody = BODY): InteractiveCard {
  return {
    schemaVersion: 1,
    cardId: 'places-card',
    createdAt: '2026-11-14T12:00:00.000Z',
    fallback: { headline: 'Places for coffee near Austin', text: '1. Cafe One' },
    producedBy: { toolCallId: 'places-call', toolName: 'search_places' },
    recognized: true,
    kind: 'places.v1',
    body,
  };
}

const PHONE: Metrics = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, right: 0, bottom: 34, left: 0 },
};

function PhoneSafeArea({ children }: { children: ReactNode }) {
  return <SafeAreaProvider initialMetrics={PHONE}>{children}</SafeAreaProvider>;
}

function renderPlaces(
  body?: PlacesCardBody,
  canLoadManagedCloudTiles = true,
  assistantText?: string,
) {
  return render(
    <InteractiveCardBlock
      cards={[placesCard(body)]}
      tileBaseUrl={TILE_ORIGIN}
      canLoadManagedCloudTiles={canLoadManagedCloudTiles}
      messageId="msg-places"
      conversationId="conv-places"
      {...(assistantText ? { assistantText } : {})}
    />,
    { wrapper: PhoneSafeArea },
  );
}

const PHOTO_BODY: PlacesCardBody = {
  ...BODY,
  places: [
    {
      ...BODY.places[0]!,
      photos: [
        {
          reference: 'places/one/photos/a',
          attribution: 'Photo by Ana',
          authorUrl: 'https://www.google.com/maps/contrib/9/reviews',
          sourceUrl: 'https://www.google.com/maps/place/?photo=a',
        },
        { reference: 'places/one/photos/b' },
      ],
    },
    BODY.places[1]!,
  ],
};

function imageSources(testID: string) {
  return mockExpoImage.mock.calls
    .map(([props]) => props)
    .filter((props) => props.testID === testID)
    .map((props) => props.source as { uri: string; headers: Record<string, string> });
}

describe('InteractiveCardBlock places card', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsDark = false;
    mockGetAuthHeaders.mockResolvedValue({ Authorization: 'Bearer short-lived-token' });
    mockOpenUntrustedUrl.mockResolvedValue(true);
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the places card with no map, instead of the generic fallback box', () => {
    const { getByTestId, queryByText, getByText, queryByLabelText } = renderPlaces();

    expect(getByTestId('interactive-card-places')).toBeTruthy();
    expect(queryByText('Places for coffee near Austin')).toBeNull();
    expect(getByText('coffee near Austin')).toBeTruthy();
    expect(getByText('Open at 7:42 PM')).toBeTruthy();
    expect(queryByLabelText('Full screen map')).toBeNull();
  });

  it('credits Google Maps in the words its terms require, whatever label the card carries', () => {
    const { getByTestId } = renderPlaces();

    expect(getByTestId('places-card-attribution')).toHaveTextContent('Google Maps');
    expect(getByTestId('places-card-attribution')).not.toHaveTextContent('Powered by');
  });

  it('says Checked with the time when the search did not ask about opening hours', () => {
    const { getByText } = renderPlaces({ ...BODY, openNowRequested: false });

    expect(getByText('Checked 7:42 PM')).toBeTruthy();
  });

  it('lists each place with rating, review count, price, category and open state', () => {
    const { getAllByTestId } = renderPlaces();

    const rows = getAllByTestId('places-list-row');
    expect(rows).toHaveLength(2);
    const first = within(rows[0]!);
    expect(first.getByText('Cafe One')).toBeTruthy();
    expect(first.getByText('4.6')).toBeTruthy();
    expect(first.getByText(`(${(1234).toLocaleString()})`)).toBeTruthy();
    expect(first.getByText('$$ · Cafe')).toBeTruthy();
    expect(first.getByText('Open')).toHaveStyle({ color: 'colour-success' });
    const second = within(rows[1]!);
    expect(second.getByText('Bean Two')).toBeTruthy();
    expect(second.getByText('Closed')).toHaveStyle({ color: 'colour-secondary' });
  });

  it('opens the provider terms from the footer', () => {
    const { getByLabelText } = renderPlaces();

    fireEvent.press(getByLabelText('Terms'));
    expect(mockOpenUntrustedUrl).toHaveBeenLastCalledWith(TERMS_URL);
  });

  it('says no places matched when the search returned none', () => {
    const { getByTestId, queryByTestId } = renderPlaces({ ...BODY, places: [] });

    expect(getByTestId('places-card-empty')).toHaveTextContent('No places matched this search.');
    expect(queryByTestId('places-card-list')).toBeNull();
    expect(mockGetAuthHeaders).not.toHaveBeenCalled();
  });

  it('shows the place facts, address and Google directions in the details sheet', () => {
    const { getAllByTestId, getByTestId } = renderPlaces();

    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    const sheet = within(getByTestId('places-detail-sheet'));
    expect(sheet.getByText('Cafe One')).toBeTruthy();
    expect(sheet.getByText('4.6')).toBeTruthy();
    expect(sheet.getByText('$$ · Cafe')).toBeTruthy();
    expect(sheet.getByText('100 Congress Ave, Austin').props.selectable).toBe(true);
    expect(sheet.getByText('Google Maps')).toBeTruthy();

    fireEvent.press(sheet.getByLabelText('Directions'));
    expect(mockOpenUntrustedUrl).toHaveBeenLastCalledWith(DIRECTIONS_URL);
    fireEvent.press(sheet.getByLabelText('Website'));
    expect(mockOpenUntrustedUrl).toHaveBeenLastCalledWith(WEBSITE_URL);
    expect(sheet.queryByLabelText('Open in Maps')).toBeNull();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('opens Google Maps for a place whatever map the owner prefers, never Apple Maps with its coordinates', () => {
    const { getAllByTestId, getByTestId } = renderPlaces();

    fireEvent.press(getAllByTestId('places-list-row')[1]!);
    fireEvent.press(within(getByTestId('places-detail-sheet')).getByLabelText('Directions'));

    const url = new URL(String(mockOpenUntrustedUrl.mock.calls.at(-1)?.[0]));
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('query_place_id')).toBe('place-two');
    expect(url.searchParams.get('query')).toBe('coffee near Austin');
    expect(url.toString()).not.toContain('apple.com');
  });

  it('steps to the next and previous place and closes the sheet', () => {
    const { getAllByTestId, getByTestId, queryByTestId } = renderPlaces();

    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    fireEvent.press(within(getByTestId('places-detail-sheet')).getByLabelText('Next place'));
    expect(within(getByTestId('places-detail-sheet')).getByText('Bean Two')).toBeTruthy();
    fireEvent.press(within(getByTestId('places-detail-sheet')).getByLabelText('Next place'));
    expect(within(getByTestId('places-detail-sheet')).getByText('Cafe One')).toBeTruthy();
    fireEvent.press(within(getByTestId('places-detail-sheet')).getByLabelText('Previous place'));
    expect(within(getByTestId('places-detail-sheet')).getByText('Bean Two')).toBeTruthy();

    fireEvent.press(
      within(getByTestId('places-detail-sheet')).getByLabelText('Close place details'),
    );
    expect(queryByTestId('places-detail-sheet')).toBeNull();
  });

  it('hides the pagination for a single place', () => {
    const { getAllByTestId, getByTestId } = renderPlaces({ ...BODY, places: [BODY.places[0]!] });

    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    const sheet = within(getByTestId('places-detail-sheet'));
    expect(sheet.queryByLabelText('Next place')).toBeNull();
    expect(sheet.queryByText('1 of 1')).toBeNull();
  });

  it('shows each place photo as its list thumbnail through the first-party photo proxy with the bearer header', async () => {
    const { getAllByTestId } = renderPlaces(PHOTO_BODY);

    await waitFor(() => expect(imageSources('places-list-photo')).not.toHaveLength(0));
    expect(imageSources('places-list-photo').at(-1)).toEqual({
      uri: 'https://app.agi.example/api/maps/place-photo?ref=places%2Fone%2Fphotos%2Fa&w=160',
      headers: { Authorization: 'Bearer short-lived-token' },
    });
    expect(
      within(getAllByTestId('places-list-row')[1]!).getByTestId('places-photo-placeholder'),
    ).toBeTruthy();
  });

  it('falls back to the pin square when a thumbnail fails to load', async () => {
    const { getAllByTestId } = renderPlaces(PHOTO_BODY);

    await waitFor(() => expect(imageSources('places-list-photo')).not.toHaveLength(0));
    const thumbnail = mockExpoImage.mock.calls
      .map(([props]) => props)
      .filter((props) => props.testID === 'places-list-photo')
      .at(-1)!;
    act(() => (thumbnail.onError as () => void)());
    expect(
      within(getAllByTestId('places-list-row')[0]!).getByTestId('places-photo-placeholder'),
    ).toBeTruthy();
  });

  it('pages through the place photos in the details sheet, crediting the author and linking the photo', async () => {
    const { getAllByTestId, getByTestId } = renderPlaces(PHOTO_BODY);

    await waitFor(() => expect(imageSources('places-list-photo')).not.toHaveLength(0));
    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    const sheet = within(getByTestId('places-detail-sheet'));
    fireEvent(sheet.getByTestId('places-photo-frame'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 361, height: 160 } },
    });
    const detailSources = imageSources('places-detail-photo');
    expect(detailSources.map((source) => source.uri)).toEqual(
      expect.arrayContaining([
        'https://app.agi.example/api/maps/place-photo?ref=places%2Fone%2Fphotos%2Fa&w=640',
        'https://app.agi.example/api/maps/place-photo?ref=places%2Fone%2Fphotos%2Fb&w=640',
      ]),
    );
    expect(detailSources.at(-1)?.headers).toEqual({ Authorization: 'Bearer short-lived-token' });
    expect(sheet.getByLabelText('Show photo 1 of 2')).toBeSelected();

    fireEvent.press(sheet.getByText('Photo by Ana'));
    expect(mockOpenUntrustedUrl).toHaveBeenLastCalledWith(
      'https://www.google.com/maps/contrib/9/reviews',
    );
    fireEvent.press(sheet.getByText('View on Google Maps'));
    expect(mockOpenUntrustedUrl).toHaveBeenLastCalledWith(
      'https://www.google.com/maps/place/?photo=a',
    );

    fireEvent(sheet.getByTestId('places-photo-pager'), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 361, y: 0 } },
    });
    expect(sheet.getByLabelText('Show photo 2 of 2')).toBeSelected();
  });

  it('never asks for place photos outside Managed Cloud', () => {
    const { getAllByTestId, getByTestId } = renderPlaces(PHOTO_BODY, false);

    const row = getAllByTestId('places-list-row')[0]!;
    expect(within(row).getByTestId('places-photo-placeholder')).toBeTruthy();
    fireEvent.press(row);
    expect(
      within(getByTestId('places-detail-sheet')).getByTestId('places-photo-placeholder'),
    ).toBeTruthy();
    expect(mockExpoImage).not.toHaveBeenCalled();
    expect(mockGetAuthHeaders).not.toHaveBeenCalled();
  });

  it('quotes what the answer said about the selected place under About, from this answer', () => {
    const { getAllByTestId, getByTestId } = renderPlaces(
      BODY,
      true,
      'Here are two spots.\n\n- **Cafe One** roasts its own beans and opens early. Bean Two is quieter.',
    );

    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    const note = within(getByTestId('places-assistant-note'));
    expect(note.getByText('About, from this answer')).toBeTruthy();
    expect(note.getByText(ASSISTANT_NOTE_HEADING)).toBeTruthy();
    expect(PlaceDetailSheetModule).not.toHaveProperty('ASSISTANT_NOTE_HEADING');
    expect(note.getByText('Cafe One roasts its own beans and opens early.')).toBeTruthy();
  });

  it('shows no note when the answer never names the place', () => {
    const { getAllByTestId, queryByTestId } = renderPlaces(BODY, true, 'Nothing specific here.');

    fireEvent.press(getAllByTestId('places-list-row')[0]!);
    expect(queryByTestId('places-assistant-note')).toBeNull();
  });

  it('reads back from storage as place links only, with nothing Google returned', () => {
    const stored = cardForStorage(placesCard());
    if (!stored.recognized || stored.kind !== 'places.v1') throw new Error('not a places card');
    const { getAllByTestId, getByTestId, queryByText } = renderPlaces(stored.body);

    expect(queryByText('Cafe One')).toBeNull();
    expect(queryByText('100 Congress Ave, Austin')).toBeNull();
    const rows = getAllByTestId('places-stored-row');
    expect(rows).toHaveLength(2);
    expect(getByTestId('places-card-stored')).toHaveTextContent(
      'Place details are not saved with the chat. Ask again to see them.',
    );
    fireEvent.press(rows[0]!);
    const url = new URL(String(mockOpenUntrustedUrl.mock.calls.at(-1)?.[0]));
    expect(url.searchParams.get('query_place_id')).toBe('place-one');
    expect(getByTestId('places-card-attribution')).toHaveTextContent('Google Maps');
  });
});
