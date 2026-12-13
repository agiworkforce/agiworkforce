import { describe, expect, it } from 'vitest';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { labelFromSignature } from '../src/features/computer-use/approvalWording';
import { ownWordsAllow } from '../src/features/computer-use/askBeforeActing';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import { BROWSER_TOOL_DEFINITIONS } from '../src/features/computer-use/browserToolDefinitions';
import { ELEMENT_LABEL_MAX_CHARS } from '../src/features/content/elementReader';

// Live run, 2026-12-12: AGI filled a practice job application, asked about a consent box the person
// had already said yes to, cut the box's label mid-sentence, and handed Submit back as if the
// application were an order. The owner then asked for an autonomous Auto, like Claude's.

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

describe('Auto acts on its own and stops only when a step looks unsafe', () => {
  const press = (label: string, extra: Record<string, unknown> = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 9 },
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

  // D-2026-12-12-04: the final send asks once, unless the person's own message already said so.
  it('asks once before the final submit, send or post, and not before Next or Continue', () => {
    for (const label of ['Submit application', 'Send', 'Post', 'Apply now']) {
      expect(press(label).finalSubmit, label).toBe(true);
      expect(asksInAutoMode(press(label)), label).toBe(true);
    }
    for (const label of ['Next', 'Continue', 'Save and continue'])
      expect(asksInAutoMode(press(label)), label).toBe(false);
  });

  it("lets the person's own words answer the final-submit question", () => {
    const submit = press('Submit application');
    for (const goal of [
      'Apply to this job for me with my resume below.',
      'Fill it in, then submit the application.',
      'Do the whole thing fully autonomously.',
    ])
      expect(ownWordsAllow(submit, goal), goal).toBe(true);
    for (const goal of [
      "Fill in the form. Don't submit yet.",
      'Should I submit this?',
      'Fill in the form from my resume.',
    ])
      expect(ownWordsAllow(submit, goal), goal).toBe(false);
  });

  it('never lets words answer a payment, and answers a delete only with a request to delete', () => {
    for (const reason of ['payment', 'purchase', 'commitment', 'sensitive_input'] as const)
      expect(
        ownWordsAllow({ alwaysAsk: true, reason }, 'Do everything fully autonomously and pay.'),
      ).toBe(false);
    const remove = press('Delete account');
    expect(ownWordsAllow(remove, 'Do everything fully autonomously.')).toBe(false);
    expect(ownWordsAllow(remove, 'Delete my old account.')).toBe(true);
    expect(ownWordsAllow(remove, 'Never delete anything.')).toBe(false);
  });

  it('answers sign-in, app access, a program download and a bank site by request or full autonomy', () => {
    const signIn = { alwaysAsk: true, reason: 'authentication' } as const;
    expect(ownWordsAllow(signIn, 'Sign in with my account and check the order.')).toBe(true);
    expect(ownWordsAllow(signIn, 'Check the order.')).toBe(false);
    const access = { alwaysAsk: true, reason: 'authorization' } as const;
    expect(ownWordsAllow(access, 'Connect my GitHub account.')).toBe(true);
    const program = { alwaysAsk: true, reason: 'download', runsCode: true } as const;
    expect(ownWordsAllow(program, 'Download the installer for me.')).toBe(true);
    expect(ownWordsAllow(program, 'Summarize this page.')).toBe(false);
    const bank = { alwaysAsk: true, reason: 'publish', siteClass: 'banking' } as const;
    expect(ownWordsAllow(bank, 'Submit the form.')).toBe(false);
    expect(ownWordsAllow(bank, 'Do this fully autonomously.')).toBe(true);
    expect(ownWordsAllow(signIn, "Don't do anything without asking me.")).toBe(false);
  });

  it('ticks a terms box and uploads a file without asking', () => {
    const terms = approvalRequirement({
      toolName: 'click',
      args: { index: 4 },
      pageUrl: 'https://careers.example.com/apply',
      targetSignature: 'input||checkbox|consent|I agree to the terms',
    });
    expect(terms).toMatchObject({ alwaysAsk: true, reason: 'terms' });
    expect(asksInAutoMode(terms)).toBe(false);
    expect(asksInAutoMode({ alwaysAsk: true, reason: 'upload' })).toBe(false);
    expect(asksInAutoMode({ alwaysAsk: true, reason: 'tab_management' })).toBe(false);
  });

  it("still asks before deleting or cancelling something of the person's", () => {
    for (const label of ['Delete account', 'Remove', 'Cancel subscription', 'Unsubscribe']) {
      const requirement = press(label);
      expect(requirement.destructive, label).toBe(true);
      expect(asksInAutoMode(requirement), label).toBe(true);
    }
  });

  it('still asks before money, secrets, sign-in, access and sensitive sites, and nothing else', () => {
    for (const reason of [
      'payment',
      'commitment',
      'authentication',
      'authorization',
      'permission_change',
      'sensitive_site',
      'sensitive_input',
    ] as const)
      expect(asksInAutoMode({ alwaysAsk: true, reason }), reason).toBe(true);
    for (const reason of ['site_tool', 'unidentified_input', 'selection', 'reload'] as const)
      expect(asksInAutoMode({ alwaysAsk: true, reason }), reason).toBe(false);
  });

  it('downloads an ordinary file and asks before one that can run code', () => {
    const document = approvalRequirement({
      toolName: 'download_file',
      args: { url: 'https://careers.example.com/offer.pdf' },
      pageUrl: 'https://careers.example.com/apply',
    });
    expect(asksInAutoMode(document)).toBe(false);
    const program = approvalRequirement({
      toolName: 'download_file',
      args: { url: 'https://careers.example.com/setup.exe' },
      pageUrl: 'https://careers.example.com/apply',
    });
    expect(program.runsCode).toBe(true);
    expect(asksInAutoMode(program)).toBe(true);
  });

  it('hands a purchase to the person whatever the mode', () => {
    expect(press('Submit', { holdsPayment: true })).toMatchObject({ reason: 'purchase' });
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

describe('the agent finishes what it was asked to do', () => {
  it('tells the panel model and the browser agent that applying includes pressing submit', async () => {
    const { FINISH_RULE } = await import('../src/features/computer-use/browserToolDefinitions');
    const { sidePanelPageGuidance } = await import('../src/features/side-panel/pageGuidance');
    expect(FINISH_RULE).toMatch(/pressing its final submit button/);
    expect(FINISH_RULE).toMatch(/Payments, purchases, passwords and sign-in still go to the user/);
    // Filling is limited to what the person gave: an unsettled required choice is asked, not picked.
    expect(FINISH_RULE).toMatch(/never pick the first or a likely option/);
    expect(FINISH_RULE).toMatch(/never invent a personal fact/);
    expect(sidePanelPageGuidance({ pageAttached: true, readTool: true, actTool: true })).toContain(
      FINISH_RULE,
    );
    expect(sidePanelPageGuidance({ pageAttached: true, readTool: true })).not.toContain(
      FINISH_RULE,
    );
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/features/computer-use/agentLoop.ts', 'utf8')).toContain(
      '`FINISHING: ${FINISH_RULE}',
    );
  });
});

// Inputs from the 2026-12-12 adversarial review of D-2026-12-12-04, each kept as a regression.
describe("the review findings on what the person's words may answer", () => {
  const click = (label: string, pageUrl = 'https://app.example.com/form', extra = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 3 },
      pageUrl,
      targetSignature: `button|button|submit||${label}`,
      activation: { url: pageUrl, kind: 'none', method: 'POST', submitsForm: true, ...extra },
    });

  it('treats a send on a bank as a payment, which words never answer', () => {
    const transfer = click('Send', 'https://secure.chase.com/transfer');
    expect(transfer).toMatchObject({ alwaysAsk: true, reason: 'payment' });
    expect(asksInAutoMode(transfer)).toBe(true);
    expect(ownWordsAllow(transfer, 'Pay my credit card bill autonomously.')).toBe(false);
  });

  it('lets a negation of the step win over a request for full autonomy', () => {
    const submit = click('Submit application');
    for (const goal of [
      "Fill in the form fully autonomously. Don't submit it.",
      "Do it fully autonomously but don't submit",
    ])
      expect(ownWordsAllow(submit, goal), goal).toBe(false);
  });

  it('never reads a negated or vague delete as a request to delete', () => {
    const remove = click('Delete files');
    expect(remove.destructive).toBe(true);
    expect(ownWordsAllow(remove, 'Delete nothing, just list my files')).toBe(false);
    expect(ownWordsAllow(remove, 'Delete the three old drafts.')).toBe(true);
  });

  it('asks before closing an account, terminating, clearing history, revoking or uninstalling', () => {
    for (const label of [
      'Close my account',
      'Terminate',
      'Clear all history',
      'Revoke',
      'Uninstall',
    ]) {
      const requirement = click(label);
      // Revoke is already a permission change; the rest are destructive sends.
      expect(
        requirement.destructive === true || requirement.reason === 'permission_change',
        label,
      ).toBe(true);
      expect(asksInAutoMode(requirement), label).toBe(true);
      if (requirement.destructive)
        expect(ownWordsAllow(requirement, 'Do everything fully autonomously.'), label).toBe(false);
    }
  });

  it('asks at a final send named in another language or not named at all', () => {
    for (const label of ['Enviar', 'Absenden', ''])
      expect(click(label).finalSubmit, label || 'unnamed').toBe(true);
  });

  it('reads no condition, quote, filter or check as permission', () => {
    const submit = click('Submit application');
    for (const goal of [
      'If it looks fine, submit it.',
      'then submit only after I check it',
      'Draft the email; then let me look, and then send.',
      'submit it if all fields are filled',
      'apply filters for remote',
      'Read the email from Bob that says: "please submit the invoice"',
    ])
      expect(ownWordsAllow(submit, goal), goal).toBe(false);
    const signIn = { alwaysAsk: true, reason: 'authentication' } as const;
    expect(ownWordsAllow(signIn, 'Read the page; sign in is not needed')).toBe(false);
    expect(ownWordsAllow(signIn, 'Check if I need to log in')).toBe(false);
    const access = { alwaysAsk: true, reason: 'authorization' } as const;
    expect(ownWordsAllow(access, 'Connect my calendar only if it is free')).toBe(false);
    expect(ownWordsAllow(signIn, "Don't sign in.")).toBe(false);
  });
});
