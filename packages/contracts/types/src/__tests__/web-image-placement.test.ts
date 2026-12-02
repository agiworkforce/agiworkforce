import { describe, expect, it } from 'vitest';

import { cardLeadsProse, type InteractiveCard } from '../interactive-cards';
import { placeWebImageRows } from '../web-image-placement';

function row(cardId: string, title: string | undefined, query: string, imageUrl: string) {
  return {
    schemaVersion: 1,
    cardId,
    kind: 'web-images.v1',
    recognized: true,
    createdAt: '2026-11-27T23:39:00.000Z',
    fallback: { headline: title ?? query, text: query },
    producedBy: { toolCallId: cardId, toolName: 'search_images' },
    body: {
      query,
      ...(title ? { title } : {}),
      images: [{ imageUrl, sourceUrl: 'https://example.com/page', title: query }],
    },
  } as InteractiveCard;
}

const MADRID = 'https://img.example.com/madrid.jpg';
const TOLEDO = 'https://img.example.com/toledo.jpg';
const GAUDI = 'https://img.example.com/gaudi.jpg';

const SPAIN_CARDS = [
  row('call_d1', 'Day 1: Madrid’s historic center', 'Plaza Mayor Royal Palace Madrid', MADRID),
  row('call_d3', 'Day 3: Toledo', 'Toledo cathedral Mirador del Valle', TOLEDO),
  row('call_d5', 'Day 5: Gaudí’s Barcelona', 'Sagrada Familia Park Guell', GAUDI),
];

const SPAIN_ANSWER = [
  'I’ll check rail routes and find photos for three of the days.',
  '',
  '**Day 1: Madrid: Royal Palace and the old town**',
  '',
  '- **Morning:** Puerta del Sol.',
  '',
  '**Day 2: Madrid: The Prado**',
  '',
  '- **Morning:** The Prado.',
  '',
  '**Day 3: Toledo: A medieval hilltop city**',
  '',
  '- **Morning:** Avant train.',
  '',
  '**Day 5: Barcelona: Sagrada Família, Park Güell, and Gràcia**',
  '',
  '- **Morning:** Sagrada Família.',
].join('\n');

function lineAfter(markdown: string, heading: string): string | undefined {
  const lines = markdown.split('\n');
  const at = lines.findIndex((line) => line.startsWith(heading));
  return lines.slice(at + 1).find((line) => line.trim().length > 0);
}

describe('placeWebImageRows', () => {
  it('puts each unplaced row directly under the heading of its own day', () => {
    const placed = placeWebImageRows(SPAIN_ANSWER, SPAIN_CARDS);
    expect(lineAfter(placed, '**Day 1')).toBe(`![Day 1: Madrid’s historic center](${MADRID})`);
    expect(lineAfter(placed, '**Day 2')).toBe('- **Morning:** The Prado.');
    expect(lineAfter(placed, '**Day 3')).toBe(`![Day 3: Toledo](${TOLEDO})`);
    expect(lineAfter(placed, '**Day 5')).toBe(`![Day 5: Gaudí’s Barcelona](${GAUDI})`);
    expect(placed.trimEnd().endsWith('- **Morning:** Sagrada Família.')).toBe(true);
  });

  it('leaves a row the answer already placed where the answer put it', () => {
    const answer = `${SPAIN_ANSWER}\n\n![Toledo](${TOLEDO})`;
    const placed = placeWebImageRows(answer, SPAIN_CARDS);
    expect(placed.split(TOLEDO)).toHaveLength(2);
    expect(lineAfter(placed, '**Day 3')).toBe('- **Morning:** Avant train.');
  });

  it('matches a markdown heading by shared words when the row names no day', () => {
    const answer = '## Overview\n\nText.\n\n## Shiba Inu temperament\n\nLoyal.';
    const placed = placeWebImageRows(answer, [
      row('call_s', 'Shiba Inu temperament', 'Shiba Inu dog', MADRID),
    ]);
    expect(lineAfter(placed, '## Shiba Inu')).toBe(`![Shiba Inu temperament](${MADRID})`);
  });

  it('leaves a row without a matching section for the leading block', () => {
    const answer = 'Shiba Inus are small spitz dogs from Japan.';
    expect(placeWebImageRows(answer, [row('call_s', undefined, 'Shiba Inu', MADRID)])).toBe(answer);
    expect(
      placeWebImageRows('**Day 2: Madrid**\n\nText.', [
        row('call_d1', 'Day 1: Madrid', 'Madrid', MADRID),
      ]),
    ).toBe('**Day 2: Madrid**\n\nText.');
  });

  it('ignores headings inside code', () => {
    const answer = '```md\n**Day 1: Madrid**\n```\n\nText.';
    expect(placeWebImageRows(answer, [SPAIN_CARDS[0]!])).toBe(answer);
  });
});

describe('placeWebImageRows on headings of every shape', () => {
  const card = [row('call_d1', 'Day 1: Madrid', 'Madrid', MADRID)];

  it.each([
    '# Day 1: Madrid',
    '###   Day 1: Madrid   ###',
    '  ## Day 1: Madrid ##  ',
    '**Day 1: Madrid**',
    '__Day 1: Madrid__:',
    '  **Day 1: Madrid** . ',
  ])('places the row under %j', (heading) => {
    const placed = placeWebImageRows(`${heading}\n\nText.`, card);
    expect(lineAfter(placed, heading)).toBe(`![Day 1: Madrid](${MADRID})`);
  });

  it.each(['#Day 1: Madrid', '####### Day 1: Madrid', '**Day 1: Madrid', 'Day 1: Madrid**'])(
    'does not take %j for a heading',
    (line) => {
      const answer = `${line}\n\nText.`;
      expect(placeWebImageRows(answer, card)).toBe(answer);
    },
  );

  it('reads very long heading lines without slowing down', () => {
    const lines = [
      `# x${' '.repeat(200_000)}y`,
      `# x${' #'.repeat(100_000)} y`,
      `#${' '.repeat(200_000)}`,
      `#${' '.repeat(100_000)}#${' '.repeat(100_000)}`,
      `**x${' '.repeat(200_000)}y`,
      `**x${'** '.repeat(70_000)}y`,
      `  ${'**'.repeat(100_000)}${' .'.repeat(50_000)}z`,
    ];
    for (const line of lines) {
      const started = performance.now();
      placeWebImageRows(`${line}\n\nText.`, card);
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });
});

describe('where an unplaced row renders', () => {
  it('leads the answer even when the model wrote a sentence before searching', () => {
    expect(cardLeadsProse(SPAIN_CARDS[0]!, { call_d1: 128 })).toBe(true);
    expect(cardLeadsProse({ cardId: 'call_m', kind: 'map-search.v1' }, { call_m: 128 })).toBe(
      false,
    );
  });
});
