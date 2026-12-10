import { describe, expect, it } from 'vitest';

import { hasExplicitWebSearchIntent } from '../explicit-search-intent';
import { hasExplicitLookupIntent, withoutNonLookupTimeWords } from '../non-lookup-time-words';

/** Time words that date only the user, the clock or the assistant. */
const NON_ASKS = [
  'I have 3 apples today and ate 2 yesterday; how many do I have now?',
  'Which AI model are you, who made you, and what is today’s date?',
  "Which AI model are you, who made you, and what is today's date?",
  'can I buy one today?',
  "What is today's date?",
  'what day is it today',
  'We went hiking yesterday and I am tired today. Any stretches?',
];

/** Each prompt with the time word it must keep, because it dates something in the world. */
const STILL_ASKS: ReadonlyArray<readonly [string, string]> = [
  ['what happened in the US election today', 'today'],
  ['latest on the Fed today', 'today'],
  ['weather today', 'today'],
  ["what's the weather today", 'today'],
  ['I want to know the Apple stock price today', 'today'],
  ['Who is leading the polls in the US right now?', 'right now'],
  ['Is the US government shut down right now?', 'right now'],
  ["What's the top story in the US today?", 'today'],
  ['Is the US in a recession right now?', 'right now'],
  ['What version of Node is current right now?', 'right now'],
  ['What version of Python is out right now?', 'right now'],
  ['Which model of iPhone is the best right now?', 'right now'],
  ['Are you able to check the Bitcoin price right now?', 'right now'],
  ['Are you able to check the news today?', 'today'],
  ['Are you aware of what happened in the stock market today?', 'today'],
  ['Do I need an umbrella today?', 'today'],
  ['Do I need a jacket in NYC today?', 'today'],
  ['What movies are playing near me tonight?', 'tonight'],
  ['Did my team win last night?', 'last night'],
  ["Give me today's top stories", "today's"],
  ['Tell me what is going on in Gaza today', 'today'],
  ['Can you tell me who is playing in the Super Bowl this year?', 'this year'],
];

describe('withoutNonLookupTimeWords', () => {
  it.each(NON_ASKS)('takes out a time word that asks for no lookup: %s', (text) => {
    expect(hasExplicitWebSearchIntent(text)).toBe(true);
    expect(hasExplicitLookupIntent(text)).toBe(false);
  });

  it.each(STILL_ASKS)('keeps a time word on something in the world: %s', (text, timeWord) => {
    expect(withoutNonLookupTimeWords(text)).toContain(timeWord);
    expect(hasExplicitLookupIntent(text)).toBe(hasExplicitWebSearchIntent(text));
  });

  it('does not read the country as the first-person "us"', () => {
    expect(withoutNonLookupTimeWords('What is the top story in the U.S. today?')).toContain(
      'today',
    );
  });

  it('still reads a search verb or "latest" wherever it appears', () => {
    expect(hasExplicitLookupIntent('I have a question today: search the web for it')).toBe(true);
    expect(hasExplicitLookupIntent('Which AI model are you? What is the latest one?')).toBe(true);
  });
});
