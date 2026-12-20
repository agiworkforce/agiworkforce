import { describe, expect, it } from 'vitest';

import { cardLeadsProse } from '../interactive-cards';

const IMAGE = { cardId: 'card-image', kind: 'image.v1' };

describe('cardLeadsProse', () => {
  it('puts a card the model made after announcing it below that text', () => {
    expect(cardLeadsProse(IMAGE, { 'card-image': 120 })).toBe(false);
  });

  it('puts a card made before any text above the prose', () => {
    expect(cardLeadsProse(IMAGE, { 'card-image': 0 })).toBe(true);
  });

  it.each(['itinerary.v1', 'places.v1', 'product-comparison.v1', 'quiz.v1', 'answer-ui.v1'])(
    'puts the answer own card %s above the prose even when the model wrote a sentence first',
    (kind) => {
      expect(cardLeadsProse({ cardId: 'card-answer', kind }, { 'card-answer': 120 })).toBe(true);
      expect(cardLeadsProse({ cardId: 'card-answer', kind }, { 'card-answer': 0 })).toBe(true);
    },
  );

  it('keeps the kind rule for a turn saved before offsets were recorded', () => {
    expect(cardLeadsProse(IMAGE, undefined)).toBe(true);
    expect(cardLeadsProse({ cardId: 'card-map', kind: 'map-search.v1' }, {})).toBe(false);
  });
});
