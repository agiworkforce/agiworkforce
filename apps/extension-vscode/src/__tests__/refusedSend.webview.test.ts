/**
 * A send the plan refuses before it starts is not a failed turn: the bubble goes
 * back, the prompt returns to the composer and the reason is one neutral line.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function boot(): ReturnType<typeof vi.fn> {
  const html = getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({ toString: () => uri.toString() }),
    } as never,
    { toString: () => 'file:///mock/extension', fsPath: '/mock/extension' } as never,
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'free',
  );
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const postMessage = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inline = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inline?.textContent ?? '')();
  postMessage.mockClear();
  return postMessage;
}

function post(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

describe('refused send in the VS Code webview', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
  });

  it('takes the bubble back, refills the composer and shows one neutral notice', () => {
    const postMessage = boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'Explain this function';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    const sent = postMessage.mock.calls.find(([message]) => message.type === 'sendMessage')?.[0];
    expect(sent).toBeDefined();
    const clientMessageId = sent.payload.clientMessageId as string;
    expect(input.value).toBe('');

    post({
      type: 'error',
      payload: {
        category: 'subscription',
        headline: 'This model is not available for your current plan or provider setup.',
        retryable: false,
        action: { kind: 'upgrade-plan', label: 'Upgrade your plan' },
        refusedSend: { clientMessageId, text: 'Explain this function' },
      },
    });

    expect(document.querySelector(`[data-client-message-id="${clientMessageId}"]`)).toBeNull();
    expect(input.value).toBe('Explain this function');
    const notice = document.querySelector('.message.error.notice');
    expect(notice?.textContent).toContain('not available for your current plan');
    expect(notice?.querySelector('[data-action="upgrade-plan"]')?.textContent).toBe(
      'Upgrade your plan',
    );
    expect(document.querySelector('.message.user[data-delivery-state="failed"]')).toBeNull();
  });

  it('keeps the refused prompt visible as not sent when the user already typed the next one', () => {
    const postMessage = boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'Explain this function';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    const sent = postMessage.mock.calls.find(([message]) => message.type === 'sendMessage')?.[0];
    const clientMessageId = sent.payload.clientMessageId as string;
    input.value = 'And the next one';

    post({
      type: 'error',
      payload: {
        category: 'subscription',
        headline: 'This model is not available for your current plan or provider setup.',
        retryable: false,
        refusedSend: { clientMessageId, text: 'Explain this function' },
      },
    });

    const bubble = document.querySelector(`[data-client-message-id="${clientMessageId}"]`);
    expect(bubble?.textContent).toContain('Explain this function');
    expect(bubble?.getAttribute('data-delivery-state')).toBe('failed');
    expect(input.value).toBe('And the next one');
  });

  it('gives the file mentions and Browse back with the prompt so a resend carries them', () => {
    const postMessage = boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    const reference = { path: 'src/app.ts' };
    post({
      type: 'composerDraft',
      payload: { text: 'Explain @src/app.ts', references: [reference] },
    });
    (document.getElementById('plusMenuBrowse') as HTMLElement).click();
    const press = () =>
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    press();
    const sends = () =>
      postMessage.mock.calls.filter(([message]) => message.type === 'sendMessage');
    const first = sends()[0]?.[0].payload;
    expect(first.references).toEqual([reference]);
    expect(first.browseWeb).toBe(true);

    post({
      type: 'error',
      payload: {
        category: 'subscription',
        headline: 'Sign in to run this.',
        retryable: false,
        refusedSend: { clientMessageId: first.clientMessageId, text: 'Explain @src/app.ts' },
      },
    });
    expect(input.value).toBe('Explain @src/app.ts');

    press();
    const second = sends()[1]?.[0].payload;
    expect(second.references).toEqual([reference]);
    expect(second.browseWeb).toBe(true);
  });

  it('shows one notice when a second send is refused and restores the empty state', () => {
    const postMessage = boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    const refuse = (text: string) => {
      input.value = text;
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      const sends = postMessage.mock.calls.filter(([message]) => message.type === 'sendMessage');
      const id = sends[sends.length - 1]?.[0].payload.clientMessageId as string;
      post({
        type: 'error',
        payload: {
          category: 'subscription',
          headline: 'Sign in to run this.',
          retryable: false,
          refusedSend: { clientMessageId: id, text },
        },
      });
    };
    refuse('first');
    input.value = '';
    refuse('second');

    expect(document.querySelectorAll('.message.error.notice')).toHaveLength(1);
    expect(document.querySelectorAll('.message.user')).toHaveLength(0);
    const empty = document.getElementById('emptyState');
    expect(empty).not.toBeNull();
    expect(empty?.style.display).not.toBe('none');
  });

  it('still marks a turn that failed after it started as not sent', () => {
    const postMessage = boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'Run the tests';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    const sent = postMessage.mock.calls.find(([message]) => message.type === 'sendMessage')?.[0];

    post({
      type: 'error',
      payload: { category: 'unknown', headline: 'AGI could not finish.', retryable: true },
    });

    const bubble = document.querySelector(
      `[data-client-message-id="${sent.payload.clientMessageId}"]`,
    );
    expect(bubble?.getAttribute('data-delivery-state')).toBe('failed');
    expect(document.querySelector('.message.error.notice')).toBeNull();
  });
});
