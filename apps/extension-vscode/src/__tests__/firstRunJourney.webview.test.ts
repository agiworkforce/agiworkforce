/**
 * firstRunJourney.webview.test.ts, the sidebar states a new user meets between
 * install and real work: the boundary the header names before any key exists,
 * where the account and plan show, the way out of a signed-out first turn, the
 * approval card in a dark narrow sidebar, and the model pill for local ids.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function render(): string {
  return getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({
        toString: () => uri.toString().replace(/^file:/u, 'https://mock'),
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
    'byok',
  );
}

function boot(): ReturnType<typeof vi.fn> {
  const parsed = new DOMParser().parseFromString(render(), 'text/html');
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
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inlineScript?.textContent ?? '')();
  return postMessage;
}

function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function styles(): string {
  return Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .join('\n');
}

function chip(): { text: string; boundary: string | null; shown: boolean; title: string } {
  const el = document.getElementById('sessionIdentity') as HTMLElement;
  const visible = Array.from(el.querySelectorAll<HTMLElement>('.session-identity-copy > span'))
    .filter((span) => !span.hidden)
    .map((span) => span.textContent ?? '')
    .join('');
  return {
    text: visible.replace(/\s+/gu, ' ').trim(),
    boundary: el.getAttribute('data-boundary'),
    shown: el.style.display !== 'none',
    title: el.title,
  };
}

function signedOut(): void {
  deliver({ type: 'accountStatus', payload: { status: 'signed-out' } });
}

function signedIn(displayName = 'QA Reviewer'): void {
  deliver({
    type: 'accountStatus',
    payload: {
      status: 'signed-in',
      identity: {
        displayName,
        email: 'qa@example.test',
        accountType: 'Organization',
        planName: 'Enterprise',
        tier: 'enterprise',
      },
    },
  });
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
  vi.restoreAllMocks();
});

describe('header boundary before any key exists', () => {
  it('names no route while the CLI is still checking for the key', () => {
    boot();
    signedOut();
    deliver({
      type: 'sessionBoundary',
      payload: { trustMode: 'byok', provider: 'Anthropic', keyStatus: 'checking' },
    });
    expect(chip().shown).toBe(false);
    expect(chip().text).not.toContain('Your key');
  });

  it('says the chat is not set up, and offers sign-in, when no key is saved', () => {
    boot();
    signedOut();
    deliver({
      type: 'sessionBoundary',
      payload: { trustMode: 'byok', provider: 'Anthropic', keyStatus: 'checking' },
    });
    deliver({ type: 'sessionKeyStatus', payload: { status: 'missing' } });
    expect(chip()).toMatchObject({ text: 'Not set up', boundary: 'none', shown: true });
    expect(chip().title).toContain('no saved provider key');
    // The empty state's own Sign in covers this until a chat is open; then the
    // composer offers it (lead direction 2026-12-13, E43 refinement).
    const composerSignIn = document.getElementById('composerStatusSignIn') as HTMLButtonElement;
    expect(composerSignIn.hidden).toBe(true);
    expect(
      (document.querySelector('#emptyState .signin-prompt--primary') as HTMLElement).hidden,
    ).toBe(false);
    deliver({
      type: 'conversationLoaded',
      payload: {
        threadId: 'thread-key',
        title: 'Key chat',
        trustMode: 'byok',
        transcriptTruncated: false,
        messages: [
          { role: 'user', text: 'Hello' },
          { role: 'assistant', text: 'Hi' },
        ],
      },
    });
    deliver({ type: 'sessionKeyStatus', payload: { status: 'missing' } });
    expect(composerSignIn.hidden).toBe(false);
  });

  it('says "Your key" once the CLI shows a key for the provider', () => {
    boot();
    signedOut();
    deliver({
      type: 'sessionBoundary',
      payload: { trustMode: 'byok', provider: 'Anthropic', keyStatus: 'checking' },
    });
    deliver({ type: 'sessionKeyStatus', payload: { status: 'configured' } });
    expect(chip()).toMatchObject({ text: 'Your key, Anthropic', boundary: 'byok', shown: true });
    const composerSignIn = document.getElementById('composerStatusSignIn') as HTMLButtonElement;
    expect(composerSignIn.hidden).toBe(true);
  });

  it('keeps the verdict when the same session is loaded again', () => {
    boot();
    deliver({
      type: 'sessionBoundary',
      payload: { trustMode: 'byok', provider: 'Anthropic', keyStatus: 'checking' },
    });
    deliver({ type: 'sessionKeyStatus', payload: { status: 'missing' } });
    deliver({ type: 'sessionBoundary', payload: { trustMode: 'byok', provider: 'Anthropic' } });
    expect(chip().text).toBe('Not set up');
  });

  it('drops the provider name from the pill in a default-width sidebar, not the boundary word', () => {
    boot();
    expect(styles()).toMatch(
      /@media \(max-width: 380px\) \{\s*#sessionIdentitySeparator, #sessionProviderLabel \{ display: none; \}/u,
    );
  });
});

describe('account and plan in the header', () => {
  it('shows the plan and initials, and opens Account & usage', () => {
    const post = boot();
    signedIn();
    const button = document.getElementById('headerAccount') as HTMLButtonElement;
    expect(button.hidden).toBe(false);
    expect(button.dataset.state).toBe('signed-in');
    expect(document.getElementById('headerAccountLabel')?.textContent).toBe('Enterprise');
    expect(document.getElementById('headerAccountAvatar')?.textContent).toBe('QR');
    expect(button.getAttribute('aria-label')).toBe(
      'Signed in as QA Reviewer (qa@example.test), Enterprise plan. Open account and usage.',
    );
    button.click();
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSurface', payload: { surfaceId: 'account' } }),
    );
  });

  it.each([
    ['Test (Ultra)', 'TU'],
    ['Ana-María López', 'AL'],
    ['élodie', 'É'],
    ['李 小龙', '李小'],
    ['(•) ?', '·'],
  ])('takes the first letter or digit of each word for %s', (displayName, initials) => {
    boot();
    signedIn(displayName);
    expect(document.getElementById('headerAccountAvatar')?.textContent).toBe(initials);
  });

  it('is a Sign in button that signs in when signed out', () => {
    const post = boot();
    signedOut();
    const button = document.getElementById('headerAccount') as HTMLButtonElement;
    expect(button.hidden).toBe(false);
    expect(document.getElementById('headerAccountLabel')?.textContent).toBe('Sign in');
    expect((document.getElementById('headerAccountAvatar') as HTMLElement).hidden).toBe(true);
    button.click();
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSurface', payload: { surfaceId: 'signIn' } }),
    );
  });

  it('hides the composer Sign in once signed in, on a Local session too', () => {
    boot();
    signedIn();
    deliver({ type: 'sessionBoundary', payload: { trustMode: 'local' } });
    expect((document.getElementById('composerStatusSignIn') as HTMLButtonElement).hidden).toBe(
      true,
    );
  });

  it('says nothing about the account until the host has reported it', () => {
    boot();
    expect((document.getElementById('headerAccount') as HTMLButtonElement).hidden).toBe(true);
  });
});

describe('signed-out first turn', () => {
  it('puts Sign in first and offers the on-device model next to it', () => {
    const post = boot();
    signedOut();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'What does this project do?';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    deliver({
      type: 'error',
      payload: {
        category: 'sign-in',
        headline: 'Sign in to AGI to run this model on your plan.',
        retryable: false,
        action: { kind: 'sign-in-account', label: 'Sign in to AGI' },
        alternative: {
          model: 'qwen/qwen4-35b-a3b',
          label: 'Continue with qwen/qwen4-35b-a3b',
          onDevice: true,
        },
      },
    });
    const block = document.querySelector('.message.error') as HTMLElement;
    const buttons = Array.from(block.querySelectorAll<HTMLButtonElement>('.error-actions button'));
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Sign in to AGI',
      'Continue with qwen/qwen4-35b-a3b',
    ]);
    expect(block.querySelector('.error-hint')?.textContent).toContain('without signing in');
    expect(buttons[1]?.title).toContain('Nothing leaves this machine');

    buttons[1]?.click();
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'selectModel', payload: { modelId: 'qwen/qwen4-35b-a3b' } }),
    );

    buttons[0]?.click();
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'resolveTurnFailure', payload: { kind: 'sign-in-account' } }),
    );
  });
});

describe('approval card in a dark, narrow sidebar', () => {
  it('draws pressable edges with the control token, not the divider', () => {
    boot();
    const css = styles();
    // Solid fills carry a control; only a high contrast theme draws its edge.
    expect(css).toContain('--control-border: var(--vscode-contrastBorder, transparent);');
    const action = /\.approval-card__action \{[^}]*\}/u.exec(css)?.[0] ?? '';
    expect(action).toContain('border: 1px solid var(--control-border);');
    const guidance = /\.approval-card__guidance \{[^}]*\}/u.exec(css)?.[0] ?? '';
    expect(guidance).toContain('border: 1px solid var(--edge);');
  });

  it('scrolls to the card even when the reader had scrolled up, without focus pulling back', () => {
    boot();
    const messages = document.getElementById('messages') as HTMLElement;
    Object.defineProperty(messages, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(messages, 'clientHeight', { configurable: true, value: 300 });
    messages.scrollTop = 0;
    messages.dispatchEvent(new Event('scroll'));
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'req-1',
        toolLabel: 'shell commands',
        summary: 'Allow this command?',
        detail: 'python3 -c "print(2+2)"',
        riskLevel: 'medium',
        reversible: false,
        sessionApproved: false,
      },
    });
    expect(messages.scrollTop).toBe(2000);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("shows the command and the runtime's own description of it word for word", () => {
    boot();
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'req-2',
        toolLabel: 'shell commands',
        summary: 'Allow this command?',
        command: 'git log --oneline -3',
        detail: 'git log --oneline -3\nFilesystem: reads files',
        riskLevel: 'low',
        reversible: true,
        sessionApproved: false,
      },
    });
    const card = document.querySelector('.approval-card') as HTMLElement;
    expect(card.querySelector('.approval-card__command')?.textContent).toBe('git log --oneline -3');
    expect(card.querySelector('.approval-card__note')?.textContent).toBe('Filesystem: reads files');
  });
});

describe('model pill for a local model', () => {
  it("shows the model's own name and keeps the full id in its title", () => {
    boot();
    deliver({ type: 'model', payload: { model: 'qwen/qwen4-35b-a3b' } });
    const pill = document.getElementById('modelPill') as HTMLButtonElement;
    expect(pill.querySelector('.model-pill-name')?.textContent).toBe('qwen4-35b-a3b');
    expect(pill.title).toContain('qwen/qwen4-35b-a3b');
  });

  it('leaves catalog names alone', () => {
    boot();
    deliver({ type: 'model', payload: { model: 'Fixture Large 2.5' } });
    const pill = document.getElementById('modelPill') as HTMLButtonElement;
    expect(pill.querySelector('.model-pill-name')?.textContent).toBe('Fixture Large 2.5');
  });
});
