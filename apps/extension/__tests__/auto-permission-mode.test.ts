import { describe, expect, it, vi } from 'vitest';

import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import {
  actionNeedsApproval,
  type BrowserPermissionMode,
} from '../src/features/computer-use/askBeforeActing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  asksInAutoMode,
  crucialActionCategory,
  isCrucialAction,
} from '../src/features/computer-use/crucialActions';

// A neutral page: a cart is a checkout page, which the policy treats as taking payment.
const PAGE = 'https://shop.example/catalog';

function button(label: string): string {
  return `button|button|submit||${label}`;
}

function asks(
  mode: BrowserPermissionMode,
  input: Parameters<typeof approvalRequirement>[0],
  siteApproved = false,
): Promise<boolean> {
  const requirement = approvalRequirement(input);
  return actionNeedsApproval({
    alwaysAsk: requirement.alwaysAsk,
    reason: requirement.reason,
    crucial: asksInAutoMode(requirement),
    mode,
    allowedForTask: false,
    readsOnly: false,
    siteApproved: vi.fn(async () => siteApproved),
  });
}

describe('Ask first', () => {
  it('does not ask to read, nor for a kind of ordinary step the person allowed for the task', async () => {
    const step = {
      mode: 'ask' as const,
      alwaysAsk: false,
      crucial: false,
      allowedForTask: false,
      readsOnly: false,
      siteApproved: vi.fn(async () => true),
    };
    await expect(actionNeedsApproval(step)).resolves.toBe(true);
    await expect(actionNeedsApproval({ ...step, readsOnly: true })).resolves.toBe(false);
    await expect(actionNeedsApproval({ ...step, allowedForTask: true })).resolves.toBe(false);
    await expect(
      actionNeedsApproval({ ...step, allowedForTask: true, alwaysAsk: true }),
    ).resolves.toBe(true);
  });
});

describe('an upload in Auto', () => {
  it('shows the card where the person picks the file, even when the task was allowed', async () => {
    for (const allowedForTask of [false, true])
      expect(
        await actionNeedsApproval({
          alwaysAsk: true,
          reason: 'upload',
          crucial: false,
          mode: 'auto',
          allowedForTask,
          readsOnly: false,
          siteApproved: vi.fn(async () => true),
        }),
      ).toBe(true);
  });
});

describe('Auto acts on its own and stops only when a step looks unsafe', () => {
  it('navigates, clicks, types and reloads without asking', async () => {
    await expect(
      asks('auto', {
        toolName: 'navigate',
        args: { url: 'https://en.wikipedia.org/wiki/Hobart' },
        pageUrl: PAGE,
      }),
    ).resolves.toBe(false);
    await expect(
      asks('auto', {
        toolName: 'click',
        args: { index: 3 },
        pageUrl: PAGE,
        targetSignature: 'a|link|||Climate',
      }),
    ).resolves.toBe(false);
    await expect(
      asks('auto', {
        toolName: 'type',
        args: { index: 1, text: 'Hobart' },
        pageUrl: PAGE,
        targetSignature: 'input||search|q|Search',
      }),
    ).resolves.toBe(false);
    await expect(asks('auto', { toolName: 'reload', args: {}, pageUrl: PAGE })).resolves.toBe(
      false,
    );
    await expect(
      asks('auto', {
        toolName: 'select_option',
        args: { index: 2, matchBy: 'value', option: 'M' },
        pageUrl: PAGE,
        targetSignature: 'select|||size|Size',
      }),
    ).resolves.toBe(false);
  });

  it.each([
    ['a point inside a frame from another site', { x: 10, y: 10 }],
    ['an index whose element is gone', { index: 4 }],
  ])(
    'clicks %s in Auto, and Ask first asks, though its target cannot be identified',
    async (_label, args) => {
      const input = { toolName: 'click', args, pageUrl: PAGE, targetSignature: null };
      expect(approvalRequirement(input)).toEqual({ alwaysAsk: true, reason: 'unidentified_input' });
      expect(isCrucialAction(approvalRequirement(input))).toBe(false);
      // D-2026-12-12-04: Auto asks only before payments, deletes, final sends, programs, access, sign-in
      // and sensitive sites.
      await expect(asks('auto', input)).resolves.toBe(false);
      await expect(asks('ask', input, true)).resolves.toBe(true);
    },
  );

  it.each(['hover', 'drag', 'swipe'])(
    'runs a %s in Auto whose target cannot be identified',
    async (toolName) => {
      await expect(
        asks('auto', {
          toolName,
          args: { x: 10, y: 10 },
          pageUrl: PAGE,
          targetSignature: null,
          sourceSignature: null,
          destinationSignature: null,
        }),
      ).resolves.toBe(false);
    },
  );

  it('clicks a control that has no readable label in Auto, and Ask first asks', async () => {
    const input = {
      toolName: 'click',
      args: { x: 10, y: 10 },
      pageUrl: PAGE,
      targetSignature: 'canvas||||',
    };
    await expect(asks('auto', input)).resolves.toBe(false);
    await expect(asks('ask', input)).resolves.toBe(true);
  });

  it('is the classification the background passes as the Auto stop', () => {
    // The worker decides through the one shared decision, which passes this classification.
    const background = readFileSync(resolve(process.cwd(), 'src/background.ts'), 'utf8');
    const decision = readFileSync(
      resolve(process.cwd(), 'src/features/computer-use/askBeforeActing.ts'),
      'utf8',
    );
    expect(background).toMatch(/return decideBeforeAction\(\{/);
    expect(decision).toMatch(/crucial: asksInAutoMode\(requirement\)/);
  });

  it.each([
    ['buying', button('Place order'), 'money'],
    ['paying', button('Pay now'), 'money'],
    ['deleting', button('Delete account'), 'speaking_for_user'],
    ['signing in', button('Sign in'), 'secrets'],
    ['granting access', button('Authorize app'), 'speaking_for_user'],
  ])('asks before %s', async (_label, targetSignature, category) => {
    const input = { toolName: 'click', args: { index: 7 }, pageUrl: PAGE, targetSignature };
    expect(crucialActionCategory(approvalRequirement(input))).toBe(category);
    await expect(asks('auto', input)).resolves.toBe(true);
  });

  // D-2026-12-12-04: the final send asks once in Auto, unless the person's own words already said so.
  it.each([
    ['sending', button('Send')],
    ['posting', button('Post')],
    ['submitting a form', button('Submit application')],
  ])('asks once before %s, the final send', async (_label, targetSignature) => {
    const input = { toolName: 'click', args: { index: 7 }, pageUrl: PAGE, targetSignature };
    expect(approvalRequirement(input)).toMatchObject({ alwaysAsk: true, finalSubmit: true });
    await expect(asks('auto', input)).resolves.toBe(true);
    await expect(asks('ask', input)).resolves.toBe(true);
  });

  it.each([
    ['accepting terms', button('I agree to the terms')],
    ['moving to the next step', button('Next')],
    ['continuing', button('Continue')],
  ])('acts without asking when %s, and Ask first still asks', async (_label, targetSignature) => {
    const input = { toolName: 'click', args: { index: 7 }, pageUrl: PAGE, targetSignature };
    expect(approvalRequirement(input).finalSubmit).toBeUndefined();
    await expect(asks('auto', input)).resolves.toBe(false);
  });

  it.each([
    {
      pageUrl: 'https://chase.com/transfer',
      targetSignature: 'select|||account|Destination',
      reason: 'sensitive_site',
    },
    {
      pageUrl: 'https://example.com/settings/permissions',
      targetSignature: 'select|||role|Role',
      reason: 'permission_change',
    },
    {
      pageUrl: PAGE,
      targetSignature: 'select|||memberRole|Member role',
      reason: 'permission_change',
    },
    { pageUrl: PAGE, targetSignature: 'select|||answer|Security code', reason: 'sensitive_input' },
    {
      pageUrl: 'https://example.com/login',
      targetSignature: 'select|||provider|Provider',
      reason: 'authentication',
    },
  ])(
    'keeps the crucial classification for dropdowns: $reason / $pageUrl',
    async ({ pageUrl, targetSignature, reason }) => {
      const input = {
        toolName: 'select_option',
        args: { index: 2, matchBy: 'value', option: 'choice' },
        pageUrl,
        targetSignature,
      };
      expect(approvalRequirement(input)).toMatchObject({ alwaysAsk: true, reason });
      expect(isCrucialAction(approvalRequirement(input))).toBe(true);
      await expect(asks('auto', input)).resolves.toBe(true);
      await expect(asks('yolo', input, true)).resolves.toBe(true);
    },
  );

  it('admits an ordinary dropdown unattended only on an approved site', async () => {
    const input = {
      toolName: 'select_option',
      args: { index: 2, matchBy: 'label', option: 'Afternoon' },
      pageUrl: PAGE,
      targetSignature: 'select|||slot|Delivery window',
    };
    await expect(asks('yolo', input, true)).resolves.toBe(false);
    await expect(asks('yolo', input, false)).resolves.toBe(true);
  });

  it('asks before entering a password or card number and before a program, not a document', async () => {
    await expect(
      asks('auto', {
        toolName: 'type',
        args: { index: 2, text: 'hunter2' },
        pageUrl: PAGE,
        targetSignature: 'input||password|pw|Password',
      }),
    ).resolves.toBe(true);
    await expect(
      asks('auto', {
        toolName: 'type',
        args: { index: 4, text: '4111' },
        pageUrl: PAGE,
        targetSignature: 'input||text|cc|Card number',
      }),
    ).resolves.toBe(true);
    await expect(
      asks('auto', {
        toolName: 'download_file',
        args: { url: 'https://shop.example/installer.exe' },
        pageUrl: PAGE,
      }),
    ).resolves.toBe(true);
    await expect(
      asks('auto', {
        toolName: 'download_file',
        args: { url: 'https://shop.example/invoice.pdf' },
        pageUrl: PAGE,
      }),
    ).resolves.toBe(false);
  });

  it.each([
    { toolName: 'open_tab', args: { url: 'https://shop.example/jobs' } },
    { toolName: 'switch_tab', args: { tabId: 7 } },
  ])('lets Auto perform $toolName and keeps Ask first asking', async (action) => {
    const input = { ...action, pageUrl: PAGE };
    await expect(asks('ask', input, true)).resolves.toBe(true);
    await expect(asks('auto', input)).resolves.toBe(false);
  });

  it.each([
    { toolName: 'open_tab', args: { url: 'https://www.mychart.com/' } },
    {
      toolName: 'switch_tab',
      args: { tabId: 7 },
      tabPlan: { targetUrl: 'https://www.mychart.com/' },
    },
    {
      toolName: 'close_tab',
      args: { tabId: 7, returnToTabId: 8 },
      tabPlan: { targetUrl: PAGE, returnUrl: 'https://www.mychart.com/' },
    },
  ])('asks in every mode before $toolName lands on a sensitive site', async (action) => {
    const input = { ...action, pageUrl: PAGE } as Parameters<typeof approvalRequirement>[0];
    for (const mode of ['auto', 'ask', 'yolo'] as const)
      await expect(asks(mode, input, true)).resolves.toBe(true);
  });

  it('closes a tab it opened in Auto and asks first in Ask first', async () => {
    const input = { toolName: 'close_tab', args: { tabId: 7 }, pageUrl: PAGE };
    expect(crucialActionCategory(approvalRequirement(input))).toBe('destructive');
    await expect(asks('auto', input, true)).resolves.toBe(false);
    await expect(asks('ask', input, true)).resolves.toBe(true);
  });

  it('runs a website-supplied tool in Auto and asks first in Ask first', async () => {
    const input = {
      toolName: 'call_site_tool',
      args: { name: 'save_draft', arguments: {} },
      pageUrl: PAGE,
    };
    expect(crucialActionCategory(approvalRequirement(input))).toBe('unverified_effect');
    await expect(asks('auto', input, true)).resolves.toBe(false);
    await expect(asks('ask', input, true)).resolves.toBe(true);
  });

  it('keeps Ask first asking for everything Auto runs', async () => {
    const navigate = {
      toolName: 'navigate',
      args: { url: 'https://en.wikipedia.org/' },
      pageUrl: PAGE,
    };
    await expect(asks('ask', navigate)).resolves.toBe(true);
    await expect(asks('auto', navigate)).resolves.toBe(false);
    await expect(asks('auto', { toolName: 'reload', args: {}, pageUrl: PAGE }, true)).resolves.toBe(
      false,
    );
  });
});
