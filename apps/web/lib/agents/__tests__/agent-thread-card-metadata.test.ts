import { describe, expect, it } from 'vitest';

import { AGENT_THREAD_CARD_METADATA_KEY, readAgentThreadCard } from '../agent-thread-card-metadata';

const card = {
  kind: 'update',
  source: { type: 'schedule_run', scheduleRunId: '0190a000-0000-7000-8000-0000000000b1' },
  title: 'Price check',
  summary: 'The price dropped.',
  status: 'done',
  link: '/open/schedule/0190a000-0000-7000-8000-0000000000b2',
} as const;

describe('readAgentThreadCard', () => {
  it('returns the card a message carries', () => {
    expect(readAgentThreadCard({ [AGENT_THREAD_CARD_METADATA_KEY]: card })).toEqual(card);
  });

  it.each([
    ['no metadata', null],
    ['a list', [card]],
    ['another message', { toolType: 'video-generation' }],
    [
      'a card with a link off the app',
      { [AGENT_THREAD_CARD_METADATA_KEY]: { ...card, link: 'https://example.com' } },
    ],
  ])('returns null for %s', (_name, metadata) => {
    expect(readAgentThreadCard(metadata)).toBeNull();
  });
});
