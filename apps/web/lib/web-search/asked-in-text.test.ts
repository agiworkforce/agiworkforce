import { describe, expect, it, vi } from 'vitest';
import { hasExplicitWebSearchIntent } from '@agiworkforce/search';

vi.mock('@/lib/observability/span', () => ({ annotateActiveSpan: vi.fn() }));

import { webSearchAskedInText } from './asked-in-text';
import { detectFreshnessIntent } from './required-search';

describe('webSearchAskedInText', () => {
  it('counts a search verb, a request for sources, or a request for news', () => {
    expect(webSearchAskedInText('Search the web for heat pump rebates')).toBe(true);
    expect(webSearchAskedInText('What changed in the tax rules this week? Cite sources.')).toBe(
      true,
    );
    expect(webSearchAskedInText("What's the latest on the Artemis launch?")).toBe(true);
    expect(webSearchAskedInText('latest news on the Fed decision')).toBe(true);
    expect(webSearchAskedInText('Look it up: who won the Lakers game tonight?')).toBe(true);
  });

  it('does not count a time word inside a writing request', () => {
    expect(
      webSearchAskedInText('Draft an email to my landlord asking them to fix the heater this week'),
    ).toBe(false);
    expect(
      webSearchAskedInText('Write a short note to my team about what we shipped this week'),
    ).toBe(false);
  });

  it("does not count a time word in a question about the user's own calendar or mail", () => {
    expect(webSearchAskedInText('do i have any interviews this week.')).toBe(false);
    expect(webSearchAskedInText("what's on my calendar today")).toBe(false);
    expect(webSearchAskedInText('Any emails about my flight today?')).toBe(false);
  });

  it.each([
    'I have 3 apples today and ate 2 yesterday; how many do I have now?',
    'I bought 5 pens today and lost 2 yesterday. How many pens do I still have?',
    'Which AI model are you, who made you, and what is today’s date?',
    'What time is it right now?',
    'I feel sad today',
    'Do I need sunscreen today?',
    'what happened in the US election today',
  ])('never counts a time word alone: %s', (text) => {
    expect(webSearchAskedInText(text)).toBe(false);
  });

  it.each(['Do not search the web, just tell me what you know about tulips today'])(
    'does not count a refused search: %s',
    (text) => {
      expect(webSearchAskedInText(text)).toBe(false);
    },
  );
});

describe("the server's own search routing reads the raw intent, as before", () => {
  it.each([
    "I'm tired today, is the Lakers game on?",
    'I have an interview at OpenAI today, any news about them?',
    'Messi scored 2 goals yesterday and 1 today. How many does he have this year?',
    'Do I have to submit my tax return today?',
    'I need to write a recap of how we did last night',
    'Do I need a visa for Japan right now?',
  ])('keeps the time word of: %s', (text) => {
    expect(hasExplicitWebSearchIntent(text) || detectFreshnessIntent(text)).toBe(true);
  });
});

describe('cost on a long message', () => {
  const LONG_INPUTS: ReadonlyArray<readonly [string, string]> = [
    ['short code lines', 'a=1;\n'.repeat(20_000)],
    ['csv rows', 'id,name,today\n1,x,2\n'.repeat(5_000)],
    ['prose with time words', 'I had 3 apples today, how many now? '.repeat(2_800)],
  ];

  it.each(LONG_INPUTS)('stays linear on 100,000 characters of %s', (_label, raw) => {
    const text = raw.slice(0, 100_000);
    expect(text.length).toBe(100_000);
    const started = performance.now();
    webSearchAskedInText(text);
    hasExplicitWebSearchIntent(text);
    detectFreshnessIntent(text);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
