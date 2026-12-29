/**
 * The fourth security pass and the live round after it: payment steps on pages that show payment,
 * what a card names and how, what a filled field reads as, what a key may do with nothing focused,
 * and what happens to a card nobody answered.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activatesFocusedControl,
  approvalRequirement,
  isEnterKey,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import {
  isolatedQuote,
  labelFromSignature,
  sanitizeCardLabel,
} from '../src/features/computer-use/approvalWording';
import { detectPaymentSignals } from '../src/features/computer-use/paymentSignal';
import { createDomElementReader } from '../src/features/content/elementReader';
import { sanitizePageText } from '../src/background/policy';
import { readTabObservationByScript } from '../src/features/side-panel/pageObservation';
import { buildBrowserApprovalCard } from '../src/features/side-panel/computerUsePanel';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';
import { packagedManifest } from './fixtures/packaged-manifest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(join(here, '..', path), 'utf8');

vi.stubGlobal('chrome', { runtime: { getManifest: packagedManifest } });

const PAY_PAGE = 'https://qa-fixtures.example.com/review.html';

function decide(
  input: Partial<ActionApprovalInput> & Pick<ActionApprovalInput, 'toolName' | 'args'>,
) {
  return approvalRequirement({ pageUrl: PAY_PAGE, ...input });
}

describe('Medium 2a: a key that activates the focused control is held to what a click is', () => {
  it('knows the keys: Enter, Return, the keypad Enter and Space', () => {
    for (const key of ['Enter', 'Return', 'NumpadEnter', 'Space', ' ']) {
      expect(activatesFocusedControl('press_key', { key }), key).toBe(true);
    }
    for (const key of ['a', 'Tab', 'ArrowDown', 'Escape'])
      expect(activatesFocusedControl('press_key', { key }), key).toBe(false);
    expect(activatesFocusedControl('click', {})).toBe(true);
    expect(activatesFocusedControl('hover', {})).toBe(false);
    expect(isEnterKey('NumpadEnter')).toBe(true);
  });

  it.each(['Space', ' ', 'Enter', 'NumpadEnter'])(
    'is a purchase on a page that shows payment when %s presses a focused submit',
    (key) => {
      const requirement = decide({
        toolName: 'press_key',
        args: { key },
        targetSignature: 'button||submit||Continue|Continue',
        pagePaymentSignal: true,
        activation: { url: null, kind: 'none', method: 'post', submitsForm: true, inDialog: false },
      });
      expect(requirement).toEqual({ alwaysAsk: true, reason: 'purchase' });
    },
  );

  it('is not a purchase without a sign of payment: a form submit is one confirmation', () => {
    const requirement = decide({
      toolName: 'press_key',
      args: { key: 'Space' },
      targetSignature: 'button||submit||Send|Send',
      activation: { url: null, kind: 'none', method: 'post', submitsForm: true, inDialog: false },
    });
    expect(requirement).toEqual({ alwaysAsk: true, reason: 'publish' });
  });
});

describe('Medium 2b: on a page that shows payment, a button that is not plainly benign is a payment step', () => {
  const press = (signature: string, toolName: 'click' | 'press_key' = 'click') =>
    decide({
      toolName,
      args: toolName === 'click' ? { index: 3 } : { key: 'Space' },
      targetSignature: signature,
      pagePaymentSignal: true,
    });

  it('hands a type=button "Continue" that no form submits to the person', () => {
    expect(press('button||button||Continue|Continue')).toEqual({
      alwaysAsk: true,
      reason: 'purchase',
    });
    expect(press('button||button||Continue|Continue', 'press_key').reason).toBe('purchase');
    // Nothing names it at all: unsure is a purchase.
    expect(press('button||button||||').reason).toBe('purchase');
  });

  it.each([
    'Back',
    'Go back',
    'Close',
    'Dismiss',
    'Expand',
    'Show details',
    'Increase quantity',
    'Decrease quantity',
    '+',
    '\u2212',
    'Zur\u00fcck',
    'Fermer',
  ])('leaves "%s" alone', (label) => {
    expect(press(`button||button||${label}|${label}`).reason).not.toBe('purchase');
  });

  it('judges every name the control has: "Pay now" labelled "Close" is not benign', () => {
    // aria-label "Close", visible text "Pay now": the visible text is carried as an extra part.
    expect(press('button||button||Close|Close|Pay now').reason).toBe('purchase');
    // Benign on every name it has.
    expect(press('button||button||Close|Close|Close').reason).not.toBe('purchase');
  });

  it('does not touch the same buttons on a page that shows no payment', () => {
    const requirement = decide({
      toolName: 'click',
      args: { index: 3 },
      targetSignature: 'button||button||Continue|Continue',
    });
    expect(requirement.reason).not.toBe('purchase');
  });
});

describe('Medium 2c: the payment check', () => {
  function pageWith(markup: string): Document {
    document.body.innerHTML = markup;
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent ?? '';
      },
    });
    return document;
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    'Order total: $48.20',
    'Gesamtsumme 49,99 \u20ac',
    'Subtotal 20.00 USD',
    '\u5408\u8a08 \u00a54,980',
  ])('does not take a visible total alone ("%s") for a payment page', (text) => {
    expect(detectPaymentSignals(pageWith(`<main><p>${text}</p></main>`))).toBe('none');
  });

  it('does not take a wallet button for one either: those sit on product pages', () => {
    expect(detectPaymentSignals(pageWith('<button>Buy with Shop Pay</button>'))).toBe('none');
    expect(detectPaymentSignals(pageWith('<div class="express-checkout-element"></div>'))).toBe(
      'none',
    );
    expect(
      detectPaymentSignals(pageWith('<iframe src="https://www.paypal.com/smart/button"></iframe>')),
    ).toBe('none');
  });

  it('sees a card field, a bank field and a processor card frame', () => {
    expect(detectPaymentSignals(pageWith('<input autocomplete="cc-number">'))).toBe('payment');
    expect(detectPaymentSignals(pageWith('<input name="iban">'))).toBe('payment');
    expect(detectPaymentSignals(pageWith('<input name="routing_number">'))).toBe('payment');
    expect(
      detectPaymentSignals(pageWith('<iframe src="https://js.stripe.com/v3/x.html"></iframe>')),
    ).toBe('payment');
    expect(detectPaymentSignals(pageWith('<form><input name="q"></form>'))).toBe('none');
  });

  it('never reads a check that could not finish as "no payment"', () => {
    const page = pageWith('<main><p>Nothing to see</p></main>');
    const broken = vi.spyOn(page, 'querySelectorAll').mockImplementation(() => {
      throw new Error('hooked by the page');
    });
    try {
      expect(detectPaymentSignals(page)).toBe('unreadable');
    } finally {
      broken.mockRestore();
    }
    // The driver treats anything but a clean "none" as a sign.
    const driver = read('src/features/computer-use/cdpDriver.ts');
    expect(driver).toContain("result.result.value !== 'none'");
  });

  it('runs in the extension\u2019s own world, not the page\u2019s', () => {
    // The check goes through evaluateIn: the page's evaluation through sendCommand, which selects the
    // isolated world, and a frame's through that frame's own isolated world.
    const driver = read('src/features/computer-use/cdpDriver.ts');
    const body = driver.slice(driver.indexOf('export async function pageHasPaymentSignal'));
    expect(body.slice(0, 700)).toContain('evaluateIn(');
    expect(body.slice(0, 700)).not.toContain('sendDebuggerCommand');
    const evaluateIn = driver.slice(driver.indexOf('async function evaluateIn('));
    expect(evaluateIn.slice(0, 700)).toContain(
      "sendCommand<CdpObjectResult>(tabId, 'Runtime.evaluate'",
    );
    expect(evaluateIn.slice(0, 700)).toContain('frameWorld(');
    const frameWorld = driver.slice(driver.indexOf('async function frameWorld('));
    expect(frameWorld.slice(0, 1200)).toContain("'Page.createIsolatedWorld'");
  });
});

describe('Low 1: the fallback read withholds what the content reader withholds', () => {
  function run(): Promise<{ text: string }> {
    vi.stubGlobal('chrome', {
      runtime: { getManifest: packagedManifest },
      scripting: {
        executeScript: async ({
          func,
          args,
        }: {
          func: (...values: number[]) => unknown;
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

  const fields: Array<{ html: string; value: string; label: string }> = [
    { label: 'cc-csc', html: '<input autocomplete="cc-csc" aria-label="Code">', value: '737' },
    { label: 'cc-exp', html: '<input autocomplete="cc-exp" aria-label="Valid">', value: '04/29' },
    { label: 'bday', html: '<input autocomplete="bday" aria-label="Day">', value: '1990-04-02' },
    { label: 'CSC label', html: '<label for="f">CSC</label><input id="f">', value: '4921' },
    { label: 'Tax ID', html: '<label for="f">Tax ID</label><input id="f">', value: '98-7654321' },
    {
      label: 'card number by value',
      html: '<input aria-label="Reference">',
      value: '4242 4242 4242 4242',
    },
    { label: 'client secret', html: '<input name="client_secret">', value: 'x91-plain' },
    { label: 'Access token', html: '<input aria-label="Access token">', value: 'x91-plain' },
    { label: 'SSN by value', html: '<input aria-label="Notes">', value: '123-45-6789' },
  ];

  it.each(fields)(
    'never reports the value of a field held back: $label',
    async ({ html, value }) => {
      document.body.innerHTML = `<form>${html}<input aria-label="Nickname" value="Visible Nick"></form>`;
      (document.querySelector('form input') as HTMLInputElement).value = value;
      const { text } = await run();
      expect(text).not.toContain(value);
      // It says the field is there and filled, not that it is empty.
      expect(text).toContain('filled, value hidden');
      expect(text).toContain('Visible Nick');
    },
  );

  it('holds the same decisions as the content reader on the same fields', () => {
    const reader = createDomElementReader();
    for (const { html, value } of fields) {
      document.body.innerHTML = `<form>${html}</form>`;
      const field = document.querySelector('input:not([type])') as HTMLInputElement;
      field.value = value;
      const withheld = reader.isSensitiveField(field) || reader.valueLooksProtected(value);
      expect(withheld, html).toBe(true);
    }
  });

  it('removes a social security number from page text', () => {
    expect(sanitizePageText('My number is 123-45-6789 and 555-0142')).not.toContain('123-45-6789');
    expect(sanitizePageText('My number is 123-45-6789 and 555-0142')).toContain('555-0142');
  });
});

describe('Low 2: a card names a control by what it shows, safely', () => {
  it('shows one label, not the doubled "name|name"', () => {
    expect(labelFromSignature('button||submit||Submit order|Submit order')).toBe('Submit order');
  });

  it('shows the visible text when it differs from the accessible name', () => {
    expect(labelFromSignature('button||button||Close|Close|Pay now')).toBe('Pay now');
  });

  it('strips bidirectional and control characters and caps the length', () => {
    const forged = 'Sub\u202emit\u2066 to evil.example?\u2069\u200b order\u0007\u2028';
    const cleaned = sanitizeCardLabel(forged);
    expect(cleaned).not.toMatch(/[\u202a-\u202e\u2066-\u2069\u200b\u0007\u2028]/u);
    expect(sanitizeCardLabel('x'.repeat(500)).length).toBeLessThanOrEqual(60);
    expect(labelFromSignature(`button||||${forged}|${forged}`)).toBe(cleaned);
  });

  it('wraps the label in a first-strong isolate so it cannot reorder the words around it', () => {
    expect(isolatedQuote('Pay')).toBe('\u201c\u2068Pay\u2069\u201d');
  });

  it('records the shown words as an extra part of the signature only when they differ', () => {
    const reader = createDomElementReader();
    document.body.innerHTML =
      '<button id="a" aria-label="Close">Pay now</button><button id="b">Plain</button>';
    const named = reader.signatureFor(document.getElementById('a')!, 80);
    const plain = reader.signatureFor(document.getElementById('b')!, 80);
    expect(named.split('|')).toEqual(['button', '', '', '', 'Close', 'Close', 'Pay now']);
    expect(plain.split('|')).toEqual(['button', '', '', '', 'Plain', 'Plain']);
  });
});

describe('Low 3 and finding d: keys that land nowhere', () => {
  const key = (name: string, extra: Partial<ActionApprovalInput> = {}) =>
    approvalRequirement({
      toolName: 'press_key',
      args: { key: name },
      pageUrl: 'https://qa-fixtures.example.com/list.html',
      targetSignature: null,
      ...extra,
    });

  it.each(['Space', 'Enter'])(
    '%s with nothing focused (the document) only scrolls or does nothing: no card',
    (name) => {
      expect(key(name, { focusUnreadable: false })).toEqual({ alwaysAsk: false });
    },
  );

  it.each(['Space', 'Enter'])(
    '%s asks when the focus is inside something that cannot be read',
    (name) => {
      expect(key(name, { focusUnreadable: true }).reason).toBe('unidentified_input');
      // Nothing known about where it lands is also an ask.
      expect(key(name).reason).toBe('unidentified_input');
    },
  );

  it('still asks for Enter on a focused control with no name', () => {
    expect(key('Space', { targetSignature: 'div|button||||', focusUnreadable: false }).reason).toBe(
      'unidentified_input',
    );
    expect(
      key('Enter', { targetSignature: 'div|textbox||||', focusUnreadable: false }).alwaysAsk,
    ).toBe(true);
  });
});

describe('finding e: a card press is never swallowed without a sign', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => vi.useRealTimers());

  function card(resolve = vi.fn()) {
    const built = buildBrowserApprovalCard({
      toolName: 'click',
      title: 'Click \u201cNext\u201d on shop.example?',
      description: '',
      canAllowForTask: true,
      isCurrent: () => true,
      resolve,
    });
    document.body.appendChild(built.element);
    return { built, resolve };
  }

  it('shows the grant buttons disabled during the arming delay, and enabled after it', () => {
    const { built } = card();
    const allow = built.element.querySelector('.sp-cu-approval-allow') as HTMLButtonElement;
    const task = built.element.querySelector('.sp-cu-approval-task') as HTMLButtonElement;
    const skip = built.element.querySelector('.sp-cu-approval-deny') as HTMLButtonElement;
    expect(allow.disabled).toBe(true);
    expect(task.disabled).toBe(true);
    expect(skip.disabled).toBe(false);
    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
    expect(allow.disabled).toBe(false);
    expect(task.disabled).toBe(false);
  });

  it('answers a press made at the first instant only once the card is armed, and Skip at any time', () => {
    const { built, resolve } = card();
    const allow = built.element.querySelector('.sp-cu-approval-allow') as HTMLButtonElement;
    allow.click();
    expect(resolve).not.toHaveBeenCalled();
    expect(built.element.isConnected).toBe(true);
    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
    allow.click();
    expect(resolve).toHaveBeenCalledWith('allow', undefined);
    const second = card();
    (second.built.element.querySelector('.sp-cu-approval-deny') as HTMLButtonElement).click();
    expect(second.resolve).toHaveBeenCalledWith('skip', undefined, true);
  });
});

describe('finding f: a card does not outlive its turn', () => {
  it('starting a new chat or sending the next message resolves each pending card as skipped', () => {
    const panel = read('src/side_panel.ts');
    const reset = panel.slice(panel.indexOf('function resetConversationView'));
    expect(reset.slice(0, 200)).toContain('dismissAllPendingApprovals()');
    const send = panel.slice(panel.indexOf('function sendMessage('));
    expect(send.slice(0, 2500)).toContain('dismissAllPendingApprovals()');
    const dismiss = panel.slice(panel.indexOf('function dismissAllPendingApprovals'));
    expect(dismiss.slice(0, 200)).toContain('dismissPendingSiteGrants()');
    expect(dismiss.slice(0, 200)).toContain('dismissNativeTaskApprovals()');
  });

  it('resolves a native task card as skipped and removes it', async () => {
    const { buildComputerUsePanel } = await import('../src/features/side-panel/computerUsePanel');
    vi.stubGlobal('chrome', {
      runtime: { lastError: undefined, sendMessage: vi.fn(async () => ({ success: true })) },
      i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
      storage: {
        local: {
          get: vi.fn((_key, callback?: (items: Record<string, unknown>) => void) => {
            callback?.({});
            return Promise.resolve({});
          }),
          set: vi.fn(async () => {}),
        },
      },
    });
    document.body.innerHTML = '';
    const panel = buildComputerUsePanel();
    document.body.appendChild(panel.panelEl);
    const decision = vi.fn();
    panel.showApprovalCard('click', 'Click Next.', false, decision);
    expect(panel.panelEl.querySelector('.sp-cu-approval')).not.toBeNull();
    panel.dismissApprovals();
    expect(decision).toHaveBeenCalledWith('skip', undefined);
    expect(panel.panelEl.querySelector('.sp-cu-approval')).toBeNull();
  });
});

describe('finding a: the model is told what a field holds, never that a filled field is empty', () => {
  it('reports the live value of an ordinary field and only "filled, value hidden" for a withheld one', () => {
    const reader = createDomElementReader();
    document.body.innerHTML =
      '<input id="user" type="email" aria-label="Email"><input id="pw" type="password" aria-label="Password">';
    const user = document.getElementById('user') as HTMLInputElement;
    const pw = document.getElementById('pw') as HTMLInputElement;
    // The attribute says nothing: the live property is what counts.
    expect(reader.valueReport(user, 120)).toEqual({ value: '' });
    user.value = 'qa.user';
    pw.value = 'hunter2';
    expect(reader.valueReport(user, 120)).toEqual({ value: 'qa.user' });
    expect(reader.valueReport(pw, 120)).toEqual({ state: 'filled, value hidden' });
    pw.value = '';
    expect(reader.valueReport(pw, 120)).toEqual({ state: 'empty' });
  });

  it('is what the native page read, the content read and the fallback read all say', () => {
    const driver = read('src/features/computer-use/cdpDriver.ts');
    expect(driver).toContain('reader.valueReport(el, 120)');
    const content = read('src/features/content/pageObservation.ts');
    expect(content).toContain("'filled, value hidden'");
    const fallback = read('src/features/side-panel/pageObservation.ts');
    expect(fallback).toContain("'filled, value hidden'");
  });

  it('keeps one confirmation for the turn: a second fill of the same identifier raises no second card', () => {
    const panel = read('src/side_panel.ts');
    expect(panel).toContain('confirmedIdentifiersByStream');
    expect(panel).toContain('plan.asked.length === 0');
    // Dropped when the turn ends.
    expect(panel).toMatch(/confirmedIdentifiersByStream\.delete\(streamId\)/u);
  });
});
