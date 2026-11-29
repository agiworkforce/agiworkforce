import { describe, expect, it } from 'vitest';
import { stepLabelForPhase } from '../step-label-tense';

describe('stepLabelForPhase', () => {
  it.each([
    ['Searching for places', 'Searched for places'],
    ['Planning the itinerary', 'Planned the itinerary'],
    ['Laying out the answer', 'Laid out the answer'],
    ['Preparing map', 'Prepared map'],
    ['Retrieving project context', 'Retrieved project context'],
    ['Running code', 'Ran code'],
    ['Fetching page', 'Read page'],
    ['Creating image', 'Created image'],
  ])('puts "%s" in the past tense once done', (live, done) => {
    expect(stepLabelForPhase(live, 'done')).toBe(done);
  });
});
