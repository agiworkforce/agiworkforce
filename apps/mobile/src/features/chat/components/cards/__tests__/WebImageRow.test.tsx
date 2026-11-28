import { fireEvent, render } from '@testing-library/react-native';
import { View } from 'react-native';
import { placeWebImageRows, type InteractiveCard } from '@agiworkforce/types';

const mockOpenUrl = jest.fn();

jest.mock('expo-image', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    Image: ({ source, onError }: { source: { uri: string }; onError?: () => void }) => (
      <MockView testID={`photo:${source.uri}`} onError={onError} />
    ),
  };
});

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: jest.fn(() => Promise.resolve({})),
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: (url: string) => mockOpenUrl(url),
}));

import { InteractiveCardBlock } from '../../InteractiveCardBlock';
import { renderMarkdownContent } from '../../MessageContentRenderer';
import { MOBILE_INTERACTIVE_CARD_CAPABILITY } from '../../../utils/clarifyCard';
import { webImageRowBodies } from '../webImages';

const FIRST = 'https://img.example.com/a.jpg';
const SECOND = 'https://cdn.example.org/b.jpg';

const CARD = {
  schemaVersion: 1,
  cardId: 'call_img',
  kind: 'web-images.v1',
  recognized: true,
  createdAt: '2026-11-27T10:00:00.000Z',
  fallback: { headline: 'Photos of Kyoto', text: 'Photos of Kyoto' },
  producedBy: { toolCallId: 'call_img', toolName: 'search_images' },
  body: {
    query: 'Kyoto',
    title: 'Day 1: Kyoto temples',
    images: [
      {
        imageUrl: FIRST,
        sourceUrl: 'https://www.travel.example.com/kyoto',
        title: 'Fushimi Inari',
      },
      { imageUrl: SECOND, sourceUrl: 'https://photos.example.org/temple', title: 'Kinkaku-ji' },
      {
        imageUrl: 'http://insecure.example.com/c.jpg',
        sourceUrl: 'https://x.example.com',
        title: 'Skipped',
      },
    ],
  },
} as InteractiveCard;

function renderBlock(assistantText?: string) {
  return render(
    <InteractiveCardBlock
      cards={[CARD]}
      tileBaseUrl="https://app.agi.example/"
      canLoadManagedCloudTiles={false}
      messageId="msg"
      conversationId="conv"
      {...(assistantText ? { assistantText } : {})}
    />,
  );
}

describe('WebImageRow', () => {
  beforeEach(() => mockOpenUrl.mockClear());

  it('is advertised as a card kind the app renders', () => {
    expect(MOBILE_INTERACTIVE_CARD_CAPABILITY.supported).toContain('web-images.v1');
  });

  it('shows no caption and keeps the row title as its accessible label', () => {
    const screen = renderBlock();
    expect(screen.queryByText('Day 1: Kyoto temples')).toBeNull();
    expect(screen.getByLabelText('Photos: Day 1: Kyoto temples')).toBeTruthy();
  });

  it('draws a tile per https photo with its title and source site', () => {
    const screen = renderBlock();
    expect(screen.getAllByTestId('web-image-tile')).toHaveLength(2);
    expect(screen.getByLabelText('Fushimi Inari')).toBeTruthy();
    expect(screen.getByText('travel.example.com')).toBeTruthy();
    expect(screen.getByText('photos.example.org')).toBeTruthy();
    expect(screen.queryByLabelText('Skipped')).toBeNull();
  });

  it('drops a tile whose image fails to load', () => {
    const screen = renderBlock();
    fireEvent(screen.getByTestId(`photo:${FIRST}`), 'error');
    expect(screen.getAllByTestId('web-image-tile')).toHaveLength(1);
    expect(screen.queryByText('travel.example.com')).toBeNull();
    fireEvent(screen.getByTestId(`photo:${SECOND}`), 'error');
    expect(screen.queryByTestId('web-image-row')).toBeNull();
  });

  it('opens a larger view with a Visit action for the source page', () => {
    const screen = renderBlock();
    fireEvent.press(screen.getByLabelText('Kinkaku-ji'));
    expect(screen.getByTestId('web-image-viewer')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Visit photos.example.org'));
    expect(mockOpenUrl).toHaveBeenCalledWith('https://photos.example.org/temple');
  });

  it('leads the answer when the text does not place it', () => {
    expect(renderBlock('Three days in Kyoto.').getByTestId('web-image-row')).toBeTruthy();
  });

  it('is left out of the card block once the answer places it', () => {
    const screen = renderBlock(`## Day 1\n\n![Kyoto](${FIRST})\n\nVisit the shrine.`);
    expect(screen.queryByTestId('web-image-row')).toBeNull();
  });

  it('puts a row the answer left unplaced under its day instead of the card block', () => {
    const markdown =
      '**Day 1: Kyoto temples and shrines**\n\nVisit the shrine.\n\n**Day 2: Nara**\n\nDeer park.';
    expect(renderBlock(markdown).queryByTestId('web-image-row')).toBeNull();
    const placed = placeWebImageRows(markdown, [CARD]);
    expect(placed.indexOf(FIRST)).toBeGreaterThan(placed.indexOf('Day 1'));
    expect(placed.indexOf(FIRST)).toBeLessThan(placed.indexOf('Day 2'));
    const screen = render(
      <View>
        {renderMarkdownContent(placed, undefined, { webImageRows: webImageRowBodies([CARD]) })}
      </View>,
    );
    expect(screen.getAllByTestId('web-image-tile')).toHaveLength(2);
  });

  it('renders the row in place of the placement line', () => {
    const markdown = `## Day 1\n\n![Kyoto](${FIRST})\n\nVisit the shrine.`;
    const screen = render(
      <View>
        {renderMarkdownContent(markdown, undefined, {
          webImageRows: webImageRowBodies([CARD]),
        })}
      </View>,
    );
    expect(screen.getAllByTestId('web-image-tile')).toHaveLength(2);
    expect(screen.getByText('Visit the shrine.')).toBeTruthy();
    expect(screen.queryByText('Kyoto')).toBeNull();
    expect(screen.queryByText('Day 1: Kyoto temples')).toBeNull();
    expect(screen.queryByText('Load image')).toBeNull();
  });

  it('renders an ordinary image line as before when no row matches', () => {
    const screen = render(
      <View>
        {renderMarkdownContent('![Other](https://other.example.com/x.jpg)', undefined, {
          webImageRows: webImageRowBodies([CARD]),
        })}
      </View>,
    );
    expect(screen.queryByTestId('web-image-row')).toBeNull();
  });
});
