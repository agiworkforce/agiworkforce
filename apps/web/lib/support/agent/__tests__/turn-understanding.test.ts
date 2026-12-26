import { describe, expect, it } from 'vitest';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { classifyOutOfScope } from '../policy/out-of-scope';
import { isGreeting, isThanks } from '../policy/small-talk';
import { retrieveSupportChunks } from '../retrieval/retrieve';
import {
  acceptsHumanOffer,
  classifyIntent,
  classifySupportTurn,
  detectFrustration,
  isExplicitHumanRequest,
  topicMessages,
} from '../turn/intent';
import { namedPaidPlan } from '../turn/plan-choice';
import { asksRefundPolicy, chooseRefundPayment, refundReason } from '../turn/refund-choice';
import type { SupportTurnThreadMessage } from '../turn-types';

let seq = 0;
function say(
  author: 'user' | 'ai',
  body: string,
  payload: Record<string, unknown> = {},
): SupportTurnThreadMessage {
  seq += 1;
  return {
    seq,
    author,
    kind: 'message',
    eventType: null,
    body,
    createdAt: '2026-12-26T10:00:00Z',
    payload,
  };
}

const OFFER = { humanOffered: true, turn: 'answer' };

describe('what counts as asking for a person', () => {
  it.each([
    'talk to a human',
    'I want to talk to an agent',
    'Can I speak to someone about my bill?',
    'connect me with a real person',
    'transfer me to a live agent please',
    'I need a person to look at my account',
    'can I talk to someone on the phone',
    'I want to talk to someone at your company',
    'I am tired of talking to a bot',
    'escalate to a human',
  ])('is a request: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(true);
  });

  it.each([
    'How do I connect an agent to Slack?',
    'How do I transfer an agent to another project?',
    'I need a person to approve my team invite',
    'Can I get someone on my team added?',
    'How do I stop the assistant from writing long answers?',
    'How can I chat with people in my workspace?',
    'Can I talk to an agent I built from my phone?',
  ])('is a question about the product: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(false);
  });

  it.each(['yes', 'yes please', 'ok', 'sure, go ahead', 'please do', 'yes please, thanks'])(
    'reads %j after an offered person as accepting it',
    (text) => {
      const thread = [
        say('user', 'My export is empty'),
        say('ai', "I couldn't find it. A person on the support team can help.", OFFER),
        say('user', text),
      ];
      expect(acceptsHumanOffer(text, thread)).toBe(true);
    },
  );

  it.each([
    'ok thanks, that fixed it',
    'ok thanks',
    'Yes, that worked',
    'please cancel my subscription',
    'yes, monthly please',
    'thanks',
  ])('does not open a case for %j after an offered person', (text) => {
    const thread = [
      say('user', 'My export is empty'),
      say('ai', 'Open Settings, then Data. A person can help too.', OFFER),
      say('user', text),
    ];
    expect(classifySupportTurn(text, thread).intent).not.toBe('human_request');
  });

  it('reads a yes as the answer to the question asked, not to an offer made beside it', () => {
    const asked = 'I can prepare a cancellation card for you. Do you want me to?';
    const thread = [
      say('user', 'I want to cancel my plan'),
      say('ai', asked, OFFER),
      say('user', 'yes please'),
    ];
    expect(classifySupportTurn('yes please', thread).intent).toBe('cancel');
  });
});

describe('a calm customer is not marked frustrated for talking longer', () => {
  it('needs answers that failed, not messages', () => {
    const helped = [1, 2, 3, 4].flatMap((n) => [
      say('user', `Question ${n} about projects`),
      say('ai', 'Open the project menu.', { turn: 'answer', abstention: null }),
    ]);
    helped.push(say('user', 'And how do I share one?'));
    expect(detectFrustration('And how do I share one?', helped)).toBe(false);

    const failed = [
      say('user', 'My export is empty'),
      say('ai', 'No reliable answer.', { turn: 'abstain', abstention: 'no_relevant_source' }),
      say('user', 'It is a zip with no files'),
      say('ai', 'No reliable answer.', { turn: 'abstain', abstention: 'no_relevant_source' }),
      say('user', 'The zip has no files'),
    ];
    expect(detectFrustration('The zip has no files', failed)).toBe(true);
  });
});

describe('which question it is', () => {
  it.each([
    ['payment failed', 'payment_failure'],
    ['my card was declined', 'payment_failure'],
    ['my payment was declined twice', 'payment_failure'],
    ['Where can I download my invoice?', 'invoice'],
    ['I need a receipt with my VAT number', 'invoice'],
    ['resume my subscription', 'resume'],
    ['undo my cancellation', 'resume'],
    ['Please set up "Keep your plan" again.', 'resume'],
    ['How do I cancel?', 'cancel'],
    ['Please set up "Cancel at the end of the period" again.', 'cancel'],
    ['Is AGI Workforce down?', 'service_status'],
    ['the site is down', 'service_status'],
    ['Is there an incident right now?', 'service_status'],
    ['Is the bug I reported fixed yet?', 'reported_problem'],
    ['How do I cancel an upload?', 'files'],
    ['How do I export audit logs?', 'general'],
    ['How do I manage team licenses?', 'general'],
    ['Did you have a security incident last month?', 'security'],
    ['Were you hacked?', 'security'],
    ['What license is the CLI under?', 'legal'],
  ])('%j is %s', (text, intent) => {
    expect(classifyIntent(text)).toBe(intent);
  });

  it('does not decline a greeting, and answers thanks as thanks', () => {
    expect(isGreeting('Hi there!')).toBe(true);
    expect(isGreeting('Hi, my export is empty')).toBe(false);
    expect(classifyOutOfScope('how are you today')).toBe('social_chat');
    for (const text of ['ok thanks, that fixed it', 'Thank you!', 'Yes, that worked', 'got it']) {
      expect(isThanks(text), text).toBe(true);
    }
    for (const text of [
      'thanks but it still fails',
      'thanks, how do I cancel?',
      'thanks. can you also refund me',
      "thanks, it doesn't work",
    ]) {
      expect(isThanks(text), text).toBe(false);
    }
  });

  it.each([
    'Do you offer refunds?',
    'What is your refund policy?',
    'Can I get a refund if I cancel early?',
  ])('answers %j from the articles, with no account to read', (text) => {
    expect(asksRefundPolicy(text)).toBe(true);
  });

  it('still reads the account for a refund someone wants', () => {
    expect(asksRefundPolicy('I want a refund for my last payment')).toBe(false);
  });
});

describe('the answer to the assistant’s own question', () => {
  it('keeps the refund when the customer only gives the reason', () => {
    const thread = [
      say('user', 'I want a refund'),
      say('ai', 'What is the reason for the refund?', { turn: 'ask' }),
      say('user', 'I bought it by accident'),
    ];
    expect(classifySupportTurn('I bought it by accident', thread).intent).toBe('refund');
    expect(topicMessages('refund', thread)).toEqual(['I bought it by accident', 'I want a refund']);
  });

  it('keeps the plan change when the customer only names the plan and period', () => {
    const answer = `${BILLING_PLAN_PRICING.max.label}, monthly`;
    const thread = [
      say('user', 'I want to upgrade'),
      say('ai', 'Which plan would you like, and monthly or yearly?', { turn: 'ask' }),
      say('user', answer),
    ];
    expect(classifySupportTurn(answer, thread).intent).toBe('plan_change');
  });

  it('keeps a reason that reads like another subject on its own', () => {
    const thread = [
      say('user', 'I want a refund'),
      say('ai', 'What is the reason for the refund?', { turn: 'ask' }),
      say('user', 'The app keeps crashing'),
    ];
    expect(classifySupportTurn('The app keeps crashing', thread).intent).toBe('refund');
  });

  it('follows a new question instead of the old subject', () => {
    const thread = [
      say('user', 'I want a refund'),
      say('ai', 'What is the reason for the refund?', { turn: 'ask' }),
      say('user', 'What does memory remember?'),
    ];
    expect(classifySupportTurn('What does memory remember?', thread).intent).toBe('general');
  });

  it('takes nothing from an earlier, different subject', () => {
    const thread = [
      say('user', 'I bought the wrong thing by accident'),
      say('user', 'How do I export my chats with the upload tool?'),
      say('user', 'I want a refund'),
    ];
    expect(topicMessages('refund', thread)).toEqual(['I want a refund']);
  });

  it('reads the plan someone is moving to, not the one they leave', () => {
    expect(
      namedPaidPlan(
        `upgrade from ${BILLING_PLAN_PRICING.premium.label} to ${BILLING_PLAN_PRICING.max.label}`,
      ),
    ).toBe('max');
  });
});

describe('which payment a refund is for', () => {
  const row = (ref: string, date: string, amount: string, outcome = 'review') => ({
    ref,
    date,
    amount,
    outcome,
  });
  const THREE = {
    payments: [
      row('charge_dec', 'Dec 3, 2026', '$20.00'),
      row('charge_nov', 'Nov 3, 2026', '$20.00'),
      row('charge_oct', 'Oct 3, 2026', '$49.00'),
    ],
  };
  const pick = (...messages: string[]) =>
    chooseRefundPayment(THREE, messages, 'accidental_purchase');

  it.each([
    ['Refund my December 3 payment, I bought it by accident', 'charge_dec'],
    ['the one on 3rd of November', 'charge_nov'],
    ['the 2026-10-03 one', 'charge_oct'],
    ['my november payment', 'charge_nov'],
    ['the $49 charge', 'charge_oct'],
    ['49.00', 'charge_oct'],
    ['refund my last payment', 'charge_dec'],
  ])('%j is %s', (message, ref) => {
    expect(pick(message)).toEqual({ kind: 'payment', ref });
  });

  it('asks when the words fit several, naming only those', () => {
    expect(pick('the $20 one')).toMatchObject({ kind: 'ask', notFound: false });
    const asked = pick('the $20 one');
    expect(asked.kind === 'ask' && asked.payments.map((payment) => payment['ref'])).toEqual([
      'charge_dec',
      'charge_nov',
    ]);
    expect(pick('by accident', 'I want a refund')).toMatchObject({ kind: 'ask' });
  });

  it('says so when the payment they named is not there', () => {
    expect(pick('the January 9 payment')).toMatchObject({ kind: 'ask', notFound: true });
  });

  it('never offers another payment for one that does not qualify', () => {
    const findings = {
      payments: [
        row('charge_dec', 'Dec 3, 2026', '$20.00', 'ineligible'),
        row('charge_nov', 'Nov 3, 2026', '$20.00'),
      ],
    };
    expect(chooseRefundPayment(findings, ['my December payment'], 'other')).toEqual({
      kind: 'none',
    });
  });

  it('takes either of two identical charges reported as a duplicate, and asks otherwise', () => {
    const twins = {
      payments: [
        row('charge_a', 'Dec 3, 2026', '$20.00'),
        row('charge_b', 'Dec 3, 2026', '$20.00'),
      ],
    };
    expect(chooseRefundPayment(twins, ['the Dec 3 charge, twice'], 'duplicate_charge')).toEqual({
      kind: 'payment',
      ref: 'charge_a',
    });
    expect(chooseRefundPayment(twins, ['the Dec 3 charge'], 'accidental_purchase').kind).toBe(
      'ask',
    );
  });

  it('lets a later correction win over what was said before', () => {
    expect(pick('no, the October one', 'refund the December payment')).toEqual({
      kind: 'payment',
      ref: 'charge_oct',
    });
  });

  it('never reads a reason nobody gave', () => {
    expect(refundReason('I want a refund')).toBeNull();
  });
});

describe('a detailed message reaches the model', () => {
  it('finds articles for a long report, not only for its short form', () => {
    const report = `My voice dictation is not working in Firefox. I press the microphone in the composer, the browser asks
      for permission, I allow it, the ring appears for roughly two seconds and disappears again without writing any words.
      Yesterday morning everything behaved normally on this laptop, then Firefox updated itself overnight to version 146 and
      restarted. I tried a private window, cleared site cookies, unplugged my headset, picked the built-in microphone under
      operating system sound preferences, and rebooted twice. Chrome on the identical machine records and transcribes fine,
      so hardware seems healthy. Colleagues running Ubuntu report similar trouble since the browser release.`;
    expect(retrieveSupportChunks('My voice dictation is not working in Firefox').passedFloor).toBe(
      true,
    );
    expect(retrieveSupportChunks(report).passedFloor).toBe(true);
  });

  it('still finds nothing for a subject no article covers', () => {
    expect(retrieveSupportChunks('zebra quilt fermentation thermodynamics').passedFloor).toBe(
      false,
    );
  });
});
