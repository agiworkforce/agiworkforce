import { describe, expect, it, vi } from 'vitest';
import { hasExplicitWebSearchIntent, withoutNonLookupTimeWords } from '@agiworkforce/search';

vi.mock('@/lib/observability/span', () => ({ annotateActiveSpan: vi.fn() }));

import { webSearchAskedInText } from './asked-in-text';
import { detectFreshnessIntent, resolveWebSearchRequirement } from './required-search';

describe('webSearchAskedInText', () => {
  it('counts a search verb, a request for sources, or a time word on a question', () => {
    expect(webSearchAskedInText('Search the web for heat pump rebates')).toBe(true);
    expect(webSearchAskedInText('What changed in the tax rules this week? Cite sources.')).toBe(
      true,
    );
    expect(webSearchAskedInText("What's the latest on the Artemis launch?")).toBe(true);
  });

  it('does not count a time word inside a writing request', () => {
    expect(
      webSearchAskedInText('Draft an email to my landlord asking them to fix the heater this week'),
    ).toBe(false);
    expect(
      webSearchAskedInText('Write a short note to my team about what we shipped this week'),
    ).toBe(false);
  });

  it("does not count a time word in a question about the user's own calendar", () => {
    expect(webSearchAskedInText('do i have any interviews this week.')).toBe(false);
    expect(webSearchAskedInText("what's on my calendar today")).toBe(false);
  });
});

const PRODUCTION_NON_ASKS = [
  'I have 3 apples today and ate 2 yesterday; how many do I have now?',
  'Which AI model are you, who made you, and what is today’s date?',
  "Which AI model are you, who made you, and what is today's date?",
  'can I buy one today?',
];

const STILL_ASKS = [
  "what's the weather today",
  'What is the latest Node.js release?',
  'I want to know the Apple stock price today',
  'what happened in the US election today',
  'latest on the Fed today',
  'weather today',
  "What's the top story in the US today?",
  'Is the US in a recession right now?',
  'What version of Python is out right now?',
  'Are you able to check the news today?',
  'Do I need an umbrella today?',
];

describe('a time word that only dates the user, the clock or the assistant', () => {
  it.each(PRODUCTION_NON_ASKS)('is not a web search request: %s', (text) => {
    expect(webSearchAskedInText(text)).toBe(false);
  });

  it.each(STILL_ASKS)('a time word on something in the world still counts: %s', (text) => {
    expect(webSearchAskedInText(text)).toBe(true);
  });

  it.each(PRODUCTION_NON_ASKS)('switches no search tool on and requires none: %s', (text) => {
    expect(detectFreshnessIntent(text)).toBe(false);
    expect(hasExplicitWebSearchIntent(withoutNonLookupTimeWords(text))).toBe(false);
    expect(
      resolveWebSearchRequirement({
        webSearchEnabled: true,
        agiWorkRun: false,
        researchTask: false,
        userMessage: text,
      }).required,
    ).toBe(false);
  });

  it.each(STILL_ASKS)('still switches the search tool on: %s', (text) => {
    expect(
      detectFreshnessIntent(text) || hasExplicitWebSearchIntent(withoutNonLookupTimeWords(text)),
    ).toBe(true);
  });
});
