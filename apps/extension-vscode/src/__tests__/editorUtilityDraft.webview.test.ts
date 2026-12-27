/**
 * editorUtilityDraft.webview.test.ts, a host-built prompt reaching the transcript.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function makeWebview() {
  return {
    cspSource: 'vscode-webview://mock',
    asWebviewUri: (uri: { toString(): string }) => ({
      toString: () => uri.toString().replace(/^file:/, 'https://mock'),
    }),
  };
}

function bootWebview() {
  const html = getWebviewContent(
    makeWebview() as unknown as Parameters<typeof getWebviewContent>[0],
    {
      toString: () => 'file:///mock/extension',
      fsPath: '/mock/extension',
    } as unknown as Parameters<typeof getWebviewContent>[1],
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'premium',
  );
  const parsed = new DOMParser().parseFromString(html, 'text/html');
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

function postHostMessage(type: string, payload: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }));
}

describe('editor utility draft', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('leaves a plain draft in the composer for the user to edit', () => {
    const { postMessage } = bootWebview();
    postMessage.mockClear();

    postHostMessage('composerDraft', { text: 'Explain @add.mjs', references: [] });

    expect((document.getElementById('userInput') as HTMLTextAreaElement).value).toBe(
      'Explain @add.mjs',
    );
    expect(postMessage.mock.calls.some((call) => call[0]?.type === 'sendMessage')).toBe(false);
  });

  it('sends a submitting draft as a turn and renders it as the user message', () => {
    const { postMessage } = bootWebview();
    postMessage.mockClear();

    postHostMessage('composerDraft', {
      text: 'Explain this typescript code from src/app.ts, lines 1-3.',
      references: [],
      submit: true,
    });

    const sent = postMessage.mock.calls
      .map((call) => call[0])
      .find((message) => message?.type === 'sendMessage');
    expect(sent?.payload?.text).toBe('Explain this typescript code from src/app.ts, lines 1-3.');
    expect((document.getElementById('userInput') as HTMLTextAreaElement).value).toBe('');
    expect(document.getElementById('messages')?.textContent).toContain(
      'Explain this typescript code from src/app.ts, lines 1-3.',
    );
  });

  const input = () => document.getElementById('userInput') as HTMLTextAreaElement;
  const messages = (postMessage: ReturnType<typeof vi.fn>, type: string) =>
    postMessage.mock.calls.map((call) => call[0]).filter((message) => message?.type === type);

  function write(text: string): void {
    input().value = text;
    input().dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('leaves the message being written alone when an editor command sends its own', () => {
    const { postMessage } = bootWebview();
    postHostMessage('composerDraft', {
      text: 'Compare with @src/clock.ts',
      references: [{ path: 'src/clock.ts' }],
    });
    postHostMessage('contextAttached', { id: 'picture', name: 'clock.png' });
    (document.getElementById('plusMenuBrowse') as HTMLElement).click();
    postMessage.mockClear();

    postHostMessage('composerDraft', {
      text: 'Explain @src/app.ts',
      references: [{ path: 'src/app.ts' }],
      submit: true,
    });

    expect(messages(postMessage, 'sendMessage')).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({
          text: 'Explain @src/app.ts',
          references: [{ path: 'src/app.ts' }],
          standalone: true,
          browseWeb: false,
        }),
      }),
    ]);
    expect(input().value).toBe('Compare with @src/clock.ts');
    expect(document.querySelector('[data-attachment-id="picture"]')).not.toBeNull();

    postHostMessage('done', {});
    postMessage.mockClear();
    (document.getElementById('sendBtn') as HTMLButtonElement).click();
    expect(messages(postMessage, 'sendMessage')[0]?.payload).toMatchObject({
      text: 'Compare with @src/clock.ts',
      references: [{ path: 'src/clock.ts' }],
      browseWeb: true,
    });
  });

  it('resends an earlier message without taking the one being written with it', () => {
    const { postMessage } = bootWebview();
    write('And the next one');
    const binding = messages(postMessage, 'composerState').at(-1)!.payload;
    postMessage.mockClear();

    postHostMessage('composerDraft', {
      text: 'Fix the clock',
      references: [],
      submit: true,
      expectedComposer: { ...binding, epoch: 0 },
    });

    expect(messages(postMessage, 'sendMessage')[0]?.payload.text).toBe('Fix the clock');
    expect(input().value).toBe('And the next one');
  });

  it('adds a draft from the editor to the message being written', () => {
    const { postMessage } = bootWebview();
    postHostMessage('composerDraft', {
      text: '@src/clock.ts ',
      references: [{ path: 'src/clock.ts' }],
    });
    write('@src/clock.ts looks wrong');
    postHostMessage('composerDraft', {
      text: '@src/app.ts ',
      references: [{ path: 'src/app.ts' }],
    });

    expect(input().value).toBe('@src/clock.ts looks wrong\n\n@src/app.ts ');
    postMessage.mockClear();
    (document.getElementById('sendBtn') as HTMLButtonElement).click();
    expect(messages(postMessage, 'sendMessage')[0]?.payload.references).toEqual([
      { path: 'src/clock.ts' },
      { path: 'src/app.ts' },
    ]);
  });

  it('puts a command or a starter in front of the message being written', () => {
    bootWebview();
    write('the clock module');
    postHostMessage('composerDraft', { text: '/review ', references: [], before: true });
    expect(input().value).toBe('/review the clock module');

    write('list the failing tests');
    postHostMessage('startSuggestions', {
      projects: [],
      skills: [{ name: 'testing', description: 'Runs tests' }],
      connectors: [],
    });
    const starter = [...document.querySelectorAll<HTMLElement>('.start-suggestions button')].find(
      (row) => row.textContent?.includes('testing'),
    );
    expect(starter).toBeDefined();
    starter!.click();
    expect(input().value).toBe('Use the testing skill to list the failing tests');
  });

  it('replaces the starter that was put in when a second one is chosen', () => {
    bootWebview();
    postHostMessage('startSuggestions', {
      projects: [],
      skills: [
        { name: 'testing', description: 'Runs tests' },
        { name: 'docs', description: 'Writes docs' },
      ],
      connectors: [{ name: 'Linear' }],
    });
    const choose = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('.start-suggestions button')]
        .find((row) => row.textContent?.includes(name))!
        .click();
    choose('testing');
    choose('docs');
    expect(input().value).toBe('Use the docs skill to ');

    write('Use the docs skill to describe the clock');
    choose('Linear');
    expect(input().value).toBe('Using Linear, describe the clock');

    write('');
    postHostMessage('composerDraft', { text: '/review ', references: [], before: true });
    postHostMessage('composerDraft', { text: '/explain ', references: [], before: true });
    expect(input().value).toBe('/explain ');
  });

  it('names the message that Retry repeats, and keeps a text sent for the person apart', () => {
    const { postMessage } = bootWebview();
    const failAndRetry = () => {
      postHostMessage('error', { title: 'No connection', message: 'dns failure', retryable: true });
      postMessage.mockClear();
      document.querySelector<HTMLButtonElement>('button.error-retry')!.click();
      return messages(postMessage, 'sendMessage').at(-1)!.payload;
    };
    write('Mine');
    (document.getElementById('sendBtn') as HTMLButtonElement).click();
    const mine = messages(postMessage, 'sendMessage').at(-1)!.payload;
    const first = failAndRetry();
    expect(first).toMatchObject({ text: 'Mine', retryOf: mine.clientMessageId });
    expect(first.standalone).toBeUndefined();
    expect(failAndRetry()).toMatchObject({ text: 'Mine', retryOf: first.clientMessageId });

    postHostMessage('done', {});
    postHostMessage('addUserMessage', { text: 'Go on with the plan', clientMessageId: 'host-1' });
    expect(failAndRetry()).toMatchObject({
      text: 'Go on with the plan',
      standalone: true,
      retryOf: 'host-1',
    });
  });

  it('keeps an editor question that cannot be sent yet instead of dropping it', () => {
    const { postMessage } = bootWebview();
    postHostMessage('runtimeStatus', { status: 'unavailable', message: 'The CLI is missing.' });
    postMessage.mockClear();
    postHostMessage('composerDraft', { text: 'Explain this file', references: [], submit: true });
    expect(messages(postMessage, 'sendMessage')).toEqual([]);
    expect(input().value).toBe('Explain this file');
  });
});
