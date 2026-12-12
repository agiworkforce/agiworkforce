import { describe, expect, it } from 'vitest';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { labelFromSignature } from '../src/features/computer-use/approvalWording';
import {
  consentAskedFor,
  goalAuthorizesConsent,
  goalAuthorizesSubmit,
  submitAskedFor,
} from '../src/features/computer-use/askBeforeActing';
import { BROWSER_TOOL_DEFINITIONS } from '../src/features/computer-use/browserToolDefinitions';
import { ELEMENT_LABEL_MAX_CHARS } from '../src/features/content/elementReader';

// Live run, 2026-12-12: AGI filled a practice job application, asked again about a consent box the
// person had already said yes to, cut the box's label mid-sentence, and handed Submit back as if the
// application were an order.

const CONSENT_LINE = 'I agree that Northwind Labs may store my application for 12 months';

describe('a job application is submitted like a message, after one confirmation', () => {
  const commits = (() => {
    const click = BROWSER_TOOL_DEFINITIONS.find((tool) => tool.function.name === 'click');
    const properties = click?.function.parameters?.['properties'] as
      Record<string, { description?: string }> | undefined;
    return properties?.['commits']?.description ?? '';
  })();

  it('tells the model an application is a message, not an order', () => {
    expect(commits).toMatch(/message: [^.]*application/);
    expect(commits).not.toMatch(/order: [^.]*application/);
  });

  it('asks once before a declared application submit and does not hand it over', () => {
    const requirement = approvalRequirement({
      toolName: 'click',
      args: { index: 9, commits: 'message' },
      pageUrl: 'https://careers.example.com/apply',
      targetSignature: 'button|button|submit||Submit application',
    });
    expect(requirement).toMatchObject({ alwaysAsk: true, reason: 'publish' });
  });
});

describe('a submit the person already asked for in their own message', () => {
  const form = (label: string, extra: Record<string, unknown> = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 9, commits: 'message' },
      pageUrl: 'https://careers.example.com/apply',
      targetSignature: `button|button|submit||${label}`,
      activation: {
        url: 'https://careers.example.com/apply',
        kind: 'none',
        method: 'POST',
        submitsForm: true,
        ...extra,
      },
    });

  it('marks a plain form send button as a form submission', () => {
    expect(form('Submit application')).toMatchObject({
      alwaysAsk: true,
      reason: 'publish',
      formSubmission: true,
    });
    expect(form('Apply now').formSubmission).toBe(true);
    // An application form sent by script often has no method, which the browser reads as GET.
    expect(form('Submit application', { method: 'GET' }).formSubmission).toBe(true);
  });

  it('never marks a delete, a payment, a sign-in, a dialog answer or a search', () => {
    expect(form('Delete account').formSubmission).toBeUndefined();
    expect(form('Submit and pay').formSubmission).toBeUndefined();
    expect(form('Sign in').formSubmission).toBeUndefined();
    expect(form('Apply coupon').formSubmission).toBeUndefined();
    expect(form('Apply filters').formSubmission).toBeUndefined();
    expect(form('Submit', { inDialog: true }).formSubmission).toBeUndefined();
    expect(form('Submit', { holdsPayment: true }).formSubmission).toBeUndefined();
    expect(form('Search', { method: 'GET' }).formSubmission).toBeUndefined();
  });

  it.each([
    'Then submit the application.',
    'Yes, tick the consent box. Then submit the application.',
    'Please send it.',
    'Fill it in and submit.',
    'Go ahead and apply for me.',
  ])('counts "%s" as asking to submit', (goal) => {
    expect(goalAuthorizesSubmit(goal)).toBe(true);
  });

  it.each([
    "Fill in every field the resume answers. Don't submit yet: tell me what is left.",
    'Do not submit the form.',
    'Stop before you submit.',
    'Should I submit this now?',
    'What happens when I submit?',
    'Fill in the form from my resume.',
  ])('does not count "%s" as asking to submit', (goal) => {
    expect(goalAuthorizesSubmit(goal)).toBe(false);
  });

  it('skips the second question only for a plain form submission, in Auto or Full access', () => {
    const goal = 'Then submit the application.';
    const ask = (
      formSubmission: boolean,
      mode: 'ask' | 'auto' | 'full' | 'yolo',
      reason = 'publish' as const,
    ) => submitAskedFor({ reason, formSubmission, mode, goal });
    expect(ask(true, 'auto')).toBe(true);
    expect(ask(true, 'full')).toBe(true);
    expect(ask(true, 'ask')).toBe(false);
    expect(ask(true, 'yolo')).toBe(false);
    expect(ask(false, 'auto')).toBe(false);
  });
});

describe('consent the person already gave in their own message', () => {
  it.each([
    'Yes, tick the consent box. Then submit the application.',
    'Please check the consent checkbox and submit.',
    'Accept the terms and send it.',
    'Go ahead and agree to the privacy policy.',
  ])('counts "%s" as agreeing', (goal) => {
    expect(goalAuthorizesConsent(goal)).toBe(true);
  });

  it.each([
    'Do not tick the consent box.',
    'Leave the consent box unticked and stop before submitting.',
    'What does the consent checkbox mean?',
    'Should I accept the terms?',
    'Fill in the form from my resume.',
    'Check the form for mistakes.',
  ])('does not count "%s" as agreeing', (goal) => {
    expect(goalAuthorizesConsent(goal)).toBe(false);
  });

  it('skips the second question only for terms, and only in Auto or Full access', () => {
    const goal = 'Yes, tick the consent box.';
    expect(consentAskedFor({ reason: 'terms', mode: 'auto', goal })).toBe(true);
    expect(consentAskedFor({ reason: 'terms', mode: 'full', goal })).toBe(true);
    expect(consentAskedFor({ reason: 'terms', mode: 'ask', goal })).toBe(false);
    expect(consentAskedFor({ reason: 'terms', mode: 'yolo', goal })).toBe(false);
    expect(consentAskedFor({ reason: 'publish', mode: 'auto', goal })).toBe(false);
    expect(consentAskedFor({ reason: 'purchase', mode: 'auto', goal })).toBe(false);
  });
});

describe('a long control label on an approval card', () => {
  it('ends at a whole word with an ellipsis when the page reader cut it', () => {
    const cut = CONSENT_LINE.slice(0, ELEMENT_LABEL_MAX_CHARS);
    expect(labelFromSignature(`input||checkbox|consent|${cut}`)).toBe(
      'I agree that Northwind Labs may store my application for…',
    );
  });

  it('keeps a short label as it is', () => {
    expect(labelFromSignature('button|button|submit||Submit application')).toBe(
      'Submit application',
    );
  });
});
