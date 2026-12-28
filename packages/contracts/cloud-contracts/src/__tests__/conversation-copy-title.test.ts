import { describe, expect, it } from 'vitest';
import { CONVERSATION_TITLE_MAX_LENGTH } from '../conversations';
import { copyTitle, copyTitlePrefix } from '../conversation-copy-title';

describe('the name of a copied chat', () => {
  it('says what was made of it', () => {
    expect(copyTitle('Trip', 'copy', [])).toBe('Trip (copy)');
    expect(copyTitle('Trip', 'branch', [])).toBe('Trip (branch)');
  });

  it.each([
    ['Trip (copy)', 'copy', ['Trip (copy)'], 'Trip (copy 2)'],
    ['Trip (copy 2)', 'copy', ['Trip (copy)', 'Trip (copy 2)'], 'Trip (copy 3)'],
    ['Trip', 'copy', ['Trip (copy)'], 'Trip (copy 2)'],
    ['Trip (branch)', 'branch', ['Trip (branch)'], 'Trip (branch 2)'],
    ['Trip (branch) (branch)', 'branch', ['Trip (branch) (branch)'], 'Trip (branch)'],
    ['Trip (copy)', 'branch', ['Trip (copy)'], 'Trip (branch)'],
  ] as const)('counts on from %s as a %s', (title, kind, taken, expected) => {
    expect(copyTitle(title, kind, taken)).toBe(expected);
  });

  it('keeps what a person wrote in brackets', () => {
    expect(copyTitle('Taxes (2027)', 'copy', [])).toBe('Taxes (2027) (copy)');
    expect(copyTitle('A (copy) of it', 'copy', [])).toBe('A (copy) of it (copy)');
  });

  it('names a chat without a name', () => {
    expect(copyTitle(null, 'copy', [])).toBe('Untitled (copy)');
    expect(copyTitle('  ', 'branch', [])).toBe('Untitled (branch)');
  });

  it.each([
    ['blanks in the middle', `Trip${' \t'.repeat(100_000)}.`],
    ['marks that are not at the end', `Trip ${'(copy 0)'.repeat(50_000)}.`],
    ['nothing but marks', '(copy 2)'.repeat(50_000)],
    ['open brackets', '(copy '.repeat(50_000)],
  ])('names a title of %s without searching it over and over', (_what, title) => {
    expect(copyTitle(title, 'copy', [])).toMatch(/ \(copy\)$/);
  });

  it('counts a long name on without outgrowing the limit', () => {
    const long = 'x'.repeat(CONVERSATION_TITLE_MAX_LENGTH);
    const first = copyTitle(long, 'branch', []);
    const second = copyTitle(first, 'branch', [first]);
    expect(first.startsWith(copyTitlePrefix(first, 'branch'))).toBe(true);
    expect(second).toBe(first.replace('(branch)', '(branch 2)'));
    expect(second.length).toBeLessThanOrEqual(CONVERSATION_TITLE_MAX_LENGTH);
  });
});
