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

function click(selector: string): void {
  (document.querySelector(selector) as HTMLButtonElement | null)?.click();
}

describe('the sidebar overflow menu', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('opens on the ellipsis and asks the host for the chosen surface', () => {
    const postMessage = boot();

    click('#actionsBtn');
    expect(document.getElementById('actionsMenu')?.classList.contains('open')).toBe(true);
    expect(document.getElementById('actionsBtn')?.getAttribute('aria-expanded')).toBe('true');

    click('[data-surface="projects"]');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openSurface',
      payload: { surfaceId: 'projects' },
    });
    expect(document.getElementById('actionsMenu')?.classList.contains('open')).toBe(false);
  });

  it('orders the header history, new chat, more, with no second settings gear', () => {
    boot();

    const ids = Array.from(
      document.querySelectorAll(
        '.header-actions > .icon-btn, .header-actions > .header-menu-anchor > .icon-btn',
      ),
    ).map((button) => button.id);
    // VS Code's view title gear is the settings button (VSCODE-DUPLICATE-SETTINGS-GEARS-01).
    expect(ids).toEqual(['sessionsBtn', 'newChatBtn', 'actionsBtn']);
    expect(document.querySelector('.header-actions > .icon-btn .codicon-settings-gear')).toBeNull();
  });

  it('opens settings from More and keeps the account rows there', () => {
    const postMessage = boot();

    click('#actionsBtn');
    click('#actionsMenu [data-surface="settings"]');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openSurface',
      payload: { surfaceId: 'settings' },
    });
    expect(document.getElementById('menuAccountAction')).not.toBeNull();
    expect(document.querySelector('#actionsMenu [data-surface="account"]')).not.toBeNull();
  });

  it('opens the in-webview sheet for Sessions rather than a host pick', () => {
    const postMessage = boot();

    expect(document.querySelector('#actionsMenu [data-surface="sessions"]')).toBeNull();
    click('#sessionsBtn');

    expect(document.getElementById('sessionsSheet')?.hidden).toBe(false);
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'requestSessions',
      payload: { source: 'local' },
    });
    expect(postMessage).not.toHaveBeenCalledWith({
      type: 'openSurface',
      payload: { surfaceId: 'sessions' },
    });
  });

  it('names the signed-in account and offers sign out', () => {
    boot();

    deliver({
      type: 'accountStatus',
      payload: {
        status: 'signed-in',
        identity: { displayName: 'Dev', email: 'dev@example.com', planName: 'Max', tier: 'max' },
      },
    });

    expect(document.getElementById('menuAccountName')?.textContent).toBe('dev@example.com');
    expect(document.getElementById('menuAccountPlan')?.textContent).toBe('Max plan');
    expect(document.getElementById('menuAccountActionLabel')?.textContent).toBe('Sign out');
    expect((document.getElementById('composerStatusSignIn') as HTMLElement).hidden).toBe(true);
  });

  it.each(['local', 'byok'])(
    'hides the Cloud sign-in link in an established %s session',
    (trustMode) => {
      boot();
      deliver({ type: 'accountStatus', payload: { status: 'signed-out' } });
      deliver({ type: 'sessionBoundary', payload: { trustMode, provider: 'lmstudio' } });
      deliver({ type: 'accountStatus', payload: { status: 'expired' } });
      expect((document.getElementById('composerStatusSignIn') as HTMLElement).hidden).toBe(true);
      deliver({ type: 'sessionBoundary', payload: { trustMode: 'managed' } });
      expect((document.getElementById('composerStatusSignIn') as HTMLElement).hidden).toBe(false);
    },
  );

  it('holds the composer Sign in link while the signed-out empty state offers it, and shows it once a chat is open', () => {
    const postMessage = boot();

    deliver({ type: 'accountStatus', payload: { status: 'signed-out' } });
    const link = document.getElementById('composerStatusSignIn') as HTMLElement;
    const panelSignIn = document.querySelector(
      '#emptyState .signin-prompt--primary',
    ) as HTMLElement;
    // One Sign in in the panel, not a second one under the composer (the header chip stays).
    expect(panelSignIn.hidden).toBe(false);
    expect(link.hidden).toBe(true);

    deliver({
      type: 'conversationLoaded',
      payload: {
        threadId: 'thread-open',
        title: 'Open chat',
        trustMode: 'managed',
        transcriptTruncated: false,
        messages: [
          { role: 'user', text: 'Hello' },
          { role: 'assistant', text: 'Hi' },
        ],
      },
    });
    expect(link.hidden).toBe(false);

    click('#composerStatusSignIn');
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openSurface',
      payload: { surfaceId: 'signIn' },
    });
  });
});

describe('the sessions sheet', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('renders each row with its age and source label', () => {
    boot();
    click('#sessionsBtn');

    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [
          {
            id: 'thread-a',
            title: 'Wire the usage meter',
            age: '4m ago',
            source: 'local',
            sourceLabel: 'Local',
          },
        ],
      },
    });

    const row = document.querySelector('.sessions-sheet-row');
    expect(row?.querySelector('.sessions-sheet-row-title')?.textContent).toBe(
      'Wire the usage meter',
    );
    expect(
      Array.from(row?.querySelectorAll('.sessions-sheet-row-age') ?? []).map(
        (node) => node.textContent,
      ),
    ).toEqual(['4m ago']);
    expect(row?.querySelector('.sessions-sheet-row-meta')?.textContent).toBe('Local');
  });

  it('keeps already loaded sessions visible and retries an incomplete Local list', () => {
    const postMessage = boot();
    click('#sessionsBtn');
    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [{ id: 'first', title: 'Already loaded', age: '1m ago', source: 'local' }],
        unavailable: 'Some sessions in Project could not be listed.',
        retryable: true,
      },
    });

    expect(document.querySelector('.sessions-sheet-row-title')?.textContent).toBe('Already loaded');
    expect(document.querySelector('#sessionsSheet .error-retry')?.textContent).toBe('Retry');
    postMessage.mockClear();
    click('#sessionsSheet .error-retry');
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'requestSessions', payload: { source: 'local' } }),
    );
    expect(document.activeElement?.id).toBe('sessionsTabLocal');
  });

  it('pins an older Local row and focuses its Unpin action after the list reorders', () => {
    const postMessage = boot();
    click('#sessionsBtn');
    const recent = { id: 'new', title: 'Newer session', age: '1m ago', source: 'local' };
    const older = {
      id: 'old',
      title: 'Older session',
      age: '2d ago',
      source: 'local',
      canPin: true,
    };
    deliver({ type: 'sessionsList', payload: { source: 'local', rows: [recent, older] } });
    const pin = document.querySelector<HTMLButtonElement>('[data-session-pin-id="old"]')!;
    expect(pin.getAttribute('aria-label')).toBe('Pin session Older session');
    expect(document.querySelector('[data-session-pin-id="new"]')).toBeNull();
    pin.focus();
    pin.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'setSessionPinned',
        payload: { id: 'old', pinned: true },
      }),
    );
    deliver({
      type: 'sessionsList',
      payload: { source: 'local', rows: [{ ...older, pinned: true }, recent] },
    });
    const first = document.querySelector('.sessions-sheet-entry')!;
    expect(first.querySelector('.sessions-sheet-row-title')?.textContent).toBe('Older session');
    expect(first.querySelector('.sessions-sheet-row-meta')?.textContent).toContain('Pinned');
    const unpin = first.querySelector<HTMLButtonElement>('[data-session-pin-id="old"]')!;
    expect(unpin.getAttribute('aria-label')).toBe('Unpin session Older session');
    expect(document.activeElement).toBe(unpin);
    unpin.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'setSessionPinned',
        payload: { id: 'old', pinned: false },
      }),
    );
  });

  it('marks a local session unread and filters to unread sessions without opening the chat', () => {
    const postMessage = boot();
    click('#sessionsBtn');
    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [
          {
            id: 'thread-a',
            title: 'Keep for later',
            age: '4m ago',
            source: 'local',
            sourceLabel: 'CLI',
          },
          {
            id: 'thread-b',
            title: 'Read already',
            age: '5m ago',
            source: 'local',
            sourceLabel: 'CLI',
          },
        ],
      },
    });
    click('[data-session-unread-id="thread-a"]');
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'setSessionUnread',
        payload: { id: 'thread-a', unread: true },
      }),
    );
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'openSessionRow' }),
    );
    deliver({ type: 'sessionUnreadChanged', payload: { id: 'thread-a', unread: true } });
    click('#sessionsUnreadOnly');
    expect(document.querySelector('.sessions-sheet-row-title')?.textContent).toBe('Keep for later');
    expect(document.querySelectorAll('.sessions-sheet-row')).toHaveLength(1);
    expect(document.querySelector('.sessions-sheet-row')?.getAttribute('data-unread')).toBe('true');
    const mark = document.querySelector<HTMLButtonElement>('[data-session-unread-id="thread-a"]')!;
    mark.focus();
    mark.click();
    deliver({ type: 'sessionUnreadChanged', payload: { id: 'thread-a', unread: false } });
    expect(document.getElementById('sessionsSheetList')?.textContent).toBe('No unread sessions');
    expect(document.activeElement?.id).toBe('sessionsUnreadOnly');
  });

  it('moves a row to a group and filters without opening the conversation', () => {
    const post = boot();
    click('#sessionsBtn');
    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [
          { id: 'a', title: 'Release chat', age: '1m ago', source: 'local', sourceLabel: 'CLI' },
          {
            id: 'b',
            title:
              'AGI follows these in this chat only, on top of your account and project instructions.',
            age: '2m ago',
            source: 'local',
            sourceLabel: 'CLI',
          },
        ],
        groups: [],
      },
    });
    click('[data-session-group-id="a"]');
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'chooseSessionGroup', payload: { id: 'a' } }),
    );
    expect(post).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'openSessionRow' }));
    deliver({
      type: 'sessionGroupChanged',
      payload: {
        ids: ['a'],
        groupId: 'release',
        groups: [{ id: 'release', name: 'Release work' }],
      },
    });
    const select = document.querySelector<HTMLSelectElement>('#sessionsGroupFilter')!;
    expect(select.hidden).toBe(false);
    select.value = 'release';
    select.dispatchEvent(new Event('change'));
    expect(document.querySelectorAll('.sessions-sheet-row')).toHaveLength(1);
    expect(document.querySelector('.sessions-sheet-row-title')?.textContent).toBe('Release chat');
    expect(document.querySelector('.sessions-sheet-row-group')?.textContent).toBe('Release work');
    click('#manageSessionGroups');
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'manageSessionGroups' }));
    deliver({ type: 'sessionGroupsChanged', payload: { groups: [] } });
    expect(select.hidden).toBe(true);
    expect(document.querySelectorAll('.sessions-sheet-row')).toHaveLength(2);
    expect(document.querySelector('.sessions-sheet-row-group')).toBeNull();
  });

  it('selects several sessions and sends one move without opening any of them', () => {
    const post = boot();
    click('#sessionsBtn');
    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [
          { id: 'a', title: 'Release chat', age: '1m ago', source: 'local', sourceLabel: 'CLI' },
          { id: 'b', title: 'QA chat', age: '2m ago', source: 'local', sourceLabel: 'CLI' },
        ],
      },
    });
    click('#selectSessions');
    click('[data-session-selection-id="a"]');
    click('[data-session-selection-id="b"]');
    expect(document.getElementById('sessionsSelectionCount')?.textContent).toBe('2 selected');
    click('#moveSelectedSessions');
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'chooseSessionGroup', payload: { ids: ['a', 'b'] } }),
    );
    expect(post).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'openSessionRow' }));
    deliver({
      type: 'sessionGroupChanged',
      payload: {
        ids: ['a', 'b'],
        groupId: 'release',
        groups: [{ id: 'release', name: 'Release work' }],
      },
    });
    expect(document.getElementById('sessionsBulkActions')?.hidden).toBe(true);
    expect(document.querySelectorAll('.sessions-sheet-row-group')).toHaveLength(2);
  });

  it('stays reachable during a conversation and announces loading before rows arrive', () => {
    const postMessage = boot();
    deliver({
      type: 'conversationLoaded',
      payload: {
        threadId: 'thread-active',
        title: 'Active session',
        trustMode: 'byok',
        transcriptTruncated: false,
        messages: [
          { role: 'user', text: 'Keep working' },
          { role: 'assistant', text: 'Working' },
        ],
      },
    });

    expect(document.getElementById('emptyState')).toBeNull();
    click('#sessionsBtn');

    expect(document.getElementById('sessionsSheet')?.hidden).toBe(false);
    expect(document.getElementById('sessionsSheetList')?.getAttribute('aria-busy')).toBe('true');
    expect(
      document.getElementById('sessionsSheetList')?.querySelector('[role="status"]')?.textContent,
    ).toBe('Loading developer sessions…');
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'requestSessions',
      payload: { source: 'local' },
    });

    deliver({ type: 'sessionsList', payload: { source: 'local', rows: [] } });

    expect(document.getElementById('sessionsSheetList')?.getAttribute('aria-busy')).toBe('false');
    expect(document.querySelector('.sessions-sheet-empty')?.textContent).toBe(
      'No chats in this workspace yet',
    );
  });

  it('asks the host for cloud chats when the Cloud tab is chosen', () => {
    const postMessage = boot();
    click('#sessionsBtn');
    postMessage.mockClear();

    click('#sessionsTabCloud');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'requestSessions',
      payload: { source: 'cloud' },
    });
    expect(document.getElementById('sessionsTabCloud')?.getAttribute('aria-selected')).toBe('true');
  });

  it('states why cloud chats are missing instead of showing an empty list', () => {
    boot();
    click('#sessionsBtn');
    click('#sessionsTabCloud');

    deliver({
      type: 'sessionsList',
      payload: {
        source: 'cloud',
        rows: [],
        unavailable: 'Sign in to AGI Cloud to see cloud chats.',
      },
    });

    expect(document.querySelector('.sessions-sheet-empty')?.textContent).toBe(
      'Sign in to AGI Cloud to see cloud chats.',
    );
  });

  it('reveals the search field whenever the list has rows', () => {
    boot();
    click('#sessionsBtn');
    const rows = Array.from({ length: 2 }, (_unused, index) => ({
      id: `thread-${index}`,
      title: `Session ${index}`,
      age: '1h ago',
      source: 'local',
      sourceLabel: 'Local',
    }));

    deliver({ type: 'sessionsList', payload: { source: 'local', rows: [] } });
    expect((document.getElementById('sessionsSearch') as HTMLInputElement).hidden).toBe(true);

    deliver({ type: 'sessionsList', payload: { source: 'local', rows } });
    expect((document.getElementById('sessionsSearch') as HTMLInputElement).hidden).toBe(false);
  });

  it('opens the clicked row through the host, naming its source', () => {
    const postMessage = boot();
    click('#sessionsBtn');
    deliver({
      type: 'sessionsList',
      payload: {
        source: 'local',
        rows: [
          { id: 'thread-a', title: 'A', age: '4m ago', source: 'local', sourceLabel: 'Local' },
        ],
      },
    });

    click('.sessions-sheet-row');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'openSessionRow',
      payload: { id: 'thread-a', source: 'local' },
    });
    expect(document.getElementById('sessionsSheet')?.hidden).toBe(true);
  });
});

describe('the composer command list', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('asks the host for the command list once and renders what comes back', () => {
    const postMessage = boot();

    click('#slashBtn');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'requestSlashCommands',
    });
    // The commands the extension runs itself are there at once, the ones used most first.
    expect(document.querySelector('.slash-menu-item-name')?.textContent).toBe('/model');

    deliver({
      type: 'slashCommands',
      payload: { items: [{ name: '/team-review', description: 'Review with our rules' }] },
    });

    expect(document.querySelector('.slash-menu-item-name')?.textContent).toBe('/team-review');
  });

  it('filters the same list while the input starts with a slash', () => {
    boot();
    deliver({
      type: 'slashCommands',
      payload: {
        items: [
          { name: '/model', description: 'Choose the model' },
          { name: '/clear', description: 'Start a new chat' },
        ],
      },
    });

    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/cl';
    input.dispatchEvent(new Event('input'));

    expect(
      Array.from(document.querySelectorAll('.slash-menu-item-name')).map(
        (node) => node.textContent,
      ),
    ).toEqual(['/clear']);
  });

  it('runs the chosen command and clears the typed slash', () => {
    const postMessage = boot();
    deliver({
      type: 'slashCommands',
      payload: { items: [{ name: '/clear', description: 'Start a new chat' }] },
    });
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/cl';
    input.dispatchEvent(new Event('input'));

    click('.slash-menu-item');

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'runSlashCommand',
      payload: { name: '/clear' },
    });
    expect(input.value).toBe('');
  });

  it('runs the highlighted command on Enter instead of sending "/model" as a message', () => {
    const postMessage = boot();
    deliver({
      type: 'slashCommands',
      payload: {
        items: [
          { name: '/model', description: 'Choose the model' },
          { name: '/models', description: 'List every model' },
        ],
      },
    });
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/model';
    input.dispatchEvent(new Event('input'));

    expect(
      document.querySelector('.slash-menu-item.highlighted .slash-menu-item-name')?.textContent,
    ).toBe('/model');

    postMessage.mockClear();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'runSlashCommand',
      payload: { name: '/model' },
    });
    expect(postMessage.mock.calls.some((call) => call[0]?.type === 'sendMessage')).toBe(false);
    expect(input.value).toBe('');
    expect(document.getElementById('slashMenu')?.classList.contains('open')).toBe(false);
  });

  it('moves the highlight with the arrow keys and runs whichever row is lit', () => {
    const postMessage = boot();
    deliver({
      type: 'slashCommands',
      payload: {
        items: [
          { name: '/model', description: 'Choose the model' },
          { name: '/models', description: 'List every model' },
        ],
      },
    });
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/model';
    input.dispatchEvent(new Event('input'));

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(
      document.querySelector('.slash-menu-item.highlighted .slash-menu-item-name')?.textContent,
    ).toBe('/models');

    postMessage.mockClear();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'runSlashCommand',
      payload: { name: '/models' },
    });
  });

  it('closes on Escape without sending anything', () => {
    const postMessage = boot();
    deliver({
      type: 'slashCommands',
      payload: { items: [{ name: '/model', description: 'Choose the model' }] },
    });
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/model';
    input.dispatchEvent(new Event('input'));

    postMessage.mockClear();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.getElementById('slashMenu')?.classList.contains('open')).toBe(false);
    expect(postMessage).not.toHaveBeenCalled();
    expect(input.value).toBe('/model');
  });

  it('never leaves the popup floating over an idle composer after a send', () => {
    const postMessage = boot();
    deliver({
      type: 'slashCommands',
      payload: { items: [{ name: '/model', description: 'Choose the model' }] },
    });
    const input = document.getElementById('userInput') as HTMLTextAreaElement;
    input.value = '/model';
    input.dispatchEvent(new Event('input'));
    expect(document.getElementById('slashMenu')?.classList.contains('open')).toBe(true);

    input.value = 'ship it';
    postMessage.mockClear();
    click('#sendBtn');

    expect(postMessage.mock.calls.some((call) => call[0]?.type === 'sendMessage')).toBe(true);
    expect(document.getElementById('slashMenu')?.classList.contains('open')).toBe(false);
    expect(input.value).toBe('');
  });

  it('keeps the composer icon buttons at a clickable size', () => {
    boot();
    const css = Array.from(document.querySelectorAll('style'))
      .map((node) => node.textContent ?? '')
      .join('\n');
    const rule = css.match(/\.plus-btn\s*\{[^}]*\}/u);

    expect(rule, 'the composer + and / buttons have no size rule').toBeTruthy();
    expect(rule![0]).toContain('height: var(--control-md)');
    expect(rule![0]).toContain('width: var(--control-md)');
    expect(Number(/--control-md:\s*(\d+)px/u.exec(css)?.[1])).toBeGreaterThanOrEqual(28);
  });

  it('resumes a session without narrating the resume, and keeps a panel that says something', () => {
    boot();

    deliver({
      type: 'conversationLoaded',
      payload: {
        threadId: 't2',
        title: 'A replayed session',
        trustMode: 'byok',
        provider: 'DeepSeek',
        messages: [
          { role: 'user', text: 'Reply with exactly: shell ok' },
          { role: 'assistant', text: 'shell ok' },
        ],
      },
    });

    const log = document.getElementById('messages') as HTMLElement;
    expect(log.textContent).toContain('shell ok');
    expect(log.textContent).not.toContain('Resumed developer session');
    expect(log.querySelector('#emptyState')).toBeNull();

    deliver({
      type: 'conversationLoaded',
      payload: { threadId: 't3', title: 'Nothing to replay', trustMode: 'byok', messages: [] },
    });

    expect(log.querySelector('#emptyState')).not.toBeNull();
    expect(log.textContent).toContain('Start a conversation');
  });

  it('shows the trust boundary in the header and permission mode in its control', () => {
    boot();

    expect(document.querySelector('#controlsSummary .controls-summary__label')?.textContent).toBe(
      'Edit and run',
    );

    deliver({
      type: 'conversationLoaded',
      payload: {
        threadId: 't1',
        title: 'A session',
        trustMode: 'local',
        messages: [],
      },
    });

    expect(document.getElementById('sessionBoundaryLabel')?.textContent).toBe('Local');
  });
});
