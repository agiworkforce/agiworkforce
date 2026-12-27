/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function boot(): ReturnType<typeof vi.fn> {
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
    false,
    'queue',
  );
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const postMessage = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inline = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inline?.textContent ?? '')();
  postMessage.mockClear();
  return postMessage;
}

function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function openFromMenu(): void {
  (document.getElementById('slashBtn') as HTMLButtonElement).click();
}

const composer = () => document.getElementById('userInput') as HTMLTextAreaElement;
const listed = () =>
  Array.from(document.querySelectorAll('.slash-menu-item-name')).map((node) => node.textContent);
const isOpen = () => document.getElementById('slashMenu')?.classList.contains('open');

function type(value: string): void {
  composer().value = value;
  composer().dispatchEvent(new Event('input'));
}

const messagesOfType = (post: ReturnType<typeof vi.fn>, type: string) =>
  post.mock.calls.map((call) => call[0]).filter((message) => message?.type === type);

describe('the list of commands', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  const items = [
    { name: '/model', description: 'Choose the model' },
    { name: '/status', description: 'Session, model, context and plan usage' },
    { name: '/clear', description: 'Start a new chat' },
  ];

  it('opens the same list from the plus menu as typing / does', () => {
    boot();
    deliver({ type: 'slashCommands', payload: { items } });
    openFromMenu();
    expect(composer().value).toBe('/');
    expect(document.activeElement).toBe(composer());
    expect(isOpen()).toBe(true);
    const fromMenu = listed();

    type('');
    expect(isOpen()).toBe(false);
    type('/');
    expect(listed()).toEqual(fromMenu);
    expect(fromMenu).toEqual(['/model', '/status', '/clear']);
  });

  it('leaves a message being written alone when a command is chosen from the menu', () => {
    const post = boot();
    deliver({ type: 'slashCommands', payload: { items } });
    composer().value = '/draft notes';
    openFromMenu();
    expect(composer().value).toBe('/draft notes');
    expect(document.activeElement?.textContent).toContain('/model');
    document.querySelectorAll<HTMLButtonElement>('.slash-menu-item')[1]!.click();

    expect(composer().value).toBe('/draft notes');
    expect(isOpen()).toBe(false);
    expect(messagesOfType(post, 'runSlashCommand')).toEqual([
      expect.objectContaining({ payload: { name: '/status' } }),
    ]);
  });

  describe('with words after its name', () => {
    const press = (text: string): void => {
      type(text);
      composer().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    };
    const typed = [
      { name: '/compact', description: 'Summarize', words: 'command' },
      { name: '/clear', description: 'Start a new chat', aliases: ['/new'], words: 'none' },
      { name: '/review', description: 'Review the change', words: 'message' },
    ];

    it('gives the words to a command that takes them', () => {
      const post = boot();
      deliver({ type: 'slashCommands', payload: { items: typed } });
      press('/compact keep the decisions');
      expect(messagesOfType(post, 'runSlashCommand')).toEqual([
        expect.objectContaining({ payload: { name: '/compact', words: 'keep the decisions' } }),
      ]);
      expect(messagesOfType(post, 'sendMessage')).toEqual([]);
      expect(composer().value).toBe('');

      deliver({ type: 'turnResumed' });
      press('/compact keep the names');
      expect(composer().value).toBe('/compact keep the names');
    });

    it('runs the command that has the name typed, not one it is another name of', () => {
      const post = boot();
      const items = [
        { name: '/usage', description: 'Plan limits', aliases: ['/pricing'], words: 'none' },
        { name: '/pricing', description: 'Set prices', words: 'message' },
      ];
      deliver({ type: 'slashCommands', payload: { items } });
      press('/pricing set three tiers for my app');
      expect(messagesOfType(post, 'sendMessage')).toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({ text: '/pricing set three tiers for my app' }),
        }),
      ]);
      expect(messagesOfType(post, 'runSlashCommand')).toEqual([]);
    });

    it.each(['/clear the cart', '/new cart please'])('says that %s takes none', (text) => {
      const post = boot();
      deliver({ type: 'slashCommands', payload: { items: typed } });
      press(text);
      expect(messagesOfType(post, 'runSlashCommand')).toEqual([]);
      expect(messagesOfType(post, 'sendMessage')).toEqual([]);
      expect(composer().value).toBe(text);
      expect(document.body.textContent).toContain('/clear takes no text after it');
    });

    it('sends a prompt command with its words, and any other text, as a message', () => {
      const post = boot();
      deliver({ type: 'slashCommands', payload: { items: typed } });
      press('/review src/cart.js');
      deliver({ type: 'done', payload: {} });
      press('/tmp/cart.js is broken');
      expect(messagesOfType(post, 'sendMessage').map(({ payload }) => payload.text)).toEqual([
        '/review src/cart.js',
        '/tmp/cart.js is broken',
      ]);
    });
  });

  it('finds a command by its name first, then by what it says it does', () => {
    boot();
    deliver({ type: 'slashCommands', payload: { items } });
    type('/mo');
    expect(listed()).toEqual(['/model']);
    type('/usage');
    expect(listed()).toEqual(['/status']);
    type('/zzzz');
    expect(document.querySelector('.slash-menu-empty')?.textContent).toBe('No matching command');
  });

  it('marks one row, whether the keys or the pointer moved last', () => {
    boot();
    deliver({ type: 'slashCommands', payload: { items } });
    type('/');
    const marked = () =>
      Array.from(
        document.querySelectorAll('.slash-menu-item.highlighted .slash-menu-item-name'),
      ).map((node) => node.textContent);
    expect(marked()).toEqual(['/model']);
    document
      .querySelectorAll('.slash-menu-item')[2]!
      .dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(marked()).toEqual(['/clear']);
    composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(marked()).toEqual(['/model']);
  });

  it('keeps the keyboard on the same command when the full list arrives', () => {
    boot();
    composer().value = 'a message being written';
    openFromMenu();
    const row = () => document.activeElement?.querySelector('.slash-menu-item-name')?.textContent;
    expect(row()).toBe('/model');
    deliver({
      type: 'slashCommands',
      payload: { items: [{ name: '/review-all', description: 'Ours' }, ...items] },
    });
    expect(row()).toBe('/model');
    expect(
      Array.from(document.querySelectorAll('.slash-menu-item.highlighted')).map(
        (node) => node.querySelector('.slash-menu-item-name')?.textContent,
      ),
    ).toEqual(['/model']);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(isOpen()).toBe(false);
  });

  it('closes on Escape and when another composer menu opens', () => {
    boot();
    openFromMenu();
    composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isOpen()).toBe(false);

    type('/');
    expect(isOpen()).toBe(true);
    (document.getElementById('plusBtn') as HTMLButtonElement).click();
    expect(isOpen()).toBe(false);
  });

  it('runs a built-in command while runtime command discovery is still pending', () => {
    const post = boot();
    const composer = document.getElementById('userInput') as HTMLTextAreaElement;
    composer.value = '/mcp';
    composer.dispatchEvent(new Event('input'));
    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(messagesOfType(post, 'requestSlashCommands')).toHaveLength(1);
    expect(messagesOfType(post, 'runSlashCommand')).toEqual([
      expect.objectContaining({ payload: { name: '/mcp' } }),
    ]);
    expect(messagesOfType(post, 'sendMessage')).toHaveLength(0);
  });
});
