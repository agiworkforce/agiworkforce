import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ItineraryCardBody } from '@agiworkforce/types';
import { buildItineraryCard } from '../src/features/side-panel/interactiveCards';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string }>;

const PLAN: ItineraryCardBody = {
  title: 'Three days in Lisbon',
  summary: '',
  summarySources: [],
  region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
  places: [
    { status: 'unresolved', query: 'Castelo de São Jorge', reason: 'not_looked_up' },
    { status: 'unresolved', query: 'Jerónimos Monastery', reason: 'not_looked_up' },
  ],
  stops: [
    {
      id: 's1',
      pin: 1,
      placeIndex: 0,
      dayLabel: 'Day 1',
      startTimeLabel: '9:00',
      note: '',
      sources: [],
    },
    {
      id: 's2',
      pin: 2,
      placeIndex: 1,
      dayLabel: 'Day 2',
      startTimeLabel: 'Morning',
      note: '',
      sources: [],
    },
  ],
  route: { status: 'unavailable', reason: 'provider_unavailable', unresolvedStopCount: 0 },
};

beforeEach(() => {
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: { getMessage: (key: string) => catalog[key]?.message ?? '', getUILanguage: () => 'en' },
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
  };
});

describe('side panel itinerary card', () => {
  it('draws a plan that was not looked up as days of stops, with no failure notes', () => {
    const card = buildItineraryCard(PLAN, undefined);

    expect([...card.querySelectorAll('.sp-itinerary__day')].map((day) => day.textContent)).toEqual([
      'Day 1',
      'Day 2',
    ]);
    expect(card.querySelectorAll('.sp-itinerary__stops')).toHaveLength(2);
    expect(card.querySelectorAll('.sp-itinerary__missing')).toHaveLength(0);
    expect(card.textContent).not.toContain(catalog['spItineraryRouteUnavailable']?.message);
  });

  it('says once, in one line, that the stops were not checked against live place data', () => {
    const card = buildItineraryCard(PLAN, undefined);

    const notices = card.querySelectorAll('[data-itinerary-not-checked]');
    expect(notices).toHaveLength(1);
    expect(notices[0]?.textContent).toBe('Stops not checked against live place data.');
  });

  it('says nothing about checking when a provider was asked and found nothing', () => {
    const card = buildItineraryCard(
      {
        ...PLAN,
        places: PLAN.places.map((place) =>
          place.status === 'unresolved' ? { ...place, reason: 'no_match' as const } : place,
        ),
      },
      undefined,
    );

    expect(card.querySelector('[data-itinerary-not-checked]')).toBeNull();
  });

  it('still flags a stop the provider could not find', () => {
    const card = buildItineraryCard(
      {
        ...PLAN,
        places: PLAN.places.map((place) =>
          place.status === 'unresolved' ? { ...place, reason: 'no_match' as const } : place,
        ),
        route: { status: 'unavailable', reason: 'unresolved_stops', unresolvedStopCount: 2 },
      },
      undefined,
    );

    expect(card.querySelectorAll('.sp-itinerary__missing')).toHaveLength(2);
  });
});
