import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { activate } from '../extension';
import { __resetSubsystemHealthForTests } from '../core/subsystemHealth';
import {
  ChatEditorPanel,
  migrateLegacyRestoreKey,
  panelRestoreKey,
} from '../providers/chatEditorPanel';
import { DiffDecorationProvider } from '../providers/diffDecorationProvider';
import { Config } from '../platform/config';

function makeMockContext(): vscode.ExtensionContext {
  return {
    subscriptions: [],
    secrets: {
      get: vi.fn().mockResolvedValue(undefined),
      store: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      onDidChange: vi.fn(),
    },
    extensionUri: vscode.Uri.file('/mock/extension'),
    extensionPath: '/mock/extension',
    globalState: {
      get: vi.fn((_key: string, fallback?: unknown) => fallback),
      update: vi.fn().mockResolvedValue(undefined),
      keys: vi.fn().mockReturnValue([]),
      setKeysForSync: vi.fn(),
    },
    workspaceState: {
      get: vi.fn((_key: string, fallback?: unknown) => fallback),
      update: vi.fn().mockResolvedValue(undefined),
      keys: vi.fn().mockReturnValue([]),
    },
    asAbsolutePath: vi.fn((p: string) => `/mock/extension/${p}`),
    storagePath: '/mock/storage',
    storageUri: vscode.Uri.file('/mock/storage'),
    globalStoragePath: '/mock/global-storage',
    globalStorageUri: vscode.Uri.file('/mock/global-storage'),
    logPath: '/mock/log',
    logUri: vscode.Uri.file('/mock/log'),
    extensionMode: 1,
    environmentVariableCollection: {} as never,
    extension: { packageJSON: { version: '0.3.0' } } as never,
    languageModelAccessInformation: {} as never,
  } as unknown as vscode.ExtensionContext;
}

describe('agi-workforce.openChatInEditor', () => {
  interface PanelHarness {
    panel: vscode.WebviewPanel;
    reveal: ReturnType<typeof vi.fn>;
    postMessage: ReturnType<typeof vi.fn>;
    receiveMessage?: (message: unknown) => Promise<void>;
    dispose?: () => void;
    changeViewState?: (active: boolean) => void;
  }

  let handlers: Map<string, (...args: unknown[]) => unknown>;
  let panelCreations: Array<{ viewType: string; title: string }>;
  let panels: PanelHarness[];

  /** What the webview stamps on every message it posts back. */
  function bindingOf(harness: PanelHarness): { origin: string; epoch: number } {
    const html = harness.panel.webview.html;
    const found = /const sessionBinding = \{ origin: '([^']+)', epoch: (\d+) \}/u.exec(html);
    if (found === null) throw new Error('the panel webview carries no session binding');
    return { origin: found[1]!, epoch: Number(found[2]) };
  }

  async function post(harness: PanelHarness, message: object): Promise<void> {
    await harness.receiveMessage?.({ ...message, ...bindingOf(harness) });
  }

  let originalRegister: typeof vscode.commands.registerCommand;
  let originalCreatePanel: typeof vscode.window.createWebviewPanel;

  beforeEach(() => {
    handlers = new Map();
    panelCreations = [];
    panels = [];

    originalRegister = vscode.commands.registerCommand;
    originalCreatePanel = vscode.window.createWebviewPanel;

    (
      vscode.commands as { registerCommand: typeof vscode.commands.registerCommand }
    ).registerCommand = vi.fn((id: string, handler: (...args: unknown[]) => unknown) => {
      handlers.set(id, handler);
      return { dispose: () => undefined } as vscode.Disposable;
    });

    (
      vscode.window as { createWebviewPanel: typeof vscode.window.createWebviewPanel }
    ).createWebviewPanel = vi.fn((viewType: string, title: string) => {
      panelCreations.push({ viewType, title });
      const harness: PanelHarness = {
        panel: undefined as unknown as vscode.WebviewPanel,
        reveal: vi.fn(),
        postMessage: vi.fn().mockResolvedValue(true),
      };
      const panel = {
        active: true,
        title,
        webview: {
          options: {},
          html: '',
          postMessage: harness.postMessage,
          onDidReceiveMessage: vi.fn((handler: (message: unknown) => Promise<void>) => {
            harness.receiveMessage = handler;
            return { dispose: () => undefined };
          }),
          cspSource: 'vscode-resource:',
          asWebviewUri: vi.fn((uri: vscode.Uri) => uri),
        },
        reveal: harness.reveal,
        onDidChangeViewState: vi.fn(
          (handler: (event: vscode.WebviewPanelOnDidChangeViewStateEvent) => void) => {
            harness.changeViewState = (active: boolean) => {
              panel.active = active;
              handler({ webviewPanel: panel } as vscode.WebviewPanelOnDidChangeViewStateEvent);
            };
            return { dispose: () => undefined };
          },
        ),
        onDidDispose: vi.fn((handler: () => void) => {
          harness.dispose = handler;
          return { dispose: () => undefined };
        }),
        dispose: vi.fn(),
        viewColumn: vscode.ViewColumn.One,
      } as unknown as vscode.WebviewPanel & { active: boolean };
      harness.panel = panel;
      panels.push(harness);
      return panel;
    });

    activate(makeMockContext());
  });

  afterEach(() => {
    (
      vscode.commands as { registerCommand: typeof vscode.commands.registerCommand }
    ).registerCommand = originalRegister;
    (
      vscode.window as { createWebviewPanel: typeof vscode.window.createWebviewPanel }
    ).createWebviewPanel = originalCreatePanel;
    vi.restoreAllMocks();
    __resetSubsystemHealthForTests();
    ChatEditorPanel.__resetForTests();
  });

  it('registers agi-workforce.openChatInEditor command', () => {
    expect(handlers.has('agi-workforce.openChatInEditor')).toBe(true);
  });

  it('creates a WebviewPanel with the correct viewType and title on first call', () => {
    const handler = handlers.get('agi-workforce.openChatInEditor')!;
    handler();

    const chatPanels = panelCreations.filter((p) => p.viewType === 'agi-workforce.chatPanel');
    expect(chatPanels).toHaveLength(1);
    expect(chatPanels[0]!.title).toBe('AGI Code');
  });

  it('creates independent, distinguishable tabs on repeated calls', () => {
    const handler = handlers.get('agi-workforce.openChatInEditor')!;
    handler();
    handler();

    expect(panels).toHaveLength(2);
    expect(panelCreations.filter((panel) => panel.viewType === ChatEditorPanel.viewType)).toEqual([
      { viewType: ChatEditorPanel.viewType, title: 'AGI Code' },
      { viewType: ChatEditorPanel.viewType, title: 'AGI Code 2' },
    ]);
    expect(panels[0]!.reveal).not.toHaveBeenCalled();
    expect(panels[1]!.reveal).not.toHaveBeenCalled();
  });

  it('opens the real agent-mode chooser without changing editor focus', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    const chooseMode = handlers.get('agi-workforce.agentMode')!;
    open();
    open();
    panels[0]!.changeViewState?.(true);
    vi.mocked(vscode.commands.executeCommand).mockClear();

    await chooseMode();

    expect(vscode.commands.executeCommand).toHaveBeenCalledOnce();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.setAgentMode');
    expect(panels[0]!.reveal).not.toHaveBeenCalled();
    expect(panels[1]!.reveal).not.toHaveBeenCalled();
  });

  it('offers Edit automatically in the palette and applies it to the focused editor chat', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    const setMode = handlers.get('agi-workforce.setAgentMode')!;
    open();
    panels[0]!.changeViewState?.(true);
    let offered: string[] = [];
    vi.mocked(vscode.window.showQuickPick).mockImplementationOnce((async (items: unknown) => {
      const list = (await items) as Array<vscode.QuickPickItem>;
      offered = list.map((item) => item.label);
      return list.find((item) => item.label.includes('Edit automatically'));
    }) as never);
    panels[0]!.postMessage.mockClear();

    await setMode();

    expect(offered).toHaveLength(5);
    expect(offered.some((label) => label.includes('Edit automatically'))).toBe(true);
    expect(panels[0]!.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'modeChanged',
        payload: expect.objectContaining({ mode: 'auto', editAutomatically: true }),
      }),
    );
  });

  it('runs session status on the focused editor chat, not the sidebar (VSCODE-COMMAND-PALETTE-SESSION-TARGET-01)', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    panels[0]!.changeViewState?.(true);
    const status = vi
      .spyOn(ChatEditorPanel.prototype, 'showSessionStatus')
      .mockResolvedValue(undefined);

    await handlers.get('agi-workforce.showSessionStatus')!();

    expect(status).toHaveBeenCalledOnce();
    status.mockRestore();
  });

  it('cycles the focused chat to Bypass through the chat itself, where consent is asked', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    panels[0]!.changeViewState?.(true);
    const mode = vi.spyOn(Config, 'agentMode').mockReturnValue('plan');
    const choose = vi
      .spyOn(ChatEditorPanel.prototype, 'chooseAgentMode')
      .mockResolvedValue(undefined);

    await handlers.get('agi-workforce.cycleAgentMode')!();

    expect(choose).toHaveBeenCalledWith('bypass', false);
    choose.mockRestore();
    mode.mockRestore();
  });

  it('keeps the agent-mode chooser available after an editor chat is disposed', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    const chooseMode = handlers.get('agi-workforce.agentMode')!;
    open();
    open();
    panels[1]!.dispose?.();
    vi.mocked(vscode.commands.executeCommand).mockClear();

    await chooseMode();

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith('agi-workforce.setAgentMode');
    expect(panels[0]!.reveal).not.toHaveBeenCalled();
    expect(panels[1]!.reveal).not.toHaveBeenCalled();
  });

  it('restarts tab numbering after every editor chat is closed', () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    open();
    panels[0]!.dispose?.();
    panels[1]!.dispose?.();

    open();

    expect(panelCreations.at(-1)).toEqual({
      viewType: ChatEditorPanel.viewType,
      title: 'AGI Code',
    });
  });

  it('keeps conversation events isolated to the originating tab', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    open();

    await post(panels[0]!, { type: 'newChat' });

    expect(panels[0]!.postMessage).toHaveBeenCalledWith({ type: 'conversationCleared' });
    expect(panels[1]!.postMessage).not.toHaveBeenCalledWith({ type: 'conversationCleared' });
  });

  it('starts a new chat in the editor tab that has focus, not in the sidebar', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    open();
    const focusContext = () =>
      vi
        .mocked(vscode.commands.executeCommand)
        .mock.calls.filter(
          ([command, key]) => command === 'setContext' && key === 'agi-workforce.chatFocused',
        )
        .map(([, , value]) => value)
        .at(-1);

    await post(panels[1]!, { type: 'viewFocused' });
    expect(focusContext()).toBe(true);
    await post(panels[1]!, { type: 'viewBlurred' });
    expect(focusContext()).toBe(false);

    await post(panels[1]!, { type: 'viewFocused' });
    await handlers.get('agi-workforce.newConversation')!();

    expect(panels[1]!.postMessage).toHaveBeenCalledWith({ type: 'conversationCleared' });
    expect(panels[0]!.postMessage).not.toHaveBeenCalledWith({ type: 'conversationCleared' });
  });

  it('drops a message the webview wrote against a conversation that has been replaced', async () => {
    handlers.get('agi-workforce.openChatInEditor')!();
    const stale = bindingOf(panels[0]!);

    await post(panels[0]!, { type: 'newChat' });
    panels[0]!.postMessage.mockClear();
    await panels[0]!.receiveMessage?.({ type: 'newChat', ...stale });

    expect(panels[0]!.postMessage).not.toHaveBeenCalledWith({ type: 'conversationCleared' });
  });

  it('drops a message stamped by another chat tab', async () => {
    const open = handlers.get('agi-workforce.openChatInEditor')!;
    open();
    open();
    const other = bindingOf(panels[1]!);

    panels[0]!.postMessage.mockClear();
    await panels[0]!.receiveMessage?.({ type: 'newChat', ...other });

    expect(panels[0]!.postMessage).not.toHaveBeenCalledWith({ type: 'conversationCleared' });
  });

  it('tells the chat a message it cannot accept was not sent, instead of leaving it sending', async () => {
    handlers.get('agi-workforce.openChatInEditor')!();
    panels[0]!.postMessage.mockClear();

    await post(panels[0]!, {
      type: 'sendMessage',
      payload: { text: 'x'.repeat(100_001), clientMessageId: 'msg-too-long' },
    });

    expect(panels[0]!.postMessage).toHaveBeenCalledWith({
      type: 'error',
      payload: expect.objectContaining({
        headline: expect.stringContaining('This message could not be sent'),
      }),
    });
  });

  it('logs the kind of a dropped message, never what the user wrote', async () => {
    handlers.get('agi-workforce.openChatInEditor')!();
    const stale = bindingOf(panels[0]!);
    await post(panels[0]!, { type: 'newChat' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await panels[0]!.receiveMessage?.({
      type: 'sendMessage',
      payload: { text: 'PRIVATE_PROMPT_TEXT' },
      ...stale,
    });

    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE_PROMPT_TEXT');
    expect(JSON.stringify(warn.mock.calls)).toContain('sendMessage');
  });

  it('lets chat webviews read only the codicon and render script folders', () => {
    handlers.get('agi-workforce.openChatInEditor')!();
    const [, provider] = vi
      .mocked(vscode.window.registerWebviewViewProvider)
      .mock.calls.find(([id]) => id === 'agi-workforce.sidebar')!;
    const view = {
      webview: {
        options: {} as vscode.WebviewOptions,
        html: '',
        cspSource: 'vscode-resource:',
        asWebviewUri: (uri: vscode.Uri) => uri,
        postMessage: vi.fn().mockResolvedValue(true),
        onDidReceiveMessage: vi.fn(() => new vscode.Disposable(() => undefined)),
      },
      onDidChangeVisibility: vi.fn(() => new vscode.Disposable(() => undefined)),
      onDidDispose: vi.fn(() => new vscode.Disposable(() => undefined)),
      visible: true,
      show: vi.fn(),
    };
    provider.resolveWebviewView(
      view as unknown as vscode.WebviewView,
      {} as vscode.WebviewViewResolveContext,
      {} as vscode.CancellationToken,
    );
    const roots = (options: vscode.WebviewOptions | undefined): string[] | undefined =>
      options?.localResourceRoots?.map((uri) => uri.fsPath);
    const allowed = [
      '/mock/extension/out/codicons',
      '/mock/extension/out/webview',
      '/mock/extension/media',
    ];

    expect(roots(vi.mocked(vscode.window.createWebviewPanel).mock.calls.at(-1)?.[3])).toEqual(
      allowed,
    );
    expect(roots(panels[0]!.panel.webview.options)).toEqual(allowed);
    expect(roots(view.webview.options)).toEqual(allowed);
  });

  it('does not interfere with sidebar webview registration', () => {
    expect(handlers.has('agi-workforce.openChatInEditor')).toBe(true);
    expect(handlers.has('agi-workforce.chat')).toBe(true);
  });

  it('routes Apply from the editor panel through the live diff provider', async () => {
    const showDiff = vi.spyOn(DiffDecorationProvider.prototype, 'showDiff').mockReturnValue({
      id: 'diff-editor-1',
    } as ReturnType<DiffDecorationProvider['showDiff']>);
    const selection = new vscode.Selection(0, 0, 0, 1);
    vscode.window.activeTextEditor = {
      selection,
      document: {
        uri: vscode.Uri.file('/mock/workspace/src/app.ts'),
        languageId: 'typescript',
        isUntitled: false,
        getText: vi.fn().mockReturnValue('x'),
      },
    } as unknown as vscode.TextEditor;

    handlers.get('agi-workforce.openChatInEditor')!();
    expect(panels[0]!.receiveMessage).toBeDefined();
    await post(panels[0]!, {
      type: 'proposeDiff',
      payload: { code: 'const x = 1;', language: 'typescript' },
    });

    expect(showDiff).toHaveBeenCalledOnce();
    expect(panels[0]!.postMessage).toHaveBeenCalledWith({
      type: 'diffProposed',
      payload: { sessionId: 'diff-editor-1', filePath: 'src/app.ts' },
    });
  });
});

// VSCODE-EDITOR-TAB-NAME-01: tabs are named for AGI Code, and one VS Code saved under the old
// "AGI Chat" title restores with the conversation it showed.
describe('editor chat tab names', () => {
  function memento(
    initial: Record<string, string>,
  ): vscode.Memento & { data: Map<string, unknown> } {
    const data = new Map<string, unknown>(Object.entries(initial));
    return {
      data,
      keys: () => [...data.keys()],
      get: ((key: string, fallback?: unknown) =>
        data.has(key) ? data.get(key) : fallback) as vscode.Memento['get'],
      update: (key: string, value: unknown) => {
        if (value === undefined) data.delete(key);
        else data.set(key, value);
        return Promise.resolve();
      },
    };
  }

  it('keys a tab the same under its old and new title', () => {
    expect(panelRestoreKey('AGI Chat 2')).toBe('panel:AGI Code 2');
    expect(panelRestoreKey('AGI Code 2')).toBe('panel:AGI Code 2');
    expect(panelRestoreKey('AGI Chat')).toBe('panel:AGI Code');
    expect(panelRestoreKey('Something else')).toBe('panel:Something else');
  });

  it('moves the conversation an "AGI Chat 2" tab saved to the key its new title uses', () => {
    const state = memento({ 'agiWorkforce.openThread.panel:AGI Chat 2': 'thread-42' });
    migrateLegacyRestoreKey(state, 'AGI Chat 2');
    expect(state.data.get('agiWorkforce.openThread.panel:AGI Code 2')).toBe('thread-42');
    expect(state.data.has('agiWorkforce.openThread.panel:AGI Chat 2')).toBe(false);
  });

  it('leaves a tab already under the new title, and a newer saved conversation, alone', () => {
    const state = memento({
      'agiWorkforce.openThread.panel:AGI Chat 3': 'old-thread',
      'agiWorkforce.openThread.panel:AGI Code 3': 'new-thread',
    });
    migrateLegacyRestoreKey(state, 'AGI Code 3');
    expect(state.data.get('agiWorkforce.openThread.panel:AGI Code 3')).toBe('new-thread');
    migrateLegacyRestoreKey(state, 'AGI Chat 3');
    expect(state.data.get('agiWorkforce.openThread.panel:AGI Code 3')).toBe('new-thread');
    expect(state.data.has('agiWorkforce.openThread.panel:AGI Chat 3')).toBe(false);
  });
});
