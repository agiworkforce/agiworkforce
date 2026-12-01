import { describe, expect, it } from 'vitest';
import type { AnswerUiCardBody } from '../answer-ui';
import {
  WEATHER_ICON_KEYS,
  WEATHER_TOOL_NAME,
  weatherAnswerUiBody,
  weatherCardView,
  weatherConditionLabel,
  weatherIconForCode,
  weatherIconForCondition,
  weatherTemperatureLine,
  type WeatherCardContent,
} from '../weather-card';

function card(body: AnswerUiCardBody, toolName = WEATHER_TOOL_NAME) {
  return { kind: 'answer-ui.v1', producedBy: { toolName }, body };
}

const FULL: WeatherCardContent = {
  title: 'Chicago weather for Saturday, November 28',
  placeLine: 'Chicago, Illinois · Tomorrow',
  conditions: 'Partly cloudy',
  high: { primary: '52°F', secondary: '11°C' },
  low: { primary: '42°F', secondary: '6°C' },
  now: null,
  dayRain: '20%',
  nightRain: '40%',
  rain: null,
  wind: 'SW, up to 18 mph',
  sunrise: '6:55 AM',
  sunset: '4:21 PM',
  hours: [
    { time: '9 AM', conditions: 'Clear', temperature: '44°F' },
    { time: '12 PM', conditions: 'Partly cloudy', temperature: '50°F' },
    { time: '3 PM', conditions: 'Overcast', temperature: '52°F' },
    { time: '6 PM', conditions: 'Clear', temperature: '47°F' },
    { time: '9 PM', conditions: 'Mostly clear', temperature: '44°F' },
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

const OLD_BODY: AnswerUiCardBody = {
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
      type: 'disclosure',
      id: 'forecast',
      summary: 'Hourly and 7-day forecast',
      open: false,
      blocks: [],
    },
    {
      type: 'text',
      id: 'source',
      markdown: 'Forecast from Open-Meteo, as of 2026-11-27 11:30 local time.',
    },
  ],
};

describe('weather icons', () => {
  it('maps every WMO code the provider sends to an icon in the set', () => {
    const expected: Record<number, string> = {
      0: 'clear',
      1: 'partly-cloudy',
      2: 'partly-cloudy',
      3: 'cloudy',
      45: 'fog',
      48: 'fog',
      51: 'drizzle',
      53: 'drizzle',
      55: 'drizzle',
      56: 'drizzle',
      57: 'drizzle',
      61: 'rain',
      63: 'rain',
      65: 'rain',
      66: 'rain',
      67: 'rain',
      71: 'snow',
      73: 'snow',
      75: 'snow',
      77: 'snow',
      80: 'rain',
      81: 'rain',
      82: 'rain',
      85: 'snow',
      86: 'snow',
      95: 'thunderstorm',
      96: 'hail',
      99: 'hail',
    };
    for (const [code, icon] of Object.entries(expected)) {
      expect(weatherIconForCode(Number(code))).toBe(icon);
      expect(weatherIconForCondition(weatherConditionLabel(Number(code)))).toBe(icon);
    }
  });

  it('draws the night sky for clear and partly cloudy hours only', () => {
    expect(weatherIconForCode(0, true)).toBe('clear-night');
    expect(weatherIconForCode(2, true)).toBe('partly-cloudy-night');
    expect(weatherIconForCode(61, true)).toBe('rain');
  });

  it('falls back to a cloud for codes and labels it does not know', () => {
    expect(weatherIconForCode(42)).toBe('cloudy');
    expect(weatherIconForCode(undefined)).toBe('cloudy');
    expect(weatherIconForCondition('Mixed')).toBe('cloudy');
    expect(weatherConditionLabel(42)).toBe('Mixed');
    expect(weatherConditionLabel(undefined)).toBe('Unknown');
    expect(WEATHER_ICON_KEYS).toContain(weatherIconForCode(42));
  });
});

describe('weather card layout', () => {
  it('reads back everything the tool wrote', () => {
    const view = weatherCardView(card(weatherAnswerUiBody(FULL)));
    expect(view).not.toBeNull();
    expect(view).toMatchObject({
      title: FULL.title,
      placeLine: FULL.placeLine,
      conditions: 'Partly cloudy',
      icon: 'partly-cloudy',
      high: { primary: '52°F', secondary: '11°C' },
      low: { primary: '42°F', secondary: '6°C' },
      now: null,
      source: 'Forecast from Open-Meteo, updated 11:30 AM.',
    });
    expect(view?.grid).toEqual([
      { label: 'Daytime rain', value: '20%' },
      { label: 'Overnight rain', value: '40%' },
      { label: 'Wind', value: 'SW, up to 18 mph' },
      { label: 'Sunset', value: '4:21 PM' },
    ]);
    expect(view?.hours.map((hour) => [hour.time, hour.icon, hour.temperature])).toEqual([
      ['9 AM', 'clear', '44°F'],
      ['12 PM', 'partly-cloudy', '50°F'],
      ['3 PM', 'cloudy', '52°F'],
      ['6 PM', 'clear-night', '47°F'],
      ['9 PM', 'partly-cloudy-night', '44°F'],
    ]);
    expect(view?.days).toEqual([
      {
        label: 'Sun, Nov 29',
        conditions: 'Light rain',
        high: '46°F',
        low: '36°F',
        rainChance: '85%',
        icon: 'rain',
      },
    ]);
    expect(weatherTemperatureLine(view!)).toEqual({
      primary: '52°F / 42°F',
      secondary: 'High 11°C · Low 6°C',
    });
  });

  it('reads a card with only the daily figures', () => {
    const view = weatherCardView(
      card(
        weatherAnswerUiBody({
          ...FULL,
          high: { primary: '12°C' },
          low: null,
          now: '9°C, light rain',
          dayRain: null,
          nightRain: null,
          rain: '70%',
          wind: null,
          sunrise: null,
          sunset: null,
          hours: [],
          days: [],
        }),
      ),
    );
    expect(view).toMatchObject({ now: '9°C, light rain', hours: [], days: [] });
    expect(view?.grid).toEqual([{ label: 'Chance of rain', value: '70%' }]);
    expect(weatherTemperatureLine(view!)).toEqual({ primary: '12°C', secondary: null });
  });

  it.each([
    [{ primary: '12°C' }, { primary: '12°C' }],
    [
      { primary: '52°F', secondary: '11°C' },
      { primary: '52°F', secondary: '11°C' },
    ],
    [{ primary: 'a (b) (c)' }, { primary: 'a', secondary: 'b) (c' }],
    [{ primary: 'a ()' }, { primary: 'a ()' }],
    [{ primary: 'a (b' }, { primary: 'a (b' }],
    [{ primary: '  9° (3°)  ' }, { primary: '9°', secondary: '3°' }],
  ])('reads the temperature figures of %j', (high, read) => {
    const view = weatherCardView(card(weatherAnswerUiBody({ ...FULL, high, low: null })));
    expect(view?.high).toEqual(read);
  });

  it('reads a very long temperature figure without slowing down', () => {
    for (const primary of [
      ' ('.repeat(200_000),
      `x${' ('.repeat(200_000)}`,
      `(${'a ('.repeat(100_000)}`,
    ]) {
      const started = performance.now();
      const view = weatherCardView(
        card(weatherAnswerUiBody({ ...FULL, high: { primary }, low: null })),
      );
      expect(performance.now() - started).toBeLessThan(2000);
      expect(view?.high?.primary.length).toBeGreaterThan(0);
    }
  });

  it('still reads a card that has no figures at all', () => {
    const view = weatherCardView(
      card(
        weatherAnswerUiBody({
          ...FULL,
          high: null,
          low: null,
          dayRain: null,
          nightRain: null,
          wind: null,
          sunrise: null,
          sunset: null,
          hours: [],
          days: [],
        }),
      ),
    );
    expect(view?.grid).toEqual([]);
    expect(weatherTemperatureLine(view!)).toEqual({ primary: null, secondary: null });
  });

  it('leaves weather cards stored in the old layout to the answer UI renderer', () => {
    expect(weatherCardView(card(OLD_BODY))).toBeNull();
  });

  it('ignores cards from other tools and layouts with extra blocks', () => {
    const body = weatherAnswerUiBody(FULL);
    expect(weatherCardView(card(body, 'render_answer_ui'))).toBeNull();
    expect(
      weatherCardView(
        card({ ...body, blocks: [...body.blocks, { type: 'text', id: 'extra', markdown: 'x' }] }),
      ),
    ).toBeNull();
  });
});
