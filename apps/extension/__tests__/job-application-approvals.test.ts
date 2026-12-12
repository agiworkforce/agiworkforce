import { describe, expect, it } from 'vitest';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { labelFromSignature } from '../src/features/computer-use/approvalWording';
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

  it('submits, sends and posts without asking', () => {
    for (const label of ['Submit application', 'Send', 'Post', 'Apply now'])
      expect(asksInAutoMode(press(label)), label).toBe(false);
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

  it('still asks before money, secrets, sign-in, access and sensitive sites', () => {
    for (const reason of [
      'payment',
      'commitment',
      'authentication',
      'authorization',
      'permission_change',
      'sensitive_site',
      'sensitive_input',
      'site_tool',
      'unidentified_input',
    ] as const)
      expect(asksInAutoMode({ alwaysAsk: true, reason }), reason).toBe(true);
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
