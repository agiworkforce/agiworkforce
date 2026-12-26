import { describe, expect, it } from 'vitest';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import {
  stateValues,
  unprovenDoneClaims,
  unsupportedAccountState,
  unsupportedFigures,
} from '../turn/guard';

const LABELS = Object.values(BILLING_PLAN_PRICING).map((plan) => plan.label);
const MAX = BILLING_PLAN_PRICING.max.label;
const FREE_ACCOUNT = ['plan_tier free\nplan_label Free\nstatus none'];

describe('a claim that something was done, whatever else its sentence says', () => {
  it.each([
    "I've refunded your last payment, and it may take a few days to appear.",
    "I've cancelled your subscription, so if you change your mind you can resume.",
    'No problem, your refund has been issued.',
    'Your subscription was cancelled on May 3.',
    'On May 3 your subscription was cancelled.',
    'I have ended your subscription.',
    'When I checked, your refund was issued already.',
    'Once more, I have refunded it.',
    'If you check your bank, your refund has been issued.',
    'I have refunded the charge once you asked.',
    'Not to worry, we cancelled the plan.',
    'On 3 May your subscription was cancelled.',
    'If your plan was cancelled by mistake, your refund has been issued.',
  ])('is caught: %j', (text) => {
    expect(unprovenDoneClaims(text, []).length).toBeGreaterThan(0);
  });

  it.each([
    'If your plan was cancelled, you can start it again from Settings.',
    'Once your refund has been issued, your bank may need a few days.',
    'Your plan is cancelled once you confirm the card.',
    'It may have been refunded by the store.',
    'This may have been refunded by the store.',
    "If you're eligible, the refund is approved at once.",
    'If you cancel, your subscription is cancelled at the end of the period.',
    'No refund has been issued on this account, and none is pending.',
    "I can't see that your refund has been issued.",
    'I checked whether your payment was refunded.',
  ])('is not read into a sentence that only supposes it: %j', (text) => {
    expect(unprovenDoneClaims(text, [])).toEqual([]);
  });

  it('reads a list of usual causes as what may have happened, and no other list', () => {
    const causes =
      '- A payment was refunded. A refunded plan ends at once.\n- The plan was cancelled.';
    expect(
      unprovenDoneClaims(`If you were charged, these are the usual causes:\n${causes}`, []),
    ).toEqual([]);
    expect(unprovenDoneClaims(`Possible reasons:\n\n${causes}`, [])).toEqual([]);
    for (const said of [
      `Here is what I found:\n${causes}`,
      `The reasons for your charge:\n${causes}`,
      `These are the usual causes:\n- The card expired.\n\nYour payment was refunded.`,
      `These are the usual causes:\n- I refunded your payment.`,
    ]) {
      expect(unprovenDoneClaims(said, []).length, said).toBeGreaterThan(0);
    }
  });

  it('accepts the ended plan a check shows', () => {
    expect(
      unprovenDoneClaims(
        'Your subscription was cancelled on May 3.',
        [],
        stateValues([{ status: 'canceled' }]),
      ),
    ).toEqual([]);
  });
});

describe('a product problem said to be fixed', () => {
  const statuses = (status: string) => stateValues([{ problems: [{ status }] }]);

  it.each([
    'This bug has been fixed.',
    "It's fixed.",
    'The export problem is now resolved.',
    'A fix for the empty export has been released.',
    'The fix is available in version 1.4.0.',
  ])('needs a check that says so: %j', (text) => {
    expect(unprovenDoneClaims(text, []).length).toBeGreaterThan(0);
    expect(unprovenDoneClaims(text, [], statuses('investigating')).length).toBeGreaterThan(0);
  });

  it('is not proven by a change that only waits for its release', () => {
    expect(
      unprovenDoneClaims('A fix has been released.', [], statuses('fix_waiting_for_release')),
    ).toHaveLength(1);
    expect(unprovenDoneClaims('A fix has been released.', [], statuses('fix_released'))).toEqual(
      [],
    );
    expect(unprovenDoneClaims('This bug is fixed.', [], statuses('fix_released'))).toHaveLength(1);
    expect(unprovenDoneClaims('This bug is fixed.', [], statuses('fixed'))).toEqual([]);
  });

  it('lets a support case be resolved in the word its status uses', () => {
    expect(
      unprovenDoneClaims(
        'Your last case: it was resolved.',
        [],
        stateValues([{ case_status: 'resolved' }]),
      ),
    ).toEqual([]);
  });

  it('leaves how to fix something alone', () => {
    expect(
      unprovenDoneClaims('This error is fixed by reloading the page. A fix is being made.', []),
    ).toEqual([]);
  });
});

describe('a plan the checks do not show', () => {
  it.each([
    `You are subscribed to ${MAX}.`,
    `You're currently on ${MAX}.`,
    `Your account is on the ${MAX} plan.`,
    `Your ${MAX} plan renews next month.`,
    `You're on ${MAX}, so if you upgrade you keep your history.`,
    `When I checked, you're on ${MAX}.`,
  ])('is withheld: %j', (text) => {
    expect(unsupportedAccountState(text, LABELS, FREE_ACCOUNT).length).toBeGreaterThan(0);
  });

  it.each([
    `If you're on ${MAX}, your ${MAX} plan includes it.`,
    `${MAX} includes more usage.`,
    'You are on the Free plan.',
  ])('is not read into %j', (text) => {
    expect(unsupportedAccountState(text, LABELS, FREE_ACCOUNT)).toEqual([]);
  });
});

describe('small figures that state a fact', () => {
  it.each([
    'Your refund of $5 was requested.',
    'You were charged 3 times.',
    'It takes three days.',
  ])('need a source: %j', (text) => {
    expect(unsupportedFigures(text, ['nothing about it']).length).toBeGreaterThan(0);
  });

  it('accept the source in words or digits, and leave steps alone', () => {
    expect(unsupportedFigures('It takes 3 business days.', ['within three business days'])).toEqual(
      [],
    );
    expect(unsupportedFigures('You were charged 2 times.', ['Read 2 web payments.'])).toEqual([]);
    // What was looked for and not found is no count of what there is.
    expect(unsupportedFigures("I can't see the two charges from here.", [])).toEqual([]);
    expect(unsupportedFigures("I couldn't find either of the 2 payments.", [])).toEqual([]);
    expect(unsupportedFigures("I can't see why, but there are two charges.", [])).toEqual(['2']);
    expect(unsupportedFigures('Step 1: open Settings. There are 2 options.', [])).toEqual([]);
  });
});
