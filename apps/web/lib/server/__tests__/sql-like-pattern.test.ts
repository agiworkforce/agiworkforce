// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { containsLikePattern, escapeLikeText, LIKE_ESCAPE_CLAUSE } from '../sql-like-pattern';

/**
 * Runs the owner's patterns through a real SQL LIKE engine (Node's built-in
 * SQLite) with the same ESCAPE clause the queries append, so the cases check
 * matching rather than the text of the pattern. SQLite's LIKE folds ASCII case,
 * as Postgres's ILIKE does. Postgres itself is not executed here.
 */
const engine = new DatabaseSync(':memory:');
const likeStatement = engine.prepare(`select ? like ? ${LIKE_ESCAPE_CLAUSE} as matched`);

function matches(value: string, pattern: string): boolean {
  const row = likeStatement.get(value, pattern) as { matched: number } | undefined;
  return row?.matched === 1;
}

const TYPED = '50%_a\\b';

describe('containsLikePattern under a real LIKE engine', () => {
  it('finds the typed text wherever it sits in a longer value', () => {
    const pattern = containsLikePattern(TYPED);
    expect(matches(`spent ${TYPED} today`, pattern)).toBe(true);
    expect(matches(TYPED, pattern)).toBe(true);
    expect(matches('SPENT 50%_A\\B', pattern)).toBe(true);
  });

  it('never treats %, _ or \\ as wildcards', () => {
    const pattern = containsLikePattern(TYPED);
    expect(matches('50% off, a\\b', pattern)).toBe(false);
    expect(matches('50%Xa\\b', pattern)).toBe(false);
    expect(matches('500_a\\b', pattern)).toBe(false);
    expect(matches('50%_ab', pattern)).toBe(false);
    expect(matches('50%_a\\\\b', pattern)).toBe(false);
  });

  it('keeps a snake_case word from matching its look-alikes', () => {
    const pattern = containsLikePattern('max_tokens');
    expect(matches('raise max_tokens to 4096', pattern)).toBe(true);
    expect(matches('raise maxXtokens to 4096', pattern)).toBe(false);
  });
});

describe('escapeLikeText under a real LIKE engine', () => {
  it('matches a typed prefix literally', () => {
    const pattern = `${escapeLikeText('/api/user_data/')}%`;
    expect(matches('/api/user_data/export', pattern)).toBe(true);
    expect(matches('/api/userXdata/export', pattern)).toBe(false);
  });
});
