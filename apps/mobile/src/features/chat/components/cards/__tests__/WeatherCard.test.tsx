import { render, within } from '@testing-library/react-native';
import {
  WEATHER_ICON_KEYS,
  WEATHER_TOOL_NAME,
  weatherAnswerUiBody,
  type InteractiveCard,
  type WeatherCardContent,
} from '@agiworkforce/types';

jest.mock('expo-image', () => ({ Image: () => null }));

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: jest.fn(() => Promise.resolve({})),
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: jest.fn(),
}));

import { InteractiveCardBlock } from '../../InteractiveCardBlock';
import { WEATHER_DAYS_LABEL, WEATHER_HOURLY_LABEL, WEATHER_ICONS } from '../WeatherCard';

const FULL: WeatherCardContent = {
  title: 'Chicago weather for Saturday, November 28',
  placeLine: 'Chicago, Illinois · Tomorrow',
  conditions: 'Partly cloudy',
  high: { primary: '49°F', secondary: '9°C' },
  low: { primary: '33°F', secondary: '1°C' },
  now: null,
  dayRain: '9%',
  nightRain: '20%',
  rain: null,
  wind: 'SW, up to 18 mph',
  sunrise: '6:55 AM',
  sunset: '4:21 PM',
  hours: [
    { time: '9 AM', conditions: 'Clear', temperature: '39°F' },
    { time: '12 PM', conditions: 'Overcast', temperature: '40°F' },
    { time: '3 PM', conditions: 'Overcast', temperature: '42°F' },
    { time: '6 PM', conditions: 'Clear', temperature: '43°F' },
    { time: '9 PM', conditions: 'Overcast', temperature: '45°F' },
  ],
  days: [
    {
      label: 'Sun, Nov 29',
      conditions: 'Light rain',
      high: '46°F',
      low: '36°F',
      rainChance: '85%',
    },
  ],
  source: 'Forecast from Open-Meteo, updated 11:30 AM.',
};

function weatherCard(body: unknown, cardId = 'call_w'): InteractiveCard {
  return {
    schemaVersion: 1,
    cardId,
    kind: 'answer-ui.v1',
    recognized: true,
    createdAt: '2026-11-27T17:30:00.000Z',
    fallback: { headline: 'Chicago weather', text: 'Sat, Nov 28: Partly cloudy, 49°F / 33°F' },
    producedBy: { toolCallId: cardId, toolName: WEATHER_TOOL_NAME },
    body,
  } as InteractiveCard;
}

const OLD_CARD = weatherCard(
  {
    title: 'Weather in Chicago, Illinois, United States',
    blocks: [
      {
        type: 'card',
        id: 'day_20261128',
        title: 'Sat, Nov 28',
        subtitle: 'Overcast',
        blocks: [{ type: 'text', id: 'day_20261128_text', markdown: '**48°F** / 33°F' }],
      },
      { type: 'text', id: 'now', markdown: '**Now** 41°F, overcast' },
      {
        type: 'text',
        id: 'source',
        markdown: 'Forecast from Open-Meteo, as of 2026-11-27 11:30 local time.',
      },
    ],
  },
  'call_old',
);

function renderBlock(cards: InteractiveCard[]) {
  return render(
    <InteractiveCardBlock
      cards={cards}
      tileBaseUrl="https://app.agi.example/"
      canLoadManagedCloudTiles={false}
      messageId="msg"
      conversationId="conv"
    />,
  );
}

function iconsIn(node: Parameters<typeof within>[0]): string[] {
  return within(node)
    .queryAllByTestId(/^weather-icon-/)
    .map((icon) => String(icon.props.testID).replace('weather-icon-', ''));
}

describe('WeatherCard on the phone', () => {
  it('has a drawn icon for every condition the contract names', () => {
    expect(Object.keys(WEATHER_ICONS).sort()).toEqual([...WEATHER_ICON_KEYS].sort());
  });

  it('draws the asked day with its icon, both units, the facts and a visible hourly strip', () => {
    const screen = renderBlock([weatherCard(weatherAnswerUiBody(FULL))]);
    const card = screen.getByTestId('weather-card');
    expect(screen.queryByTestId('answer-ui-card')).toBeNull();

    expect(within(card).getByText('Chicago weather for Saturday, November 28')).toBeTruthy();
    expect(within(card).getByText('Chicago, Illinois · Tomorrow')).toBeTruthy();
    expect(within(card).getByTestId('weather-temperatures').props.children).toBe('49°F / 33°F');
    expect(within(card).getByText('High 9°C · Low 1°C')).toBeTruthy();
    expect(iconsIn(card)[0]).toBe('partly-cloudy');
    expect(screen.queryByTestId('weather-now')).toBeNull();

    const facts = within(card).getByTestId('weather-facts');
    for (const text of ['Daytime rain', '9%', 'Overnight rain', '20%', 'Wind', 'Sunset']) {
      expect(within(facts).getByText(text)).toBeTruthy();
    }
    expect(within(facts).getByText('SW, up to 18 mph')).toBeTruthy();
    expect(within(facts).getByText('4:21 PM')).toBeTruthy();
    expect(within(facts).queryByText('Sunrise')).toBeNull();

    const hours = screen.getByLabelText(WEATHER_HOURLY_LABEL);
    expect(iconsIn(hours)).toEqual(['clear', 'cloudy', 'cloudy', 'clear-night', 'cloudy']);
    expect(screen.getByLabelText('9 AM, Clear, 39°F')).toBeTruthy();

    const days = screen.getByLabelText(WEATHER_DAYS_LABEL);
    expect(within(days).getByText('Sun, Nov 29')).toBeTruthy();
    expect(iconsIn(days)).toEqual(['rain']);

    expect(within(card).getByText('Forecast from Open-Meteo, updated 11:30 AM.')).toBeTruthy();
  });

  it('draws today with now in the card and only the figures it has', () => {
    const screen = renderBlock([
      weatherCard(
        weatherAnswerUiBody({
          ...FULL,
          placeLine: 'Chicago, Illinois · Today',
          high: { primary: '45°F' },
          low: null,
          now: '41°F, overcast, feels like 33°F',
          dayRain: null,
          nightRain: null,
          rain: '30%',
          wind: null,
          sunrise: null,
          sunset: null,
          hours: [],
          days: [],
          source: 'Forecast from Open-Meteo.',
        }),
      ),
    ]);
    const card = screen.getByTestId('weather-card');
    expect(within(card).getByTestId('weather-now')).toBeTruthy();
    expect(within(card).getByText('41°F, overcast, feels like 33°F')).toBeTruthy();
    expect(within(card).getByText('Chance of rain')).toBeTruthy();
    expect(screen.queryByLabelText(WEATHER_HOURLY_LABEL)).toBeNull();
    expect(screen.queryByLabelText(WEATHER_DAYS_LABEL)).toBeNull();
    expect(screen.queryByText(/^High /)).toBeNull();
  });

  it('keeps a weather card stored in the old layout on the answer UI card', () => {
    const screen = renderBlock([OLD_CARD]);
    expect(screen.queryByTestId('weather-card')).toBeNull();
    expect(screen.getByTestId('answer-ui-card')).toBeTruthy();
    expect(screen.getByText('Sat, Nov 28')).toBeTruthy();
  });
});
