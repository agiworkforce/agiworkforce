import { describe, expect, it } from 'vitest';

import { toCsv } from './csv';

describe('toCsv', () => {
  it('makes no cell a spreadsheet would run, whatever separator it reads', () => {
    expect(
      toCsv([
        ['name', 'note'],
        [' =1+1', 'gone;=2+2'],
      ]),
    ).toBe('name,note\n\' =1+1,"gone;\'=2+2"\n');
  });

  it('keeps a negative number a number', () => {
    expect(toCsv([['credits'], [-1.5]])).toBe('credits\n-1.5\n');
  });
});
