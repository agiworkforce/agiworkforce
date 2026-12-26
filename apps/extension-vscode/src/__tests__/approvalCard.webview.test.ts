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

function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function requestApproval(
  requestId = 'req-1',
  toolLabel = 'shell commands',
  verdict: { riskLevel?: string; reversible?: boolean } = {},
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

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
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
    const card = document.querySelector('.approval-card')!;
    const answer = Array.from(card.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === 'Thursday',
    )!;
    answer.click();
    expect(answer.disabled).toBe(true);
    expect(card.querySelector('.approval-card__outcome')).toBeNull();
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
    expect(card.querySelector('.approval-card__outcome')?.textContent).toBe('Answered: Thursday');
    expect(card.querySelector('input')).toBeNull();
  });

  it('sends one answer for several presses and opens again when it was not sent', () => {
    const post = boot();
    requestApproval();
    const card = document.querySelector('.approval-card')!;
    const button = (decision: string) =>
      card.querySelector<HTMLButtonElement>(`[data-decision="${decision}"]`)!;
    const answers = () =>
      post.mock.calls.filter(([message]) => message.type === 'respondToApproval');
    button('once').click();
    button('once').click();
    button('deny').click();
    expect(answers()).toHaveLength(1);
    expect(button('deny').disabled).toBe(true);

    deliver({ type: 'approvalNotSent', payload: { requestId: 'req-1' } });
    expect(card.querySelector('[role="alert"]')?.textContent).toBe(
      'Your answer was not sent, and AGI is still waiting. Try again.',
    );
    expect(card.querySelector('.approval-card__outcome')).toBeNull();
    button('deny').click();
    expect(answers()).toHaveLength(2);
    expect(card.querySelector('[role="alert"]')).toBeNull();

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
    expect(card.querySelector('.approval-card__outcome')?.textContent).toBe('Denied.');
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
    const card = document.querySelector('.approval-card')!;
    card.querySelector<HTMLButtonElement>('button')!.click();
    expect(post).toHaveBeenCalledWith({
      type: 'respondToApproval',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'question-1', decision: 'deny' },
    });
    deliver({ type: 'approvalResolved', payload: { requestId: 'question-1', outcome: 'deny' } });
    expect(card.querySelector('.approval-card__outcome')?.textContent).toBe('Skipped.');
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
    const card = document.querySelector('.approval-card')!;
    const preview = card.querySelector('details')!;
    expect(preview.open).toBe(false);
    expect(preview.querySelector('pre')?.textContent).toBe(snippet);
    expect(preview.querySelector('button')).toBeNull();
    preview.querySelector('summary')?.click();
    expect(post.mock.calls.some(([message]) => message.type === 'respondToApproval')).toBe(false);
    const choice = Array.from(card.querySelectorAll('button')).find(
      (button) => button.textContent === 'Detailed',
    )!;
    choice.click();
    expect(post).toHaveBeenCalledWith({
      type: 'respondToApproval',
      origin: 'chat',
      epoch: 0,
      payload: { requestId: 'question-1', decision: 'once', answer: 'Detailed' },
    });
  });

  it('renders one card in the transcript with all four choices', () => {
    boot();
    requestApproval();

    const card = document.querySelector('.approval-card');
    expect(card).toBeTruthy();
    expect(card?.querySelector('.approval-card__summary')?.textContent).toBe('Allow this command?');
    expect(card?.querySelector('.approval-card__detail')?.textContent).toContain('add.mjs');
    expect(
      Array.from(card!.querySelectorAll('.approval-card__action')).map(
        (button) => (button as HTMLElement).dataset['decision'],
      ),
    ).toEqual(['once', 'session', 'deny', 'abort']);
  });

  it('spells its verbs with the shared vocabulary, not with its own literals', () => {
    boot();
    requestApproval();

    const labels = Array.from(document.querySelectorAll('.approval-card__action')).map(
      (button) => button.textContent ?? '',
    );
    expect(labels[0]).toBe(`${TOOL_APPROVAL_ACTION_LABELS.approve} once`);
    expect(labels[2]).toBe(TOOL_APPROVAL_ACTION_LABELS.deny);

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny' } });
    expect(document.querySelector('.approval-card__outcome')?.textContent).toBe(
      `${TOOL_APPROVAL_ACTION_LABELS.denied}.`,
    );
  });

  it('shows why an approval was denied when the editor supplies a reason', () => {
    boot();
    requestApproval();
    const reason = 'This notebook has unsaved edits. Save your changes and ask AGI to retry.';
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'deny', reason } });
    expect(document.querySelector('.approval-card__outcome')?.textContent).toBe(reason);
  });

  it('says in words how risky the call is and whether it can be taken back', () => {
    boot();
    requestApproval('req-1', 'shell commands', { riskLevel: 'high', reversible: false });

    const card = document.querySelector('.approval-card');
    expect(card?.querySelector('.approval-card__risk')?.textContent).toBe('High risk');
    expect(card?.querySelector('.approval-card__undo')?.textContent).toBe('Cannot be undone');
    // Colour alone would leave the answer unreadable to anyone who cannot see
    // it, so the same verdict is in the name the card announces.
    expect(card?.getAttribute('aria-label')).toBe(
      'Approval needed, High risk, Cannot be undone. Allow this command?',
    );
  });

  it('says a reversible low-risk call is reversible rather than staying silent', () => {
    boot();
    requestApproval('req-1', 'shell commands', { riskLevel: 'low', reversible: true });

    expect(document.querySelector('.approval-card__risk')?.textContent).toBe('Low risk');
    expect(document.querySelector('.approval-card__undo')?.textContent).toBe('Can be undone');
  });

  it('admits a runtime that rated nothing instead of assuming the gentler answer', () => {
    boot();
    requestApproval('req-1', 'shell commands', { reversible: false });

    expect(document.querySelector('.approval-card__risk')?.textContent).toBe('Risk not rated');
    expect(document.querySelector('.approval-card__undo')?.textContent).toBe('Cannot be undone');
  });

  it('shows no verdict row at all for a runtime that sends neither field', () => {
    boot();
    requestApproval();

    expect(document.querySelector('.approval-card__verdict')).toBeNull();
    expect(document.querySelector('.approval-card')?.getAttribute('aria-label')).toBe(
      'Approval needed, Allow this command?',
    );
  });

  it('names the tool on the session choice, not the argument', () => {
    boot();
    requestApproval('req-1', 'shell commands');

    expect(
      document.querySelector('.approval-card__action[data-decision="session"]')?.textContent,
    ).toBe(`${TOOL_APPROVAL_ACTION_LABELS.approve} shell commands for session`);
  });

  it('posts the decision the user pressed', () => {
    const postMessage = boot();
    requestApproval();
    postMessage.mockClear();

    (
      document.querySelector('.approval-card__action[data-decision="session"]') as HTMLElement
    ).click();

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'respondToApproval',
      payload: { requestId: 'req-1', decision: 'session' },
    });
  });

  it('replaces the buttons with what happened, so a card is never answerable twice', () => {
    boot();
    requestApproval();

    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'session' } });

    expect(document.querySelector('.approval-card__actions')).toBeNull();
    expect(document.querySelector('.approval-card__outcome')?.textContent).toBe(
      `${TOOL_APPROVAL_ACTION_LABELS.allowed} for the rest of this session.`,
    );
  });

  it('does not charge the tool for the time a person spent deciding', async () => {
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

    // Stand in for the seconds a person takes to read the card and answer.
    await new Promise((resolve) => setTimeout(resolve, 60));
    deliver({ type: 'approvalResolved', payload: { requestId: 'req-1', outcome: 'once' } });
    deliver({
      type: 'toolCallEnd',
      payload: {
        toolUseId: 't1',
        output: { text: 'Exit code: 0\n25' },
        isError: false,
        elapsedMs: 60_000,
      },
    });

    const summary = document.querySelector('.tool-call__summary')?.textContent ?? '';
    expect(summary).toContain('node -p 100/4');
    expect(summary).not.toContain('60.0 s');
    expect(/· \d+ ms$/u.test(summary)).toBe(true);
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

    expect(document.querySelector('.approval-card__outcome')?.textContent).toBe(
      'The turn ended before this was answered.',
    );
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

    expect(document.querySelector('.tool-call__path')?.textContent).toBe('src/app.ts');
    const snippet = document.querySelectorAll('.tool-call__code')[0]?.textContent ?? '';
    expect(snippet.split('\n')).toHaveLength(40);
    expect(document.querySelector('.tool-call__exit')?.textContent).toBe('20 more lines not shown');
  });

  it('shows a file edit as a diff summary with a way to open the diff', () => {
    const postMessage = boot();
    startTool('edit_file', 'filesystem', {
      path: 'src/app.ts',
      old_string: 'a\nb',
      new_string: 'a\nb\nc\nd',
    });

    expect(document.querySelector('.tool-call__path')?.textContent).toBe('src/app.ts');
    expect(document.querySelector('.tool-call__diffstat')?.textContent).toBe('+4 −2 lines');

    postMessage.mockClear();
    (document.querySelector('.tool-call__open-diff') as HTMLElement).click();
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openToolDiff',
      payload: { path: 'src/app.ts' },
    });
  });

  it('keeps a newline a newline for a tool it has no special view for', () => {
    boot();
    startTool('mystery_tool', 'other', { note: 'first\nsecond' });

    expect(document.querySelector('.tool-call__payload')?.textContent).toBe('note:\nfirst\nsecond');
  });
});

describe('approval card guidance field', () => {
  it('sends the denial on a plain Enter but not on the Enter that confirms an IME candidate', () => {
    const postMessage = boot();
    requestApproval();
    const field = document.querySelector('.approval-card__guidance') as HTMLInputElement;
    field.value = 'use a different command';

    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    );
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'respondToApproval' }),
    );

    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'respondToApproval',
        payload: expect.objectContaining({ guidance: 'use a different command' }),
      }),
    );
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
