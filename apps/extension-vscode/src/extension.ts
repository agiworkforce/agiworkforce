import * as vscode from 'vscode';
import { noticeText } from './platform/noticeText';
import {
  continueCloudWorkHere,
  openDeveloperSessionLink,
  PULL_CLOUD_TASK_COMMAND,
  parseCloudTaskHandoffQuery,
  pullCloudResultIntoCheckout,
  readWorkspaceCloudSource,
  registerContextHandoffUriHandler,
  resolveGitCheckoutHost,
  resumePendingDeveloperSession,
  type ContextHandoffTarget,
} from './features/context-handoff';
import {
  CONTINUE_IN_CLOUD_COMMAND,
  continueInCloud,
  OPEN_CLOUD_CODE_SESSION_COMMAND,
  resolveCloudCodeApi,
  showCloudCodeSession,
} from './features/cloud-tasks';
import { getCloudWebOrigin, shareAccountCredentialFrom } from './utils/api';
import { createServiceOriginChangeDetector } from './integrations/serviceEnvironment';
import { getDefaultWorkspaceFolder } from './platform/workspaceFolders';
import { SHOW_HELP_COMMAND, showHelpMenu } from './features/help/helpMenu';
import {
  SHOW_APPROVAL_HISTORY_COMMAND,
  showApprovalHistory,
} from './features/permissions/approvalHistory';
import {
  SHOW_SESSION_ACTIVITY_COMMAND,
  showSessionReceipt,
} from './features/sidebar-webview/sessionReceipt';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { cloudUtilityModel } from './core/cloudModelBoundary';
import { resolveTierSync } from './integrations/tierResolver';
import { Config, optOutSettingFor, resolveConfiguredCli } from './platform/config';
import { initModelMetrics } from './features/model-picker/modelMetrics';
import { startVscodeHeartbeat } from './features/device-registry';
import { normalizeSelectableConfiguredModelId } from './features/model-picker/modelConstants';
import { initSubsystemHealth, runBoot, recordFailure } from './core/subsystemHealth';
import { validateAdvancedFeatureFlags } from './core/advancedFeatures';
import { buildExtensionStatusBarText } from './core/statusBar';
import { setupChat, type ChatState } from './core/chatSetup';
import { keepAccountComparisonsIn } from './features/surfaces/accountAccess';
import {
  setupProviders,
  createDegradedProviderState,
  type ProviderState,
} from './core/providerSetup';
import { setupCommands } from './core/commandSetup';
import { applyRuntimeChange } from './core/runtimeRestart';
import { announceExtensionUpdate, announceMissingNativeChat } from './core/hostNotices';
import { markInUse, whenInUse } from './core/startupWork';
import { registerSessionAutoArchive } from './features/trees/sessionAutoArchive';
import { hasRecentCutOffTurn, setWindowClosing } from './features/sidebar-webview/interruptedTurn';
import { trackLastTextEditor } from './platform/lastTextEditor';
import { answerEditorQuery } from './data/editorAnswers';
import { activateProductAnalytics } from './features/analytics/productAnalytics';
import { LocalRuntimeClient } from './integrations/localRuntimeClient';
import { LocalRuntimePool } from './integrations/localRuntimePool';
import { refreshAccountTierCache, watchAccountTierInvalidation } from './integrations/tierResolver';
import { getExtensionVersion } from './platform/version';
import { describeRemoteEnvironment } from './platform/remoteEnvironment';
import { openedFromNotice } from './platform/selfOpenedQuestion';
import { ChatEditorPanel } from './providers/chatEditorPanel';
import {
  buildPullRequestReviewPrompt,
  buildSecurityReviewPrompt,
  runEditorUtility,
  setEditorUtilityChat,
} from './features/editor-utilities';
import {
  initializeAgentModeConsent,
  reconcileAgentControlConsent,
} from './features/permissions/agentModeConsent';
import { registerProposedChangeReview } from './features/permissions/proposedChangeReview';
import { WorkspaceConsentStore } from './features/permissions/workspaceConsent';
import { registerRemoteControl } from './features/remote-control';
import { registerCouncil } from './features/council';

let activeLocalRuntimes: LocalRuntimePool | undefined;

function reportBootFailure(subsystem: string, err: unknown, impact: string): void {
  recordFailure(subsystem, err);
  const message = err instanceof Error ? err.message : String(err);
  void vscode.window.showErrorMessage(noticeText(`${PRODUCT_NAMES.code}: ${impact}, ${message}`));
}

export function activate(context: vscode.ExtensionContext): void {
  setWindowClosing(false);
  initializeAgentModeConsent(context);
  keepAccountComparisonsIn(context.globalState);

  initSubsystemHealth(context);

  runBoot('product-analytics', () => {
    context.subscriptions.push(activateProductAnalytics(context));
  });

  runBoot('model-metrics', () => {
    initModelMetrics(context);
  });

  whenInUse(() => {
    runBoot('device-registry', () => {
      context.subscriptions.push(startVscodeHeartbeat(context));
    });
  });

  let providerState: ProviderState | undefined;
  try {
    providerState = setupProviders(context);
  } catch (err) {
    reportBootFailure(
      'providers',
      err,
      'Code intelligence (hover, CodeLens, inline completions, diagnostics) is unavailable',
    );
    try {
      providerState = createDegradedProviderState(context);
    } catch (fallbackErr) {
      recordFailure('providers-degraded', fallbackErr);
    }
  }
  const diffDecorationProvider = providerState?.diffDecorationProvider;
  const syncCodeLensProvider = providerState?.syncCodeLensProvider;
  const syncInlineCompletionProvider = providerState?.syncInlineCompletionProvider;

  const remoteEnvironment = describeRemoteEnvironment(vscode.env.remoteName);
  const workspaceConsent = new WorkspaceConsentStore(
    context.globalState,
    () => vscode.workspace.isTrusted,
  );
  const localRuntimes = new LocalRuntimePool(
    (cwd) =>
      new LocalRuntimeClient({
        cliPath: resolveConfiguredCli,
        workspaceTrusted: () => vscode.workspace.isTrusted,
        memoryEnabled: () => Config.memoryEnabled(),
        bypassPermissionsAvailable: () => Config.agentMode() === 'bypass',
        requireShellApproval: () => Config.requireShellApproval(),
        workspaceConsentAtMs: () => workspaceConsent.consentAtMs(cwd),
        serviceOrigin: getCloudWebOrigin,
        cwd,
        answerEditor: answerEditorQuery,
        clientVersion: getExtensionVersion(),
        ...(remoteEnvironment.kind === 'local'
          ? {}
          : { environmentLabel: remoteEnvironment.label }),
      }),
  );
  activeLocalRuntimes = localRuntimes;
  // Background lookup: it must never show the multi-root folder picker.
  shareAccountCredentialFrom(async () => {
    const workspace = getDefaultWorkspaceFolder();
    const runtime =
      workspace === undefined ? undefined : localRuntimes.peekWorkspace(workspace.uri.fsPath);
    if (runtime === undefined) return undefined;
    const credential = await runtime.accountToken();
    const expiresAtMs = Date.parse(credential.expiresAt ?? '');
    return {
      token: credential.token,
      ...(Number.isFinite(expiresAtMs) ? { expiresAtMs } : {}),
    };
  });
  context.subscriptions.push(localRuntimes, registerProposedChangeReview());
  runBoot('remote-control', () => {
    context.subscriptions.push(registerRemoteControl(context, localRuntimes));
  });
  runBoot('council', () => {
    context.subscriptions.push(registerCouncil(context));
  });

  let chatState: ChatState | undefined;
  try {
    chatState = setupChat(context, localRuntimes, diffDecorationProvider);
  } catch (err) {
    reportBootFailure(
      'chat',
      err,
      'The AGI chat view failed to register and the panel will stay empty. Reload the window to retry',
    );
  }
  const sidebarProvider = chatState?.sidebarProvider;
  const conversationTreeProvider = chatState?.conversationTreeProvider;
  if (sidebarProvider && conversationTreeProvider) {
    context.subscriptions.push(
      registerSessionAutoArchive(
        context.workspaceState,
        conversationTreeProvider,
        (id) =>
          sidebarProvider.protectsThreadFromArchive(id) ||
          ChatEditorPanel.protectsThreadFromArchive(id),
      ),
    );
  }

  const resolveChatTarget = (): ContextHandoffTarget | undefined => {
    const provider = chatState?.sidebarProvider;
    if (provider === undefined) return undefined;
    markInUse('session-restore');
    return {
      prefillComposer: (text, added) => provider.prefillComposer(text, [], added),
      reveal: async () => {
        try {
          await vscode.commands.executeCommand('agi-workforce.sidebar.focus');
        } finally {
          provider.reveal();
        }
      },
    };
  };
  context.subscriptions.push(
    registerContextHandoffUriHandler(resolveChatTarget, resolveGitCheckoutHost, (link) =>
      openDeveloperSessionLink(link, context.globalState),
    ),
  );

  runBoot('cloud-task-pull', () => {
    context.subscriptions.push(
      vscode.commands.registerCommand(PULL_CLOUD_TASK_COMMAND, async (argument: unknown) => {
        const query = typeof argument === 'string' ? argument : '';
        const handoff = parseCloudTaskHandoffQuery(query);
        if (handoff === null) {
          void vscode.window.showWarningMessage(
            `${PRODUCT_NAMES.code}: open a cloud task first, this command needs the task it should bring in.`,
          );
          return;
        }
        await pullCloudResultIntoCheckout(handoff, await resolveGitCheckoutHost());
      }),
      vscode.commands.registerCommand(
        OPEN_CLOUD_CODE_SESSION_COMMAND,
        async (argument: unknown) => {
          if (typeof argument !== 'string' || argument === '') {
            void vscode.window.showWarningMessage(
              `${PRODUCT_NAMES.code}: pick an AGI Code session from Sessions, this command needs the session to open.`,
            );
            return;
          }
          const code = await resolveCloudCodeApi(context.secrets);
          if (code.status === 'signed-out') {
            void vscode.window.showWarningMessage(
              `${PRODUCT_NAMES.code}: sign in to AGI Cloud to open AGI Code sessions.`,
            );
            return;
          }
          await showCloudCodeSession(code.api, argument, {
            webOrigin: getCloudWebOrigin(),
            bringBranchIn: async (query) => {
              await vscode.commands.executeCommand(PULL_CLOUD_TASK_COMMAND, query);
            },
            continueHere: async (draft, handoff) => {
              const target = resolveChatTarget();
              if (target === undefined) {
                void vscode.window.showWarningMessage(
                  `${PRODUCT_NAMES.code}: the chat view is not available, so this session was not placed. Reload the window and open it again.`,
                );
                return;
              }
              await continueCloudWorkHere(draft, handoff, target, resolveGitCheckoutHost);
            },
          });
        },
      ),
      vscode.commands.registerCommand(SHOW_APPROVAL_HISTORY_COMMAND, () =>
        showApprovalHistory(context.secrets),
      ),
      vscode.commands.registerCommand(SHOW_SESSION_ACTIVITY_COMMAND, async () => {
        const provider = chatState?.sidebarProvider;
        try {
          await showSessionReceipt(await provider?.activeThreadReceipt());
        } catch (error) {
          void vscode.window.showErrorMessage(
            noticeText(
              `${PRODUCT_NAMES.code}: this session's activity could not be read, ${error instanceof Error ? error.message : String(error)}.`,
            ),
          );
        }
      }),
      vscode.commands.registerCommand(CONTINUE_IN_CLOUD_COMMAND, () =>
        continueInCloud({
          readSource: readWorkspaceCloudSource,
          resolveApi: async () => {
            const code = await resolveCloudCodeApi(context.secrets);
            return code.status === 'ready' ? code.api : null;
          },
          configuredModel: cloudUtilityModel,
          planTier: () => resolveTierSync(context),
        }),
      ),
    );
  });

  setEditorUtilityChat(
    sidebarProvider === undefined
      ? undefined
      : async ({ prompt, added }) => {
          sidebarProvider.askInChat(prompt, [], added);
          try {
            await vscode.commands.executeCommand('agi-workforce.sidebar.focus');
          } finally {
            sidebarProvider.reveal();
          }
        },
  );
  context.subscriptions.push(
    { dispose: () => setEditorUtilityChat(undefined) },
    vscode.commands.registerCommand('agi-workforce.reviewPullRequest', async () => {
      const reference = await vscode.window.showInputBox({
        title: `${PRODUCT_NAMES.code}, Review a pull request`,
        prompt: 'A pull request number, such as 128, or a branch name',
        ignoreFocusOut: true,
      });
      if (reference === undefined || reference.trim() === '') return;
      await runEditorUtility(buildPullRequestReviewPrompt(reference));
    }),
    vscode.commands.registerCommand(SHOW_HELP_COMMAND, showHelpMenu),
    vscode.commands.registerCommand('agi-workforce.securityReview', () =>
      runEditorUtility(buildSecurityReviewPrompt()),
    ),
  );

  const refreshRuntimeSurfaces = (): void => {
    sidebarProvider?.refreshRuntimeStatus();
    ChatEditorPanel.refreshRuntimeStatus();
    conversationTreeProvider?.refresh();
  };
  let latestRestartOffer = 0;
  async function offerPermissionRuntimeRestart(): Promise<void> {
    if (!localRuntimes.requiresPermissionRestart()) return;
    const offer = ++latestRestartOffer;
    const question = 'Apply the changed agent permissions?';
    try {
      if (!(await openedFromNotice(question)) || offer !== latestRestartOffer) return;
      if (!localRuntimes.requiresPermissionRestart()) return;
      const choice = await vscode.window.showWarningMessage(
        question,
        {
          modal: true,
          detail: `Restarting stops running local turns in this window and applies the current permission consent. New turns and steering are blocked until the restart finishes. Cancel keeps running turns and their interruption and approval controls available. You can restart later with ${PRODUCT_NAMES.code}: Restart Local Runtime.`,
        },
        'Restart Local Runtime',
      );
      if (choice !== 'Restart Local Runtime') return;
      try {
        await localRuntimes.restartAll();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(
          noticeText(`${PRODUCT_NAMES.code}: Local runtime restart failed, ${message}`),
        );
      } finally {
        refreshRuntimeSurfaces();
      }
    } catch (error) {
      recordFailure('permission-runtime-restart', error);
    }
  }

  context.subscriptions.push(
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      void workspaceConsent.recordGrant(
        (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
      );
      refreshRuntimeSurfaces();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void localRuntimes.retainWorkspaces(
        (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
      );
      refreshRuntimeSurfaces();
    }),
  );

  if (chatState !== undefined && providerState !== undefined) {
    const chat = chatState;
    const providers = providerState;
    runBoot('chat-panel-restore', () => {
      context.subscriptions.push(
        ChatEditorPanel.registerSerializer(
          context.extensionUri,
          context.secrets,
          context,
          localRuntimes,
          chat.conversationTreeProvider,
          providers.diffDecorationProvider,
          () => markInUse('session-restore'),
        ),
      );
    });
    try {
      setupCommands(context, {
        sidebarProvider: chat.sidebarProvider,
        conversationTreeProvider: chat.conversationTreeProvider,
        cloudTasksTreeProvider: chat.cloudTasksTreeProvider,
        schedulesTreeProvider: chat.schedulesTreeProvider,
        projectsTreeProvider: chat.projectsTreeProvider,
        artifactsTreeProvider: chat.artifactsTreeProvider,
        artifactContentProvider: chat.artifactContentProvider,
        connectorsTreeProvider: chat.connectorsTreeProvider,
        localRuntimes,
        contextPanelProvider: chat.contextPanelProvider,
        memoryTreeProvider: chat.memoryTreeProvider,
        diffDecorationProvider: providers.diffDecorationProvider,
        agentEditMarks: providers.agentEditMarks,
        diagnosticsProvider: providers.diagnosticsProvider,
      });
      void resumePendingDeveloperSession(context.globalState);
      if (vscode.workspace.isTrusted && hasRecentCutOffTurn(context.workspaceState, 'sidebar')) {
        void vscode.commands.executeCommand('agi-workforce.sidebar.focus', { preserveFocus: true });
      }
    } catch (err) {
      reportBootFailure(
        'commands',
        err,
        `Some ${PRODUCT_NAMES.code} commands could not be registered`,
      );
    }
  }

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = 'agi-workforce.selectModel';
  statusBar.tooltip = `${PRODUCT_NAMES.code}, click to change model`;
  context.subscriptions.push(statusBar);

  function updateStatusBar(): void {
    const active = sidebarProvider?.activeModel() ?? Config.model();
    const model = normalizeSelectableConfiguredModelId(active) ?? active;
    const mode = sidebarProvider?.sessionAgentMode() ?? Config.agentMode();
    statusBar.text = buildExtensionStatusBarText(model, mode);
    statusBar.show();
  }

  updateStatusBar();
  if (sidebarProvider !== undefined) {
    context.subscriptions.push(
      sidebarProvider.onDidChangeActiveModel(updateStatusBar),
      sidebarProvider.onDidChangeAgentMode(updateStatusBar),
    );
  }
  void reconcileAgentControlConsent(context)
    .then(updateStatusBar)
    .catch((error: unknown) => {
      recordFailure('agent-mode-consent', error);
    });
  void validateAdvancedFeatureFlags(context);
  void announceExtensionUpdate(context.globalState);
  if (chatState !== undefined && !chatState.nativeChatAvailable) {
    void announceMissingNativeChat(context.globalState);
  }

  const serviceOriginChanged = createServiceOriginChangeDetector(getCloudWebOrigin);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('agiWorkforce.agent.mode') ||
        e.affectsConfiguration('agiWorkforce.agent.effort')
      ) {
        void reconcileAgentControlConsent(context)
          .then(async () => {
            updateStatusBar();
            await offerPermissionRuntimeRestart();
          })
          .catch((error: unknown) => {
            recordFailure('agent-mode-consent', error);
          });
      }

      const apiEndpointChanged =
        e.affectsConfiguration('agiWorkforce.apiEndpoint') && serviceOriginChanged();
      const runtimeSetting = e.affectsConfiguration('agiWorkforce.cliPath')
        ? 'the CLI path'
        : apiEndpointChanged
          ? 'the API endpoint'
          : e.affectsConfiguration('agiWorkforce.memory.enabled') ||
              e.affectsConfiguration(optOutSettingFor('memory.enabled'))
            ? 'the memory setting'
            : undefined;
      if (runtimeSetting !== undefined) {
        void applyRuntimeChange(
          localRuntimes,
          runtimeSetting === 'the memory setting' ? 'wait' : 'ask',
        )
          .catch((error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            vscode.window.showErrorMessage(
              noticeText(
                `${PRODUCT_NAMES.code}: Could not restart the local runtime after ${runtimeSetting} changed, ${message}`,
              ),
            );
          })
          .finally(refreshRuntimeSurfaces);
      }

      if (
        e.affectsConfiguration('agiWorkforce.model') ||
        e.affectsConfiguration('agiWorkforce.agent.planMode') ||
        e.affectsConfiguration('agiWorkforce.agent.mode') ||
        e.affectsConfiguration('agiWorkforce.agent.effort')
      ) {
        updateStatusBar();
      }

      if (e.affectsConfiguration('agiWorkforce.model')) {
        sidebarProvider?.syncModelFromConfiguration();
        sidebarProvider?.pushUsageMeter();
      }

      if (
        e.affectsConfiguration('agiWorkforce.inlineCompletions.enabled') ||
        e.affectsConfiguration(optOutSettingFor('inlineCompletions.enabled'))
      ) {
        syncInlineCompletionProvider?.();
        void validateAdvancedFeatureFlags(context);
      }

      if (e.affectsConfiguration('agiWorkforce.codeLensEnabled')) {
        syncCodeLensProvider?.();
      }

      if (
        e.affectsConfiguration('agiWorkforce.editorContext.autoAttach') ||
        e.affectsConfiguration('agiWorkforce.editorContext.attachOpenFile') ||
        e.affectsConfiguration('agiWorkforce.editorContext.attachSelection') ||
        e.affectsConfiguration('agiWorkforce.respectGitIgnore') ||
        e.affectsConfiguration('search.useIgnoreFiles') ||
        e.affectsConfiguration('search.exclude') ||
        e.affectsConfiguration('files.exclude')
      ) {
        sidebarProvider?.pushEditorContext();
      }

      if (
        e.affectsConfiguration('agiWorkforce.composer.followUpBehavior') ||
        e.affectsConfiguration('agiWorkforce.composer.enterBehavior') ||
        e.affectsConfiguration('agiWorkforce.composer.escapeStops')
      ) {
        sidebarProvider?.pushFollowUpBehavior();
        ChatEditorPanel.pushFollowUpBehavior();
      }
    }),
  );

  watchAccountTierInvalidation(context);
  context.subscriptions.push(trackLastTextEditor());
  whenInUse(() => {
    void refreshAccountTierCache(context).catch(() => {});
  });

  if (Config.activateOnStartup()) markInUse('startup-setting');
}

export async function deactivate(): Promise<void> {
  setWindowClosing(true);
  const localRuntimes = activeLocalRuntimes;
  activeLocalRuntimes = undefined;
  await localRuntimes?.shutdownAll();
}
