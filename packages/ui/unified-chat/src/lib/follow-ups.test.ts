import { describe, expect, it } from 'vitest';
import {
  FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS,
  deriveFollowUps,
  followUpAsksForWebSearch,
} from './follow-ups';

const RESEARCHED_DEALS = [
  '# Mac Studio Cyber Monday deals, November 30, 2026',
  '',
  '**The best Mac Studio deal tonight is the M5 Max for $2,499 at B&H** [2].',
  '',
  '```mermaid',
  'xychart-beta',
  '  bar [2499, 2299, 1999]',
  '```',
  '',
  'Refurbished from $1,889 at Amazon Renewed, according to Refurb.me [18].',
].join('\n');

describe('follow-ups', () => {
  it('waits a full minute of idle reading before suggestions are asked for', () => {
    expect(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS).toBe(60_000);
  });

  it('offers nothing generic when nothing in the answer earns a suggestion', () => {
    expect(deriveFollowUps('xxxxxxxxxxxxxxxxxxxxxxxxx', 0)).toEqual([]);
  });

  it('offers at most three suggestions, each from the answer', () => {
    const result = deriveFollowUps(
      'Here is the plan:\n1. Draft the schema\n2. Add the migration\n3. Backfill the table',
      0,
    );
    expect(result).toHaveLength(3);
    expect(result.map((followUp) => followUp.id)).toEqual([
      'followup-0',
      'followup-1',
      'followup-2',
    ]);
  });

  it('suggests nothing for a short answer', () => {
    expect(deriveFollowUps('Too short.', 3)).toEqual([]);
  });

  it('offers to run only code a reader could run, never a chart', () => {
    const texts = (content: string) =>
      deriveFollowUps(content, 2, undefined, { searched: true }).map((followUp) => followUp.text);
    expect(texts(RESEARCHED_DEALS)).not.toContain('Run this code');
    expect(texts('Use this:\n\n```python\nprint(sum(range(10)))\n```\n')).toContain(
      'Run this code',
    );
  });

  it('never asks to verify on the web an answer that already searched it', () => {
    const texts = (searched: boolean) =>
      deriveFollowUps(RESEARCHED_DEALS, 2, undefined, { searched }).map(
        (followUp) => followUp.text,
      );
    expect(texts(true)).not.toContain('Search the web to verify');
    expect(texts(false)).toContain('Search the web to verify');
  });

  it('spots a suggestion that needs web search', () => {
    expect(followUpAsksForWebSearch('Search the web to verify')).toBe(true);
    expect(followUpAsksForWebSearch('Browse online reviews')).toBe(true);
    expect(followUpAsksForWebSearch('Can you give an example?')).toBe(false);
  });
});
