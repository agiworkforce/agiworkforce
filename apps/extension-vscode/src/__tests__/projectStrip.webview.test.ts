/**
 * The composer's project strip names the project applied in this workspace and
 * says when turns do not carry it. A project held back because another account
 * runs the chats is shown as paused with the reason, never as applied.
 *
 * @vitest-environment jsdom
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

const REASON =
  '"Roadmap" is not applied to chats: it belongs to a@example.com, and chats run as b@example.com.';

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
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage: vi.fn() }),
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

function strip() {
  const root = document.getElementById('projectContextStrip') as HTMLElement;
  const paused = document.getElementById('projectContextPaused') as HTMLElement;
  return {
    hidden: root.hidden,
    name: document.getElementById('projectContextName')?.textContent,
    pausedLabel: paused.hidden ? null : paused.textContent,
    spokenReason: document.getElementById('projectContextPausedReason')?.textContent,
    tooltip: root.getAttribute('title'),
    marked: root.classList.contains('is-paused'),
  };
}

describe('the composer project strip', () => {
  beforeEach(() => executeWebviewScript());

  it('names an applied project with nothing said about a pause', () => {
    host('activeProject', { name: 'Roadmap', paused: null });

    expect(strip()).toEqual({
      hidden: false,
      name: 'Roadmap',
      pausedLabel: null,
      spokenReason: '',
      tooltip: null,
      marked: false,
    });
  });

  it('shows a held-back project as paused, with the reason in reach of sight and of a screen reader', () => {
    host('activeProject', { name: 'Roadmap', paused: { label: 'Paused', reason: REASON } });

    expect(strip()).toEqual({
      hidden: false,
      name: 'Roadmap',
      pausedLabel: 'Paused',
      spokenReason: REASON,
      tooltip: REASON,
      marked: true,
    });
  });

  it('drops the pause once the project applies again', () => {
    host('activeProject', { name: 'Roadmap', paused: { label: 'Paused', reason: REASON } });
    host('activeProject', { name: 'Roadmap', paused: null });

    expect(strip()).toMatchObject({
      pausedLabel: null,
      spokenReason: '',
      tooltip: null,
      marked: false,
    });
  });

  it('shows nothing, paused or not, when no project is applied', () => {
    host('activeProject', { name: 'Roadmap', paused: { label: 'Paused', reason: REASON } });
    host('activeProject', { name: null, paused: { label: 'Paused', reason: REASON } });

    expect(strip()).toMatchObject({
      hidden: true,
      pausedLabel: null,
      spokenReason: '',
      marked: false,
    });
  });
});
