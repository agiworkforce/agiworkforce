import { describe, expect, it } from 'vitest';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPORT_TURN_SYSTEM_PROMPT_V1 } from '../prompt/turn-system-prompt';
import { SUPPORT_TURN_SYSTEM_PROMPT_V2 } from '../prompt/turn-system-prompt-v2';
import { classifySupportTurn, detectFrustration, isExplicitHumanRequest } from '../turn/intent';
import {
  doneClaims,
  stateValues,
  stripLinks,
  unprovenDoneClaims,
  unsupportedAccountState,
  unsupportedFigures,
} from '../turn/guard';
import type { SupportTurnThreadMessage } from '../turn-types';

const PREMIUM = BILLING_PLAN_PRICING.premium.label;

function user(body: string, seq = 1): SupportTurnThreadMessage {
  return {
    seq,
    author: 'user',
    kind: 'message',
    eventType: null,
    body,
    createdAt: '2026-12-13T10:00:00Z',
  };
}

describe('the turn system prompt', () => {
  it('is a constant that no customer, article or tool text can reach', () => {
    for (const prompt of [SUPPORT_TURN_SYSTEM_PROMPT_V1, SUPPORT_TURN_SYSTEM_PROMPT_V2]) {
      expect(prompt).not.toMatch(/\$\{|\{\{|<%/);
    }
  });

  it.each(['turn-system-prompt.ts', 'turn-system-prompt-v2.ts'])(
    '%s imports nothing, so the manifest can import it without a cycle',
    (file) => {
      const source = readFileSync(join(__dirname, '..', 'prompt', file), 'utf8');
      expect(source).not.toMatch(/^import /m);
    },
  );
});

describe('an explicit request for a person', () => {
  it.each([
    'Can I talk to a human?',
    'I need to speak with someone from support',
    'get me a real person',
    'representative please',
    'agent',
    'transfer me to a specialist',
    'stop the bot, I want a human',
    "I'd like a human",
    'is there someone I can talk to?',
    'get me a manager',
    'can I get a person',
    'let me speak to someone',
  ])('is recognised: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(true);
  });

  it.each([
    'The agent is not executing tools',
    'my AGI Work agent stopped',
    'how do I add a person to my team?',
    'Is a human reviewing my refund?',
  ])('is not read into a product question: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(false);
  });
});

describe('frustration', () => {
  it.each([
    'This is ridiculous, I was charged twice!!',
    'STILL NOT WORKING AFTER ALL THIS',
    'this is the third time I ask',
    'nobody answers me',
  ])('is noticed and raises the priority: %j', (text) => {
    expect(detectFrustration(text, [user(text)])).toBe(true);
  });

  it('raises a billing case to urgent', () => {
    const text = 'I was charged twice, this is unacceptable';
    expect(classifySupportTurn(text, [user(text)])).toMatchObject({
      intent: 'billing_charge',
      category: 'billing',
      priority: 'urgent',
      frustrated: true,
    });
  });

  it('leaves a calm question at its base priority', () => {
    const text = 'How do I export my data?';
    expect(classifySupportTurn(text, [user(text)]).frustrated).toBe(false);
  });
});

describe('the fabrication guard', () => {
  it('accepts a date written differently from its ISO source', () => {
    expect(
      unsupportedFigures('It renews on 12/01/2027.', [
        'current_period_end 2027-01-12T00:00:00.000Z',
      ]),
    ).toEqual([]);
  });

  it('treats a month in words as a date claim', () => {
    expect(
      unsupportedFigures('Billing will review your December invoice.', ['look at your invoice']),
    ).toEqual(['december']);
    expect(
      unsupportedFigures('Your December invoice was paid.', ['date 2026-12-01 status paid']),
    ).toEqual([]);
    expect(
      unsupportedFigures(
        'now, and your devices, API keys and shared connectors are disconnected.',
        [],
      ),
    ).toEqual([]);
  });

  it('refuses an amount nobody verified', () => {
    expect(unsupportedFigures('You paid $49.99.', ['amount $20.00'])).toEqual(['49.99']);
  });

  it('does not let one figure hide inside a longer one', () => {
    expect(unsupportedFigures('You have 20 left.', ['limit 200'])).toEqual(['20']);
  });

  it.each([
    "I've cancelled your subscription.",
    'Your refund has been issued.',
    'We refunded the charge.',
    "I've opened a case for you.",
    "It's done.",
    'The duplicate charge has been refunded.',
    'A refund has been issued.',
    `Your ${PREMIUM} subscription has been cancelled.`,
  ])('finds a claim that an action was done: %j', (text) => {
    expect(doneClaims(text).length).toBeGreaterThan(0);
  });

  it.each(['No refund has been issued on this account.', "Your plan hasn't been cancelled."])(
    'does not read a denial as a claim: %j',
    (text) => {
      expect(doneClaims(text)).toEqual([]);
    },
  );

  it.each([
    'The card below cancels your subscription at the end of the period once you confirm it.',
    'A refunded plan ends when the refund is made.',
    'The previous address is removed from the account.',
  ])('does not mistake a description for a done claim: %j', (text) => {
    expect(doneClaims(text)).toEqual([]);
  });

  it('keeps link text and drops the address', () => {
    expect(
      stripLinks('Open [Settings](https://example.com/settings) or https://evil.example now.'),
    ).toBe('Open Settings or now.');
  });
});

describe('done-claims need the matching completion event', () => {
  const caseOpened = {
    eventType: 'case_opened',
    payload: { referenceId: 'S-1', commitment: null },
  };
  const pendingRefund = {
    eventType: 'refund_update',
    payload: {
      refundRequestId: 'x',
      state: 'pending',
      amountCents: 2000,
      currency: 'usd',
      facts: [],
    },
  };
  const refunded = { ...pendingRefund, payload: { ...pendingRefund.payload, state: 'refunded' } };
  const cancelled = {
    eventType: 'action_completed',
    payload: {
      proposalId: null,
      actionId: 'subscription.cancel_at_period_end',
      title: 'Cancel',
      outcome: 'ok',
      facts: [],
    },
  };
  const cancelFailed = { ...cancelled, payload: { ...cancelled.payload, outcome: 'failed' } };

  it.each([
    'Manage billing opens the billing portal where your subscription is changed.',
    'Your subscription is changed through Manage billing on that page.',
    'The plan is changed in the billing portal, not in this chat.',
  ])('reads %j as where an action is done, not as a claim it was done', (text) => {
    expect(unprovenDoneClaims(text, [])).toEqual([]);
  });

  it.each([
    'Your subscription has been changed.',
    'Your plan was changed to Premium.',
    'Your subscription is changed.',
    "That's where I changed your plan.",
  ])('still reads %j as a claim that needs a completion event', (text) => {
    expect(unprovenDoneClaims(text, [])).toHaveLength(1);
  });

  it.each([
    'Use the password reset link on the sign-in page.',
    'A password reset email goes to the address on your account.',
  ])('reads %j as naming a reset, not as a claim one was done', (text) => {
    expect(unprovenDoneClaims(text, [])).toEqual([]);
  });

  it.each(['Your password has been reset.', 'Your password was reset.', 'I reset your password.'])(
    'still reads %j as a claim that needs a completion event',
    (text) => {
      expect(unprovenDoneClaims(text, [])).toHaveLength(1);
    },
  );

  describe('a plan said to be applied or activated', () => {
    const labels = Object.values(BILLING_PLAN_PRICING).map((plan) => plan.label);
    const premiumActive = stateValues([{ plan_tier: 'premium', subscription_status: 'active' }]);
    const premiumPastDue = stateValues([{ plan_tier: 'premium', subscription_status: 'past_due' }]);

    it.each([
      `Your ${BILLING_PLAN_PRICING.premium.label} plan is applied to your account.`,
      'Your plan is activated.',
    ])('reads %j as the status the checks show when the subscription is active', (text) => {
      expect(unprovenDoneClaims(text, [], premiumActive, labels)).toEqual([]);
    });

    it('still needs proof when the plan it names is not the plan a check shows', () => {
      expect(
        unprovenDoneClaims(
          `Your ${BILLING_PLAN_PRICING.max.label} plan is applied.`,
          [],
          premiumActive,
          labels,
        ),
      ).toHaveLength(1);
    });

    it('still needs proof when no check shows an active subscription', () => {
      expect(
        unprovenDoneClaims(
          `Your ${BILLING_PLAN_PRICING.premium.label} plan is applied.`,
          [],
          premiumPastDue,
          labels,
        ),
      ).toHaveLength(1);
    });

    it('never reads an upgrade as the fact of a status', () => {
      expect(unprovenDoneClaims('Your plan was upgraded.', [], premiumActive, labels)).toHaveLength(
        1,
      );
    });
  });

  it('does not let an unrelated event unlock a refund claim', () => {
    expect(unprovenDoneClaims("I've refunded your charge.", [caseOpened])).toHaveLength(1);
  });

  it('does not accept a pending refund as a refunded one', () => {
    expect(unprovenDoneClaims('Your refund has been issued.', [pendingRefund])).toHaveLength(1);
    expect(unprovenDoneClaims('Your refund has been issued.', [refunded])).toEqual([]);
  });

  it('accepts a cancellation only after it succeeded', () => {
    expect(
      unprovenDoneClaims('Your subscription has been cancelled.', [cancelFailed]),
    ).toHaveLength(1);
    expect(unprovenDoneClaims('Your subscription has been cancelled.', [cancelled])).toEqual([]);
  });

  it('accepts "I escalated it" only after a case opened', () => {
    expect(unprovenDoneClaims("I've escalated this to the team.", [])).toHaveLength(1);
    expect(unprovenDoneClaims("I've escalated this to the team.", [caseOpened])).toEqual([]);
  });
});

describe('a passive statement of what happened to a payment', () => {
  const paidOnly = stateValues([
    { payments: [{ ref: 'charge_x', status: 'paid', refunded: null, refund_request: null }] },
  ]);
  const refundedRow = stateValues([
    { payments: [{ ref: 'charge_x', status: 'refunded', refunded: '$20.00' }] },
  ]);

  it('passes when a row says it happened', () => {
    expect(unprovenDoneClaims('Your payment was refunded on 2026-12-01.', [], refundedRow)).toEqual(
      [],
    );
  });

  it('fails when only the column name exists', () => {
    expect(unprovenDoneClaims('Your payment was refunded.', [], paidOnly)).toHaveLength(1);
    expect(unprovenDoneClaims('Your refund has been processed.', [], paidOnly)).toHaveLength(1);
  });

  it('accepts "processed" for a paid payment but not for an unpaid one', () => {
    expect(unprovenDoneClaims('Your payment was processed.', [], paidOnly)).toEqual([]);
    const unpaid = stateValues([{ payments: [{ status: 'unpaid', refunded: null }] }]);
    expect(unprovenDoneClaims('Your payment was processed.', [], unpaid)).toHaveLength(1);
  });

  it('passes a state a check names in the same word', () => {
    const connectors = stateValues([{ connectors: [{ name: 'Gmail', status: 'disconnected' }] }]);
    expect(unprovenDoneClaims('Your Gmail connector was disconnected.', [], connectors)).toEqual(
      [],
    );
  });

  it('never lets a check stand in for "I refunded it"', () => {
    expect(unprovenDoneClaims("I've refunded your payment.", [], refundedRow)).toHaveLength(1);
  });
});

describe('statements of plan and status', () => {
  const labels = Object.values(BILLING_PLAN_PRICING).map((plan) => plan.label);
  const findings = [`plan_tier premium\nplan_label ${PREMIUM}\nstatus past_due`];

  it('refuses a plan the checks do not show', () => {
    expect(
      unsupportedAccountState(
        `Your plan is ${BILLING_PLAN_PRICING.max.label} and it renews monthly.`,
        labels,
        findings,
      ),
    ).toHaveLength(1);
  });

  it('refuses a status the checks do not show', () => {
    expect(
      unsupportedAccountState(`Your ${PREMIUM} subscription is active.`, labels, findings),
    ).toHaveLength(1);
  });

  it('accepts the plan and status the checks show', () => {
    expect(
      unsupportedAccountState(
        `You're on ${PREMIUM}, and your subscription is past due.`,
        labels,
        findings,
      ),
    ).toEqual([]);
  });

  it('refuses any plan statement when nothing was checked', () => {
    expect(unsupportedAccountState("You're on the Free plan.", labels, [])).toHaveLength(1);
  });
});

describe('plan statements that are not about this customer', () => {
  const labels = Object.values(BILLING_PLAN_PRICING).map((plan) => plan.label);
  const premiumActive = ['plan_tier basic\nsubscription_status active'];

  it.each([
    'With Auto (free) you have Free routing, whose capacity varies.',
    'If you were on Max, the model would show an Upgrade badge.',
    'You have Max usage only on the Max plan if you upgrade.',
  ])('does not read %j as a claim about the plan', (text) => {
    expect(unsupportedAccountState(text, labels, premiumActive)).toEqual([]);
  });

  it('still refuses a plain wrong plan', () => {
    expect(
      unsupportedAccountState(`You have a ${PREMIUM} plan.`, labels, premiumActive),
    ).toHaveLength(1);
  });

  it('still refuses a guessed plan, which is a claim about this customer', () => {
    expect(
      unsupportedAccountState(
        `You're on ${BILLING_PLAN_PRICING.max.label}, most likely.`,
        labels,
        premiumActive,
      ),
    ).toHaveLength(1);
  });
});

describe('plan and case status questions read the account', () => {
  it.each([
    ['What plan am I on and when does it renew?', 'account_status'],
    ['Which subscription do I have?', 'account_status'],
    ['What is the status of my ticket #48213?', 'case_status'],
    ['Did support reply to my case yet?', 'case_status'],
  ])('%j is %s', (text, intent) => {
    expect(classifySupportTurn(text, [user(text)]).intent).toBe(intent);
  });
});
