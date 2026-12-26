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

function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function sendTodos(...items: Array<[step: string, status: string]>): void {
  deliver({
    type: 'todosUpdate',
    payload: { items: items.map(([step, status]) => ({ step, status })) },
  });
}

const cardCounts = () =>
  Array.from(document.querySelectorAll('.plan-card')).map((card) => [
    card.querySelector('.plan-card__title')?.textContent,
    card.querySelector('.plan-card__count')?.textContent,
  ]);

const conversation = (stored: object) => ({
  threadId: 'thread-1',
  title: 'Developer session',
  trustMode: 'byok',
  transcriptTruncated: false,
  messages: [{ role: 'user', text: 'Go' }],
  ...stored,
});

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

  it('ticks off the to-dos beside the plan, offering no plan action on them', () => {
    boot();
    deliver({ type: 'modeChanged', payload: { mode: 'plan' } });
    sendPlan({ plan: [{ step: 'Fix the bound', status: 'pending' }] });
    sendTodos(['Run tests', 'pending']);
    sendTodos(['Run tests', 'completed']);

    expect(cardCounts()).toEqual([
      ['Plan', '0/1 complete'],
      ['To-dos', '1/1 complete'],
    ]);
    const [plan, todos] = Array.from(document.querySelectorAll('.plan-card'));
    expect(todos?.getAttribute('aria-label')).toBe('To-dos');
    expect(todos?.querySelector('button')).toBeNull();
    expect(plan?.querySelector('.plan-card__open')).not.toBeNull();
    expect(plan?.querySelector<HTMLElement>('.plan-card__decision')?.hidden).toBe(false);

    sendTodos();
    expect(cardCounts()).toEqual([['Plan', '0/1 complete']]);
  });

  it('draws the stored plan and the stored to-dos of a chat', () => {
    boot();
    deliver({
      type: 'conversationLoaded',
      payload: conversation({
        plan: { plan: [{ step: 'Fix the bound', status: 'pending' }] },
        todos: [{ step: 'Run tests', status: 'completed' }],
      }),
    });
    expect(cardCounts()).toEqual([
      ['Plan', '0/1 complete'],
      ['To-dos', '1/1 complete'],
    ]);
  });

  it('keeps one card for the plan and one for the to-dos when a running turn is picked up', () => {
    boot();
    deliver({
      type: 'conversationLoaded',
      payload: conversation({
        plan: { plan: [{ step: 'Fix the bound', status: 'pending' }] },
        todos: [{ step: 'Run tests', status: 'pending' }],
      }),
    });
    deliver({ type: 'turnResumed' });
    deliver({ type: 'token', payload: { text: 'Working' } });
    sendTodos(['Run tests', 'completed']);
    sendPlan({ plan: [{ step: 'Fix the bound', status: 'completed' }] });

    expect(cardCounts()).toEqual([
      ['Plan', '1/1 complete'],
      ['To-dos', '1/1 complete'],
    ]);
    const todos = document.querySelectorAll('.plan-card')[1]!;
    const answer = document.querySelector('.message.assistant')!;
    expect(answer.compareDocumentPosition(todos)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('follows the to-dos into the next message, and removes them when that one empties the list', () => {
    boot();
    const send = (text: string) => {
      const input = document.getElementById('userInput') as HTMLTextAreaElement;
      input.value = text;
      document.getElementById('sendBtn')!.click();
    };
    const finish = () => deliver({ type: 'done', payload: {} });
    send('First');
    sendTodos(['Write', 'completed'], ['Run tests', 'pending']);
    finish();
    send('Second');
    expect(cardCounts()).toEqual([['To-dos', '1/2 complete']]);
    sendTodos(['Write', 'completed'], ['Run tests', 'completed']);
    expect(cardCounts()).toEqual([['To-dos', '2/2 complete']]);
    finish();
    send('Third');
    sendTodos();
    expect(cardCounts()).toEqual([]);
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
