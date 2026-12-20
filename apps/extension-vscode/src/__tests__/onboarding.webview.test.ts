/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function renderOnboarding(): string {
  const webview = {
    cspSource: 'vscode-webview://mock',
    asWebviewUri: (uri: { toString(): string }) => ({
      toString: () => uri.toString().replace(/^file:/, 'https://mock'),
    }),
  };
  const extensionUri = {
    toString: () => 'file:///mock/extension',
    fsPath: '/mock/extension',
  };

  return getWebviewContent(
    webview as unknown as Parameters<typeof getWebviewContent>[0],
    extensionUri as unknown as Parameters<typeof getWebviewContent>[1],
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'premium',
    true,
  );
}

function executeOnboarding() {
  const parsed = new DOMParser().parseFromString(renderOnboarding(), 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const postMessage = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inlineScript = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  expect(inlineScript?.textContent).toBeTruthy();
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inlineScript?.textContent ?? '')();
  return { postMessage };
}

function click(id: string): void {
  const element = document.getElementById(id);
  expect(element).not.toBeNull();
  element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

function reportRuntime(status: string, cliMissing = false): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: 'runtimeStatus', payload: { status, cliMissing } },
    }),
  );
}

function signedOut(): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: 'accountStatus', payload: { status: 'signed-out' } },
    }),
  );
}

function signedIn(): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: {
        type: 'accountStatus',
        payload: {
          status: 'signed-in',
          identity: {
            displayName: 'Ada',
            email: 'ada@example.com',
            accountType: 'Personal account',
            planName: 'Premium',
            tier: 'premium',
          },
        },
      },
    }),
  );
}

const card = (): HTMLElement => document.getElementById('onboarding') as HTMLElement;
const item = (name: string): HTMLElement =>
  card().querySelector(`[data-check="${name}"]`) as HTMLElement;

// VSCODE-FOUR-STEP-INTRO-01, decision E43: the four-screen modal intro is one
// dismissible checklist card in the empty state, and the composer is never gated.
describe('VS Code first run: Getting started card', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('is one card inside the empty state, not a modal with steps', () => {
    executeOnboarding();
    const el = card();
    expect(el.hidden).toBe(false);
    expect(el.closest('#emptyState')).not.toBeNull();
    expect(el.getAttribute('role')).toBeNull();
    expect(el.getAttribute('aria-modal')).toBeNull();
    expect(document.querySelectorAll('[data-onboarding-step]')).toHaveLength(0);
    expect(document.getElementById('onboardingNext')).toBeNull();
    expect(document.body.textContent).not.toContain('Setup · ');
    expect(
      (document.querySelector('.input-area') as HTMLElement & { inert?: boolean }).inert,
    ).not.toBe(true);
    expect((document.getElementById('userInput') as HTMLTextAreaElement).disabled).toBe(false);
  });

  it('names no palette command and keeps the privacy and help links', () => {
    const { postMessage } = executeOnboarding();
    expect(card().textContent).not.toMatch(/AGI Code: /);
    click('onboardingPrivacySettings');
    click('onboardingPermissionDocs');
    click('onboardingGetHelp');
    for (const type of ['openPrivacySettings', 'openPermissionDocs', 'openHelp']) {
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type }));
    }
  });

  it('ticks the workspace item once the runtime is ready and offers the recovery action until then', () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('workspace-untrusted');
    expect(item('workspace').dataset.done).toBe('false');
    const action = document.getElementById('onboardingWorkspaceAction') as HTMLButtonElement;
    expect(action.hidden).toBe(false);
    expect(action.textContent).toBe('Manage trust');
    click('onboardingWorkspaceAction');
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'manageWorkspaceTrust' }),
    );

    reportRuntime('unavailable', true);
    expect(action.textContent).toBe('Install AGI CLI');

    reportRuntime('ready');
    expect(item('workspace').dataset.done).toBe('true');
    expect(item('workspace').querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
      'Done',
    );
    expect(action.hidden).toBe(true);
  });

  it('ticks the account item once signed in', () => {
    executeOnboarding();
    signedOut();
    expect(item('account').dataset.done).toBe('false');
    signedIn();
    expect(item('account').dataset.done).toBe('true');
  });

  it('opens the mode menu from its item', async () => {
    executeOnboarding();
    click('onboardingModeAction');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.getElementById('controlsPopover')?.classList.contains('open')).toBe(true);
  });

  it('keeps its state and working controls after New chat re-mounts the empty state', async () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('ready');
    signedIn();
    document.getElementById('newChatBtn')?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(card().hidden).toBe(false);
    expect(item('workspace').dataset.done).toBe('true');
    expect(item('account').dataset.done).toBe('true');
    click('onboardingGetHelp');
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'openHelp' }));
    click('onboardingSkip');
    expect(card().hidden).toBe(true);

    document.getElementById('newChatBtn')?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(card().hidden).toBe(true);
  });

  it('leaves Cmd+Esc and Ctrl+Esc to VS Code (Open Chat) instead of dismissing the card', () => {
    const { postMessage } = executeOnboarding();
    const title = document.getElementById('onboardingTitle')!;
    for (const modifier of [{ metaKey: true }, { ctrlKey: true }]) {
      title.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
          ...modifier,
        }),
      );
    }
    expect(card().hidden).toBe(false);
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'completeOnboarding' }),
    );
  });

  it('persists dismissal, returns focus to the composer, and supports host-triggered replay', () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('ready');
    document.getElementById('onboardingSkip')?.focus();
    click('onboardingSkip');

    expect(card().hidden).toBe(true);
    expect(document.activeElement?.id).toBe('userInput');
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'completeOnboarding',
    });

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'showOnboarding' } }));
    expect(card().hidden).toBe(false);
    expect(document.activeElement?.id).toBe('onboardingTitle');

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'hideOnboarding' } }));
    expect(card().hidden).toBe(true);
  });
});

describe('VS Code first run: Show Getting Started with a chat on screen', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('opens a new chat and shows the card there, keeping the open chat in history', () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('ready');
    click('onboardingSkip');
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'conversationLoaded',
          payload: {
            threadId: 't-open',
            title: 'Open chat',
            trustMode: 'managed',
            transcriptTruncated: false,
            messages: [
              { role: 'user', text: 'Hello' },
              { role: 'assistant', text: 'Hi' },
            ],
          },
        },
      }),
    );
    expect(document.getElementById('onboarding')).toBeNull();

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'showOnboarding' } }));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'newChat' }));

    window.dispatchEvent(new MessageEvent('message', { data: { type: 'conversationCleared' } }));
    expect(card().hidden).toBe(false);
    expect(document.activeElement?.id).toBe('onboardingTitle');
  });
});

describe('VS Code first run: three ways in when signed out', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  const ways = () =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.empty-state-ways > button, .empty-state-ways > .empty-state-ways__more > button',
      ),
    );

  it('offers Sign in, your own key and a local model, and hides them once signed in', async () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('ready');
    expect(ways().every((way) => way.hidden)).toBe(true);

    signedOut();
    expect(
      ways()
        .filter((way) => !way.hidden)
        .map((way) => way.textContent),
    ).toEqual(['Sign in to AGI', 'Use your own key', 'Use a local model']);
    ways()[0]?.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSurface', payload: { surfaceId: 'signIn' } }),
    );
    ways()[1]?.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSurface', payload: { surfaceId: 'providerKeys' } }),
    );
    ways()[2]?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'openModelPopover' }));
    expect(document.getElementById('modelPopover')?.classList.contains('open')).toBe(true);

    signedIn();
    expect(ways().every((way) => way.hidden)).toBe(true);
  });

  it('keeps Install AGI CLI first while the CLI is missing', () => {
    executeOnboarding();
    reportRuntime('unavailable', true);
    signedOut();
    const visible = ways()
      .filter((way) => !way.hidden)
      .map((way) => way.textContent);
    expect(visible).not.toContain('Use your own key');
    expect(visible).not.toContain('Use a local model');
    expect(document.getElementById('runtimeSettingsBtn')?.textContent).toBe('Install CLI');
  });
});

describe('VS Code first run: a sign-in waiting for approval', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  const pending = (payload: unknown) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'signInPending', payload } }));

  it('shows the code with Copy, Open and Cancel instead of offering Sign in again', () => {
    const { postMessage } = executeOnboarding();
    reportRuntime('ready');
    signedOut();
    pending({ userCode: 'ABCD-1234', verificationUrl: 'https://example.test/auth/device' });

    const row = document.getElementById('signInPending') as HTMLElement;
    expect(row.hidden).toBe(false);
    expect(document.getElementById('signInPendingText')?.textContent).toBe(
      'Waiting for approval · code ABCD-1234',
    );
    expect(
      (document.querySelector('#emptyState .signin-prompt--primary') as HTMLElement).hidden,
    ).toBe(true);
    expect((document.querySelector('[data-action="own-key"]') as HTMLElement).hidden).toBe(true);
    expect(document.getElementById('signInPendingOpen')?.getAttribute('href')).toBe(
      'https://example.test/auth/device',
    );

    click('signInPendingCopy');
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSurface', payload: { surfaceId: 'copySignInCode' } }),
    );
    (document.querySelector('[data-action="cancel-signin"]') as HTMLElement).click();
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'cancelSignIn' }));

    pending(null);
    expect(row.hidden).toBe(true);
    expect(
      (document.querySelector('#emptyState .signin-prompt--primary') as HTMLElement).hidden,
    ).toBe(false);
  });

  it('says only that it is waiting when the CLI login returned no code, and never links a non-web URL', () => {
    executeOnboarding();
    reportRuntime('ready');
    signedOut();
    pending({ userCode: null, verificationUrl: 'javascript:alert(1)' });

    expect(document.getElementById('signInPendingText')?.textContent).toBe(
      'Waiting for approval in your browser',
    );
    expect((document.getElementById('signInPendingCopy') as HTMLElement).hidden).toBe(true);
    expect((document.getElementById('signInPendingOpen') as HTMLElement).hidden).toBe(true);
  });
});
