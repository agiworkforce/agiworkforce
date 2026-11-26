import { describe, expect, it } from 'vitest';

import { isPersonalDataQuestion, suggestedConnectorsFor } from './personal-data-intent';

describe('suggestedConnectorsFor', () => {
  it('offers calendar and mail for interviews', () => {
    expect(suggestedConnectorsFor('do i have any interviews this week.')).toEqual([
      'google-calendar',
      'gmail',
    ]);
  });
  it('offers the calendar alone for meetings', () => {
    expect(suggestedConnectorsFor('am i free friday at 3pm')).toEqual(['google-calendar']);
  });
  it('offers mail alone for an inbox question', () => {
    expect(suggestedConnectorsFor('summarize my unread emails')).toEqual(['gmail']);
  });
  it('offers nothing for a question about the web', () => {
    expect(suggestedConnectorsFor('weather in Chicago this week')).toEqual([]);
  });
});

describe('isPersonalDataQuestion', () => {
  it.each([
    'do i have any interviews this week.',
    'Do I have any meetings tomorrow?',
    "what's on my calendar today",
    'check my inbox for anything from Stripe',
    'did anyone email me about the invoice',
    'am i free friday at 3pm',
    'summarize my unread emails',
    'any new messages from Priya?',
    'what are my tasks for today',
    'have I got any replies from the recruiter',
  ])('treats %j as the user’s own data', (text) => {
    expect(isPersonalDataQuestion(text)).toBe(true);
  });

  it.each([
    'how do I share my calendar in Outlook',
    'what is the best way to organize my inbox',
    'latest news about OpenAI this week',
    'best calendar apps in 2026',
    'nvidia stock price',
    'weather in Chicago this week',
    'write an email to my landlord about the leak',
    '',
  ])('leaves %j to the normal search rules', (text) => {
    expect(isPersonalDataQuestion(text)).toBe(false);
  });
});
