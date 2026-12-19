/**
 * The third security pass and the live round after it: what counts as a purchase, which keys need
 * no approval, what a person reads on a card, how a tab is phrased, and what a fallback read keeps.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  approvalRequirement,
  pressesNavigationKey,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import { approvalWording, labelFromSignature } from '../src/features/computer-use/approvalWording';
import { isLocalHostName, isLocalIpAddress } from '../src/features/computer-use/hostClass';
import {
  answerSaysOtherTabUnavailable,
  otherTabReference,
  preselectedOtherTab,
  shouldOfferOtherTabs,
} from '../src/features/side-panel/otherTabs';
import { readTabObservationByScript } from '../src/features/side-panel/pageObservation';
import { packagedManifest } from './fixtures/packaged-manifest';

vi.stubGlobal('chrome', { runtime: { getManifest: packagedManifest } });

describe('a navigation key needs no approval and no identified target', () => {
  const press = (
    key: string,
    modifiers: string[] = [],
    pageUrl = 'https://qa-fixtures.example.com/list.html',
  ) =>
    approvalRequirement({
      toolName: 'press_key',
      args: { key, ...(modifiers.length ? { modifiers } : {}) },
      pageUrl,
      targetSignature: null,
    });

  it.each([
    'End',
    'Home',
    'PageUp',
    'PageDown',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Tab',
    'Escape',
  ])('%s on a page with nothing focused proceeds with no card', (key) => {
    expect(press(key)).toEqual({ alwaysAsk: false });
  });

  it('keeps asking when the key is a character, Enter, or a chord that does something else', () => {
    expect(press('a').reason).toBe('unidentified_input');
    expect(press('Enter').reason).toBe('unidentified_input');
    expect(press('End', ['Control']).reason).toBe('unidentified_input');
    expect(press('Backspace').reason).toBe('unidentified_input');
  });

  it('is told apart by the policy, not by the agent loop treating it as typing', () => {
    const input = (key: string, modifiers?: string[]): ActionApprovalInput => ({
      toolName: 'press_key',
      args: { key, ...(modifiers ? { modifiers } : {}) },
      pageUrl: 'https://x.example/',
    });
    expect(pressesNavigationKey(input('PageDown'))).toBe(true);
    expect(pressesNavigationKey(input('PageDown', ['Shift']))).toBe(true);
    expect(pressesNavigationKey(input('PageDown', ['Meta']))).toBe(false);
    expect(pressesNavigationKey({ ...input('PageDown'), toolName: 'type' })).toBe(false);
  });
});

describe('a submit that may be a purchase', () => {
  const submit = (pageUrl: string, label: string, extra: Partial<ActionApprovalInput> = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 4 },
      pageUrl,
      targetSignature: `button||submit||${label}`,
      activation: {
        url: pageUrl,
        kind: 'submit',
        method: 'post',
        submitsForm: true,
        inDialog: false,
      } as never,
      ...extra,
    });

  it.each([
    'https://shop.example.com/checkouts/abc123/information',
    'https://shop.example.com/cart',
    'https://shop.example.com/basket/confirm',
    'https://shop.example.com/order/place',
    'https://shop.example.com/place-order',
    'https://shop.example.com/app#/checkout',
    'https://shop.example.com/app#!/cart',
  ])('treats "Submit order" on %s as a purchase', (url) => {
    expect(submit(url, 'Submit order').reason).toBe('purchase');
  });

  it('does not rely on the address: a payment sign on the page makes any submit a purchase', () => {
    const neutral = 'https://qa-fixtures.example.com/form-simple.html';
    expect(submit(neutral, 'Send order').reason).not.toBe('purchase');
    expect(submit(neutral, 'Send order', { pagePaymentSignal: true }).reason).toBe('purchase');
    expect(submit(neutral, 'Continue', { pagePaymentSignal: true }).reason).toBe('purchase');
    // Enter in a field of that form is the same press.
    expect(
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter' },
        pageUrl: neutral,
        targetSignature: 'input||text|name|Name',
        pagePaymentSignal: true,
      }).reason,
    ).toBe('purchase');
  });

  it.each(['Place order', 'Place your order', 'Pay now', 'Submit payment'])(
    'still treats "%s" as a purchase anywhere',
    (label) => {
      expect(submit('https://qa-fixtures.example.com/form-simple.html', label).reason).toBe(
        'purchase',
      );
    },
  );

  it('leaves an ordinary form submit as one confirmation, not a purchase', () => {
    const requirement = submit('https://qa-fixtures.example.com/form-simple.html', 'Send order');
    expect(requirement).toEqual({ alwaysAsk: true, reason: 'publish', finalSubmit: true });
  });
});

describe('what a person reads on an approval card', () => {
  it('names a form submit by its label and the site, and approves with Submit', () => {
    const wording = approvalWording({
      toolName: 'click',
      args: { index: 14 },
      controlLabel: 'Send order',
      host: 'qa-fixtures-1209.com:8765',
      reason: 'This sends a form or message to the site, or publishes or deletes content.',
      reasonCode: 'publish',
    });
    expect(wording).toEqual({
      title: 'Submit \u201c\u2068Send order\u2069\u201d to qa-fixtures-1209.com:8765?',
      description: '',
      allowLabel: 'Submit',
    });
  });

  it.each([
    ['click', { index: 3 }],
    ['type', { index: 3, text: 'x' }],
    ['press_key', { key: 'Enter', index: 3 }],
    ['select_option', { index: 3, option: 'b' }],
    ['hover', { index: 3 }],
    ['scroll', { index: 3 }],
    ['upload_file', { index: 3 }],
    ['switch_tab', { tabId: 91 }],
    ['unheard_of_tool', {}],
  ])('never shows an element number or a tool name for %s', (toolName, args) => {
    const wording = approvalWording({
      toolName,
      args,
      controlLabel: 'Next',
      host: 'shop.example.com',
      reason: 'Some reason.',
    });
    const text = `${wording.title} ${wording.description}`;
    expect(text).not.toMatch(/\[\d+\]/u);
    expect(text).not.toMatch(/\b(?:element|dropdown) \d/u);
    expect(text).not.toContain(toolName);
    expect(text).not.toMatch(/task tab \d+/u);
  });

  it('reads a control’s label from its signature', () => {
    expect(labelFromSignature('button||submit||Send order')).toBe('Send order');
    expect(labelFromSignature('input||text|first_name|')).toBe('first name');
    expect(labelFromSignature('nonsense')).toBeNull();
  });
});

describe('an address that is not public, in the forms people hide it in', () => {
  it.each([
    '[::7f00:1]',
    '[::ffff:0:7f00:1]',
    '[64:ff9b:1::1]',
    '[64:ff9b:1:2:3:4:5:6]',
    '[2002:c0a8:101::1]',
    '[::ffff:192.168.1.1]',
    '[0:0:0:0:0:0:0:1]',
  ])('classes %s as local', (host) => {
    expect(isLocalIpAddress(host)).toBe(true);
    expect(isLocalHostName(host)).toBe(true);
  });

  it.each(['[::808:808]', '[2002:808:808::1]', '[2606:4700:4700::1111]', '[64:ff9b::808:808]'])(
    'does not class %s as local',
    (host) => {
      expect(isLocalIpAddress(host)).toBe(false);
    },
  );
});

describe('the other tab, said the ordinary ways', () => {
  it.each([
    'Compare this backpack with the one in my other open tab and list the differences',
    'what does my other open tab say',
    'compare with the other tab',
    'look at another tab',
    'check a different tab for me',
    'what is in my second tab',
    'summarize the tab next to this one',
    'the form in the second tab',
    'compare both tabs',
    'compare the two tabs I have open',
    'differences between these two pages',
    'use the tabs I have open',
  ])('offers the row for "%s"', (text) => {
    expect(otherTabReference(text)).not.toBeNull();
    expect(shouldOfferOtherTabs(text, { attachedCount: 0 })).toBe(true);
  });

  it.each([
    'Go to the second page of results',
    'What does the next page say about pricing?',
    'List all the pages on this site',
    'Open the other section',
  ])('does not offer the row for "%s"', (text) => {
    expect(shouldOfferOtherTabs(text, { attachedCount: 0 })).toBe(false);
  });

  it('preselects the one other tab for the plain phrasings', () => {
    const only = {
      tabId: 9,
      windowId: 1,
      url: 'https://x.example/',
      title: 'x',
      host: 'x.example',
      keepsCard: null,
    } as const;
    expect(preselectedOtherTab('Compare this with my other open tab', [only])?.tabId).toBe(9);
    expect(preselectedOtherTab('compare both tabs', [only])).toBeNull();
  });

  it('knows the dead end, so the row is shown instead of it', () => {
    expect(
      answerSaysOtherTabUnavailable(
        'The other tab is not available for me to read. If you attach it, I can compare them.',
      ),
    ).toBe(true);
    expect(answerSaysOtherTabUnavailable("I can't see your other tab from here.")).toBe(true);
    expect(answerSaysOtherTabUnavailable('Here is the comparison of both pages.')).toBe(false);
    expect(answerSaysOtherTabUnavailable('The second table lists three rows.')).toBe(false);
  });
});

describe('the fallback read keeps what a filled form holds', () => {
  function run(): Promise<{ text: string }> {
    // The function the worker would inject runs here, in the page.
    vi.stubGlobal('chrome', {
      runtime: { getManifest: packagedManifest },
      scripting: {
        executeScript: async ({
          func,
          args,
        }: {
          func: (...a: number[]) => unknown;
          args: number[];
        }) => [{ documentId: 'doc-1', result: func(...args) }],
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent ?? '';
      },
    });
    return readTabObservationByScript(7, location.href, 'doc-1');
  }

  it('reports each ordinary field’s live value, never a password or a card', async () => {
    document.body.innerHTML = `<form><label for="n">Full name</label><input id="n" name="n">
      <label for="e">Email</label><input id="e" type="email" name="e">
      <label for="p">Password</label><input id="p" type="password" name="p">
      <label for="c">Card number</label><input id="c" name="cardnumber"></form>`;
    (document.getElementById('n') as HTMLInputElement).value = 'Test Applicant';
    (document.getElementById('e') as HTMLInputElement).value = 'test.applicant@example.com';
    (document.getElementById('p') as HTMLInputElement).value = 'hunter2';
    (document.getElementById('c') as HTMLInputElement).value = '4242424242424242';
    const { text } = await run();
    expect(text).toContain('Current form state');
    expect(text).toContain('Test Applicant');
    expect(text).toContain('test.applicant@example.com');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('4242424242424242');
  });
});

describe('the status line while the turn waits for the person', () => {
  const panel = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
    'utf8',
  );
  const wait = panel.slice(panel.indexOf('async function awaitSitesApproval'));

  it('says it is waiting for the person while the first-run card is open, and reading only once agreed', () => {
    const body = wait.slice(0, wait.indexOf('\n}\n'));
    expect(body).toContain("setThinkingLabel(t('spThinkingWaitingForYou'))");
    expect(body.indexOf('spThinkingWaitingForYou')).toBeLessThan(
      body.indexOf('spThinkingReadingPage'),
    );
    expect(body).toContain('agreed');
  });

  it('offers the row of tabs instead of ending on "I cannot read your other tab"', () => {
    expect(panel).toContain('answerSaysOtherTabUnavailable(existing.content)');
    expect(panel).toContain('offerOtherTabsForRetry?.(');
  });
});
