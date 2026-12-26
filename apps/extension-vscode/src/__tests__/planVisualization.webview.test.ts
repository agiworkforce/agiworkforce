/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function boot(postMessage = vi.fn()): void {
  const html = getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({ toString: () => uri.toString() }),
    } as never,
    { toString: () => 'file:///mock/extension', fsPath: '/mock/extension' } as never,
    'test-nonce-base64url-32-chars-abcdef',
    'plan',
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

function sendPlan(plan: unknown): void {
  window.dispatchEvent(
    new MessageEvent('message', { data: { type: 'planUpdate', payload: plan } }),
  );
}

describe('VS Code sidebar plan visualization', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('updates one accessible checklist as plan status changes', () => {
    boot();
    sendPlan({
      explanation: 'Implement and verify.',
      plan: [
        { step: 'Inspect the flow', status: 'completed' },
        { step: 'Build the UI', status: 'in_progress' },
        { step: 'Run tests', status: 'pending' },
      ],
    });

    expect(document.querySelectorAll('.plan-card')).toHaveLength(1);
    expect(document.querySelector('.plan-card')?.getAttribute('aria-label')).toBe('Current plan');
    expect(document.querySelector('.plan-card__count')?.textContent).toBe('1/3 complete');
    expect(document.querySelector('.plan-card__explanation')?.textContent).toBe(
      'Implement and verify.',
    );
    expect(document.querySelector('.plan-card__step--in-progress')?.textContent).toContain(
      'Build the UI',
    );

    sendPlan({
      plan: [
        { step: 'Inspect the flow', status: 'completed' },
        { step: 'Build the UI', status: 'completed' },
        { step: 'Run tests', status: 'in_progress' },
      ],
    });

    expect(document.querySelectorAll('.plan-card')).toHaveLength(1);
    expect(document.querySelector('.plan-card__count')?.textContent).toBe('2/3 complete');
    expect(document.querySelectorAll('.plan-card__step--completed')).toHaveLength(2);
    expect(document.querySelector('.plan-card__step--in-progress')?.textContent).toContain(
      'Run tests',
    );
  });

  it('ticks off the to-do list without asking anyone to approve it, and drops it when emptied', () => {
    boot();
    window.dispatchEvent(
      new MessageEvent('message', { data: { type: 'modeChanged', payload: { mode: 'plan' } } }),
    );
    sendPlan({ todos: true, plan: [{ step: 'Run tests', status: 'pending' }] });
    expect(document.querySelector('.plan-card')?.getAttribute('aria-label')).toBe('To-dos');
    expect(document.querySelector('.plan-card__title')?.textContent).toBe('To-dos');
    expect(document.querySelector<HTMLElement>('.plan-card__decision')?.hidden).toBe(true);

    sendPlan({ todos: true, plan: [{ step: 'Run tests', status: 'completed' }] });
    expect(document.querySelectorAll('.plan-card')).toHaveLength(1);
    expect(document.querySelector('.plan-card__count')?.textContent).toBe('1/1 complete');

    sendPlan({ todos: true, plan: [] });
    expect(document.querySelector('.plan-card')).toBeNull();
  });

  it('opens the plan as a document from the plan card', () => {
    const postMessage = vi.fn();
    boot(postMessage);
    sendPlan({ plan: [{ step: 'Run tests', status: 'pending' }] });

    const open = document.querySelector<HTMLButtonElement>('.plan-card__open');
    expect(open?.getAttribute('aria-label')).toBe('Open the plan as a document');
    open?.click();

    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'openPlanDocument' }));
  });

  it('offers the plan decision again, with the typed changes, when it was not sent', () => {
    const postMessage = vi.fn();
    boot(postMessage);
    const deliver = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    deliver({ type: 'modeChanged', payload: { mode: 'plan' } });
    sendPlan({ plan: [{ step: 'Run tests', status: 'pending' }] });
    const button = (label: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.plan-card button')).find(
        (candidate) => candidate.textContent === label,
      );
    button('Revise')!.click();
    document.querySelector<HTMLTextAreaElement>('.plan-card textarea')!.value = 'Keep the guard';
    button('Send')!.click();
    expect(button('Send')).toBeUndefined();

    deliver({ type: 'planDecisionNotSent' });

    expect(document.querySelector<HTMLTextAreaElement>('.plan-card textarea')?.value).toBe(
      'Keep the guard',
    );
    button('Send')!.click();
    expect(
      postMessage.mock.calls.filter(([message]) => message.type === 'planDecision'),
    ).toHaveLength(2);
  });
});
