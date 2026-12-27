import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { idleRuntimePool } from './idleRuntimePool';
import type { ThreadSummary } from '@agiworkforce/types';
import { VscodeRemoteControl } from '../features/remote-control/remoteControlService';
import {
  initializeAgentModeConsent,
  reconcileAgentModeConsent,
} from '../features/permissions/agentModeConsent';
import {
  ChatStateManager,
  type ExtToWebviewMessage,
} from '../features/sidebar-webview/ChatStateManager';
import type { ConversationTreeProvider } from '../features/trees/conversationTreeProvider';
import type { LocalRuntimeEvent } from '../integrations/localRuntimeClient';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';

type ConfigurationListener = (event: vscode.ConfigurationChangeEvent) => void;
type SentTurn = { threadId: string; agentMode?: string; requireShellApproval?: boolean };

const settings = new Map<string, unknown>();
const configurationListeners = new Set<ConfigurationListener>();
let restoreConfiguration: () => void;
let restoreListeners: () => void;
let restoreFolder: () => void;

function changeSetting(key: string, value: unknown): void {
  settings.set(key, value);
  for (const listener of [...configurationListeners]) {
    listener({ affectsConfiguration: (section) => section === `agiWorkforce.${key}` });
  }
}

beforeEach(() => {
  settings.clear();
  configurationListeners.clear();
  vscode.workspace.isTrusted = true;
  vscode.workspace.workspaceFolders = [
    { name: 'workspace', index: 0, uri: vscode.Uri.file('/workspace') },
  ];
  const configuration = vi.mocked(vscode.workspace.getConfiguration);
  const originalConfiguration = configuration.getMockImplementation();
  configuration.mockImplementation((() => ({
    get: (key: string, fallback?: unknown) => (settings.has(key) ? settings.get(key) : fallback),
    update: async (key: string, value: unknown) => changeSetting(key, value),
    has: () => false,
    inspect: () => undefined,
  })) as never);
  restoreConfiguration = () => configuration.mockImplementation(originalConfiguration!);
  const listen = vi.mocked(vscode.workspace.onDidChangeConfiguration);
  const originalListen = listen.getMockImplementation();
  listen.mockImplementation(((listener: ConfigurationListener) => {
    configurationListeners.add(listener);
    return { dispose: () => configurationListeners.delete(listener) };
  }) as never);
  restoreListeners = () => listen.mockImplementation(originalListen!);
  const folder = vi.mocked(vscode.workspace.getWorkspaceFolder);
  const originalFolder = folder.getMockImplementation();
  folder.mockReturnValue(vscode.workspace.workspaceFolders[0]);
  restoreFolder = () => folder.mockImplementation(originalFolder!);
});

afterEach(() => {
  restoreConfiguration();
  restoreListeners();
  restoreFolder();
  vscode.workspace.workspaceFolders = undefined;
});

function thread(id: string): ThreadSummary {
  return {
    id,
    title: id,
    model: 'auto',
    cwd: '/workspace',
    provider: 'anthropic',
    trustMode: 'byok',
    createdAt: '2026-08-02T12:00:00.000Z',
    updatedAt: '2026-08-02T12:00:00.000Z',
    createdBy: 'vscode',
    status: 'idle',
  };
}

let threadSequence = 0;

const held: { on: boolean; end: Array<() => void> } = { on: false, end: [] };

beforeEach(() => {
  held.on = false;
  held.end = [];
});

function windowBesides(context: vscode.ExtensionContext): vscode.ExtensionContext {
  return Object.assign(new vscode.ExtensionContext(), {
    globalState: { ...context.globalState },
  }) as vscode.ExtensionContext;
}

function openWindow(context = new vscode.ExtensionContext()) {
  const listeners = new Set<(event: LocalRuntimeEvent) => void>();
  const turns: SentTurn[] = [];
  const runtime = {
    startThread: vi.fn(async () => thread(`thread-${++threadSequence}`)),
    resumeThread: vi.fn(async (id: string) => thread(id)),
    readThread: vi.fn(async (id: string) => ({
      thread: thread(id),
      messages: [],
      transcriptTruncated: false,
    })),
    listLocalModels: vi.fn().mockResolvedValue({ models: [] }),
    listReviewableTurnFiles: vi.fn().mockResolvedValue(new Map()),
    startTurn: vi.fn(async (params: SentTurn) => {
      turns.push(params);
      const id = `turn-${turns.length}`;
      const end = () => {
        for (const listener of [...listeners]) {
          listener({
            type: 'turn_completed',
            threadId: params.threadId,
            turnId: id,
            status: 'completed',
            response: 'done',
            inputTokens: 1,
            outputTokens: 1,
          });
        }
      };
      if (held.on) held.end.push(end);
      else setTimeout(end, 0);
      return { id };
    }),
    steerTurn: vi.fn().mockResolvedValue({ id: 'turn-1' }),
    turnMode: vi.fn(),
    interruptTurn: vi.fn().mockResolvedValue(undefined),
    onEvent: (listener: (event: LocalRuntimeEvent) => void) => {
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    },
    onNotification: () => ({ dispose: () => undefined }),
    reconnectThread: vi.fn().mockResolvedValue(null),
    offers: vi.fn().mockResolvedValue(false),
  };
  const pool = {
    ...idleRuntimePool(),
    forWorkspace: () => runtime,
  } as unknown as LocalRuntimePool;
  const tree = {
    resolveThread: async (id: string) => ({
      response: { thread: thread(id), messages: [], transcriptTruncated: false },
      runtime,
      cwd: '/workspace',
    }),
    refresh: vi.fn(),
  } as unknown as ConversationTreeProvider;
  const openChat = () => {
    const posted: ExtToWebviewMessage[] = [];
    const manager = new ChatStateManager(
      context.secrets,
      context,
      (message) => posted.push(message),
      tree,
      context.workspaceState,
      pool,
    );
    return {
      manager,
      notices: () =>
        posted.flatMap((message) =>
          message.type === 'sessionNotice' ? [message.payload.message] : [],
        ),
      drafts: () =>
        posted.flatMap((message) => (message.type === 'composerDraft' ? [message.payload] : [])),
      shown: () =>
        posted
          .flatMap((message) => (message.type === 'modeChanged' ? [message.payload] : []))
          .at(-1),
      choose: (mode: 'ask' | 'auto' | 'plan' | 'bypass', editAutomatically?: true) =>
        manager.handleMessage({
          type: 'setMode',
          payload: { mode, ...(editAutomatically ? { editAutomatically } : {}) },
        }),
      send: async () => {
        await manager.handleMessage({ type: 'sendMessage', payload: { text: 'Fix the clock' } });
        return turns.at(-1)!;
      },
    };
  };
  return { context, openChat, turns, runtime, pool, tree };
}

async function sendFromPhone(
  window: ReturnType<typeof openWindow>,
  threadId: string,
): Promise<SentTurn> {
  const remote = new VscodeRemoteControl(window.context, window.pool) as unknown as {
    _dependencies(): {
      startTurn(request: { rootId: string; threadId: string; text: string }): Promise<unknown>;
      defaultRoot(): { id: string };
    };
    dispose(): void;
  };
  const phone = remote._dependencies();
  await phone.startTurn({ rootId: phone.defaultRoot().id, threadId, text: 'and the tests' });
  remote.dispose();
  return window.turns.at(-1)!;
}

describe('the mode a chat shows is the mode its next turn runs in', () => {
  it('keeps an open chat on Ask first when another chat is set to Edit and run', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const first = window.openChat();
    const second = window.openChat();
    await first.manager.handleMessage({ type: 'ready' } as never);
    expect(first.shown()).toMatchObject({ mode: 'ask' });
    expect((await first.send()).agentMode).toBe('ask');

    await second.choose('auto');

    expect(settings.get('agent.mode')).toBe('auto');
    expect(first.shown()).toMatchObject({ mode: 'ask' });
    expect((await first.send()).agentMode).toBe('ask');
  });

  it('keeps an open chat on Ask first when another window or the settings change the mode', async () => {
    settings.set('agent.mode', 'ask');
    const chat = openWindow().openChat();
    await chat.manager.handleMessage({ type: 'ready' } as never);
    await chat.send();

    changeSetting('agent.mode', 'auto');

    expect(chat.shown()).toMatchObject({ mode: 'ask' });
    expect((await chat.send()).agentMode).toBe('ask');
  });

  it('shows the new setting at once in a chat that has no message yet', async () => {
    settings.set('agent.mode', 'auto');
    const chat = openWindow().openChat();
    await chat.manager.handleMessage({ type: 'ready' } as never);

    changeSetting('agent.mode', 'ask');

    expect(chat.shown()).toMatchObject({ mode: 'ask' });
    expect((await chat.send()).agentMode).toBe('ask');
  });

  it('runs a message in the mode shown when it was sent, though the setting changes before it starts', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const chat = window.openChat();
    await chat.manager.handleMessage({ type: 'ready' } as never);
    window.runtime.startThread.mockImplementationOnce(async () => {
      changeSetting('agent.mode', 'auto');
      return thread('thread-slow');
    });

    expect((await chat.send()).agentMode).toBe('ask');
  });

  it('shows Edit and run when Bypass ends elsewhere, and does not go back to it on its own', async () => {
    const window = openWindow();
    initializeAgentModeConsent(window.context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue({
      title: 'Turn On Bypass Permissions',
    } as never);
    const first = window.openChat();
    const second = window.openChat();
    await first.choose('bypass');
    expect(first.shown()).toMatchObject({ mode: 'bypass' });

    changeSetting('agent.mode', 'ask');
    await reconcileAgentModeConsent(window.context);
    expect(first.shown()).toMatchObject({ mode: 'auto' });

    await second.choose('bypass');
    expect(first.shown()).toMatchObject({ mode: 'auto' });
    expect((await first.send()).agentMode).toBe('auto');
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(undefined);
  });

  it('runs a message from the phone in the mode of the chat it goes to', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const { threadId } = await window.openChat().send();
    changeSetting('agent.mode', 'auto');

    expect((await sendFromPhone(window, threadId)).agentMode).toBe('ask');
  });

  it('runs a message from the phone in the mode shown by an older chat that was only opened', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const chat = window.openChat();
    await chat.manager.resumeConversation('older-chat');
    changeSetting('agent.mode', 'auto');
    expect(chat.shown()).toEqual({ mode: 'ask' });

    expect((await sendFromPhone(window, 'older-chat')).agentMode).toBe('ask');
    const besides = openWindow(windowBesides(window.context));
    expect((await sendFromPhone(besides, 'older-chat')).agentMode).toBe('ask');
  });

  it('keeps the mode of a chat first written to from the phone', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    await sendFromPhone(window, 'phone-chat');
    changeSetting('agent.mode', 'auto');
    expect((await sendFromPhone(window, 'phone-chat')).agentMode).toBe('ask');
  });

  it('shows one mode for a chat that is open twice, and lets the phone use no other', async () => {
    settings.set('agent.mode', 'auto');
    const window = openWindow();
    const side = window.openChat();
    const { threadId } = await side.send();
    const tab = window.openChat();
    await tab.manager.resumeConversation(threadId);

    await tab.choose('ask');

    expect(side.shown()).toEqual({ mode: 'ask' });
    expect((await side.send()).agentMode).toBe('ask');
    await side.choose('auto', true);
    expect(tab.shown()).toMatchObject({ editAutomatically: true });
    expect(await sendFromPhone(window, threadId)).toMatchObject({
      agentMode: 'auto',
      requireShellApproval: true,
    });
  });

  it('lets a follow-up join a running reply only when both have the mode the chat shows', async () => {
    settings.set('agent.mode', 'auto');
    const window = openWindow();
    const chat = window.openChat();
    held.on = true;
    const first = chat.send();
    await vi.waitFor(() => expect(held.end).toHaveLength(1));
    const steer = (text: string) =>
      chat.manager.handleMessage({
        type: 'sendMessage',
        payload: { text, followUpBehavior: 'steer' },
      });
    await steer('and the tests');
    expect(window.runtime.steerTurn).toHaveBeenCalledOnce();

    await chat.choose('ask');
    await steer('also delete the old file');

    expect(window.runtime.steerTurn).toHaveBeenCalledOnce();
    held.on = false;
    held.end[0]!();
    await first;
    await vi.waitFor(() => expect(window.turns).toHaveLength(2));
    expect(window.turns[1]?.agentMode).toBe('ask');
  });

  it('does not let a follow-up join when the mode gets stricter while it is prepared', async () => {
    settings.set('agent.mode', 'auto');
    const window = openWindow();
    const chat = window.openChat();
    held.on = true;
    const first = chat.send();
    await vi.waitFor(() => expect(held.end).toHaveLength(1));
    const steer = chat.manager.handleMessage({
      type: 'sendMessage',
      payload: { text: 'delete the old file', followUpBehavior: 'steer' },
    });
    await Promise.all([steer, chat.choose('auto', true)]);

    expect(window.runtime.steerTurn).not.toHaveBeenCalled();
    held.on = false;
    held.end[0]!();
    await first;
    await vi.waitFor(() => expect(window.turns[1]?.requireShellApproval).toBe(true));
  });

  it('says from when a mode counts that is changed while a reply runs', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const chat = window.openChat();
    held.on = true;
    const first = chat.send();
    await vi.waitFor(() => expect(held.end).toHaveLength(1));

    await chat.choose('auto');
    expect(chat.notices()).toEqual([
      'Edit and run counts from your next message. The running reply stays in Ask first.',
    ]);
    await chat.choose('plan');
    expect(chat.notices().at(-1)).toBe(
      'Plan counts at once for everything that comes next. Only the running reply stays in Ask first until it ends or you stop it.',
    );
    expect(chat.notices()).toHaveLength(2);

    held.on = false;
    held.end[0]!();
    await first;
    await chat.choose('ask');
    expect(chat.notices()).toHaveLength(2);
  });

  it('says so too when Bypass ends elsewhere while a reply runs in it', async () => {
    const window = openWindow();
    initializeAgentModeConsent(window.context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue({
      title: 'Turn On Bypass Permissions',
    } as never);
    const chat = window.openChat();
    await chat.choose('bypass');
    held.on = true;
    const first = chat.send();
    await vi.waitFor(() => expect(held.end).toHaveLength(1));

    changeSetting('agent.mode', 'auto');
    await reconcileAgentModeConsent(window.context);

    expect(chat.notices()).toEqual([
      expect.stringMatching(/^Edit and run counts at once .* stays in Bypass permissions/u),
    ]);
    held.end[0]!();
    await first;
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(undefined);
  });

  describe('when an earlier message is sent or branched again', () => {
    const composer = { instance: 'composer', revision: 0, attachments: 0 };

    async function openOlderChat() {
      settings.set('agent.mode', 'ask');
      const window = openWindow();
      const messages = [
        { role: 'user', text: 'First prompt', index: 0 },
        { role: 'assistant', text: 'First answer', index: 1 },
        { role: 'user', text: 'Continue here', index: 2 },
      ];
      window.runtime.offers.mockResolvedValue(true);
      window.runtime.readThread.mockImplementation((async (id: string) => ({
        thread: thread(id),
        messages,
        transcriptTruncated: false,
      })) as never);
      window.tree.resolveThread = (async (id: string) => ({
        response: { thread: thread(id), messages, transcriptTruncated: false },
        runtime: window.runtime,
        cwd: '/workspace',
      })) as never;
      Object.assign(window.runtime, {
        forkThread: vi.fn(async () => thread('branch')),
        rewindThread: vi.fn(async () => ({ conversationRestored: true })),
      });
      const chat = window.openChat();
      await chat.manager.resumeConversation('older-chat');
      await chat.manager.handleMessage({ type: 'composerState', payload: composer });
      changeSetting('agent.mode', 'auto');
      expect(chat.shown()).toEqual({ mode: 'ask' });
      return chat;
    }

    it('resends in the mode the chat shows', async () => {
      const chat = await openOlderChat();
      vi.mocked(vscode.window.showWarningMessage).mockImplementationOnce(
        (async (_title: string, _options: unknown, answer: string) => answer) as never,
      );

      await chat.manager.handleMessage({
        type: 'messageAction',
        payload: { action: 'resend', text: 'Continue here', occurrence: 0, composer },
      });

      expect(chat.drafts().at(-1)).toMatchObject({ text: 'Continue here', submit: true });
      expect(chat.shown()).toEqual({ mode: 'ask' });
      expect((await chat.send()).agentMode).toBe('ask');
    });

    it.each([
      { action: 'branchAnswer', text: 'First answer' },
      { action: 'branch', text: 'Continue here' },
      { action: 'branch', text: 'First prompt' },
    ] as const)('gives the branch from "$text" the mode the chat shows', async (action) => {
      const chat = await openOlderChat();
      await chat.manager.handleMessage({
        type: 'messageAction',
        payload: { ...action, occurrence: 0, composer },
      });
      expect(chat.shown()).toEqual({ mode: 'ask' });
      expect((await chat.send()).agentMode).toBe('ask');
    });
  });
});

describe('each chat has its own mode', () => {
  it('gives the next chat its own mode after an Edit automatically chat was open', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const chat = window.openChat();
    await chat.choose('auto', true);
    const { threadId, requireShellApproval } = await chat.send();
    expect(requireShellApproval).toBe(true);
    settings.set('agent.mode', 'ask');

    const later = openWindow(window.context).openChat();
    await later.manager.resumeConversation(threadId);
    expect(later.shown()).toMatchObject({ mode: 'auto', editAutomatically: true });

    await later.manager.resumeConversation('another-chat');
    expect(later.shown()).toEqual({ mode: 'ask' });
    expect((await later.send()).agentMode).toBe('ask');

    await later.manager.resumeConversation(threadId);
    await later.manager.handleMessage({ type: 'newChat' });
    expect(later.shown()).toEqual({ mode: 'ask' });
    const started = await later.send();
    expect(started.agentMode).toBe('ask');
    expect(started.requireShellApproval).toBeUndefined();
  });

  it('still knows a chat that an earlier version left in Edit automatically', async () => {
    settings.set('agent.mode', 'auto');
    const window = openWindow();
    await window.context.workspaceState.update('agiWorkforce.editAutomaticallyThreads', ['old']);
    const chat = window.openChat();
    await chat.manager.resumeConversation('old');
    expect(chat.shown()).toEqual({ mode: 'auto', editAutomatically: true });
    await chat.choose('ask');
    const later = openWindow(window.context).openChat();
    await later.manager.resumeConversation('old');
    expect(later.shown()).toEqual({ mode: 'ask' });
  });

  it('does not let new chats run commands because one chat may edit automatically', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const chat = window.openChat();

    await chat.choose('auto', true);

    expect(chat.shown()).toMatchObject({ mode: 'auto', editAutomatically: true });
    expect((await window.openChat().send()).agentMode).toBe('ask');
  });

  it('opens a chat again in the mode it was left in', async () => {
    settings.set('agent.mode', 'ask');
    const window = openWindow();
    const { threadId } = await window.openChat().send();
    changeSetting('agent.mode', 'auto');

    const later = openWindow(window.context).openChat();
    await later.manager.resumeConversation(threadId);

    expect(later.shown()).toEqual({ mode: 'ask' });
    expect((await later.send()).agentMode).toBe('ask');
  });
});
