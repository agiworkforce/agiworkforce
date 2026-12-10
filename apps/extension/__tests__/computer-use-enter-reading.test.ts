/**
 * The approval reads what Enter would submit, and the key press reads it again
 * and refuses on any difference. Both readings run the same page script here,
 * against a real document, so a plain search form is not refused by a mismatch
 * between the two.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDomElementReader } from '../src/features/content/elementReader';
import { createCdpInspectionFixture } from './fixtures/cdp-inspection';
type TabAuthorityModule = typeof import('../src/features/browser-tools/tabAuthority');

vi.mock('../src/features/browser-tools/tabAuthority', async (importOriginal) => ({
  ...(await importOriginal<TabAuthorityModule>()),
  authorizeBrowserToolUrl: vi.fn(async () => undefined),
  authorizeBrowserToolCapability: vi.fn(async () => undefined),
}));

const driver = await import('../src/features/computer-use/cdpDriver');

const inspection = createCdpInspectionFixture(location.href);
const sendCommand = vi.fn();

function evaluateInDocument(expression: string): unknown {
  // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
  return new Function('document', `return ${expression}`)(document);
}

function reply(
  target: { tabId: number },
  method: string,
  params: Record<string, unknown>,
  callback: (result: unknown) => void,
): void {
  if (inspection.reply(target, method, params, callback)) return;
  if (method === 'Runtime.evaluate') {
    const expression = String(params['expression']);
    if (expression.includes('indexMap')) {
      const field = document.querySelector('#q')!;
      callback({
        result: {
          type: 'string',
          value: JSON.stringify({
            summary: 'fixture',
            indexMap: {
              1: {
                selector: '#q',
                signature: createDomElementReader().signatureFor(
                  field,
                  driver.ELEMENT_LABEL_MAX_CHARS,
                ),
              },
            },
          }),
        },
      });
      return;
    }
    if (params['returnByValue'] !== true) {
      callback({ result: { type: 'object', objectId: 'element' } });
      return;
    }
    try {
      callback({ result: { type: 'object', value: evaluateInDocument(expression) } });
    } catch (error) {
      callback({ result: { type: 'undefined' }, exceptionDetails: { text: String(error) } });
    }
    return;
  }
  if (method === 'DOM.focus' || method === 'DOM.requestNode') {
    document.querySelector<HTMLInputElement>('#q')!.focus();
    callback({ nodeId: 1 });
    return;
  }
  if (method === 'Runtime.callFunctionOn') {
    callback({ result: { type: 'boolean', value: document.activeElement?.id === 'q' } });
    return;
  }
  callback({});
}

beforeEach(() => {
  vi.stubGlobal('chrome', {
    debugger: {
      attach: vi.fn((_target: unknown, _version: unknown, callback: () => void) => callback()),
      detach: vi.fn((_target: unknown, callback: () => void) => callback()),
      sendCommand,
      onDetach: { addListener: vi.fn() },
      onEvent: inspection.onEvent,
    },
    runtime: { lastError: null, getPlatformInfo: async () => ({ os: 'mac' }) },
  });
  inspection.reset();
  sendCommand.mockReset();
  sendCommand.mockImplementation(reply);
  document.body.innerHTML =
    '<form action="/search" method="get"><input id="q" type="search" name="q" aria-label="Search the catalogue"></form>';
});

afterEach(() => {
  driver.unregisterActiveTab(42);
  vi.unstubAllGlobals();
});

function keyEvents(): unknown[] {
  return sendCommand.mock.calls.filter((call) => call[1] === 'Input.dispatchKeyEvent');
}

describe('the Enter reading taken at approval and at the key press', () => {
  it('agree for a plain search form, so the search goes through', async () => {
    await driver.getPageContent(42);
    const approved = await driver.inspectActivation(42, { index: 1 }, 'Enter');
    const signature = await driver.getTargetSignature(42, { index: 1 });

    expect(approved).toEqual({
      url: new URL('/search', location.href).href,
      kind: 'navigation',
      method: 'get',
      submitsForm: true,
      inDialog: false,
      holdsPayment: false,
      submitter: null,
    });
    await driver.pressKey(42, 'Enter', [], 1, undefined, signature, approved);
    expect(keyEvents()).toHaveLength(2);
  });

  it('refuse the key when the form was pointed elsewhere after approval', async () => {
    await driver.getPageContent(42);
    const approved = await driver.inspectActivation(42, { index: 1 }, 'Enter');
    const signature = await driver.getTargetSignature(42, { index: 1 });
    document.querySelector('form')!.setAttribute('action', 'https://elsewhere.example/collect');

    await expect(
      driver.pressKey(42, 'Enter', [], 1, undefined, signature, approved),
    ).rejects.toThrow('changed after approval');
    expect(keyEvents()).toEqual([]);
  });
});
