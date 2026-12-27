import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { Config } from '../platform/config';
import { normalizeConfiguredModelId } from '../features/model-picker/modelConstants';
import {
  ChatStateManager,
  type ExtToWebviewMessage,
} from '../features/sidebar-webview/ChatStateManager';
import {
  getNonce,
  getWebviewContent,
  webviewResourceRoots,
} from '../features/sidebar-webview/webviewContent';
import { alertSessionActivity } from '../features/sidebar-webview/sessionActivityAlert';
import { focusedChat, setChatFocus } from '../features/sidebar-webview/chatFocus';
import {
  describeRejectedWebviewMessage,
  parseBoundWebviewMessage,
} from '../protocol/webviewMessages';
import { type ConversationTreeProvider } from '../features/trees';
import { type LocalRuntimePool } from '../integrations/localRuntimePool';
import { resolveTierSync } from '../integrations/tierResolver';
import { type DiffDecorationProvider } from './diffDecorationProvider';

// Editor chats carried the web app's name before VSCODE-EDITOR-TAB-NAME-01; a tab VS Code saved
// under that name still restores, renamed, with the conversation it showed.
const LEGACY_PANEL_NAME = PRODUCT_NAMES.chat;
const PANEL_TITLE_PATTERN = new RegExp(
  `^(?:${[PRODUCT_NAMES.code, LEGACY_PANEL_NAME].map(escapeForPattern).join('|')})(?: (\\d+))?$`,
  'u',
);
const OPEN_THREAD_KEY_PREFIX = 'agiWorkforce.openThread.';

function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function panelNumberFromTitle(title: string): number {
  const match = PANEL_TITLE_PATTERN.exec(title.trim());
  if (match === null) return 0;
  return match[1] === undefined ? 1 : Number(match[1]);
}

export function panelTitle(panelNumber: number): string {
  return panelNumber === 1 ? PRODUCT_NAMES.code : `${PRODUCT_NAMES.code} ${panelNumber}`;
}

/** The key a tab's open conversation is remembered under, the same for its old and new title. */
export function panelRestoreKey(title: string): string {
  const panelNumber = panelNumberFromTitle(title);
  return `panel:${panelNumber === 0 ? title : panelTitle(panelNumber)}`;
}

/** Moves the conversation a tab saved under its old title to the key its new title uses. */
export function migrateLegacyRestoreKey(state: vscode.Memento, title: string): void {
  const legacy = `${OPEN_THREAD_KEY_PREFIX}panel:${title}`;
  const current = `${OPEN_THREAD_KEY_PREFIX}${panelRestoreKey(title)}`;
  if (legacy === current) return;
  const saved = state.get<string>(legacy);
  if (saved === undefined) return;
  if (state.get<string>(current) === undefined) void state.update(current, saved);
  void state.update(legacy, undefined);
}

export class ChatEditorPanel {
  public static readonly viewType = 'agi-workforce.chatPanel';
  private static readonly instances = new Set<ChatEditorPanel>();
  private static mostRecent: ChatEditorPanel | undefined;
  private static nextPanelNumber = 1;
  private static nextOriginNumber = 1;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly stateManager: ChatStateManager;
  private readonly origin = `chatPanel-${ChatEditorPanel.nextOriginNumber++}`;

  static activePanel(): ChatEditorPanel | undefined {
    for (const instance of ChatEditorPanel.instances) {
      if (instance.panel.active) return instance;
    }
    return undefined;
  }

  static __resetForTests(): void {
    ChatEditorPanel.instances.clear();
    ChatEditorPanel.mostRecent = undefined;
    ChatEditorPanel.nextPanelNumber = 1;
    ChatEditorPanel.nextOriginNumber = 1;
  }

  static createNew(
    extensionUri: vscode.Uri,
    secrets: vscode.SecretStorage,
    context: vscode.ExtensionContext,
    localRuntimes: LocalRuntimePool,
    conversationTreeProvider: ConversationTreeProvider,
    diffDecorationProvider: DiffDecorationProvider,
  ): ChatEditorPanel {
    const lockGroup = Config.lockChatEditorGroups();
    const column = lockGroup
      ? ChatEditorPanel.chatGroupColumn()
      : (vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One);
    const panelNumber = ChatEditorPanel.nextPanelNumber++;
    const title = panelTitle(panelNumber);
    const panel = vscode.window.createWebviewPanel(ChatEditorPanel.viewType, title, column, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: webviewResourceRoots(extensionUri),
    });
    const instance = new ChatEditorPanel(
      panel,
      extensionUri,
      secrets,
      context,
      localRuntimes,
      conversationTreeProvider,
      diffDecorationProvider,
      { title, restore: false },
    );
    ChatEditorPanel.instances.add(instance);
    ChatEditorPanel.mostRecent = instance;
    if (lockGroup) instance.lockChatGroupWhenReady();
    return instance;
  }

  private static isChatTab(tab: vscode.Tab): boolean {
    return (
      tab.input instanceof vscode.TabInputWebview &&
      (tab.input.viewType === ChatEditorPanel.viewType ||
        tab.input.viewType === `mainThreadWebview-${ChatEditorPanel.viewType}`)
    );
  }

  private static chatGroupColumn(): vscode.ViewColumn {
    const { activeTabGroup, all } = vscode.window.tabGroups;
    if (activeTabGroup.tabs.every(ChatEditorPanel.isChatTab)) return activeTabGroup.viewColumn;
    const dedicated = all.find((group) => group.tabs.every(ChatEditorPanel.isChatTab));
    if (dedicated !== undefined) return dedicated.viewColumn;
    const lastColumn = Math.max(...all.map((group) => group.viewColumn));
    return lastColumn < vscode.ViewColumn.Nine ? lastColumn + 1 : vscode.ViewColumn.Beside;
  }

  private lockChatGroupWhenReady(): void {
    let finished = false;
    const lockWhenActive = (): void => {
      if (finished || !Config.lockChatEditorGroups() || !this.panel.active) return;
      const group = vscode.window.tabGroups.activeTabGroup;
      if (
        group.viewColumn !== this.panel.viewColumn ||
        group.activeTab?.label !== this.panel.title ||
        !group.tabs.every(ChatEditorPanel.isChatTab)
      )
        return;
      finished = true;
      listeners.forEach((listener) => listener.dispose());
      void Promise.resolve(
        vscode.commands.executeCommand('workbench.action.lockEditorGroup'),
      ).catch(() => undefined);
    };
    const listeners = [
      this.panel.onDidChangeViewState(lockWhenActive),
      vscode.window.tabGroups.onDidChangeTabs(lockWhenActive),
      vscode.window.tabGroups.onDidChangeTabGroups(lockWhenActive),
    ];
    this.disposables.push(...listeners);
    lockWhenActive();
  }

  static registerSerializer(
    extensionUri: vscode.Uri,
    secrets: vscode.SecretStorage,
    context: vscode.ExtensionContext,
    localRuntimes: LocalRuntimePool,
    conversationTreeProvider: ConversationTreeProvider,
    diffDecorationProvider: DiffDecorationProvider,
    onRestored?: () => void,
  ): vscode.Disposable {
    return vscode.window.registerWebviewPanelSerializer(ChatEditorPanel.viewType, {
      deserializeWebviewPanel: (panel: vscode.WebviewPanel): Promise<void> => {
        onRestored?.();
        const restored = new ChatEditorPanel(
          panel,
          extensionUri,
          secrets,
          context,
          localRuntimes,
          conversationTreeProvider,
          diffDecorationProvider,
          { title: panel.title, restore: true },
        );
        ChatEditorPanel.instances.add(restored);
        ChatEditorPanel.mostRecent = restored;
        ChatEditorPanel.nextPanelNumber = Math.max(
          ChatEditorPanel.nextPanelNumber,
          panelNumberFromTitle(panel.title) + 1,
        );
        return Promise.resolve();
      },
    });
  }

  static revealMostRecentOrCreate(
    extensionUri: vscode.Uri,
    secrets: vscode.SecretStorage,
    context: vscode.ExtensionContext,
    localRuntimes: LocalRuntimePool,
    conversationTreeProvider: ConversationTreeProvider,
    diffDecorationProvider: DiffDecorationProvider,
  ): ChatEditorPanel {
    if (ChatEditorPanel.mostRecent !== undefined) {
      ChatEditorPanel.mostRecent.panel.reveal();
      return ChatEditorPanel.mostRecent;
    }
    return ChatEditorPanel.createNew(
      extensionUri,
      secrets,
      context,
      localRuntimes,
      conversationTreeProvider,
      diffDecorationProvider,
    );
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    secrets: vscode.SecretStorage,
    context: vscode.ExtensionContext,
    localRuntimes: LocalRuntimePool,
    conversationTreeProvider: ConversationTreeProvider,
    diffDecorationProvider: DiffDecorationProvider,
    opened: { title: string; restore: boolean },
  ) {
    this.stateManager = new ChatStateManager(
      secrets,
      context,
      (message: ExtToWebviewMessage) => {
        alertSessionActivity(message, {
          reveal: () => this.panel.reveal(),
          hasKeyboard: () => focusedChat() === this,
          respond: (requestId, decision) =>
            void this.stateManager.handleMessage({
              type: 'respondToApproval',
              payload: { requestId, decision },
            }),
        });
        void this.panel.webview.postMessage(message);
      },
      conversationTreeProvider,
      context.workspaceState,
      localRuntimes,
      diffDecorationProvider,
    );
    if (opened.restore) {
      migrateLegacyRestoreKey(context.workspaceState, opened.title);
      const panelNumber = panelNumberFromTitle(opened.title);
      if (panelNumber > 0) panel.title = panelTitle(panelNumber);
    }
    this.stateManager.bindRestoreKey(panelRestoreKey(opened.title), opened.restore);
    const model = normalizeConfiguredModelId(Config.model());
    this.panel.webview.html = getWebviewContent(
      this.panel.webview,
      extensionUri,
      getNonce(),
      this.stateManager.sessionAgentMode(),
      Config.agentEffort(),
      this.stateManager.modelSupportsEffort(model),
      this.stateManager.meterCollapsed,
      resolveTierSync(context),
      false,
      Config.composerFollowUpBehavior(),
      { origin: this.origin, epoch: this.stateManager.conversationEpoch() },
    );
    // After the document: setting options re-renders whatever html the panel holds, and the
    // empty one a panel starts with has no Content-Security-Policy.
    this.panel.webview.options = {
      enableScripts: true,
      localResourceRoots: webviewResourceRoots(extensionUri),
    };
    this.disposables.push(
      this.panel.webview.onDidReceiveMessage(async (message) => {
        const binding = { origin: this.origin, epoch: this.stateManager.conversationEpoch() };
        const parsed = parseBoundWebviewMessage(message, binding);
        if (parsed === undefined) {
          const rejected = describeRejectedWebviewMessage(message, binding);
          console.warn(
            `[${PRODUCT_NAMES.code}] dropping an editor-chat webview message that is malformed or belongs to a replaced conversation`,
            { type: rejected.type, reason: rejected.reason },
          );
          if (rejected.reason === 'schema' && rejected.type === 'sendMessage') {
            this.stateManager.rejectUnreadableSend(rejected.clientMessageId);
          }
          return;
        }
        if (parsed.type === 'viewFocused' || parsed.type === 'viewBlurred') {
          setChatFocus(this, parsed.type === 'viewFocused');
        }
        await this.stateManager.handleMessage(
          parsed as unknown as Parameters<ChatStateManager['handleMessage']>[0],
        );
      }),
      this.panel.onDidChangeViewState((event) => {
        if (event.webviewPanel.active) ChatEditorPanel.mostRecent = this;
        this.stateManager.setEditorContextTracking(event.webviewPanel.visible);
        if (event.webviewPanel.visible) {
          this.stateManager.recheckAccountStanding();
          void this.stateManager.syncStoredTranscript();
          void this.stateManager.pushEditorContext();
        }
      }),
    );
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
  }

  compactConversation(): Promise<void> {
    return this.stateManager.compactConversation();
  }

  showSessionStatus(): Promise<void> {
    return this.stateManager.showSessionStatus();
  }

  exportConversation(): Promise<void> {
    return this.stateManager.exportConversation();
  }

  sessionAgentMode(): ReturnType<ChatStateManager['sessionAgentMode']> {
    return this.stateManager.sessionAgentMode();
  }

  editsAutomatically(): boolean {
    return this.stateManager.editsAutomatically();
  }

  chooseAgentMode(
    mode: 'ask' | 'auto' | 'plan' | 'bypass',
    editAutomatically: boolean,
  ): Promise<void> {
    return this.stateManager.chooseAgentMode(mode, editAutomatically);
  }

  startNewConversation(): Promise<boolean> {
    return this.stateManager.startNewConversation();
  }

  resumeConversation(threadId: string): Promise<boolean> {
    this.panel.reveal();
    return this.stateManager.resumeConversation(threadId);
  }

  checkpointsAvailable(): Promise<boolean> {
    return this.stateManager.checkpointsAvailable();
  }

  showCheckpoints(): Promise<void> {
    return this.stateManager.showCheckpoints();
  }

  private dispose(): void {
    setChatFocus(this, false);
    ChatEditorPanel.instances.delete(this);
    if (ChatEditorPanel.instances.size === 0) {
      ChatEditorPanel.mostRecent = undefined;
      ChatEditorPanel.nextPanelNumber = 1;
    } else if (ChatEditorPanel.mostRecent === this) {
      ChatEditorPanel.mostRecent = Array.from(ChatEditorPanel.instances).at(-1);
    }
    this.stateManager.cancelInFlight();
    this.stateManager.dispose();
    for (const disposable of this.disposables) disposable.dispose();
    this.disposables.length = 0;
  }

  static pushFollowUpBehavior(): void {
    for (const instance of ChatEditorPanel.instances) {
      instance.stateManager.pushFollowUpBehavior();
    }
  }

  static protectsThreadFromArchive(id: string): boolean {
    return [...ChatEditorPanel.instances].some((panel) =>
      panel.stateManager.protectsThreadFromArchive(id),
    );
  }

  static refreshRuntimeStatus(): void {
    for (const instance of ChatEditorPanel.instances) {
      void instance.stateManager.refreshRuntimeStatus();
    }
  }

  static refreshAccountPresentation(): void {
    for (const instance of ChatEditorPanel.instances) {
      void instance.stateManager.refreshAccountPresentation();
    }
  }
}
