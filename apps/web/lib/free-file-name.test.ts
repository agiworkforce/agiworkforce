import { describe, expect, it } from 'vitest';
import { freeFileName } from './free-file-name';

describe('freeFileName', () => {
  it('keeps a free name and numbers a taken one before its extension', () => {
    expect(freeFileName('note.txt', [])).toBe('note.txt');
    expect(freeFileName('note.txt', ['note.txt', 'note (2).txt'])).toBe('note (3).txt');
    expect(freeFileName('Plan', ['Plan'])).toBe('Plan (2)');
    expect(freeFileName('.env', ['.env'])).toBe('.env (2)');
  });

  it('stays within the longest name a source may have', () => {
    const longest = `${'a'.repeat(251)}.txt`;
    const free = freeFileName(longest, [longest]);
    expect(free).toHaveLength(255);
    expect(free.endsWith(' (2).txt')).toBe(true);
  });
});
