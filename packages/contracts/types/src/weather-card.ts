import type { AnswerUiBlock, AnswerUiCardBody } from './answer-ui';

export const WEATHER_TOOL_NAME = 'get_weather';

export const WEATHER_ICON_KEYS = [
  'clear',
  'clear-night',
  'partly-cloudy',
  'partly-cloudy-night',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'thunderstorm',
  'hail',
] as const;
export type WeatherIconKey = (typeof WEATHER_ICON_KEYS)[number];

type DayIcon = Exclude<WeatherIconKey, 'clear-night' | 'partly-cloudy-night'>;

/** WMO weather interpretation codes, as Open-Meteo reports them. */
const WMO_CODES: Readonly<Record<number, readonly [label: string, icon: DayIcon]>> = {
  0: ['Clear', 'clear'],
  1: ['Mostly clear', 'partly-cloudy'],
  2: ['Partly cloudy', 'partly-cloudy'],
  3: ['Overcast', 'cloudy'],
  45: ['Fog', 'fog'],
  48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'drizzle'],
  53: ['Drizzle', 'drizzle'],
  55: ['Heavy drizzle', 'drizzle'],
  56: ['Freezing drizzle', 'drizzle'],
  57: ['Freezing drizzle', 'drizzle'],
  61: ['Light rain', 'rain'],
  63: ['Rain', 'rain'],
  65: ['Heavy rain', 'rain'],
  66: ['Freezing rain', 'rain'],
  67: ['Freezing rain', 'rain'],
  68: ['Sleet', 'rain'],
  71: ['Light snow', 'snow'],
  73: ['Snow', 'snow'],
  75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'],
  81: ['Showers', 'rain'],
  82: ['Heavy showers', 'rain'],
  85: ['Snow showers', 'snow'],
  86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'thunderstorm'],
  96: ['Thunderstorm with hail', 'hail'],
  99: ['Thunderstorm with hail', 'hail'],
};

const MIXED_CONDITION = 'Mixed';
const UNKNOWN_CONDITION = 'Unknown';

const ICON_BY_LABEL: ReadonlyMap<string, DayIcon> = new Map(
  Object.values(WMO_CODES).map(([label, icon]) => [label.toLowerCase(), icon]),
);

function atNight(icon: DayIcon, night: boolean): WeatherIconKey {
  if (!night) return icon;
  if (icon === 'clear') return 'clear-night';
  if (icon === 'partly-cloudy') return 'partly-cloudy-night';
  return icon;
}

export function weatherConditionLabel(code: unknown): string {
  if (typeof code !== 'number') return UNKNOWN_CONDITION;
  return WMO_CODES[code]?.[0] ?? MIXED_CONDITION;
}

export function weatherIconForCode(code: unknown, night = false): WeatherIconKey {
  const icon = typeof code === 'number' ? WMO_CODES[code]?.[1] : undefined;
  return atNight(icon ?? 'cloudy', night);
}

export function weatherIconForCondition(condition: string, night = false): WeatherIconKey {
  return atNight(ICON_BY_LABEL.get(condition.trim().toLowerCase()) ?? 'cloudy', night);
}

export interface WeatherSourceSegment {
  text: string;
  /** Present when the text is a link, such as the provider's licence. Always https. */
  url?: string;
}

const SOURCE_LINK_RE = /\[([^\]\n]{1,80})\]\((https:\/\/[^\s)]{1,200})\)/g;

/**
 * The card's source line as text and links. The line names the provider and links its
 * licence, which the provider's terms require wherever its data is shown, so every
 * renderer draws the links rather than the markdown that carries them.
 */
export function weatherSourceSegments(source: string): WeatherSourceSegment[] {
  const segments: WeatherSourceSegment[] = [];
  let last = 0;
  for (const match of source.matchAll(SOURCE_LINK_RE)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ text: source.slice(last, start) });
    segments.push({ text: match[1] ?? '', url: match[2] ?? '' });
    last = start + match[0].length;
  }
  if (last < source.length) segments.push({ text: source.slice(last) });
  return segments;
}

export const WEATHER_FACT_LABELS = {
  high: 'High',
  low: 'Low',
  now: 'Now',
  dayRain: 'Daytime rain',
  nightRain: 'Overnight rain',
  rain: 'Chance of rain',
  wind: 'Wind',
  sunrise: 'Sunrise',
  sunset: 'Sunset',
} as const;

const GRID_FACTS = [
  WEATHER_FACT_LABELS.dayRain,
  WEATHER_FACT_LABELS.nightRain,
  WEATHER_FACT_LABELS.rain,
  WEATHER_FACT_LABELS.wind,
  WEATHER_FACT_LABELS.sunset,
] as const;

const DAY_BLOCK_ID = 'weather_day';
const FACTS_BLOCK_ID = 'weather_facts';
const HOURS_BLOCK_ID = 'weather_hours';
const DAYS_BLOCK_ID = 'weather_days';
const SOURCE_BLOCK_ID = 'source';
const HOUR_COLUMNS = ['Time', 'Conditions', 'Temperature'];
const DAY_COLUMNS = ['Day', 'Conditions', 'High', 'Low', 'Rain chance'];

export interface WeatherCardTemperature {
  /** In the place's units, such as "52°F". */
  primary: string;
  /** The same reading in the other unit, such as "11°C". */
  secondary?: string;
}

export interface WeatherCardFact {
  label: string;
  value: string;
}

export interface WeatherCardHour {
  time: string;
  conditions: string;
  temperature: string;
}

export interface WeatherCardDay {
  label: string;
  conditions: string;
  high: string;
  low: string;
  rainChance: string;
}

/** What the weather card says, written by the weather tool and read back by each renderer. */
export interface WeatherCardContent {
  title: string;
  placeLine: string;
  conditions: string;
  high: WeatherCardTemperature | null;
  low: WeatherCardTemperature | null;
  now: string | null;
  dayRain: string | null;
  nightRain: string | null;
  rain: string | null;
  wind: string | null;
  sunrise: string | null;
  sunset: string | null;
  hours: WeatherCardHour[];
  days: WeatherCardDay[];
  source: string;
}

export interface WeatherCardView extends Omit<WeatherCardContent, 'hours' | 'days'> {
  icon: WeatherIconKey;
  grid: WeatherCardFact[];
  hours: Array<WeatherCardHour & { icon: WeatherIconKey }>;
  days: Array<WeatherCardDay & { icon: WeatherIconKey }>;
}

function temperatureText(value: WeatherCardTemperature): string {
  return value.secondary ? `${value.primary} (${value.secondary})` : value.primary;
}

const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

/** `54° (12°)` reads as a primary value with the other unit in brackets after it. */
function readTemperature(text: string | undefined): WeatherCardTemperature | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed || LINE_TERMINATOR.test(trimmed)) return null;
  const open = trimmed.indexOf(' (', 1);
  if (open === -1 || !trimmed.endsWith(')') || trimmed.length - open < 4) {
    return { primary: trimmed };
  }
  return { primary: trimmed.slice(0, open), secondary: trimmed.slice(open + 2, -1) };
}

export function weatherAnswerUiBody(content: WeatherCardContent): AnswerUiCardBody {
  const L = WEATHER_FACT_LABELS;
  const facts: WeatherCardFact[] = [
    ...(content.high ? [{ label: L.high, value: temperatureText(content.high) }] : []),
    ...(content.low ? [{ label: L.low, value: temperatureText(content.low) }] : []),
    ...(content.now ? [{ label: L.now, value: content.now }] : []),
    ...(content.dayRain ? [{ label: L.dayRain, value: content.dayRain }] : []),
    ...(content.nightRain ? [{ label: L.nightRain, value: content.nightRain }] : []),
    ...(content.rain ? [{ label: L.rain, value: content.rain }] : []),
    ...(content.wind ? [{ label: L.wind, value: content.wind }] : []),
    ...(content.sunrise ? [{ label: L.sunrise, value: content.sunrise }] : []),
    ...(content.sunset ? [{ label: L.sunset, value: content.sunset }] : []),
  ];
  const dayBlocks: AnswerUiBlock[] = [
    {
      type: 'keyvalue',
      id: FACTS_BLOCK_ID,
      items: facts.length > 0 ? facts : [{ label: 'Conditions', value: content.conditions }],
    },
  ];
  if (content.hours.length > 0) {
    dayBlocks.push({
      type: 'table',
      id: HOURS_BLOCK_ID,
      columns: HOUR_COLUMNS,
      rows: content.hours.map((hour) => [hour.time, hour.conditions, hour.temperature]),
    });
  }
  const blocks: AnswerUiBlock[] = [
    {
      type: 'card',
      id: DAY_BLOCK_ID,
      title: content.placeLine,
      subtitle: content.conditions,
      blocks: dayBlocks,
    },
  ];
  if (content.days.length > 0) {
    blocks.push({
      type: 'table',
      id: DAYS_BLOCK_ID,
      columns: DAY_COLUMNS,
      rows: content.days.map((day) => [
        day.label,
        day.conditions,
        day.high,
        day.low,
        day.rainChance,
      ]),
    });
  }
  blocks.push({ type: 'text', id: SOURCE_BLOCK_ID, markdown: content.source });
  return { title: content.title, blocks };
}

const CLOCK_RE = /^(\d{1,2})(?::(\d{2}))? (AM|PM)$/;

function minutesOfDay(clock: string | null): number | null {
  const match = clock ? CLOCK_RE.exec(clock.trim()) : null;
  if (!match) return null;
  const hour = Number(match[1]) % 12;
  return (match[3] === 'PM' ? hour + 12 : hour) * 60 + Number(match[2] ?? 0);
}

function isNightAt(time: string, sunrise: string | null, sunset: string | null): boolean {
  const at = minutesOfDay(time);
  const rise = minutesOfDay(sunrise);
  const set = minutesOfDay(sunset);
  if (at === null || rise === null || set === null) return false;
  return at < rise || at >= set;
}

function sameColumns(columns: readonly string[], expected: readonly string[]): boolean {
  return columns.length === expected.length && columns.every((c, i) => c === expected[i]);
}

/**
 * Reads a weather card back into its parts. Cards stored before this layout,
 * or anything else that does not match it exactly, return null and render as
 * a plain answer UI card.
 */
export function weatherCardView(card: {
  kind: string;
  producedBy: { toolName: string };
  body: AnswerUiCardBody;
}): WeatherCardView | null {
  if (card.kind !== 'answer-ui.v1' || card.producedBy.toolName !== WEATHER_TOOL_NAME) return null;
  const { blocks, title } = card.body;
  const day = blocks[0];
  if (!title || day?.type !== 'card' || day.id !== DAY_BLOCK_ID || !day.title || !day.subtitle) {
    return null;
  }
  const facts = day.blocks.find((block) => block.id === FACTS_BLOCK_ID);
  if (facts?.type !== 'keyvalue') return null;
  const source = blocks.find((block) => block.id === SOURCE_BLOCK_ID);
  if (source?.type !== 'text') return null;
  const known = new Set([DAY_BLOCK_ID, DAYS_BLOCK_ID, SOURCE_BLOCK_ID]);
  if (blocks.some((block) => !known.has(block.id))) return null;

  const value = (label: string): string | null =>
    facts.items.find((item) => item.label === label)?.value ?? null;
  const L = WEATHER_FACT_LABELS;
  const sunrise = value(L.sunrise);
  const sunset = value(L.sunset);

  const hoursTable = day.blocks.find((block) => block.id === HOURS_BLOCK_ID);
  const hours =
    hoursTable?.type === 'table' && sameColumns(hoursTable.columns, HOUR_COLUMNS)
      ? hoursTable.rows.map(([time = '', conditions = '', temperature = '']) => ({
          time,
          conditions,
          temperature,
          icon: weatherIconForCondition(conditions, isNightAt(time, sunrise, sunset)),
        }))
      : [];
  const daysTable = blocks.find((block) => block.id === DAYS_BLOCK_ID);
  const days =
    daysTable?.type === 'table' && sameColumns(daysTable.columns, DAY_COLUMNS)
      ? daysTable.rows.map(
          ([label = '', conditions = '', high = '', low = '', rainChance = '']) => ({
            label,
            conditions,
            high,
            low,
            rainChance,
            icon: weatherIconForCondition(conditions),
          }),
        )
      : [];

  return {
    title,
    placeLine: day.title,
    conditions: day.subtitle,
    icon: weatherIconForCondition(day.subtitle),
    high: readTemperature(value(L.high) ?? undefined),
    low: readTemperature(value(L.low) ?? undefined),
    now: value(L.now),
    dayRain: value(L.dayRain),
    nightRain: value(L.nightRain),
    rain: value(L.rain),
    wind: value(L.wind),
    sunrise,
    sunset,
    grid: GRID_FACTS.flatMap((label) => {
      const found = value(label);
      return found ? [{ label, value: found }] : [];
    }),
    hours,
    days,
    source: source.markdown,
  };
}

export function weatherTemperatureLine(view: Pick<WeatherCardView, 'high' | 'low'>): {
  primary: string | null;
  secondary: string | null;
} {
  const primary = [view.high?.primary, view.low?.primary].filter(Boolean).join(' / ');
  const secondary = [
    view.high?.secondary ? `High ${view.high.secondary}` : null,
    view.low?.secondary ? `Low ${view.low.secondary}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return { primary: primary || null, secondary: secondary || null };
}
