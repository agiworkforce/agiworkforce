import { describe, expect, it } from 'vitest';

import { asksForWebSearch } from '../explicit-search-intent';

describe('asksForWebSearch', () => {
  it.each([
    'search the web for heat pump rebates',
    'Look it up: who won the game tonight?',
    'Google it',
    'latest news on the Senate vote',
    "What's the latest on the Artemis launch?",
    'What changed in the tax rules? Cite sources.',
  ])('counts an ask in words: %s', (text) => {
    expect(asksForWebSearch(text)).toBe(true);
  });

  it.each([
    'I have 3 apples today and ate 2 yesterday; how many do I have now?',
    'If I have 3 apples today and eat one, how many do I have?',
    'What time is it right now?',
    'Do I need sunscreen today?',
    'Write a short poem about today',
    'Do not search the web; what do you know about tulips today?',
    '',
  ])('never counts a time word alone or a refused search: %s', (text) => {
    expect(asksForWebSearch(text)).toBe(false);
  });

  it.each([
    ['short code lines', 'a=1;\n'],
    ['csv rows', 'id,name,today\n1,x,2\n'],
    ['four-character lines', 'abc\n'],
    ['prose with time words', 'I had 3 apples today, how many now? '],
  ])('reads 100,000 characters of %s in linear time', (_label, unit) => {
    const text = unit.repeat(Math.ceil(100_000 / unit.length)).slice(0, 100_000);
    const started = performance.now();
    asksForWebSearch(text);
    asksForWebSearch(`${text} search the web`);
    expect(performance.now() - started).toBeLessThan(250);
  });
});
