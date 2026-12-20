import type { MapStop } from './answerSurfaces';

/** A stop with a place on the map, which is all a route can pass through. */
export type LocatedStop = MapStop & { lat: number; lon: number };

export function isLocated(stop: MapStop): stop is LocatedStop {
  return stop.lat !== null && stop.lon !== null;
}

export interface MapDay {
  /** The label the answer wrote, such as "Day 2", in the answer's own language. */
  label: string;
  /** Positions in the stop list, in order. */
  indexes: readonly number[];
}

/**
 * A map fence has no day field: a trip answer writes the day at the start of each stop's note
 * ("Day 2, 9:30. Monastery"). The days are read from that, and only when every stop carries one,
 * they share a word, and the numbers never go back: a note that merely starts with a word and a
 * number ("Route 66 diner") does not make a day.
 */
const LEADING_DAY = /^\s*(\p{L}[\p{L}.]*)\s+(\d{1,3})(?=\s*(?:[,:;.)\p{Pd}]|$))/u;

/**
 * Consecutive stops that name the same day in their own day field, when every stop has one and
 * there are at least two days. A source with the field is trusted over the words of a note.
 */
function declaredDays(stops: readonly MapStop[]): MapDay[] | null {
  const days: Array<{ label: string; indexes: number[] }> = [];
  for (const [index, stop] of stops.entries()) {
    const label = stop.day?.trim();
    if (!label) return null;
    const last = days[days.length - 1];
    if (last && last.label === label) last.indexes.push(index);
    else if (days.some((day) => day.label === label)) return null;
    else days.push({ label, indexes: [index] });
  }
  return days.length >= 2 ? days : null;
}

export function mapDays(stops: readonly MapStop[]): MapDay[] | null {
  if (stops.some((stop) => stop.day !== undefined)) return declaredDays(stops);
  const days = new Map<number, { label: string; indexes: number[] }>();
  let word: string | null = null;
  let previous = -Infinity;
  for (const [index, stop] of stops.entries()) {
    const match = LEADING_DAY.exec(stop.note);
    if (!match) return null;
    const stopWord = (match[1] as string).toLowerCase();
    const number = Number(match[2]);
    if ((word !== null && stopWord !== word) || number < previous) return null;
    word = stopWord;
    previous = number;
    const day = days.get(number);
    if (day) day.indexes.push(index);
    else days.set(number, { label: `${match[1]} ${number}`, indexes: [index] });
  }
  return days.size >= 2 ? [...days.values()] : null;
}

/** Google Maps URLs take at most 9 waypoints: an origin, a destination and 8 between. */
const ROUTE_POINTS = 10;

export interface RouteLeg {
  url: string;
  /** The stops the leg passes through, in order. */
  stops: readonly LocatedStop[];
}

function coordinate(stop: LocatedStop): string {
  return `${stop.lat},${stop.lon}`;
}

/**
 * Directions through the stops in the order given, as links the user's maps app opens. A route
 * longer than one URL allows is cut into legs that share their end stop.
 */
export function routeLegs(stops: readonly LocatedStop[]): RouteLeg[] {
  const legs: RouteLeg[] = [];
  for (let start = 0; start < stops.length - 1; start += ROUTE_POINTS - 1) {
    const part = stops.slice(start, start + ROUTE_POINTS);
    if (part.length < 2) break;
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    url.searchParams.set('origin', coordinate(part[0] as LocatedStop));
    url.searchParams.set('destination', coordinate(part[part.length - 1] as LocatedStop));
    if (part.length > 2) {
      url.searchParams.set('waypoints', part.slice(1, -1).map(coordinate).join('|'));
    }
    legs.push({ url: url.toString(), stops: part });
  }
  return legs;
}
