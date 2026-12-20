/**
 * A refused account replaces the composer with a notice that names the state,
 * offers the page that resolves it, and keeps sign-out in reach. Nothing else
 * the webview learns may hand the composer back while the refusal stands.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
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

// jsdom resolves getComputedStyle by source order, not specificity, so an earlier
// `.input-area.account-blocked > …` rule loses to a later bare class rule there
// though it wins in the webview. Any matching display:none rule counts instead.
function hiddenByStylesheet(node: Element): boolean {
  return Array.from(document.styleSheets)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .some(
      (rule) =>
        rule instanceof CSSStyleRule &&
        rule.style.display === 'none' &&
        node.matches(rule.selectorText),
    );
}

function isShown(element: Element | null): boolean {
  for (let node = element; node !== null; node = node.parentElement) {
    if (node instanceof HTMLElement && node.hidden) return false;
    if (hiddenByStylesheet(node)) return false;
  }
  return element !== null;
}

function visibleSignInControls(): Element[] {
  const scopes = [byId('headerAccount'), document.querySelector('.input-area')];
  return scopes
    .flatMap((scope) =>
      scope === null ? [] : [scope, ...Array.from(scope.querySelectorAll('button, a'))],
    )
    .filter((control) => control.matches('button, a') && isShown(control))
    .filter((control) => /sign in/iu.test(control.textContent ?? ''));
}

function checklistDone(name: string): string | undefined {
  return document.querySelector<HTMLElement>(`#onboarding [data-check="${name}"]`)?.dataset.done;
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

  it('offers no sign-in in the header or under the composer to an expired session the notice refuses', () => {
    host('runtimeStatus', { status: 'ready' });
    host('accountStatus', { status: 'expired' });
    expect(isShown(byId('headerAccount'))).toBe(true);
    expect(isShown(byId('composerStatusSignIn'))).toBe(true);
    expect(visibleSignInControls().length).toBeGreaterThan(0);

    host('accountNotice', SUSPENDED);

    expect(isShown(byId('headerAccount'))).toBe(false);
    expect(isShown(byId('composerStatusSignIn'))).toBe(false);
    expect(visibleSignInControls()).toEqual([]);
  });

  it('keeps the header account in view for a signed-in account, since it names who is refused', () => {
    host('accountStatus', {
      status: 'signed-in',
      identity: { displayName: 'Ada', email: 'ada@example.com', planName: 'Premium' },
    });
    host('accountNotice', SUSPENDED);

    expect(isShown(byId('headerAccount'))).toBe(true);
    expect(byId('headerAccount').getAttribute('aria-label')).toContain('Signed in as Ada');
  });

  it('brings the header Sign in back once the notice clears for a signed-out account', () => {
    host('accountStatus', { status: 'signed-out' });
    host('accountNotice', SUSPENDED);
    expect(isShown(byId('headerAccount'))).toBe(false);

    host('accountNotice', null);

    expect(isShown(byId('headerAccount'))).toBe(true);
    expect(byId('headerAccountLabel').textContent).toBe('Sign in');
  });

  it('hides the sign-in prompts but leaves the account step unticked and a waiting sign-in in view', () => {
    const signInWays = (): HTMLElement[] =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          '.signin-prompt, .empty-state-way[data-action="own-key"], .empty-state-way[data-action="local-model"]',
        ),
      );
    host('runtimeStatus', { status: 'ready' });
    host('accountStatus', { status: 'signed-out' });
    expect(signInWays()).toHaveLength(3);
    expect(signInWays().every((way) => !way.hidden)).toBe(true);

    host('accountNotice', SUSPENDED);
    expect(signInWays().every((way) => way.hidden)).toBe(true);
    expect(checklistDone('account')).toBe('false');

    host('signInPending', {
      userCode: 'ABCD-1234',
      verificationUrl: 'https://example.test/auth/device',
    });
    expect(byId('signInPending').hidden).toBe(false);
    expect(checklistDone('account')).toBe('false');
  });

  it.each([
    ['local', { trustMode: 'local' }],
    ['own-key', { trustMode: 'byok', provider: 'Anthropic', keyStatus: 'configured' }],
  ])('still ticks the account step for a %s session', (_label, boundary) => {
    host('runtimeStatus', { status: 'ready' });
    host('sessionBoundary', boundary);
    host('accountStatus', { status: 'signed-out' });
    host('accountNotice', SUSPENDED);

    expect(checklistDone('account')).toBe('true');
  });
});

describe('the refused-account notice in another display language', () => {
  const editor = vscode.env as unknown as { language: string };

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    editor.language = 'de';
    executeWebviewScript();
  });

  afterEach(() => {
    editor.language = 'en';
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('labels the default action, the sign-out and the dismiss in that language', () => {
    expect(byId('accountNoticePrimary').textContent).toBe('Hilfe erhalten');

    host('accountStatus', { status: 'signed-in' });
    host('accountNotice', SUSPENDED);
    expect(byId('accountNoticeSecondary').textContent).toBe('Abmelden');

    host('accountStatus', { status: 'signed-out' });
    host('accountNotice', SUSPENDED);
    expect(byId('accountNoticeSecondary').textContent).toBe('Schließen');
  });
});
