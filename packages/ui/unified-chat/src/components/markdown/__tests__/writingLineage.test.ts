import { describe, expect, it } from 'vitest';
import {
  buildWritingLineage,
  buildWritingLineageFromTurns,
  isWritingRevisionRequest,
  summarizeWritingChange,
} from '../writingLineage';

const fence = (language: string, text: string) => `\`\`\`${language}\n${text}\n\`\`\``;

const ORIGINAL =
  'Remote teams write things down so decisions travel further than any hallway chat could carry them.';
const REVISED =
  'Remote teams write things down so decisions travel further than any hallway chat. Start today.';
const UNRELATED = 'Quarterly revenue grew because pricing changed and churn fell in every region.';

describe('buildWritingLineage', () => {
  it('chains a revision with the earlier card and gives each text its position', () => {
    const lineage = buildWritingLineage([
      `Here:\n\n${fence('post', ORIGINAL)}`,
      `Tighter:\n\n${fence('post', REVISED)}`,
    ]);
    expect(lineage.get(ORIGINAL)).toEqual({ versions: [ORIGINAL, REVISED], index: 0 });
    expect(lineage.get(REVISED)).toEqual({ versions: [ORIGINAL, REVISED], index: 1 });
  });

  it('chains across a change of block kind', () => {
    const lineage = buildWritingLineage([fence('writing', ORIGINAL), fence('document', REVISED)]);
    expect(lineage.get(REVISED)?.index).toBe(1);
  });

  it('starts a new chain for an unrelated text', () => {
    const lineage = buildWritingLineage([fence('post', ORIGINAL), fence('post', UNRELATED)]);
    expect(lineage.size).toBe(0);
  });

  it('keeps two cards in one message apart and ignores code and email blocks', () => {
    const lineage = buildWritingLineage([
      `${fence('post', ORIGINAL)}\n\n${fence('post', UNRELATED)}`,
      `${fence('post', REVISED)}\n\n${fence('email', 'Subject: Hi\n\nHello')}\n\n${fence('ts', 'const a = 1;')}`,
    ]);
    expect(lineage.get(REVISED)?.versions).toEqual([ORIGINAL, REVISED]);
    expect(lineage.has(UNRELATED)).toBe(false);
  });

  it('does not add a version when the text is unchanged', () => {
    const lineage = buildWritingLineage([fence('post', ORIGINAL), fence('post', ORIGINAL)]);
    expect(lineage.size).toBe(0);
  });
});

const LONG_POST =
  'Remote teams that write everything down move faster because every decision, every tradeoff and every owner is visible to anyone who joins later, and nobody waits for a hallway conversation to catch up.';
const PUNCHY_POST = 'Write it down. Decisions travel. Teams win.';

const turn = (role: 'user' | 'assistant', content: string) => ({ role, content });

describe('isWritingRevisionRequest', () => {
  it.each([
    'Make that post shorter and punchier.',
    'make it friendlier',
    'Please shorten this',
    'Rewrite the intro',
    'edit the second line',
    'Change the tone',
  ])('reads %j as a revision request', (message) => {
    expect(isWritingRevisionRequest(message)).toBe(true);
  });

  it.each(['Write a LinkedIn post about tea', 'Make me a post about dogs', 'Thanks!'])(
    'does not read %j as a revision request',
    (message) => {
      expect(isWritingRevisionRequest(message)).toBe(false);
    },
  );
});

describe('buildWritingLineageFromTurns', () => {
  it('versions a rewrite that shares too few words when the person asked to revise it', () => {
    const turns = [
      turn('user', 'Write a LinkedIn post about remote teams'),
      turn('assistant', fence('post', LONG_POST)),
      turn('user', 'Make that post shorter and punchier.'),
      turn('assistant', fence('post', PUNCHY_POST)),
    ];
    expect(
      buildWritingLineage(turns.filter((t) => t.role === 'assistant').map((t) => t.content)).size,
    ).toBe(0);
    const lineage = buildWritingLineageFromTurns(turns);
    expect(lineage.get(PUNCHY_POST)).toEqual({ versions: [LONG_POST, PUNCHY_POST], index: 1 });
  });

  it('starts a new card when the next request is not a revision', () => {
    const lineage = buildWritingLineageFromTurns([
      turn('user', 'Write a LinkedIn post about remote teams'),
      turn('assistant', fence('post', LONG_POST)),
      turn('user', 'Write a LinkedIn post about tea'),
      turn('assistant', fence('post', PUNCHY_POST)),
    ]);
    expect(lineage.size).toBe(0);
  });

  it('does not link a card of another kind or one that is not in the next assistant turn', () => {
    const otherKind = buildWritingLineageFromTurns([
      turn('assistant', fence('post', LONG_POST)),
      turn('user', 'Make it shorter'),
      turn('assistant', fence('email', PUNCHY_POST)),
    ]);
    expect(otherKind.size).toBe(0);
    const gap = buildWritingLineageFromTurns([
      turn('assistant', fence('post', LONG_POST)),
      turn('assistant', 'Anything else?'),
      turn('user', 'Make it shorter'),
      turn('assistant', fence('post', PUNCHY_POST)),
    ]);
    expect(gap.size).toBe(0);
  });

  it('keeps the word-overlap path when no revision was requested', () => {
    const lineage = buildWritingLineageFromTurns([
      turn('assistant', fence('post', ORIGINAL)),
      turn('user', 'Thanks'),
      turn('assistant', fence('post', REVISED)),
    ]);
    expect(lineage.get(REVISED)?.index).toBe(1);
  });
});

describe('summarizeWritingChange', () => {
  it('counts changed paragraphs and words', () => {
    expect(
      summarizeWritingChange('One.\n\nTwo words.\n\nThree.', 'One.\n\nTwo new words.'),
    ).toEqual({
      changedParagraphs: 1,
      totalParagraphs: 2,
      wordsBefore: 4,
      wordsAfter: 4,
    });
  });
});
