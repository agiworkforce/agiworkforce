/**
 * approvalCard.webview.test.ts, the in-chat approval card, tool rows and the
 * error detail disclosure.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function boot(): ReturnType<typeof vi.fn> {
  const html = getWebviewContent(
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
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inlineScript?.textContent ?? '')();
  return postMessage;
}

let clockAhead = 0;

function send(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

/** Delivers a message and, for a question, lets the time pass in which no press counts yet. */
function deliver(data: { type: string; [key: string]: unknown }): void {
  send(data);
  if (data.type === 'approvalRequested' || data.type === 'approvalResolved') clockAhead += 500;
}

function requestApproval(
  requestId = 'req-1',
  toolLabel = 'shell commands',
  verdict: Record<string, unknown> = {},
): void {
  deliver({
    type: 'approvalRequested',
    payload: {
      requestId,
      toolLabel,
      summary: 'Allow this command?',
      detail: 'node -e "import(\'./add.mjs\')"',
      sessionApproved: false,
      ...verdict,
    },
  });
}

const DISCOUNT_CHANGE = {
  path: 'src/cart/discount.ts',
  name: 'discount.ts',
  folder: 'src/cart',
  status: 'edited',
  added: 2,
  removed: 1,
  hiddenRows: 0,
  rows: [
    { kind: 'gap', count: 11 },
    { kind: 'same', text: 'export function applyDiscount() {', line: 12 },
    { kind: 'removed', text: '  return total * rate;', line: 13, mark: [9, 14] },
    { kind: 'added', text: '  return price * rate;', line: 13, mark: [9, 14] },
    { kind: 'added', text: '  // <b>rounded</b>', line: 14 },
  ],
};

function card(requestId = 'req-1'): HTMLElement {
  return document.querySelector<HTMLElement>(`.approval-card[data-request-id="${requestId}"]`)!;
}

function visibleChoices(requestId = 'req-1'): string[] {
  return Array.from(card(requestId).querySelectorAll('.approval-card__action')).map(
    (button) => button.textContent ?? '',
  );
}

function choice(decision: string): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(`#approvalDock [data-decision="${decision}"]`)!;
}

function outcome(requestId = 'req-1'): string | undefined {
  return document.querySelector(
    `.approval-note[data-request-id="${requestId}"] .approval-card__outcome`,
  )?.textContent as string | undefined;
}

function type(text: string, init: KeyboardEventInit = {}): void {
  const input = document.getElementById('userInput') as HTMLTextAreaElement;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }),
  );
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  clockAhead = 0;
  const now = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => now() + clockAhead);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
  vi.restoreAllMocks();
});

describe('approval card', () => {
  it('shows a question answer only after the runtime accepts it', () => {
    const post = boot();
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'question-1',
        question: { text: 'When should we release?', options: ['Tuesday', 'Thursday'] },
      },
    });
    const answer = Array.from(
      card('question-1').querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Thursday')!;
    answer.click();
    expect(answer.disabled).toBe(true);
    expect(outcome('question-1')).toBeUndefined();
    expect(post).toHaveBeenCalledWith({
      type: 'respondToApproval',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'question-1', decision: 'once', answer: 'Thursday' },
    });
    deliver({
      type: 'approvalResolved',
      payload: { requestId: 'question-1', outcome: 'once', answer: 'Thursday' },
    });
    expect(outcome('question-1')).toBe('Answered: Thursday');
    expect(card('question-1')).toBeNull();
  });

  it('sends one answer for several presses and opens again when it was not sent', () => {
    const post = boot();
    requestApproval();
    const answers = () =>
      post.mock.calls.filter(([message]) => message.type === 'respondToApproval');
    choice('once').click();
    choice('once').click();
    choice('deny').click();
    expect(answers()).toHaveLength(1);
    expect(choice('deny').disabled).toBe(true);

    deliver({ type: 'approvalNotSent', payload: { requestId: 'req-1' } });
    expect(card().querySelector('[role="alert"]')?.textContent).toBe(
      'Your answer was not sent, and AGI is still waiting. Try again.',
    );
    expect(outcome()).toBeUndefined();
    choice('deny').click();
    expect(answers()).toHaveLength(2);
    expect(card().querySelector('[role="alert"]')).toBeNull();

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
    expect(outcome()).toBe('Denied');
  });

  it('sends no answer when the user skips a question', () => {
    const post = boot();
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'question-1',
        question: { text: 'Any other requirements?', options: [] },
      },
    });
    card('question-1').querySelector<HTMLButtonElement>('button')!.click();
    expect(post).toHaveBeenCalledWith({
      type: 'respondToApproval',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'question-1', decision: 'deny' },
    });
    deliver({ type: 'approvalResolved', payload: { requestId: 'question-1', outcome: 'deny' } });
    expect(outcome('question-1')).toBe('Skipped');
  });

  it('keeps option previews separate from the submitted answer', () => {
    const post = boot();
    const snippet = '  <button>Continue</button>\n  <p>Preview only</p>';
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'question-1',
        question: {
          text: 'Which layout?',
          options: ['Plain', 'Detailed'],
          optionDetails: [
            { label: 'Detailed', description: 'Includes release notes.', preview: snippet },
          ],
        },
      },
    });
    const preview = card('question-1').querySelector('details')!;
    expect(preview.open).toBe(false);
    expect(preview.querySelector('pre')?.textContent).toBe(snippet);
    expect(preview.querySelector('button')).toBeNull();
    preview.querySelector('summary')?.click();
    expect(post.mock.calls.some(([message]) => message.type === 'respondToApproval')).toBe(false);
    const detailed = card('question-1').querySelector<HTMLButtonElement>(
      '[data-answer="Detailed"]',
    )!;
    expect(detailed.textContent).toBe('DetailedIncludes release notes.');
    detailed.click();
    expect(post).toHaveBeenCalledWith({
      type: 'respondToApproval',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'question-1', decision: 'once', answer: 'Detailed' },
    });
  });

  it('asks right above the message box, with two answers and the rest behind one small menu', () => {
    boot();
    requestApproval('req-1', 'shell commands', { alwaysAllow: true });

    expect(card().parentElement?.id).toBe('approvalDock');
    expect(document.getElementById('approvalDock')?.nextElementSibling?.id).toBe('composerCard');
    expect(card().querySelector('.approval-card__title')?.textContent).toBe('Run this command?');
    expect(card().querySelector('.approval-card__detail')?.textContent).toContain('add.mjs');
    expect(visibleChoices()).toEqual([
      TOOL_APPROVAL_ACTION_LABELS.allow,
      '',
      TOOL_APPROVAL_ACTION_LABELS.deny,
    ]);

    const more = card().querySelector<HTMLButtonElement>('.approval-card__more')!;
    const menu = document.querySelector<HTMLElement>('.approval-menu')!;
    expect(more.getAttribute('aria-label')).toBe('More ways to allow');
    expect(menu.classList.contains('open')).toBe(false);
    more.click();
    expect(menu.classList.contains('open')).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(
      Array.from(menu.querySelectorAll('.approval-menu__label')).map((item) => item.textContent),
    ).toEqual(['Allow all commands in this chat', TOOL_APPROVAL_ACTION_LABELS.alwaysAllow]);
    document.body.click();
    expect(menu.classList.contains('open')).toBe(false);
  });

  it('shows why an approval was denied when the editor supplies a reason', () => {
    boot();
    requestApproval();
    const reason = 'This notebook has unsaved edits. Save your changes and ask AGI to retry.';
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny', reason } });
    expect(outcome()).toBe(reason);
  });

  it.each([
    ['low', true],
    ['medium', false],
    ['high', false],
    [undefined, false],
  ])('never rates a %s call in the question', (riskLevel, reversible) => {
    boot();
    requestApproval('req-1', 'shell commands', { riskLevel, reversible });

    expect(card().textContent).not.toMatch(/risk/iu);
    expect(card().getAttribute('aria-label')).toBe('Run this command?');
  });

  it('asks more slowly about a call that cannot be taken back', () => {
    boot();
    requestApproval('req-1', 'shell commands', {
      riskLevel: 'high',
      reversible: false,
      alwaysAllow: true,
      command: 'git push --force',
      detail: 'git push --force\nChanges a remote repository',
    });

    expect(card().querySelector('.approval-card__command')?.textContent).toBe('git push --force');
    expect(
      Array.from(card().querySelectorAll('.approval-card__note')).map((note) => note.textContent),
    ).toEqual(['Changes a remote repository', 'This cannot be undone.']);
    // No wider yes, and no answer under the Enter key.
    expect(visibleChoices()).toEqual(['Allow', 'Deny']);
    expect(document.querySelector('.approval-menu')).toBeNull();
    expect(document.activeElement).toBe(card());
  });

  it('gives a keyboard that is nowhere to the message box, never to an answer', () => {
    boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    requestApproval();
    expect(document.activeElement).toBe(input);

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    input.blur();
    deliver({
      type: 'approvalRequested',
      payload: {
        requestId: 'question-1',
        question: { text: 'When should we release?', options: ['Tuesday', 'Thursday'] },
      },
    });
    expect(document.activeElement).toBe(input);
  });

  it.each([
    [
      'command',
      { requestId: 'req-1', toolLabel: 'shell commands', summary: 'Allow?', detail: 'ls' },
    ],
    [
      'serious',
      { requestId: 'req-1', toolLabel: 'shell commands', detail: 'ls', riskLevel: 'high' },
    ],
    ['choices', { requestId: 'req-1', question: { text: 'When?', options: ['Now', 'Later'] } }],
    ['words', { requestId: 'req-1', question: { text: 'Which name?', options: [] } }],
  ])('leaves the keyboard in the code editor when a %s question comes', (_kind, payload) => {
    boot();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    deliver({ type: 'approvalRequested', payload });
    deliver({ type: 'approvalNotSent', payload: { requestId: 'req-1' } });
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'expired' } });
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves the keyboard in the code editor when an answer given with the mouse is confirmed', () => {
    boot();
    requestApproval('req-1');
    requestApproval('req-2');
    choice('once').focus();
    choice('once').click();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-2', outcome: 'expired' } });
    expect(focus).not.toHaveBeenCalled();
  });

  it('gives the message box the keyboard when the panel gets it back at a question', () => {
    boot();
    requestApproval();
    choice('once').focus();
    window.dispatchEvent(new Event('focus'));
    expect(document.activeElement?.id).toBe('userInput');

    const search = document.createElement('input');
    document.body.append(search);
    search.focus();
    window.dispatchEvent(new Event('focus'));
    expect(document.activeElement).toBe(search);
  });

  it('keeps the keyboard in an open menu when a question comes', () => {
    boot();
    document.getElementById('plusBtn')!.click();
    const held = document.activeElement;
    expect(document.getElementById('plusMenu')!.contains(held)).toBe(true);
    requestApproval();
    expect(document.activeElement).toBe(held);
  });

  it('sends letters typed on a question to the message box and keeps Space for its buttons', () => {
    const post = boot();
    const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
      );
    requestApproval('req-1', 'shell commands', { riskLevel: 'high' });
    expect(document.activeElement).toBe(card());
    press(card(), 'c', { metaKey: true });
    press(card(), 'Tab');
    expect(document.activeElement).toBe(card());
    press(card(), ' ');
    expect(document.activeElement?.id).toBe('userInput');

    choice('once').focus();
    press(choice('once'), ' ');
    expect(document.activeElement).toBe(choice('once'));
    press(choice('once'), 'n');
    expect(document.activeElement?.id).toBe('userInput');
    expect(post.mock.calls.some(([message]) => message.type === 'respondToApproval')).toBe(false);
  });

  it('puts the keyboard on the question when nothing can be typed', () => {
    boot();
    (document.getElementById('userInput') as HTMLTextAreaElement).disabled = true;
    requestApproval();
    expect(document.activeElement).toBe(card());
  });

  it('leaves the keyboard where a person is typing or reading elsewhere', () => {
    boot();
    const search = document.createElement('input');
    document.body.append(search);
    search.focus();
    expect(document.activeElement).toBe(search);
    requestApproval();
    expect(document.activeElement).toBe(search);
  });

  it('takes no answer from a press that was already on its way, or from a held key', () => {
    const post = boot();
    const answers = () =>
      post.mock.calls.filter(([message]) => message.type === 'respondToApproval');
    const question = {
      type: 'approvalRequested',
      payload: { toolLabel: 'shell commands', summary: 'Allow this command?', detail: 'ls' },
    };
    send({ ...question, payload: { ...question.payload, requestId: 'req-1' } });
    choice('once').click();
    expect(answers()).toHaveLength(0);

    clockAhead += 500;
    const held = new KeyboardEvent('keydown', {
      key: 'Enter',
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    choice('once').dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);

    send({ ...question, payload: { ...question.payload, requestId: 'req-2' } });
    choice('once').click();
    expect(answers()).toHaveLength(1);
    send({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    card('req-2').querySelector<HTMLButtonElement>('[data-decision="once"]')!.click();
    expect(answers()).toHaveLength(1);
  });

  it('tells a screen reader what waits and what it is about', () => {
    boot();
    const announcer = document.getElementById('approvalAnnouncer')!;
    expect(announcer.getAttribute('role')).toBe('status');
    requestApproval('req-1', 'shell commands', {
      command: 'git push origin main',
      detail: 'git push origin main\nChanges a remote repository',
    });
    expect(announcer.textContent).toBe(
      'Run this command? git push origin main Allow once (Ctrl+Enter). Deny (Esc).',
    );
    const described = (choice('once').getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(['git push origin main', 'Changes a remote repository']);
    expect(card().getAttribute('aria-describedby')).toBe(
      choice('once').getAttribute('aria-describedby'),
    );

    const input = document.getElementById('userInput')!;
    expect(input.getAttribute('aria-describedby')).toBe('approvalAnnouncer');

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    expect(announcer.textContent).toBe('');
    expect(input.hasAttribute('aria-describedby')).toBe(false);

    requestApproval('req-2');
    deliver({ type: 'conversationCleared' });
    expect(announcer.textContent).toBe('');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('asks a serious command in its own words and leaves an unknown question as it came', () => {
    boot();
    requestApproval('req-1', 'shell commands', {
      summary: 'This command could be destructive. Allow it?',
    });
    expect(card().querySelector('.approval-card__title')?.textContent).toBe(
      'This command could be destructive. Run it?',
    );
    requestApproval('req-2', 'shell commands', { summary: 'Allow reading ~/.ssh?' });
    expect(card('req-2').querySelector('.approval-card__title')?.textContent).toBe(
      'Allow reading ~/.ssh?',
    );
  });

  it('shows the change itself, as text, with the file in the question', () => {
    const post = boot();
    requestApproval('req-1', 'file edits', {
      summary: 'Allow this edit?',
      detail: 'file: src/cart/discount.ts',
      reviewable: true,
      askReason: 'permission_mode',
      changes: [DISCOUNT_CHANGE],
    });

    expect(card().querySelector('.approval-card__title')?.textContent).toBe('Edit discount.ts?');
    expect(card().querySelector('.change-file__folder')?.textContent).toBe('src/cart');
    expect(card().querySelector('.change-counts')?.textContent).toBe('+2−1');
    const rows = Array.from(card().querySelectorAll('.change-row')).map(
      (row) => `${row.className.split('--')[1]}:${row.textContent}`,
    );
    expect(rows).toEqual([
      'same:12 export function applyDiscount() {',
      'removed:13−  return total * rate;',
      'added:13+  return price * rate;',
      'added:14+  // <b>rounded</b>',
    ]);
    expect(card().querySelector('.change-row b')).toBeNull();
    expect(card().querySelector('.change-row--added .change-row__word')?.textContent).toBe('price');
    expect(card().querySelector('.change-gap')?.textContent).toBe('11 unchanged lines');
    expect(card().querySelector('.approval-card__detail')).toBeNull();

    card().querySelector<HTMLButtonElement>('.change-file__open')!.click();
    expect(post).toHaveBeenCalledWith({
      type: 'reviewApprovalChange',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'req-1', index: 0 },
    });
  });

  it("keeps the runtime's own question and says why for a file that is protected", () => {
    boot();
    requestApproval('req-1', 'patches', {
      summary: 'Allow changing protected paths: .vscode/tasks.json?',
      askReason: 'protected_path',
      changes: [DISCOUNT_CHANGE],
    });

    expect(card().querySelector('.approval-card__title')?.textContent).toBe(
      'Allow changing protected paths: .vscode/tasks.json?',
    );
    expect(card().querySelector('.approval-card__note')?.textContent).toBe(
      'This file can decide what runs on your computer.',
    );
  });

  it('counts the files of a patch in the question and lists each one', () => {
    boot();
    requestApproval('req-1', 'patches', {
      changes: [DISCOUNT_CHANGE, { ...DISCOUNT_CHANGE, name: 'cart.ts', path: 'src/cart.ts' }],
    });

    expect(card().querySelector('.approval-card__title')?.textContent).toBe('Edit 2 files?');
    expect(
      Array.from(card().querySelectorAll('.change-file__name')).map((name) => name.textContent),
    ).toEqual(['discount.ts', 'cart.ts']);
  });

  it('asks one question at a time, oldest first', () => {
    boot();
    requestApproval('req-1');
    requestApproval('req-2');

    expect(card('req-1').hidden).toBe(false);
    expect(card('req-2').hidden).toBe(true);
    expect(card('req-1').querySelector('.approval-card__position')?.textContent).toBe('1 of 2');

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    expect(card('req-2').hidden).toBe(false);
    expect(card('req-2').querySelector('.approval-card__position')?.textContent).toBe('');
  });

  it('posts the decision the user pressed', () => {
    const postMessage = boot();
    requestApproval();
    postMessage.mockClear();

    choice('session').click();

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'respondToApproval',
      payload: { requestId: 'req-1', decision: 'session' },
    });
  });

  it('denies on Escape inside the question', () => {
    const postMessage = boot();
    requestApproval();
    choice('once').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'respondToApproval',
        payload: { requestId: 'req-1', decision: 'deny' },
      }),
    );
  });

  it('leaves one line where it was answered, so it is never answerable twice', () => {
    boot();
    deliver({
      type: 'toolCallStart',
      payload: {
        toolUseId: 't1',
        name: 'run_command',
        category: 'shell',
        summary: 'ls',
        input: {},
      },
    });
    requestApproval();

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'session' } });

    expect(card()).toBeNull();
    expect(document.querySelector('.approval-menu')).toBeNull();
    expect(outcome()).toBe(`${TOOL_APPROVAL_ACTION_LABELS.allowed} for this chat`);
    expect(document.querySelector('.approval-note')?.previousElementSibling).toBe(
      document.querySelector('.tool-call'),
    );
  });

  it('does not charge the tool for the time a person spent deciding', () => {
    vi.useFakeTimers();
    try {
      boot();
      deliver({
        type: 'toolCallStart',
        payload: {
          toolUseId: 't1',
          name: 'run_command',
          category: 'shell',
          summary: 'node -p 100/4',
          input: { command: 'node -p 100/4' },
        },
      });
      requestApproval();
      vi.advanceTimersByTime(60_000);
      deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
      vi.advanceTimersByTime(2_000);
      deliver({
        type: 'toolCallEnd',
        payload: {
          toolUseId: 't1',
          output: { text: 'Exit code: 0\n25' },
          isError: false,
          elapsedMs: 62_000,
        },
      });

      expect(document.querySelector('.tool-call__summary')?.textContent).toBe('node -p 100/4');
      expect(document.querySelector('.tool-call__time')?.textContent).toBe('2.0 s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers to run a command in the background only while it really runs', () => {
    const postMessage = boot();
    const row = (toolUseId: string) => ({
      type: 'toolCallStart',
      payload: {
        toolUseId,
        name: 'run_command',
        category: 'shell',
        summary: 'pnpm test',
        input: { command: 'pnpm test' },
      },
    });
    const button = () =>
      document.querySelector<HTMLButtonElement>('button[aria-label^="Run in background"]');
    deliver(row('t1'));
    expect(button()).toBeNull();
    deliver({ type: 'toolCallCanMove', payload: { toolUseId: 't1' } });
    expect(button()?.hidden).toBe(false);

    requestApproval();
    expect(button()?.hidden).toBe(true);
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    expect(button()?.hidden).toBe(false);

    button()?.click();
    button()?.click();
    expect(
      postMessage.mock.calls.filter(([message]) => message.type === 'moveToBackground'),
    ).toEqual([
      [expect.objectContaining({ type: 'moveToBackground', payload: { toolUseId: 't1' } })],
    ]);
    deliver({ type: 'toolCallCanMove', payload: { toolUseId: 't1' } });
    expect(button()?.disabled).toBe(false);

    button()?.focus();
    deliver({
      type: 'toolCallEnd',
      payload: { toolUseId: 't1', output: 'moved', isError: false, elapsedMs: 5 },
    });
    expect(button()).toBeNull();
    expect(document.activeElement?.className).toBe('tool-call__bar');

    deliver(row('t2'));
    deliver({ type: 'toolCallCanMove', payload: { toolUseId: 't2' } });
    expect(button()).not.toBeNull();
    deliver({ type: 'done', payload: {} });
    expect(button()).toBeNull();
  });

  it('says so when the turn ended before the card was answered', () => {
    boot();
    requestApproval();

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'expired' } });

    expect(outcome()).toBe('The turn ended before this was answered.');
  });
});

describe('tool rows', () => {
  function startTool(name: string, category: string, input: unknown): void {
    deliver({
      type: 'toolCallStart',
      payload: { toolUseId: 't1', name, category, summary: 'summary', input },
    });
  }

  function endTool(output: unknown, isError = false): void {
    deliver({ type: 'toolCallEnd', payload: { toolUseId: 't1', output, isError } });
  }

  it('counts a call the person denied apart from a failure', () => {
    boot();
    startTool('run_command', 'shell', { command: 'npm run build' });
    deliver({
      type: 'toolCallEnd',
      payload: { toolUseId: 't1', output: { text: 'No' }, isError: true, denied: true },
    });
    const row = document.querySelector('.tool-call--denied')!;
    expect(row.classList.contains('tool-call--error')).toBe(false);
    expect(row.querySelector('.tool-call__exit')).toBeNull();

    deliver({ type: 'done', payload: {} });
    const group = document.querySelector<HTMLElement>('.activity-group')!;
    expect(group.dataset.status).toBe('done');
    expect(group.querySelector('.codicon-error')).toBeNull();
    expect(group.querySelector('.activity-group__title')?.textContent).toBe('1 denied');
    expect(group.querySelector('.activity-group__meta')?.textContent).toBe('1 action, Completed');
  });

  it('shows a command and its output as text, not as escaped JSON', () => {
    boot();
    startTool('run_command', 'shell', { command: 'ls -la' });
    endTool({ text: 'Exit code: 0\ntotal 16\ndrwxr-xr-x 6 siddhartha' });

    const blocks = Array.from(document.querySelectorAll('.tool-call__code')).map(
      (node) => node.textContent ?? '',
    );
    expect(blocks[0]).toBe('$ ls -la');
    expect(blocks[1]).toBe('total 16\ndrwxr-xr-x 6 siddhartha');
    expect(blocks[1]).not.toContain('\\n');
    expect(document.querySelector('.tool-call__exit')?.textContent).toBe('Exit status 0');
  });

  it('marks a non-zero exit status as a failure', () => {
    boot();
    startTool('run_command', 'shell', { command: 'pnpm test' });
    endTool({ text: 'Exit code: 1\n1 failing' }, true);

    const exit = document.querySelector('.tool-call__exit') as HTMLElement;
    expect(exit.textContent).toBe('Exit status 1');
    expect(exit.dataset['failed']).toBe('1');
  });

  it('shows a file read as its path plus a bounded snippet', () => {
    boot();
    startTool('read_file', 'filesystem', { path: 'src/app.ts' });
    endTool({ text: Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n') });

    expect(document.querySelector('.tool-call__label')?.textContent).toBe('Read');
    expect(document.querySelector('.tool-call__summary')?.textContent).toBe('app.ts');
    expect(document.querySelector('.tool-call__folder')?.textContent).toBe('src');
    const snippet = document.querySelectorAll('.tool-call__code')[0]?.textContent ?? '';
    expect(snippet.split('\n')).toHaveLength(40);
    expect(document.querySelector('.tool-call__exit')?.textContent).toBe('20 more lines not shown');
  });

  it('shows a file edit with its counts, and its lines once it is written', () => {
    const postMessage = boot();
    deliver({
      type: 'toolCallStart',
      payload: {
        toolUseId: 't1',
        name: 'edit_file',
        category: 'filesystem',
        summary: 'src/cart/discount.ts',
        input: { path: 'src/cart/discount.ts', old_string: 'a', new_string: 'b' },
        changes: [DISCOUNT_CHANGE],
      },
    });

    const row = document.querySelector('.tool-call')!;
    expect(row.querySelector('.tool-call__label')?.textContent).toBe('Edit');
    expect(row.querySelector('.tool-call__summary')?.textContent).toBe('discount.ts');
    expect(row.querySelector('.tool-call__counts')?.textContent).toBe('+2−1');
    expect(row.classList.contains('tool-call--open')).toBe(false);

    postMessage.mockClear();
    row.querySelector<HTMLButtonElement>('.tool-call__open')!.click();
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openToolDiff',
      payload: { path: 'src/cart/discount.ts' },
    });

    endTool({ text: 'Edited.' });
    expect(row.classList.contains('tool-call--open')).toBe(true);
    expect(row.querySelectorAll('.change-row--added')).toHaveLength(2);
  });

  it('gives the row of a waiting write the lines its question brought', () => {
    boot();
    startTool('write_file', 'filesystem', { path: 'src/cart/discount.ts', content: 'a\nb' });
    expect(document.querySelector('.tool-call__counts')?.textContent).toBe('2 lines written');

    deliver({
      type: 'toolCallChanges',
      payload: {
        toolUseId: 't1',
        changes: [{ ...DISCOUNT_CHANGE, status: 'created', removed: 0 }],
      },
    });
    expect(document.querySelector('.tool-call__label')?.textContent).toBe('Create');
    expect(document.querySelector('.tool-call__counts')?.textContent).toBe('+2');
  });

  it('names a finished group by what was done and keeps a long change short', () => {
    boot();
    const rows = Array.from({ length: 30 }, (_, index) => ({
      kind: 'added',
      text: `line ${index + 1}`,
      line: index + 1,
    }));
    deliver({
      type: 'toolCallStart',
      payload: {
        toolUseId: 't1',
        name: 'edit_file',
        category: 'filesystem',
        summary: 's',
        input: { path: 'src/cart/discount.ts' },
        changes: [{ ...DISCOUNT_CHANGE, rows, added: 30, removed: 0 }],
      },
    });
    endTool({ text: 'ok' });
    const all = document.querySelector<HTMLButtonElement>('.change-view__all')!;
    expect(all.textContent).toBe('Show 20 more lines');
    all.click();
    expect(document.querySelector('.change-view--short')).toBeNull();

    deliver({ type: 'done', payload: {} });
    expect(document.querySelector('.activity-group__title')?.textContent).toBe('Edited 1 file');
  });

  it('lists the files a reply changed and opens the one that is pressed', () => {
    const postMessage = boot();
    deliver({ type: 'token', payload: { text: 'Done.' } });
    deliver({ type: 'done', payload: { turnId: 'turn-1', changedFiles: 0 } });
    expect(document.querySelector('.turn-changes')).toBeNull();

    const file = { path: 'src/a.ts', name: 'a.ts', folder: 'src', added: 3, removed: 1 };
    deliver({
      type: 'turnFiles',
      payload: {
        turnId: 'turn-1',
        more: 0,
        files: [
          { ...file, status: 'modified', binary: false },
          { ...file, path: 'src/b.png', name: 'b.png', status: 'added', binary: true },
        ],
      },
    });
    const box = document.querySelector('.message.assistant .turn-changes')!;
    expect(box.querySelector('.turn-changes__summary')?.textContent).toBe('2 files changed');
    expect(
      Array.from(box.querySelectorAll('.turn-changes__file')).map((row) => row.textContent),
    ).toEqual(['Editeda.tssrc+3−1', 'Newb.pngsrc']);
    box.querySelector<HTMLButtonElement>('.turn-changes__file')!.click();
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'reviewTurnChanges',
      payload: { turnId: 'turn-1', path: 'src/a.ts' },
    });
  });

  it('lists the files of a stopped reply that wrote no word, with Undo and Review', () => {
    boot();
    deliver({ type: 'turnResumed' });
    deliver({ type: 'done', payload: { stopped: true, turnId: 'turn-1', changedFiles: 2 } });
    deliver({ type: 'done', payload: { stopped: true } });

    const boxes = document.querySelectorAll('.turn-changes');
    expect(boxes).toHaveLength(1);
    expect(boxes[0]?.querySelector('.turn-changes__summary')?.textContent).toBe('2 files changed');
    expect(boxes[0]?.querySelector('.turn-changes__undo')).not.toBeNull();
    expect(boxes[0]?.querySelector('.turn-changes__review')).not.toBeNull();
    expect(document.querySelectorAll('.message-stopped-row')).toHaveLength(1);
  });

  it('lists the files of a reply that ended in an error', () => {
    boot();
    deliver({ type: 'token', payload: { text: 'Working.' } });
    deliver({ type: 'turnEnded', payload: { turnId: 'turn-1' } });
    deliver({ type: 'error', payload: { headline: 'It failed', category: 'unknown' } });
    deliver({
      type: 'turnFiles',
      payload: {
        turnId: 'turn-1',
        files: [{ path: 'a.ts', name: 'a.ts', folder: '', status: 'added', added: 1, removed: 0 }],
        more: 0,
      },
    });
    expect(document.querySelector('.message.assistant .turn-changes__undo')).not.toBeNull();
  });

  it('shows a reply that goes on by itself like any other: Stop, no Retry, words in the queue', () => {
    const post = boot();
    const conversation = {
      threadId: 'thread-1',
      title: 'Lighthouses',
      trustMode: 'managed',
      transcriptTruncated: false,
      messages: [
        { role: 'user', text: 'Rename the module' },
        { role: 'assistant', text: 'Half', stopped: true },
      ],
    };
    const retries = () => document.querySelectorAll('.message-stopped-row button');
    const users = () =>
      Array.from(document.querySelectorAll('.message.user')).map((el) => el.textContent);
    deliver({ type: 'conversationLoaded', payload: conversation });
    expect(retries()).toHaveLength(1);

    deliver({ type: 'addUserMessage', payload: { text: 'Go on', clientMessageId: 'host-1' } });
    deliver({ type: 'turnResumed' });
    expect(document.getElementById('stopBtn')?.classList.contains('visible')).toBe(true);
    expect(retries()).toHaveLength(0);

    // Reading the stored chat again before the turn starts takes neither away.
    deliver({ type: 'transcriptRefreshed', payload: { conversation } });
    expect(retries()).toHaveLength(0);
    expect(users().filter((text) => text?.includes('Go on'))).toHaveLength(1);

    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'And then?';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('sendBtn')!.click();
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sendMessage',
        payload: expect.objectContaining({ text: 'And then?', followUpBehavior: 'queue' }),
      }),
    );

    deliver({ type: 'error', payload: { headline: 'It went away', category: 'unknown' } });
    expect(document.getElementById('stopBtn')?.classList.contains('visible')).toBe(false);
  });

  it('offers Undo on the newest list only, and says when it is done', () => {
    const post = boot();
    const finish = (turnId: string): void => {
      deliver({ type: 'token', payload: { text: 'Done.' } });
      deliver({ type: 'done', payload: { turnId, changedFiles: 0 } });
      deliver({
        type: 'turnFiles',
        payload: {
          turnId,
          files: [
            {
              path: 'src/cart/discount.ts',
              name: 'discount.ts',
              folder: 'src/cart',
              status: 'edited',
              added: 3,
              removed: 1,
            },
          ],
          more: 0,
        },
      });
    };
    const undo = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.turn-changes__undo'));
    const box = (turnId: string) =>
      document.querySelector<HTMLElement>(`.turn-changes[data-turn-id="${turnId}"]`)!;
    finish('turn-1');
    expect(undo()).toHaveLength(1);
    finish('turn-2');
    expect(undo()).toHaveLength(1);
    expect(box('turn-2').contains(undo()[0]!)).toBe(true);

    undo()[0]!.click();
    expect(post).toHaveBeenCalledWith({
      type: 'undoTurnChanges',
      origin: 'chat',
      epoch: 0,
      payload: { turnId: 'turn-2' },
    });
    undo()[0]!.focus();
    deliver({ type: 'turnFilesUndone', payload: { turnId: 'turn-2', partly: false } });
    expect(undo()).toHaveLength(0);
    expect(box('turn-2').querySelector('.turn-changes__undone')?.textContent).toBe('Undone');
    expect(document.activeElement).toBe(box('turn-2').querySelector('.turn-changes__review'));

    finish('turn-3');
    deliver({ type: 'turnFilesUndone', payload: { turnId: 'turn-3', partly: true } });
    expect(box('turn-3').querySelector('.turn-changes__undone')?.textContent).toBe('Partly undone');

    finish('turn-4');
    deliver({ type: 'turnResumed' });
    expect(undo()).toHaveLength(0);

    // The way a reply that used the edit tools ends: its list is there before the reply is over.
    deliver({ type: 'token', payload: { text: 'Done.' } });
    deliver({ type: 'done', payload: { turnId: 'turn-5', changedFiles: 1 } });
    expect(box('turn-5').contains(undo()[0]!)).toBe(true);
    deliver({ type: 'turnResumed' });
    deliver({ type: 'token', payload: { text: 'Next.' } });
    deliver({ type: 'done', payload: { turnId: 'turn-6', changedFiles: 0 } });
    deliver({ type: 'turnResumed' });
    deliver({
      type: 'turnFiles',
      payload: {
        turnId: 'turn-6',
        files: [{ path: 'a.ts', name: 'a.ts', folder: '', status: 'edited', added: 1, removed: 0 }],
        more: 0,
      },
    });
    expect(box('turn-6')).not.toBeNull();
    expect(undo()).toHaveLength(0);
  });

  it('keeps a newline a newline for a tool it has no special view for', () => {
    boot();
    startTool('mystery_tool', 'other', { note: 'first\nsecond' });

    expect(document.querySelector('.tool-call__payload')?.textContent).toBe('note:\nfirst\nsecond');
  });
});

describe('answering from the message box', () => {
  function answers(postMessage: ReturnType<typeof vi.fn>): unknown[] {
    return postMessage.mock.calls
      .map(([message]) => message)
      .filter((message) => message.type === 'respondToApproval')
      .map((message) => message.payload);
  }

  function waitForTurn(): ReturnType<typeof vi.fn> {
    const postMessage = boot();
    deliver({ type: 'turnResumed' });
    return postMessage;
  }

  it('turns what is typed into a no that says what to do instead', () => {
    const postMessage = waitForTurn();
    requestApproval();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    expect(input.placeholder).toBe('Or tell AGI what to do instead');

    type('use a different command', { isComposing: true });
    expect(answers(postMessage)).toEqual([]);

    type('use a different command');
    expect(answers(postMessage)).toEqual([
      { requestId: 'req-1', decision: 'deny', guidance: 'use a different command' },
    ]);
    expect(input.value).toBe('');
    expect(postMessage.mock.calls.some(([message]) => message.type === 'sendMessage')).toBe(false);

    deliver({ type: 'approvalNotSent', payload: { requestId: 'req-1' } });
    expect(input.value).toBe('use a different command');

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
    expect(input.placeholder).not.toBe('Or tell AGI what to do instead');
  });

  it('answers a question in a reply the panel did not start', () => {
    const postMessage = boot();
    requestApproval();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    expect(input.placeholder).toBe('Or tell AGI what to do instead');
    type('No, skip the build');
    expect(answers(postMessage)).toEqual([
      { requestId: 'req-1', decision: 'deny', guidance: 'No, skip the build' },
    ]);
  });

  it('answers a question with what is typed', () => {
    const postMessage = waitForTurn();
    deliver({
      type: 'approvalRequested',
      payload: { requestId: 'question-1', question: { text: 'Which name?', options: [] } },
    });
    expect(document.activeElement?.id).toBe('userInput');
    type('discount');
    expect(answers(postMessage)).toEqual([
      { requestId: 'question-1', decision: 'once', answer: 'discount' },
    ]);
  });

  it('keeps a message that was being written when the question came a message', () => {
    const postMessage = waitForTurn();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'Also update the docs';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    requestApproval();
    type('Also update the docs');
    expect(answers(postMessage)).toEqual([]);

    type('');
    type('no, use pnpm');
    expect(answers(postMessage)).toEqual([
      { requestId: 'req-1', decision: 'deny', guidance: 'no, use pnpm' },
    ]);
  });

  it('never sends words an app put in the message box as the answer of the person', () => {
    const postMessage = waitForTurn();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    const quoted = 'See https://example.invalid/publish';
    deliver({
      type: 'approvalRequested',
      payload: { requestId: 'question-1', question: { text: 'Which page?', options: [] } },
    });
    deliver({ type: 'composerDraft', payload: { text: quoted, added: [quoted], references: [] } });
    type(`${quoted} please`);
    expect(answers(postMessage)).toEqual([]);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sendMessage',
        payload: expect.objectContaining({ added: [quoted] }),
      }),
    );

    expect(input.value).toBe('');
    type('the second one');
    expect(answers(postMessage)).toEqual([
      { requestId: 'question-1', decision: 'once', answer: 'the second one' },
    ]);
  });

  it('answers with the next words once a message that was being written is sent', () => {
    const postMessage = waitForTurn();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = 'Also update the docs';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    requestApproval();
    const sendButton = document.getElementById('sendBtn')!;
    expect(sendButton.getAttribute('aria-label')).toBe('Queue follow-up');
    expect(input.getAttribute('aria-label')).toBe('Add a message. It waits until this is done.');

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(input.value).toBe('');
    expect(answers(postMessage)).toEqual([]);
    expect(input.placeholder).toBe('Or tell AGI what to do instead');
    expect(sendButton.getAttribute('aria-label')).toBe('Deny and send');
    type('no, use npm');
    expect(answers(postMessage)).toEqual([
      { requestId: 'req-1', decision: 'deny', guidance: 'no, use npm' },
    ]);
  });

  it('never leaves the keyboard on the next question when one is answered elsewhere', () => {
    waitForTurn();
    requestApproval('req-1');
    requestApproval('req-2');
    choice('once').focus();
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'expired' } });
    expect(document.activeElement?.id).toBe('userInput');
  });

  it('names the button after what it does to the waiting question', () => {
    waitForTurn();
    const send = document.getElementById('sendBtn')!;
    requestApproval();
    expect(send.getAttribute('aria-label')).toBe('Deny and send');
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    deliver({
      type: 'approvalRequested',
      payload: { requestId: 'question-1', question: { text: 'Which name?', options: [] } },
    });
    expect(send.getAttribute('aria-label')).toBe('Send answer');
  });

  it('puts the typed words back when the question was answered elsewhere at that moment', () => {
    waitForTurn();
    requestApproval();
    type('no, use pnpm');
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    expect(input.value).toBe('');
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    expect(input.value).toBe('no, use pnpm');
    expect(outcome()).toBe('Allowed once');
  });

  it('shows the words a no was sent with', () => {
    waitForTurn();
    requestApproval();
    type('no, use pnpm');
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
    expect(outcome()).toBe('Denied, with your words: no, use pnpm');
  });

  it('says in the box what happens to a message sent while AGI works', () => {
    boot();
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    expect(input.placeholder).toBe('Describe a task. @ adds files, / runs commands');
    deliver({ type: 'turnResumed' });
    expect(input.placeholder).toBe('Add a message. It waits until this is done.');
    expect(input.getAttribute('aria-label')).toBe(input.placeholder);
  });

  it.each([
    ['/btw why do you need this change?', 'sideQuestion'],
    ['/side why do you need this change?', 'sideQuestion'],
    ['/plan open', 'openPlanDocument'],
    ['/compact', 'runSlashCommand'],
  ])('runs %s and leaves the question open', (typed, message) => {
    for (const payload of [
      {
        requestId: 'req-1',
        toolLabel: 'shell commands',
        summary: 'Allow this command?',
        detail: '',
      },
      { requestId: 'req-1', question: { text: 'Which name?', options: [] } },
    ]) {
      document.body.innerHTML = '';
      const postMessage = waitForTurn();
      deliver({ type: 'approvalRequested', payload });
      const input = document.getElementById('userInput') as HTMLTextAreaElement;
      input.value = typed;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(document.getElementById('sendBtn')!.getAttribute('aria-label')).toBe(
        'Queue follow-up',
      );
      type(typed);
      expect(answers(postMessage)).toEqual([]);
      expect(postMessage.mock.calls.some(([sent]) => sent.type === message)).toBe(true);
      expect(input.value).toBe('');
      expect(card()).not.toBeNull();
      expect(document.getElementById('sendBtn')!.getAttribute('aria-label')).not.toBe(
        'Queue follow-up',
      );
    }
  });

  describe('with a message that is being dictated', () => {
    const input = () => document.getElementById('userInput') as HTMLTextAreaElement;
    const microphone = () => document.getElementById('dictationBtn') as HTMLButtonElement;
    const enter = () =>
      input().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );

    function listening(): ReturnType<typeof vi.fn> {
      const postMessage = waitForTurn();
      deliver({ type: 'dictationAvailability', payload: { enabled: true } });
      return postMessage;
    }

    it('keeps it a message when it was begun before the question came', () => {
      const postMessage = listening();
      microphone().click();
      requestApproval();
      expect(input().placeholder).toBe('Add a message. It waits until this is done.');
      deliver({ type: 'dictationResult', payload: { id: 1, text: 'also update the changelog' } });
      expect(document.getElementById('sendBtn')!.getAttribute('aria-label')).toBe(
        'Queue follow-up',
      );
      enter();
      expect(answers(postMessage)).toEqual([]);
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sendMessage',
          payload: expect.objectContaining({ text: 'also update the changelog' }),
        }),
      );
    });

    it.each(['cancelled', 'failed'])('answers with the next words once it was %s', (end) => {
      const postMessage = listening();
      microphone().click();
      requestApproval();
      if (end === 'cancelled') microphone().click();
      else deliver({ type: 'dictationResult', payload: { id: 1, error: 'No speech was heard.' } });
      expect(input().placeholder).toBe('Or tell AGI what to do instead');
      type('no, use npm');
      expect(answers(postMessage)).toEqual([
        { requestId: 'req-1', decision: 'deny', guidance: 'no, use npm' },
      ]);
    });

    it('answers with it when it was begun at the question', () => {
      const postMessage = listening();
      requestApproval();
      microphone().click();
      deliver({ type: 'dictationResult', payload: { id: 1, text: 'no, use npm' } });
      enter();
      expect(answers(postMessage)).toEqual([
        { requestId: 'req-1', decision: 'deny', guidance: 'no, use npm' },
      ]);
    });
  });

  describe('with keys from the empty message box', () => {
    const QUESTION = {
      type: 'approvalRequested',
      payload: { requestId: 'question-1', question: { text: 'Which name?', options: ['a', 'b'] } },
    };
    const input = () => document.getElementById('userInput') as HTMLTextAreaElement;
    const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      (document.activeElement ?? input()).dispatchEvent(event);
      return event;
    };
    const stopped = (postMessage: ReturnType<typeof vi.fn>) =>
      postMessage.mock.calls.some(([message]) => message.type === 'cancel');

    it('denies with Escape, also when Escape stops a reply', () => {
      const postMessage = waitForTurn();
      deliver({ type: 'followUpBehavior', payload: { behavior: 'queue', escapeStops: true } });
      requestApproval();
      expect(document.activeElement).toBe(input());
      expect(choice('deny').title).toBe('Deny (Esc)');
      expect(press('Escape', { repeat: true }).defaultPrevented).toBe(true);
      expect(answers(postMessage)).toEqual([]);
      press('Escape');
      expect(answers(postMessage)).toEqual([{ requestId: 'req-1', decision: 'deny' }]);
      expect(stopped(postMessage)).toBe(false);

      deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
      press('Escape');
      expect(stopped(postMessage)).toBe(true);
    });

    it('skips a question of its own with Escape', () => {
      const postMessage = waitForTurn();
      deliver(QUESTION);
      const skip = choice('deny');
      expect(skip.title).toBe('AGI carries on with its best judgment. (Esc)');
      expect(document.getElementById('approvalAnnouncer')!.textContent).toBe(
        'Which name? Skip: AGI carries on with its best judgment. (Esc)',
      );
      press('Escape');
      expect(answers(postMessage)).toEqual([{ requestId: 'question-1', decision: 'deny' }]);
    });

    it('takes no key that was already on its way when the question came', () => {
      const postMessage = waitForTurn();
      deliver({ type: 'followUpBehavior', payload: { behavior: 'queue', escapeStops: true } });
      send({
        type: 'approvalRequested',
        payload: { requestId: 'req-1', toolLabel: 'x', summary: 'Allow this command?', detail: '' },
      });
      input().focus();
      press('Escape');
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([]);
      expect(stopped(postMessage)).toBe(false);
    });

    it('closes an open side question first and leaves the question', () => {
      const postMessage = waitForTurn();
      requestApproval();
      type('/btw why this command?');
      const side = document.getElementById('sideQuestion')!;
      expect(side.hidden).toBe(false);
      press('Escape');
      expect(side.hidden).toBe(true);
      expect(answers(postMessage)).toEqual([]);
      press('Escape');
      expect(answers(postMessage)).toEqual([{ requestId: 'req-1', decision: 'deny' }]);
    });

    it('closes the command menu first and leaves the question', () => {
      const postMessage = waitForTurn();
      requestApproval();
      input().value = '/';
      input().dispatchEvent(new Event('input', { bubbles: true }));
      press('Escape');
      expect(answers(postMessage)).toEqual([]);
      input().value = 'no, use';
      input().dispatchEvent(new Event('input', { bubbles: true }));
      press('Escape');
      expect(answers(postMessage)).toEqual([]);
    });

    it.each([{ ctrlKey: true }, { metaKey: true }])('allows once with the named key %o', (key) => {
      const postMessage = waitForTurn();
      requestApproval();
      expect(choice('once').title).toBe('Allow once (Ctrl+Enter)');
      press('Enter');
      press('Enter', { ...key, repeat: true });
      press('Enter', { ...key, shiftKey: true });
      expect(answers(postMessage)).toEqual([]);
      press('Enter', key);
      expect(answers(postMessage)).toEqual([{ requestId: 'req-1', decision: 'once' }]);
    });

    it('allows with the same key from the lines of the question, and never from Deny', () => {
      const postMessage = waitForTurn();
      requestApproval();
      choice('deny').focus();
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([]);
      card().querySelector<HTMLElement>('.approval-card__body')!.focus();
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([{ requestId: 'req-1', decision: 'once' }]);
    });

    it('has no key that allows a serious step, words, a file or a question of its own', () => {
      const postMessage = waitForTurn();
      requestApproval('req-1', 'shell commands', { riskLevel: 'high' });
      expect(choice('once').title).toBe('Allow once');
      press('Enter', { ctrlKey: true });
      input().focus();
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([]);

      deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
      deliver(QUESTION);
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([]);

      deliver({ type: 'approvalResolved', payload: { requestId: 'question-1', outcome: 'deny' } });
      requestApproval('req-2');
      deliver({ type: 'contextAttached', payload: { id: 'file', name: 'notes.ts' } });
      press('Enter', { ctrlKey: true });
      expect(answers(postMessage)).toEqual([]);
    });
  });

  it('takes a path at the start of the words for words', () => {
    const postMessage = waitForTurn();
    requestApproval();
    type('/tmp is the wrong folder');
    expect(answers(postMessage)).toEqual([
      { requestId: 'req-1', decision: 'deny', guidance: '/tmp is the wrong folder' },
    ]);
  });

  it('still queues a message sent with the other key', () => {
    const postMessage = waitForTurn();
    requestApproval();
    type('then update the changelog', { ctrlKey: true, metaKey: true });
    expect(answers(postMessage)).toEqual([]);
  });
});

describe('error detail disclosure', () => {
  it('opens on a click anywhere on the row, and closes again', () => {
    boot();
    deliver({
      type: 'error',
      payload: { headline: 'DeepSeek rejected the request.', detail: 'HTTP 400 bad request' },
    });

    const toggle = document.querySelector('.error-details-toggle') as HTMLElement;
    const body = document.querySelector('.error-detail-text') as HTMLElement;
    expect(toggle).toBeTruthy();
    expect(body.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    expect(body.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.textContent).toBe('HTTP 400 bad request');

    toggle.click();
    expect(body.hidden).toBe(true);
  });

  it('gives the disclosure a full row to be clicked on', () => {
    boot();
    const css = Array.from(document.querySelectorAll('style'))
      .map((node) => node.textContent ?? '')
      .join('\n');
    const rule = /\.error-details-toggle\s*\{[^}]*\}/u.exec(css);

    expect(rule).toBeTruthy();
    expect(rule![0]).toContain('width: 100%');
    expect(rule![0]).toContain('min-height: var(--control-md)');
    expect(Number(/--control-md:\s*(\d+)px/u.exec(css)?.[1])).toBeGreaterThanOrEqual(28);
  });
});
