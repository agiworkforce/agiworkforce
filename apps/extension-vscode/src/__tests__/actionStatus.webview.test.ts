/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toolCallStatusLabel } from '@agiworkforce/types';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function boot(postMessage: (message: unknown) => unknown = vi.fn()): void {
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
    'premium',
  );
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inline = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inline?.textContent ?? '')();
}

function post(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function activity(index = 0): HTMLElement {
  const groups = document.querySelectorAll<HTMLElement>('.activity-group');
  const group = groups.item(index);
  expect(group).not.toBeNull();
  return group;
}

function activityMeta(group: HTMLElement): string {
  return group.querySelector('.activity-group__meta')?.textContent ?? '';
}

describe('sidebar action status', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('marks an answer the user stopped', () => {
    boot();
    post({ type: 'token', payload: { text: 'Lighthouses mark the edge between land and' } });
    post({ type: 'done', payload: { stopped: true } });
    const note = document.querySelector('.message.assistant .message-stopped');
    expect(note?.textContent).toBe('Response stopped.');
    expect(note?.getAttribute('role')).toBe('status');
  });

  it('marks a stop that came before the first word and offers Retry', () => {
    const send = vi.fn();
    boot(send);
    post({ type: 'done', payload: { stopped: true } });

    const note = document.querySelector('.message.assistant .message-stopped');
    expect(note?.textContent).toBe('Response stopped.');
    document.querySelector<HTMLButtonElement>('.message-stopped-row button')?.click();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'retryStoppedTurn' }));
  });

  it('marks one Stop once when the host reports it twice', () => {
    boot();
    post({ type: 'done', payload: { stopped: true } });
    post({ type: 'done', payload: { stopped: true } });

    expect(document.querySelectorAll('.message-stopped-row')).toHaveLength(1);
    expect(document.querySelectorAll('.message.assistant')).toHaveLength(1);
  });

  it('marks one Stop once when text came first and the host reports it twice', () => {
    boot();
    post({ type: 'token', payload: { text: 'Partial answer' } });
    post({ type: 'done', payload: { stopped: true } });
    post({ type: 'done', payload: { stopped: true } });

    expect(document.querySelectorAll('.message-stopped-row')).toHaveLength(1);
  });

  it('drops the Retry of a stopped turn once a new turn starts', () => {
    boot();
    post({ type: 'done', payload: { stopped: true } });
    expect(document.querySelector('.message-stopped-row button')).not.toBeNull();

    post({ type: 'turnResumed' });

    expect(document.querySelector('.message-stopped-row')).not.toBeNull();
    expect(document.querySelector('.message-stopped-row button')).toBeNull();
  });

  it('offers Retry only on the last stopped turn of a loaded conversation', () => {
    boot();
    post({
      type: 'conversationLoaded',
      payload: {
        threadId: 'thread-1',
        title: 'Cut off twice',
        trustMode: 'byok',
        transcriptTruncated: false,
        messages: [
          { role: 'user', text: 'First' },
          { role: 'assistant', text: 'Partial', stopped: true },
          { role: 'user', text: 'Second' },
          { role: 'assistant', text: '', stopped: true },
        ],
      },
    });

    expect(document.querySelectorAll('.message-stopped-row')).toHaveLength(2);
    expect(document.querySelectorAll('.message-stopped-row button')).toHaveLength(1);
  });

  it('shows a turn the runtime recorded as stopped as a stopped line, not as raw text', () => {
    boot();
    post({
      type: 'conversationLoaded',
      payload: {
        threadId: 'thread-1',
        title: 'Cut off',
        trustMode: 'byok',
        transcriptTruncated: false,
        messages: [
          { role: 'user', text: 'Run the tests' },
          { role: 'assistant', text: '', stopped: true },
        ],
      },
    });

    expect(document.body.textContent).not.toContain('[stopped]');
    expect(document.querySelector('.message.assistant .message-stopped')?.textContent).toBe(
      'Response stopped.',
    );
    expect(document.querySelector('.message-stopped-row button')?.textContent).toBe('Retry');
  });

  it('does not mark an answer that finished', () => {
    boot();
    post({ type: 'token', payload: { text: 'Done.' } });
    post({ type: 'done', payload: {} });
    expect(document.querySelector('.message-stopped')).toBeNull();
  });

  it('leaves no activity group on a plain answer whose only row is the turn status', () => {
    boot();
    post({
      type: 'progressUpdate',
      payload: {
        progressId: 'turn-work',
        summary: 'Working on your request',
        detail: null,
        status: 'running',
      },
    });
    expect(activityMeta(activity())).not.toMatch(/\baction/);
    post({
      type: 'progressUpdate',
      payload: {
        progressId: 'turn-work',
        summary: 'Work ready for review',
        detail: 'The agent completed this turn.',
        status: 'completed',
      },
    });
    post({ type: 'done', payload: {} });

    expect(document.querySelectorAll('.activity-group')).toHaveLength(0);
  });

  it('counts real actions but not the turn status row', () => {
    boot();
    post({
      type: 'progressUpdate',
      payload: { progressId: 'turn-work', summary: 'Working on your request', status: 'running' },
    });
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-1',
        name: 'read_file',
        category: 'filesystem',
        summary: 'Read src/index.ts',
        input: { path: 'src/index.ts' },
      },
    });
    post({
      type: 'toolCallEnd',
      payload: { toolUseId: 'tool-1', output: 'ok', isError: false, elapsedMs: 20 },
    });
    post({ type: 'done', payload: {} });

    expect(activityMeta(activity())).toBe(`1 action · ${toolCallStatusLabel('completed')}`);
  });

  it('shows live action counts while an activity group is working', () => {
    boot();
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-1',
        name: 'run_command',
        category: 'shell',
        summary: 'Run focused tests',
        input: { command: 'pnpm test' },
      },
    });

    const group = activity();
    expect(group.dataset.status).toBe('working');
    expect(group.classList.contains('activity-group--collapsed')).toBe(false);
    expect(group.querySelector('.activity-group__summary')?.getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(activityMeta(group)).toContain('1 action');
    expect(activityMeta(group)).toContain('1 running');
    expect(activityMeta(group)).toContain('Run focused tests');

    post({
      type: 'toolCallEnd',
      payload: {
        toolUseId: 'tool-1',
        output: 'Tests failed',
        isError: true,
        elapsedMs: 1200,
      },
    });

    expect(group.dataset.status).toBe('working');
    expect(activityMeta(group)).toContain('1 action');
    expect(activityMeta(group)).toContain('1 error');
    expect(group.querySelector('.tool-call--error')).not.toBeNull();
  });

  it('does not label a turn Done after one of its tool actions failed', () => {
    boot();
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-1',
        name: 'run_command',
        category: 'shell',
        summary: 'Run focused tests',
        input: { command: 'pnpm test' },
      },
    });
    post({
      type: 'toolCallEnd',
      payload: {
        toolUseId: 'tool-1',
        output: 'Tests failed',
        isError: true,
        elapsedMs: 1200,
      },
    });
    post({ type: 'done', payload: {} });

    const group = activity();
    expect(group.querySelector('.tool-call--error')).not.toBeNull();
    expect(group.dataset.status).toBe('error');
    expect(activityMeta(group)).toContain('1 error');
    expect(activityMeta(group)).not.toMatch(/\bDone\b/u);
    expect(group.classList.contains('activity-group--collapsed')).toBe(true);
    expect(group.querySelector('.activity-group__summary')?.getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('auto-collapses successful activity and lets the user reopen it', () => {
    boot();
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-1',
        name: 'read_file',
        category: 'filesystem',
        summary: 'Read source',
        input: { path: 'src/index.ts' },
      },
    });
    post({
      type: 'toolCallEnd',
      payload: { toolUseId: 'tool-1', output: 'ok', isError: false, elapsedMs: 20 },
    });
    post({ type: 'done', payload: {} });

    const group = activity();
    const summary = group.querySelector<HTMLButtonElement>('.activity-group__summary');
    expect(group.querySelector('.tool-call--done')).not.toBeNull();
    expect(group.dataset.status).toBe('done');
    expect(activityMeta(group)).toBe(`1 action · ${toolCallStatusLabel('completed')}`);
    expect(group.classList.contains('activity-group--collapsed')).toBe(true);
    expect(summary?.getAttribute('aria-expanded')).toBe('false');

    summary?.click();

    expect(group.classList.contains('activity-group--collapsed')).toBe(false);
    expect(summary?.getAttribute('aria-expanded')).toBe('true');
    expect(activityMeta(group)).toBe(`1 action · ${toolCallStatusLabel('completed')}`);
  });

  it('keeps activity compact in Focus view while preserving progress and manual expansion', () => {
    boot();
    post({ type: 'focusViewChanged', payload: { enabled: true } });
    expect(document.getElementById('toggleFocusView')?.getAttribute('aria-checked')).toBe('true');
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-1',
        name: 'read_file',
        category: 'filesystem',
        summary: 'Read source',
        input: { path: 'src/index.ts' },
      },
    });
    const first = activity();
    const firstSummary = first.querySelector<HTMLButtonElement>('.activity-group__summary')!;
    expect(firstSummary.getAttribute('aria-expanded')).toBe('false');
    expect(activityMeta(first)).toContain('1 running');
    firstSummary.click();
    post({
      type: 'toolCallEnd',
      payload: { toolUseId: 'tool-1', output: 'Could not read file', isError: true },
    });
    post({ type: 'done', payload: {} });
    expect(firstSummary.getAttribute('aria-expanded')).toBe('true');
    expect(activityMeta(first)).toContain('1 error');

    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'tool-2',
        name: 'read_file',
        category: 'filesystem',
        summary: 'Read configuration',
        input: { path: 'package.json' },
      },
    });
    const second = activity(1);
    const secondSummary = second.querySelector<HTMLButtonElement>('.activity-group__summary')!;
    firstSummary.click();
    expect(activityMeta(second)).toContain('Read configuration');
    expect(secondSummary.getAttribute('aria-expanded')).toBe('false');

    post({ type: 'focusViewChanged', payload: { enabled: false } });
    expect(firstSummary.getAttribute('aria-expanded')).toBe('false');
    expect(secondSummary.getAttribute('aria-expanded')).toBe('true');
  });

  it('separates a terminally failed action stack from the next successful turn', () => {
    boot();
    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'failed-tool',
        name: 'run_command',
        category: 'shell',
        summary: 'Run focused tests',
        input: { command: 'pnpm test' },
      },
    });
    post({ type: 'error', payload: { message: 'The local developer turn failed.' } });

    post({
      type: 'toolCallStart',
      payload: {
        toolUseId: 'successful-tool',
        name: 'read_file',
        category: 'filesystem',
        summary: 'Read source',
        input: { path: 'src/index.ts' },
      },
    });
    post({
      type: 'toolCallEnd',
      payload: {
        toolUseId: 'successful-tool',
        output: 'ok',
        isError: false,
        elapsedMs: 20,
      },
    });
    post({ type: 'done', payload: {} });

    const stacks = Array.from(document.querySelectorAll<HTMLElement>('.activity-group'));
    expect(stacks).toHaveLength(2);
    expect(stacks[0]?.dataset.status).toBe('error');
    expect(activityMeta(stacks[0]!)).toBe('1 action · Completed with errors');
    expect(stacks[0]?.classList.contains('activity-group--collapsed')).toBe(true);
    expect(stacks[1]?.dataset.status).toBe('done');
    expect(activityMeta(stacks[1]!)).toBe(`1 action · ${toolCallStatusLabel('completed')}`);
    expect(stacks[1]?.querySelector('.tool-call--done')).not.toBeNull();
    expect(stacks[1]?.querySelector('.tool-call--error')).toBeNull();
  });

  it('summarizes a failed progress action as completed with errors', () => {
    boot();
    post({
      type: 'progressUpdate',
      payload: {
        progressId: 'progress-1',
        summary: 'Index workspace',
        detail: 'Indexing failed',
        status: 'failed',
      },
    });
    post({ type: 'done', payload: {} });

    const group = activity();
    expect(group.querySelector('.progress-event.tool-call--error')).not.toBeNull();
    expect(group.dataset.status).toBe('error');
    expect(activityMeta(group)).toBe('1 action · 1 error');
    expect(group.classList.contains('activity-group--collapsed')).toBe(true);
  });
});
