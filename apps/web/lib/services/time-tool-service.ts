import 'server-only';

import { z } from 'zod';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { INTERACTIVE_CARD_SCHEMA_VERSION, type InteractiveCard } from '@agiworkforce/types';

export const TIME_TOOL_NAME = 'world_time';
const MAX_CLOCK_TILES = 4;

export function isTimeTool(name: string): boolean {
  return name === TIME_TOOL_NAME;
}

const TIME_INTENT_RE =
  /\b(?:what\s+time|time\s+(?:is\s+it\s+)?in\b|time\s*zones?|world\s+clocks?|time\s+difference|convert\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b|\d{1,2}(?::\d{2})?\s*(?:am|pm)\s+(?:[a-z]+\s+)?(?:time|pst|pdt|est|edt|cst|cdt|mst|gmt|utc|cet|bst|ist|jst|aest)\b|(?:pst|pdt|est|edt|cst|cdt|mst|mdt|gmt|utc|cet|cest|bst|ist|jst|kst|aest|aedt)\s+(?:to|in|vs)\b)/i;

export function hasTimeIntent(userMessage: string): boolean {
  return TIME_INTENT_RE.test(userMessage);
}

export function createTimeToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: TIME_TOOL_NAME,
      description:
        'Show the current local time in one or more places, or convert one time between time ' +
        'zones, as a world-clock card that includes the user\'s own time zone. Call it for "what ' +
        'time is it in", time-difference and meeting-time questions instead of working it out ' +
        'in text. Use IANA time zone names.',
      parameters: {
        type: 'object',
        properties: {
          places: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                label: {
                  type: 'string',
                  description: 'City or place name to show, such as Tokyo.',
                },
                time_zone: { type: 'string', description: 'IANA name, such as Asia/Tokyo.' },
              },
              required: ['label', 'time_zone'],
              additionalProperties: false,
            },
          },
          convert: {
            type: 'object',
            description:
              'Omit for the current time. To convert "3 pm in New York": 15:00 and America/New_York.',
            properties: {
              time: { type: 'string', description: '24-hour HH:MM.' },
              date: { type: 'string', description: 'YYYY-MM-DD; omit for today in that zone.' },
              time_zone: { type: 'string', description: 'IANA zone the time is given in.' },
            },
            required: ['time', 'time_zone'],
            additionalProperties: false,
          },
        },
        required: ['places'],
        additionalProperties: false,
      },
    },
  };
}

function validZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const Zone = z.string().trim().min(1).max(64).refine(validZone, 'unknown time zone');

const InputSchema = z
  .object({
    places: z
      .array(z.object({ label: z.string().trim().min(1).max(60), time_zone: Zone }).strict())
      .min(1)
      .max(8),
    convert: z
      .object({
        time: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        time_zone: Zone,
      })
      .strict()
      .optional(),
  })
  .strict();

function parts(date: Date, timeZone: string) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute') };
}

/** Minutes the zone is ahead of UTC at that instant. */
export function zoneOffsetMinutes(date: Date, timeZone: string): number {
  const q = parts(date, timeZone);
  const asUtc = Date.UTC(q.y, q.mo - 1, q.d, q.h, q.mi);
  return Math.round((asUtc - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
}

/** The instant a wall-clock time in a zone falls on. */
export function instantFor(day: string, time: string, timeZone: string): Date {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const first = new Date(guess.getTime() - zoneOffsetMinutes(guess, timeZone) * 60_000);
  return new Date(guess.getTime() - zoneOffsetMinutes(first, timeZone) * 60_000);
}

function offsetLabel(minutes: number): string {
  const sign = minutes >= 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  return `UTC${sign}${Math.floor(abs / 60)}${abs % 60 ? `:${String(abs % 60).padStart(2, '0')}` : ''}`;
}

function relative(minutes: number): string {
  if (minutes === 0) return 'Same time';
  const abs = Math.abs(minutes);
  const text = `${Math.floor(abs / 60)} h${abs % 60 ? ` ${abs % 60} min` : ''}`;
  return minutes > 0 ? `${text} ahead` : `${text} behind`;
}

export type TimeToolOutcome =
  | {
      ok: true;
      content: string;
      /** The same times for a client that draws no card: no card trailer, the instant stated. */
      plainContent: string;
      card: InteractiveCard;
    }
  | { ok: false; content: string };

function clockIdsFor(timeZones: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return timeZones.map((zone) => {
    const base = `clock_${zone.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

export function executeTimeTool(
  args: unknown,
  context: { toolCallId: string; userTimeZone?: string; now?: () => Date },
): TimeToolOutcome {
  const input = InputSchema.safeParse(args);
  if (!input.success) {
    const issue = input.error.issues[0];
    return {
      ok: false,
      content: `world_time needs places with IANA time zones (${issue?.path.join('.')}: ${issue?.message}). Call it again with valid zones such as Asia/Tokyo.`,
    };
  }
  const now = (context.now ?? (() => new Date()))();
  const userZone =
    context.userTimeZone && validZone(context.userTimeZone) ? context.userTimeZone : undefined;
  const convert = input.data.convert;
  const at = convert
    ? instantFor(
        convert.date ??
          new Intl.DateTimeFormat('en-CA', { timeZone: convert.time_zone }).format(now),
        convert.time,
        convert.time_zone,
      )
    : now;

  const places = [
    ...(userZone && !input.data.places.some((p) => p.time_zone === userZone)
      ? [{ label: 'You', time_zone: userZone }]
      : []),
    ...input.data.places,
  ];
  const userOffset = userZone ? zoneOffsetMinutes(at, userZone) : null;
  const timeFmt = (zone: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(
      at,
    );
  const dayFmt = (zone: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(at);

  const zoneName = (zone: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value;

  const rows = places.map((place) => {
    const offset = zoneOffsetMinutes(at, place.time_zone);
    return [
      place.label,
      timeFmt(place.time_zone),
      dayFmt(place.time_zone),
      userOffset === null || place.label === 'You'
        ? offsetLabel(offset)
        : relative(offset - userOffset),
    ];
  });

  const title = convert
    ? `${convert.time} in ${input.data.places.find((p) => p.time_zone === convert.time_zone)?.label ?? convert.time_zone}`
    : places.length === 1
      ? `Time in ${places[0]!.label}`
      : 'World clock';
  const clockIds = clockIdsFor(places.map((place) => place.time_zone));
  const clocks =
    rows.length <= MAX_CLOCK_TILES
      ? rows.map(([place, time, day, diff], index) => ({
          type: 'card',
          id: clockIds[index],
          title: time,
          subtitle: place,
          badge: zoneName(places[index]!.time_zone),
          blocks: [
            {
              type: 'clock',
              id: `${clockIds[index]}_face`,
              label: `${place}, ${time}`,
              timeZone: places[index]!.time_zone,
              at: at.toISOString(),
            },
            { type: 'text', id: `${clockIds[index]}_text`, markdown: `${day} · ${diff}` },
          ],
        }))
      : null;
  const times = clocks
    ? clocks.length === 1
      ? clocks[0]
      : { type: 'columns', id: 'times', blocks: clocks }
    : {
        type: 'table',
        id: 'times',
        columns: ['Place', 'Time', 'Date', userOffset === null ? 'Offset' : 'From you'],
        rows,
      };
  const body = {
    title,
    blocks: [
      times,
      {
        type: 'text',
        id: 'note',
        markdown: convert
          ? "Converted with each place's daylight-saving rules for that date."
          : `As of ${new Intl.DateTimeFormat('en-US', { timeZone: userZone ?? 'UTC', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(now)}.`,
      },
    ],
  };
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: INTERACTIVE_CARD_SCHEMA_VERSION,
      cardId: context.toolCallId,
      kind: 'answer-ui.v1',
      createdAt: now.toISOString(),
      fallback: { headline: title, text: rows.map((r) => `${r[0]}: ${r[1]}, ${r[2]}`).join('\n') },
      producedBy: { toolCallId: context.toolCallId, toolName: TIME_TOOL_NAME },
      body,
    },
  });
  if (!card?.recognized || card.kind !== 'answer-ui.v1') {
    return { ok: false, content: 'The world clock could not be rendered.' };
  }
  return {
    ok: true,
    content:
      JSON.stringify(rows.map(([place, time, day, diff]) => ({ place, time, day, diff }))) +
      '\n\nThe user sees these times as world-clock cards. Answer in one sentence; do not repeat the times as a table.',
    plainContent:
      JSON.stringify(rows.map(([place, time, day, diff]) => ({ place, time, day, diff }))) +
      `\n\nThis user's app draws no clock card, so give the times in your answer. ${
        convert
          ? "They are converted with each place's daylight-saving rules for that date."
          : `They are the current times, read from the server clock at ${now.toISOString()}.`
      }`,
    card,
  };
}
