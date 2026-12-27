import { describe, expect, it } from 'vitest';
import * as words from '../constants';

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(texts);
  return [];
}

describe('the words of the directory', () => {
  it('speaks of what is safe and never of risk', () => {
    const said = texts(words);
    expect(said.length).toBeGreaterThan(100);
    expect(said.filter((text) => /\brisk/i.test(text))).toEqual([]);
  });
});
