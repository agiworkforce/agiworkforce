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
import { setChatFocus } from '../features/sidebar-webview/chatFocus';
import {
  describeRejectedWebviewMessage,
  parseBoundWebviewMessage,
} from '../protocol/webviewMessages';
import { type ConversationTreeProvider } from '../features/trees';
import { type LocalRuntimePool } from '../integrations/localRuntimePool';
import { resolveTierSync } from '../integrations/tierResolver';
import { type DiffDecorationProvider } from './diffDecorationProvider';

const PANEL_TITLE_PATTERN = new RegExp(`^${PRODUCT_NAMES.chat}(?: (\\d+))?$`, 'u');

function panelNumberFromTitle(title: string): number {
  const match = PANEL_TITLE_PATTERN.exec(title.trim());
  if (match === null) return 0;
  return match[1] === undefined ? 1 : Number(match[1]);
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
    const title = panelNumber === 1 ? PRODUCT_NAMES.chat : `${PRODUCT_NAMES.chat} ${panelNumber}`;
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
      false,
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
          true,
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
    restore: boolean,
  ) {
    this.stateManager = new ChatStateManager(
      secrets,
      context,
      (message: ExtToWebviewMessage) => {
        alertSessionActivity(message, {
          reveal: () => this.panel.reveal(),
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
    this.stateManager.bindRestoreKey(`panel:${panel.title}`, restore);
    const model = normalizeConfiguredModelId(Config.model());
    this.panel.webview.options = {
      enableScripts: true,
      localResourceRoots: webviewResourceRoots(extensionUri),
    };
    this.panel.webview.html = getWebviewContent(
      this.panel.webview,
      extensionUri,
      getNonce(),
      Config.agentMode(),
      Config.agentEffort(),
      this.stateManager.modelSupportsEffort(model),
      this.stateManager.meterCollapsed,
      resolveTierSync(context),
      false,
      Config.composerFollowUpBehavior(),
      { origin: this.origin, epoch: this.stateManager.conversationEpoch() },
    );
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

  resetConversation(): void {
    this.stateManager.resetConversation();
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
