import { describe, expect, it } from 'vitest';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { labelFromSignature } from '../src/features/computer-use/approvalWording';
import {
  consentAskedFor,
  goalAuthorizesConsent,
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
