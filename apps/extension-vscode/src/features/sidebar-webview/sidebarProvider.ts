import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { type ConversationTreeProvider } from '../trees/conversationTreeProvider';
import { type DiffDecorationProvider } from '../../providers/diffDecorationProvider';
import { normalizeConfiguredModelId, type ModelRoute } from '../model-picker/modelConstants';
import { Config } from '../../platform/config';
import { ChatStateManager, type ExtToWebviewMessage } from './ChatStateManager';
import { shouldShowOnboarding } from '../onboarding/onboardingState';
import { getWebviewContent, getNonce, webviewResourceRoots } from './webviewContent';
import {
  describeRejectedWebviewMessage,
  parseBoundWebviewMessage,
} from '../../protocol/webviewMessages';
import { type LocalRuntimePool } from '../../integrations/localRuntimePool';
import { resolveTierSync } from '../../integrations/tierResolver';
import { type WorkspaceFileReference } from '../chat-participant/promptReferences';
import { type ChatTurn } from '../chat/retry';
import { AttentionState } from './attentionBadge';
import { focusedChat, setChatFocus } from './chatFocus';
import { alertSessionActivity } from './sessionActivityAlert';
import { markInUse } from '../../core/startupWork';

export { getWebviewContent, getNonce, escapeHtml } from './webviewContent';
export type {
  WebviewToExtMessage,
  ExtToWebviewMessage,
  UsageMeterWebviewPayload,
} from './ChatStateManager';

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = 'agi-workforce.sidebar';

  private _view?: vscode.WebviewView;
  private _messageListener?: vscode.Disposable;
  private _conversationTreeListener?: vscode.Disposable;
  private _pendingComposerDraft?: Extract<ExtToWebviewMessage, { type: 'composerDraft' }>;
  private _visibilityListener?: vscode.Disposable;
  private readonly _attention = new AttentionState();
  private readonly _stateManager: ChatStateManager;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    secrets: vscode.SecretStorage,
    private readonly _extensionContext: vscode.ExtensionContext,
    private readonly _conversationTreeProvider?: ConversationTreeProvider,
    workspaceState?: vscode.Memento,
    localRuntimes?: LocalRuntimePool,
    diffDecorationProvider?: DiffDecorationProvider,
  ) {
    this._stateManager = new ChatStateManager(
      secrets,
      this._extensionContext,
      (msg: ExtToWebviewMessage) => this._postToWebview(msg),
      this._conversationTreeProvider,
      workspaceState,
      localRuntimes,
      diffDecorationProvider,
    );
    this._stateManager.bindRestoreKey('sidebar', true);
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    markInUse('chat-view');
    this._view = webviewView;

    const nonce = getNonce();
    const initialMode = this._stateManager.sessionAgentMode();
    const initialEffort = this._stateManager.effort ?? Config.agentEffort();
    const initialModel = normalizeConfiguredModelId(Config.model());
    const supportsEffort = this._stateManager.modelSupportsEffort(initialModel);
    webviewView.webview.html = getWebviewContent(
      webviewView.webview,
      this._extensionUri,
      nonce,
      initialMode,
      initialEffort,
      supportsEffort,
      this._stateManager.meterCollapsed,
      resolveTierSync(this._extensionContext),
      shouldShowOnboarding(this._extensionContext.globalState),
      Config.composerFollowUpBehavior(),
      {
        origin: SidebarProvider.viewId.replace(/\./gu, '-'),
        epoch: this._stateManager.conversationEpoch(),
      },
    );
    // After the document: setting options re-renders whatever html the view holds, and an empty
    // one has no Content-Security-Policy, which VS Code reports on every launch.
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: webviewResourceRoots(this._extensionUri),
    };

    this._messageListener?.dispose();
    this._messageListener = webviewView.webview.onDidReceiveMessage(async (msg) => {
      const binding = {
        origin: SidebarProvider.viewId.replace(/\./gu, '-'),
        epoch: this._stateManager.conversationEpoch(),
      };
      const parsed = parseBoundWebviewMessage(msg, binding);
      if (parsed === undefined) {
        const rejected = describeRejectedWebviewMessage(msg, binding);
        console.warn(
          `[${PRODUCT_NAMES.code}] dropping a webview message that is malformed or belongs to a replaced conversation`,
          { type: rejected.type, reason: rejected.reason },
        );
        if (rejected.reason === 'schema' && rejected.type === 'sendMessage') {
          this._stateManager.rejectUnreadableSend(rejected.clientMessageId);
        }
        return;
      }
      if (parsed.type === 'viewFocused' || parsed.type === 'viewBlurred') {
        setChatFocus(this, parsed.type === 'viewFocused');
      }
      await this._stateManager.handleMessage(
        parsed as unknown as Parameters<typeof this._stateManager.handleMessage>[0],
      );
      if (parsed.type === 'ready') await this._deliverComposerDraft();
    });

    this._conversationTreeListener?.dispose();
    this._conversationTreeListener = this._conversationTreeProvider?.onDidChangeTreeData(() => {
      void this._stateManager.pushRecentConversations();
    });

    this._visibilityListener?.dispose();
    // Optional-called for the same reason `show` is below: a Code-OSS fork can
    // ship a narrower WebviewView, and an attention badge is not worth failing
    // to open the panel over.
    this._visibilityListener = webviewView.onDidChangeVisibility?.(() => {
      this._refreshBadge();
      this._stateManager.setEditorContextTracking(webviewView.visible);
      if (webviewView.visible) {
        this._stateManager.recheckAccountStanding();
        void this._stateManager.syncStoredTranscript();
        void this._stateManager.pushEditorContext();
      } else setChatFocus(this, false);
    });

    webviewView.onDidDispose(() => {
      setChatFocus(this, false);
      this._messageListener?.dispose();
      delete this._messageListener;
      this._conversationTreeListener?.dispose();
      delete this._conversationTreeListener;
      this._visibilityListener?.dispose();
      delete this._visibilityListener;
      this._attention.record('seen');
      this._stateManager.setEditorContextTracking(false);
      this._stateManager.cancelInFlight();
      delete this._view;
    });
  }

  /**
   * Mark the view when a turn wants something and nobody is looking at it.
   *
   * A turn keeps running while its panel is hidden, so an approval prompt or a
   * finished reply could sit there indefinitely with nothing on screen saying
   * so. The Activity Bar badge is the only surface VS Code gives a hidden view,
   * and it is what the user's other extensions use for the same thing.
   */
  private _postToWebview(message: ExtToWebviewMessage): Thenable<boolean> | undefined {
    if (message.type === 'approvalRequested') this._attention.record('approval-requested');
    else if (message.type === 'approvalResolved') this._attention.record('approval-resolved');
    else if ((message.type === 'done' && !message.payload?.stopped) || message.type === 'error') {
      this._attention.record('turn-finished');
    }
    this._refreshBadge();
    alertSessionActivity(message, {
      reveal: () => void vscode.commands.executeCommand('agi-workforce.sidebar.focus'),
      hasKeyboard: () => focusedChat() === this,
      respond: (requestId, decision) =>
        void this._stateManager.handleMessage({
          type: 'respondToApproval',
          payload: { requestId, decision },
        }),
    });
    return this._view?.webview.postMessage(message);
  }

  private _refreshBadge(): void {
    const view = this._view;
    if (view === undefined) return;
    if (view.visible === true) this._attention.record('seen');
    try {
      view.badge = this._attention.badge();
    } catch {
      // A host that does not implement the badge is not a reason to drop the
      // message this was riding along with.
    }
  }

  public reveal(): void {
    this._view?.show?.(true);
  }

  /** `added` is what of `text` the person did not write. */
  public prefillComposer(
    text: string,
    references: WorkspaceFileReference[] = [],
    added: string[] = [],
  ): void {
    this._pendingComposerDraft = {
      type: 'composerDraft',
      payload: { text, ...(added.length === 0 ? {} : { added }), references },
    };
    void this._deliverComposerDraft();
  }

  public askInChat(
    text: string,
    references: WorkspaceFileReference[] = [],
    added: string[] = [],
  ): void {
    this._pendingComposerDraft = {
      type: 'composerDraft',
      payload: {
        text,
        ...(added.length === 0 ? {} : { added }),
        references,
        submit: true,
      },
    };
    void this._deliverComposerDraft();
  }

  public activeThreadId(): string | undefined {
    return this._stateManager.activeThreadId();
  }

  protectsThreadFromArchive(id: string): boolean {
    return this._stateManager.protectsThreadFromArchive(id);
  }

  public releaseForTerminal(): Promise<void> {
    return this._stateManager.releaseForTerminal();
  }

  public activeThreadReceipt(): ReturnType<ChatStateManager['activeThreadReceipt']> {
    return this._stateManager.activeThreadReceipt();
  }

  public sessionDisallowedTools(): readonly string[] {
    return this._stateManager.sessionDisallowedTools();
  }

  public setSessionDisallowedTools(tools: readonly string[]): void {
    this._stateManager.setSessionDisallowedTools(tools);
  }

  public sessionAgentMode(): ReturnType<ChatStateManager['sessionAgentMode']> {
    return this._stateManager.sessionAgentMode();
  }

  public chatTranscript(): readonly ChatTurn[] {
    return this._stateManager.chatTranscript();
  }

  public chatTurnInFlight(): boolean {
    return this._stateManager.turnInFlight();
  }

  /**
   * Resending through the chat is what makes the retried turn carry the model
   * and mode it shows now.
   */
  public resendInChat(
    text: string,
    references: readonly WorkspaceFileReference[],
    added: readonly string[],
  ): void {
    this.reveal();
    this.askInChat(text, [...references], [...added]);
  }

  private async _deliverComposerDraft(): Promise<void> {
    const draft = this._pendingComposerDraft;
    const view = this._view;
    if (draft === undefined || view === undefined) return;
    if (await view.webview.postMessage(draft)) delete this._pendingComposerDraft;
  }

  public pushUsageMeter(): void {
    void this._stateManager.pushUsageMeter();
  }

  public syncModelFromConfiguration(): void {
    this._stateManager.syncActiveModelFromConfiguration();
  }

  public activeModel(): string {
    return this._stateManager.activeModel();
  }

  public get onDidChangeActiveModel(): vscode.Event<string> {
    return this._stateManager.onDidChangeActiveModel;
  }

  public get onDidChangeAgentMode(): vscode.Event<
    ReturnType<ChatStateManager['sessionAgentMode']>
  > {
    return this._stateManager.onDidChangeAgentMode;
  }

  public selectModel(modelId: string): Promise<'conversation' | 'default'> {
    return this._stateManager.selectModel(modelId);
  }

  public pushActiveProject(): void {
    this._stateManager.pushActiveProject();
  }

  public pushAccountStatus(): void {
    void this._stateManager.pushAccountStatus();
  }

  public refreshAccountPresentation(): void {
    void this._stateManager.refreshAccountPresentation();
  }

  public showOnboarding(): void {
    this._stateManager.showOnboarding();
  }

  public resumeConversation(threadId: string): Promise<boolean> {
    return this._stateManager.resumeConversation(threadId);
  }

  public pushFollowUpBehavior(): void {
    this._stateManager.pushFollowUpBehavior();
  }

  public pushEditorContext(): void {
    this._stateManager.refreshEditorContext();
  }

  public activeRoute(): ModelRoute | undefined {
    return this._stateManager.activeRoute();
  }

  public checkpointsAvailable(): Promise<boolean> {
    return this._stateManager.checkpointsAvailable();
  }

  public showCheckpoints(): Promise<void> {
    return this._stateManager.showCheckpoints();
  }

  public compactConversation(): Promise<void> {
    return this._stateManager.compactConversation();
  }

  public async attachTerminalOutput(): Promise<void> {
    this.reveal();
    if (await this._stateManager.attachContext('terminal')) return;
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: no command output has been captured in the active terminal. Run a command in a terminal with shell integration, then try again.`,
    );
  }

  public revisePlanFromDocument(): Promise<void> {
    return this._stateManager.revisePlanFromDocument();
  }

  public exportConversation(): Promise<void> {
    return this._stateManager.exportConversation();
  }

  public showSessionStatus(): Promise<void> {
    return this._stateManager.showSessionStatus();
  }

  public pickSlashCommand(): Promise<void> {
    return this._stateManager.pickSlashCommand();
  }

  public runSlashCommand(name: string): Promise<void> {
    return this._stateManager.runSlashCommand(name);
  }

  public refreshRuntimeStatus(): void {
    void this._stateManager.refreshRuntimeStatus();
  }

  public editsAutomatically(): boolean {
    return this._stateManager.editsAutomatically();
  }

  public chooseAgentMode(
    mode: 'ask' | 'auto' | 'plan' | 'bypass',
    editAutomatically: boolean,
  ): Promise<void> {
    return this._stateManager.chooseAgentMode(mode, editAutomatically);
  }

  public startNewConversation(): Promise<boolean> {
    return this._stateManager.startNewConversation();
  }

  public resetConversation(): void {
    this._stateManager.resetConversation();
  }
}
