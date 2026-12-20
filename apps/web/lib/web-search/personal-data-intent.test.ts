import { describe, expect, it } from 'vitest';

import {
  isOwnDataSearchRequest,
  isPersonalDataQuestion,
  suggestedConnectorsFor,
} from './personal-data-intent';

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
  it('offers the calendar when the question names its maker', () => {
    expect(suggestedConnectorsFor('What is on my Google Calendar tomorrow?')).toEqual([
      'google-calendar',
    ]);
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
    'What is on my Google Calendar tomorrow?',
    'anything new in my Outlook inbox',
    'summarize my Google Docs from this week',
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
    'is my Google account secure',
    'how do I sync my Google Calendar with Outlook',
    'best Google Calendar alternatives',
    '',
  ])('leaves %j to the normal search rules', (text) => {
    expect(isPersonalDataQuestion(text)).toBe(false);
  });
});

describe('isOwnDataSearchRequest', () => {
  it.each([
    'Use Gmail to search for messages whose subject contains the word invoice and tell me how many you found.',
    'search Gmail for the receipt from Stripe',
    'Search my inbox for anything from the recruiter',
    'search in Google Drive for the Q3 planning deck',
    'using Google Drive, find the signed contract',
    'look through my files for the lease',
    'search for the invoice in my inbox',
    'find the offer letter in Gmail',
    'look up when my next meeting is',
    'search my calendar for the dentist appointment',
    'Search contacts for Priya.',
  ])('treats %j as a search of the user’s own apps', (text) => {
    expect(isOwnDataSearchRequest(text)).toBe(true);
    expect(isPersonalDataQuestion(text)).toBe(true);
  });

  it.each([
    'search the web and my inbox for the invoice number',
    'search online for how to export my contacts',
    'search for flights to Chicago and put them on my calendar',
    'search for calendar apps for mac',
    'search for drive-in theaters near me',
    'search for news in the calendar industry',
    'how do I search my Gmail inbox for attachments',
    'look up the current weather in Austin',
    'search for the best contacts manager',
    '',
  ])('does not treat %j as a search of the user’s own apps', (text) => {
    expect(isOwnDataSearchRequest(text)).toBe(false);
  });

  it('names the connector that would answer the search', () => {
    expect(suggestedConnectorsFor('search Gmail for the receipt from Stripe')).toEqual(['gmail']);
    expect(suggestedConnectorsFor('search in Google Drive for the Q3 planning deck')).toEqual([
      'google-drive',
    ]);
  });
});
