import { describe, expect, it } from 'vitest';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { isThanks } from '../policy/small-talk';
import { doneClaims } from '../turn/guard';
import { classifyIntent, classifySupportTurn, closesTopic, topicMessages } from '../turn/intent';
import {
  asksForPlanCard,
  isRefusal,
  requestsCancelling,
  requestsResuming,
} from '../turn/plan-request';
import type { SupportTurnThreadMessage } from '../turn-types';

const MAX = BILLING_PLAN_PRICING.max.label;
const TEAM = BILLING_PLAN_PRICING.team.label;

const message = (
  author: 'user' | 'ai',
  body: string,
  payload: Record<string, unknown> = {},
): SupportTurnThreadMessage => ({
  seq: 1,
  author,
  kind: 'message',
  eventType: null,
  body,
  createdAt: '2026-12-26T10:00:00Z',
  payload,
});
const said = (...turns: string[]) =>
  turns.map((body, index) =>
    index % 2 === 0 ? message('user', body) : message('ai', body, { turn: 'answer' }),
  );

describe('a request to cancel the plan', () => {
  it.each([
    'I want to cancel',
    'How do I cancel?',
    'how can i cancel my subscription',
    'Please cancel my subscription.',
    'Cancel my plan now',
    `cancel ${MAX}`,
    `I'd like to cancel my ${TEAM} plan`,
    'This is not working, I want to cancel my subscription',
    'When I open the app it crashes, so please cancel my plan',
    'can you cancel it',
    'Can I cancel my subscription?',
    'I am cancelling my subscription',
    'I want my subscription cancelled',
    'I need to stop my subscription',
    'Turn off auto renew please',
    'Please unsubscribe me from my plan',
    'I cannot find where to cancel my membership',
    'yes, cancel it',
    'want to cancel',
    'Is it possible to cancel my plan?',
    'cancel my plan if possible',
    'please stop renewing my plan',
    'Please set up "Cancel at the end of the period" again.',
  ])('is read from %j', (text) => {
    expect(classifyIntent(text)).toBe('cancel');
    expect(requestsCancelling(text)).toBe(true);
  });

  it.each([
    'What happens to my chats when I cancel my subscription?',
    'If I cancel my plan, do I keep my files?',
    'Do I need to cancel my plan before I delete my account?',
    'Can I cancel any time?',
    'Can I cancel my plan after a month?',
    'Should I cancel my plan or change it?',
    'I cancelled my subscription last week. Why is it still active?',
    'I am not sure I want to cancel my plan',
    "I don't want to cancel my plan",
    'Please do not cancel my subscription',
    'Did you cancel my subscription?',
    "If this isn't fixed, cancel my plan",
    'What does it cost to cancel my plan?',
    'How do I cancel my plan if I change my mind?',
  ])('is not read from %j', (text) => {
    expect(requestsCancelling(text)).toBe(false);
  });

  it.each([
    'I want to cancel my account',
    'stop charging me',
    'I want to unsubscribe',
    'can I cancel and keep my chats?',
    'Did my cancellation go through?',
    'I no longer need my subscription',
  ])('is asked about, not assumed, for %j', (text) => {
    expect(classifyIntent(text)).toBe('cancel');
    expect(requestsCancelling(text)).toBe(false);
  });

  it.each([
    'How do I unsubscribe from your marketing emails?',
    'unsubscribe me from the newsletter',
    'Cancel my team invite',
    'I need to cancel my call with your sales team',
    'How do I cancel an upload?',
    'Cancel the meeting about my plan',
    'I want to cancel the export',
    'cancel my scheduled task',
  ])('is about something other than the plan in %j', (text) => {
    expect(classifyIntent(text)).not.toBe('cancel');
    expect(requestsCancelling(text)).toBe(false);
  });

  it.each([
    'I cancelled my subscription last month and you still charged me',
    'Cancelled weeks ago but I keep getting billed',
    'After my cancellation you took another payment',
    'I unsubscribed from the plan and was billed again',
  ])('that already happened, with money taken after it, is a charge: %j', (text) => {
    expect(classifyIntent(text)).toBe('billing_charge');
  });
});

describe('a request to keep a plan that is ending', () => {
  it.each([
    'undo my cancellation',
    'Resume my subscription',
    "Don't cancel my plan",
    'keep my plan',
  ])('is read from %j', (text) => expect(requestsResuming(text)).toBe(true));
  it.each(['What happens when I resume my plan?', 'Can I reactivate my plan later?'])(
    'is not read from %j',
    (text) => expect(requestsResuming(text)).toBe(false),
  );
});

const OFFER = 'I can prepare a cancellation card for you. Do you want me to?';

describe('the answer to our offer', () => {
  it.each(['yes', 'yes please', 'ok, do it', 'please do', 'go ahead'])(
    'asks for the card with %j',
    (answer) => {
      const thread = said('What happens when I cancel my plan?', OFFER, answer);
      expect(classifySupportTurn(answer, thread).intent).toBe('cancel');
      expect(asksForPlanCard('cancel', topicMessages('cancel', thread), thread)).toBe(true);
    },
  );

  it.each([
    'no',
    'no, keep it',
    'actually leave it as it is',
    'never mind',
    'No thanks',
    "don't",
    'not now',
    'I changed my mind',
    'no, I want to keep my plan',
    'nope, leave it',
  ])('ends the subject with %j', (answer) => {
    const thread = said('What happens when I cancel my plan?', OFFER, answer);
    expect(closesTopic(answer, thread)).toBe(true);
  });

  it.each(['no, cancel it today', 'no, the monthly one', 'no it still fails', 'I need to think'])(
    'does not end it with %j',
    (answer) => {
      expect(closesTopic(answer, said('How do I cancel?', OFFER, answer))).toBe(false);
    },
  );

  it('takes a "no" to any other question as its answer', () => {
    const thread = said('My export is empty', 'Did you choose any chats?', 'no');
    expect(closesTopic('no', thread)).toBe(false);
  });

  it('takes "keep it" as a yes to keeping the plan', () => {
    const thread = said(
      'What happens if I undo my cancellation?',
      'Your plan would renew as usual. Do you want me to prepare the card that keeps it?',
      'keep it',
    );
    expect(closesTopic('keep it', thread)).toBe(false);
    expect(asksForPlanCard('resume', topicMessages('resume', thread), thread)).toBe(true);
  });

  it('does not bring the card back for a question asked after a no', () => {
    const thread = said(
      'I want to cancel my plan',
      OFFER,
      'no, keep it',
      'Okay.',
      'What happens to my chats when I cancel my plan?',
    );
    expect(asksForPlanCard('cancel', topicMessages('cancel', thread), thread)).toBe(false);
  });

  it('never reads a yes to another question as one to the card', () => {
    const thread = said(
      'What happens to my chats when I cancel my plan?',
      'They stay in your account. Do you want me to check your invoices too?',
      'yes',
    );
    expect(asksForPlanCard('cancel', topicMessages('cancel', thread), thread)).toBe(false);
  });
});

describe('a refusal', () => {
  it.each(['no', 'never mind, I will keep it', 'forget it, thanks', 'ok, leave it for now'])(
    'is every word of %j',
    (text) => expect(isRefusal(text)).toBe(true),
  );
  it.each([
    'no, the December one',
    'never mind the export, where is my invoice',
    'ok',
    'keep going',
  ])('is not the whole of %j', (text) => expect(isRefusal(text)).toBe(false));
});

describe('a very long message', () => {
  // A pattern that tries every way to split repeated words would run past the test's time.
  it.each(['please keep it as is ', 'no thanks ', 'actually no '])(
    'made of %j is read at once',
    (words) => {
      const text = `${words.repeat(300)}x`;
      expect(isRefusal(text)).toBe(false);
      expect(requestsCancelling(text)).toBe(false);
      expect(isThanks(text)).toBe(false);
    },
  );
  it('and so is a reply', () => {
    expect(doneClaims(`${'we have actually really already now '.repeat(120)}x`)).toEqual([]);
  });
});
