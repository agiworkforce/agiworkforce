import { describe, expect, it } from 'vitest';

import { isThanks } from '../policy/small-talk';

describe('a message that only closes the subject', () => {
  it.each([
    'Thanks!',
    'Thank you so much for your help',
    'ok thanks, that fixed it',
    'Yes, that worked. Thanks again!',
    'Great, it works now',
    'Perfect, thanks for explaining',
    "That's all for now, bye",
    'got it, cheers',
    "It's working again, thank you",
    'All good, have a nice day',
    'Awesome. Problem solved.',
    'ok',
  ])('is thanks: %j', (text) => {
    expect(isThanks(text)).toBe(true);
  });

  it.each([
    'Thanks. My exports come out blank',
    'Thank you. The microphone button is greyed out',
    'It worked until yesterday',
    'this worked fine last week',
    'that worked for one file only',
    'Thanks for nothing, you are useless',
    'Thanks, you deleted all my work',
    'Great, it crashed again',
    'ok thanks, the second file fails',
    'Thanks for the refund, my plan is gone though',
    'Perfect, now the sidebar is empty',
    'got it, the code never arrived',
    'It works on my phone, my laptop shows nothing',
    'yes',
    'thanks?',
  ])('is not when anything else is said: %j', (text) => {
    expect(isThanks(text)).toBe(false);
  });

  it.each(['ok', 'great', 'yes thanks', 'sounds good'])(
    'answers a question we asked instead of closing: %j',
    (text) => {
      expect(isThanks(text, true)).toBe(false);
    },
  );

  it.each(['ok thanks', 'yes, that worked', 'thank you', "no worries, that's all, thanks"])(
    'still closes after a question: %j',
    (text) => {
      expect(isThanks(text, true)).toBe(true);
    },
  );
});
