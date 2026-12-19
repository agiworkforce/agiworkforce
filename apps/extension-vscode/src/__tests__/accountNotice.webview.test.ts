/**
 * A refused account replaces the composer with a notice that names the state,
 * offers the page that resolves it, and keeps sign-out in reach. Nothing else
 * the webview learns may hand the composer back while the refusal stands.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

const SUSPENDED = {
  title: 'This account is suspended',
  message: 'Your account has been suspended.',
  actionLabel: 'Appeal this suspension',
  action: 'open-recovery',
};

let posted: ReturnType<typeof vi.fn>;

function renderWebview(): string {
  return getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({
        toString: () => uri.toString().replace(/^file:/, 'https://mock'),
      }),
    } as unknown as Parameters<typeof getWebviewContent>[0],
    {
      toString: () => 'file:///mock/extension',
      fsPath: '/mock/extension',
    } as unknown as Parameters<typeof getWebviewContent>[1],
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'max',
  );
}

function executeWebviewScript(): void {
  const parsed = new DOMParser().parseFromString(renderWebview(), 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  posted = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage: posted }),
  });
  const inlineScript = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  expect(inlineScript?.textContent).toBeTruthy();
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inlineScript?.textContent ?? '')();
}

function host(type: string, payload?: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }));
}

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function sentMessages(type: string): unknown[] {
  return posted.mock.calls
    .map(([message]) => message as { type?: string })
    .filter((message) => message?.type === type);
}

describe('the refused-account notice in the sidebar', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    executeWebviewScript();
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('is hidden until the host raises it', () => {
    expect(byId('accountNotice').hidden).toBe(true);
    expect(byId<HTMLTextAreaElement>('userInput').disabled).toBe(false);
  });

  it('replaces the composer with the title, the server sentence and the action', () => {
    host('accountStatus', { status: 'signed-in' });
    host('accountNotice', SUSPENDED);

    expect(byId('accountNotice').hidden).toBe(false);
    expect(byId('accountNoticeTitle').textContent).toBe('This account is suspended');
    expect(byId('accountNoticeMessage').textContent).toBe('Your account has been suspended.');
    expect(byId('accountNoticePrimary').textContent).toBe('Appeal this suspension');
    expect(document.querySelector('.input-area')?.classList.contains('account-blocked')).toBe(true);
    expect(byId<HTMLTextAreaElement>('userInput').disabled).toBe(true);
    expect(byId<HTMLButtonElement>('sendBtn').disabled).toBe(true);
    expect(document.getElementById('accountNotice')?.textContent).not.toMatch(/sign in/iu);
  });

  it('opens the recovery page from the action and signs out from the second control', () => {
    host('accountStatus', { status: 'signed-in' });
    host('accountNotice', SUSPENDED);

    byId('accountNoticePrimary').click();
    expect(sentMessages('resolveAccountNotice')).toMatchObject([
      { type: 'resolveAccountNotice', payload: { kind: 'primary' } },
    ]);

    expect(byId('accountNoticeSecondary').textContent).toBe('Sign out');
    byId('accountNoticeSecondary').click();
    expect(sentMessages('openSurface')).toMatchObject([
      { type: 'openSurface', payload: { surfaceId: 'signOut' } },
    ]);
  });

  it('offers a dismiss, not a sign-out, to someone who is already signed out', () => {
    host('accountStatus', { status: 'signed-out' });
    host('accountNotice', { ...SUSPENDED, title: 'This account can’t be used right now' });

    expect(byId('accountNoticeSecondary').textContent).toBe('Dismiss');
    byId('accountNoticeSecondary').click();
    expect(sentMessages('resolveAccountNotice')).toMatchObject([
      { type: 'resolveAccountNotice', payload: { kind: 'dismiss' } },
    ]);
    expect(sentMessages('openSurface')).toEqual([]);
  });

  it('does not offer a second sign-out when the action is the sign-out', () => {
    host('accountStatus', { status: 'signed-in' });
    host('accountNotice', {
      title: 'This account has been deleted',
      message: 'This account has been deleted.',
      actionLabel: 'Back to sign-in',
      action: 'sign-out',
    });

    expect(byId('accountNoticePrimary').textContent).toBe('Back to sign-in');
    expect(byId('accountNoticeSecondary').hidden).toBe(true);
  });

  it('keeps the composer away when the runtime becomes ready, and shows no usage meter or sign-in prompt', () => {
    host('accountStatus', { status: 'expired' });
    host('accountNotice', SUSPENDED);
    host('runtimeStatus', { status: 'ready' });

    expect(byId<HTMLTextAreaElement>('userInput').disabled).toBe(true);
    expect(byId<HTMLButtonElement>('sendBtn').disabled).toBe(true);
    host('usageMeter', {
      source: 'managed',
      managedDeveloperEligible: true,
      accountPlanTier: 'pro',
    });
    expect(byId('usageMeterBanner').style.display).toBe('none');
    expect(byId('upgradeBtn').textContent).not.toMatch(/sign in/iu);
  });

  it('gives the composer back when the notice clears', () => {
    host('runtimeStatus', { status: 'ready' });
    host('accountNotice', SUSPENDED);
    host('accountNotice', null);

    expect(byId('accountNotice').hidden).toBe(true);
    expect(document.querySelector('.input-area')?.classList.contains('account-blocked')).toBe(
      false,
    );
    expect(byId<HTMLTextAreaElement>('userInput').disabled).toBe(false);
  });

  it('leaves the composer blocked by a runtime that is not ready after the notice clears', () => {
    host('runtimeStatus', { status: 'unavailable', message: 'No CLI.' });
    host('accountNotice', SUSPENDED);
    host('accountNotice', null);

    expect(byId<HTMLTextAreaElement>('userInput').disabled).toBe(true);
  });
});
