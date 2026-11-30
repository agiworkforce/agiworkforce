import { describe, expect, it } from 'vitest';

import { liveVoiceTurnMetadata, typedReplyCommentary } from './live-voice-turn-record';

describe('typedReplyCommentary', () => {
  it('gives the live model the written answer as plain speech with the question for context', () => {
    const note = typedReplyCommentary(
      'Paris weather?',
      '## Paris\n**14°C**, cloudy [1]. See [Météo](https://meteo.fr).\n```js\nx()\n```',
    );
    expect(note).toContain('The user typed: "Paris weather?"');
    expect(note).toContain('Paris 14°C, cloudy. See Météo.');
    expect(note).toContain('(the code is on screen)');
    expect(note).not.toMatch(/[*#`]|https?:/);
  });

  it('stays inside the commentary limit and ends on a sentence', () => {
    const long = 'This sentence is about ten words long, give or take. '.repeat(80);
    const note = typedReplyCommentary('Tell me everything', long) ?? '';
    expect(note.length).toBeLessThan(1_800);
    expect(note.endsWith('The rest is on screen.')).toBe(true);
  });

  it('says nothing for an empty answer', () => {
    expect(typedReplyCommentary('Hi', '   ')).toBeNull();
  });
});

describe('liveVoiceTurnMetadata', () => {
  it('keeps the spoken caption, the sources and a compact step record', () => {
    expect(
      liveVoiceTurnMetadata(
        {
          answer: 'NVIDIA closed at $150.49.',
          sources: [{ url: 'https://apnews.com/nvda', title: 'AP' }],
          searches: 1,
          tools: ['calendar_read'],
        },
        'It closed at 150 dollars and 49 cents.',
      ),
    ).toEqual({
      voiceCaption: 'It closed at 150 dollars and 49 cents.',
      citations: [{ url: 'https://apnews.com/nvda', title: 'AP' }],
      tools: [
        { id: 'web_search', name: 'web_search', status: 'completed' },
        { id: 'calendar_read-0', name: 'calendar_read', status: 'completed' },
      ],
    });
  });

  it('adds nothing to a turn the backend took no part in', () => {
    expect(
      liveVoiceTurnMetadata({ answer: null, sources: [], searches: 0, tools: [] }, 'Hello.'),
    ).toEqual({});
  });
});
