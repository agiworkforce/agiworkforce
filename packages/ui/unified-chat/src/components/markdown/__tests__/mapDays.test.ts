import { describe, expect, it } from 'vitest';
import type { MapStop } from '../answerSurfaces';
import { isLocated, mapDays, routeLegs, type LocatedStop } from '../mapDays';

const stop = (note: string, lat: number | null = 1, lon: number | null = 2): MapStop => ({
  name: 'Place',
  note,
  lat,
  lon,
});

describe('days read from the stops notes', () => {
  it('groups stops by the day each note starts with, keeping the answer own label', () => {
    const days = mapDays([
      stop('Day 1, 9:30. Tower'),
      stop('Day 1, 11:00. Cloister'),
      stop('Day 2, 10:15. Cathedral'),
    ]);

    expect(days).toEqual([
      { label: 'Day 1', indexes: [0, 1] },
      { label: 'Day 2', indexes: [2] },
    ]);
  });

  it.each([
    [
      ['Día 1: torre', 'Día 2: catedral'],
      ['Día 1', 'Día 2'],
    ],
    [
      ['Jour 1 - tour', 'Jour 2 - cathédrale'],
      ['Jour 1', 'Jour 2'],
    ],
    [
      ['Tag 1. Turm', 'Tag 2. Dom'],
      ['Tag 1', 'Tag 2'],
    ],
  ])('reads the day word of another language from %j', (notes, labels) => {
    expect(mapDays(notes.map((note) => stop(note)))?.map((day) => day.label)).toEqual(labels);
  });

  it('finds no days unless every stop has one, they share a word and the numbers never go back', () => {
    expect(mapDays([stop('Day 1, tower'), stop('Cathedral'), stop('Day 2, lookout')])).toBeNull();
    expect(mapDays([stop('Day 1, tower'), stop('Week 2, lookout')])).toBeNull();
    expect(mapDays([stop('Day 2, tower'), stop('Day 1, lookout')])).toBeNull();
    expect(mapDays([stop('Day 1, tower'), stop('Day 1, lookout')])).toBeNull();
    expect(mapDays([stop('Route 66 diner'), stop('Route 67 motel')])).toBeNull();
    expect(mapDays([])).toBeNull();
  });
});

describe('days read from the stops own day field', () => {
  const day = (label: string | null, note = ''): MapStop => ({
    name: 'Place',
    note,
    lat: 1,
    lon: 2,
    day: label,
  });

  it('groups consecutive stops by their day, whatever their notes say', () => {
    expect(mapDays([day('Day 1', 'Day 7'), day('Day 1'), day('Saturday')])).toEqual([
      { label: 'Day 1', indexes: [0, 1] },
      { label: 'Saturday', indexes: [2] },
    ]);
  });

  it('does not fall back to the notes once a source has a day field, and needs two days', () => {
    expect(mapDays([day(null, 'Day 1, a'), day(null, 'Day 2, b')])).toBeNull();
    expect(mapDays([day('Day 1'), day('Day 1')])).toBeNull();
    expect(mapDays([day('Day 1'), day(null)])).toBeNull();
    expect(mapDays([day('Day 1'), day('Day 2'), day('Day 1')])).toBeNull();
  });
});

describe('a route in the maps app', () => {
  const located = (count: number): LocatedStop[] =>
    Array.from({ length: count }, (_, index) => ({
      name: `Stop ${index + 1}`,
      note: '',
      lat: index,
      lon: index * 2,
    }));

  it('needs two places to go between', () => {
    expect(routeLegs(located(0))).toEqual([]);
    expect(routeLegs(located(1))).toEqual([]);
    expect(isLocated({ name: 'A', note: '', lat: null, lon: 1 })).toBe(false);
  });

  it('takes the first stop as origin, the last as destination and those between as waypoints', () => {
    const [leg] = routeLegs(located(4));
    const url = new URL(leg!.url);

    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('0,0');
    expect(url.searchParams.get('destination')).toBe('3,6');
    expect(url.searchParams.get('waypoints')).toBe('1,2|2,4');
  });

  it('cuts a long route into legs the link format allows, each starting where the last ended', () => {
    const legs = routeLegs(located(12));

    expect(legs).toHaveLength(2);
    for (const leg of legs) {
      expect(leg.stops.length).toBeLessThanOrEqual(10);
      const waypoints = new URL(leg.url).searchParams.get('waypoints');
      expect((waypoints?.split('|').length ?? 0) + 2).toBeLessThanOrEqual(10);
    }
    expect(legs[0]!.stops[legs[0]!.stops.length - 1]).toBe(legs[1]!.stops[0]);
    expect(legs[1]!.stops[legs[1]!.stops.length - 1]?.name).toBe('Stop 12');
  });
});
