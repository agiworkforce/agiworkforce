/**
 * The sixth security read, second half, and round 6: the payment check's reach, a blocked frame inside
 * an allowed page, the identifier memory, a step left to the person, and the look-only loop.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectPaymentSignals } from '../src/features/computer-use/paymentSignal';
import {
  BLOCKED_FRAME_MESSAGE,
  VISIBLE_FRAME_SOURCES_EXPRESSION,
  blockedFrameAmong,
  frameSourcesAtPointExpression,
  parseFrameSources,
} from '../src/features/computer-use/blockedFrames';
import {
  MAX_IDENTIFIERS_NAMED,
  identifierMemoryKey,
  planIdentifierConfirmation,
  type DescribedIdentifier,
} from '../src/features/side-panel/identifierConfirmations';
import { BrowserRunActivityTranslator } from '../src/features/computer-use/browserTurnActivity';
import { PURCHASE_REFUSAL } from '../src/features/computer-use/approvalPolicy';
import { packagedManifest } from './fixtures/packaged-manifest';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(join(here, '..', path), 'utf8');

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

describe('the payment check reaches what the page hides', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('sees a card or bank field inside an open shadow root', () => {
    const page = pageWith('<div id="host"></div>');
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<input autocomplete="cc-number">';
    expect(detectPaymentSignals(page)).toBe('payment');
    shadow.innerHTML = '<div><input name="iban"></div>';
    expect(detectPaymentSignals(page)).toBe('payment');
    shadow.innerHTML = '<input name="q">';
    expect(detectPaymentSignals(page)).toBe('none');
  });

  it.each([
    'https://secure.payu.in/frame',
    'https://js.bluesnap.com/f',
    'https://checkout.paystack.co/x',
    'https://pay.mercadopago.com/card',
    'https://b.adyenpayments.com/f',
  ])('sees a processor frame that was not on the short list: %s', (src) => {
    expect(detectPaymentSignals(pageWith(`<iframe src="${src}"></iframe>`))).toBe('payment');
  });

  it('sees a frame that says it is a secure card frame, whatever its address', () => {
    expect(
      detectPaymentSignals(
        pageWith(
          '<iframe src="https://x.example/f" title="Secure card number input frame"></iframe>',
        ),
      ),
    ).toBe('payment');
    expect(
      detectPaymentSignals(pageWith('<iframe src="https://maps.example/embed"></iframe>')),
    ).toBe('none');
  });

  it('is evaluated in the extension’s isolated world, not the page’s', () => {
    // Every Runtime.evaluate goes through sendCommand, which adds the isolated world's context.
    const driver = read('src/features/computer-use/cdpDriver.ts');
    const send = driver.slice(driver.indexOf('async function sendCommand'));
    expect(send.slice(0, 900)).toContain('isolatedWorldContext(tabId, signal)');
    expect(send.slice(0, 1400)).toContain('uniqueContextId: contextId');
    const payment = driver.slice(driver.indexOf('export async function pageHasPaymentSignal'));
    // Through evaluateIn: the page's world by sendCommand, a frame's by that frame's isolated world.
    expect(payment.slice(0, 700)).toContain('evaluateIn(');
    expect(payment.slice(0, 700)).not.toContain('sendDebuggerCommand');
    const evaluateIn = driver.slice(driver.indexOf('async function evaluateIn('));
    expect(evaluateIn.slice(0, 700)).toContain(
      "sendCommand<CdpObjectResult>(tabId, 'Runtime.evaluate'",
    );
  });
});

describe('a blocked site inside an allowed page', () => {
  function stubBlocklist(hosts: string[]): void {
    vi.stubGlobal('chrome', {
      runtime: { getManifest: packagedManifest },
      storage: {
        local: {
          get: vi.fn(async (keys: string | string[]) => {
            const names = typeof keys === 'string' ? [keys] : keys;
            const data: Record<string, unknown> = { agi_site_blocklist: hosts };
            return Object.fromEntries(
              names.filter((name) => name in data).map((name) => [name, data[name]]),
            );
          }),
        },
      },
    });
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('lists the frames that can be seen, and stops on one whose host is blocked, on any scheme and port', async () => {
    stubBlocklist(['blocked.example']);
    pageWith(
      '<iframe id="a" src="http://www.blocked.example:8765/widget"></iframe><iframe id="b" src="https://fine.example/embed"></iframe><iframe id="c" src="blob:https://blocked.example/x"></iframe>',
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 300,
      height: 200,
      top: 10,
      left: 10,
      bottom: 210,
      right: 310,
    } as DOMRect);
    // The expression the driver and the worker run in the page.
    // llm-guardrail-allow: runs a repository-owned page expression in an isolated test fixture.
    const sources = parseFrameSources(new Function(`return ${VISIBLE_FRAME_SOURCES_EXPRESSION}`)());
    expect(sources).toHaveLength(3);
    expect(await blockedFrameAmong(sources)).toContain('blocked.example');
    expect(await blockedFrameAmong(['https://fine.example/embed'])).toBeNull();
    expect(await blockedFrameAmong(['about:blank', ''])).toBeNull();
  });

  it('finds the frame a point lands in, so a coordinate click inside it is refused', async () => {
    stubBlocklist(['blocked.example']);
    pageWith('<iframe id="a" src="https://blocked.example/widget"></iframe>');
    const frame = document.getElementById('a')!;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => frame });
    // llm-guardrail-allow: runs a repository-owned page expression in an isolated test fixture.
    const source = new Function(`return ${frameSourcesAtPointExpression(20, 20)}`)() as string;
    expect(source).toContain('blocked.example');
    expect(await blockedFrameAmong([source])).not.toBeNull();
    expect(BLOCKED_FRAME_MESSAGE).toMatch(/blocked/);
  });
});

describe('the identifier memory', () => {
  const field = (value: string): DescribedIdentifier => ({
    key: '#u',
    label: 'Email',
    signature: 'input||email|u|Email',
    value,
  });

  it('keys on the whole value, with the parts encoded, so nothing runs into the next part or is cut', () => {
    const long = 'x'.repeat(250);
    expect(identifierMemoryKey('https://a.example', field(`${long}1`))).not.toBe(
      identifierMemoryKey('https://a.example', field(`${long}2`)),
    );
    // A newline in a value cannot move the boundary between two parts.
    expect(identifierMemoryKey('https://a.example', { ...field('b'), key: '#u\nsig' })).not.toBe(
      identifierMemoryKey('https://a.example', { ...field('b'), key: '#u', signature: 'sig\nb' }),
    );
  });

  it('holds a task the person started in Ask first to the same bound as a card', () => {
    const panel = read('src/side_panel.ts');
    expect(panel).not.toContain('askedToStart ? identifiers');
    const many = Array.from({ length: MAX_IDENTIFIERS_NAMED + 5 }, (_, n) => ({
      ...field(`u${n}`),
      key: `#f${n}`,
    }));
    const plan = planIdentifierConfirmation('https://a.example', many, new Set());
    expect(plan.asked.length + plan.confirmed.length).toBe(MAX_IDENTIFIER_BOUND(many));
  });
});
function MAX_IDENTIFIER_BOUND(list: readonly unknown[]): number {
  return Math.min(list.length, MAX_IDENTIFIERS_NAMED);
}

describe('a step left to the person is not a failure', () => {
  const translate = (extra: Record<string, unknown>) => {
    vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => key } });
    const translator = new BrowserRunActivityTranslator('run-1', 'AGI');
    translator.step({ kind: 'tool_call', stepNumber: 1, toolName: 'click', toolArgs: {} });
    return translator.step({
      kind: 'tool_result',
      stepNumber: 1,
      toolName: 'click',
      toolResult: 'left',
      actionOutcome: { status: 'refused', reason: 'left' } as never,
      ...extra,
    } as never);
  };

  it('does not mark a purchase, a protected field or a YOLO-skipped submit as an error', () => {
    expect((translate({ leftToPerson: true })[0] as { isError: boolean }).isError).toBe(false);
    expect((translate({})[0] as { isError: boolean }).isError).toBe(true);
  });

  it('says purchases are left to the person and points at the button, not that the model is unable', () => {
    expect(PURCHASE_REFUSAL).toMatch(/Left to the person/);
    expect(PURCHASE_REFUSAL).toMatch(/name the button on the page by its label/);
    expect(PURCHASE_REFUSAL).toMatch(/do not say you are unable/i);
    const loop = read('src/features/computer-use/agentLoop.ts');
    const marked = loop.slice(loop.indexOf('toolResult: PURCHASE_REFUSAL'));
    expect(marked.slice(0, 200)).toContain('leftToPerson: true');
    expect(loop).toContain('...(options.unattended ? { leftToPerson: true } : {})');
  });
});

describe('a refusal that retrying cannot fix offers the setting, not Retry', () => {
  it('shows Open settings, and no Retry, for a blocked-site refusal', () => {
    const bubbles = read('src/features/side-panel/bubbles.ts');
    const footer = bubbles.slice(bubbles.indexOf('function buildErrorFooter'));
    // Whatever raised the error (a tool, a page question, a stream), a blocked-site text offers the
    // setting, decided by the one reader of that text.
    expect(footer.slice(0, 900)).toContain('siteRefusalAction(msg.errorText)');
    // siteRefusalAction is the one reader, and a blocked-site text still goes through it.
    expect(read('src/features/side-panel/blockedRefusal.ts')).toMatch(
      /export function siteRefusalAction[\s\S]{0,200}isBlockedSiteRefusal\(text\)/u,
    );
    expect(footer.slice(0, 1400)).toContain("action !== 'open-settings'");
    expect(footer.slice(0, 1400)).toContain('spBubbleOpenSettings');
    const panel = read('src/side_panel.ts');
    expect(panel).toContain("? 'open-settings'");
    expect(panel).toContain('isBlockedSiteRefusal(rawErrorText)');
    const reader = read('src/features/side-panel/blockedRefusal.ts');
    // The blocked-site text is matched through its localized message with the host left out.
    expect(reader).toContain("t(key, ['\\u0000'])");
    expect(reader).toContain("matchesMessage(text, 'spSiteBlockedByYou')");
  });
});
